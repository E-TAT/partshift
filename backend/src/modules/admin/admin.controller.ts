import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  ForbiddenException,
  Get,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { AuthUser, CurrentUser, JwtAuthGuard, Roles } from '../../common/auth.guard';
import { sanitizeText } from '../../common/input-sanitize.util';
import { AiClientService } from '../../integrations/ai-client.service';
import { AdaptersService } from '../../integrations/adapters.service';
import { SchedulerService } from '../scheduler/scheduler.service';
import { VaultService } from '../storage/vault.service';

@Controller('admin')
@UseGuards(JwtAuthGuard)
export class AdminController {
  constructor(
    private prisma: PrismaService,
    private aiClient: AiClientService,
    private adapters: AdaptersService,
    private scheduler: SchedulerService,
  ) {}

  private async getCityHistoricalShiftCount(cityName: string): Promise<number> {
    const city = await this.prisma.city.findFirst({
      where: { name: cityName },
      select: { id: true },
    });
    if (!city) return 0;
    return this.prisma.shift.count({
      where: { cityId: city.id },
    });
  }

  @Get('overview')
  @Roles('ADMIN')
  async getOverview(@Query('city') city?: string) {
    const targetCity = (city || 'Bengaluru').trim() || 'Bengaluru';

    const [
      kycQueueRaw,
      disputes,
      pricingRules,
      cities,
      categories,
      flaggedShifts,
      shiftReports,
      ledger,
      users,
      historicalShiftCount,
    ] = await Promise.all([
      this.prisma.kycSubmission.findMany({
        include: {
          user: {
            select: {
              id: true,
              phone: true,
              role: true,
              workerProfile: true,
              businessProfile: true,
            },
          },
          decisionLogs: { orderBy: { createdAt: 'desc' } },
        },
        orderBy: { createdAt: 'desc' },
        take: 50,
      }),
      this.prisma.dispute.findMany({
        include: {
          application: { include: { worker: true, shift: { include: { business: true } } } },
          raisedByUser: { select: { phone: true, role: true } },
        },
        orderBy: { createdAt: 'desc' },
        take: 50,
      }),
      this.prisma.commissionRule.findMany({
        include: { city: true, category: true },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.city.findMany({ orderBy: { name: 'asc' } }),
      this.prisma.category.findMany({ orderBy: { name: 'asc' } }),
      this.prisma.shift.findMany({
        where: { status: 'MODERATION_PENDING' },
        include: { business: true, venue: true },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.shiftReport.findMany({
        include: { shift: { include: { business: true, venue: true } } },
        orderBy: { createdAt: 'desc' },
        take: 50,
      }),
      this.prisma.ledgerAccount.findMany(),
      this.prisma.user.findMany({
        select: {
          id: true,
          phone: true,
          role: true,
          status: true,
          workerProfile: {
            select: { fullName: true, reliabilityScore: true, strikesCount: true, verifiedBadge: true },
          },
          businessProfile: { select: { companyName: true, kycStatus: true } },
        },
        orderBy: { createdAt: 'desc' },
        take: 40,
      }),
      this.getCityHistoricalShiftCount(targetCity),
    ]);

    const kycQueue = kycQueueRaw.map((item) => ({
      ...item,
      evidenceStatus: VaultService.getEvidenceStatus(item.frontImageUrl),
      decisionHistory: item.decisionLogs,
    }));

    const surgeForecast = await this.aiClient.getSurgeForecast(targetCity, historicalShiftCount);

    return {
      kycQueue,
      disputes,
      pricingRules,
      cities,
      categories,
      flaggedShifts,
      shiftReports,
      ledgerSummary: ledger,
      users,
      surgeForecast,
    };
  }

  @Get('surge-forecast')
  @Roles('ADMIN', 'BUSINESS')
  async getSurgeForecast(@Query('city') city?: string) {
    const targetCity = (city || 'Bengaluru').trim() || 'Bengaluru';
    const historicalShiftCount = await this.getCityHistoricalShiftCount(targetCity);
    return this.aiClient.getSurgeForecast(targetCity, historicalShiftCount);
  }

  @Get('reports')
  @Roles('ADMIN')
  async listReports() {
    return this.prisma.shiftReport.findMany({
      include: { shift: { include: { business: true, venue: true } } },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }

  @Post('reports/:id/resolve')
  @Roles('ADMIN')
  async resolveReport(
    @CurrentUser() admin: AuthUser,
    @Param('id') id: string,
    @Body()
    body: {
      status?: 'REVIEWED' | 'DISMISSED' | 'ACTIONED';
      resolutionNote: string;
      blockShift?: boolean;
    },
  ) {
    const report = await this.prisma.shiftReport.findUnique({ where: { id } });
    if (!report) throw new NotFoundException('Shift report not found');

    const resolutionNote = sanitizeText(body?.resolutionNote, 'resolutionNote', {
      required: true,
      maxLength: 1000,
    });

    const nextStatus = body?.status || (body?.blockShift ? 'ACTIONED' : 'REVIEWED');

    const updated = await this.prisma.$transaction(async (tx) => {
      const rep = await tx.shiftReport.update({
        where: { id },
        data: {
          status: nextStatus,
          resolutionNote,
          reviewedBy: admin.userId,
          reviewedAt: new Date(),
        },
      });

      if (body?.blockShift) {
        await tx.shift.update({
          where: { id: report.shiftId },
          data: {
            status: 'BLOCKED',
            moderationStatus: 'BLOCKED',
            moderationReason: `Blocked following listing report: ${resolutionNote}`,
          },
        });
      }

      return rep;
    });

    return updated;
  }

  @Post('scheduler/run')
  @Roles('ADMIN')
  async triggerScheduler() {
    return this.scheduler.runCycle();
  }

  @Patch('users/:userId/status')
  @Roles('ADMIN')
  async updateUserStatus(
    @CurrentUser() admin: AuthUser,
    @Param('userId') userId: string,
    @Body() body: { status: 'ACTIVE' | 'SUSPENDED' | 'BANNED' },
  ) {
    if (!['ACTIVE', 'SUSPENDED', 'BANNED'].includes(body?.status)) {
      throw new BadRequestException('Invalid status; expected ACTIVE, SUSPENDED, or BANNED');
    }
    if (userId === admin.userId && body.status !== 'ACTIVE') {
      throw new ForbiddenException('Administrators cannot suspend or ban their own account');
    }
    const existing = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!existing) throw new NotFoundException('User not found');

    const updated = await this.prisma.user.update({
      where: { id: userId },
      data: { status: body.status },
    });
    if (body.status !== 'ACTIVE') {
      await this.prisma.session.deleteMany({ where: { userId } }).catch(() => undefined);
    }
    return updated;
  }

  @Post('kyc/:id/decision')
  @Roles('ADMIN')
  async decideKyc(
    @CurrentUser() admin: AuthUser,
    @Param('id') id: string,
    @Body() body: { decision: 'VERIFIED' | 'REJECTED'; reasonCode?: string; note?: string },
  ) {
    const sub = await this.prisma.kycSubmission.findUnique({ where: { id } });
    if (!sub) throw new NotFoundException('KYC submission not found');

    const cleanNote = sanitizeText(body?.note, 'note', { maxLength: 1000 });
    if (body.decision === 'REJECTED' && !cleanNote) {
      throw new BadRequestException('A rejection reason note is required when rejecting KYC');
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const savedSub = await tx.kycSubmission.update({
        where: { id },
        data: {
          status: body.decision,
          reviewerNote: cleanNote || null,
          reviewedBy: admin.userId,
          reviewedAt: new Date(),
        },
      });

      await tx.kycDecisionLog.create({
        data: {
          submissionId: id,
          reviewerId: admin.userId,
          decision: body.decision,
          reasonCode: body.reasonCode?.trim() || null,
          note: cleanNote || null,
        },
      });

      if (sub.subjectType === 'WORKER') {
        await tx.workerProfile.updateMany({
          where: { userId: sub.userId },
          data: {
            kycStatus: body.decision,
            verifiedBadge: body.decision === 'VERIFIED',
          },
        });
      } else {
        await tx.businessProfile.updateMany({
          where: { userId: sub.userId },
          data: { kycStatus: body.decision },
        });
      }

      return tx.kycSubmission.findUnique({
        where: { id: savedSub.id },
        include: { decisionLogs: { orderBy: { createdAt: 'desc' } } },
      });
    });

    try {
      await this.adapters.notifyUser(
        sub.userId,
        'PUSH',
        `KYC ${body.decision}`,
        body.decision === 'VERIFIED'
          ? 'Your verification is approved! You now have full platform access.'
          : `KYC rejected: ${cleanNote || 'Please re-upload clear documents.'}`,
      );
    } catch {
      // Ignore notification errors
    }

    return {
      ...updated,
      decisionHistory: updated?.decisionLogs ?? [],
    };
  }

  @Post('disputes')
  @Roles('WORKER', 'BUSINESS', 'ADMIN')
  async createDispute(
    @CurrentUser() user: AuthUser,
    @Body() body: { applicationId: string; category: string; description: string },
  ) {
    if (!body?.applicationId) {
      throw new BadRequestException('applicationId is required');
    }
    const allowedCategories = new Set([
      'ATTENDANCE_MISMATCH',
      'NO_SHOW',
      'PAYMENT_HOLD',
      'CONDUCT',
    ]);
    const category = sanitizeText(body.category, 'category', { required: true, maxLength: 40 }).toUpperCase();
    if (!allowedCategories.has(category)) {
      throw new BadRequestException(
        'Invalid dispute category; expected ATTENDANCE_MISMATCH, NO_SHOW, PAYMENT_HOLD, or CONDUCT',
      );
    }
    const description = sanitizeText(body.description, 'description', { required: true, maxLength: 2000 });

    const application = await this.prisma.shiftApplication.findUnique({
      where: { id: body.applicationId },
      include: {
        worker: { select: { userId: true } },
        shift: { include: { business: { select: { userId: true } } } },
      },
    });
    if (!application) {
      throw new NotFoundException('Application not found');
    }

    const authorized =
      user.role === 'ADMIN' ||
      application.worker.userId === user.userId ||
      application.shift.business.userId === user.userId;
    if (!authorized) {
      throw new ForbiddenException('Not authorized to raise a dispute for this application');
    }

    return this.prisma.dispute.create({
      data: {
        applicationId: body.applicationId,
        raisedByUserId: user.userId,
        category,
        description,
      },
    });
  }

  @Post('disputes/:id/resolve')
  @Roles('ADMIN')
  async resolveDispute(
    @CurrentUser() admin: AuthUser,
    @Param('id') id: string,
    @Body() body: { resolutionNote: string; issueStrike?: boolean; suspendWorker?: boolean },
  ) {
    const resolutionNote = sanitizeText(body?.resolutionNote, 'resolutionNote', {
      required: true,
      maxLength: 2000,
    });
    const dispute = await this.prisma.dispute.findUnique({
      where: { id },
      include: { application: { include: { worker: true } } },
    });
    if (!dispute) throw new NotFoundException('Dispute not found');
    if (dispute.status === 'RESOLVED') {
      throw new ConflictException('Dispute is already resolved');
    }

    const updated = await this.prisma.dispute.update({
      where: { id },
      data: {
        status: 'RESOLVED',
        resolutionNote,
        strikeIssued: Boolean(body.issueStrike),
        resolvedBy: admin.userId,
        resolvedAt: new Date(),
      },
    });

    if (body.issueStrike) {
      await this.prisma.workerProfile.update({
        where: { id: dispute.application.workerId },
        data: {
          strikesCount: { increment: 1 },
          reliabilityScore: Math.max(30, dispute.application.worker.reliabilityScore - 12),
        },
      });
    }
    if (body.suspendWorker) {
      await this.prisma.user.update({
        where: { id: dispute.application.worker.userId },
        data: { status: 'SUSPENDED' },
      });
    }
    return updated;
  }

  @Post('pricing-rules')
  @Roles('ADMIN')
  async upsertPricingRule(
    @Body()
    body: {
      name: string;
      cityId?: string;
      categoryId?: string;
      isSurge?: boolean;
      feePercent: number;
      minWageFloor: number;
      zeroFeeTrialDays?: number;
    },
  ) {
    const name = sanitizeText(body?.name, 'name', { required: true, maxLength: 120 });
    const feePercent = Number(body?.feePercent);
    const minWageFloor = Number(body?.minWageFloor);
    const zeroFeeTrialDays = Number(body?.zeroFeeTrialDays ?? 0);
    if (!Number.isFinite(feePercent) || feePercent < 0 || feePercent > 100) {
      throw new BadRequestException('feePercent must be between 0 and 100');
    }
    if (!Number.isFinite(minWageFloor) || minWageFloor < 0 || minWageFloor > 50000) {
      throw new BadRequestException('minWageFloor must be between 0 and 50000');
    }
    if (!Number.isFinite(zeroFeeTrialDays) || zeroFeeTrialDays < 0 || zeroFeeTrialDays > 365) {
      throw new BadRequestException('zeroFeeTrialDays must be between 0 and 365');
    }
    return this.prisma.commissionRule.create({
      data: {
        name,
        cityId: body.cityId || null,
        categoryId: body.categoryId || null,
        isSurge: Boolean(body.isSurge),
        feePercent,
        minWageFloor,
        zeroFeeTrialDays: Math.round(zeroFeeTrialDays),
      },
    });
  }

  @Post('cities')
  @Roles('ADMIN')
  async upsertCity(@Body() body: { name: string; state: string; lat: number; lng: number; isActive?: boolean }) {
    const name = sanitizeText(body?.name, 'name', { required: true, maxLength: 80 });
    const state = sanitizeText(body?.state, 'state', { required: true, maxLength: 80 });
    const lat = Number(body?.lat);
    const lng = Number(body?.lng);
    if (!Number.isFinite(lat) || lat < -90 || lat > 90 || !Number.isFinite(lng) || lng < -180 || lng > 180) {
      throw new BadRequestException('Valid city GPS coordinates (lat, lng) are required');
    }
    return this.prisma.city.upsert({
      where: { name },
      update: { isActive: body.isActive ?? true, state },
      create: {
        name,
        state,
        lat,
        lng,
        isActive: body.isActive ?? true,
      },
    });
  }

  @Post('categories')
  @Roles('ADMIN')
  async upsertCategory(
    @Body() body: { slug: string; name: string; minHourlyWage: number; defaultDress: string; isActive?: boolean },
  ) {
    const slug = sanitizeText(body?.slug, 'slug', { required: true, maxLength: 60 }).toLowerCase();
    const name = sanitizeText(body?.name, 'name', { required: true, maxLength: 80 });
    const defaultDress = sanitizeText(body?.defaultDress, 'defaultDress', { required: true, maxLength: 200 });
    const minHourlyWage = Number(body?.minHourlyWage);
    if (!Number.isFinite(minHourlyWage) || minHourlyWage <= 0 || minHourlyWage > 50000) {
      throw new BadRequestException('minHourlyWage must be a positive number');
    }
    return this.prisma.category.upsert({
      where: { slug },
      update: {
        name,
        minHourlyWage,
        defaultDress,
        isActive: body.isActive ?? true,
      },
      create: {
        slug,
        name,
        minHourlyWage,
        defaultDress,
        isActive: body.isActive ?? true,
      },
    });
  }

  @Post('shifts/:id/moderate')
  @Roles('ADMIN')
  async moderateShift(
    @Param('id') id: string,
    @Body() body: { decision: 'OPEN' | 'BLOCKED'; reason?: string },
  ) {
    if (!['OPEN', 'BLOCKED'].includes(body?.decision)) {
      throw new BadRequestException('Invalid moderation decision; expected OPEN or BLOCKED');
    }
    const shift = await this.prisma.shift.findUnique({ where: { id } });
    if (!shift) throw new NotFoundException('Shift not found');

    return this.prisma.shift.update({
      where: { id },
      data: {
        status: body.decision,
        moderationStatus: body.decision === 'OPEN' ? 'APPROVED' : 'BLOCKED',
        moderationReason: body.reason || null,
      },
    });
  }
}
