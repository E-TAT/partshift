import * as crypto from 'crypto';
import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { v4 as uuid } from 'uuid';

@Injectable()
export class AdaptersService {
  constructor(private prisma: PrismaService) {}

  isLiveGateway(): boolean {
    return Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET);
  }

  getGatewayKeyId(): string {
    return process.env.RAZORPAY_KEY_ID || 'rzp_test_partshift_sandbox';
  }

  private getGatewayKeySecret(): string {
    return (
      process.env.RAZORPAY_KEY_SECRET ||
      process.env.SANDBOX_PAYMENT_SECRET ||
      'partshift_dev_razorpay_secret'
    );
  }

  private getWebhookSecret(): string {
    return (
      process.env.RAZORPAY_WEBHOOK_SECRET ||
      process.env.SANDBOX_WEBHOOK_SECRET ||
      'partshift_dev_webhook_secret'
    );
  }

  private timingSafeHmacMatch(payload: string | Buffer, signature: string, secret: string): boolean {
    if (!signature) return false;
    const expected = crypto.createHmac('sha256', secret).update(payload).digest('hex');
    const a = Buffer.from(expected, 'utf8');
    const b = Buffer.from(signature.trim(), 'utf8');
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  }

  computeSandboxCheckoutSignature(orderId: string, paymentId: string): string | null {
    if (this.isLiveGateway()) return null;
    return crypto
      .createHmac('sha256', this.getGatewayKeySecret())
      .update(`${orderId}|${paymentId}`)
      .digest('hex');
  }

  verifyCheckoutSignature(orderId: string, paymentId: string, signature: string): boolean {
    return this.timingSafeHmacMatch(`${orderId}|${paymentId}`, signature, this.getGatewayKeySecret());
  }

  verifyWebhookSignature(rawBody: string | Buffer, signature: string): boolean {
    return this.timingSafeHmacMatch(rawBody, signature, this.getWebhookSecret());
  }

  async sendOtp(phone: string, otp: string) {
    // In production: integrate MSG91 / Twilio / WhatsApp Business API
    console.log(`[OTP-SANDBOX] To=${phone} OTP=${otp}`);
    return { dispatched: true, channel: 'SANDBOX_SMS', devOtp: otp };
  }

  async notifyUser(
    userId: string,
    channel: 'PUSH' | 'WHATSAPP' | 'IN_APP',
    title: string,
    body: string,
    meta: Record<string, unknown> = {},
  ) {
    await this.prisma.notification.create({
      data: {
        userId,
        channel,
        title,
        body,
        metaJson: JSON.stringify(meta),
      },
    });
  }

  async verifyUpiVpa(upiVpa: string) {
    const valid = /^[a-zA-Z0-9.\-_]{2,}@[a-zA-Z]{2,}$/.test(upiVpa.trim());
    return {
      verified: valid,
      accountHolderName: valid ? 'Verified UPI Account' : null,
      provider: this.isLiveGateway() ? 'razorpay_route' : process.env.PAYMENT_PROVIDER || 'razorpay_sandbox',
    };
  }

  async createGatewayOrder(params: {
    shiftId: string;
    amountInr: number;
    receipt: string;
    notes?: Record<string, string>;
  }) {
    const amountPaise = Math.round(params.amountInr * 100);
    if (this.isLiveGateway()) {
      const auth = Buffer.from(`${this.getGatewayKeyId()}:${this.getGatewayKeySecret()}`).toString('base64');
      const res = await fetch('https://api.razorpay.com/v1/orders', {
        method: 'POST',
        headers: {
          Authorization: `Basic ${auth}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          amount: amountPaise,
          currency: 'INR',
          receipt: params.receipt.slice(0, 40),
          notes: { shiftId: params.shiftId, ...(params.notes || {}) },
        }),
      });
      if (!res.ok) {
        const errText = await res.text();
        throw new Error(`Razorpay order creation failed (${res.status}): ${errText}`);
      }
      const order = (await res.json()) as { id: string; amount: number; currency: string };
      return {
        gatewayOrderId: order.id,
        amountPaise: order.amount,
        currency: order.currency,
        keyId: this.getGatewayKeyId(),
        provider: 'razorpay_route',
        mode: 'live' as const,
      };
    }

    return {
      gatewayOrderId: `order_rzp_${uuid().replace(/-/g, '').slice(0, 14)}`,
      amountPaise,
      currency: 'INR',
      keyId: this.getGatewayKeyId(),
      provider: 'razorpay_sandbox',
      mode: 'sandbox' as const,
    };
  }

  async executeSplitSettlement(params: {
    shiftId: string;
    totalAmount: number;
    grossWages: number;
    platformFee: number;
    gstOnFee: number;
    gatewayOrderId?: string;
    gatewayPaymentId?: string;
    invoiceNumber?: string;
    workerTransfers: Array<{ workerUserId: string; workerId?: string; applicationId?: string; upiVpa: string | null; amount: number }>;
  }) {
    const orderId = params.gatewayOrderId || `order_rzp_${uuid().replace(/-/g, '').slice(0, 14)}`;
    const paymentId = params.gatewayPaymentId || `pay_rzp_${uuid().replace(/-/g, '').slice(0, 14)}`;
    const splitRef = `split_rzp_${uuid().replace(/-/g, '').slice(0, 14)}`;
    const invoiceNumber =
      params.invoiceNumber ||
      `PS-INV-${new Date().getFullYear()}-${Math.floor(100000 + Math.random() * 900000)}`;
    const provider = this.isLiveGateway()
      ? 'razorpay_route'
      : process.env.PAYMENT_PROVIDER || 'razorpay_sandbox';

    const transfers = params.workerTransfers.map((w) => ({
      workerUserId: w.workerUserId,
      workerId: w.workerId,
      applicationId: w.applicationId,
      upiVpa: w.upiVpa,
      amount: w.amount,
      provider,
      providerTransferId: `trf_rzp_${uuid().replace(/-/g, '').slice(0, 14)}`,
      utr: `UTRPS${Date.now().toString().slice(-6)}${Math.floor(1000 + Math.random() * 9000)}`,
      status: 'PROCESSED' as const,
    }));

    return {
      gatewayOrderId: orderId,
      gatewayPaymentId: paymentId,
      splitSettlementRef: splitRef,
      invoiceNumber,
      provider,
      settledAt: new Date(),
      transfers,
    };
  }
}
