import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { AllExceptionsFilter } from './common/http-exception.filter';
import cookieParser = require('cookie-parser');

const EXAMPLE_HEX_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

function assertValidProdSecret(name: string, val: string | undefined, extraInvalid: string[] = []) {
  const clean = (val || '').trim();
  const invalid = new Set([
    '',
    EXAMPLE_HEX_KEY,
    'partshift_dev_jwt_secret_key',
    'partshift_dev_refresh_secret_key',
    'dev_jwt_secret_change_in_prod_32chars_min',
    'dev_refresh_secret_change_in_prod_32chars',
    'partshift_dev_attendance_secret',
    'partshift_attendance_hmac_secret_change_me',
    'partshift-dev-kyc-vault-key-change-in-production',
    ...extraInvalid,
  ]);
  if (invalid.has(clean.toLowerCase()) || invalid.has(clean) || clean.length < 32 || /replace_with|change_me|your-|<[^>]+>/i.test(clean)) {
    throw new Error(`FATAL: ${name} must be set to a secure >=32-char secret in production`);
  }
}

function assertProductionSecrets() {
  if (process.env.NODE_ENV !== 'production') return;
  assertValidProdSecret('JWT_SECRET', process.env.JWT_SECRET);
  assertValidProdSecret('JWT_REFRESH_SECRET', process.env.JWT_REFRESH_SECRET);
  assertValidProdSecret('ATTENDANCE_HMAC_SECRET', process.env.ATTENDANCE_HMAC_SECRET);
  assertValidProdSecret('KYC_ENCRYPTION_KEY', process.env.KYC_ENCRYPTION_KEY);

  const dbUrl = (process.env.DATABASE_URL || '').trim();
  if (!dbUrl || /change_me_in_prod|partshift_dev_password/i.test(dbUrl)) {
    throw new Error('FATAL: DATABASE_URL must use non-default production credentials');
  }
}

function extractRequestOrigin(req: any): string | null {
  const origin = req.headers?.origin;
  if (typeof origin === 'string' && origin.trim()) return origin.trim();
  const referer = req.headers?.referer;
  if (typeof referer === 'string' && referer.trim()) {
    try {
      return new URL(referer).origin;
    } catch {
      return null;
    }
  }
  return null;
}

async function bootstrap() {
  assertProductionSecrets();

  const app = await NestFactory.create<NestExpressApplication>(AppModule, { rawBody: true });

  app.useBodyParser('json', { limit: '10mb' });
  app.useBodyParser('urlencoded', { limit: '100kb', extended: true });

  const httpAdapter = app.getHttpAdapter();
  const expressInstance = httpAdapter.getInstance?.();
  if (expressInstance && typeof expressInstance.set === 'function') {
    expressInstance.set('trust proxy', 1);
  }
  if (expressInstance && typeof expressInstance.disable === 'function') {
    expressInstance.disable('x-powered-by');
  }

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'none'"],
          frameAncestors: ["'none'"],
          baseUri: ["'none'"],
          formAction: ["'none'"],
        },
      },
      hsts: process.env.NODE_ENV === 'production' ? { maxAge: 31536000, includeSubDomains: true } : false,
      crossOriginResourcePolicy: { policy: 'cross-origin' },
      referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    }),
  );
  app.use(cookieParser());
  app.useGlobalFilters(new AllExceptionsFilter());

  const allowedOrigins = (process.env.WEB_ORIGINS || 'http://localhost:3000,http://127.0.0.1:3000')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  // CSRF defense for cookie-authenticated state-changing requests (while preserving Bearer mobile clients and webhooks)
  app.use((req: any, res: any, next: () => void) => {
    const method = (req.method || 'GET').toUpperCase();
    const isMutating = !['GET', 'HEAD', 'OPTIONS'].includes(method);
    const hasCookieSession = Boolean(req.cookies?.ps_access || req.cookies?.ps_refresh);
    const hasBearer =
      typeof req.headers?.authorization === 'string' &&
      req.headers.authorization.startsWith('Bearer ');
    const isWebhook =
      typeof req.originalUrl === 'string' && req.originalUrl.startsWith('/api/v1/webhooks/');

    if (process.env.NODE_ENV === 'production' && isMutating && hasCookieSession && !hasBearer && !isWebhook) {
      const reqOrigin = extractRequestOrigin(req);
      if (!reqOrigin || !allowedOrigins.includes(reqOrigin)) {
        res.status(403).json({
          statusCode: 403,
          code: 'CSRF_ORIGIN_FORBIDDEN',
          message: 'Cross-site cookie mutation rejected',
        });
        return;
      }
    }
    next();
  });

  app.enableCors({
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.includes(origin) || process.env.NODE_ENV !== 'production') {
        callback(null, true);
      } else {
        callback(null, false);
      }
    },
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'Idempotency-Key'],
    maxAge: 86400,
  });

  app.enableShutdownHooks();
  app.setGlobalPrefix('api/v1');
  const port = process.env.PORT || 4000;
  if (process.env.PARTSHIFT_COLLEGE_DB) await app.listen(port, '127.0.0.1');
  else await app.listen(port);
  console.log(`PartShift Unified Backend listening on http://localhost:${port}/api/v1`);
}
bootstrap();
