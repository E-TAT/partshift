import { ServiceUnavailableException } from '@nestjs/common';
import * as jwt from 'jsonwebtoken';
import { AdaptersService } from './integrations/adapters.service';
import { AiClientService } from './integrations/ai-client.service';
import { VaultService } from './modules/storage/vault.service';
import { RealtimeGateway } from './realtime/realtime.gateway';
import { JWT_SECRET } from './common/auth.guard';
import { isTestingEnabled } from './common/testing-config';
import {
  generateAttendanceToken,
  haversineDistanceMeters,
  maskDocNumber,
  verifyAttendanceProof,
} from './common/geo.util';

describe('PartShift Unit Tests (PS-01, PS-02, PS-03, PS-05, PS-19)', () => {
  const originalEnv = { ...process.env };
  const originalFetch = global.fetch;

  afterEach(() => {
    process.env = { ...originalEnv };
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  describe('PS-01 AdaptersService.sendOtp production/live isolation', () => {
    it('throws 503 OTP_PROVIDER_UNAVAILABLE when NODE_ENV=production without live OTP creds and never returns devOtp', async () => {
      process.env.NODE_ENV = 'production';
      process.env.OTP_PROVIDER = 'whatsapp_cloud';
      delete process.env.WHATSAPP_ACCESS_TOKEN;
      delete process.env.WHATSAPP_PHONE_NUMBER_ID;

      const logSpy = jest.spyOn(console, 'log').mockImplementation(() => {});
      const adapters = new AdaptersService({} as any);

      await expect(adapters.sendOtp('+919777700001', '654321')).rejects.toThrow(
        ServiceUnavailableException,
      );
      expect(logSpy).not.toHaveBeenCalledWith(expect.stringContaining('[OTP-SANDBOX]'));
    });

    it('throws 503 when OTP_MODE=live and provider is sandbox or placeholder creds are set', async () => {
      process.env.NODE_ENV = 'development';
      process.env.OTP_MODE = 'live';
      process.env.OTP_PROVIDER = 'msg91';
      process.env.MSG91_AUTH_KEY = 'replace_with_msg91_auth_key';
      process.env.MSG91_TEMPLATE_ID = 'replace_with_msg91_dlt_template_id';

      const adapters = new AdaptersService({} as any);
      await expect(adapters.sendOtp('+919777700001', '654321')).rejects.toThrow(
        ServiceUnavailableException,
      );
    });
  });

  describe('PS-03 AdaptersService Razorpay capture & per-worker Route transfer isolation', () => {
    it('verifies capture and isolates per-worker Route transfer failures without fabricating UTRs', async () => {
      process.env.NODE_ENV = 'test';
      process.env.RAZORPAY_KEY_ID = 'rzp_test_live_mock';
      process.env.RAZORPAY_KEY_SECRET = 'secret_live_mock';

      const fetchMock = jest.fn(async (url: string) => {
        if (url.endsWith('/v1/payments/pay_live_1')) {
          return {
            ok: true,
            json: async () => ({
              id: 'pay_live_1',
              status: 'captured',
              order_id: 'order_live_1',
              amount: 223600,
            }),
          } as Response;
        }
        if (url.endsWith('/v1/payments/pay_live_1/transfers')) {
          return {
            ok: true,
            json: async () => ({
              items: [{ id: 'trf_real_rzp_1', settlement_utr: null }],
            }),
          } as Response;
        }
        return { ok: false, status: 400, text: async () => 'bad' } as Response;
      });
      global.fetch = fetchMock as any;

      const adapters = new AdaptersService({} as any);
      const capture = await adapters.verifyRazorpayPaymentCapture('order_live_1', 'pay_live_1', 223600);
      expect(capture.captured).toBe(true);

      const split = await adapters.executeSplitSettlement({
        shiftId: 'shift_1',
        totalAmount: 2236,
        grossWages: 2000,
        platformFee: 200,
        gstOnFee: 36,
        gatewayOrderId: 'order_live_1',
        gatewayPaymentId: 'pay_live_1',
        invoiceNumber: 'PS-INV-2026-100001',
        workerTransfers: [
          {
            workerUserId: 'u1',
            workerId: 'w1',
            applicationId: 'a1',
            upiVpa: 'w1@okaxis',
            razorpayAccountId: 'acc_route_1',
            amount: 1000,
          },
          {
            workerUserId: 'u2',
            workerId: 'w2',
            applicationId: 'a2',
            upiVpa: 'w2@okaxis',
            razorpayAccountId: null,
            amount: 1000,
          },
        ],
      });

      expect(split.transfers[0].status).toBe('PENDING');
      expect(split.transfers[0].providerTransferId).toBe('trf_real_rzp_1');
      expect(split.transfers[0].utr).toBeNull();
      expect(split.transfers[1].status).toBe('FAILED');
      expect(split.transfers[1].utr).toBeNull();
      expect(split.transfers[1].failureReason).toContain('linked account');
    });
  });

  describe('PS-05 VaultService fail-fast & encryption', () => {
    it('fails fast in production when KYC_ENCRYPTION_KEY or R2/S3 storage is missing', () => {
      process.env.NODE_ENV = 'production';
      delete process.env.KYC_ENCRYPTION_KEY;
      process.env.STORAGE_PROVIDER = 'local';

      expect(() => new VaultService()).toThrow(/KYC_ENCRYPTION_KEY/);

      process.env.KYC_ENCRYPTION_KEY = 'a'.repeat(64);
      expect(() => new VaultService()).toThrow(/STORAGE_PROVIDER/);
    });

    it('encrypts with PSENC1 header and decrypts identically, and detects legacy URLs', () => {
      process.env.NODE_ENV = 'test';
      const vault = new VaultService();
      const plain = Buffer.from('sensitive-kyc-image-bytes', 'utf8');
      const encrypted = vault.encryptBuffer(plain);
      expect(encrypted.subarray(0, 6).toString('utf8')).toBe('PSENC1');
      expect(vault.decryptBuffer(encrypted).equals(plain)).toBe(true);

      expect(VaultService.getEvidenceStatus('https://sandbox-storage.partshift.local/kyc/a.jpg')).toBe(
        'LEGACY_REUPLOAD_REQUIRED',
      );
      expect(VaultService.getEvidenceStatus('/api/v1/storage/kyc/u1/front_1.jpg')).toBe('VAULT_READY');
    });
  });

  describe('PS-02 RealtimeGateway auth & room ownership', () => {
    it('disconnects unauthenticated sockets and blocks unauthorized join_room requests', async () => {
      const mockPrisma = {
        session: {
          findUnique: jest.fn(async () => ({
            id: 'sess_1',
            userId: 'user_w1',
            expiresAt: new Date(Date.now() + 60000),
            user: { status: 'ACTIVE' },
          })),
        },
        workerProfile: {
          findUnique: jest.fn(async ({ where }: any) =>
            where.id === 'worker_1' ? { userId: 'user_w1' } : { id: 'worker_1', userId: 'user_w1' },
          ),
        },
        businessProfile: {
          findUnique: jest.fn(async () => ({ userId: 'user_b1' })),
        },
        shiftApplication: {
          findUnique: jest.fn(async () => null),
        },
      };

      const gateway = new RealtimeGateway(mockPrisma as any);
      const unauthClient: any = {
        handshake: { auth: {}, headers: {} },
        data: {},
        disconnect: jest.fn(),
        join: jest.fn(),
      };
      await gateway.handleConnection(unauthClient);
      expect(unauthClient.disconnect).toHaveBeenCalledWith(true);

      const token = jwt.sign(
        { userId: 'user_w1', phone: '+919777700001', role: 'WORKER', sessionId: 'sess_1' },
        JWT_SECRET,
      );
      const authClient: any = {
        handshake: { auth: { token }, headers: {} },
        data: {},
        disconnect: jest.fn(),
        join: jest.fn(),
      };
      await gateway.handleConnection(authClient);
      expect(authClient.disconnect).not.toHaveBeenCalled();
      expect(authClient.join).toHaveBeenCalledWith('user:user_w1');

      const forbiddenRes = await gateway.handleJoinRoom(authClient, { room: 'business:biz_1' });
      expect(forbiddenRes).toEqual({ error: 'Forbidden' });
      expect(authClient.join).not.toHaveBeenCalledWith('business:biz_1');

      const allowedRes = await gateway.handleJoinRoom(authClient, { room: 'worker:worker_1' });
      expect(allowedRes).toEqual({ joined: 'worker:worker_1' });
    });
  });

  describe('PS-19 AiClientService moderation outage queue & city-evidence forecast gate', () => {
    it('queues shift as UNAVAILABLE_RETRY when AI service fails and MODERATION_FALLBACK_MODE=queue', async () => {
      process.env.AI_SERVICE_URL = 'http://127.0.0.1:59999';
      process.env.MODERATION_FALLBACK_MODE = 'queue';
      const ai = new AiClientService();

      const res = await ai.screenShiftPost({
        title: 'Banquet Catering Steward',
        description: 'Evening dinner hospitality service.',
        payRate: 220,
        payType: 'HOURLY',
        minWageFloor: 140,
        durationHours: 6,
      });

      expect(res.serviceAvailable).toBe(false);
      expect(res.decision).toBe('FLAG_REVIEW');
      expect(ai.shouldQueueOnModerationOutage()).toBe(true);
    });

    it('returns INSUFFICIENT_CITY_DATA when historicalShiftCount < 10', async () => {
      const ai = new AiClientService();
      const forecast = await ai.getSurgeForecast('Pune', 3);
      expect(forecast.evidenceStatus).toBe('INSUFFICIENT_CITY_DATA');
      expect(forecast.forecasts).toEqual([]);
    });
  });

  describe('Geo & attendance token helpers', () => {
    it('computes Haversine distance, masks docs, and validates rotating attendance tokens', () => {
      expect(haversineDistanceMeters(12.9352, 77.6245, 12.9352, 77.6245)).toBe(0);
      expect(maskDocNumber('AADHAAR', '1234 5678 9012')).toBe('XXXX-XXXX-9012');
      const tok = generateAttendanceToken('shift_1', 'venue_1');
      expect(verifyAttendanceProof('shift_1', 'venue_1', 'OTP', tok.otp)).toBe(true);
      expect(verifyAttendanceProof('shift_1', 'venue_1', 'QR', tok.qrPayload)).toBe(true);
    });
  });

  describe('Test Area config switch (testing = true | false)', () => {
    it('enforces TESTING=true/false and always locks testing=false in production or live OTP mode', () => {
      process.env.NODE_ENV = 'development';
      process.env.OTP_MODE = 'sandbox';
      process.env.TESTING = 'true';
      expect(isTestingEnabled()).toBe(true);

      process.env.TESTING = 'false';
      expect(isTestingEnabled()).toBe(false);

      process.env.TESTING = 'true';
      process.env.NODE_ENV = 'production';
      expect(isTestingEnabled()).toBe(false);

      process.env.NODE_ENV = 'development';
      process.env.OTP_MODE = 'live';
      expect(isTestingEnabled()).toBe(false);
    });
  });
});
