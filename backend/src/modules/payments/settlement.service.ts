import * as crypto from 'crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { PayoutTransfer, Prisma } from '@prisma/client';
import { v4 as uuid } from 'uuid';
import { PrismaService } from '../../prisma/prisma.service';
import { AuthUser } from '../../common/auth.guard';
import { AdaptersService } from '../../integrations/adapters.service';
import { RealtimeGateway } from '../../realtime/realtime.gateway';

@Injectable()
export class SettlementService {
  private readonly logger = new Logger(SettlementService.name);
  private readonly shiftLocks = new Map<string, Promise<void>>();

  constructor(
    private prisma: PrismaService,
    private adapters: AdaptersService,
    private realtime: RealtimeGateway,
  ) {}

  private isPostgres(): boolean {
    return Boolean(process.env.DATABASE_URL?.startsWith('postgres'));
  }

  private async withCheckoutLease<T>(shiftId: string, fn: () => Promise<T>): Promise<T> {
    const leaseName = `checkout-${shiftId}`;
    const holderId = uuid();
    const deadline = Date.now() + 5_000;
    let acquired = false;

    while (Date.now() < deadline) {
      const now = new Date();
      const lockedUntil = new Date(now.getTime() + 15_000);
      try {
        await this.prisma.schedulerLease.create({
          data: {
            name: leaseName,
            holderId,
            lockedUntil,
          },
        });
        acquired = true;
        break;
      } catch (err) {
        if (!(err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002')) {
          throw err;
        }
      }

      const claimed = await this.prisma.schedulerLease.updateMany({
        where: {
          name: leaseName,
          lockedUntil: { lt: now },
        },
        data: {
          holderId,
          lockedUntil,
        },
      });
      if (claimed.count === 1) {
        acquired = true;
        break;
      }

      await new Promise((r) => setTimeout(r, 40));
    }

    if (!acquired) {
      throw new ConflictException('Checkout order creation already in progress for this shift');
    }

    try {
      return await fn();
    } finally {
      await this.prisma.schedulerLease
        .deleteMany({
          where: {
            name: leaseName,
            holderId,
          },
        })
        .catch(() => undefined);
    }
  }

  private async withShiftLock<T>(shiftId: string, fn: () => Promise<T>): Promise<T> {
    const prev = this.shiftLocks.get(shiftId) || Promise.resolve();
    let release!: () => void;
    const current = new Promise<void>((resolve) => {
      release = resolve;
    });
    const chained = prev.then(() => current);
    this.shiftLocks.set(shiftId, chained);
    await prev;
    try {
      return await fn();
    } finally {
      release();
      if (this.shiftLocks.get(shiftId) === chained) {
        this.shiftLocks.delete(shiftId);
      }
    }
  }

  private hashPayload(payload: unknown): string {
    return crypto.createHash('sha256').update(JSON.stringify(payload ?? {})).digest('hex');
  }

  private async withIdempotency<T>(
    key: string | undefined,
    scope: string,
    requestObj: unknown,
    fn: () => Promise<T>,
  ): Promise<T> {
    const cleanKey = key?.trim();
    if (!cleanKey) return fn();

    const requestHash = this.hashPayload(requestObj);
    const now = new Date();
    const existing = await this.prisma.idempotencyKey.findUnique({ where: { key: cleanKey } });
    if (existing) {
      if (existing.expiresAt.getTime() > now.getTime()) {
        if (existing.requestHash !== requestHash || existing.scope !== scope) {
          throw new ConflictException('Idempotency-Key reused with different request parameters');
        }
        return JSON.parse(existing.responseJson) as T;
      }
      await this.prisma.idempotencyKey.deleteMany({ where: { id: existing.id } });
    }

    const result = await fn();

    try {
      await this.prisma.idempotencyKey.create({
        data: {
          key: cleanKey,
          scope,
          requestHash,
          responseJson: JSON.stringify(result),
          statusCode: 201,
          expiresAt: new Date(Date.now() + 24 * 3600 * 1000),
        },
      });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        const raced = await this.prisma.idempotencyKey.findUnique({ where: { key: cleanKey } });
        if (raced) {
          if (raced.requestHash !== requestHash || raced.scope !== scope) {
            throw new ConflictException('Idempotency-Key reused with different request parameters');
          }
          return JSON.parse(raced.responseJson) as T;
        }
      }
      throw err;
    }

    return result;
  }

  private async loadShiftQuote(shiftId: string, user?: AuthUser) {
    const shift = await this.prisma.shift.findUnique({
      where: { id: shiftId },
      include: {
        business: true,
        applications: {
          where: { status: { in: ['APPROVED', 'CHECKED_OUT', 'SETTLED'] } },
          include: { worker: true, attendance: true },
        },
        payments: {
          include: { payoutTransfers: true },
          orderBy: { createdAt: 'desc' },
        },
      },
    });

    if (!shift) throw new NotFoundException('Shift not found');
    if (user && user.role === 'BUSINESS' && shift.business.userId !== user.userId) {
      throw new ForbiddenException('Not your shift');
    }

    const alreadySettled = shift.payments.find((p) => p.status === 'SETTLED');
    if (alreadySettled) {
      return { shift, alreadySettled, quote: null };
    }

    const eligibleApps = shift.applications.filter((a) =>
      ['APPROVED', 'CHECKED_OUT'].includes(a.status),
    );
    if (eligibleApps.length === 0) {
      throw new BadRequestException('No approved or checked-out workers to settle for this shift');
    }

    const rule = await this.prisma.commissionRule.findFirst({
      where: {
        isActive: true,
        OR: [
          { cityId: shift.cityId, categoryId: shift.categoryId, isSurge: shift.isSurge },
          { cityId: null, categoryId: null, isSurge: shift.isSurge },
          { cityId: null, categoryId: null },
        ],
      },
      orderBy: { createdAt: 'asc' },
    });

    const isZeroFeeTrial =
      Boolean(shift.business.zeroFeeUntil && shift.business.zeroFeeUntil.getTime() > Date.now());
    const feePct = isZeroFeeTrial ? 0 : rule?.feePercent ?? 10.0;

    const scheduledHours = Math.max(
      1,
      (shift.endAt.getTime() - shift.startAt.getTime()) / (1000 * 3600),
    );

    const workerPayouts = eligibleApps.map((app) => {
      const hours = app.attendance?.approvedMinutes
        ? app.attendance.approvedMinutes / 60
        : scheduledHours;
      const wage =
        shift.payType === 'FIXED'
          ? shift.payRate
          : Math.round(hours * shift.payRate * 100) / 100;
      return { app, wage };
    });

    const grossWageAmount = Math.round(workerPayouts.reduce((sum, p) => sum + p.wage, 0) * 100) / 100;
    const platformFeeAmount = Math.round(((grossWageAmount * feePct) / 100) * 100) / 100;
    const gstOnFeeAmount = Math.round(platformFeeAmount * 0.18 * 100) / 100;
    const totalPaidAmount = Math.round((grossWageAmount + platformFeeAmount + gstOnFeeAmount) * 100) / 100;

    return {
      shift,
      alreadySettled: null,
      quote: {
        feePct,
        isZeroFeeTrial,
        workerPayouts,
        grossWageAmount,
        platformFeeAmount,
        gstOnFeeAmount,
        totalPaidAmount,
      },
    };
  }

  private formatIdempotentReplay(settledPayment: any) {
    return {
      idempotentReplay: true,
      payment: settledPayment,
      payoutTransfers: settledPayment.payoutTransfers || [],
      feePercentApplied: null,
      zeroFeeTrialApplied: false,
      workerPayouts: (settledPayment.payoutTransfers || []).map((t: PayoutTransfer) => ({
        workerId: t.workerId,
        upiVpa: t.upiVpa,
        netWage: t.amountInr,
        utr: t.status === 'PROCESSED' ? t.utr : null,
        status: t.status,
        failureReason: t.failureReason,
      })),
    };
  }

  async createCheckoutOrder(user: AuthUser, shiftId: string, idempotencyKey?: string) {
    return this.withIdempotency(
      idempotencyKey,
      'CHECKOUT_ORDER',
      { userId: user.userId, shiftId },
      () =>
        this.withShiftLock(shiftId, () =>
          this.withCheckoutLease(shiftId, async () => {
            const { shift, alreadySettled, quote } = await this.loadShiftQuote(shiftId, user);
          if (alreadySettled) {
            throw new BadRequestException('Shift payment is already settled');
          }
          if (shift.payments.some((p) => p.status === 'PROCESSING')) {
            throw new ConflictException('Settlement already in progress for this shift');
          }

          const existingPending = shift.payments.find((p) => p.status === 'PENDING');
          if (
            existingPending &&
            Math.abs(existingPending.totalPaidAmount - quote!.totalPaidAmount) < 0.01
          ) {
            return {
              payment: existingPending,
              order: {
                gatewayOrderId: existingPending.gatewayOrderId,
                amountPaise: Math.round(existingPending.totalPaidAmount * 100),
                currency: 'INR',
                keyId: this.adapters.getGatewayKeyId(),
                provider: existingPending.provider,
                mode: this.adapters.isLiveGateway() ? 'live' : 'sandbox',
              },
              breakdown: {
                grossWageAmount: existingPending.grossWageAmount,
                platformFeeAmount: existingPending.platformFeeAmount,
                gstOnFeeAmount: existingPending.gstOnFeeAmount,
                totalPaidAmount: existingPending.totalPaidAmount,
                feePercentApplied: quote!.feePct,
                zeroFeeTrialApplied: quote!.isZeroFeeTrial,
                workersCount: quote!.workerPayouts.length,
              },
            };
          }

          const invoiceNumber = `PS-INV-${new Date().getFullYear()}-${Math.floor(100000 + Math.random() * 900000)}`;
          const order = await this.adapters.createGatewayOrder({
            shiftId,
            amountInr: quote!.totalPaidAmount,
            receipt: invoiceNumber,
            notes: { businessId: shift.businessId },
          });

          const txResult = await this.prisma.$transaction(async (tx) => {
            if (this.isPostgres()) {
              await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`checkout-${shiftId}`})::bigint)`;
            }
            const activeOrSettled = await tx.payment.findFirst({
              where: { shiftId, status: { in: ['PROCESSING', 'SETTLED'] } },
            });
            if (activeOrSettled) {
              if (activeOrSettled.status === 'SETTLED') {
                throw new BadRequestException('Shift payment is already settled');
              }
              throw new ConflictException('Settlement already in progress for this shift');
            }

            const currentPending = await tx.payment.findFirst({
              where: { shiftId, status: 'PENDING' },
              orderBy: { createdAt: 'desc' },
            });
            if (
              currentPending &&
              Math.abs(currentPending.totalPaidAmount - quote!.totalPaidAmount) < 0.01
            ) {
              return { payment: currentPending, reused: true };
            }

            await tx.payment.updateMany({
              where: { shiftId, status: 'PENDING' },
              data: {
                status: 'FAILED',
                failureReason: 'Superseded by newer checkout order',
              },
            });

            const created = await tx.payment.create({
              data: {
                shiftId,
                businessId: shift.businessId,
                grossWageAmount: quote!.grossWageAmount,
                platformFeeAmount: quote!.platformFeeAmount,
                gstOnFeeAmount: quote!.gstOnFeeAmount,
                totalPaidAmount: quote!.totalPaidAmount,
                provider: order.provider,
                gatewayOrderId: order.gatewayOrderId,
                invoiceNumber,
                status: 'PENDING',
              },
            });
            return { payment: created, reused: false };
          });

          const resolvedOrder = txResult.reused
            ? {
                gatewayOrderId: txResult.payment.gatewayOrderId,
                amountPaise: Math.round(txResult.payment.totalPaidAmount * 100),
                currency: 'INR',
                keyId: this.adapters.getGatewayKeyId(),
                provider: txResult.payment.provider,
                mode: this.adapters.isLiveGateway() ? 'live' : 'sandbox',
              }
            : order;

          return {
            payment: txResult.payment,
            order: resolvedOrder,
            breakdown: {
              grossWageAmount: txResult.payment.grossWageAmount,
              platformFeeAmount: txResult.payment.platformFeeAmount,
              gstOnFeeAmount: txResult.payment.gstOnFeeAmount,
              totalPaidAmount: txResult.payment.totalPaidAmount,
              feePercentApplied: quote!.feePct,
              zeroFeeTrialApplied: quote!.isZeroFeeTrial,
              workersCount: quote!.workerPayouts.length,
            },
          };
          }),
        ),
    );
  }

  async settleShiftOrCheckout(params: {
    user?: AuthUser;
    shiftId: string;
    orderId?: string;
    paymentId?: string;
    signature?: string;
    sandboxAutoSign?: boolean;
    idempotencyKey?: string;
    skipSignatureCheck?: boolean;
  }) {
    if (params.sandboxAutoSign && (process.env.NODE_ENV === 'production' || this.adapters.isLiveGateway())) {
      throw new ForbiddenException('Sandbox auto-sign is disabled in production/live gateway mode');
    }

    return this.withIdempotency(
      params.idempotencyKey,
      'SETTLE_SHIFT',
      {
        userId: params.user?.userId || null,
        shiftId: params.shiftId,
        orderId: params.orderId || null,
        paymentId: params.paymentId || null,
      },
      () =>
        this.withShiftLock(params.shiftId, async () => {
          const { shift, alreadySettled, quote } = await this.loadShiftQuote(params.shiftId, params.user);

          if (params.orderId) {
            const matchedOrder = shift.payments.find((p) => p.gatewayOrderId === params.orderId);
            if (!matchedOrder) {
              throw new NotFoundException('Checkout order not found for this shift');
            }
            if (matchedOrder.status === 'SETTLED') {
              return this.formatIdempotentReplay(matchedOrder);
            }
          }

          if (alreadySettled) {
            return this.formatIdempotentReplay(alreadySettled);
          }

          if (shift.payments.some((p) => p.status === 'PROCESSING')) {
            throw new ConflictException('Settlement already in progress for this shift');
          }

          let resolvedOrderId = params.orderId;
          let resolvedPaymentId = params.paymentId;
          let verifiedSignature = params.signature;

          if (!params.skipSignatureCheck && params.orderId) {
            if (params.sandboxAutoSign && !this.adapters.isLiveGateway()) {
              resolvedPaymentId = resolvedPaymentId || `pay_rzp_${Date.now().toString(36)}`;
              verifiedSignature =
                this.adapters.computeSandboxCheckoutSignature(resolvedOrderId!, resolvedPaymentId) || '';
            }
            if (
              !resolvedPaymentId ||
              !verifiedSignature ||
              !this.adapters.verifyCheckoutSignature(resolvedOrderId!, resolvedPaymentId, verifiedSignature)
            ) {
              throw new BadRequestException('Invalid Razorpay checkout signature');
            }
          }

          if (this.adapters.isLiveGateway()) {
            if (!resolvedOrderId || !resolvedPaymentId) {
              throw new BadRequestException('Live checkout requires gateway orderId and paymentId');
            }
            await this.adapters.verifyRazorpayPaymentCapture(
              resolvedOrderId,
              resolvedPaymentId,
              Math.round(quote!.totalPaidAmount * 100),
            );
          }

          const claimResult = await this.prisma.$transaction(async (tx) => {
            const activeOrSettled = await tx.payment.findFirst({
              where: { shiftId: params.shiftId, status: { in: ['PROCESSING', 'SETTLED'] } },
              include: { payoutTransfers: true },
            });
            if (activeOrSettled) {
              if (activeOrSettled.status === 'SETTLED') {
                return { replay: activeOrSettled, claimedPayment: null, createdProcessing: false };
              }
              throw new ConflictException('Settlement already in progress for this shift');
            }

            const targetPending = resolvedOrderId
              ? await tx.payment.findFirst({
                  where: { shiftId: params.shiftId, gatewayOrderId: resolvedOrderId },
                })
              : await tx.payment.findFirst({
                  where: { shiftId: params.shiftId, status: 'PENDING' },
                  orderBy: { createdAt: 'desc' },
                });

            if (resolvedOrderId && !targetPending) {
              throw new NotFoundException('Checkout order not found for this shift');
            }

            if (targetPending) {
              const claimed = await tx.payment.updateMany({
                where: { id: targetPending.id, status: 'PENDING' },
                data: { status: 'PROCESSING' },
              });
              if (claimed.count === 0) {
                throw new ConflictException('Payment settlement is already in progress or closed');
              }
              await tx.payment.updateMany({
                where: {
                  shiftId: params.shiftId,
                  id: { not: targetPending.id },
                  status: 'PENDING',
                },
                data: {
                  status: 'FAILED',
                  failureReason: 'Superseded by concurrent settlement',
                },
              });
              return { replay: null, claimedPayment: targetPending, createdProcessing: false };
            }

            const invoiceNumber = `PS-INV-${new Date().getFullYear()}-${Math.floor(100000 + Math.random() * 900000)}`;
            const gatewayOrderId = `order_rzp_${uuid().replace(/-/g, '').slice(0, 14)}`;
            const createdProcessingPayment = await tx.payment.create({
              data: {
                shiftId: params.shiftId,
                businessId: shift.businessId,
                grossWageAmount: quote!.grossWageAmount,
                platformFeeAmount: quote!.platformFeeAmount,
                gstOnFeeAmount: quote!.gstOnFeeAmount,
                totalPaidAmount: quote!.totalPaidAmount,
                provider: this.adapters.isLiveGateway()
                  ? 'razorpay_route'
                  : process.env.PAYMENT_PROVIDER || 'razorpay_sandbox',
                gatewayOrderId,
                invoiceNumber,
                status: 'PROCESSING',
              },
            });
            return { replay: null, claimedPayment: createdProcessingPayment, createdProcessing: true };
          });

          if (claimResult.replay) {
            return this.formatIdempotentReplay(claimResult.replay);
          }

          const claimedPayment = claimResult.claimedPayment!;

          let settlement: Awaited<ReturnType<AdaptersService['executeSplitSettlement']>>;
          try {
            settlement = await this.adapters.executeSplitSettlement({
              shiftId: params.shiftId,
              totalAmount: quote!.totalPaidAmount,
              grossWages: quote!.grossWageAmount,
              platformFee: quote!.platformFeeAmount,
              gstOnFee: quote!.gstOnFeeAmount,
              gatewayOrderId: resolvedOrderId || claimedPayment.gatewayOrderId,
              gatewayPaymentId: resolvedPaymentId,
              invoiceNumber: claimedPayment.invoiceNumber,
              workerTransfers: quote!.workerPayouts.map((w) => ({
                workerUserId: w.app.worker.userId,
                workerId: w.app.workerId,
                applicationId: w.app.id,
                upiVpa: w.app.worker.upiVpa,
                razorpayAccountId: w.app.worker.razorpayAccountId,
                amount: w.wage,
              })),
            });
          } catch (err) {
            if (claimResult.createdProcessing) {
              await this.prisma.payment
                .deleteMany({ where: { id: claimedPayment.id, status: 'PROCESSING' } })
                .catch(() => undefined);
            } else {
              await this.prisma.payment
                .updateMany({
                  where: { id: claimedPayment.id, status: 'PROCESSING' },
                  data: { status: 'PENDING' },
                })
                .catch(() => undefined);
            }
            throw err;
          }

          const txResult = await this.prisma.$transaction(async (tx) => {
            const existingSettledInTx = await tx.payment.findFirst({
              where: { shiftId: params.shiftId, status: 'SETTLED' },
              include: { payoutTransfers: true },
            });
            if (existingSettledInTx) {
              return { replay: existingSettledInTx, payment: existingSettledInTx, transfers: existingSettledInTx.payoutTransfers };
            }

            const transition = await tx.payment.updateMany({
              where: { id: claimedPayment.id, status: 'PROCESSING' },
              data: {
                grossWageAmount: quote!.grossWageAmount,
                platformFeeAmount: quote!.platformFeeAmount,
                gstOnFeeAmount: quote!.gstOnFeeAmount,
                totalPaidAmount: quote!.totalPaidAmount,
                provider: settlement.provider,
                gatewayOrderId: settlement.gatewayOrderId,
                gatewayPaymentId: settlement.gatewayPaymentId,
                gatewaySignature: verifiedSignature || null,
                splitSettlementRef: settlement.splitSettlementRef,
                invoiceNumber: settlement.invoiceNumber,
                status: 'SETTLED',
                failureReason: null,
                paidAt: settlement.settledAt,
              },
            });
            if (transition.count === 0) {
              const settledNow = await tx.payment.findFirst({
                where: { shiftId: params.shiftId, status: 'SETTLED' },
                include: { payoutTransfers: true },
              });
              if (settledNow) {
                return { replay: settledNow, payment: settledNow, transfers: settledNow.payoutTransfers };
              }
              throw new ConflictException('Concurrent settlement conflict');
            }
            const payRecord = (await tx.payment.findUnique({ where: { id: claimedPayment.id } }))!;

          // Double-entry balancing DEBIT leg on ESCROW_GATEWAY
          const escrowAcc = await tx.ledgerAccount.upsert({
            where: { code: 'ESCROW_GATEWAY' },
            update: { balance: { increment: quote!.totalPaidAmount } },
            create: { code: 'ESCROW_GATEWAY', type: 'ESCROW', balance: quote!.totalPaidAmount },
          });
          await tx.ledgerEntry.create({
            data: {
              accountId: escrowAcc.id,
              referenceId: payRecord.id,
              direction: 'DEBIT',
              amount: quote!.totalPaidAmount,
              description: `Gateway capture (${settlement.gatewayPaymentId}) for ${settlement.invoiceNumber}`,
            },
          });

          const platformAcc = await tx.ledgerAccount.upsert({
            where: { code: 'PLATFORM_REVENUE' },
            update: { balance: { increment: quote!.platformFeeAmount } },
            create: { code: 'PLATFORM_REVENUE', type: 'REVENUE', balance: quote!.platformFeeAmount },
          });
          await tx.ledgerEntry.create({
            data: {
              accountId: platformAcc.id,
              referenceId: payRecord.id,
              direction: 'CREDIT',
              amount: quote!.platformFeeAmount,
              description: `Success fee (${quote!.feePct}%) for shift ${shift.title}`,
            },
          });

          const gstAcc = await tx.ledgerAccount.upsert({
            where: { code: 'GST_PAYABLE' },
            update: { balance: { increment: quote!.gstOnFeeAmount } },
            create: { code: 'GST_PAYABLE', type: 'LIABILITY', balance: quote!.gstOnFeeAmount },
          });
          await tx.ledgerEntry.create({
            data: {
              accountId: gstAcc.id,
              referenceId: payRecord.id,
              direction: 'CREDIT',
              amount: quote!.gstOnFeeAmount,
              description: `18% GST on platform fee (${settlement.invoiceNumber})`,
            },
          });

          const createdTransfers: PayoutTransfer[] = [];
          for (let i = 0; i < quote!.workerPayouts.length; i++) {
            const { app, wage } = quote!.workerPayouts[i];
            const trfMeta = settlement.transfers[i];
            const wAcc = await tx.ledgerAccount.upsert({
              where: { code: `WORKER_${app.worker.userId}` },
              update: { balance: { increment: wage } },
              create: {
                code: `WORKER_${app.worker.userId}`,
                userId: app.worker.userId,
                type: 'LIABILITY',
                balance: wage,
              },
            });
            await tx.ledgerEntry.create({
              data: {
                accountId: wAcc.id,
                referenceId: payRecord.id,
                direction: 'CREDIT',
                amount: wage,
                description: `Earned shift wage (${app.worker.upiVpa || 'Wallet'}) · ${trfMeta.utr || trfMeta.status} · ${shift.title}`,
              },
            });

            const payoutTransfer = await tx.payoutTransfer.create({
              data: {
                paymentId: payRecord.id,
                workerId: app.workerId,
                applicationId: app.id,
                amountInr: wage,
                upiVpa: app.worker.upiVpa,
                provider: settlement.provider,
                providerTransferId: trfMeta.providerTransferId,
                utr: trfMeta.utr,
                status: trfMeta.status,
                failureReason: trfMeta.failureReason,
                processedAt: trfMeta.status === 'PROCESSED' ? settlement.settledAt : null,
              },
            });
            createdTransfers.push(payoutTransfer);

            await tx.shiftApplication.update({
              where: { id: app.id },
              data: { status: 'SETTLED' },
            });
            await tx.workerProfile.update({
              where: { id: app.workerId },
              data: { completedShifts: { increment: 1 } },
            });
          }

          await tx.shift.update({
            where: { id: params.shiftId },
            data: { status: 'SETTLED' },
          });

          return { replay: null, payment: payRecord, transfers: createdTransfers };
        });

        if (txResult.replay) {
          return this.formatIdempotentReplay(txResult.replay);
        }

        const { payment, transfers } = txResult;

        // Isolate post-commit notifications & realtime broadcasts so provider outages never abort settled DB state
        for (let i = 0; i < quote!.workerPayouts.length; i++) {
          const { app, wage } = quote!.workerPayouts[i];
          const trf = transfers[i];
          const utrText = trf.utr ? `UTR: ${trf.utr}, ` : `Status: ${trf.status}, `;
          try {
            await this.adapters.notifyUser(
              app.worker.userId,
              'PUSH',
              trf.status === 'FAILED' ? 'Payout Transfer Attention Needed' : 'Shift Payout Settled!',
              trf.status === 'FAILED'
                ? `₹${wage} earned for "${shift.title}" (${settlement.invoiceNumber}), but bank transfer needs retry.`
                : `₹${wage} credited via split settlement (${utrText}${settlement.invoiceNumber}).`,
              { shiftId: params.shiftId, paymentId: payment.id, utr: trf.utr, transferStatus: trf.status },
            );
          } catch (err) {
            this.logger.warn(`Post-settlement notifyUser failed: ${(err as Error).message}`);
          }
          try {
            this.realtime.emitWorkerEvent(app.worker.id, 'payout_settled', {
              shiftId: params.shiftId,
              amount: wage,
              utr: trf.utr,
              status: trf.status,
            });
          } catch (err) {
            this.logger.warn(`Post-settlement emitWorkerEvent failed: ${(err as Error).message}`);
          }
        }

        try {
          this.realtime.emitShiftUpdate(params.shiftId, 'shift_settled', {
            payment,
            payoutTransfers: transfers,
          });
        } catch (err) {
          this.logger.warn(`Post-settlement emitShiftUpdate failed: ${(err as Error).message}`);
        }

        return {
          payment,
          payoutTransfers: transfers,
          feePercentApplied: quote!.feePct,
          zeroFeeTrialApplied: quote!.isZeroFeeTrial,
          workerPayouts: quote!.workerPayouts.map((w, idx) => ({
            workerId: w.app.workerId,
            workerName: w.app.worker.fullName,
            upiVpa: w.app.worker.upiVpa,
            netWage: w.wage,
            utr: transfers[idx]?.status === 'PROCESSED' ? transfers[idx]?.utr : null,
            status: transfers[idx]?.status,
            failureReason: transfers[idx]?.failureReason || null,
          })),
        };
        }),
    );
  }

  async getShiftPaymentStatus(user: AuthUser, shiftId: string) {
    const shift = await this.prisma.shift.findUnique({
      where: { id: shiftId },
      include: {
        business: true,
        payments: {
          include: { payoutTransfers: true },
          orderBy: { createdAt: 'desc' },
        },
      },
    });
    if (!shift) throw new NotFoundException('Shift not found');
    if (user.role === 'BUSINESS' && shift.business.userId !== user.userId) {
      throw new ForbiddenException('Not your shift');
    }

    const latestPayment = shift.payments[0] || null;
    return {
      shiftId: shift.id,
      shiftStatus: shift.status,
      latestPayment,
      payments: shift.payments,
      payoutTransfers: latestPayment?.payoutTransfers || [],
    };
  }

  async retryPayoutTransfer(user: AuthUser, transferId: string) {
    const transfer = await this.prisma.payoutTransfer.findUnique({
      where: { id: transferId },
      include: {
        payment: { include: { business: true } },
        worker: true,
      },
    });
    if (!transfer) throw new NotFoundException('Payout transfer not found');
    if (user.role === 'BUSINESS' && transfer.payment.business.userId !== user.userId) {
      throw new ForbiddenException('Not authorized to retry this payout transfer');
    }
    if (transfer.payment.status !== 'SETTLED') {
      throw new BadRequestException('Cannot retry transfer for an unsettled payment');
    }
    if (transfer.status === 'RETRYING') {
      throw new ConflictException('Payout transfer retry already in progress');
    }
    if (!['FAILED', 'REVERSED'].includes(transfer.status)) {
      throw new BadRequestException(`Transfer status is ${transfer.status}; only FAILED or REVERSED transfers can be retried`);
    }

    const claimed = await this.prisma.payoutTransfer.updateMany({
      where: { id: transferId, status: { in: ['FAILED', 'REVERSED'] } },
      data: { status: 'RETRYING', failureReason: null },
    });
    if (claimed.count === 0) {
      throw new ConflictException('Payout transfer retry already in progress');
    }

    let retryResult: Awaited<ReturnType<AdaptersService['createSingleRouteTransfer']>>;
    try {
      retryResult = await this.adapters.createSingleRouteTransfer({
        gatewayPaymentId: transfer.payment.gatewayPaymentId || transfer.payment.gatewayOrderId,
        workerUserId: transfer.worker.userId,
        workerId: transfer.workerId,
        applicationId: transfer.applicationId,
        upiVpa: transfer.worker.upiVpa,
        razorpayAccountId: transfer.worker.razorpayAccountId,
        amount: transfer.amountInr,
        invoiceNumber: transfer.payment.invoiceNumber,
      });
    } catch (err) {
      await this.prisma.payoutTransfer
        .updateMany({
          where: { id: transfer.id, status: 'RETRYING' },
          data: {
            status: 'FAILED',
            failureReason: (err as Error).message || 'Payout transfer retry failed',
          },
        })
        .catch(() => undefined);
      throw err;
    }

    const updated = await this.prisma.payoutTransfer.update({
      where: { id: transfer.id },
      data: {
        provider: retryResult.provider,
        providerTransferId: retryResult.providerTransferId ?? transfer.providerTransferId,
        utr: retryResult.status === 'PROCESSED' ? retryResult.utr : null,
        status: retryResult.status,
        failureReason: retryResult.failureReason,
        processedAt: retryResult.status === 'PROCESSED' ? new Date() : null,
      },
    });

    try {
      this.realtime.emitWorkerEvent(transfer.workerId, 'payout_transfer_updated', updated);
    } catch {
      // Ignore realtime errors
    }

    return updated;
  }

  async handleGatewayWebhook(rawBody: string | Buffer, signature: string) {
    if (!this.adapters.verifyWebhookSignature(rawBody, signature)) {
      throw new UnauthorizedException('Invalid gateway webhook signature');
    }

    const text = typeof rawBody === 'string' ? rawBody : rawBody.toString('utf8');
    const event = JSON.parse(text) as {
      event: string;
      payload?: {
        payment?: {
          entity?: {
            id?: string;
            order_id?: string;
            amount?: number;
            currency?: string;
            error_description?: string;
            error_reason?: string;
          };
        };
        order?: { entity?: { id?: string; amount?: number; currency?: string } };
        transfer?: {
          entity?: {
            id?: string;
            settlement_id?: string;
            settlement_utr?: string;
            utr?: string;
            failure_reason?: string;
          };
        };
      };
    };

    if (event.event === 'payment.captured' || event.event === 'order.paid') {
      const paymentEntity = event.payload?.payment?.entity;
      const orderEntity = event.payload?.order?.entity;
      const orderId = paymentEntity?.order_id || orderEntity?.id;
      const paymentId = paymentEntity?.id;
      if (!orderId) return { ok: true, ignored: 'missing_order_id' };

      const payment = await this.prisma.payment.findUnique({ where: { gatewayOrderId: orderId } });
      if (!payment) return { ok: true, ignored: 'unknown_order' };

      const whCurrency = paymentEntity?.currency || orderEntity?.currency;
      if (whCurrency && whCurrency.toUpperCase() !== 'INR') {
        throw new BadRequestException(`Unsupported webhook currency (${whCurrency}); expected INR`);
      }

      const whAmount = paymentEntity?.amount ?? orderEntity?.amount;
      if (whAmount !== undefined && Number(whAmount) !== Math.round(payment.totalPaidAmount * 100)) {
        throw new BadRequestException('Webhook payment amount mismatch');
      }

      if (this.adapters.isLiveGateway() && !paymentId) {
        return { ok: true, ignored: 'missing_payment_id' };
      }

      const settled = await this.settleShiftOrCheckout({
        shiftId: payment.shiftId,
        orderId,
        paymentId: paymentId || `pay_wh_${Date.now().toString(36)}`,
        skipSignatureCheck: true,
      });
      return { ok: true, event: event.event, paymentStatus: settled.payment.status };
    }

    if (event.event === 'payment.failed') {
      const orderId = event.payload?.payment?.entity?.order_id;
      const paymentId = event.payload?.payment?.entity?.id;
      if (!orderId) return { ok: true, ignored: 'missing_order_id' };

      const reason =
        event.payload?.payment?.entity?.error_description ||
        event.payload?.payment?.entity?.error_reason ||
        'Gateway payment failed';

      await this.prisma.payment.updateMany({
        where: { gatewayOrderId: orderId, status: 'PENDING' },
        data: {
          status: 'FAILED',
          gatewayPaymentId: paymentId || undefined,
          failureReason: reason,
        },
      });
      return { ok: true, event: event.event, paymentStatus: 'FAILED', failureReason: reason };
    }

    if (
      event.event === 'transfer.processed' ||
      event.event === 'transfer.failed' ||
      event.event === 'transfer.reversed'
    ) {
      const trf = event.payload?.transfer?.entity;
      if (!trf?.id) return { ok: true, ignored: 'missing_transfer_id' };

      const existing = await this.prisma.payoutTransfer.findFirst({
        where: { providerTransferId: trf.id },
      });
      if (existing) {
        const nextStatus =
          event.event === 'transfer.processed'
            ? 'PROCESSED'
            : event.event === 'transfer.reversed'
              ? 'REVERSED'
              : 'FAILED';
        const resolvedUtr = trf.settlement_utr || trf.utr || existing.utr;
        const updated = await this.prisma.payoutTransfer.update({
          where: { id: existing.id },
          data: {
            status: nextStatus,
            utr: nextStatus === 'PROCESSED' ? resolvedUtr : null,
            failureReason:
              nextStatus === 'PROCESSED'
                ? null
                : trf.failure_reason || `Transfer ${nextStatus.toLowerCase()} at gateway`,
            processedAt: nextStatus === 'PROCESSED' ? new Date() : existing.processedAt,
          },
        });
        try {
          this.realtime.emitWorkerEvent(existing.workerId, 'payout_transfer_updated', updated);
        } catch {
          // Ignore realtime errors
        }
      }
      return { ok: true, event: event.event, transferId: trf.id };
    }

    return { ok: true, ignored: event.event };
  }
}
