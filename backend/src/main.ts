import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import helmet from 'helmet';
import { AppModule } from './app.module';
import cookieParser = require('cookie-parser');

function assertProductionSecrets() {
  if (process.env.NODE_ENV !== 'production') return;
  const jwtSecret = (process.env.JWT_SECRET || '').trim();
  const refreshSecret = (process.env.JWT_REFRESH_SECRET || '').trim();
  const badSecrets = new Set([
    '',
    'partshift_dev_jwt_secret_key',
    'partshift_dev_refresh_secret_key',
    'dev_jwt_secret_change_in_prod_32chars_min',
    'dev_refresh_secret_change_in_prod_32chars',
    'replace_with_64char_random_hex_secret_for_access_tokens',
    'replace_with_64char_random_hex_secret_for_refresh_tokens',
  ]);
  if (badSecrets.has(jwtSecret) || jwtSecret.length < 32 || jwtSecret.includes('replace_with')) {
    throw new Error('FATAL: JWT_SECRET must be set to a secure >=32-char secret in production');
  }
  if (
    badSecrets.has(refreshSecret) ||
    refreshSecret.length < 32 ||
    refreshSecret.includes('replace_with')
  ) {
    throw new Error('FATAL: JWT_REFRESH_SECRET must be set to a secure >=32-char secret in production');
  }
}

async function bootstrap() {
  assertProductionSecrets();

  const app = await NestFactory.create(AppModule, { rawBody: true });
  const httpAdapter = app.getHttpAdapter();
  const expressInstance = httpAdapter.getInstance?.();
  if (expressInstance && typeof expressInstance.set === 'function') {
    expressInstance.set('trust proxy', 1);
  }

  app.use(helmet());
  app.use(cookieParser());

  const allowedOrigins = (process.env.WEB_ORIGINS || 'http://localhost:3000,http://127.0.0.1:3000')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  app.enableCors({
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.includes(origin) || process.env.NODE_ENV !== 'production') {
        callback(null, true);
      } else {
        callback(new Error(`Origin ${origin} not allowed by CORS`), false);
      }
    },
    credentials: true,
  });

  app.enableShutdownHooks();
  app.setGlobalPrefix('api/v1');
  const port = process.env.PORT || 4000;
  await app.listen(port);
  console.log(`PartShift Unified Backend listening on http://localhost:${port}/api/v1`);
}
bootstrap();
