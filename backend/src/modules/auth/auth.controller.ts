import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Req,
  Res,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import * as crypto from 'crypto';
import { Request, Response } from 'express';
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

const ACCESS_MAX_AGE_MS = 2 * 60 * 60 * 1000; // 2 hours
const REFRESH_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

function hashRefreshToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function setAuthCookies(res: Response, accessToken: string, refreshToken: string) {
  const isProd = process.env.NODE_ENV === 'production';
  res.cookie('ps_access', accessToken, {
    httpOnly: true,
    sameSite: 'lax',
    secure: isProd,
    path: '/',
    maxAge: ACCESS_MAX_AGE_MS,
  });
  res.cookie('ps_refresh', refreshToken, {
    httpOnly: true,
    sameSite: 'lax',
    secure: isProd,
    path: '/',
    maxAge: REFRESH_MAX_AGE_MS,
  });
}

function clearAuthCookies(res: Response) {
  res.clearCookie('ps_access', { path: '/' });
  res.clearCookie('ps_refresh', { path: '/' });
}

@Controller('auth')
export class AuthController {
  constructor(
    private prisma: PrismaService,
    private adapters: AdaptersService,
  ) {}

  @Post('otp/send')
  async sendOtp(@Body() body: { phone: string; role?: 'WORKER' | 'BUSINESS' | 'ADMIN' }) {
    const phone = (body.phone || '').trim();
    if (!phone || phone.length < 10) {
      throw new BadRequestException('Valid phone number is required');
    }

    const useFixedOtp = process.env.OTP_MODE !== 'live';
    const otp =
      useFixedOtp && process.env.NODE_ENV === 'test'
        ? '123456'
        : useFixedOtp
          ? '123456'
          : String(Math.floor(100000 + Math.random() * 900000));

    await this.prisma.otpCode.updateMany({
      where: { phone, consumed: false },
      data: { consumed: true },
    });

    await this.prisma.otpCode.create({
      data: {
        phone,
        code: otp,
        role: body.role || null,
        expiresAt: new Date(Date.now() + 10 * 60 * 1000),
      },
    });

    const dispatch = await this.adapters.sendOtp(phone, otp);
    return {
      ok: true,
      phone,
      expiresInSeconds: 600,
      ...(useFixedOtp ? { devOtp: dispatch.devOtp } : {}),
    };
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

    const otpRecord = await this.prisma.otpCode.findFirst({
      where: {
        phone,
        code: otp,
        consumed: false,
        expiresAt: { gt: new Date() },
      },
      orderBy: { createdAt: 'desc' },
    });

    const allowFixedBypass = process.env.OTP_MODE !== 'live' && otp === '123456';
    if (!otpRecord && !allowFixedBypass) {
      throw new BadRequestException('Invalid or expired OTP');
    }

    if (otpRecord) {
      await this.prisma.otpCode.update({
        where: { id: otpRecord.id },
        data: { consumed: true },
      });
    }

    let user = await this.prisma.user.findUnique({
      where: { phone },
      include: { workerProfile: true, businessProfile: true },
    });

    if (!user) {
      const role = body.role || 'WORKER';
      user = await this.prisma.user.create({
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

    if (user.status === 'BANNED' || user.status === 'SUSPENDED') {
      throw new BadRequestException(`Account is ${user.status.toLowerCase()}`);
    }

    const sessionId = uuid();
    const payload: AuthUser = {
      userId: user.id,
      phone: user.phone,
      role: user.role as AuthUser['role'],
      sessionId,
    };

    const accessToken = jwt.sign(payload, JWT_SECRET, { expiresIn: '2h' });
    const refreshToken = jwt.sign(payload, JWT_REFRESH_SECRET, { expiresIn: '30d' });

    await this.prisma.session.create({
      data: {
        id: sessionId,
        userId: user.id,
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
        id: user.id,
        phone: user.phone,
        role: user.role,
        status: user.status,
        workerProfile: user.workerProfile,
        businessProfile: user.businessProfile,
      },
    };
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
    const rawAccess =
      (req.headers['authorization']?.startsWith('Bearer ')
        ? req.headers['authorization'].slice(7).trim()
        : undefined) || (req.cookies?.ps_access as string | undefined);

    if (rawRefresh) {
      await this.prisma.session
        .deleteMany({ where: { refreshToken: hashRefreshToken(rawRefresh) } })
        .catch(() => undefined);
    } else if (rawAccess) {
      try {
        const decoded = jwt.verify(rawAccess, JWT_SECRET) as AuthUser;
        if (decoded.sessionId) {
          await this.prisma.session.deleteMany({ where: { id: decoded.sessionId } });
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
}
