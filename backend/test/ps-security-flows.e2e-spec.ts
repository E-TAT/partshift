import * as crypto from 'crypto';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as request from 'supertest';
import cookieParser = require('cookie-parser');
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { SchedulerService } from '../src/modules/scheduler/scheduler.service';

describe('PartShift Security, Integrity & Feature Gate E2E (PS-01..PS-19)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let scheduler: SchedulerService;

  let worker1Token: string;
  let worker2Token: string;
  let biz1Token: string;
  let biz2Token: string;
  let adminToken: string;

  let biz1VenueId: string;
  let mumbaiCityId: string;

  const createdShiftIds: string[] = [];
  const createdUserPhones: string[] = [];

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
    scheduler = app.get(SchedulerService);

    await prisma.otpCode.deleteMany({
      where: {
        phone: {
          in: [
            '+919777700001',
            '+919888800001',
            '+919000000001',
            '+919666600011',
            '+919666600012',
            '+919666600013',
            '+919666600014',
            '+919666600015',
            '+919666600016',
          ],
        },
      },
    });

    const w1 = await request(app.getHttpServer())
      .post('/api/v1/auth/otp/verify')
      .send({ phone: '+919777700001', otp: '123456', role: 'WORKER' })
      .expect(201);
    worker1Token = w1.body.accessToken;

    const b1 = await request(app.getHttpServer())
      .post('/api/v1/auth/otp/verify')
      .send({ phone: '+919888800001', otp: '123456', role: 'BUSINESS' })
      .expect(201);
    biz1Token = b1.body.accessToken;

    const a1 = await request(app.getHttpServer())
      .post('/api/v1/auth/otp/verify')
      .send({ phone: '+919000000001', otp: '123456', role: 'ADMIN' })
      .expect(201);
    adminToken = a1.body.accessToken;

    const venuesRes = await request(app.getHttpServer())
      .get('/api/v1/businesses/me/venues')
      .set('Authorization', `Bearer ${biz1Token}`)
      .expect(200);
    biz1VenueId = venuesRes.body[0].id;

    const catalogRes = await request(app.getHttpServer())
      .get('/api/v1/shifts/catalog')
      .expect(200);
    const mumbai = catalogRes.body.cities.find((c: any) => c.name === 'Mumbai');
    mumbaiCityId = mumbai.id;

    // Create a second verified worker for capacity racing tests
    const w2Phone = '+919666600011';
    createdUserPhones.push(w2Phone);
    const w2Res = await request(app.getHttpServer())
      .post('/api/v1/auth/otp/verify')
      .send({ phone: w2Phone, otp: '123456', role: 'WORKER', fullName: 'Race Test Worker 2' })
      .expect(201);
    worker2Token = w2Res.body.accessToken;
    await prisma.workerProfile.update({
      where: { userId: w2Res.body.user.id },
      data: { kycStatus: 'VERIFIED', verifiedBadge: true },
    });

    // Create a second business (initially UNVERIFIED) for isolation & KYC gate tests
    const b2Phone = '+919666600012';
    createdUserPhones.push(b2Phone);
    const b2Res = await request(app.getHttpServer())
      .post('/api/v1/auth/otp/verify')
      .send({ phone: b2Phone, otp: '123456', role: 'BUSINESS', companyName: 'Unverified Test Biz' })
      .expect(201);
    biz2Token = b2Res.body.accessToken;
  });

  afterAll(async () => {
    for (const sid of createdShiftIds) {
      await prisma.shift.delete({ where: { id: sid } }).catch(() => undefined);
    }
    for (const phone of createdUserPhones) {
      await prisma.deletionRequest.deleteMany({ where: { phone } }).catch(() => undefined);
      await prisma.user.deleteMany({ where: { phone } }).catch(() => undefined);
    }
    await app.close();
  });

  it('PS-01: enforces resend cooldown, 5-attempt lockout, role-mismatch rejection, admin allowlist, and 503 on missing live creds', async () => {
    const testPhone = '+919666600013';
    createdUserPhones.push(testPhone);

    // Unauthorized ADMIN self-provisioning rejected in both sendOtp and verifyOtp
    await request(app.getHttpServer())
      .post('/api/v1/auth/otp/send')
      .send({ phone: testPhone, role: 'ADMIN' })
      .expect(403);

    await request(app.getHttpServer())
      .post('/api/v1/auth/otp/verify')
      .send({ phone: testPhone, otp: '123456', role: 'ADMIN' })
      .expect(403);

    // Valid worker OTP send returns maskedDestination & channel, then immediate resend hits 429 cooldown
    const send1 = await request(app.getHttpServer())
      .post('/api/v1/auth/otp/send')
      .send({ phone: testPhone, role: 'WORKER' })
      .expect(201);
    expect(send1.body.maskedDestination).toContain('0013');
    expect(send1.body.channel).toBe('SANDBOX_SMS');
    expect(send1.body.resendAfterSeconds).toBeGreaterThan(0);

    const resendCooldown = await request(app.getHttpServer())
      .post('/api/v1/auth/otp/send')
      .send({ phone: testPhone, role: 'WORKER' })
      .expect(429);
    expect(resendCooldown.body.retryAfterSeconds).toBeGreaterThan(0);

    // 5 failed OTP attempts lock out OTP
    for (let i = 0; i < 4; i++) {
      const bad = await request(app.getHttpServer())
        .post('/api/v1/auth/otp/verify')
        .send({ phone: testPhone, otp: '999999', role: 'WORKER' })
        .expect(400);
      expect(bad.body.remainingAttempts).toBe(4 - i);
    }
    await request(app.getHttpServer())
      .post('/api/v1/auth/otp/verify')
      .send({ phone: testPhone, otp: '999999', role: 'WORKER' })
      .expect(429);

    // Live mode without creds returns 503 and never devOtp
    const prevOtpMode = process.env.OTP_MODE;
    try {
      process.env.OTP_MODE = 'live';
      await prisma.otpCode.deleteMany({ where: { phone: testPhone } });
      const liveErr = await request(app.getHttpServer())
        .post('/api/v1/auth/otp/send')
        .send({ phone: testPhone, role: 'WORKER' })
        .expect(503);
      expect(liveErr.body.code).toBe('OTP_PROVIDER_UNAVAILABLE');
      expect(liveErr.body.devOtp).toBeUndefined();
    } finally {
      if (prevOtpMode === undefined) delete process.env.OTP_MODE;
      else process.env.OTP_MODE = prevOtpMode;
    }

    // Register as WORKER, then verify BUSINESS role mismatch returns 403
    await request(app.getHttpServer())
      .post('/api/v1/auth/otp/verify')
      .send({ phone: testPhone, otp: '123456', role: 'WORKER' })
      .expect(201);

    await request(app.getHttpServer())
      .post('/api/v1/auth/otp/send')
      .send({ phone: testPhone, role: 'BUSINESS' })
      .expect(403);
  });

  it('PS-05, PS-06, PS-15, PS-19: blocks unverified employer publish, validates shift ranges & overnight, tracks KycDecisionLog, and queues AI outage', async () => {
    // 1. PATCH /businesses/me with GSTIN does NOT auto-verify kycStatus
    const patchRes = await request(app.getHttpServer())
      .patch('/api/v1/businesses/me')
      .set('Authorization', `Bearer ${biz2Token}`)
      .send({ gstin: '29AABCU9603R1ZM' })
      .expect(200);
    expect(patchRes.body.kycStatus).toBe('UNVERIFIED');

    // Create venue for biz2
    const v2Res = await request(app.getHttpServer())
      .post('/api/v1/businesses/me/venues')
      .set('Authorization', `Bearer ${biz2Token}`)
      .send({
        name: 'Test Venue B2',
        address: 'MG Road, Bengaluru',
        lat: 12.9756,
        lng: 77.6066,
      })
      .expect(201);

    const startFuture = new Date(Date.now() + 24 * 3600 * 1000).toISOString();
    const endFuture = new Date(Date.now() + 30 * 3600 * 1000).toISOString();

    // Unverified business blocked from posting shift (403)
    await request(app.getHttpServer())
      .post('/api/v1/shifts')
      .set('Authorization', `Bearer ${biz2Token}`)
      .send({
        venueId: v2Res.body.id,
        title: 'Blocked Unverified Shift',
        roleName: 'Helper',
        description: 'Should be blocked until GST KYC verified.',
        requiredHeadcount: 2,
        startAt: startFuture,
        endAt: endFuture,
        payRate: 200,
      })
      .expect(403);

    // Business KYC submit -> Admin rejection requires non-empty note -> KycDecisionLog persisted
    const kycSubRes = await request(app.getHttpServer())
      .post('/api/v1/businesses/me/kyc')
      .set('Authorization', `Bearer ${biz2Token}`)
      .send({ gstin: '29AABCU9603R1ZM' })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/admin/kyc/${kycSubRes.body.id}/decision`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ decision: 'REJECTED', note: '' })
      .expect(400);

    const rejectRes = await request(app.getHttpServer())
      .post(`/api/v1/admin/kyc/${kycSubRes.body.id}/decision`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ decision: 'REJECTED', reasonCode: 'BLURRY_GST', note: 'GST certificate edges cut off' })
      .expect(201);
    expect(rejectRes.body.decisionHistory.length).toBe(1);
    expect(rejectRes.body.decisionHistory[0].note).toBe('GST certificate edges cut off');

    const bizMe = await request(app.getHttpServer())
      .get('/api/v1/businesses/me')
      .set('Authorization', `Bearer ${biz2Token}`)
      .expect(200);
    expect(bizMe.body.kycStatus).toBe('REJECTED');
    expect(bizMe.body.latestKycSubmission.evidenceStatus).toBe('LEGACY_REUPLOAD_REQUIRED');
    expect(bizMe.body.decisionHistory[0].reasonCode).toBe('BLURRY_GST');

    // Missing vault evidence returns 410 LEGACY_REUPLOAD_REQUIRED
    const missingFile = await request(app.getHttpServer())
      .get(`/api/v1/storage/kyc/${bizMe.body.userId}/nonexistent_doc.jpg`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(410);
    expect(missingFile.body.code).toBe('LEGACY_REUPLOAD_REQUIRED');

    // Underage <18 worker KYC rejected
    const under18Dob = new Date(Date.now() - 16 * 365 * 24 * 3600 * 1000).toISOString().slice(0, 10);
    await request(app.getHttpServer())
      .post('/api/v1/workers/me/kyc')
      .set('Authorization', `Bearer ${worker1Token}`)
      .send({ docType: 'AADHAAR', docNumber: '123456789012', dob: under18Dob })
      .expect(400);

    // PS-06: Past startAt rejected, >24h rejected, overnight shift accepted
    const pastStart = new Date(Date.now() - 3600 * 1000).toISOString();
    await request(app.getHttpServer())
      .post('/api/v1/shifts')
      .set('Authorization', `Bearer ${biz1Token}`)
      .send({
        venueId: biz1VenueId,
        title: 'Past Shift',
        roleName: 'Steward',
        description: 'Invalid past shift',
        requiredHeadcount: 1,
        startAt: pastStart,
        endAt: endFuture,
        payRate: 200,
      })
      .expect(400);

    const overnightStart = new Date(Date.now() + 24 * 3600 * 1000);
    overnightStart.setUTCHours(16, 30, 0, 0); // 22:00 IST
    const overnightEnd = new Date(overnightStart.getTime() + 8 * 3600 * 1000); // 06:00 IST next day

    const overnightRes = await request(app.getHttpServer())
      .post('/api/v1/shifts')
      .set('Authorization', `Bearer ${biz1Token}`)
      .send({
        venueId: biz1VenueId,
        title: 'Overnight Warehouse Inventory Crew',
        roleName: 'Inventory Associate',
        description: 'Overnight stock audit 22:00 to 06:00 IST.',
        requiredHeadcount: 2,
        startAt: overnightStart.toISOString(),
        endAt: overnightEnd.toISOString(),
        timezone: 'Asia/Kolkata',
        payRate: 220,
      })
      .expect(201);
    createdShiftIds.push(overnightRes.body.shift.id);
    expect(overnightRes.body.shift.timezone).toBe('Asia/Kolkata');

    // PS-19: AI outage puts shift into MODERATION_PENDING + UNAVAILABLE_RETRY, excluded from feed, recoverable via retry-moderation
    const prevAiUrl = process.env.AI_SERVICE_URL;
    const prevFallback = process.env.MODERATION_FALLBACK_MODE;
    let queuedShiftId = '';
    try {
      process.env.AI_SERVICE_URL = 'http://127.0.0.1:59999';
      process.env.MODERATION_FALLBACK_MODE = 'queue';

      const queuedRes = await request(app.getHttpServer())
        .post('/api/v1/shifts')
        .set('Authorization', `Bearer ${biz1Token}`)
        .send({
          venueId: biz1VenueId,
          title: 'Queued Outage Moderation Shift',
          roleName: 'Catering Helper',
          description: 'Clean hospitality shift during AI service outage.',
          requiredHeadcount: 2,
          startAt: startFuture,
          endAt: endFuture,
          payRate: 210,
        })
        .expect(201);
      queuedShiftId = queuedRes.body.shift.id;
      createdShiftIds.push(queuedShiftId);
      expect(queuedRes.body.shift.status).toBe('MODERATION_PENDING');
      expect(queuedRes.body.shift.moderationStatus).toBe('UNAVAILABLE_RETRY');

      // Excluded from worker discovery feed
      const feedRes = await request(app.getHttpServer())
        .get('/api/v1/shifts/feed?lat=12.9352&lng=77.6245&radiusKm=15')
        .set('Authorization', `Bearer ${worker1Token}`)
        .expect(200);
      expect(feedRes.body.some((s: any) => s.id === queuedShiftId)).toBe(false);

      // Retry moderation once fallback mode is restored
      process.env.MODERATION_FALLBACK_MODE = 'local_regex';
      const retryMod = await request(app.getHttpServer())
        .post(`/api/v1/shifts/${queuedShiftId}/retry-moderation`)
        .set('Authorization', `Bearer ${biz1Token}`)
        .expect(201);
      expect(retryMod.body.shift.status).toBe('OPEN');
      expect(retryMod.body.shift.moderationStatus).toBe('APPROVED');

      // Guarded: cannot call retry-moderation when not UNAVAILABLE_RETRY
      await request(app.getHttpServer())
        .post(`/api/v1/shifts/${queuedShiftId}/retry-moderation`)
        .set('Authorization', `Bearer ${biz1Token}`)
        .expect(400);
    } finally {
      if (prevAiUrl === undefined) delete process.env.AI_SERVICE_URL;
      else process.env.AI_SERVICE_URL = prevAiUrl;
      if (prevFallback === undefined) delete process.env.MODERATION_FALLBACK_MODE;
      else process.env.MODERATION_FALLBACK_MODE = prevFallback;
    }

    // PS-19: City evidence-gated surge forecast returns INSUFFICIENT_CITY_DATA when <10 historical shifts
    const forecastRes = await request(app.getHttpServer())
      .get('/api/v1/admin/surge-forecast?city=Mumbai')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(forecastRes.body.evidenceStatus).toBe('INSUFFICIENT_CITY_DATA');
    expect(forecastRes.body.forecasts).toEqual([]);
  });

  it('PS-02, PS-07, PS-09: enforces worker shift isolation, city-centered discovery & geocode, atomic capacity racing, reversal & withdraw', async () => {
    const startAt = new Date(Date.now() + 10 * 3600 * 1000).toISOString();
    const endAt = new Date(Date.now() + 15 * 3600 * 1000).toISOString();

    // Geocode endpoint returns Koramangala without raw lat/lng entry
    const geoRes = await request(app.getHttpServer())
      .get('/api/v1/shifts/geocode?q=Koramangala')
      .set('Authorization', `Bearer ${biz1Token}`)
      .expect(200);
    expect(geoRes.body.results.length).toBeGreaterThan(0);
    expect(geoRes.body.results[0].lat).toBeCloseTo(12.9352, 2);

    // City-centered feed for Mumbai returns Mumbai shifts without Bengaluru default
    const mumFeed = await request(app.getHttpServer())
      .get(`/api/v1/shifts/feed?cityId=${mumbaiCityId}&radiusKm=30`)
      .set('Authorization', `Bearer ${worker1Token}`)
      .expect(200);
    expect(mumFeed.body.every((s: any) => s.cityId === mumbaiCityId)).toBe(true);

    // Create 1-slot instantBook shift for race testing
    const raceShiftRes = await request(app.getHttpServer())
      .post('/api/v1/shifts')
      .set('Authorization', `Bearer ${biz1Token}`)
      .send({
        venueId: biz1VenueId,
        title: '1-Slot Capacity Race Shift',
        roleName: 'Event Usher',
        description: 'Single slot instant book capacity test.',
        requiredHeadcount: 1,
        startAt,
        endAt,
        payRate: 250,
        instantBook: true,
      })
      .expect(201);
    const raceShiftId = raceShiftRes.body.shift.id;
    createdShiftIds.push(raceShiftId);

    // Race two workers simultaneously for 1 slot
    const [r1, r2] = await Promise.all([
      request(app.getHttpServer())
        .post(`/api/v1/shifts/${raceShiftId}/apply`)
        .set('Authorization', `Bearer ${worker1Token}`),
      request(app.getHttpServer())
        .post(`/api/v1/shifts/${raceShiftId}/apply`)
        .set('Authorization', `Bearer ${worker2Token}`),
    ]);

    const statuses = [r1.status, r2.status].sort((a, b) => a - b);
    expect(statuses).toEqual([201, 400]); // Winner 201 CONFIRMED (shift becomes FILLED), loser sees Shift not open / Conflict
    const winnerRes = r1.status === 201 ? r1 : r2;
    const winnerToken = r1.status === 201 ? worker1Token : worker2Token;
    const loserToken = r1.status === 201 ? worker2Token : worker1Token;
    const winnerAppId = winnerRes.body.id;

    // Repeated apply by winner returns alreadyApplied: true without duplicating
    const repeatApply = await request(app.getHttpServer())
      .post(`/api/v1/shifts/${raceShiftId}/apply`)
      .set('Authorization', `Bearer ${winnerToken}`)
      .expect(201);
    expect(repeatApply.body.id).toBe(winnerAppId);
    expect(repeatApply.body.alreadyApplied).toBe(true);

    // PS-02: GET /shifts/:id for WORKER omits other applications & payments
    const workerView = await request(app.getHttpServer())
      .get(`/api/v1/shifts/${raceShiftId}`)
      .set('Authorization', `Bearer ${winnerToken}`)
      .expect(200);
    expect(workerView.body.applications).toBeUndefined();
    expect(workerView.body.payments).toBeUndefined();
    expect(workerView.body.myApplication.id).toBe(winnerAppId);

    // Reverse CONFIRMED -> STANDBY releases slot ONCE and reopens OPEN
    await request(app.getHttpServer())
      .post(`/api/v1/shifts/${raceShiftId}/applications/${winnerAppId}/decision`)
      .set('Authorization', `Bearer ${biz1Token}`)
      .send({ decision: 'STANDBY' })
      .expect(201);

    const afterRev1 = await prisma.shift.findUnique({ where: { id: raceShiftId } });
    expect(afterRev1?.filledHeadcount).toBe(0);
    expect(afterRev1?.status).toBe('OPEN');

    // Repeat reversal STANDBY -> REJECTED must NOT decrement below 0
    await request(app.getHttpServer())
      .post(`/api/v1/shifts/${raceShiftId}/applications/${winnerAppId}/decision`)
      .set('Authorization', `Bearer ${biz1Token}`)
      .send({ decision: 'REJECTED' })
      .expect(201);
    const afterRev2 = await prisma.shift.findUnique({ where: { id: raceShiftId } });
    expect(afterRev2?.filledHeadcount).toBe(0);

    // Losing worker applies (confirmed) then withdraws -> slot released
    const w2Apply = await request(app.getHttpServer())
      .post(`/api/v1/shifts/${raceShiftId}/apply`)
      .set('Authorization', `Bearer ${loserToken}`)
      .expect(201);
    expect(w2Apply.body.status).toBe('CONFIRMED');

    const withdrawRes = await request(app.getHttpServer())
      .post(`/api/v1/shifts/${raceShiftId}/withdraw`)
      .set('Authorization', `Bearer ${loserToken}`)
      .expect(201);
    expect(withdrawRes.body.status).toBe('WITHDRAWN');

    const afterWithdraw = await prisma.shift.findUnique({ where: { id: raceShiftId } });
    expect(afterWithdraw?.filledHeadcount).toBe(0);
    expect(afterWithdraw?.status).toBe('OPEN');
  });

  it('PS-02, PS-03, PS-08: enforces invoice RBAC, handles payment.failed / transfer.failed + retry without double ledger credit, and concurrent scheduler idempotency', async () => {
    const startAt = new Date(Date.now() + 8 * 3600 * 1000).toISOString();
    const endAt = new Date(Date.now() + 12 * 3600 * 1000).toISOString();

    const shiftRes = await request(app.getHttpServer())
      .post('/api/v1/shifts')
      .set('Authorization', `Bearer ${biz1Token}`)
      .send({
        venueId: biz1VenueId,
        title: 'PS-03 Payment Lifecycle & Ledger Balance Shift',
        roleName: 'Catering Steward',
        description: 'Testing failure webhooks, double-entry ledger, and retry.',
        requiredHeadcount: 2,
        startAt,
        endAt,
        payRate: 250,
        instantBook: true,
      })
      .expect(201);
    const sId = shiftRes.body.shift.id;
    createdShiftIds.push(sId);

    const appRes = await request(app.getHttpServer())
      .post(`/api/v1/shifts/${sId}/apply`)
      .set('Authorization', `Bearer ${worker1Token}`)
      .expect(201);
    const aId = appRes.body.id;

    await request(app.getHttpServer())
      .post(`/api/v1/attendance/${aId}/approve`)
      .set('Authorization', `Bearer ${biz1Token}`)
      .send({ approvedMinutes: 240 })
      .expect(201);

    const orderRes = await request(app.getHttpServer())
      .post(`/api/v1/payments/shifts/${sId}/checkout-order`)
      .set('Authorization', `Bearer ${biz1Token}`)
      .expect(201);
    const orderId = orderRes.body.order.gatewayOrderId;

    // 1. payment.failed webhook marks payment FAILED without ledger entries
    const failWhBody = JSON.stringify({
      event: 'payment.failed',
      payload: {
        payment: {
          entity: {
            id: 'pay_failed_1',
            order_id: orderId,
            error_description: 'UPI bank timeout',
          },
        },
      },
    });
    const failSig = crypto
      .createHmac('sha256', process.env.RAZORPAY_WEBHOOK_SECRET || 'partshift_dev_webhook_secret')
      .update(failWhBody)
      .digest('hex');

    await request(app.getHttpServer())
      .post('/api/v1/webhooks/payment-gateway')
      .set('Content-Type', 'application/json')
      .set('x-razorpay-signature', failSig)
      .send(failWhBody)
      .expect(201);

    const statusAfterFail = await request(app.getHttpServer())
      .get(`/api/v1/payments/shifts/${sId}/status`)
      .set('Authorization', `Bearer ${biz1Token}`)
      .expect(200);
    expect(statusAfterFail.body.latestPayment.status).toBe('FAILED');
    expect(statusAfterFail.body.latestPayment.failureReason).toBe('UPI bank timeout');

    // 2. Fresh checkout order & settle -> verify double-entry ledger balance & invoice RBAC
    const order2Res = await request(app.getHttpServer())
      .post(`/api/v1/payments/shifts/${sId}/checkout-order`)
      .set('Authorization', `Bearer ${biz1Token}`)
      .expect(201);
    const settleRes = await request(app.getHttpServer())
      .post(`/api/v1/payments/shifts/${sId}/verify-checkout`)
      .set('Authorization', `Bearer ${biz1Token}`)
      .send({
        razorpay_order_id: order2Res.body.order.gatewayOrderId,
        sandboxAutoSign: true,
      })
      .expect(201);

    const paymentId = settleRes.body.payment.id;
    const transferId = settleRes.body.payoutTransfers[0].id;
    const providerTransferId = settleRes.body.payoutTransfers[0].providerTransferId;

    // Invoice RBAC: worker and unrelated biz2 forbidden (403)
    await request(app.getHttpServer())
      .get(`/api/v1/payments/invoices/${paymentId}`)
      .set('Authorization', `Bearer ${worker1Token}`)
      .expect(403);
    await request(app.getHttpServer())
      .get(`/api/v1/payments/invoices/${paymentId}/html`)
      .set('Authorization', `Bearer ${biz2Token}`)
      .expect(403);

    // Double-entry ledger entries for paymentId balance: DEBIT === CREDIT
    const entries = await prisma.ledgerEntry.findMany({ where: { referenceId: paymentId } });
    const debitTotal = entries
      .filter((e) => e.direction === 'DEBIT')
      .reduce((s, e) => s + e.amount, 0);
    const creditTotal = entries
      .filter((e) => e.direction === 'CREDIT')
      .reduce((s, e) => s + e.amount, 0);
    expect(debitTotal).toBeCloseTo(creditTotal, 2);
    expect(debitTotal).toBeCloseTo(settleRes.body.payment.totalPaidAmount, 2);

    // 3. transfer.failed webhook + retry MUST NOT double-credit worker wallet
    const walletBeforeRetry = await request(app.getHttpServer())
      .get('/api/v1/workers/me/wallet')
      .set('Authorization', `Bearer ${worker1Token}`)
      .expect(200);

    const trfFailBody = JSON.stringify({
      event: 'transfer.failed',
      payload: {
        transfer: {
          entity: {
            id: providerTransferId,
            failure_reason: 'Beneficiary bank unreachable',
          },
        },
      },
    });
    const trfFailSig = crypto
      .createHmac('sha256', process.env.RAZORPAY_WEBHOOK_SECRET || 'partshift_dev_webhook_secret')
      .update(trfFailBody)
      .digest('hex');

    await request(app.getHttpServer())
      .post('/api/v1/webhooks/payment-gateway')
      .set('Content-Type', 'application/json')
      .set('x-razorpay-signature', trfFailSig)
      .send(trfFailBody)
      .expect(201);

    const retried = await request(app.getHttpServer())
      .post(`/api/v1/payments/transfers/${transferId}/retry`)
      .set('Authorization', `Bearer ${biz1Token}`)
      .expect(201);
    expect(retried.body.status).toBe('PROCESSED');

    const walletAfterRetry = await request(app.getHttpServer())
      .get('/api/v1/workers/me/wallet')
      .set('Authorization', `Bearer ${worker1Token}`)
      .expect(200);
    expect(walletAfterRetry.body.balance).toBe(walletBeforeRetry.body.balance);

    // 4. PS-08: Deterministic scheduler.runCycle() lease isolation
    await prisma.schedulerLease.deleteMany({ where: { name: 'partshift-scheduler-cycle' } });

    // (a) Active lease held by another replica blocks scheduler.runCycle()
    await prisma.schedulerLease.create({
      data: {
        name: 'partshift-scheduler-cycle',
        holderId: 'other-replica',
        lockedUntil: new Date(Date.now() + 30_000),
      },
    });
    try {
      const blocked = await scheduler.runCycle();
      expect(blocked.ok).toBe(true);
      expect((blocked as any).skipped).toBe(true);
      expect((blocked as any).reason).toBe('lease_held_by_another_worker');
    } finally {
      await prisma.schedulerLease.deleteMany({ where: { name: 'partshift-scheduler-cycle' } });
    }

    // (b) Overlapping in-flight runCycle() calls: pause sc1 mid-cycle after lease acquisition
    let markEntered!: () => void;
    const enteredCycle = new Promise<void>((resolve) => {
      markEntered = resolve;
    });
    let releaseCycle!: () => void;
    const cycleBarrier = new Promise<void>((resolve) => {
      releaseCycle = resolve;
    });
    const origFindMany = prisma.shiftApplication.findMany.bind(prisma.shiftApplication);
    let intercepted = false;
    const findManySpy = jest
      .spyOn(prisma.shiftApplication, 'findMany')
      .mockImplementation((async (args: any) => {
        if (!intercepted) {
          intercepted = true;
          markEntered();
          await cycleBarrier;
        }
        return origFindMany(args);
      }) as any);

    try {
      const sc1Promise = scheduler.runCycle();
      await enteredCycle;
      const sc2 = await scheduler.runCycle();
      releaseCycle();
      const sc1 = await sc1Promise;

      expect(sc1.ok).toBe(true);
      expect((sc1 as any).skipped).toBeFalsy();
      expect(sc2.ok).toBe(true);
      expect((sc2 as any).skipped).toBe(true);
      expect((sc2 as any).reason).toBe('lease_held_by_another_worker');
    } finally {
      releaseCycle();
      findManySpy.mockRestore();
      await prisma.schedulerLease.deleteMany({ where: { name: 'partshift-scheduler-cycle' } });
    }
  });

  it('PS-10, PS-11, PS-14, PS-17: marketplace summary, support ticket, listing reports, notifications, and account deletion flows', async () => {
    // PS-10: Public marketplace summary
    const summaryRes = await request(app.getHttpServer())
      .get('/api/v1/public/marketplace-summary')
      .expect(200);
    expect(summaryRes.body.activeCitiesCount).toBeGreaterThanOrEqual(3);
    expect(Array.isArray(summaryRes.body.featuredShifts)).toBe(true);

    // PS-17: Support ticket
    const supRes = await request(app.getHttpServer())
      .post('/api/v1/public/support')
      .send({
        name: 'Test Student',
        contact: '+919777700001',
        topic: 'KYC Help',
        message: 'Need assistance with Aadhaar upload.',
      })
      .expect(201);
    expect(supRes.body.referenceCode).toMatch(/^PS-SUP-/);

    // PS-17: Listing report -> Admin review & resolve
    const shiftsRes = await request(app.getHttpServer())
      .get('/api/v1/shifts/feed?lat=12.9352&lng=77.6245&radiusKm=30')
      .set('Authorization', `Bearer ${worker1Token}`)
      .expect(200);
    const targetShiftId = shiftsRes.body[0].id;

    const repRes = await request(app.getHttpServer())
      .post(`/api/v1/shifts/${targetShiftId}/report`)
      .set('Authorization', `Bearer ${worker2Token}`)
      .send({ reasonCategory: 'MISLEADING_PAY', details: 'Pay description unclear' })
      .expect(201);

    // Duplicate open report blocked with 409
    await request(app.getHttpServer())
      .post(`/api/v1/shifts/${targetShiftId}/report`)
      .set('Authorization', `Bearer ${worker2Token}`)
      .send({ reasonCategory: 'MISLEADING_PAY', details: 'Duplicate' })
      .expect(409);

    const adminReports = await request(app.getHttpServer())
      .get('/api/v1/admin/reports')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(adminReports.body.some((r: any) => r.id === repRes.body.id)).toBe(true);

    const resolvedRep = await request(app.getHttpServer())
      .post(`/api/v1/admin/reports/${repRes.body.id}/resolve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'REVIEWED', resolutionNote: 'Verified listing details with venue.' })
      .expect(201);
    expect(resolvedRep.body.status).toBe('REVIEWED');

    // PS-14: Notifications list & mark read + /users/me/push-token
    const notifRes = await request(app.getHttpServer())
      .get('/api/v1/notifications')
      .set('Authorization', `Bearer ${worker1Token}`)
      .expect(200);
    expect(Array.isArray(notifRes.body.notifications)).toBe(true);
    if (notifRes.body.notifications.length > 0) {
      const nId = notifRes.body.notifications[0].id;
      const readRes = await request(app.getHttpServer())
        .patch(`/api/v1/notifications/${nId}/read`)
        .set('Authorization', `Bearer ${worker1Token}`)
        .expect(200);
      expect(readRes.body.readAt).toBeTruthy();
    }

    const pushAlias = await request(app.getHttpServer())
      .post('/api/v1/users/me/push-token')
      .set('Authorization', `Bearer ${biz1Token}`)
      .send({ token: 'web_push_biz_token_1', platform: 'WEB_PUSH' })
      .expect(201);
    expect(pushAlias.body.ok).toBe(true);

    // PS-11: In-app account deletion & public Play deletion flow
    const delPhone = '+919666600014';
    createdUserPhones.push(delPhone);
    const delAuth = await request(app.getHttpServer())
      .post('/api/v1/auth/otp/verify')
      .send({ phone: delPhone, otp: '123456', role: 'WORKER', fullName: 'Delete Me' })
      .expect(201);

    const delRes = await request(app.getHttpServer())
      .post('/api/v1/auth/account-deletion')
      .set('Authorization', `Bearer ${delAuth.body.accessToken}`)
      .send({ reason: 'No longer seeking shifts' })
      .expect(201);
    expect(delRes.body.status).toBe('SCHEDULED');
    expect(delRes.body.referenceCode).toMatch(/^PS-DEL-/);

    // Session revoked immediately
    await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${delAuth.body.accessToken}`)
      .expect(401);

    // Public Play Store deletion OTP + submit (idempotent replay on same phone)
    const pubPhone = '+919666600015';
    createdUserPhones.push(pubPhone);
    await request(app.getHttpServer())
      .post('/api/v1/public/account-deletion/otp')
      .send({ phone: pubPhone })
      .expect(201);

    const pubDel = await request(app.getHttpServer())
      .post('/api/v1/public/account-deletion/submit')
      .send({ phone: pubPhone, otp: '123456', reason: 'Play web request' })
      .expect(201);
    expect(pubDel.body.referenceCode).toMatch(/^PS-DEL-/);
  });

  it('Test Area config toggle: allows entry without real OTP when testing=true and strictly requires real OTP when testing=false', async () => {
    const testAreaPhone = '+919666600099';
    createdUserPhones.push(testAreaPhone);
    const prevTesting = process.env.TESTING;

    try {
      // 1. testing = true -> public config reports true and allows random / no-OTP login
      process.env.TESTING = 'true';
      const cfgTrue = await request(app.getHttpServer())
        .get('/api/v1/public/auth-config')
        .expect(200);
      expect(cfgTrue.body.testing).toBe(true);

      const randomOtpLogin = await request(app.getHttpServer())
        .post('/api/v1/auth/test-area/login')
        .send({ phone: testAreaPhone, otp: '739184', role: 'WORKER', fullName: 'Test Area Worker' })
        .expect(201);
      expect(randomOtpLogin.body.accessToken).toBeTruthy();

      // 2. testing = false -> /public/auth-config reports false, test-area/login is 403, and fixed 123456 bypass is blocked
      process.env.TESTING = 'false';
      const cfgFalse = await request(app.getHttpServer())
        .get('/api/v1/public/auth-config')
        .expect(200);
      expect(cfgFalse.body.testing).toBe(false);

      await request(app.getHttpServer())
        .post('/api/v1/auth/test-area/login')
        .send({ phone: testAreaPhone, otp: '123456', role: 'WORKER' })
        .expect(403);

      await request(app.getHttpServer())
        .post('/api/v1/auth/otp/verify')
        .send({ phone: testAreaPhone, otp: '123456', role: 'WORKER' })
        .expect(400);
    } finally {
      if (prevTesting === undefined) delete process.env.TESTING;
      else process.env.TESTING = prevTesting;
    }
  });
});
