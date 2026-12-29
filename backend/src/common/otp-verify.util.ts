import * as crypto from 'crypto';
import { BadRequestException, HttpException, HttpStatus } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { JWT_SECRET } from './auth.guard';

const phoneOtpLocks = new Map<string, Promise<void>>();

function getOtpHmacKey(): string {
  return process.env.OTP_HASH_SECRET?.trim() || JWT_SECRET;
}

/**
 * Computes a keyed HMAC-SHA256 digest for storing and verifying one-time codes
 * so raw OTPs are never persisted in plaintext at rest.
 */
export function hashOtpCode(phone: string, otp: string): string {
  return crypto
    .createHmac('sha256', getOtpHmacKey())
    .update(`${phone.trim()}:${otp.trim()}`)
    .digest('hex');
}

function otpDigestMatches(storedValue: string, phone: string, suppliedOtp: string): boolean {
  const expectedHex = hashOtpCode(phone, suppliedOtp);
  const a = Buffer.from(storedValue.trim(), 'utf8');
  const b = Buffer.from(expectedHex, 'utf8');
  if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
    return true;
  }
  return false;
}

/**
 * Serializes concurrent OTP operations per phone number in-process to prevent
 * SQLite write-lock contention while still enforcing atomic DB predicates.
 */
export async function withPhoneOtpLock<T>(phone: string, fn: () => Promise<T>): Promise<T> {
  const prev = phoneOtpLocks.get(phone) || Promise.resolve();
  let release!: () => void;
  const current = new Promise<void>((resolve) => {
    release = resolve;
  });
  const chained = prev.then(() => current);
  phoneOtpLocks.set(phone, chained);
  await prev;
  try {
    return await fn();
  } finally {
    release();
    if (phoneOtpLocks.get(phone) === chained) {
      phoneOtpLocks.delete(phone);
    }
  }
}

export function throwOtpLocked(): never {
  throw new HttpException(
    {
      statusCode: 429,
      code: 'OTP_LOCKED',
      message: 'Too many invalid OTP attempts. Request a new code.',
      remainingAttempts: 0,
    },
    HttpStatus.TOO_MANY_REQUESTS,
  );
}

/**
 * Verifies the latest active OTP for a phone number using atomic single-statement
 * attempt increments and single-use consumption.
 */
export async function verifyAndConsumeOtp(
  prisma: PrismaService,
  phone: string,
  otp: string,
  allowFixedBypass: boolean,
  expectedRole: string | null,
): Promise<void> {
  await withPhoneOtpLock(phone, async () => {
    const latestOtp = await prisma.otpCode.findFirst({
      where: {
        phone,
        expiresAt: { gt: new Date() },
      },
      orderBy: { createdAt: 'desc' },
    });

    if (!allowFixedBypass) {
      if (!latestOtp || latestOtp.role !== expectedRole) {
        throw new BadRequestException('Invalid or expired OTP');
      }

      if (latestOtp.attempts >= latestOtp.maxAttempts) {
        await prisma.otpCode.updateMany({
          where: { id: latestOtp.id, consumed: false },
          data: { consumed: true },
        });
        throwOtpLocked();
      }

      if (latestOtp.consumed) {
        throw new BadRequestException('Invalid or expired OTP');
      }

      if (!otpDigestMatches(latestOtp.code, phone, otp)) {
        const incremented = await prisma.otpCode.updateMany({
          where: {
            id: latestOtp.id,
            consumed: false,
            attempts: { lt: latestOtp.maxAttempts },
          },
          data: { attempts: { increment: 1 } },
        });

        const current = await prisma.otpCode.findUnique({ where: { id: latestOtp.id } });
        const attempts = current?.attempts ?? latestOtp.maxAttempts;
        const maxAttempts = current?.maxAttempts ?? latestOtp.maxAttempts;

        if (!current || attempts >= maxAttempts) {
          if (current && !current.consumed) {
            await prisma.otpCode.updateMany({
              where: { id: latestOtp.id, consumed: false },
              data: { consumed: true },
            });
          }
          throwOtpLocked();
        }

        if (incremented.count === 0) {
          throw new BadRequestException('Invalid or expired OTP');
        }

        throw new BadRequestException({
          statusCode: 400,
          message: 'Invalid OTP',
          remainingAttempts: Math.max(0, maxAttempts - attempts),
        });
      }

      const claimed = await prisma.otpCode.updateMany({
        where: {
          id: latestOtp.id,
          consumed: false,
          attempts: { lt: latestOtp.maxAttempts },
          expiresAt: { gt: new Date() },
        },
        data: { consumed: true },
      });
      if (claimed.count === 0) {
        const refreshedOtp = await prisma.otpCode.findUnique({ where: { id: latestOtp.id } });
        if (refreshedOtp && refreshedOtp.attempts >= refreshedOtp.maxAttempts) {
          throwOtpLocked();
        }
        throw new BadRequestException('OTP has already been used or expired');
      }
    } else if (latestOtp && !latestOtp.consumed) {
      await prisma.otpCode.updateMany({
        where: { id: latestOtp.id, consumed: false },
        data: { consumed: true },
      });
    }
  });
}
