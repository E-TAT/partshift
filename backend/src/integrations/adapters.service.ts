import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { v4 as uuid } from 'uuid';

@Injectable()
export class AdaptersService {
  constructor(private prisma: PrismaService) {}

  async sendOtp(phone: string, otp: string) {
    // In production: integrate MSG91 / Twilio / WhatsApp Business API
    console.log(`[OTP-SANDBOX] To=${phone} OTP=${otp}`);
    return { dispatched: true, channel: 'SANDBOX_SMS', devOtp: otp };
  }

  async notifyUser(userId: string, channel: 'PUSH' | 'WHATSAPP' | 'IN_APP', title: string, body: string, meta: Record<string, unknown> = {}) {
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
      provider: process.env.PAYMENT_PROVIDER || 'sandbox',
    };
  }

  async executeSplitSettlement(params: {
    shiftId: string;
    totalAmount: number;
    grossWages: number;
    platformFee: number;
    gstOnFee: number;
    workerTransfers: Array<{ workerUserId: string; upiVpa: string | null; amount: number }>;
  }) {
    const orderId = `order_ps_${uuid().slice(0, 12)}`;
    const paymentId = `pay_ps_${uuid().slice(0, 12)}`;
    const splitRef = `split_ps_${uuid().slice(0, 12)}`;
    const invoiceNumber = `PS-INV-${new Date().getFullYear()}-${Math.floor(100000 + Math.random() * 900000)}`;

    return {
      gatewayOrderId: orderId,
      gatewayPaymentId: paymentId,
      splitSettlementRef: splitRef,
      invoiceNumber,
      provider: process.env.PAYMENT_PROVIDER || 'sandbox',
      settledAt: new Date(),
    };
  }
}
