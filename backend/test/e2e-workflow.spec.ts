import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as request from 'supertest';
import cookieParser = require('cookie-parser');
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';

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

    app = moduleRef.createNestApplication();
    app.use(cookieParser());
    app.setGlobalPrefix('api/v1');
    await app.init();
    prisma = app.get(PrismaService);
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
});
