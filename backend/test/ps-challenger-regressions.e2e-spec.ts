import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as request from 'supertest';
import cookieParser = require('cookie-parser');
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { RealtimeGateway } from '../src/realtime/realtime.gateway';

describe('PartShift Challenger Regression Suite (Uncovered Security & Concurrency Bugs)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  let w1Token: string;
  let w2Token: string;
  let w2UserId: string;
  let b1Token: string;
  let b1VenueId: string;

  const createdShiftIds: string[] = [];
  const createdPhones: string[] = [];
  const originalEnv = { ...process.env };
  const originalFetch = global.fetch;

  const restoreEnv = () => {
    for (const k of Object.keys(process.env)) {
      if (!(k in originalEnv)) delete process.env[k];
    }
    Object.assign(process.env, originalEnv);
    global.fetch = originalFetch;
  };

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

    const w1 = await request(app.getHttpServer())
      .post('/api/v1/auth/otp/verify')
      .send({ phone: '+919777700001', otp: '123456', role: 'WORKER' })
      .expect(201);
    w1Token = w1.body.accessToken;

    const b1 = await request(app.getHttpServer())
      .post('/api/v1/auth/otp/verify')
      .send({ phone: '+919888800001', otp: '123456', role: 'BUSINESS' })
      .expect(201);
    b1Token = b1.body.accessToken;

    const venuesRes = await request(app.getHttpServer())
      .get('/api/v1/businesses/me/venues')
      .set('Authorization', `Bearer ${b1Token}`)
      .expect(200);
    b1VenueId = venuesRes.body[0].id;

    const w2Phone = '+919444400001';
    createdPhones.push(w2Phone);
    const w2 = await request(app.getHttpServer())
      .post('/api/v1/auth/otp/verify')
      .send({ phone: w2Phone, otp: '123456', role: 'WORKER', fullName: 'Regression Worker 2' })
      .expect(201);
    w2Token = w2.body.accessToken;
    w2UserId = w2.body.user.id;
    await prisma.workerProfile.update({
      where: { userId: w2UserId },
      data: { kycStatus: 'VERIFIED', verifiedBadge: true, upiVpa: 'regw2@okaxis' },
    });
  });

  afterEach(() => {
    restoreEnv();
  });

  afterAll(async () => {
    restoreEnv();
    for (const sid of createdShiftIds) {
      await prisma.shift.delete({ where: { id: sid } }).catch(() => undefined);
    }
    for (const phone of createdPhones) {
      await prisma.deletionRequest.deleteMany({ where: { phone } }).catch(() => undefined);
      await prisma.user.deleteMany({ where: { phone } }).catch(() => undefined);
    }
    await app.close();
  });

  it('PS-01: concurrent invalid OTP attempts atomically reach maxAttempts=5 and lock out', async () => {
    const phone = '+919444400002';
    createdPhones.push(phone);
    process.env.OTP_MODE = 'live';
    process.env.OTP_PROVIDER = 'msg91';
    process.env.MSG91_AUTH_KEY = 'reg_test_key';
    process.env.MSG91_TEMPLATE_ID = 'reg_test_tmpl';
    global.fetch = jest.fn(async () => ({
      ok: true,
      json: async () => ({ request_id: 'reg_msg91_1' }),
    })) as any;

    await request(app.getHttpServer())
      .post('/api/v1/auth/otp/send')
      .send({ phone, role: 'WORKER' })
      .expect(201);

    const otpRow = await prisma.otpCode.findFirst({
      where: { phone, consumed: false },
      orderBy: { createdAt: 'desc' },
    });

    const responses = await Promise.all(
      Array.from({ length: 7 }).map(() =>
        request(app.getHttpServer())
          .post('/api/v1/auth/otp/verify')
          .send({ phone, otp: '000000', role: 'WORKER' }),
      ),
    );
    const updated = await prisma.otpCode.findUnique({ where: { id: otpRow!.id } });
    expect(responses.some((r) => r.status === 429)).toBe(true);
    expect(updated?.attempts).toBe(5);
    expect(updated?.consumed).toBe(true);
  });

  it('PS-01: logout with stale refreshToken and valid accessToken revokes active session', async () => {
    const phone = '+919444400003';
    createdPhones.push(phone);
    const login = await request(app.getHttpServer())
      .post('/api/v1/auth/otp/verify')
      .send({ phone, otp: '123456', role: 'WORKER' })
      .expect(201);

    await request(app.getHttpServer())
      .post('/api/v1/auth/logout')
      .set('Authorization', `Bearer ${login.body.accessToken}`)
      .send({ refreshToken: 'stale_rotated_refresh_token' })
      .expect(201);

    await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${login.body.accessToken}`)
      .expect(401);
  });

  it('PS-02: POST /admin/disputes rejects third-party user unrelated to applicationId', async () => {
    const startAt = new Date(Date.now() + 12 * 3600 * 1000).toISOString();
    const endAt = new Date(Date.now() + 16 * 3600 * 1000).toISOString();

    const sh = await request(app.getHttpServer())
      .post('/api/v1/shifts')
      .set('Authorization', `Bearer ${b1Token}`)
      .send({
        venueId: b1VenueId,
        title: 'Regression Dispute Isolation Shift',
        roleName: 'Steward',
        description: 'Verifies third-party dispute injection is blocked.',
        requiredHeadcount: 1,
        startAt,
        endAt,
        payRate: 250,
        instantBook: true,
      })
      .expect(201);
    createdShiftIds.push(sh.body.shift.id);

    const appRes = await request(app.getHttpServer())
      .post(`/api/v1/shifts/${sh.body.shift.id}/apply`)
      .set('Authorization', `Bearer ${w2Token}`)
      .expect(201);

    await request(app.getHttpServer())
      .post('/api/v1/admin/disputes')
      .set('Authorization', `Bearer ${w1Token}`)
      .send({
        applicationId: appRes.body.id,
        category: 'PAYMENT_HOLD',
        description: 'Unauthorized third party dispute',
      })
      .expect(403);
  });

  it('PS-09: reversing an EN_ROUTE application releases filledHeadcount and reopens shift', async () => {
    const startAt = new Date(Date.now() + 12 * 3600 * 1000).toISOString();
    const endAt = new Date(Date.now() + 16 * 3600 * 1000).toISOString();

    const sh = await request(app.getHttpServer())
      .post('/api/v1/shifts')
      .set('Authorization', `Bearer ${b1Token}`)
      .send({
        venueId: b1VenueId,
        title: 'Regression EN_ROUTE Slot Release Shift',
        roleName: 'Steward',
        description: 'Verifies EN_ROUTE reversal frees slot.',
        requiredHeadcount: 1,
        startAt,
        endAt,
        payRate: 250,
        instantBook: true,
      })
      .expect(201);
    const shiftId = sh.body.shift.id;
    createdShiftIds.push(shiftId);

    const appRes = await request(app.getHttpServer())
      .post(`/api/v1/shifts/${shiftId}/apply`)
      .set('Authorization', `Bearer ${w2Token}`)
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/shifts/${shiftId}/confirm-lockin`)
      .set('Authorization', `Bearer ${w2Token}`)
      .send({ enRoute: true })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/shifts/${shiftId}/applications/${appRes.body.id}/decision`)
      .set('Authorization', `Bearer ${b1Token}`)
      .send({ decision: 'REJECTED' })
      .expect(201);

    const after = await prisma.shift.findUnique({ where: { id: shiftId } });
    expect(after?.filledHeadcount).toBe(0);
    expect(after?.status).toBe('OPEN');
  });

  it('PS-05: cloneShift rejects cloning a BLOCKED shift directly to OPEN/APPROVED', async () => {
    const startAt = new Date(Date.now() + 24 * 3600 * 1000);
    const endAt = new Date(Date.now() + 28 * 3600 * 1000);
    const biz = await prisma.businessProfile.findFirst({ where: { venues: { some: { id: b1VenueId } } } });

    const blocked = await prisma.shift.create({
      data: {
        businessId: biz!.id,
        venueId: b1VenueId,
        title: 'Blocked Scam Shift',
        roleName: 'Helper',
        description: 'Blocked by Trust & Safety',
        dressCode: 'Casual',
        requiredHeadcount: 1,
        startAt,
        endAt,
        payRate: 200,
        status: 'BLOCKED',
        moderationStatus: 'BLOCKED',
        moderationReason: 'Scam',
      },
    });
    createdShiftIds.push(blocked.id);

    const cloneRes = await request(app.getHttpServer())
      .post(`/api/v1/shifts/${blocked.id}/clone`)
      .set('Authorization', `Bearer ${b1Token}`)
      .send({ offsetDays: 7 });
    if (cloneRes.body?.id) createdShiftIds.push(cloneRes.body.id);

    expect(cloneRes.status).toBeGreaterThanOrEqual(400);
  });

  it('PS-03: concurrent checkout-order without Idempotency-Key creates at most one PENDING Payment', async () => {
    const startAt = new Date(Date.now() + 10 * 3600 * 1000).toISOString();
    const endAt = new Date(Date.now() + 14 * 3600 * 1000).toISOString();

    const s1 = await request(app.getHttpServer())
      .post('/api/v1/shifts')
      .set('Authorization', `Bearer ${b1Token}`)
      .send({
        venueId: b1VenueId,
        title: 'Regression Concurrent Checkout Order Shift',
        roleName: 'Steward',
        description: 'Shift for concurrent checkout-order without Idempotency-Key.',
        requiredHeadcount: 1,
        startAt,
        endAt,
        payRate: 250,
        instantBook: true,
      })
      .expect(201);
    createdShiftIds.push(s1.body.shift.id);

    const a1 = await request(app.getHttpServer())
      .post(`/api/v1/shifts/${s1.body.shift.id}/apply`)
      .set('Authorization', `Bearer ${w2Token}`)
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/attendance/${a1.body.id}/approve`)
      .set('Authorization', `Bearer ${b1Token}`)
      .send({ approvedMinutes: 240 })
      .expect(201);

    await Promise.all([
      request(app.getHttpServer())
        .post(`/api/v1/payments/shifts/${s1.body.shift.id}/checkout-order`)
        .set('Authorization', `Bearer ${b1Token}`),
      request(app.getHttpServer())
        .post(`/api/v1/payments/shifts/${s1.body.shift.id}/checkout-order`)
        .set('Authorization', `Bearer ${b1Token}`),
    ]);
    const pendingCount = await prisma.payment.count({
      where: { shiftId: s1.body.shift.id, status: 'PENDING' },
    });
    expect(pendingCount).toBe(1);
  });

  it('PS-03: cross-shift gatewayOrderId on verify-checkout returns 4xx instead of 500 P2002', async () => {
    const startAt = new Date(Date.now() + 10 * 3600 * 1000).toISOString();
    const endAt = new Date(Date.now() + 14 * 3600 * 1000).toISOString();

    const s1 = await request(app.getHttpServer())
      .post('/api/v1/shifts')
      .set('Authorization', `Bearer ${b1Token}`)
      .send({
        venueId: b1VenueId,
        title: 'Regression Cross-Shift Order 1',
        roleName: 'Steward',
        description: 'Shift 1.',
        requiredHeadcount: 1,
        startAt,
        endAt,
        payRate: 250,
        instantBook: true,
      })
      .expect(201);
    const s2 = await request(app.getHttpServer())
      .post('/api/v1/shifts')
      .set('Authorization', `Bearer ${b1Token}`)
      .send({
        venueId: b1VenueId,
        title: 'Regression Cross-Shift Order 2',
        roleName: 'Steward',
        description: 'Shift 2.',
        requiredHeadcount: 1,
        startAt,
        endAt,
        payRate: 250,
        instantBook: true,
      })
      .expect(201);
    createdShiftIds.push(s1.body.shift.id, s2.body.shift.id);

    const a1 = await request(app.getHttpServer())
      .post(`/api/v1/shifts/${s1.body.shift.id}/apply`)
      .set('Authorization', `Bearer ${w2Token}`)
      .expect(201);
    const a2 = await request(app.getHttpServer())
      .post(`/api/v1/shifts/${s2.body.shift.id}/apply`)
      .set('Authorization', `Bearer ${w2Token}`)
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/attendance/${a1.body.id}/approve`)
      .set('Authorization', `Bearer ${b1Token}`)
      .send({ approvedMinutes: 240 })
      .expect(201);
    await request(app.getHttpServer())
      .post(`/api/v1/attendance/${a2.body.id}/approve`)
      .set('Authorization', `Bearer ${b1Token}`)
      .send({ approvedMinutes: 240 })
      .expect(201);

    const ord1 = await request(app.getHttpServer())
      .post(`/api/v1/payments/shifts/${s1.body.shift.id}/checkout-order`)
      .set('Authorization', `Bearer ${b1Token}`)
      .expect(201);

    const crossOrder = await request(app.getHttpServer())
      .post(`/api/v1/payments/shifts/${s2.body.shift.id}/verify-checkout`)
      .set('Authorization', `Bearer ${b1Token}`)
      .send({ razorpay_order_id: ord1.body.order.gatewayOrderId, sandboxAutoSign: true });
    expect(crossOrder.status).toBeGreaterThanOrEqual(400);
    expect(crossOrder.status).toBeLessThan(500);
  });

  it('PS-03: concurrent retryPayoutTransfer invokes Razorpay Route transfer at most once', async () => {
    const startAt = new Date(Date.now() + 10 * 3600 * 1000).toISOString();
    const endAt = new Date(Date.now() + 14 * 3600 * 1000).toISOString();

    const s1 = await request(app.getHttpServer())
      .post('/api/v1/shifts')
      .set('Authorization', `Bearer ${b1Token}`)
      .send({
        venueId: b1VenueId,
        title: 'Regression Retry Transfer Race Shift',
        roleName: 'Steward',
        description: 'Concurrent retryPayoutTransfer race test.',
        requiredHeadcount: 1,
        startAt,
        endAt,
        payRate: 250,
        instantBook: true,
      })
      .expect(201);
    createdShiftIds.push(s1.body.shift.id);

    const a1 = await request(app.getHttpServer())
      .post(`/api/v1/shifts/${s1.body.shift.id}/apply`)
      .set('Authorization', `Bearer ${w2Token}`)
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/attendance/${a1.body.id}/approve`)
      .set('Authorization', `Bearer ${b1Token}`)
      .send({ approvedMinutes: 240 })
      .expect(201);

    const settled = await request(app.getHttpServer())
      .post(`/api/v1/payments/shifts/${s1.body.shift.id}/settle`)
      .set('Authorization', `Bearer ${b1Token}`)
      .expect(201);

    const trfId = settled.body.payoutTransfers[0].id;
    await prisma.payoutTransfer.update({
      where: { id: trfId },
      data: { status: 'FAILED', utr: null, failureReason: 'Simulated failure' },
    });
    await prisma.workerProfile.update({
      where: { userId: w2UserId },
      data: { razorpayAccountId: 'acc_reg_live_1' },
    });

    process.env.RAZORPAY_KEY_ID = 'rzp_test_reg_live';
    process.env.RAZORPAY_KEY_SECRET = 'secret_reg_live';
    let routeCalls = 0;
    global.fetch = jest.fn(async (url: string) => {
      if (String(url).includes('/transfers')) {
        routeCalls++;
        await new Promise((r) => setTimeout(r, 80));
        return {
          ok: true,
          json: async () => ({ items: [{ id: `trf_reg_${routeCalls}`, settlement_utr: null }] }),
        } as any;
      }
      return { ok: false, status: 400, text: async () => 'bad' } as any;
    }) as any;

    await Promise.all([
      request(app.getHttpServer())
        .post(`/api/v1/payments/transfers/${trfId}/retry`)
        .set('Authorization', `Bearer ${b1Token}`),
      request(app.getHttpServer())
        .post(`/api/v1/payments/transfers/${trfId}/retry`)
        .set('Authorization', `Bearer ${b1Token}`),
    ]);

    expect(routeCalls).toBe(1);
  });

  it('PS-09: confirm-lockin rejects SHORTLISTED and STANDBY applications without self-promotion', async () => {
    const startAt = new Date(Date.now() + 12 * 3600 * 1000).toISOString();
    const endAt = new Date(Date.now() + 16 * 3600 * 1000).toISOString();

    const sh = await request(app.getHttpServer())
      .post('/api/v1/shifts')
      .set('Authorization', `Bearer ${b1Token}`)
      .send({
        venueId: b1VenueId,
        title: 'Regression Lock-In Guard Shift',
        roleName: 'Steward',
        description: 'Ensures SHORTLISTED/STANDBY cannot self-promote via confirm-lockin.',
        requiredHeadcount: 1,
        startAt,
        endAt,
        payRate: 250,
        instantBook: false,
      })
      .expect(201);
    const shiftId = sh.body.shift.id;
    createdShiftIds.push(shiftId);

    const appRes = await request(app.getHttpServer())
      .post(`/api/v1/shifts/${shiftId}/apply`)
      .set('Authorization', `Bearer ${w2Token}`)
      .expect(201);
    expect(appRes.body.status).toBe('APPLIED');

    // APPLIED cannot lock in
    await request(app.getHttpServer())
      .post(`/api/v1/shifts/${shiftId}/confirm-lockin`)
      .set('Authorization', `Bearer ${w2Token}`)
      .send({ enRoute: false })
      .expect(400);

    // SHORTLISTED cannot self-promote to CONFIRMED/EN_ROUTE
    await request(app.getHttpServer())
      .post(`/api/v1/shifts/${shiftId}/applications/${appRes.body.id}/decision`)
      .set('Authorization', `Bearer ${b1Token}`)
      .send({ decision: 'SHORTLISTED' })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/shifts/${shiftId}/confirm-lockin`)
      .set('Authorization', `Bearer ${w2Token}`)
      .send({ enRoute: false })
      .expect(400);

    // STANDBY cannot self-promote to CONFIRMED/EN_ROUTE
    await request(app.getHttpServer())
      .post(`/api/v1/shifts/${shiftId}/applications/${appRes.body.id}/decision`)
      .set('Authorization', `Bearer ${b1Token}`)
      .send({ decision: 'STANDBY' })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/shifts/${shiftId}/confirm-lockin`)
      .set('Authorization', `Bearer ${w2Token}`)
      .send({ enRoute: true })
      .expect(400);

    const shiftBeforeConfirm = await prisma.shift.findUnique({ where: { id: shiftId } });
    const appBeforeConfirm = await prisma.shiftApplication.findUnique({ where: { id: appRes.body.id } });
    expect(shiftBeforeConfirm?.filledHeadcount).toBe(0);
    expect(appBeforeConfirm?.status).toBe('STANDBY');

    // CONFIRMED worker CAN lock in / mark EN_ROUTE
    await request(app.getHttpServer())
      .post(`/api/v1/shifts/${shiftId}/applications/${appRes.body.id}/decision`)
      .set('Authorization', `Bearer ${b1Token}`)
      .send({ decision: 'CONFIRMED' })
      .expect(201);

    const lockedIn = await request(app.getHttpServer())
      .post(`/api/v1/shifts/${shiftId}/confirm-lockin`)
      .set('Authorization', `Bearer ${w2Token}`)
      .send({ enRoute: true })
      .expect(201);
    expect(lockedIn.body.status).toBe('EN_ROUTE');
  });

  it('PS-02: GET /api/v1/shifts/feed rejects non-numeric radiusKm with 400 Bad Request', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/shifts/feed?radiusKm=abc')
      .set('Authorization', `Bearer ${w1Token}`)
      .expect(400);
    expect(String(res.body.message)).toMatch(/radiusKm/i);
  });

  it('PS-07: RealtimeGateway rejects join_room after /auth/logout revokes DB session', async () => {
    const phone = '+919444400004';
    createdPhones.push(phone);
    const login = await request(app.getHttpServer())
      .post('/api/v1/auth/otp/verify')
      .send({ phone, otp: '123456', role: 'WORKER' })
      .expect(201);

    const gateway = app.get(RealtimeGateway);
    const joinedRooms: string[] = [];
    const mockSocket: any = {
      handshake: { auth: { token: login.body.accessToken }, headers: {} },
      data: {},
      join: jest.fn(async (room: string) => {
        joinedRooms.push(room);
      }),
      disconnect: jest.fn(),
    };

    await gateway.handleConnection(mockSocket);
    expect(mockSocket.disconnect).not.toHaveBeenCalled();
    expect(mockSocket.data.user?.userId).toBe(login.body.user.id);

    const joinBefore = await gateway.handleJoinRoom(mockSocket, {
      room: `user:${login.body.user.id}`,
    });
    expect(joinBefore).toEqual({ joined: `user:${login.body.user.id}` });

    await request(app.getHttpServer())
      .post('/api/v1/auth/logout')
      .set('Authorization', `Bearer ${login.body.accessToken}`)
      .expect(201);

    const joinAfter = await gateway.handleJoinRoom(mockSocket, {
      room: `user:${login.body.user.id}`,
    });
    expect(joinAfter).toEqual({ error: 'Unauthorized' });
    expect(mockSocket.disconnect).toHaveBeenCalledWith(true);
  });

  it('Security audit regressions: rejects NaN geofence bypass, SVG/spoofed KYC uploads, cross-account KYC URLs, proTier escalation, blocked shift backup, cross-account review hijack, and banned refresh', async () => {
    // 1. Storage MIME allowlist + magic-byte validation
    const svgBase64 = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>', 'utf8').toString('base64');
    await request(app.getHttpServer())
      .post('/api/v1/storage/kyc-upload')
      .set('Authorization', `Bearer ${w2Token}`)
      .send({ side: 'front', base64Data: `data:image/svg+xml;base64,${svgBase64}` })
      .expect(400);

    await request(app.getHttpServer())
      .post('/api/v1/storage/kyc-upload')
      .set('Authorization', `Bearer ${w2Token}`)
      .send({ side: 'front', base64Data: `data:image/png;base64,${svgBase64}` })
      .expect(400);

    // 2. Cross-account KYC URL reference rejected
    await request(app.getHttpServer())
      .post('/api/v1/workers/me/kyc')
      .set('Authorization', `Bearer ${w2Token}`)
      .send({
        docType: 'PAN',
        docNumber: 'ABCDE1234F',
        dob: '2000-01-15',
        frontImageUrl: '/api/v1/storage/kyc/other-user-id/front_123.png',
        selfieImageUrl: `/api/v1/storage/kyc/${w2UserId}/selfie_123.png`,
      })
      .expect(400);

    // 3. Business cannot self-escalate proTier via PATCH /businesses/me
    const bizBefore = await request(app.getHttpServer())
      .get('/api/v1/businesses/me')
      .set('Authorization', `Bearer ${b1Token}`)
      .expect(200);
    await request(app.getHttpServer())
      .patch('/api/v1/businesses/me')
      .set('Authorization', `Bearer ${b1Token}`)
      .send({ proTier: !bizBefore.body.proTier })
      .expect(200);
    const bizAfter = await request(app.getHttpServer())
      .get('/api/v1/businesses/me')
      .set('Authorization', `Bearer ${b1Token}`)
      .expect(200);
    expect(bizAfter.body.proTier).toBe(bizBefore.body.proTier);

    // 4. Create a shift + confirm w2 -> verify NaN geofence bypass blocked, negative minutes blocked, third-party review blocked, and blocked-shift backup blocked
    const startAt = new Date(Date.now() + 36 * 3600 * 1000).toISOString();
    const endAt = new Date(Date.now() + 40 * 3600 * 1000).toISOString();
    const sh = await request(app.getHttpServer())
      .post('/api/v1/shifts')
      .set('Authorization', `Bearer ${b1Token}`)
      .send({
        venueId: b1VenueId,
        title: 'Security Audit Shift <script>alert(1)</script>',
        roleName: 'Event Crew',
        description: 'Clean setup shift for audit verification.',
        requiredHeadcount: 1,
        startAt,
        endAt,
        payRate: 220,
      })
      .expect(201);
    const shiftId = sh.body.shift.id;
    createdShiftIds.push(shiftId);

    const appRes = await request(app.getHttpServer())
      .post(`/api/v1/shifts/${shiftId}/apply`)
      .set('Authorization', `Bearer ${w2Token}`)
      .expect(201);
    await request(app.getHttpServer())
      .post(`/api/v1/shifts/${shiftId}/applications/${appRes.body.id}/decision`)
      .set('Authorization', `Bearer ${b1Token}`)
      .send({ decision: 'CONFIRMED' })
      .expect(201);

    // NaN / invalid coordinates must NOT bypass geofence check-in
    await request(app.getHttpServer())
      .post('/api/v1/attendance/check-in')
      .set('Authorization', `Bearer ${w2Token}`)
      .send({ shiftId, lat: 'not-a-coord', lng: 77.6, method: 'OTP', proof: '0000' })
      .expect(400);

    // Negative approvedMinutes rejected
    await request(app.getHttpServer())
      .post(`/api/v1/attendance/${appRes.body.id}/approve`)
      .set('Authorization', `Bearer ${b1Token}`)
      .send({ approvedMinutes: -120 })
      .expect(400);

    // Approve valid minutes and settle (sandbox) then verify review RBAC & HTML-escaped invoice
    await request(app.getHttpServer())
      .post(`/api/v1/attendance/${appRes.body.id}/approve`)
      .set('Authorization', `Bearer ${b1Token}`)
      .send({ approvedMinutes: 240 })
      .expect(201);

    const settled = await request(app.getHttpServer())
      .post(`/api/v1/payments/shifts/${shiftId}/settle`)
      .set('Authorization', `Bearer ${b1Token}`)
      .expect(201);

    const invHtml = await request(app.getHttpServer())
      .get(`/api/v1/payments/invoices/${settled.body.payment.id}/html`)
      .set('Authorization', `Bearer ${b1Token}`)
      .expect(200);
    expect(invHtml.body.html).not.toContain('<script>alert(1)</script>');
    expect(invHtml.body.html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');

    // Unrelated worker (w1) cannot submit review for w2's application
    await request(app.getHttpServer())
      .post(`/api/v1/payments/applications/${appRes.body.id}/review`)
      .set('Authorization', `Bearer ${w1Token}`)
      .send({ rating: 1, comment: 'Hijacked review' })
      .expect(403);

    // Blocked shift cannot be reopened via request-backup
    await prisma.shift.update({
      where: { id: shiftId },
      data: { status: 'BLOCKED', moderationStatus: 'BLOCKED' },
    });
    await request(app.getHttpServer())
      .post(`/api/v1/shifts/${shiftId}/request-backup`)
      .set('Authorization', `Bearer ${b1Token}`)
      .expect(400);

    // 5. Public account-deletion respects TESTING=false (rejects fixed 123456 bypass)
    const delPhone = '+919444400009';
    createdPhones.push(delPhone);
    process.env.TESTING = 'false';
    await request(app.getHttpServer())
      .post('/api/v1/public/account-deletion/submit')
      .send({ phone: delPhone, otp: '123456', reason: 'Bypass attempt' })
      .expect(400);
    process.env.TESTING = 'true'; // Restore the isolated fixture login for the next assertion.

    // 6. Banned user cannot refresh session tokens
    const banPhone = '+919444400010';
    createdPhones.push(banPhone);
    const banLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/otp/verify')
      .send({ phone: banPhone, otp: '123456', role: 'WORKER' })
      .expect(201);
    await prisma.user.update({
      where: { id: banLogin.body.user.id },
      data: { status: 'BANNED' },
    });
    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: banLogin.body.refreshToken })
      .expect(403);
  });
});
