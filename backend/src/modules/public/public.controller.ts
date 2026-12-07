import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpException,
  HttpStatus,
  Post,
} from '@nestjs/common';
import { v4 as uuid } from 'uuid';
import { PrismaService } from '../../prisma/prisma.service';
import { AdaptersService } from '../../integrations/adapters.service';
import { AccountDeletionService, maskPhoneNumber } from '../auth/account-deletion.service';
import { isTestingEnabled } from '../../common/testing-config';

@Controller('public')
export class PublicController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly adapters: AdaptersService,
    private readonly accountDeletion: AccountDeletionService,
  ) {}

  @Get('auth-config')
  getAuthConfig() {
    const testing = isTestingEnabled();
    const isLiveOtp = process.env.NODE_ENV === 'production' || process.env.OTP_MODE === 'live';
    return {
      testing,
      otpMode: isLiveOtp ? 'live' : 'sandbox',
      otpProvider: process.env.OTP_PROVIDER || 'sandbox',
    };
  }

  @Get('marketplace-summary')
  async getMarketplaceSummary() {
    const [cities, openShifts] = await Promise.all([
      this.prisma.city.findMany({
        where: { isActive: true },
        select: { id: true, name: true, state: true },
        orderBy: { name: 'asc' },
      }),
      this.prisma.shift.findMany({
        where: {
          status: 'OPEN',
          moderationStatus: 'APPROVED',
          business: { kycStatus: 'VERIFIED' },
        },
        include: {
          city: { select: { name: true } },
          venue: { select: { name: true, address: true } },
          business: { select: { companyName: true, kycStatus: true } },
        },
        orderBy: { startAt: 'asc' },
      }),
    ]);

    const openPositionsCount = openShifts.reduce(
      (sum, s) => sum + Math.max(0, s.requiredHeadcount - s.filledHeadcount),
      0,
    );

    const featuredShifts = openShifts.slice(0, 3).map((s) => ({
      id: s.id,
      title: s.title,
      roleName: s.roleName,
      cityName: s.city?.name || 'India',
      venueArea: s.venue.name,
      startAt: s.startAt,
      endAt: s.endAt,
      timezone: s.timezone,
      payType: s.payType,
      payRate: s.payRate,
      remainingSpots: Math.max(0, s.requiredHeadcount - s.filledHeadcount),
      instantBook: s.instantBook,
      companyName: s.business.companyName,
      verifiedEmployer: s.business.kycStatus === 'VERIFIED',
    }));

    return {
      activeCitiesCount: cities.length,
      activeCities: cities,
      openShiftsCount: openShifts.length,
      openPositionsCount,
      featuredShifts,
      generatedAt: new Date().toISOString(),
    };
  }

  @Post('support')
  async createSupportTicket(
    @Body()
    body: {
      name: string;
      contact: string;
      topic: string;
      message: string;
      userId?: string;
    },
  ) {
    const name = (body?.name || '').trim();
    const contact = (body?.contact || '').trim();
    const topic = (body?.topic || 'General Support').trim();
    const message = (body?.message || '').trim();

    if (!name || !contact || !message) {
      throw new BadRequestException('name, contact, and message are required');
    }

    const referenceCode = `PS-SUP-${uuid().replace(/-/g, '').slice(0, 8).toUpperCase()}`;
    const ticket = await this.prisma.supportTicket.create({
      data: {
        userId: body?.userId || null,
        name,
        contact,
        topic,
        message,
        referenceCode,
        status: 'OPEN',
      },
    });

    return {
      ok: true,
      referenceCode: ticket.referenceCode,
      status: ticket.status,
      ticket,
    };
  }

  @Post('account-deletion/otp')
  async sendAccountDeletionOtp(@Body() body: { phone: string }) {
    const phone = (body?.phone || '').trim();
    if (!phone || phone.length < 10) {
      throw new BadRequestException('Valid phone number is required');
    }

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
    const isSandbox = !isLiveOtp;
    const otp = isSandbox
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
        role: null,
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
      expiresInSeconds: 600,
      resendAfterSeconds: cooldownSec,
      ...(isSandbox && dispatch.devOtp ? { devOtp: dispatch.devOtp } : {}),
    };
  }

  @Post('account-deletion/submit')
  async submitPublicAccountDeletion(
    @Body() body: { phone: string; otp: string; reason?: string },
  ) {
    const phone = (body?.phone || '').trim();
    const otp = (body?.otp || '').trim();
    if (!phone || !otp) {
      throw new BadRequestException('phone and otp are required');
    }

    const isProd = process.env.NODE_ENV === 'production';
    const isLiveOtp = isProd || process.env.OTP_MODE === 'live';
    const allowFixedBypass = !isLiveOtp && otp === '123456';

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

    return this.accountDeletion.requestDeletion({
      phone,
      source: 'WEB_PLAY_FORM',
      reason: body?.reason,
    });
  }
}
