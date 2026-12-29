import { randomInt } from 'node:crypto';
import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpException,
  HttpStatus,
  Post,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { v4 as uuid } from 'uuid';
import { PrismaService } from '../../prisma/prisma.service';
import { AdaptersService } from '../../integrations/adapters.service';
import { AccountDeletionService, maskPhoneNumber } from '../auth/account-deletion.service';
import { isTestingEnabled } from '../../common/testing-config';
import { hashOtpCode, verifyAndConsumeOtp } from '../../common/otp-verify.util';
import { sanitizePhone, sanitizeText } from '../../common/input-sanitize.util';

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
    const isProd = process.env.NODE_ENV === 'production';
    const isLiveOtp = isProd || process.env.OTP_MODE === 'live';
    return {
      testing,
      otpMode: isLiveOtp ? 'live' : 'sandbox',
      otpProvider: isProd ? 'configured' : process.env.OTP_PROVIDER || 'sandbox',
    };
  }

  @Get('marketplace-summary')
  async getMarketplaceSummary() {
    const [cities, candidates] = await Promise.all([
      this.prisma.city.findMany({
        where: { isActive: true },
        select: { id: true, name: true, state: true },
        orderBy: { name: 'asc' },
      }),
      this.prisma.shift.findMany({
        where: {
          status: 'OPEN',
          startAt: { gt: new Date() },
          OR: [{ cityId: null }, { city: { isActive: true } }],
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

    const openShifts = candidates.filter(s => s.filledHeadcount < s.requiredHeadcount);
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
  @Throttle({ default: { limit: 10, ttl: 60000 } })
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
    const name = sanitizeText(body?.name, 'name', { required: true, maxLength: 100 });
    const contact = sanitizeText(body?.contact, 'contact', { required: true, maxLength: 120 });
    const topic = sanitizeText(body?.topic || 'General Support', 'topic', { maxLength: 60 }) || 'General Support';
    const message = sanitizeText(body?.message, 'message', { required: true, maxLength: 2000 });

    const referenceCode = `PS-SUP-${uuid().replace(/-/g, '').slice(0, 8).toUpperCase()}`;
    const ticket = await this.prisma.supportTicket.create({
      data: {
        userId: null,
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
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  async sendAccountDeletionOtp(@Body() body: { phone: string }) {
    const phone = sanitizePhone(body?.phone);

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
      : String(randomInt(100000, 1000000));
    const maxAttempts = Math.max(1, Number(process.env.OTP_MAX_ATTEMPTS ?? 5));

    const dispatch = await this.adapters.sendOtp(phone, otp);

    await this.prisma.otpCode.updateMany({
      where: { phone, consumed: false },
      data: { consumed: true },
    });

    await this.prisma.otpCode.create({
      data: {
        phone,
        code: hashOtpCode(phone, otp),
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
      testing: testingEnabled,
      expiresInSeconds: 600,
      resendAfterSeconds: cooldownSec,
      ...(useFixedSandboxOtp && dispatch.devOtp ? { devOtp: dispatch.devOtp } : {}),
    };
  }

  @Post('account-deletion/submit')
  @Throttle({ default: { limit: 20, ttl: 60000 } })
  async submitPublicAccountDeletion(
    @Body() body: { phone: string; otp: string; reason?: string },
  ) {
    if (!body?.phone || !body?.otp) {
      throw new BadRequestException('phone and otp are required');
    }
    const phone = sanitizePhone(body.phone);
    const otp = sanitizeText(body.otp, 'otp', { required: true, minLength: 4, maxLength: 10 });
    const reason = sanitizeText(body?.reason, 'reason', { maxLength: 500 });

    const isProd = process.env.NODE_ENV === 'production';
    const isLiveOtp = isProd || process.env.OTP_MODE === 'live';
    const allowFixedBypass = isTestingEnabled() && !isLiveOtp && otp === '123456';

    await verifyAndConsumeOtp(this.prisma, phone, otp, allowFixedBypass, null);

    return this.accountDeletion.requestDeletion({
      phone,
      source: 'WEB_PLAY_FORM',
      reason: reason || undefined,
    });
  }
}
