import * as crypto from 'crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { PayoutTransfer } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuthUser } from '../../common/auth.guard';
import { AdaptersService } from '../../integrations/adapters.service';
import { RealtimeGateway } from '../../realtime/realtime.gateway';

@Injectable()
export class SettlementService {
  constructor(
    private prisma: PrismaService,
    private adapters: AdaptersService,
    private realtime: RealtimeGateway,
  ) {}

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
    const existing = await this.prisma.idempotencyKey.findUnique({ where: { key: cleanKey } });
    if (existing) {
      if (existing.requestHash !== requestHash || existing.scope !== scope) {
        throw new ConflictException('Idempotency-Key reused with different request parameters');
      }
      return JSON.parse(existing.responseJson) as T;
    }

    const result = await fn();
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
    return result;
  }

  private async loadShiftQuote(shiftId: string, user?: AuthUser) {
    const shift = await this.prisma.shift.findUnique({
      where: { id: shiftId },
      include: {
        business: true,
        applications: {
          where: { status: { in: ['APPROVED', 'CHECKED_OUT'] } },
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

    if (shift.applications.length === 0) {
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

    const workerPayouts = shift.applications.map((app) => {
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

  async createCheckoutOrder(user: AuthUser, shiftId: string, idempotencyKey?: string) {
    return this.withIdempotency(
      idempotencyKey,
      'CHECKOUT_ORDER',
      { userId: user.userId, shiftId },
      async () => {
        const { shift, alreadySettled, quote } = await this.loadShiftQuote(shiftId, user);
        if (alreadySettled) {
          throw new BadRequestException('Shift payment is already settled');
        }

        const existingPending = shift.payments.find((p) => p.status === 'PENDING');
        if (existingPending && Math.abs(existingPending.totalPaidAmount - quote!.totalPaidAmount) < 0.01) {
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

        const payment = await this.prisma.payment.create({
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

        return {
          payment,
          order,
          breakdown: {
            grossWageAmount: quote!.grossWageAmount,
            platformFeeAmount: quote!.platformFeeAmount,
            gstOnFeeAmount: quote!.gstOnFeeAmount,
            totalPaidAmount: quote!.totalPaidAmount,
            feePercentApplied: quote!.feePct,
            zeroFeeTrialApplied: quote!.isZeroFeeTrial,
            workersCount: quote!.workerPayouts.length,
          },
        };
      },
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
    return this.withIdempotency(
      params.idempotencyKey,
      'SETTLE_SHIFT',
      {
        shiftId: params.shiftId,
        orderId: params.orderId || null,
        paymentId: params.paymentId || null,
      },
      async () => {
        const { shift, alreadySettled, quote } = await this.loadShiftQuote(params.shiftId, params.user);
        if (alreadySettled) {
          return {
            idempotentReplay: true,
            payment: alreadySettled,
            payoutTransfers: alreadySettled.payoutTransfers,
            feePercentApplied: null,
            zeroFeeTrialApplied: false,
            workerPayouts: alreadySettled.payoutTransfers.map((t) => ({
              workerId: t.workerId,
              upiVpa: t.upiVpa,
              netWage: t.amountInr,
              utr: t.utr,
              status: t.status,
            })),
          };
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

        const pendingPayment = resolvedOrderId
          ? shift.payments.find((p) => p.gatewayOrderId === resolvedOrderId)
          : shift.payments.find((p) => p.status === 'PENDING');

        const settlement = await this.adapters.executeSplitSettlement({
          shiftId: params.shiftId,
          totalAmount: quote!.totalPaidAmount,
          grossWages: quote!.grossWageAmount,
          platformFee: quote!.platformFeeAmount,
          gstOnFee: quote!.gstOnFeeAmount,
          gatewayOrderId: resolvedOrderId || pendingPayment?.gatewayOrderId,
          gatewayPaymentId: resolvedPaymentId,
          invoiceNumber: pendingPayment?.invoiceNumber,
          workerTransfers: quote!.workerPayouts.map((w) => ({
            workerUserId: w.app.worker.userId,
            workerId: w.app.workerId,
            applicationId: w.app.id,
            upiVpa: w.app.worker.upiVpa,
            amount: w.wage,
          })),
        });

        const { payment, transfers } = await this.prisma.$transaction(async (tx) => {
          const payRecord = pendingPayment
            ? await tx.payment.update({
                where: { id: pendingPayment.id },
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
                  paidAt: settlement.settledAt,
                },
              })
            : await tx.payment.create({
                data: {
                  shiftId: params.shiftId,
                  businessId: shift.businessId,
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
                  paidAt: settlement.settledAt,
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
                description: `Instant UPI payout (${app.worker.upiVpa || 'Wallet'}) · ${trfMeta.utr} · ${shift.title}`,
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
                processedAt: settlement.settledAt,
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

          return { payment: payRecord, transfers: createdTransfers };
        });

        for (let i = 0; i < quote!.workerPayouts.length; i++) {
          const { app, wage } = quote!.workerPayouts[i];
          const trf = transfers[i];
          await this.adapters.notifyUser(
            app.worker.userId,
            'PUSH',
            'Instant Payout Settled!',
            `₹${wage} credited via split settlement (UTR: ${trf.utr}, ${settlement.invoiceNumber}).`,
            { shiftId: params.shiftId, paymentId: payment.id, utr: trf.utr },
          );
          this.realtime.emitWorkerEvent(app.worker.id, 'payout_settled', {
            shiftId: params.shiftId,
            amount: wage,
            utr: trf.utr,
          });
        }

        this.realtime.emitShiftUpdate(params.shiftId, 'shift_settled', { payment, payoutTransfers: transfers });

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
            utr: transfers[idx]?.utr,
            status: transfers[idx]?.status,
          })),
        };
      },
    );
  }

  async handleGatewayWebhook(rawBody: string | Buffer, signature: string) {
    if (!this.adapters.verifyWebhookSignature(rawBody, signature)) {
      throw new UnauthorizedException('Invalid gateway webhook signature');
    }

    const text = typeof rawBody === 'string' ? rawBody : rawBody.toString('utf8');
    const event = JSON.parse(text) as {
      event: string;
      payload?: {
        payment?: { entity?: { id?: string; order_id?: string } };
        order?: { entity?: { id?: string } };
        transfer?: { entity?: { id?: string; settlement_id?: string; utr?: string; failure_reason?: string } };
      };
    };

    if (event.event === 'payment.captured' || event.event === 'order.paid') {
      const orderId = event.payload?.payment?.entity?.order_id || event.payload?.order?.entity?.id;
      const paymentId = event.payload?.payment?.entity?.id;
      if (!orderId) return { ok: true, ignored: 'missing_order_id' };

      const payment = await this.prisma.payment.findUnique({ where: { gatewayOrderId: orderId } });
      if (!payment) return { ok: true, ignored: 'unknown_order' };

      const settled = await this.settleShiftOrCheckout({
        shiftId: payment.shiftId,
        orderId,
        paymentId: paymentId || `pay_wh_${Date.now().toString(36)}`,
        skipSignatureCheck: true,
      });
      return { ok: true, event: event.event, paymentStatus: settled.payment.status };
    }

    if (event.event === 'transfer.processed' || event.event === 'transfer.failed') {
      const trf = event.payload?.transfer?.entity;
      if (!trf?.id) return { ok: true, ignored: 'missing_transfer_id' };
      const existing = await this.prisma.payoutTransfer.findFirst({
        where: { providerTransferId: trf.id },
      });
      if (existing) {
        await this.prisma.payoutTransfer.update({
          where: { id: existing.id },
          data: {
            status: event.event === 'transfer.processed' ? 'PROCESSED' : 'FAILED',
            utr: trf.utr || existing.utr,
            failureReason: trf.failure_reason || null,
            processedAt: event.event === 'transfer.processed' ? new Date() : existing.processedAt,
          },
        });
      }
      return { ok: true, event: event.event, transferId: trf.id };
    }

    return { ok: true, ignored: event.event };
  }
}
