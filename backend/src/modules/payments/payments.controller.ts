import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  NotFoundException,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { AuthUser, CurrentUser, JwtAuthGuard, Roles } from '../../common/auth.guard';
import { AdaptersService } from '../../integrations/adapters.service';
import { RealtimeGateway } from '../../realtime/realtime.gateway';

@Controller('payments')
@UseGuards(JwtAuthGuard)
export class PaymentsController {
  constructor(
    private prisma: PrismaService,
    private adapters: AdaptersService,
    private realtime: RealtimeGateway,
  ) {}

  @Post('shifts/:shiftId/settle')
  @Roles('BUSINESS', 'ADMIN')
  async settleShift(@CurrentUser() user: AuthUser, @Param('shiftId') shiftId: string) {
    const shift = await this.prisma.shift.findUnique({
      where: { id: shiftId },
      include: {
        business: true,
        applications: {
          where: { status: { in: ['APPROVED', 'CHECKED_OUT'] } },
          include: { worker: true, attendance: true },
        },
      },
    });

    if (!shift) throw new NotFoundException('Shift not found');
    if (user.role === 'BUSINESS' && shift.business.userId !== user.userId) {
      throw new ForbiddenException('Not your shift');
    }
    if (shift.applications.length === 0) {
      throw new BadRequestException('No approved or checked-out workers to settle for this shift');
    }

    // Determine applicable commission rate from Pricing Engine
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
      shift.business.zeroFeeUntil && shift.business.zeroFeeUntil.getTime() > Date.now();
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

    const grossWageAmount = workerPayouts.reduce((sum, p) => sum + p.wage, 0);
    const platformFeeAmount = Math.round(((grossWageAmount * feePct) / 100) * 100) / 100;
    const gstOnFeeAmount = Math.round(platformFeeAmount * 0.18 * 100) / 100;
    const totalPaidAmount = Math.round((grossWageAmount + platformFeeAmount + gstOnFeeAmount) * 100) / 100;

    const settlement = await this.adapters.executeSplitSettlement({
      shiftId,
      totalAmount: totalPaidAmount,
      grossWages: grossWageAmount,
      platformFee: platformFeeAmount,
      gstOnFee: gstOnFeeAmount,
      workerTransfers: workerPayouts.map((w) => ({
        workerUserId: w.app.worker.userId,
        upiVpa: w.app.worker.upiVpa,
        amount: w.wage,
      })),
    });

    const payment = await this.prisma.$transaction(async (tx) => {
      const payRecord = await tx.payment.create({
        data: {
          shiftId,
          businessId: shift.businessId,
          grossWageAmount,
          platformFeeAmount,
          gstOnFeeAmount,
          totalPaidAmount,
          gatewayOrderId: settlement.gatewayOrderId,
          gatewayPaymentId: settlement.gatewayPaymentId,
          splitSettlementRef: settlement.splitSettlementRef,
          invoiceNumber: settlement.invoiceNumber,
          status: 'SETTLED',
          paidAt: settlement.settledAt,
        },
      });

      // Double-entry ledger updates
      const platformAcc = await tx.ledgerAccount.upsert({
        where: { code: 'PLATFORM_REVENUE' },
        update: { balance: { increment: platformFeeAmount } },
        create: { code: 'PLATFORM_REVENUE', type: 'REVENUE', balance: platformFeeAmount },
      });
      await tx.ledgerEntry.create({
        data: {
          accountId: platformAcc.id,
          referenceId: payRecord.id,
          direction: 'CREDIT',
          amount: platformFeeAmount,
          description: `Success fee (${feePct}%) for shift ${shift.title}`,
        },
      });

      const gstAcc = await tx.ledgerAccount.upsert({
        where: { code: 'GST_PAYABLE' },
        update: { balance: { increment: gstOnFeeAmount } },
        create: { code: 'GST_PAYABLE', type: 'LIABILITY', balance: gstOnFeeAmount },
      });
      await tx.ledgerEntry.create({
        data: {
          accountId: gstAcc.id,
          referenceId: payRecord.id,
          direction: 'CREDIT',
          amount: gstOnFeeAmount,
          description: `18% GST on platform fee (${settlement.invoiceNumber})`,
        },
      });

      for (const { app, wage } of workerPayouts) {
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
            description: `Instant UPI payout (${app.worker.upiVpa || 'Wallet'}) for ${shift.title}`,
          },
        });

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
        where: { id: shiftId },
        data: { status: 'SETTLED' },
      });

      return payRecord;
    });

    for (const { app, wage } of workerPayouts) {
      await this.adapters.notifyUser(
        app.worker.userId,
        'PUSH',
        'Instant Payout Settled!',
        `₹${wage} credited via split settlement (${settlement.invoiceNumber}).`,
        { shiftId, paymentId: payment.id },
      );
      this.realtime.emitWorkerEvent(app.worker.id, 'payout_settled', { shiftId, amount: wage });
    }

    this.realtime.emitShiftUpdate(shiftId, 'shift_settled', { payment });

    return {
      payment,
      feePercentApplied: feePct,
      zeroFeeTrialApplied: Boolean(isZeroFeeTrial),
      workerPayouts: workerPayouts.map((w) => ({
        workerId: w.app.workerId,
        workerName: w.app.worker.fullName,
        upiVpa: w.app.worker.upiVpa,
        netWage: w.wage,
      })),
    };
  }

  @Get('invoices/:paymentId')
  async getInvoice(@Param('paymentId') paymentId: string) {
    const payment = await this.prisma.payment.findUnique({
      where: { id: paymentId },
      include: { business: true, shift: { include: { venue: true } } },
    });
    if (!payment) throw new NotFoundException('Invoice not found');
    return payment;
  }

  @Get('invoices/:paymentId/html')
  async getInvoiceHtml(@Param('paymentId') paymentId: string) {
    const payment = await this.prisma.payment.findUnique({
      where: { id: paymentId },
      include: { business: true, shift: { include: { venue: true } } },
    });
    if (!payment) throw new NotFoundException('Invoice not found');

    const cgst = Math.round((payment.gstOnFeeAmount / 2) * 100) / 100;
    const sgst = Math.round((payment.gstOnFeeAmount - cgst) * 100) / 100;

    return {
      invoiceNumber: payment.invoiceNumber,
      html: `<!doctype html><html><head><meta charset="utf-8"><title>${payment.invoiceNumber}</title>
<style>body{font-family:system-ui,sans-serif;max-width:720px;margin:32px auto;color:#0f172a}table{width:100%;border-collapse:collapse;margin-top:16px}td,th{border:1px solid #e2e8f0;padding:10px;text-align:left}.right{text-align:right}</style></head>
<body><h2>PartShift Technologies — GST Tax Invoice</h2>
<p><strong>Invoice #:</strong> ${payment.invoiceNumber}<br/>
<strong>Billed To:</strong> ${payment.business.companyName} (GSTIN: ${payment.business.gstin || 'Unregistered'})<br/>
<strong>Shift:</strong> ${payment.shift.title} — ${payment.shift.venue.name}<br/>
<strong>SAC Code:</strong> 998519 (Manpower Supply & Platform Services)</p>
<table><tr><th>Description</th><th class="right">Amount (₹)</th></tr>
<tr><td>Gross Worker Wages (Split Routed to Workers)</td><td class="right">₹${payment.grossWageAmount.toFixed(2)}</td></tr>
<tr><td>PartShift Platform Success Fee</td><td class="right">₹${payment.platformFeeAmount.toFixed(2)}</td></tr>
<tr><td>CGST @ 9% on Platform Fee</td><td class="right">₹${cgst.toFixed(2)}</td></tr>
<tr><td>SGST @ 9% on Platform Fee</td><td class="right">₹${sgst.toFixed(2)}</td></tr>
<tr><th>Total Settled</th><th class="right">₹${payment.totalPaidAmount.toFixed(2)}</th></tr></table>
<p style="margin-top:20px;font-size:12px;color:#64748b">Gateway Ref: ${payment.gatewayPaymentId || payment.gatewayOrderId} • Split Ref: ${payment.splitSettlementRef || 'N/A'}</p>
</body></html>`,
    };
  }

  @Get('receipts/:applicationId')
  async getWorkerReceipt(@CurrentUser() user: AuthUser, @Param('applicationId') applicationId: string) {
    const app = await this.prisma.shiftApplication.findUnique({
      where: { id: applicationId },
      include: {
        worker: true,
        attendance: true,
        shift: { include: { venue: true, business: true, payments: true } },
      },
    });
    if (!app) throw new NotFoundException('Application not found');
    if (user.role === 'WORKER' && app.worker.userId !== user.userId) {
      throw new ForbiddenException('Not your payout receipt');
    }
    const scheduledHours = Math.max(
      1,
      (app.shift.endAt.getTime() - app.shift.startAt.getTime()) / (1000 * 3600),
    );
    const hours = app.attendance?.approvedMinutes
      ? app.attendance.approvedMinutes / 60
      : scheduledHours;
    const netWage =
      app.shift.payType === 'FIXED' ? app.shift.payRate : Math.round(hours * app.shift.payRate * 100) / 100;

    return {
      receiptId: `PS-RCPT-${app.id.slice(0, 8).toUpperCase()}`,
      workerName: app.worker.fullName,
      upiVpa: app.worker.upiVpa || 'PartShift Wallet',
      companyName: app.shift.business.companyName,
      shiftTitle: app.shift.title,
      venueName: app.shift.venue.name,
      approvedHours: Math.round(hours * 100) / 100,
      overtimeMinutes: app.attendance?.overtimeMinutes ?? 0,
      netWageInr: netWage,
      invoiceNumber: app.shift.payments?.[0]?.invoiceNumber || 'PENDING',
      settledAt: app.shift.payments?.[0]?.paidAt || app.updatedAt,
    };
  }

  @Post('applications/:appId/review')
  async submitReview(
    @CurrentUser() user: AuthUser,
    @Param('appId') appId: string,
    @Body() body: { rating: number; comment?: string; tags?: string[] },
  ) {
    if (!body.rating || body.rating < 1 || body.rating > 5) {
      throw new BadRequestException('Rating must be between 1 and 5');
    }

    const app = await this.prisma.shiftApplication.findUnique({
      where: { id: appId },
      include: { worker: true, shift: { include: { business: true } } },
    });
    if (!app) throw new NotFoundException('Application not found');

    const toUserId =
      user.userId === app.worker.userId ? app.shift.business.userId : app.worker.userId;

    const review = await this.prisma.review.upsert({
      where: { applicationId_fromUserId: { applicationId: appId, fromUserId: user.userId } },
      update: {
        rating: Math.round(body.rating),
        comment: body.comment || '',
        tagsJson: JSON.stringify(body.tags || []),
      },
      create: {
        applicationId: appId,
        fromUserId: user.userId,
        toUserId,
        rating: Math.round(body.rating),
        comment: body.comment || '',
        tagsJson: JSON.stringify(body.tags || []),
      },
    });

    // Update recipient average rating and reliability score
    const allReviews = await this.prisma.review.findMany({ where: { toUserId } });
    const avg =
      allReviews.reduce((sum, r) => sum + r.rating, 0) / Math.max(1, allReviews.length);
    const roundedAvg = Math.round(avg * 10) / 10;

    if (toUserId === app.worker.userId) {
      const nextReliability = Math.min(
        100,
        Math.max(40, Math.round((app.worker.reliabilityScore * 0.7 + (avg / 5) * 100 * 0.3) * 10) / 10),
      );
      const nextTier = nextReliability >= 92 ? 'GOLD' : nextReliability >= 80 ? 'SILVER' : 'STANDARD';
      await this.prisma.workerProfile.update({
        where: { id: app.workerId },
        data: { avgRating: roundedAvg, reliabilityScore: nextReliability, tier: nextTier },
      });
    } else {
      await this.prisma.businessProfile.update({
        where: { id: app.shift.businessId },
        data: { avgRating: roundedAvg },
      });
    }

    return review;
  }
}
