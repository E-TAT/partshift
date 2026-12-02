import { BadRequestException, Body, Controller, Get, Post, UseGuards } from '@nestjs/common';
import * as jwt from 'jsonwebtoken';
import { PrismaService } from '../../prisma/prisma.service';
import {
  AuthUser,
  CurrentUser,
  JWT_REFRESH_SECRET,
  JWT_SECRET,
  JwtAuthGuard,
} from '../../common/auth.guard';
import { AdaptersService } from '../../integrations/adapters.service';

const otpStore = new Map<string, { otp: string; expiresAt: number }>();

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
    const otp = process.env.NODE_ENV === 'test' ? '123456' : String(Math.floor(100000 + Math.random() * 900000));
    otpStore.set(phone, { otp, expiresAt: Date.now() + 10 * 60 * 1000 });
    const dispatch = await this.adapters.sendOtp(phone, otp);
    return {
      ok: true,
      phone,
      expiresInSeconds: 600,
      devOtp: dispatch.devOtp,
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
  ) {
    const phone = (body.phone || '').trim();
    const otp = (body.otp || '').trim();
    const record = otpStore.get(phone);

    // Allow sandbox master OTP '123456' in dev/local demo mode if requested, or match sent OTP
    const isSandboxBypass = otp === '123456' && process.env.NODE_ENV !== 'production';
    if (!isSandboxBypass && (!record || record.otp !== otp || record.expiresAt < Date.now())) {
      throw new BadRequestException('Invalid or expired OTP');
    }
    otpStore.delete(phone);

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

    const payload: AuthUser = {
      userId: user.id,
      phone: user.phone,
      role: user.role as AuthUser['role'],
    };

    const accessToken = jwt.sign(payload, JWT_SECRET, { expiresIn: '2h' });
    const refreshToken = jwt.sign(payload, JWT_REFRESH_SECRET, { expiresIn: '30d' });

    return {
      accessToken,
      refreshToken,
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
  async refresh(@Body() body: { refreshToken: string }) {
    try {
      const decoded = jwt.verify(body.refreshToken, JWT_REFRESH_SECRET) as AuthUser;
      const payload: AuthUser = {
        userId: decoded.userId,
        phone: decoded.phone,
        role: decoded.role,
      };
      return {
        accessToken: jwt.sign(payload, JWT_SECRET, { expiresIn: '2h' }),
        refreshToken: jwt.sign(payload, JWT_REFRESH_SECRET, { expiresIn: '30d' }),
      };
    } catch {
      throw new BadRequestException('Invalid refresh token');
    }
  }

  @UseGuards(JwtAuthGuard)
  @Get('me')
  async me(@CurrentUser() auth: AuthUser) {
    const user = await this.prisma.user.findUnique({
      where: { id: auth.userId },
      include: { workerProfile: true, businessProfile: { include: { venues: true } } },
    });
    return user;
  }
}
