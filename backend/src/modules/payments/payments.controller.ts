import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  Headers,
  NotFoundException,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { AuthUser, CurrentUser, JwtAuthGuard, Roles } from '../../common/auth.guard';
import { sanitizeStringArray, sanitizeText } from '../../common/input-sanitize.util';
import { AdaptersService } from '../../integrations/adapters.service';
import { SettlementService } from './settlement.service';
import { PARTSHIFT_BRAND_MARK_DATA_URI } from './brand-mark.constant';

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

@Controller('payments')
@UseGuards(JwtAuthGuard)
export class PaymentsController {
  constructor(
    private prisma: PrismaService,
    private settlement: SettlementService,
    private adapters: AdaptersService,
  ) {}

  @Post('shifts/:shiftId/checkout-order')
  @Roles('BUSINESS', 'ADMIN')
  async createCheckoutOrder(
    @CurrentUser() user: AuthUser,
    @Param('shiftId') shiftId: string,
    @Headers('idempotency-key') idempotencyKey?: string,
  ) {
    return this.settlement.createCheckoutOrder(user, shiftId, idempotencyKey);
  }

  @Post('shifts/:shiftId/verify-checkout')
  @Roles('BUSINESS', 'ADMIN')
  async verifyCheckout(
    @CurrentUser() user: AuthUser,
    @Param('shiftId') shiftId: string,
    @Body()
    body: {
      razorpay_order_id: string;
      razorpay_payment_id?: string;
      razorpay_signature?: string;
      sandboxAutoSign?: boolean;
    },
    @Headers('idempotency-key') idempotencyKey?: string,
  ) {
    if (body.sandboxAutoSign && (process.env.NODE_ENV === 'production' || this.adapters.isLiveGateway())) {
      throw new ForbiddenException('Sandbox auto-sign is disabled in production/live gateway mode');
    }

    return this.settlement.settleShiftOrCheckout({
      user,
      shiftId,
      orderId: body.razorpay_order_id,
      paymentId: body.razorpay_payment_id,
      signature: body.razorpay_signature,
      sandboxAutoSign: body.sandboxAutoSign,
      idempotencyKey,
    });
  }

  @Post('shifts/:shiftId/settle')
  @Roles('BUSINESS', 'ADMIN')
  async settleShift(
    @CurrentUser() user: AuthUser,
    @Param('shiftId') shiftId: string,
    @Headers('idempotency-key') idempotencyKey?: string,
  ) {
    if (process.env.NODE_ENV === 'production' || this.adapters.isLiveGateway()) {
      throw new ForbiddenException(
        'Direct settlement is disabled in production/live gateway mode; complete Razorpay checkout instead',
      );
    }
    return this.settlement.settleShiftOrCheckout({ user, shiftId, idempotencyKey });
  }

  @Get('shifts/:shiftId/status')
  @Roles('BUSINESS', 'ADMIN')
  async getShiftPaymentStatus(
    @CurrentUser() user: AuthUser,
    @Param('shiftId') shiftId: string,
  ) {
    return this.settlement.getShiftPaymentStatus(user, shiftId);
  }

  @Post('transfers/:transferId/retry')
  @Roles('BUSINESS', 'ADMIN')
  async retryTransfer(
    @CurrentUser() user: AuthUser,
    @Param('transferId') transferId: string,
  ) {
    return this.settlement.retryPayoutTransfer(user, transferId);
  }

  @Get('invoices/:paymentId')
  @Roles('BUSINESS', 'ADMIN')
  async getInvoice(@CurrentUser() user: AuthUser, @Param('paymentId') paymentId: string) {
    const payment = await this.prisma.payment.findUnique({
      where: { id: paymentId },
      include: { business: true, shift: { include: { venue: true } }, payoutTransfers: true },
    });
    if (!payment) throw new NotFoundException('Invoice not found');
    if (user.role === 'BUSINESS' && payment.business.userId !== user.userId) {
      throw new ForbiddenException('Not authorized to view this invoice');
    }
    return payment;
  }

  @Get('invoices/:paymentId/html')
  @Roles('BUSINESS', 'ADMIN')
  async getInvoiceHtml(@CurrentUser() user: AuthUser, @Param('paymentId') paymentId: string) {
    const payment = await this.prisma.payment.findUnique({
      where: { id: paymentId },
      include: { business: true, shift: { include: { venue: true } } },
    });
    if (!payment) throw new NotFoundException('Invoice not found');
    if (user.role === 'BUSINESS' && payment.business.userId !== user.userId) {
      throw new ForbiddenException('Not authorized to view this invoice');
    }

    const cgst = Math.round((payment.gstOnFeeAmount / 2) * 100) / 100;
    const sgst = Math.round((payment.gstOnFeeAmount - cgst) * 100) / 100;

    return {
      invoiceNumber: payment.invoiceNumber,
      html: `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:;"><title>${escapeHtml(payment.invoiceNumber)}</title>
<style>body{font-family:system-ui,-apple-system,sans-serif;max-width:720px;margin:32px auto;color:#0f172a;padding:0 16px}.brand-bar{display:flex;align-items:center;gap:12px;padding-bottom:14px;margin-bottom:18px;border-bottom:2px solid #e2e8f0}.brand-badge{width:40px;height:40px;border-radius:10px;background:#292C30;display:inline-flex;align-items:center;justify-content:center;flex-shrink:0}.brand-badge img{width:28px;height:28px;display:block}table{width:100%;border-collapse:collapse;margin-top:16px}td,th{border:1px solid #e2e8f0;padding:10px;text-align:left}.right{text-align:right}</style></head>
<body><div class="brand-bar"><span class="brand-badge"><img src="${PARTSHIFT_BRAND_MARK_DATA_URI}" alt="PARTSHIFT logo"/></span><div><div style="font-size:12px;font-weight:700;letter-spacing:0.06em;color:#16804D">PARTSHIFT</div><h2 style="margin:2px 0 0;font-size:19px">PartShift Technologies — GST Tax Invoice</h2></div></div>
<p><strong>Invoice #:</strong> ${escapeHtml(payment.invoiceNumber)}<br/>
<strong>Billed To:</strong> ${escapeHtml(payment.business.companyName)} (GSTIN: ${escapeHtml(payment.business.gstin || 'Unregistered')})<br/>
<strong>Shift:</strong> ${escapeHtml(payment.shift.title)} — ${escapeHtml(payment.shift.venue.name)}<br/>
<strong>SAC Code:</strong> 998519 (Manpower Supply &amp; Platform Services)</p>
<table><tr><th>Description</th><th class="right">Amount (₹)</th></tr>
<tr><td>Gross Worker Wages (Split Routed to Workers)</td><td class="right">₹${payment.grossWageAmount.toFixed(2)}</td></tr>
<tr><td>PartShift Platform Success Fee</td><td class="right">₹${payment.platformFeeAmount.toFixed(2)}</td></tr>
<tr><td>CGST @ 9% on Platform Fee</td><td class="right">₹${cgst.toFixed(2)}</td></tr>
<tr><td>SGST @ 9% on Platform Fee</td><td class="right">₹${sgst.toFixed(2)}</td></tr>
<tr><th>Total Settled</th><th class="right">₹${payment.totalPaidAmount.toFixed(2)}</th></tr></table>
<p style="margin-top:20px;font-size:12px;color:#64748b">Gateway Ref: ${escapeHtml(payment.gatewayPaymentId || payment.gatewayOrderId)} • Split Ref: ${escapeHtml(payment.splitSettlementRef || 'N/A')}</p>
</body></html>`,
    };
  }

  @Get('receipts/:applicationId')
  @Roles('WORKER', 'BUSINESS', 'ADMIN')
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
    if (user.role === 'BUSINESS' && app.shift.business.userId !== user.userId) {
      throw new ForbiddenException('Not your shift payout receipt');
    }
    const scheduledHours = Math.max(
      1,
      (app.shift.endAt.getTime() - app.shift.startAt.getTime()) / (1000 * 3600),
    );
    const hours = app.attendance?.approvedMinutes
      ? app.attendance.approvedMinutes / 60
      : scheduledHours;
    const computedWage =
      app.shift.payType === 'FIXED' ? app.shift.payRate : Math.round(hours * app.shift.payRate * 100) / 100;
    const transfer = await this.prisma.payoutTransfer.findFirst({
      where: { applicationId },
      orderBy: { createdAt: 'desc' },
    });
    const settledPayment =
      app.shift.payments?.find((p) => p.status === 'SETTLED') || app.shift.payments?.[0];

    return {
      receiptId: `PS-RCPT-${app.id.slice(0, 8).toUpperCase()}`,
      workerName: app.worker.fullName,
      upiVpa: app.worker.upiVpa || 'PartShift Wallet',
      companyName: app.shift.business.companyName,
      shiftTitle: app.shift.title,
      venueName: app.shift.venue.name,
      approvedHours: Math.round(hours * 100) / 100,
      overtimeMinutes: app.attendance?.overtimeMinutes ?? 0,
      netWageInr: transfer?.amountInr ?? computedWage,
      invoiceNumber: settledPayment?.invoiceNumber || 'PENDING',
      utr: transfer?.status === 'PROCESSED' ? transfer.utr : null,
      transferStatus: transfer?.status || 'PENDING',
      failureReason: transfer?.failureReason || null,
      providerTransferId: transfer?.providerTransferId || null,
      settledAt: transfer?.processedAt || settledPayment?.paidAt || app.updatedAt,
    };
  }

  @Post('applications/:appId/review')
  @Roles('WORKER', 'BUSINESS')
  async submitReview(
    @CurrentUser() user: AuthUser,
    @Param('appId') appId: string,
    @Body() body: { rating: number; comment?: string; tags?: string[] },
  ) {
    const rawRating = Number(body?.rating);
    if (!Number.isFinite(rawRating) || rawRating < 1 || rawRating > 5) {
      throw new BadRequestException('Rating must be between 1 and 5');
    }
    const cleanComment = sanitizeText(body?.comment, 'comment', { maxLength: 1000 });
    const cleanTags = body?.tags !== undefined ? sanitizeStringArray(body.tags, 'tags', 10, 40) : [];

    const app = await this.prisma.shiftApplication.findUnique({
      where: { id: appId },
      include: { worker: true, shift: { include: { business: true } } },
    });
    if (!app) throw new NotFoundException('Application not found');

    const isParticipant =
      user.userId === app.worker.userId || user.userId === app.shift.business.userId;
    if (!isParticipant) {
      throw new ForbiddenException('Only the assigned worker or employer can submit a review for this application');
    }

    if (!['CHECKED_OUT', 'APPROVED', 'SETTLED'].includes(app.status)) {
      throw new BadRequestException('Reviews can only be submitted after shift checkout or settlement');
    }

    const toUserId =
      user.userId === app.worker.userId ? app.shift.business.userId : app.worker.userId;
    const boundedRating = Math.min(5, Math.max(1, Math.round(rawRating)));

    const review = await this.prisma.review.upsert({
      where: { applicationId_fromUserId: { applicationId: appId, fromUserId: user.userId } },
      update: {
        rating: boundedRating,
        comment: cleanComment,
        tagsJson: JSON.stringify(cleanTags),
      },
      create: {
        applicationId: appId,
        fromUserId: user.userId,
        toUserId,
        rating: boundedRating,
        comment: cleanComment,
        tagsJson: JSON.stringify(cleanTags),
      },
    });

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
