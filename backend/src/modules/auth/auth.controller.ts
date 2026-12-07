import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  HttpException,
  HttpStatus,
  Param,
  Post,
  Req,
  Res,
  UseGuards,
  UnauthorizedException,
} from '@nestjs/common';
import * as crypto from 'crypto';
import { CookieOptions, Request, Response } from 'express';
import * as jwt from 'jsonwebtoken';
import { v4 as uuid } from 'uuid';
import { PrismaService } from '../../prisma/prisma.service';
import {
  AuthUser,
  CurrentUser,
  JWT_REFRESH_SECRET,
  JWT_SECRET,
  JwtAuthGuard,
} from '../../common/auth.guard';
import { AdaptersService } from '../../integrations/adapters.service';
import { AccountDeletionService, maskPhoneNumber } from './account-deletion.service';
import { isTestingEnabled } from '../../common/testing-config';

const ACCESS_MAX_AGE_MS = 2 * 60 * 60 * 1000; // 2 hours
const REFRESH_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

function hashRefreshToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function getCookieBaseOptions(): CookieOptions {
  const isProd = process.env.NODE_ENV === 'production';
  const rawSameSite = (process.env.COOKIE_SAME_SITE || '').trim().toLowerCase();
  const sameSite: 'lax' | 'none' =
    rawSameSite === 'none' || (isProd && rawSameSite !== 'lax' && Boolean(process.env.COOKIE_DOMAIN))
      ? 'none'
      : 'lax';
  const domain = process.env.COOKIE_DOMAIN?.trim() || undefined;
  return {
    httpOnly: true,
    sameSite,
    secure: isProd || sameSite === 'none',
    path: '/',
    ...(domain ? { domain } : {}),
  };
}

function setAuthCookies(res: Response, accessToken: string, refreshToken: string) {
  const base = getCookieBaseOptions();
  res.cookie('ps_access', accessToken, {
    ...base,
    maxAge: ACCESS_MAX_AGE_MS,
  });
  res.cookie('ps_refresh', refreshToken, {
    ...base,
    maxAge: REFRESH_MAX_AGE_MS,
  });
}

function clearAuthCookies(res: Response) {
  const base = getCookieBaseOptions();
  res.clearCookie('ps_access', base);
  res.clearCookie('ps_refresh', base);
}

function isAdminProvisionedPhone(phone: string): boolean {
  const raw = (process.env.ADMIN_PROVISIONED_PHONES || '')
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);
  return raw.includes(phone);
}

@Controller('auth')
export class AuthController {
  constructor(
    private prisma: PrismaService,
    private adapters: AdaptersService,
    private accountDeletion: AccountDeletionService,
  ) {}

  private async assertRoleAndAdminEligibility(
    phone: string,
    requestedRole?: 'WORKER' | 'BUSINESS' | 'ADMIN',
  ) {
    const existingUser = await this.prisma.user.findUnique({
      where: { phone },
      include: { workerProfile: true, businessProfile: true },
    });

    if (requestedRole && existingUser && existingUser.role !== requestedRole) {
      throw new ForbiddenException(
        `This phone number is registered as ${existingUser.role}. Please sign in with the matching portal.`,
      );
    }

    if (requestedRole === 'ADMIN') {
      const allowed = existingUser?.role === 'ADMIN' || isAdminProvisionedPhone(phone);
      if (!allowed) {
        throw new ForbiddenException(
          'Admin access is restricted to provisioned administrator accounts.',
        );
      }
    }

    return existingUser;
  }

  @Post('otp/send')
  async sendOtp(@Body() body: { phone: string; role?: 'WORKER' | 'BUSINESS' | 'ADMIN' }) {
    const phone = (body.phone || '').trim();
    if (!phone || phone.length < 10) {
      throw new BadRequestException('Valid phone number is required');
    }

    await this.assertRoleAndAdminEligibility(phone, body.role);

    const cooldownSec = Math.max(0, Number(process.env.OTP_RESEND_COOLDOWN_SEC ?? 30));
    if (cooldownSec > 0) {
      const latest = await this.prisma.otpCode.findFirst({
        where: { phone, consumed: false },
        orderBy: { createdAt: 'desc' },
      });
      if (latest) {
        const elapsedSec = (Date.now() - latest.createdAt.getTime()) / 1000;
        if (elapsedSec < cooldownSec) {
          const retryAfterSeconds = Math.max(1, Math.ceil(cooldownSec - elapsedSec));
          throw new HttpException(
            {
              statusCode: 429,
              code: 'OTP_RESEND_COOLDOWN',
              message: `Please wait ${retryAfterSeconds}s before requesting another OTP`,
              retryAfterSeconds,
            },
            HttpStatus.TOO_MANY_REQUESTS,
          );
        }
      }
    }

    const isProd = process.env.NODE_ENV === 'production';
    const isLiveOtp = isProd || process.env.OTP_MODE === 'live';
    const testingEnabled = isTestingEnabled();
    const useFixedSandboxOtp = !isLiveOtp && testingEnabled;
    const otp = useFixedSandboxOtp
      ? '123456'
      : String(Math.floor(100000 + Math.random() * 900000));
    const maxAttempts = Math.max(1, Number(process.env.OTP_MAX_ATTEMPTS ?? 5));

    const dispatch = await this.adapters.sendOtp(phone, otp);

    await this.prisma.otpCode.updateMany({
      where: { phone, consumed: false },
      data: { consumed: true },
    });

    await this.prisma.otpCode.create({
      data: {
        phone,
        code: otp,
        role: body.role || null,
        channel: dispatch.channel,
        attempts: 0,
        maxAttempts,
        expiresAt: new Date(Date.now() + 10 * 60 * 1000),
      },
    });

    return {
      ok: true,
      phone,
      maskedDestination: maskPhoneNumber(phone),
      channel: dispatch.channel,
      testing: testingEnabled,
      expiresInSeconds: 600,
      resendAfterSeconds: cooldownSec,
      ...(useFixedSandboxOtp && dispatch.devOtp ? { devOtp: dispatch.devOtp } : {}),
    };
  }

  private async issueUserSession(
    user: any,
    role: 'WORKER' | 'BUSINESS' | 'ADMIN',
    phone: string,
    body: { fullName?: string; companyName?: string },
    req: Request,
    res: Response,
  ) {
    let resolvedUser = user;
    if (!resolvedUser) {
      if (role === 'ADMIN' && !isAdminProvisionedPhone(phone)) {
        throw new ForbiddenException(
          'Admin access is restricted to provisioned administrator accounts.',
        );
      }
      resolvedUser = await this.prisma.user.create({
        data: {
          phone,
          role,
          status: 'ACTIVE',
          ...(role === 'WORKER'
            ? {
                workerProfile: {
                  create: {
                    fullName: body.fullName || 'New Worker',
                  },
                },
              }
            : {}),
          ...(role === 'BUSINESS'
            ? {
                businessProfile: {
                  create: {
                    companyName: body.companyName || 'New Business Partner',
                    zeroFeeUntil: new Date(Date.now() + 14 * 24 * 3600 * 1000),
                  },
                },
              }
            : {}),
        },
        include: { workerProfile: true, businessProfile: true },
      });
    }

    if (resolvedUser.status === 'BANNED' || resolvedUser.status === 'SUSPENDED') {
      throw new ForbiddenException(`Account is ${resolvedUser.status.toLowerCase()}`);
    }

    const sessionId = uuid();
    const payload: AuthUser = {
      userId: resolvedUser.id,
      phone: resolvedUser.phone,
      role: resolvedUser.role as AuthUser['role'],
      sessionId,
    };

    const accessToken = jwt.sign(payload, JWT_SECRET, { expiresIn: '2h' });
    const refreshToken = jwt.sign(payload, JWT_REFRESH_SECRET, { expiresIn: '30d' });

    await this.prisma.session.create({
      data: {
        id: sessionId,
        userId: resolvedUser.id,
        refreshToken: hashRefreshToken(refreshToken),
        userAgent: (req.headers['user-agent'] || '').slice(0, 255) || null,
        ipAddress: req.ip || null,
        expiresAt: new Date(Date.now() + REFRESH_MAX_AGE_MS),
      },
    });

    setAuthCookies(res, accessToken, refreshToken);

    return {
      accessToken,
      refreshToken,
      sessionId,
      user: {
        id: resolvedUser.id,
        phone: resolvedUser.phone,
        role: resolvedUser.role,
        status: resolvedUser.status,
        workerProfile: resolvedUser.workerProfile,
        businessProfile: resolvedUser.businessProfile,
      },
    };
  }

  @Post('test-area/login')
  async testAreaLogin(
    @Body()
    body: {
      phone: string;
      otp?: string;
      role?: 'WORKER' | 'BUSINESS' | 'ADMIN';
      fullName?: string;
      companyName?: string;
    },
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    if (!isTestingEnabled()) {
      throw new ForbiddenException({
        statusCode: 403,
        code: 'TEST_AREA_DISABLED',
        message: 'Test area login is disabled (testing = false). Verify with a real OTP.',
      });
    }

    const phone = (body.phone || '').trim();
    if (!phone || phone.length < 10) {
      throw new BadRequestException('Valid phone number is required');
    }

    const suppliedOtp = body.otp?.trim();
    if (suppliedOtp && !/^\d{4,6}$/.test(suppliedOtp)) {
      throw new BadRequestException('Test area OTP must be 4-6 digits or left empty');
    }

    const user = await this.assertRoleAndAdminEligibility(phone, body.role);
    const role = body.role || (user?.role as 'WORKER' | 'BUSINESS' | 'ADMIN') || 'WORKER';
    return this.issueUserSession(user, role, phone, body, req, res);
  }

  @Post('otp/verify')
  async verifyOtp(
    @Body()
    body: {
      phone: string;
      otp: string;
      role?: 'WORKER' | 'BUSINESS' | 'ADMIN';
      fullName?: string;
      companyName?: string;
    },
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const phone = (body.phone || '').trim();
    const otp = (body.otp || '').trim();
    if (!phone || !otp) {
      throw new BadRequestException('phone and otp are required');
    }

    const user = await this.assertRoleAndAdminEligibility(phone, body.role);

    const isProd = process.env.NODE_ENV === 'production';
    const isLiveOtp = isProd || process.env.OTP_MODE === 'live';
    const testingEnabled = isTestingEnabled();
    const allowFixedBypass = testingEnabled && !isLiveOtp && otp === '123456';

    const latestOtp = await this.prisma.otpCode.findFirst({
      where: {
        phone,
        expiresAt: { gt: new Date() },
      },
      orderBy: { createdAt: 'desc' },
    });

    if (!allowFixedBypass) {
      if (!latestOtp) {
        throw new BadRequestException('Invalid or expired OTP');
      }

      if (latestOtp.attempts >= latestOtp.maxAttempts) {
        await this.prisma.otpCode.updateMany({
          where: { id: latestOtp.id, consumed: false },
          data: { consumed: true },
        });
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

      if (latestOtp.consumed) {
        throw new BadRequestException('Invalid or expired OTP');
      }

      if (latestOtp.code !== otp) {
        const outcome = await this.prisma.$transaction(async (tx) => {
          const incremented = await tx.otpCode.updateMany({
            where: {
              id: latestOtp.id,
              consumed: false,
              attempts: { lt: latestOtp.maxAttempts },
            },
            data: { attempts: { increment: 1 } },
          });

          const current = await tx.otpCode.findUnique({ where: { id: latestOtp.id } });
          const attempts = current?.attempts ?? latestOtp.maxAttempts;
          const maxAttempts = current?.maxAttempts ?? latestOtp.maxAttempts;

          if (incremented.count === 0) {
            if (!current || attempts >= maxAttempts) {
              if (current && !current.consumed) {
                await tx.otpCode.updateMany({
                  where: { id: latestOtp.id, consumed: false },
                  data: { consumed: true },
                });
              }
              return { locked: true, expiredOrConsumed: false, attempts, maxAttempts };
            }
            return { locked: false, expiredOrConsumed: true, attempts, maxAttempts };
          }

          if (attempts >= maxAttempts) {
            await tx.otpCode.updateMany({
              where: { id: latestOtp.id, consumed: false },
              data: { consumed: true },
            });
            return { locked: true, expiredOrConsumed: false, attempts, maxAttempts };
          }

          return { locked: false, expiredOrConsumed: false, attempts, maxAttempts };
        });

        if (outcome.expiredOrConsumed) {
          throw new BadRequestException('Invalid or expired OTP');
        }
        if (outcome.locked) {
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
        throw new BadRequestException({
          statusCode: 400,
          message: 'Invalid OTP',
          remainingAttempts: Math.max(0, outcome.maxAttempts - outcome.attempts),
        });
      }

      const claimed = await this.prisma.otpCode.updateMany({
        where: {
          id: latestOtp.id,
          consumed: false,
          attempts: { lt: latestOtp.maxAttempts },
          expiresAt: { gt: new Date() },
        },
        data: { consumed: true },
      });
      if (claimed.count === 0) {
        const refreshedOtp = await this.prisma.otpCode.findUnique({ where: { id: latestOtp.id } });
        if (refreshedOtp && refreshedOtp.attempts >= refreshedOtp.maxAttempts) {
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
        throw new BadRequestException('OTP has already been used or expired');
      }
    } else if (latestOtp && !latestOtp.consumed) {
      await this.prisma.otpCode.updateMany({
        where: { id: latestOtp.id, consumed: false },
        data: { consumed: true },
      });
    }

    const role = body.role || (user?.role as 'WORKER' | 'BUSINESS' | 'ADMIN') || 'WORKER';
    return this.issueUserSession(user, role, phone, body, req, res);
  }

  @Post('refresh')
  async refresh(
    @Body() body: { refreshToken?: string },
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const rawRefresh = body?.refreshToken || (req.cookies?.ps_refresh as string | undefined);
    if (!rawRefresh) {
      throw new UnauthorizedException('Missing refresh token');
    }

    try {
      const decoded = jwt.verify(rawRefresh, JWT_REFRESH_SECRET) as AuthUser;
      const incomingHash = hashRefreshToken(rawRefresh);

      const session = decoded.sessionId
        ? await this.prisma.session.findUnique({ where: { id: decoded.sessionId } })
        : await this.prisma.session.findUnique({ where: { refreshToken: incomingHash } });

      if (
        !session ||
        session.refreshToken !== incomingHash ||
        session.expiresAt.getTime() < Date.now()
      ) {
        clearAuthCookies(res);
        throw new UnauthorizedException('Session expired or revoked');
      }

      const payload: AuthUser = {
        userId: decoded.userId,
        phone: decoded.phone,
        role: decoded.role,
        sessionId: session.id,
      };

      const nextAccess = jwt.sign(payload, JWT_SECRET, { expiresIn: '2h' });
      const nextRefresh = jwt.sign(payload, JWT_REFRESH_SECRET, { expiresIn: '30d' });

      await this.prisma.session.update({
        where: { id: session.id },
        data: {
          refreshToken: hashRefreshToken(nextRefresh),
          expiresAt: new Date(Date.now() + REFRESH_MAX_AGE_MS),
        },
      });

      setAuthCookies(res, nextAccess, nextRefresh);

      return {
        accessToken: nextAccess,
        refreshToken: nextRefresh,
        sessionId: session.id,
      };
    } catch (err) {
      clearAuthCookies(res);
      if (err instanceof UnauthorizedException) throw err;
      throw new UnauthorizedException('Invalid refresh token');
    }
  }

  @Post('logout')
  async logout(
    @Body() body: { refreshToken?: string },
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const rawRefresh = body?.refreshToken || (req.cookies?.ps_refresh as string | undefined);
    const authHeader = req.headers['authorization'];
    const rawAccess =
      (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')
        ? authHeader.slice(7).trim()
        : undefined) || (req.cookies?.ps_access as string | undefined);

    if (rawRefresh) {
      await this.prisma.session
        .deleteMany({ where: { refreshToken: hashRefreshToken(rawRefresh) } })
        .catch(() => undefined);
    }

    const reqSessionId = (req as Request & { user?: AuthUser }).user?.sessionId;
    if (reqSessionId) {
      await this.prisma.session
        .deleteMany({ where: { id: reqSessionId } })
        .catch(() => undefined);
    } else if (rawAccess) {
      try {
        const decoded = jwt.verify(rawAccess, JWT_SECRET) as AuthUser & { jti?: string };
        const sessionId = decoded.sessionId || decoded.jti;
        if (sessionId) {
          await this.prisma.session
            .deleteMany({ where: { id: sessionId } })
            .catch(() => undefined);
        }
      } catch {
        // Ignore invalid token on logout
      }
    }

    clearAuthCookies(res);
    return { ok: true };
  }

  @UseGuards(JwtAuthGuard)
  @Get('sessions')
  async listSessions(@CurrentUser() auth: AuthUser) {
    const sessions = await this.prisma.session.findMany({
      where: { userId: auth.userId, expiresAt: { gt: new Date() } },
      select: {
        id: true,
        userAgent: true,
        ipAddress: true,
        createdAt: true,
        updatedAt: true,
        expiresAt: true,
      },
      orderBy: { updatedAt: 'desc' },
    });
    return sessions.map((s) => ({
      ...s,
      isCurrent: s.id === auth.sessionId,
    }));
  }

  @UseGuards(JwtAuthGuard)
  @Delete('sessions/:id')
  async revokeSession(@CurrentUser() auth: AuthUser, @Param('id') id: string) {
    await this.prisma.session.deleteMany({
      where: { id, userId: auth.userId },
    });
    return { ok: true, revokedSessionId: id };
  }

  @UseGuards(JwtAuthGuard)
  @Get('me')
  async me(@CurrentUser() auth: AuthUser) {
    const user = await this.prisma.user.findUnique({
      where: { id: auth.userId },
      include: { workerProfile: true, businessProfile: { include: { venues: true } } },
    });
    return { ...user, currentSessionId: auth.sessionId };
  }

  @UseGuards(JwtAuthGuard)
  @Post('account-deletion')
  async requestAccountDeletion(
    @CurrentUser() auth: AuthUser,
    @Body() body: { reason?: string },
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.accountDeletion.requestDeletion({
      userId: auth.userId,
      phone: auth.phone,
      role: auth.role,
      source: 'IN_APP',
      reason: body?.reason,
    });
    clearAuthCookies(res);
    return result;
  }
}
