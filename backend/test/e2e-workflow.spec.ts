import * as crypto from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as request from 'supertest';
import cookieParser = require('cookie-parser');
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { AdaptersService } from '../src/integrations/adapters.service';

describe('PartShift End-to-End Lifecycle', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  let workerToken: string;
  let bizToken: string;
  let adminToken: string;
  let venueId: string;
  let shiftId: string;
  let appId: string;

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication({ rawBody: true });
    app.use(cookieParser());
    app.setGlobalPrefix('api/v1');
    await app.init();
    prisma = app.get(PrismaService);
    await prisma.otpCode.deleteMany({
      where: { phone: { in: ['+919777700001', '+919888800001', '+919000000001'] } },
    });
  });

  afterAll(async () => {
    await app.close();
  });

  it('persists OTP & DB sessions, issues HttpOnly cookies, rotates refresh tokens, and invalidates on logout', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/auth/otp/send')
      .send({ phone: '+919777700001', role: 'WORKER' })
      .expect(201);

    const verifyRes = await request(app.getHttpServer())
      .post('/api/v1/auth/otp/verify')
      .send({ phone: '+919777700001', otp: '123456', role: 'WORKER' })
      .expect(201);

    const cookies = verifyRes.headers['set-cookie'] as unknown as string[];
    expect(cookies.some((c) => c.startsWith('ps_access=') && c.includes('HttpOnly'))).toBe(true);
    expect(cookies.some((c) => c.startsWith('ps_refresh=') && c.includes('HttpOnly'))).toBe(true);

    // Access /auth/me using ONLY HttpOnly cookies (no Authorization header)
    const meRes = await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Cookie', cookies)
      .expect(200);
    expect(meRes.body.currentSessionId).toBe(verifyRes.body.sessionId);

    // Refresh rotates tokens via cookie
    const refreshRes = await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Cookie', cookies)
      .send({})
      .expect(201);
    expect(refreshRes.body.accessToken).toBeTruthy();

    // Sessions list includes current session
    const sessionsRes = await request(app.getHttpServer())
      .get('/api/v1/auth/sessions')
      .set('Authorization', `Bearer ${refreshRes.body.accessToken}`)
      .expect(200);
    expect(sessionsRes.body.some((s: any) => s.id === verifyRes.body.sessionId && s.isCurrent)).toBe(true);

    // Logout deletes DB session & rejects subsequent use of the old access token
    await request(app.getHttpServer())
      .post('/api/v1/auth/logout')
      .set('Authorization', `Bearer ${refreshRes.body.accessToken}`)
      .send({})
      .expect(201);

    await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${refreshRes.body.accessToken}`)
      .expect(401);
  });

  it('authenticates Worker, Business, and Admin via OTP', async () => {
    const wRes = await request(app.getHttpServer())
      .post('/api/v1/auth/otp/verify')
      .send({ phone: '+919777700001', otp: '123456', role: 'WORKER' })
      .expect(201);
    workerToken = wRes.body.accessToken;
    expect(workerToken).toBeTruthy();

    const bRes = await request(app.getHttpServer())
      .post('/api/v1/auth/otp/verify')
      .send({ phone: '+919888800001', otp: '123456', role: 'BUSINESS' })
      .expect(201);
    bizToken = bRes.body.accessToken;
    expect(bizToken).toBeTruthy();

    const aRes = await request(app.getHttpServer())
      .post('/api/v1/auth/otp/verify')
      .send({ phone: '+919000000001', otp: '123456', role: 'ADMIN' })
      .expect(201);
    adminToken = aRes.body.accessToken;
    expect(adminToken).toBeTruthy();
  });

  it('blocks fraudulent shift with phone number / low wage via AI moderation', async () => {
    const venuesRes = await request(app.getHttpServer())
      .get('/api/v1/businesses/me/venues')
      .set('Authorization', `Bearer ${bizToken}`)
      .expect(200);
    venueId = venuesRes.body[0].id;

    const startAt = new Date(Date.now() + 24 * 3600 * 1000).toISOString();
    const endAt = new Date(Date.now() + 30 * 3600 * 1000).toISOString();

    await request(app.getHttpServer())
      .post('/api/v1/shifts')
      .set('Authorization', `Bearer ${bizToken}`)
      .send({
        venueId,
        title: 'Cheap Labor Scam',
        roleName: 'Helper',
        description: 'Pay registration fee first and WhatsApp me 9876543210',
        requiredHeadcount: 2,
        startAt,
        endAt,
        payType: 'HOURLY',
        payRate: 50,
      })
      .expect(400);
  });

  it('creates valid shift, worker discovers & applies, checks in via geofence + OTP, settles split payment & reviews', async () => {
    const startAt = new Date(Date.now() + 2 * 3600 * 1000).toISOString();
    const endAt = new Date(Date.now() + 7 * 3600 * 1000).toISOString();

    const createRes = await request(app.getHttpServer())
      .post('/api/v1/shifts')
      .set('Authorization', `Bearer ${bizToken}`)
      .send({
        venueId,
        title: 'E2E Gala Dinner Catering Crew',
        roleName: 'Catering Service',
        description: 'Table hospitality and buffet setup at Koramangala convention hall.',
        requiredHeadcount: 3,
        startAt,
        endAt,
        payType: 'HOURLY',
        payRate: 250,
        instantBook: true,
      })
      .expect(201);

    shiftId = createRes.body.shift.id;
    expect(shiftId).toBeTruthy();

    // Worker discovers nearby shift
    const feedRes = await request(app.getHttpServer())
      .get('/api/v1/shifts/feed?lat=12.9352&lng=77.6245&radiusKm=10')
      .set('Authorization', `Bearer ${workerToken}`)
      .expect(200);
    expect(feedRes.body.some((s: any) => s.id === shiftId)).toBe(true);

    // Worker applies (instantBook -> CONFIRMED)
    const applyRes = await request(app.getHttpServer())
      .post(`/api/v1/shifts/${shiftId}/apply`)
      .set('Authorization', `Bearer ${workerToken}`)
      .expect(201);
    appId = applyRes.body.id;
    expect(applyRes.body.status).toBe('CONFIRMED');

    const profile = await request(app.getHttpServer())
      .get('/api/v1/workers/me')
      .set('Authorization', 'Bearer ' + workerToken)
      .expect(200);
    const selected = profile.body.applications.find((item: { id: string }) => item.id === appId);
    expect(selected.status).toBe('CONFIRMED');
    expect(selected.shift.business.id).toEqual(expect.any(String));

    // Fetch dynamic manager OTP
    const tokenRes = await request(app.getHttpServer())
      .get(`/api/v1/attendance/shifts/${shiftId}/token`)
      .set('Authorization', `Bearer ${bizToken}`)
      .expect(200);
    const otp = tokenRes.body.otp;

    // Geofence fail when 5km away
    await request(app.getHttpServer())
      .post('/api/v1/attendance/check-in')
      .set('Authorization', `Bearer ${workerToken}`)
      .send({
        shiftId,
        lat: 12.98,
        lng: 77.65,
        method: 'OTP',
        proof: otp,
      })
      .expect(400);

    // Geofence pass at venue coordinates (12.9352, 77.6245)
    const checkInRes = await request(app.getHttpServer())
      .post('/api/v1/attendance/check-in')
      .set('Authorization', `Bearer ${workerToken}`)
      .send({
        shiftId,
        lat: 12.9352,
        lng: 77.6245,
        method: 'OTP',
        proof: otp,
      })
      .expect(201);
    expect(checkInRes.body.ok).toBe(true);
    expect(checkInRes.body.distanceM).toBeLessThanOrEqual(100);

    // Check out
    await request(app.getHttpServer())
      .post('/api/v1/attendance/check-out')
      .set('Authorization', `Bearer ${workerToken}`)
      .send({
        shiftId,
        lat: 12.9352,
        lng: 77.6245,
        method: 'OTP',
        proof: otp,
      })
      .expect(201);

    // Manager approves 5 hours (300 minutes)
    await request(app.getHttpServer())
      .post(`/api/v1/attendance/${appId}/approve`)
      .set('Authorization', `Bearer ${bizToken}`)
      .send({ approvedMinutes: 300 })
      .expect(201);

    // Split settlement
    const settleRes = await request(app.getHttpServer())
      .post(`/api/v1/payments/shifts/${shiftId}/settle`)
      .set('Authorization', `Bearer ${bizToken}`)
      .expect(201);
    expect(settleRes.body.payment.status).toBe('SETTLED');
    expect(settleRes.body.payment.grossWageAmount).toBe(1250);

    // Phase 2: Printable GST Invoice HTML & Worker Payout Receipt
    const invHtmlRes = await request(app.getHttpServer())
      .get(`/api/v1/payments/invoices/${settleRes.body.payment.id}/html`)
      .set('Authorization', `Bearer ${bizToken}`)
      .expect(200);
    expect(invHtmlRes.body.html).toContain('GST Tax Invoice');

    const rcptRes = await request(app.getHttpServer())
      .get(`/api/v1/payments/receipts/${appId}`)
      .set('Authorization', `Bearer ${workerToken}`)
      .expect(200);
    expect(rcptRes.body.netWageInr).toBe(1250);

    // Phase 2: Secure KYC Media Upload & Role-Enforced Retrieval + Admin Scheduler
    const dummyPng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    const upRes = await request(app.getHttpServer())
      .post('/api/v1/storage/kyc-upload')
      .set('Authorization', `Bearer ${workerToken}`)
      .send({ side: 'selfie', base64Data: dummyPng })
      .expect(201);
    expect(upRes.body.fileUrl).toContain('/api/v1/storage/kyc/');

    await request(app.getHttpServer())
      .get(upRes.body.fileUrl)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    await request(app.getHttpServer())
      .get(upRes.body.fileUrl)
      .set('Authorization', `Bearer ${bizToken}`)
      .expect(403);

    const schedRes = await request(app.getHttpServer())
      .post('/api/v1/admin/scheduler/run')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(201);
    expect(schedRes.body.ok).toBe(true);

    // Worker wallet credited
    const walletRes = await request(app.getHttpServer())
      .get('/api/v1/workers/me/wallet')
      .set('Authorization', `Bearer ${workerToken}`)
      .expect(200);
    expect(walletRes.body.balance).toBeGreaterThanOrEqual(1250);

    // Admin overview accessible
    const adminRes = await request(app.getHttpServer())
      .get('/api/v1/admin/overview')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(adminRes.body.cities.length).toBeGreaterThanOrEqual(3);

    // Cleanup test shift
    await prisma.shift.delete({ where: { id: shiftId } });
  });

  it('creates idempotent gateway checkout order, verifies HMAC webhook, creates PayoutTransfer UTRs, and blocks double-settlement', async () => {
    const startAt = new Date(Date.now() + 2 * 3600 * 1000).toISOString();
    const endAt = new Date(Date.now() + 6 * 3600 * 1000).toISOString();

    const createRes = await request(app.getHttpServer())
      .post('/api/v1/shifts')
      .set('Authorization', `Bearer ${bizToken}`)
      .send({
        venueId,
        title: 'Phase 4 Razorpay Route Settlement Test',
        roleName: 'Event Host',
        description: 'Corporate event check-in desk and guest hospitality.',
        requiredHeadcount: 2,
        startAt,
        endAt,
        payType: 'HOURLY',
        payRate: 250,
        instantBook: true,
      })
      .expect(201);

    const p4ShiftId = createRes.body.shift.id;

    const applyRes = await request(app.getHttpServer())
      .post(`/api/v1/shifts/${p4ShiftId}/apply`)
      .set('Authorization', `Bearer ${workerToken}`)
      .expect(201);
    const p4AppId = applyRes.body.id;

    const tokenRes = await request(app.getHttpServer())
      .get(`/api/v1/attendance/shifts/${p4ShiftId}/token`)
      .set('Authorization', `Bearer ${bizToken}`)
      .expect(200);

    await request(app.getHttpServer())
      .post('/api/v1/attendance/check-in')
      .set('Authorization', `Bearer ${workerToken}`)
      .send({ shiftId: p4ShiftId, lat: 12.9352, lng: 77.6245, method: 'OTP', proof: tokenRes.body.otp })
      .expect(201);

    await request(app.getHttpServer())
      .post('/api/v1/attendance/check-out')
      .set('Authorization', `Bearer ${workerToken}`)
      .send({ shiftId: p4ShiftId, lat: 12.9352, lng: 77.6245, method: 'OTP', proof: tokenRes.body.otp })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/attendance/${p4AppId}/approve`)
      .set('Authorization', `Bearer ${bizToken}`)
      .send({ approvedMinutes: 240 })
      .expect(201);

    const walletBefore = await request(app.getHttpServer())
      .get('/api/v1/workers/me/wallet')
      .set('Authorization', `Bearer ${workerToken}`)
      .expect(200);
    const balanceBefore = walletBefore.body.balance;

    // 1. Idempotent Checkout Order creation
    const idemKey = `order-key-${p4ShiftId}`;
    const order1 = await request(app.getHttpServer())
      .post(`/api/v1/payments/shifts/${p4ShiftId}/checkout-order`)
      .set('Authorization', `Bearer ${bizToken}`)
      .set('Idempotency-Key', idemKey)
      .expect(201);
    const order2 = await request(app.getHttpServer())
      .post(`/api/v1/payments/shifts/${p4ShiftId}/checkout-order`)
      .set('Authorization', `Bearer ${bizToken}`)
      .set('Idempotency-Key', idemKey)
      .expect(201);

    expect(order1.body.order.gatewayOrderId).toMatch(/^order_rzp_/);
    expect(order2.body.order.gatewayOrderId).toBe(order1.body.order.gatewayOrderId);
    expect(order1.body.payment.status).toBe('PENDING');

    // 2. Tampered checkout signature must be rejected
    await request(app.getHttpServer())
      .post(`/api/v1/payments/shifts/${p4ShiftId}/verify-checkout`)
      .set('Authorization', `Bearer ${bizToken}`)
      .send({
        razorpay_order_id: order1.body.order.gatewayOrderId,
        razorpay_payment_id: 'pay_tampered_123',
        razorpay_signature: 'invalid_hex_sig',
      })
      .expect(400);

    // 3. Tampered webhook HMAC must be rejected with 401
    const webhookBody = JSON.stringify({
      event: 'payment.captured',
      payload: {
        payment: {
          entity: {
            id: 'pay_rzp_webhook_001',
            order_id: order1.body.order.gatewayOrderId,
          },
        },
      },
    });
    await request(app.getHttpServer())
      .post('/api/v1/webhooks/payment-gateway')
      .set('Content-Type', 'application/json')
      .set('x-razorpay-signature', 'bad_signature')
      .send(webhookBody)
      .expect(401);

    // 4. Valid HMAC webhook settles order and creates PayoutTransfer with UTR
    const validSig = crypto
      .createHmac('sha256', process.env.RAZORPAY_WEBHOOK_SECRET || 'partshift_dev_webhook_secret')
      .update(webhookBody)
      .digest('hex');

    const whRes1 = await request(app.getHttpServer())
      .post('/api/v1/webhooks/payment-gateway')
      .set('Content-Type', 'application/json')
      .set('x-razorpay-signature', validSig)
      .send(webhookBody)
      .expect(201);
    expect(whRes1.body.paymentStatus).toBe('SETTLED');

    const walletAfter1 = await request(app.getHttpServer())
      .get('/api/v1/workers/me/wallet')
      .set('Authorization', `Bearer ${workerToken}`)
      .expect(200);
    expect(walletAfter1.body.balance).toBe(balanceBefore + 1000);
    expect(walletAfter1.body.payoutTransfers[0].utr).toMatch(/^UTRPS/);

    // 5. Webhook replay & repeat settle call must NEVER double-credit worker
    await request(app.getHttpServer())
      .post('/api/v1/webhooks/payment-gateway')
      .set('Content-Type', 'application/json')
      .set('x-razorpay-signature', validSig)
      .send(webhookBody)
      .expect(201);

    const replaySettle = await request(app.getHttpServer())
      .post(`/api/v1/payments/shifts/${p4ShiftId}/settle`)
      .set('Authorization', `Bearer ${bizToken}`)
      .expect(201);
    expect(replaySettle.body.idempotentReplay).toBe(true);

    const walletAfter2 = await request(app.getHttpServer())
      .get('/api/v1/workers/me/wallet')
      .set('Authorization', `Bearer ${workerToken}`)
      .expect(200);
    expect(walletAfter2.body.balance).toBe(balanceBefore + 1000);

    // Receipt includes UTR
    const receiptRes = await request(app.getHttpServer())
      .get(`/api/v1/payments/receipts/${p4AppId}`)
      .set('Authorization', `Bearer ${workerToken}`)
      .expect(200);
    expect(receiptRes.body.utr).toMatch(/^UTRPS/);
    expect(receiptRes.body.transferStatus).toBe('PROCESSED');

    await prisma.shift.delete({ where: { id: p4ShiftId } });
  });

  it('verifies Phase 5 readiness, push token registration, PSENC1 encrypted KYC storage, and WhatsApp/FCM payload builders', async () => {
    // 1. Health readiness endpoint
    const readyRes = await request(app.getHttpServer())
      .get('/api/v1/health/ready')
      .expect(200);
    expect(readyRes.body.status).toBe('ok');
    expect(readyRes.body.db).toBe('connected');
    expect(['bullmq', 'local_timer']).toContain(readyRes.body.redisMode);
    expect(readyRes.body.storageProvider).toBeTruthy();
    expect(readyRes.body.otpProvider).toBeTruthy();

    // 2. Push token registration persists on User in Prisma
    const testPushToken = `fcm_e2e_token_${Date.now()}`;
    const pushRes = await request(app.getHttpServer())
      .post('/api/v1/workers/me/push-token')
      .set('Authorization', `Bearer ${workerToken}`)
      .send({ token: testPushToken, platform: 'ANDROID_FCM' })
      .expect(201);
    expect(pushRes.body.ok).toBe(true);
    expect(pushRes.body.pushToken).toBe(testPushToken);
    expect(pushRes.body.pushPlatform).toBe('ANDROID_FCM');

    const dbUser = await prisma.user.findUnique({
      where: { id: pushRes.body.userId },
      select: { pushToken: true, pushPlatform: true },
    });
    expect(dbUser?.pushToken).toBe(testPushToken);
    expect(dbUser?.pushPlatform).toBe('ANDROID_FCM');

    // 3. KYC upload encrypts at rest with PSENC1 header and decrypts identically for ADMIN
    const pngBase64 =
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    const expectedPngBytes = Buffer.from(pngBase64, 'base64');

    const uploadRes = await request(app.getHttpServer())
      .post('/api/v1/storage/kyc-upload')
      .set('Authorization', `Bearer ${workerToken}`)
      .send({ side: 'front', base64Data: `data:image/png;base64,${pngBase64}` })
      .expect(201);
    expect(uploadRes.body.ok).toBe(true);
    expect(uploadRes.body.encrypted).toBe(true);
    expect(uploadRes.body.fileUrl).toMatch(/^\/api\/v1\/storage\/kyc\/[^/]+\/[^/]+$/);

    const urlMatch = (uploadRes.body.fileUrl as string).match(/\/api\/v1\/storage\/kyc\/([^/]+)\/([^/]+)$/);
    expect(urlMatch).toBeTruthy();
    const [, ownerId, fileName] = urlMatch!;
    const diskPath = path.resolve(process.cwd(), 'uploads', 'kyc', ownerId, fileName);
    expect(fs.existsSync(diskPath)).toBe(true);

    const diskBytes = await fs.promises.readFile(diskPath);
    expect(diskBytes.subarray(0, 6).toString('utf8')).toBe('PSENC1');
    expect(diskBytes.subarray(0, 4).equals(expectedPngBytes.subarray(0, 4))).toBe(false);

    const downloadRes = await request(app.getHttpServer())
      .get(uploadRes.body.fileUrl)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(Buffer.isBuffer(downloadRes.body)).toBe(true);
    expect((downloadRes.body as Buffer).equals(expectedPngBytes)).toBe(true);

    // 4. WhatsApp Cloud API & FCM HTTP v1 payload builders
    const adapters = app.get(AdaptersService);
    const waPayload = adapters.buildWhatsAppOtpPayload('+919777700001', '654321');
    expect(waPayload.messaging_product).toBe('whatsapp');
    expect(waPayload.recipient_type).toBe('individual');
    expect(waPayload.to).toBe('919777700001');
    expect(waPayload.type).toBe('template');
    expect(waPayload.template.components[0].parameters[0].text).toBe('654321');
    expect(waPayload.template.components[1].parameters[0].text).toBe('654321');

    const fcmPayload = adapters.buildFcmMessagePayload(
      testPushToken,
      'Shift Confirmed',
      'Your evening shift starts at 18:00',
      { shiftId: 'shift_123', round: 1 },
    );
    expect(fcmPayload.message.token).toBe(testPushToken);
    expect(fcmPayload.message.notification).toEqual({
      title: 'Shift Confirmed',
      body: 'Your evening shift starts at 18:00',
    });
    expect(fcmPayload.message.data).toEqual({ shiftId: 'shift_123', round: '1' });
    expect(fcmPayload.message.android).toEqual({ priority: 'high' });

    await fs.promises.unlink(diskPath);
  });
});
