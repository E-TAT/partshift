import { Body, Controller, Get, NotFoundException, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { AuthUser, CurrentUser, JwtAuthGuard, Roles } from '../../common/auth.guard';
import { AiClientService } from '../../integrations/ai-client.service';
import { AdaptersService } from '../../integrations/adapters.service';
import { SchedulerService } from '../scheduler/scheduler.service';

@Controller('admin')
@UseGuards(JwtAuthGuard)
export class AdminController {
  constructor(
    private prisma: PrismaService,
    private aiClient: AiClientService,
    private adapters: AdaptersService,
    private scheduler: SchedulerService,
  ) {}

  @Get('overview')
  @Roles('ADMIN')
  async getOverview(@Query('city') city?: string) {
    const [kycQueue, disputes, pricingRules, cities, categories, flaggedShifts, ledger, users] =
      await Promise.all([
        this.prisma.kycSubmission.findMany({
          include: { user: { select: { id: true, phone: true, role: true, workerProfile: true, businessProfile: true } } },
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
        }),
        this.prisma.ledgerAccount.findMany(),
        this.prisma.user.findMany({
          select: {
            id: true,
            phone: true,
            role: true,
            status: true,
            workerProfile: { select: { fullName: true, reliabilityScore: true, strikesCount: true, verifiedBadge: true } },
            businessProfile: { select: { companyName: true, kycStatus: true } },
          },
          orderBy: { createdAt: 'desc' },
          take: 40,
        }),
      ]);

    const surgeForecast = await this.aiClient.getSurgeForecast(city || 'Bengaluru');

    return {
      kycQueue,
      disputes,
      pricingRules,
      cities,
      categories,
      flaggedShifts,
      ledgerSummary: ledger,
      users,
      surgeForecast,
    };
  }

  @Post('scheduler/run')
  @Roles('ADMIN')
  async triggerScheduler() {
    return this.scheduler.runCycle();
  }

  @Patch('users/:userId/status')
  @Roles('ADMIN')
  async updateUserStatus(
    @Param('userId') userId: string,
    @Body() body: { status: 'ACTIVE' | 'SUSPENDED' | 'BANNED' },
  ) {
    return this.prisma.user.update({
      where: { id: userId },
      data: { status: body.status },
    });
  }

  @Post('kyc/:id/decision')
  @Roles('ADMIN')
  async decideKyc(
    @CurrentUser() admin: AuthUser,
    @Param('id') id: string,
    @Body() body: { decision: 'VERIFIED' | 'REJECTED'; note?: string },
  ) {
    const sub = await this.prisma.kycSubmission.findUnique({ where: { id } });
    if (!sub) throw new NotFoundException('KYC submission not found');

    const updated = await this.prisma.kycSubmission.update({
      where: { id },
      data: {
        status: body.decision,
        reviewerNote: body.note || null,
        reviewedBy: admin.userId,
        reviewedAt: new Date(),
      },
    });

    if (sub.subjectType === 'WORKER') {
      await this.prisma.workerProfile.updateMany({
        where: { userId: sub.userId },
        data: {
          kycStatus: body.decision,
          verifiedBadge: body.decision === 'VERIFIED',
        },
      });
    } else {
      await this.prisma.businessProfile.updateMany({
        where: { userId: sub.userId },
        data: { kycStatus: body.decision },
      });
    }

    await this.adapters.notifyUser(
      sub.userId,
      'PUSH',
      `KYC ${body.decision}`,
      body.decision === 'VERIFIED'
        ? 'Your identity is verified! You now have the Verified Worker badge.'
        : `KYC rejected: ${body.note || 'Please re-upload clear documents.'}`,
    );

    return updated;
  }

  @Post('disputes')
  async createDispute(
    @CurrentUser() user: AuthUser,
    @Body() body: { applicationId: string; category: string; description: string },
  ) {
    return this.prisma.dispute.create({
      data: {
        applicationId: body.applicationId,
        raisedByUserId: user.userId,
        category: body.category,
        description: body.description,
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
    const dispute = await this.prisma.dispute.findUnique({
      where: { id },
      include: { application: { include: { worker: true } } },
    });
    if (!dispute) throw new NotFoundException('Dispute not found');

    const updated = await this.prisma.dispute.update({
      where: { id },
      data: {
        status: 'RESOLVED',
        resolutionNote: body.resolutionNote,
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
    return this.prisma.commissionRule.create({
      data: {
        name: body.name,
        cityId: body.cityId || null,
        categoryId: body.categoryId || null,
        isSurge: Boolean(body.isSurge),
        feePercent: Number(body.feePercent),
        minWageFloor: Number(body.minWageFloor),
        zeroFeeTrialDays: Number(body.zeroFeeTrialDays || 0),
      },
    });
  }

  @Post('cities')
  @Roles('ADMIN')
  async upsertCity(@Body() body: { name: string; state: string; lat: number; lng: number; isActive?: boolean }) {
    return this.prisma.city.upsert({
      where: { name: body.name },
      update: { isActive: body.isActive ?? true, state: body.state },
      create: {
        name: body.name,
        state: body.state,
        lat: Number(body.lat),
        lng: Number(body.lng),
        isActive: body.isActive ?? true,
      },
    });
  }

  @Post('categories')
  @Roles('ADMIN')
  async upsertCategory(
    @Body() body: { slug: string; name: string; minHourlyWage: number; defaultDress: string; isActive?: boolean },
  ) {
    return this.prisma.category.upsert({
      where: { slug: body.slug },
      update: {
        name: body.name,
        minHourlyWage: Number(body.minHourlyWage),
        defaultDress: body.defaultDress,
        isActive: body.isActive ?? true,
      },
      create: {
        slug: body.slug,
        name: body.name,
        minHourlyWage: Number(body.minHourlyWage),
        defaultDress: body.defaultDress,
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
