import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  NotFoundException,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { AuthUser, CurrentUser, JwtAuthGuard, Roles } from '../../common/auth.guard';
import { haversineDistanceMeters } from '../../common/geo.util';
import { AiClientService } from '../../integrations/ai-client.service';
import { AdaptersService } from '../../integrations/adapters.service';
import { RealtimeGateway } from '../../realtime/realtime.gateway';

@Controller('shifts')
export class ShiftsController {
  constructor(
    private prisma: PrismaService,
    private aiClient: AiClientService,
    private adapters: AdaptersService,
    private realtime: RealtimeGateway,
  ) {}

  private async findNearbyShiftIdsPostGis(
    lat: number,
    lng: number,
    radiusKm: number,
    minPay: number,
  ): Promise<string[] | null> {
    if (!process.env.DATABASE_URL?.startsWith('postgres')) {
      return null;
    }

    try {
      const radiusMeters = Math.max(0, radiusKm) * 1000;
      const rows = await this.prisma.$queryRaw<Array<{ id: string }>>`
        SELECT s.id
        FROM "Shift" s
        INNER JOIN "Venue" v ON s."venueId" = v.id
        WHERE s.status IN ('OPEN', 'FILLED')
          AND s."moderationStatus" = 'APPROVED'
          AND s."payRate" >= ${minPay}
          AND ST_DWithin(
            ST_SetSRID(ST_MakePoint(v.lng, v.lat), 4326)::geography,
            ST_SetSRID(ST_MakePoint(${lng}, ${lat}), 4326)::geography,
            ${radiusMeters}
          )
      `;
      return rows.map((row) => row.id);
    } catch {
      // Fall back to existing Prisma + Haversine query when PostGIS is unavailable
      return null;
    }
  }

  @Get('catalog')
  async getCatalog() {
    const [cities, categories] = await Promise.all([
      this.prisma.city.findMany({ where: { isActive: true } }),
      this.prisma.category.findMany({ where: { isActive: true } }),
    ]);
    return { cities, categories };
  }

  @UseGuards(JwtAuthGuard)
  @Get('templates')
  @Roles('BUSINESS')
  async listTemplates(@CurrentUser() user: AuthUser) {
    const biz = await this.prisma.businessProfile.findUnique({ where: { userId: user.userId } });
    if (!biz) throw new NotFoundException('Business not found');
    return this.prisma.shift.findMany({
      where: { businessId: biz.id, templateName: { not: null } },
      include: { venue: true, category: true },
      orderBy: { createdAt: 'desc' },
      take: 20,
    });
  }

  @UseGuards(JwtAuthGuard)
  @Get('feed')
  async getFeed(
    @CurrentUser() user: AuthUser,
    @Query('lat') latStr?: string,
    @Query('lng') lngStr?: string,
    @Query('radiusKm') radiusStr?: string,
    @Query('category') categorySlug?: string,
    @Query('minPay') minPayStr?: string,
    @Query('maxHours') maxHoursStr?: string,
    @Query('instantBook') instantBookStr?: string,
  ) {
    const worker = await this.prisma.workerProfile.findUnique({ where: { userId: user.userId } });
    const lat = latStr ? parseFloat(latStr) : worker?.homeLat ?? 12.9716;
    const lng = lngStr ? parseFloat(lngStr) : worker?.homeLng ?? 77.5946;
    const radiusKm = radiusStr ? parseFloat(radiusStr) : 30;
    const minPay = minPayStr ? parseFloat(minPayStr) : 0;
    const maxHours = maxHoursStr ? parseFloat(maxHoursStr) : 24;
    const instantOnly = instantBookStr === 'true';

    const postgisShiftIds = await this.findNearbyShiftIdsPostGis(lat, lng, radiusKm, minPay);
    if (postgisShiftIds !== null && postgisShiftIds.length === 0) {
      return [];
    }

    const shifts = await this.prisma.shift.findMany({
      where: {
        ...(postgisShiftIds !== null ? { id: { in: postgisShiftIds } } : {}),
        status: { in: ['OPEN', 'FILLED'] },
        moderationStatus: 'APPROVED',
        payRate: { gte: minPay },
        ...(instantOnly ? { instantBook: true } : {}),
        ...(categorySlug ? { category: { slug: categorySlug } } : {}),
      },
      include: {
        venue: { include: { city: true } },
        category: true,
        business: { select: { id: true, companyName: true, avgRating: true, kycStatus: true } },
        applications: worker ? { where: { workerId: worker.id } } : false,
      },
      orderBy: { startAt: 'asc' },
    });

    const skills: string[] = worker ? JSON.parse(worker.skillsJson || '[]') : [];

    const enriched = await Promise.all(
      shifts.map(async (shift) => {
        const distanceMeters = haversineDistanceMeters(lat, lng, shift.venue.lat, shift.venue.lng);
        const durationHours = Math.round(((shift.endAt.getTime() - shift.startAt.getTime()) / (1000 * 3600)) * 10) / 10;
        const rank = await this.aiClient.rankCandidate({
          workerId: worker?.id || user.userId,
          distanceMeters,
          reliabilityScore: worker?.reliabilityScore ?? 85,
          completedShifts: worker?.completedShifts ?? 0,
          skills,
          roleName: shift.roleName,
          verifiedBadge: worker?.verifiedBadge ?? false,
        });
        return {
          ...shift,
          durationHours,
          distanceKm: Math.round((distanceMeters / 1000) * 10) / 10,
          matchScore: rank.matchScore,
          myApplication: Array.isArray(shift.applications) ? shift.applications[0] || null : null,
        };
      }),
    );

    return enriched
      .filter((s) => s.distanceKm <= radiusKm && s.durationHours <= maxHours)
      .sort((a, b) => b.matchScore - a.matchScore);
  }

  @UseGuards(JwtAuthGuard)
  @Get()
  @Roles('BUSINESS', 'ADMIN')
  async listBusinessShifts(@CurrentUser() user: AuthUser) {
    const biz = await this.prisma.businessProfile.findUnique({ where: { userId: user.userId } });
    if (!biz && user.role !== 'ADMIN') throw new NotFoundException('Business not found');

    return this.prisma.shift.findMany({
      where: biz ? { businessId: biz.id } : {},
      include: {
        venue: true,
        category: true,
        applications: {
          include: {
            worker: {
              select: {
                id: true,
                userId: true,
                fullName: true,
                verifiedBadge: true,
                reliabilityScore: true,
                completedShifts: true,
                avgRating: true,
                skillsJson: true,
                workStatus: true,
              },
            },
            attendance: true,
          },
          orderBy: { matchScore: 'desc' },
        },
        payments: true,
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  @UseGuards(JwtAuthGuard)
  @Post()
  @Roles('BUSINESS')
  async createShift(
    @CurrentUser() user: AuthUser,
    @Body()
    body: {
      venueId: string;
      categoryId?: string;
      title: string;
      roleName: string;
      description: string;
      dressCode?: string;
      requiredHeadcount: number;
      startAt: string;
      endAt: string;
      payType?: 'HOURLY' | 'FIXED';
      payRate: number;
      instantBook?: boolean;
      isSurge?: boolean;
      templateName?: string;
    },
  ) {
    const biz = await this.prisma.businessProfile.findUnique({ where: { userId: user.userId } });
    if (!biz) throw new NotFoundException('Business not found');

    const venue = await this.prisma.venue.findFirst({
      where: { id: body.venueId, businessId: biz.id },
    });
    if (!venue) throw new BadRequestException('Venue does not belong to your business');

    const category = body.categoryId
      ? await this.prisma.category.findUnique({ where: { id: body.categoryId } })
      : null;

    const startAt = new Date(body.startAt);
    const endAt = new Date(body.endAt);
    const durationHours = (endAt.getTime() - startAt.getTime()) / (1000 * 3600);
    if (Number.isNaN(durationHours) || durationHours <= 0) {
      throw new BadRequestException('endAt must be after startAt');
    }

    const minFloor = category?.minHourlyWage ?? 120;
    const moderation = await this.aiClient.screenShiftPost({
      title: body.title,
      description: body.description,
      payRate: Number(body.payRate),
      payType: body.payType || 'HOURLY',
      minWageFloor: minFloor,
      durationHours,
    });

    if (moderation.decision === 'BLOCK') {
      throw new BadRequestException(`Shift blocked by Trust Layer: ${moderation.reasons.join('; ')}`);
    }

    const shift = await this.prisma.shift.create({
      data: {
        businessId: biz.id,
        venueId: venue.id,
        cityId: venue.cityId,
        categoryId: category?.id || null,
        title: body.title,
        roleName: body.roleName,
        description: body.description,
        dressCode: body.dressCode || category?.defaultDress || 'Smart Casual',
        requiredHeadcount: Math.max(1, Number(body.requiredHeadcount || 1)),
        startAt,
        endAt,
        payType: body.payType || 'HOURLY',
        payRate: Number(body.payRate),
        instantBook: Boolean(body.instantBook),
        isSurge: Boolean(body.isSurge),
        status: moderation.decision === 'FLAG_REVIEW' ? 'MODERATION_PENDING' : 'OPEN',
        moderationStatus: moderation.decision === 'FLAG_REVIEW' ? 'FLAGGED' : 'APPROVED',
        moderationReason: moderation.reasons.join('; ') || null,
        templateName: body.templateName || null,
      },
      include: { venue: true, category: true },
    });

    return { shift, moderation };
  }

  @UseGuards(JwtAuthGuard)
  @Post(':id/clone')
  @Roles('BUSINESS')
  async cloneShift(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body: { offsetDays?: number }) {
    const biz = await this.prisma.businessProfile.findUnique({ where: { userId: user.userId } });
    const src = await this.prisma.shift.findUnique({ where: { id } });
    if (!src || !biz || src.businessId !== biz.id) throw new NotFoundException('Shift not found');

    const offsetMs = (body.offsetDays ?? 7) * 24 * 3600 * 1000;
    return this.prisma.shift.create({
      data: {
        businessId: src.businessId,
        venueId: src.venueId,
        cityId: src.cityId,
        categoryId: src.categoryId,
        title: src.title,
        roleName: src.roleName,
        description: src.description,
        dressCode: src.dressCode,
        requiredHeadcount: src.requiredHeadcount,
        filledHeadcount: 0,
        startAt: new Date(src.startAt.getTime() + offsetMs),
        endAt: new Date(src.endAt.getTime() + offsetMs),
        payType: src.payType,
        payRate: src.payRate,
        instantBook: src.instantBook,
        isSurge: src.isSurge,
        status: 'OPEN',
        moderationStatus: 'APPROVED',
      },
    });
  }

  @UseGuards(JwtAuthGuard)
  @Get(':id')
  async getShift(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    const shift = await this.prisma.shift.findUnique({
      where: { id },
      include: {
        venue: { include: { city: true } },
        category: true,
        business: { select: { id: true, companyName: true, avgRating: true, kycStatus: true } },
        applications: {
          include: {
            worker: {
              select: {
                id: true,
                userId: true,
                fullName: true,
                verifiedBadge: true,
                reliabilityScore: true,
                completedShifts: true,
                avgRating: true,
              },
            },
            attendance: true,
          },
        },
        payments: true,
      },
    });
    if (!shift) throw new NotFoundException('Shift not found');
    return shift;
  }

  @UseGuards(JwtAuthGuard)
  @Post(':id/apply')
  @Roles('WORKER')
  async applyToShift(@CurrentUser() user: AuthUser, @Param('id') shiftId: string) {
    const worker = await this.prisma.workerProfile.findUnique({ where: { userId: user.userId } });
    if (!worker) throw new NotFoundException('Worker profile not found');
    if (worker.kycStatus !== 'VERIFIED' && !worker.verifiedBadge) {
      throw new ForbiddenException('Complete KYC verification to earn your Verified Worker badge before applying');
    }

    return this.prisma.$transaction(async (tx) => {
      const shift = await tx.shift.findUnique({
        where: { id: shiftId },
        include: { venue: true, business: true },
      });
      if (!shift || shift.status !== 'OPEN') {
        throw new BadRequestException('Shift is not open for applications');
      }

      const existing = await tx.shiftApplication.findUnique({
        where: { shiftId_workerId: { shiftId, workerId: worker.id } },
      });
      if (existing) return existing;

      const distM =
        worker.homeLat && worker.homeLng
          ? haversineDistanceMeters(worker.homeLat, worker.homeLng, shift.venue.lat, shift.venue.lng)
          : 4000;
      const rank = await this.aiClient.rankCandidate({
        workerId: worker.id,
        distanceMeters: distM,
        reliabilityScore: worker.reliabilityScore,
        completedShifts: worker.completedShifts,
        skills: JSON.parse(worker.skillsJson || '[]'),
        roleName: shift.roleName,
        verifiedBadge: worker.verifiedBadge,
      });

      const autoConfirm = shift.instantBook && shift.filledHeadcount < shift.requiredHeadcount;
      const app = await tx.shiftApplication.create({
        data: {
          shiftId,
          workerId: worker.id,
          status: autoConfirm ? 'CONFIRMED' : 'APPLIED',
          matchScore: rank.matchScore,
          noShowRisk: rank.noShowRisk,
          lockInConfirmedAt: autoConfirm ? new Date() : null,
        },
      });

      if (autoConfirm) {
        const newFilled = shift.filledHeadcount + 1;
        await tx.shift.update({
          where: { id: shiftId },
          data: {
            filledHeadcount: newFilled,
            status: newFilled >= shift.requiredHeadcount ? 'FILLED' : 'OPEN',
          },
        });
      }

      this.realtime.emitShiftUpdate(shiftId, 'application_updated', { applicationId: app.id, status: app.status });
      this.realtime.emitBusinessEvent(shift.businessId, 'new_application', {
        shiftId,
        workerName: worker.fullName,
        status: app.status,
      });
      return app;
    });
  }

  @UseGuards(JwtAuthGuard)
  @Post(':id/applications/:appId/decision')
  @Roles('BUSINESS')
  async decideApplication(
    @CurrentUser() user: AuthUser,
    @Param('id') shiftId: string,
    @Param('appId') appId: string,
    @Body() body: { decision: 'SHORTLISTED' | 'CONFIRMED' | 'STANDBY' | 'REJECTED' },
  ) {
    const biz = await this.prisma.businessProfile.findUnique({ where: { userId: user.userId } });
    const shift = await this.prisma.shift.findUnique({ where: { id: shiftId } });
    if (!shift || !biz || shift.businessId !== biz.id) throw new NotFoundException('Shift not found');

    const app = await this.prisma.shiftApplication.findUnique({
      where: { id: appId },
      include: { worker: true },
    });
    if (!app || app.shiftId !== shiftId) throw new NotFoundException('Application not found');

    const wasConfirmed = ['CONFIRMED', 'EN_ROUTE', 'CHECKED_IN'].includes(app.status);
    const becomingConfirmed = body.decision === 'CONFIRMED';

    if (becomingConfirmed && !wasConfirmed && shift.filledHeadcount >= shift.requiredHeadcount) {
      throw new BadRequestException('Required headcount is already filled; move worker to STANDBY instead');
    }

    const updated = await this.prisma.shiftApplication.update({
      where: { id: appId },
      data: {
        status: body.decision,
        ...(becomingConfirmed ? { lockInConfirmedAt: new Date() } : {}),
      },
    });

    if (becomingConfirmed && !wasConfirmed) {
      const nextFilled = shift.filledHeadcount + 1;
      await this.prisma.shift.update({
        where: { id: shiftId },
        data: {
          filledHeadcount: nextFilled,
          status: nextFilled >= shift.requiredHeadcount ? 'FILLED' : 'OPEN',
        },
      });
    }

    await this.adapters.notifyUser(
      app.worker.userId,
      'PUSH',
      `Shift Application ${body.decision}`,
      `Your application for "${shift.title}" is now ${body.decision}.`,
      { shiftId, applicationId: appId },
    );

    this.realtime.emitShiftUpdate(shiftId, 'roster_changed', { applicationId: appId, status: body.decision });
    this.realtime.emitWorkerEvent(app.worker.id, 'application_decision', { shiftId, status: body.decision });

    return updated;
  }

  @UseGuards(JwtAuthGuard)
  @Post(':id/confirm-lockin')
  @Roles('WORKER')
  async confirmLockIn(
    @CurrentUser() user: AuthUser,
    @Param('id') shiftId: string,
    @Body() body: { enRoute?: boolean },
  ) {
    const worker = await this.prisma.workerProfile.findUnique({ where: { userId: user.userId } });
    if (!worker) throw new NotFoundException('Worker not found');
    const app = await this.prisma.shiftApplication.findUnique({
      where: { shiftId_workerId: { shiftId, workerId: worker.id } },
    });
    if (!app) throw new NotFoundException('Application not found');
    if (!['SHORTLISTED', 'CONFIRMED', 'STANDBY', 'EN_ROUTE'].includes(app.status)) {
      throw new BadRequestException(`Cannot lock in from status ${app.status}`);
    }

    const nextStatus = body.enRoute ? 'EN_ROUTE' : 'CONFIRMED';
    const updated = await this.prisma.shiftApplication.update({
      where: { id: app.id },
      data: { status: nextStatus, lockInConfirmedAt: app.lockInConfirmedAt || new Date() },
    });

    this.realtime.emitShiftUpdate(shiftId, 'roster_changed', { applicationId: app.id, status: nextStatus });
    return updated;
  }

  @UseGuards(JwtAuthGuard)
  @Post(':id/request-backup')
  @Roles('BUSINESS')
  async requestBackup(@CurrentUser() user: AuthUser, @Param('id') shiftId: string) {
    const biz = await this.prisma.businessProfile.findUnique({ where: { userId: user.userId } });
    const shift = await this.prisma.shift.findUnique({
      where: { id: shiftId },
      include: { venue: true, applications: { include: { worker: true } } },
    });
    if (!shift || !biz || shift.businessId !== biz.id) throw new NotFoundException('Shift not found');

    const standbyWorkers = shift.applications.filter((a) => a.status === 'STANDBY');
    const nearbyVerified = await this.prisma.workerProfile.findMany({
      where: { verifiedBadge: true },
      take: 25,
    });

    const notifiedUserIds = new Set<string>();
    for (const s of standbyWorkers) {
      notifiedUserIds.add(s.worker.userId);
    }
    for (const w of nearbyVerified) {
      if (w.homeLat && w.homeLng) {
        const d = haversineDistanceMeters(w.homeLat, w.homeLng, shift.venue.lat, shift.venue.lng);
        if (d <= 20000) notifiedUserIds.add(w.userId);
      } else {
        notifiedUserIds.add(w.userId);
      }
    }

    await Promise.all(
      Array.from(notifiedUserIds).map((uid) =>
        this.adapters.notifyUser(
          uid,
          'WHATSAPP',
          'Urgent Backup Shift Available!',
          `${biz.companyName} needs immediate backup for "${shift.title}" at ₹${shift.payRate}/hr.`,
          { shiftId, urgentBackup: true },
        ),
      ),
    );

    // Reopen slot for instant replacement
    await this.prisma.shift.update({
      where: { id: shiftId },
      data: { status: 'OPEN', instantBook: true },
    });

    this.realtime.emitShiftUpdate(shiftId, 'backup_requested', { alertedCount: notifiedUserIds.size });
    return { ok: true, alertedWorkersCount: notifiedUserIds.size };
  }
}
