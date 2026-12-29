import * as crypto from 'crypto';
import {
  BadRequestException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { v4 as uuid } from 'uuid';

@Injectable()
export class AdaptersService {
  private readonly logger = new Logger(AdaptersService.name);
  private fcmTokenCache: { cacheKey: string; accessToken: string; expiresAtMs: number } | null = null;

  constructor(private prisma: PrismaService) {}

  private isPlaceholder(val?: string | null): boolean {
    if (!val) return true;
    const trimmed = val.trim();
    if (!trimmed) return true;
    return /replace_with|<[^>]+>|change_me|your-/i.test(trimmed);
  }

  isLiveGateway(): boolean {
    const mode = process.env.RAZORPAY_MODE ?? 'test';
    const key = process.env.RAZORPAY_KEY_ID;
    const secret = process.env.RAZORPAY_KEY_SECRET;
    if (mode === 'sandbox' && !key && !secret && process.env.NODE_ENV !== 'production') return false;
    if (!key && !secret && !process.env.RAZORPAY_MODE && process.env.NODE_ENV !== 'production') return false;
    if (!['test', 'live'].includes(mode) || !key?.startsWith('rzp_' + mode + '_') ||
        this.isPlaceholder(key) || this.isPlaceholder(secret) ||
        (mode === 'live' && this.isPlaceholder(process.env.RAZORPAY_WEBHOOK_SECRET))) {
      throw new ServiceUnavailableException('Razorpay credentials missing or inconsistent with RAZORPAY_MODE');
    }
    return true;
  }

  getGatewayKeyId(): string {
    return process.env.RAZORPAY_KEY_ID || 'rzp_test_partshift_sandbox';
  }

  private getGatewayKeySecret(): string {
    const configured = process.env.RAZORPAY_KEY_SECRET?.trim();
    if (configured && !this.isPlaceholder(configured)) {
      return configured;
    }
    if (process.env.NODE_ENV === 'production') {
      throw new ServiceUnavailableException('RAZORPAY_KEY_SECRET is required in production');
    }
    return process.env.SANDBOX_PAYMENT_SECRET || 'partshift_dev_razorpay_secret';
  }

  private getWebhookSecret(): string {
    const configured = process.env.RAZORPAY_WEBHOOK_SECRET?.trim();
    if (configured && !this.isPlaceholder(configured)) {
      return configured;
    }
    if (process.env.NODE_ENV === 'production') {
      throw new ServiceUnavailableException('RAZORPAY_WEBHOOK_SECRET is required in production');
    }
    return process.env.SANDBOX_WEBHOOK_SECRET || 'partshift_dev_webhook_secret';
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

  private normalizePhoneDigits(phone: string): string {
    const digits = phone.replace(/\D/g, '');
    if (digits.length === 10) return `91${digits}`;
    return digits;
  }

  private hasLiveWhatsAppCreds(): boolean {
    return (
      !this.isPlaceholder(process.env.WHATSAPP_ACCESS_TOKEN) &&
      !this.isPlaceholder(process.env.WHATSAPP_PHONE_NUMBER_ID)
    );
  }

  private hasLiveMsg91Creds(): boolean {
    return (
      !this.isPlaceholder(process.env.MSG91_AUTH_KEY) &&
      !this.isPlaceholder(process.env.MSG91_TEMPLATE_ID)
    );
  }

  private hasFirebaseCreds(): boolean {
    return Boolean(
      process.env.FIREBASE_PROJECT_ID &&
        process.env.FIREBASE_CLIENT_EMAIL &&
        process.env.FIREBASE_PRIVATE_KEY,
    );
  }

  isApnsConfigured(): boolean {
    return Boolean(
      process.env.APNS_KEY_ID &&
        process.env.APNS_TEAM_ID &&
        process.env.APNS_PRIVATE_KEY,
    );
  }

  buildWhatsAppOtpPayload(phone: string, otp: string) {
    const templateName = process.env.WHATSAPP_OTP_TEMPLATE || 'partshift_otp_auth';
    const languageCode = process.env.WHATSAPP_OTP_LANG || 'en';
    return {
      messaging_product: 'whatsapp' as const,
      recipient_type: 'individual' as const,
      to: this.normalizePhoneDigits(phone),
      type: 'template' as const,
      template: {
        name: templateName,
        language: { code: languageCode },
        components: [
          {
            type: 'body' as const,
            parameters: [{ type: 'text' as const, text: otp }],
          },
          {
            type: 'button' as const,
            sub_type: 'url' as const,
            index: '0',
            parameters: [{ type: 'text' as const, text: otp }],
          },
        ],
      },
    };
  }

  buildFcmMessagePayload(
    token: string,
    title: string,
    body: string,
    meta: Record<string, unknown> = {},
  ) {
    const data: Record<string, string> = {};
    for (const [key, value] of Object.entries(meta || {})) {
      if (value !== undefined) {
        data[key] = typeof value === 'string' ? value : JSON.stringify(value);
      }
    }
    return {
      message: {
        token,
        notification: {
          title,
          body,
        },
        ...(Object.keys(data).length > 0 ? { data } : {}),
        android: {
          priority: 'high' as const,
        },
      },
    };
  }

  private async postWhatsAppMessage(payload: Record<string, unknown>): Promise<{ messages?: Array<{ id?: string }> }> {
    const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID!;
    const accessToken = process.env.WHATSAPP_ACCESS_TOKEN!;
    const res = await fetch(`https://graph.facebook.com/v21.0/${phoneNumberId}/messages`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`WhatsApp Cloud API failed (${res.status}): ${errText}`);
    }
    return (await res.json()) as { messages?: Array<{ id?: string }> };
  }

  private async dispatchWhatsAppOtp(
    phone: string,
    otp: string,
  ): Promise<{ dispatched: boolean; channel: string; devOtp?: string; providerMessageId?: string }> {
    const payload = await this.postWhatsAppMessage(this.buildWhatsAppOtpPayload(phone, otp));
    return {
      dispatched: true,
      channel: 'WHATSAPP_CLOUD',
      providerMessageId: payload.messages?.[0]?.id,
    };
  }

  private async dispatchMsg91Otp(
    phone: string,
    otp: string,
  ): Promise<{ dispatched: boolean; channel: string; devOtp?: string; providerMessageId?: string }> {
    const authKey = process.env.MSG91_AUTH_KEY!;
    const templateId = process.env.MSG91_TEMPLATE_ID!;
    const body: Record<string, string> = {
      template_id: templateId,
      mobile: this.normalizePhoneDigits(phone),
      otp,
    };
    if (process.env.MSG91_SENDER_ID) {
      body.sender = process.env.MSG91_SENDER_ID;
    }
    const res = await fetch('https://control.msg91.com/api/v5/otp', {
      method: 'POST',
      headers: {
        authkey: authKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`MSG91 OTP failed (${res.status}): ${errText}`);
    }
    const payload = (await res.json()) as { request_id?: string };
    return {
      dispatched: true,
      channel: 'MSG91_SMS',
      providerMessageId: payload.request_id,
    };
  }

  private async getFirebaseAccessToken(): Promise<string> {
    const clientEmail = process.env.FIREBASE_CLIENT_EMAIL!;
    const privateKey = process.env.FIREBASE_PRIVATE_KEY!.replace(/\\n/g, '\n');
    const cacheKey = `${clientEmail}:${crypto.createHash('sha256').update(privateKey).digest('hex').slice(0, 12)}`;

    if (
      process.env.NODE_ENV !== 'test' &&
      this.fcmTokenCache &&
      this.fcmTokenCache.cacheKey === cacheKey &&
      this.fcmTokenCache.expiresAtMs > Date.now() + 60_000
    ) {
      return this.fcmTokenCache.accessToken;
    }

    const now = Math.floor(Date.now() / 1000);
    const encodedHeader = Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT' }), 'utf8').toString('base64url');
    const encodedClaims = Buffer.from(
      JSON.stringify({
        iss: clientEmail,
        scope: 'https://www.googleapis.com/auth/firebase.messaging',
        aud: 'https://oauth2.googleapis.com/token',
        iat: now,
        exp: now + 3600,
      }),
      'utf8',
    ).toString('base64url');

    const signingInput = `${encodedHeader}.${encodedClaims}`;
    const signer = crypto.createSign('RSA-SHA256');
    signer.update(signingInput);
    signer.end();
    const signature = signer.sign(privateKey).toString('base64url');
    const assertion = `${signingInput}.${signature}`;

    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
        assertion,
      }).toString(),
    });

    if (!tokenRes.ok) {
      const errText = await tokenRes.text();
      throw new Error(`Google OAuth2 token exchange failed (${tokenRes.status}): ${errText}`);
    }

    const tokenJson = (await tokenRes.json()) as { access_token?: string; expires_in?: number };
    if (!tokenJson.access_token) {
      throw new Error('Google OAuth2 response missing access_token');
    }

    if (process.env.NODE_ENV !== 'test') {
      this.fcmTokenCache = {
        cacheKey,
        accessToken: tokenJson.access_token,
        expiresAtMs: Date.now() + (tokenJson.expires_in ?? 3600) * 1000,
      };
    }

    return tokenJson.access_token;
  }

  private async sendFcmNotification(
    token: string,
    title: string,
    body: string,
    meta: Record<string, unknown>,
  ): Promise<void> {
    const projectId = process.env.FIREBASE_PROJECT_ID!;
    const accessToken = await this.getFirebaseAccessToken();
    const fcmRes = await fetch(
      `https://fcm.googleapis.com/v1/projects/${projectId}/messages:send`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(this.buildFcmMessagePayload(token, title, body, meta)),
      },
    );
    if (!fcmRes.ok) {
      const errText = await fcmRes.text();
      this.logger.warn(`FCM push delivery failed (${fcmRes.status}): ${errText}`);
    }
  }

  async sendOtp(
    phone: string,
    otp: string,
  ): Promise<{ dispatched: boolean; channel: string; devOtp?: string; providerMessageId?: string }> {
    const provider = (process.env.OTP_PROVIDER || 'sandbox').trim().toLowerCase();
    const isProd = process.env.NODE_ENV === 'production';
    const isLiveOtp = isProd || process.env.OTP_MODE === 'live';

    if (isLiveOtp) {
      if (provider === 'whatsapp_cloud') {
        if (!this.hasLiveWhatsAppCreds()) {
          throw new ServiceUnavailableException({
            statusCode: 503,
            code: 'OTP_PROVIDER_UNAVAILABLE',
            message: 'WhatsApp Cloud OTP credentials are missing or incomplete',
          });
        }
        try {
          return await this.dispatchWhatsAppOtp(phone, otp);
        } catch (err) {
          this.logger.warn(`WhatsApp Cloud OTP failed, checking fallback: ${(err as Error).message}`);
          if (this.hasLiveMsg91Creds()) {
            try {
              return await this.dispatchMsg91Otp(phone, otp);
            } catch (fallbackErr) {
              this.logger.warn(`MSG91 fallback OTP failed: ${(fallbackErr as Error).message}`);
            }
          }
          throw new ServiceUnavailableException({
            statusCode: 503,
            code: 'OTP_PROVIDER_UNAVAILABLE',
            message: 'OTP delivery provider is temporarily unavailable',
          });
        }
      }

      if (provider === 'msg91') {
        if (!this.hasLiveMsg91Creds()) {
          throw new ServiceUnavailableException({
            statusCode: 503,
            code: 'OTP_PROVIDER_UNAVAILABLE',
            message: 'MSG91 OTP credentials are missing or incomplete',
          });
        }
        try {
          return await this.dispatchMsg91Otp(phone, otp);
        } catch (err) {
          this.logger.warn(`MSG91 OTP failed: ${(err as Error).message}`);
          throw new ServiceUnavailableException({
            statusCode: 503,
            code: 'OTP_PROVIDER_UNAVAILABLE',
            message: 'OTP delivery provider is temporarily unavailable',
          });
        }
      }

      throw new ServiceUnavailableException({
        statusCode: 503,
        code: 'OTP_PROVIDER_UNAVAILABLE',
        message: 'Live OTP provider is not configured',
      });
    }

    if (process.env.NODE_ENV !== 'test' && process.env.TESTING !== 'true') {
      throw new ServiceUnavailableException({ code: 'OTP_PROVIDER_UNAVAILABLE', message: 'Real OTP delivery is required' });
    }
    if (process.env.NODE_ENV !== 'test') {
      const maskedPhone = phone.length > 4 ? `••••${phone.slice(-4)}` : '••••';
      console.log(`[OTP-SANDBOX] To=${maskedPhone} OTP=${otp}`);
    }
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

    if (channel === 'WHATSAPP' && process.env.NOTIFY_LIVE === 'true' && this.hasLiveWhatsAppCreds()) {
      try {
        const user = await this.prisma.user.findUnique({
          where: { id: userId },
          select: { phone: true },
        });
        if (user?.phone) {
          await this.postWhatsAppMessage({
            messaging_product: 'whatsapp',
            recipient_type: 'individual',
            to: this.normalizePhoneDigits(user.phone),
            type: 'text',
            text: {
              preview_url: false,
              body: `${title}\n${body}`,
            },
          });
        }
      } catch (err) {
        this.logger.warn(`WhatsApp notification error for user ${userId}: ${(err as Error).message}`);
      }
    }

    if (channel === 'PUSH') {
      try {
        const user = await this.prisma.user.findUnique({
          where: { id: userId },
          select: { pushToken: true, pushPlatform: true },
        });
        if (user?.pushToken) {
          if (user.pushPlatform === 'IOS_APNS' && this.isApnsConfigured()) {
            this.logger.debug(`APNs configured for user ${userId} (${user.pushToken.slice(0, 8)}...)`);
          }
          if (this.hasFirebaseCreds()) {
            await this.sendFcmNotification(user.pushToken, title, body, meta);
          }
        }
      } catch (err) {
        this.logger.warn(`Push notification error for user ${userId}: ${(err as Error).message}`);
      }
    }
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

    if (process.env.NODE_ENV === 'production') {
      throw new ServiceUnavailableException('Live Razorpay credentials are required in production');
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

  async verifyRazorpayPaymentCapture(
    orderId: string,
    paymentId: string,
    expectedAmountPaise: number,
  ): Promise<{ captured: boolean; status: string; amount: number; orderId: string }> {
    const auth = Buffer.from(`${this.getGatewayKeyId()}:${this.getGatewayKeySecret()}`).toString('base64');
    const res = await fetch(`https://api.razorpay.com/v1/payments/${encodeURIComponent(paymentId)}`, {
      method: 'GET',
      headers: {
        Authorization: `Basic ${auth}`,
      },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) {
      const errText = await res.text();
      throw new BadRequestException(`Razorpay payment verification failed (${res.status}): ${errText}`);
    }
    const payment = (await res.json()) as {
      id?: string;
      status?: string;
      order_id?: string;
      amount?: number;
      currency?: string;
    };
    if (payment.status !== 'captured') {
      throw new BadRequestException(`Razorpay payment is not captured (status=${payment.status || 'unknown'})`);
    }
    if (payment.order_id !== orderId) {
      throw new BadRequestException('Razorpay payment order_id mismatch');
    }
    if (payment.currency && payment.currency.toUpperCase() !== 'INR') {
      throw new BadRequestException(`Unsupported payment currency (${payment.currency}); expected INR`);
    }
    if (Number(payment.amount) !== expectedAmountPaise) {
      throw new BadRequestException('Razorpay payment amount mismatch');
    }
    return {
      captured: true,
      status: payment.status,
      amount: Number(payment.amount),
      orderId: payment.order_id,
    };
  }

  async createSingleRouteTransfer(params: {
    gatewayPaymentId: string;
    workerUserId: string;
    workerId?: string;
    applicationId?: string;
    upiVpa: string | null;
    razorpayAccountId?: string | null;
    amount: number;
    invoiceNumber: string;
  }): Promise<{
    provider: string;
    providerTransferId: string | null;
    utr: string | null;
    status: 'PENDING' | 'PROCESSED' | 'FAILED';
    failureReason: string | null;
  }> {
    if (this.isLiveGateway()) {
      if (!params.razorpayAccountId) {
        return {
          provider: 'razorpay_route',
          providerTransferId: null,
          utr: null,
          status: 'FAILED',
          failureReason: 'Worker Razorpay Route linked account is not configured',
        };
      }
      try {
        const auth = Buffer.from(`${this.getGatewayKeyId()}:${this.getGatewayKeySecret()}`).toString('base64');
        const res = await fetch(
          `https://api.razorpay.com/v1/payments/${encodeURIComponent(params.gatewayPaymentId)}/transfers`,
          {
            method: 'POST',
            headers: {
              Authorization: `Basic ${auth}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              transfers: [
                {
                  account: params.razorpayAccountId,
                  amount: Math.round(params.amount * 100),
                  currency: 'INR',
                  notes: {
                    applicationId: params.applicationId || '',
                    workerId: params.workerId || '',
                    invoiceNumber: params.invoiceNumber,
                  },
                },
              ],
            }),
            signal: AbortSignal.timeout(8000),
          },
        );
        if (!res.ok) {
          const errText = await res.text();
          return {
            provider: 'razorpay_route',
            providerTransferId: null,
            utr: null,
            status: 'FAILED',
            failureReason: `Razorpay Route transfer failed (${res.status}): ${errText.slice(0, 220)}`,
          };
        }
        const payload = (await res.json()) as {
          items?: Array<{ id?: string; settlement_utr?: string | null }>;
        };
        const trf = payload.items?.[0];
        return {
          provider: 'razorpay_route',
          providerTransferId: trf?.id || null,
          utr: trf?.settlement_utr || null,
          status: trf?.settlement_utr ? 'PROCESSED' : 'PENDING',
          failureReason: null,
        };
      } catch (err) {
        return {
          provider: 'razorpay_route',
          providerTransferId: null,
          utr: null,
          status: 'FAILED',
          failureReason: (err as Error).message || 'Razorpay Route transfer request failed',
        };
      }
    }

    if (process.env.NODE_ENV === 'production') {
      throw new ServiceUnavailableException('Razorpay Route live credentials required in production');
    }

    return {
      provider: process.env.PAYMENT_PROVIDER || 'razorpay_sandbox',
      providerTransferId: `trf_rzp_${uuid().replace(/-/g, '').slice(0, 14)}`,
      utr: `UTRPS${Date.now().toString().slice(-6)}${Math.floor(1000 + Math.random() * 9000)}`,
      status: 'PROCESSED',
      failureReason: null,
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
    workerTransfers: Array<{
      workerUserId: string;
      workerId?: string;
      applicationId?: string;
      upiVpa: string | null;
      razorpayAccountId?: string | null;
      amount: number;
    }>;
  }) {
    const orderId = params.gatewayOrderId || `order_rzp_${uuid().replace(/-/g, '').slice(0, 14)}`;
    const paymentId = params.gatewayPaymentId || `pay_rzp_${uuid().replace(/-/g, '').slice(0, 14)}`;
    const splitRef = this.isLiveGateway()
      ? `route_${paymentId}`
      : `split_rzp_${uuid().replace(/-/g, '').slice(0, 14)}`;
    const invoiceNumber =
      params.invoiceNumber ||
      `PS-INV-${new Date().getFullYear()}-${Math.floor(100000 + Math.random() * 900000)}`;
    const provider = this.isLiveGateway()
      ? 'razorpay_route'
      : process.env.PAYMENT_PROVIDER || 'razorpay_sandbox';

    const transfers = await Promise.all(
      params.workerTransfers.map(async (w) => {
        const res = await this.createSingleRouteTransfer({
          gatewayPaymentId: paymentId,
          workerUserId: w.workerUserId,
          workerId: w.workerId,
          applicationId: w.applicationId,
          upiVpa: w.upiVpa,
          razorpayAccountId: w.razorpayAccountId,
          amount: w.amount,
          invoiceNumber,
        });
        return {
          workerUserId: w.workerUserId,
          workerId: w.workerId,
          applicationId: w.applicationId,
          upiVpa: w.upiVpa,
          amount: w.amount,
          provider: res.provider,
          providerTransferId: res.providerTransferId,
          utr: res.utr,
          status: res.status,
          failureReason: res.failureReason,
        };
      }),
    );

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
