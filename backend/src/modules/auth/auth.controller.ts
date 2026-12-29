import { randomInt } from 'node:crypto';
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
import { Throttle } from '@nestjs/throttler';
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
  Roles,
} from '../../common/auth.guard';
import { AdaptersService } from '../../integrations/adapters.service';
import { AccountDeletionService, maskPhoneNumber } from './account-deletion.service';
import { isTestingEnabled } from '../../common/testing-config';
import { hashOtpCode, verifyAndConsumeOtp } from '../../common/otp-verify.util';
import { sanitizePhone, sanitizeText } from '../../common/input-sanitize.util';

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

// Only the loopback demo launcher creates this disposable database.
function localDemoPhone(phone: string, role?: string): string | undefined {
  if (process.env.NODE_ENV !== 'development' || process.env.PARTSHIFT_DEMO !== 'local' ||
      process.env.OTP_MODE !== 'sandbox' || process.env.TESTING !== 'false' ||
      !process.env.PARTSHIFT_COLLEGE_DB?.endsWith('/demo.db')) return;
  const number = role === 'WORKER' ? '1234567890' : role === 'BUSINESS' ? '1234567891' : undefined;
  if (number && [number, '91' + number, '+91' + number].includes(phone)) return '+91' + number;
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
    if (requestedRole !== undefined && !['WORKER', 'BUSINESS', 'ADMIN'].includes(requestedRole)) {
      throw new BadRequestException('Invalid account role');
    }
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
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  async sendOtp(@Body() body: { phone: string; role?: 'WORKER' | 'BUSINESS' | 'ADMIN' }) {
    const input = sanitizePhone(body?.phone);
    const demoPhone = localDemoPhone(input, body.role);
    const phone = demoPhone ?? input;

    const account = await this.assertRoleAndAdminEligibility(phone, body.role);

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
    const demoLogin = Boolean(demoPhone && account && account.role === body.role);
    const otp = demoLogin || useFixedSandboxOtp
      ? '123456'
      : String(randomInt(100000, 1000000));
    const maxAttempts = Math.max(1, Number(process.env.OTP_MAX_ATTEMPTS ?? 5));

    const localOwner = process.env.NODE_ENV === 'development' &&
      process.env.OTP_MODE === 'sandbox' && !testingEnabled &&
      body.role === 'ADMIN' && isAdminProvisionedPhone(phone) &&
      phone === process.env.LOCAL_OWNER_PHONE && process.stdout.isTTY;
    const dispatch = localOwner || demoLogin
      ? { channel: demoLogin ? 'LOCAL_DEMO' : 'LOCAL_OWNER', devOtp: undefined }
      : await this.adapters.sendOtp(phone, otp);

    await this.prisma.otpCode.updateMany({
      where: { phone, consumed: false },
      data: { consumed: true },
    });

    await this.prisma.otpCode.create({
      data: {
        phone,
        code: hashOtpCode(phone, otp),
        role: body.role || account?.role || 'WORKER',
        channel: dispatch.channel,
        attempts: 0,
        maxAttempts,
        expiresAt: new Date(Date.now() + 10 * 60 * 1000),
      },
    });

    if (localOwner) process.stdout.write('Private local admin code: ' + otp + '\n');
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
                    fullName: sanitizeText(body.fullName, 'fullName', { maxLength: 120 }) || 'New Worker',
                  },
                },
              }
            : {}),
          ...(role === 'BUSINESS'
            ? {
                businessProfile: {
                  create: {
                    companyName:
                      sanitizeText(body.companyName, 'companyName', { maxLength: 140 }) || 'New Business Partner',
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
  @Throttle({ default: { limit: 20, ttl: 60000 } })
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

    const phone = sanitizePhone(body?.phone);

    const suppliedOtp = body.otp?.trim();
    if (suppliedOtp && !/^\d{4,6}$/.test(suppliedOtp)) {
      throw new BadRequestException('Test area OTP must be 4-6 digits or left empty');
    }

    const user = await this.assertRoleAndAdminEligibility(phone, body.role);
    const role = body.role || (user?.role as 'WORKER' | 'BUSINESS' | 'ADMIN') || 'WORKER';
    return this.issueUserSession(user, role, phone, body, req, res);
  }

  @Post('otp/verify')
  @Throttle({ default: { limit: 20, ttl: 60000 } })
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
    if (!body?.phone || !body?.otp) {
      throw new BadRequestException('phone and otp are required');
    }
    const input = sanitizePhone(body.phone);
    const phone = localDemoPhone(input, body.role) ?? input;
    const otp = sanitizeText(body.otp, 'otp', { required: true, minLength: 4, maxLength: 10 });

    const user = await this.assertRoleAndAdminEligibility(phone, body.role);

    const isProd = process.env.NODE_ENV === 'production';
    const isLiveOtp = isProd || process.env.OTP_MODE === 'live';
    const testingEnabled = isTestingEnabled();
    const allowFixedBypass = testingEnabled && !isLiveOtp && otp === '123456';

    const role = body.role || (user?.role as 'WORKER' | 'BUSINESS' | 'ADMIN') || 'WORKER';
    await verifyAndConsumeOtp(this.prisma, phone, otp, allowFixedBypass, role);
    return this.issueUserSession(user, role, phone, body, req, res);
  }

  @Post('refresh')
  @Throttle({ default: { limit: 20, ttl: 60000 } })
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
      const decoded = jwt.verify(rawRefresh, JWT_REFRESH_SECRET, { algorithms: ['HS256'] }) as AuthUser;
      const incomingHash = hashRefreshToken(rawRefresh);

      const session = decoded.sessionId
        ? await this.prisma.session.findUnique({
            where: { id: decoded.sessionId },
            include: { user: { select: { id: true, phone: true, role: true, status: true } } },
          })
        : await this.prisma.session.findUnique({
            where: { refreshToken: incomingHash },
            include: { user: { select: { id: true, phone: true, role: true, status: true } } },
          });

      if (
        !session ||
        session.refreshToken !== incomingHash ||
        session.expiresAt.getTime() < Date.now()
      ) {
        clearAuthCookies(res);
        throw new UnauthorizedException('Session expired or revoked');
      }

      if (session.user.status === 'BANNED' || session.user.status === 'SUSPENDED') {
        await this.prisma.session.deleteMany({ where: { id: session.id } }).catch(() => undefined);
        clearAuthCookies(res);
        throw new ForbiddenException(`Account is ${session.user.status.toLowerCase()}`);
      }

      const payload: AuthUser = {
        userId: session.user.id,
        phone: session.user.phone,
        role: session.user.role as AuthUser['role'],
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
      if (err instanceof UnauthorizedException || err instanceof ForbiddenException) throw err;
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
        const decoded = jwt.verify(rawAccess, JWT_SECRET, { algorithms: ['HS256'] }) as AuthUser & { jti?: string };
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
  @Roles('WORKER', 'BUSINESS', 'ADMIN')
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
  @Roles('WORKER', 'BUSINESS', 'ADMIN')
  async revokeSession(@CurrentUser() auth: AuthUser, @Param('id') id: string) {
    await this.prisma.session.deleteMany({
      where: { id, userId: auth.userId },
    });
    return { ok: true, revokedSessionId: id };
  }

  @UseGuards(JwtAuthGuard)
  @Get('me')
  @Roles('WORKER', 'BUSINESS', 'ADMIN')
  async me(@CurrentUser() auth: AuthUser) {
    const user = await this.prisma.user.findUnique({
      where: { id: auth.userId },
      include: { workerProfile: true, businessProfile: { include: { venues: true } } },
    });
    return { ...user, currentSessionId: auth.sessionId };
  }

  @UseGuards(JwtAuthGuard)
  @Post('account-deletion')
  @Roles('WORKER', 'BUSINESS', 'ADMIN')
  async requestAccountDeletion(
    @CurrentUser() auth: AuthUser,
    @Body() body: { reason?: string },
    @Res({ passthrough: true }) res: Response,
  ) {
    const reason = sanitizeText(body?.reason, 'reason', { maxLength: 500 });
    const result = await this.accountDeletion.requestDeletion({
      userId: auth.userId,
      phone: auth.phone,
      role: auth.role,
      source: 'IN_APP',
      reason: reason || undefined,
    });
    clearAuthCookies(res);
    return result;
  }
}
