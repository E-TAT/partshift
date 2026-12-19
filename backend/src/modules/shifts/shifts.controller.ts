import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  ForbiddenException,
  Get,
  NotFoundException,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuthUser, CurrentUser, JwtAuthGuard, Roles } from '../../common/auth.guard';
import { haversineDistanceMeters } from '../../common/geo.util';
import { sanitizeText } from '../../common/input-sanitize.util';
import { AiClientService } from '../../integrations/ai-client.service';
import { AdaptersService } from '../../integrations/adapters.service';
import { RealtimeGateway } from '../../realtime/realtime.gateway';

interface LandmarkEntry {
  name: string;
  address: string;
  city: string;
  lat: number;
  lng: number;
}

const LOCAL_LANDMARKS: LandmarkEntry[] = [
  { name: 'Koramangala 4th Block', address: '80 Feet Road, 4th Block, Koramangala, Bengaluru 560034', city: 'Bengaluru', lat: 12.9352, lng: 77.6245 },
  { name: 'Indiranagar 100 Feet Road', address: '100 Feet Road, Indiranagar, Bengaluru 560038', city: 'Bengaluru', lat: 12.9784, lng: 77.6408 },
  { name: 'MG Road', address: 'Mahatma Gandhi Road, Bengaluru 560001', city: 'Bengaluru', lat: 12.9756, lng: 77.6066 },
  { name: 'Whitefield ITPL', address: 'ITPL Main Road, Whitefield, Bengaluru 560066', city: 'Bengaluru', lat: 12.985, lng: 77.7366 },
  { name: 'HSR Layout Sector 2', address: '27th Main Road, HSR Layout, Bengaluru 560102', city: 'Bengaluru', lat: 12.9121, lng: 77.6446 },
  { name: 'Jayanagar 4th Block', address: '11th Main Road, Jayanagar, Bengaluru 560011', city: 'Bengaluru', lat: 12.925, lng: 77.5938 },
  { name: 'Bandra West', address: 'Linking Road, Bandra West, Mumbai 400050', city: 'Mumbai', lat: 19.0596, lng: 72.8295 },
  { name: 'Lower Parel', address: 'Senapati Bapat Marg, Lower Parel, Mumbai 400013', city: 'Mumbai', lat: 18.9977, lng: 72.8304 },
  { name: 'Andheri West', address: 'Link Road, Andheri West, Mumbai 400053', city: 'Mumbai', lat: 19.1363, lng: 72.8277 },
  { name: 'Connaught Place', address: 'Rajiv Chowk, Connaught Place, New Delhi 110001', city: 'Delhi NCR', lat: 28.6315, lng: 77.2167 },
  { name: 'DLF CyberHub Gurugram', address: 'DLF Cyber City, Phase 2, Gurugram 122002', city: 'Delhi NCR', lat: 28.495, lng: 77.0895 },
  { name: 'Noida Sector 18', address: 'Sector 18 Market, Noida 201301', city: 'Delhi NCR', lat: 28.5708, lng: 77.3261 },
];

function isValidTimeZone(tz: string): boolean {
  try {
    Intl.DateTimeFormat(undefined, { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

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
    categorySlug?: string,
    instantOnly?: boolean,
    cityId?: string,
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
        LEFT JOIN "Category" c ON s."categoryId" = c.id
        WHERE s.status IN ('OPEN', 'FILLED')
          AND s."moderationStatus" = 'APPROVED'
          AND s."payRate" >= ${minPay}
          AND (${instantOnly ? true : false} = false OR s."instantBook" = true)
          AND (${categorySlug || null}::text IS NULL OR c.slug = ${categorySlug || null})
          AND (${cityId || null}::text IS NULL OR s."cityId" = ${cityId || null})
          AND ST_DWithin(
            ST_SetSRID(ST_MakePoint(v.lng, v.lat), 4326)::geography,
            ST_SetSRID(ST_MakePoint(${lng}, ${lat}), 4326)::geography,
            ${radiusMeters}
          )
      `;
      return rows.map((row) => row.id);
    } catch {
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
  @Get('geocode')
  @Roles('WORKER', 'BUSINESS', 'ADMIN')
  async geocodeAddress(@Query('q') query?: string) {
    const q = sanitizeText(query, 'q', { maxLength: 160 });
    if (!q) {
      return { query: '', results: [] };
    }
    const lower = q.toLowerCase();

    const cities = await this.prisma.city.findMany({ where: { isActive: true } });
    const cityMap = new Map(cities.map((c) => [c.name.toLowerCase(), c]));

    const localResults: Array<{
      displayName: string;
      address: string;
      cityId: string | null;
      cityName: string;
      lat: number;
      lng: number;
      source: 'local_landmark' | 'city_center' | 'nominatim';
    }> = [];

    for (const lm of LOCAL_LANDMARKS) {
      if (
        lm.name.toLowerCase().includes(lower) ||
        lm.address.toLowerCase().includes(lower) ||
        lm.city.toLowerCase().includes(lower)
      ) {
        const matchedCity = cityMap.get(lm.city.toLowerCase());
        localResults.push({
          displayName: `${lm.name}, ${lm.city}`,
          address: lm.address,
          cityId: matchedCity?.id || null,
          cityName: lm.city,
          lat: lm.lat,
          lng: lm.lng,
          source: 'local_landmark',
        });
      }
    }

    for (const city of cities) {
      if (city.name.toLowerCase().includes(lower) || city.state.toLowerCase().includes(lower)) {
        localResults.push({
          displayName: `${city.name}, ${city.state}`,
          address: `${city.name}, ${city.state}`,
          cityId: city.id,
          cityName: city.name,
          lat: city.lat,
          lng: city.lng,
          source: 'city_center',
        });
      }
    }

    if (localResults.length > 0 || process.env.NODE_ENV === 'test') {
      return { query: q, results: localResults.slice(0, 8) };
    }

    try {
      const res = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&limit=5&countrycodes=in&q=${encodeURIComponent(q)}`,
        {
          headers: { 'User-Agent': 'PartShift-VenueGeocoder/1.0' },
          signal: AbortSignal.timeout(1800),
        },
      );
      if (res.ok) {
        const items = (await res.json()) as Array<{
          display_name: string;
          lat: string;
          lon: string;
        }>;
        const remote = items.map((item) => ({
          displayName: item.display_name,
          address: item.display_name,
          cityId: null,
          cityName: '',
          lat: Number(item.lat),
          lng: Number(item.lon),
          source: 'nominatim' as const,
        }));
        return { query: q, results: remote };
      }
    } catch {
      // Offline / rate-limited fallback
    }

    return { query: q, results: localResults };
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
    @Query('cityId') cityId?: string,
    @Query('radiusKm') radiusStr?: string,
    @Query('category') categorySlug?: string,
    @Query('minPay') minPayStr?: string,
    @Query('maxHours') maxHoursStr?: string,
    @Query('instantBook') instantBookStr?: string,
  ) {
    const worker = await this.prisma.workerProfile.findUnique({ where: { userId: user.userId } });

    const latProvided = latStr !== undefined && latStr.trim() !== '';
    const lngProvided = lngStr !== undefined && lngStr.trim() !== '';
    if (latProvided !== lngProvided) {
      throw new BadRequestException('Both lat and lng must be provided together');
    }

    let lat: number | null = null;
    let lng: number | null = null;
    if (latProvided && lngProvided) {
      const parsedLat = Number(latStr);
      const parsedLng = Number(lngStr);
      if (!Number.isFinite(parsedLat) || parsedLat < -90 || parsedLat > 90) {
        throw new BadRequestException('lat must be a valid latitude between -90 and 90');
      }
      if (!Number.isFinite(parsedLng) || parsedLng < -180 || parsedLng > 180) {
        throw new BadRequestException('lng must be a valid longitude between -180 and 180');
      }
      lat = parsedLat;
      lng = parsedLng;
    }

    if ((lat === null || lng === null) && cityId) {
      const city = await this.prisma.city.findUnique({ where: { id: cityId } });
      if (!city) {
        throw new NotFoundException('City not found');
      }
      lat = city.lat;
      lng = city.lng;
    }

    if (lat === null || lng === null) {
      if (worker?.homeLat != null && worker?.homeLng != null) {
        lat = worker.homeLat;
        lng = worker.homeLng;
      } else {
        const firstActiveCity = await this.prisma.city.findFirst({
          where: { isActive: true },
          orderBy: { createdAt: 'asc' },
        });
        lat = firstActiveCity?.lat ?? 12.9716;
        lng = firstActiveCity?.lng ?? 77.5946;
      }
    }

    let radiusKm = 30;
    if (radiusStr !== undefined && radiusStr.trim() !== '') {
      const parsedRadius = Number(radiusStr);
      if (!Number.isFinite(parsedRadius) || parsedRadius <= 0) {
        throw new BadRequestException('radiusKm must be a positive number');
      }
      radiusKm = parsedRadius;
    }

    let minPay = 0;
    if (minPayStr !== undefined && minPayStr.trim() !== '') {
      const parsedMinPay = Number(minPayStr);
      if (!Number.isFinite(parsedMinPay) || parsedMinPay < 0) {
        throw new BadRequestException('minPay must be a non-negative number');
      }
      minPay = parsedMinPay;
    }

    let maxHours = 24;
    if (maxHoursStr !== undefined && maxHoursStr.trim() !== '') {
      const parsedMaxHours = Number(maxHoursStr);
      if (!Number.isFinite(parsedMaxHours) || parsedMaxHours <= 0) {
        throw new BadRequestException('maxHours must be a positive number');
      }
      maxHours = parsedMaxHours;
    }

    const instantOnly = instantBookStr === 'true';

    const postgisShiftIds = await this.findNearbyShiftIdsPostGis(
      lat,
      lng,
      radiusKm,
      minPay,
      categorySlug,
      instantOnly,
      cityId,
    );
    if (postgisShiftIds !== null && postgisShiftIds.length === 0) {
      return [];
    }

    const shifts = await this.prisma.shift.findMany({
      where: {
        ...(postgisShiftIds !== null ? { id: { in: postgisShiftIds } } : {}),
        status: { in: ['OPEN', 'FILLED'] },
        moderationStatus: 'APPROVED',
        payRate: { gte: minPay },
        ...(cityId ? { cityId } : {}),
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
    const radiusMeters = radiusKm * 1000;

    const enriched = await Promise.all(
      shifts.map(async (shift) => {
        const distanceMeters = haversineDistanceMeters(lat!, lng!, shift.venue.lat, shift.venue.lng);
        const durationHours =
          Math.round(((shift.endAt.getTime() - shift.startAt.getTime()) / (1000 * 3600)) * 10) / 10;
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
          distanceMeters,
          distanceKm: Math.round((distanceMeters / 1000) * 10) / 10,
          remainingSpots: Math.max(0, shift.requiredHeadcount - shift.filledHeadcount),
          matchScore: rank.matchScore,
          myApplication: Array.isArray(shift.applications) ? shift.applications[0] || null : null,
        };
      }),
    );

    return enriched
      .filter((s) => s.distanceMeters <= radiusMeters && s.durationHours <= maxHours)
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
        payments: { include: { payoutTransfers: true } },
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
      timezone?: string;
      payType?: 'HOURLY' | 'FIXED';
      payRate: number;
      instantBook?: boolean;
      isSurge?: boolean;
      templateName?: string;
    },
  ) {
    const biz = await this.prisma.businessProfile.findUnique({ where: { userId: user.userId } });
    if (!biz) throw new NotFoundException('Business not found');

    if (biz.kycStatus !== 'VERIFIED') {
      throw new ForbiddenException({
        statusCode: 403,
        code: 'BUSINESS_KYC_REQUIRED',
        kycStatus: biz.kycStatus,
        message:
          'Business verification (GST KYC) is required before publishing shifts. Submit your GSTIN and registration certificate in Business Verification.',
      });
    }

    const venue = await this.prisma.venue.findFirst({
      where: { id: body.venueId, businessId: biz.id },
    });
    if (!venue) throw new BadRequestException('Venue does not belong to your business');

    const timezone = sanitizeText(body.timezone || 'Asia/Kolkata', 'timezone', { required: true, maxLength: 64 });
    if (!isValidTimeZone(timezone)) {
      throw new BadRequestException(`Invalid timezone "${timezone}"`);
    }

    const title = sanitizeText(body.title, 'title', { required: true, maxLength: 140 });
    const roleName = sanitizeText(body.roleName, 'roleName', { required: true, maxLength: 80 });
    const description = sanitizeText(body.description, 'description', { required: true, maxLength: 4000 });
    const dressCode = sanitizeText(body.dressCode, 'dressCode', { maxLength: 200 });
    const templateName = sanitizeText(body.templateName, 'templateName', { maxLength: 80 });
    const payType = (body.payType || 'HOURLY').toUpperCase() as 'HOURLY' | 'FIXED';
    if (!['HOURLY', 'FIXED'].includes(payType)) {
      throw new BadRequestException('payType must be HOURLY or FIXED');
    }

    const headcount = Number(body.requiredHeadcount);
    if (!Number.isFinite(headcount) || headcount < 1) {
      throw new BadRequestException('requiredHeadcount must be at least 1');
    }
    const payRate = Number(body.payRate);
    if (!Number.isFinite(payRate) || payRate <= 0) {
      throw new BadRequestException('payRate must be a positive number');
    }

    const startAt = new Date(body.startAt);
    const endAt = new Date(body.endAt);
    if (Number.isNaN(startAt.getTime()) || Number.isNaN(endAt.getTime())) {
      throw new BadRequestException('Valid ISO startAt and endAt timestamps are required');
    }

    const fiveMinAgo = Date.now() - 5 * 60 * 1000;
    if (startAt.getTime() < fiveMinAgo) {
      throw new BadRequestException('Shift startAt must be in the future');
    }

    const durationHours = (endAt.getTime() - startAt.getTime()) / (1000 * 3600);
    if (durationHours <= 0) {
      throw new BadRequestException('endAt must be after startAt');
    }
    if (durationHours < 1 || durationHours > 24) {
      throw new BadRequestException('Shift duration must be between 1 and 24 hours');
    }

    const category = body.categoryId
      ? await this.prisma.category.findUnique({ where: { id: body.categoryId } })
      : null;

    const minFloor = category?.minHourlyWage ?? 120;
    const moderation = await this.aiClient.screenShiftPost({
      title,
      description,
      payRate,
      payType,
      minWageFloor: minFloor,
      durationHours,
    });

    if (moderation.decision === 'BLOCK') {
      throw new BadRequestException(`Shift blocked by Trust Layer: ${moderation.reasons.join('; ')}`);
    }

    const unavailableQueue =
      moderation.serviceAvailable === false && this.aiClient.shouldQueueOnModerationOutage();

    const shiftStatus =
      unavailableQueue || moderation.decision === 'FLAG_REVIEW' ? 'MODERATION_PENDING' : 'OPEN';
    const modStatus = unavailableQueue
      ? 'UNAVAILABLE_RETRY'
      : moderation.decision === 'FLAG_REVIEW'
        ? 'FLAGGED'
        : 'APPROVED';

    const shift = await this.prisma.shift.create({
      data: {
        businessId: biz.id,
        venueId: venue.id,
        cityId: venue.cityId,
        categoryId: category?.id || null,
        title,
        roleName,
        description,
        dressCode: dressCode || category?.defaultDress || 'Smart Casual',
        requiredHeadcount: Math.floor(headcount),
        startAt,
        endAt,
        timezone,
        payType,
        payRate,
        instantBook: Boolean(body.instantBook),
        isSurge: Boolean(body.isSurge),
        status: shiftStatus,
        moderationStatus: modStatus,
        moderationReason: moderation.reasons.join('; ') || null,
        templateName: templateName || null,
      },
      include: { venue: true, category: true },
    });

    return { shift, moderation };
  }

  @UseGuards(JwtAuthGuard)
  @Post(':id/retry-moderation')
  @Roles('BUSINESS', 'ADMIN')
  async retryModeration(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    const shift = await this.prisma.shift.findUnique({
      where: { id },
      include: { business: true, category: true, venue: true },
    });
    if (!shift) throw new NotFoundException('Shift not found');
    if (user.role === 'BUSINESS' && shift.business.userId !== user.userId) {
      throw new ForbiddenException('Not your shift');
    }
    if (shift.moderationStatus !== 'UNAVAILABLE_RETRY') {
      throw new BadRequestException(
        `Moderation retry is only allowed when moderationStatus is UNAVAILABLE_RETRY (current: ${shift.moderationStatus})`,
      );
    }

    const durationHours = Math.max(
      1,
      (shift.endAt.getTime() - shift.startAt.getTime()) / (1000 * 3600),
    );
    const moderation = await this.aiClient.screenShiftPost({
      title: shift.title,
      description: shift.description,
      payRate: shift.payRate,
      payType: shift.payType,
      minWageFloor: shift.category?.minHourlyWage ?? 120,
      durationHours,
    });

    const unavailableAgain =
      moderation.serviceAvailable === false && this.aiClient.shouldQueueOnModerationOutage();

    let nextStatus = 'OPEN';
    let nextModStatus = 'APPROVED';
    if (moderation.decision === 'BLOCK') {
      nextStatus = 'BLOCKED';
      nextModStatus = 'BLOCKED';
    } else if (unavailableAgain) {
      nextStatus = 'MODERATION_PENDING';
      nextModStatus = 'UNAVAILABLE_RETRY';
    } else if (moderation.decision === 'FLAG_REVIEW') {
      nextStatus = 'MODERATION_PENDING';
      nextModStatus = 'FLAGGED';
    }

    const updated = await this.prisma.shift.update({
      where: { id: shift.id },
      data: {
        status: nextStatus,
        moderationStatus: nextModStatus,
        moderationReason: moderation.reasons.join('; ') || null,
      },
      include: { venue: true, category: true },
    });

    return { shift: updated, moderation };
  }

  @UseGuards(JwtAuthGuard)
  @Post(':id/clone')
  @Roles('BUSINESS')
  async cloneShift(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: { offsetDays?: number },
  ) {
    const biz = await this.prisma.businessProfile.findUnique({ where: { userId: user.userId } });
    if (!biz) throw new NotFoundException('Business not found');
    if (biz.kycStatus !== 'VERIFIED') {
      throw new ForbiddenException({
        statusCode: 403,
        code: 'BUSINESS_KYC_REQUIRED',
        kycStatus: biz.kycStatus,
        message: 'Business verification (GST KYC) is required before publishing shifts.',
      });
    }

    const src = await this.prisma.shift.findUnique({
      where: { id },
      include: { category: true },
    });
    if (!src || src.businessId !== biz.id) throw new NotFoundException('Shift not found');

    if (src.status === 'BLOCKED' || src.moderationStatus === 'BLOCKED') {
      throw new BadRequestException('Cannot clone a shift blocked by Trust & Safety');
    }

    const offsetDays = body?.offsetDays ?? 7;
    if (typeof offsetDays !== 'number' || !Number.isFinite(offsetDays)) {
      throw new BadRequestException('offsetDays must be a valid number');
    }

    const offsetMs = offsetDays * 24 * 3600 * 1000;
    const startAt = new Date(src.startAt.getTime() + offsetMs);
    const endAt = new Date(src.endAt.getTime() + offsetMs);

    const fiveMinAgo = Date.now() - 5 * 60 * 1000;
    if (startAt.getTime() < fiveMinAgo) {
      throw new BadRequestException('Cloned shift startAt must be in the future');
    }

    const durationHours = (endAt.getTime() - startAt.getTime()) / (1000 * 3600);
    if (durationHours < 1 || durationHours > 24) {
      throw new BadRequestException('Shift duration must be between 1 and 24 hours');
    }

    const minFloor = src.category?.minHourlyWage ?? 120;
    const moderation = await this.aiClient.screenShiftPost({
      title: src.title,
      description: src.description,
      payRate: src.payRate,
      payType: src.payType,
      minWageFloor: minFloor,
      durationHours,
    });

    if (moderation.decision === 'BLOCK') {
      throw new BadRequestException(`Shift blocked by Trust Layer: ${moderation.reasons.join('; ')}`);
    }

    const unavailableQueue =
      moderation.serviceAvailable === false && this.aiClient.shouldQueueOnModerationOutage();

    const shiftStatus =
      unavailableQueue || moderation.decision === 'FLAG_REVIEW' ? 'MODERATION_PENDING' : 'OPEN';
    const modStatus = unavailableQueue
      ? 'UNAVAILABLE_RETRY'
      : moderation.decision === 'FLAG_REVIEW'
        ? 'FLAGGED'
        : 'APPROVED';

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
        startAt,
        endAt,
        timezone: src.timezone,
        payType: src.payType,
        payRate: src.payRate,
        instantBook: src.instantBook,
        isSurge: src.isSurge,
        status: shiftStatus,
        moderationStatus: modStatus,
        moderationReason: moderation.reasons.join('; ') || null,
      },
    });
  }

  @UseGuards(JwtAuthGuard)
  @Get(':id')
  @Roles('WORKER', 'BUSINESS', 'ADMIN')
  async getShift(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    if (user.role === 'WORKER') {
      const worker = await this.prisma.workerProfile.findUnique({
        where: { userId: user.userId },
        select: { id: true },
      });
      const shift = await this.prisma.shift.findUnique({
        where: { id },
        include: {
          venue: { include: { city: true } },
          category: true,
          business: { select: { id: true, companyName: true, avgRating: true, kycStatus: true } },
          applications: worker
            ? {
                where: { workerId: worker.id },
                include: { attendance: true },
              }
            : false,
        },
      });
      if (!shift) throw new NotFoundException('Shift not found');
      const hasMyApplication = Array.isArray((shift as any).applications) && (shift as any).applications.length > 0;
      if (
        !hasMyApplication &&
        (shift.moderationStatus !== 'APPROVED' ||
          shift.business.kycStatus !== 'VERIFIED' ||
          !['OPEN', 'FILLED', 'IN_PROGRESS', 'COMPLETED_PENDING_APPROVAL', 'SETTLED'].includes(shift.status))
      ) {
        throw new NotFoundException('Shift not found');
      }
      const { applications, ...rest } = shift as any;
      return {
        ...rest,
        remainingSpots: Math.max(0, shift.requiredHeadcount - shift.filledHeadcount),
        myApplication: Array.isArray(applications) ? applications[0] || null : null,
      };
    }

    const shift = await this.prisma.shift.findUnique({
      where: { id },
      include: {
        venue: { include: { city: true } },
        category: true,
        business: { select: { id: true, userId: true, companyName: true, avgRating: true, kycStatus: true } },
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

    if (user.role === 'BUSINESS' && shift.business.userId !== user.userId) {
      if (
        shift.moderationStatus !== 'APPROVED' ||
        shift.business.kycStatus !== 'VERIFIED' ||
        !['OPEN', 'FILLED', 'IN_PROGRESS', 'COMPLETED_PENDING_APPROVAL', 'SETTLED'].includes(shift.status)
      ) {
        throw new NotFoundException('Shift not found');
      }
      const { applications: _apps, payments: _pays, moderationReason: _modReason, ...publicShift } = shift;
      return {
        ...publicShift,
        remainingSpots: Math.max(0, shift.requiredHeadcount - shift.filledHeadcount),
      };
    }

    return {
      ...shift,
      remainingSpots: Math.max(0, shift.requiredHeadcount - shift.filledHeadcount),
    };
  }

  @UseGuards(JwtAuthGuard)
  @Post(':id/apply')
  @Roles('WORKER')
  async applyToShift(@CurrentUser() user: AuthUser, @Param('id') shiftId: string) {
    const worker = await this.prisma.workerProfile.findUnique({ where: { userId: user.userId } });
    if (!worker) throw new NotFoundException('Worker profile not found');
    if (worker.kycStatus !== 'VERIFIED' && !worker.verifiedBadge) {
      throw new ForbiddenException(
        'Complete 18+ KYC verification to earn your Verified Worker badge before applying',
      );
    }

    let createdResult: { app: any; businessId: string; alreadyApplied: boolean };
    try {
      createdResult = await this.prisma.$transaction(async (tx) => {
        const shift = await tx.shift.findUnique({
          where: { id: shiftId },
          include: { venue: true, business: true },
        });
        if (!shift) {
          throw new NotFoundException('Shift not found');
        }

        const existing = await tx.shiftApplication.findUnique({
          where: { shiftId_workerId: { shiftId, workerId: worker.id } },
        });
        if (existing) {
          return { app: existing, businessId: shift.businessId, alreadyApplied: true };
        }

        if (shift.status !== 'OPEN' || shift.moderationStatus !== 'APPROVED') {
          throw new BadRequestException('Shift is not open for applications');
        }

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

        let autoConfirm = false;
        if (shift.instantBook) {
          const claimed = await tx.shift.updateMany({
            where: {
              id: shiftId,
              status: 'OPEN',
              filledHeadcount: { lt: shift.requiredHeadcount },
            },
            data: { filledHeadcount: { increment: 1 } },
          });
          if (claimed.count === 0) {
            throw new ConflictException('Shift just filled; no instant-book positions remaining');
          }
          autoConfirm = true;
          const refreshed = await tx.shift.findUnique({ where: { id: shiftId } });
          if (refreshed && refreshed.filledHeadcount >= refreshed.requiredHeadcount) {
            await tx.shift.updateMany({
              where: { id: shiftId, status: 'OPEN' },
              data: { status: 'FILLED' },
            });
          }
        }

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

        return { app, businessId: shift.businessId, alreadyApplied: false };
      });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        const existing = await this.prisma.shiftApplication.findUnique({
          where: { shiftId_workerId: { shiftId, workerId: worker.id } },
        });
        if (existing) {
          return { ...existing, alreadyApplied: true };
        }
      }
      throw err;
    }

    if (!createdResult.alreadyApplied) {
      try {
        this.realtime.emitShiftUpdate(shiftId, 'application_updated', {
          applicationId: createdResult.app.id,
          status: createdResult.app.status,
        });
        this.realtime.emitBusinessEvent(createdResult.businessId, 'new_application', {
          shiftId,
          workerName: worker.fullName,
          status: createdResult.app.status,
        });
      } catch {
        // Ignore realtime errors
      }
    }

    return createdResult.alreadyApplied
      ? { ...createdResult.app, alreadyApplied: true }
      : createdResult.app;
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
    const allowedDecisions = ['SHORTLISTED', 'CONFIRMED', 'STANDBY', 'REJECTED'];
    if (!allowedDecisions.includes(body?.decision)) {
      throw new BadRequestException('Invalid decision value');
    }

    const result = await this.prisma.$transaction(async (tx) => {
      const biz = await tx.businessProfile.findUnique({ where: { userId: user.userId } });
      const shift = await tx.shift.findUnique({ where: { id: shiftId } });
      if (!shift || !biz || shift.businessId !== biz.id) {
        throw new NotFoundException('Shift not found');
      }

      const app = await tx.shiftApplication.findUnique({
        where: { id: appId },
        include: { worker: true },
      });
      if (!app || app.shiftId !== shiftId) {
        throw new NotFoundException('Application not found');
      }

      const terminalOrActiveStatuses = [
        'CHECKED_IN',
        'CHECKED_OUT',
        'APPROVED',
        'SETTLED',
        'WITHDRAWN',
        'NO_SHOW',
      ];
      if (terminalOrActiveStatuses.includes(app.status)) {
        throw new BadRequestException(`Cannot change application decision from status ${app.status}`);
      }

      if (app.status === body.decision) {
        return { updated: app, shift, worker: app.worker, changed: false };
      }

      const becomingConfirmed = body.decision === 'CONFIRMED';
      const wasConfirmed = ['CONFIRMED', 'EN_ROUTE'].includes(app.status);

      let updated;
      if (becomingConfirmed && !wasConfirmed) {
        const claimed = await tx.shift.updateMany({
          where: {
            id: shiftId,
            filledHeadcount: { lt: shift.requiredHeadcount },
          },
          data: { filledHeadcount: { increment: 1 } },
        });
        if (claimed.count === 0) {
          throw new ConflictException(
            'Required headcount is already filled; move worker to STANDBY instead',
          );
        }

        const refreshed = await tx.shift.findUnique({ where: { id: shiftId } });
        if (refreshed && refreshed.filledHeadcount >= refreshed.requiredHeadcount) {
          await tx.shift.updateMany({
            where: { id: shiftId, status: 'OPEN' },
            data: { status: 'FILLED' },
          });
        }

        updated = await tx.shiftApplication.update({
          where: { id: appId },
          data: {
            status: 'CONFIRMED',
            lockInConfirmedAt: new Date(),
          },
        });
      } else if (wasConfirmed && !becomingConfirmed) {
        const released = await tx.shiftApplication.updateMany({
          where: { id: appId, shiftId, status: { in: ['CONFIRMED', 'EN_ROUTE'] } },
          data: { status: body.decision },
        });
        if (released.count === 1) {
          await tx.shift.updateMany({
            where: { id: shiftId, filledHeadcount: { gt: 0 } },
            data: { filledHeadcount: { decrement: 1 } },
          });
          await tx.shift.updateMany({
            where: { id: shiftId, status: 'FILLED' },
            data: { status: 'OPEN' },
          });
        }
        updated = (await tx.shiftApplication.findUnique({ where: { id: appId } }))!;
      } else {
        updated = await tx.shiftApplication.update({
          where: { id: appId },
          data: { status: body.decision },
        });
      }

      return { updated, shift, worker: app.worker, changed: true };
    });

    if (result.changed) {
      try {
        await this.adapters.notifyUser(
          result.worker.userId,
          'PUSH',
          `Shift Application ${body.decision}`,
          `Your application for "${result.shift.title}" is now ${body.decision}.`,
          { shiftId, applicationId: appId },
        );
      } catch {
        // Ignore notification outage
      }
      try {
        this.realtime.emitShiftUpdate(shiftId, 'roster_changed', {
          applicationId: appId,
          status: body.decision,
        });
        this.realtime.emitWorkerEvent(result.worker.id, 'application_decision', {
          shiftId,
          status: body.decision,
        });
      } catch {
        // Ignore realtime outage
      }
    }

    return result.updated;
  }

  @UseGuards(JwtAuthGuard)
  @Post(':id/withdraw')
  @Roles('WORKER')
  async withdrawApplication(@CurrentUser() user: AuthUser, @Param('id') shiftId: string) {
    const worker = await this.prisma.workerProfile.findUnique({ where: { userId: user.userId } });
    if (!worker) throw new NotFoundException('Worker not found');

    const result = await this.prisma.$transaction(async (tx) => {
      const app = await tx.shiftApplication.findUnique({
        where: { shiftId_workerId: { shiftId, workerId: worker.id } },
        include: { shift: true },
      });
      if (!app) throw new NotFoundException('Application not found');
      if (['CHECKED_IN', 'CHECKED_OUT', 'APPROVED', 'SETTLED', 'NO_SHOW', 'WITHDRAWN'].includes(app.status)) {
        throw new BadRequestException(`Cannot withdraw application from status ${app.status}`);
      }

      if (['CONFIRMED', 'EN_ROUTE'].includes(app.status)) {
        const released = await tx.shiftApplication.updateMany({
          where: { id: app.id, status: { in: ['CONFIRMED', 'EN_ROUTE'] } },
          data: { status: 'WITHDRAWN' },
        });
        if (released.count === 1) {
          await tx.shift.updateMany({
            where: { id: shiftId, filledHeadcount: { gt: 0 } },
            data: { filledHeadcount: { decrement: 1 } },
          });
          await tx.shift.updateMany({
            where: { id: shiftId, status: 'FILLED' },
            data: { status: 'OPEN' },
          });
        }
      } else {
        await tx.shiftApplication.update({
          where: { id: app.id },
          data: { status: 'WITHDRAWN' },
        });
      }

      const updated = await tx.shiftApplication.findUnique({ where: { id: app.id } });
      return { updated, businessId: app.shift.businessId };
    });

    try {
      this.realtime.emitShiftUpdate(shiftId, 'roster_changed', {
        applicationId: result.updated?.id,
        status: 'WITHDRAWN',
      });
      this.realtime.emitBusinessEvent(result.businessId, 'application_withdrawn', {
        shiftId,
        workerName: worker.fullName,
      });
    } catch {
      // Ignore realtime errors
    }

    return result.updated;
  }

  @UseGuards(JwtAuthGuard)
  @Post(':id/report')
  @Roles('WORKER', 'BUSINESS', 'ADMIN')
  async reportShift(
    @CurrentUser() user: AuthUser,
    @Param('id') shiftId: string,
    @Body() body: { reasonCategory: string; details?: string },
  ) {
    const reasonCategory = sanitizeText(body?.reasonCategory, 'reasonCategory', {
      required: true,
      maxLength: 80,
    });
    const details = sanitizeText(body?.details, 'details', { maxLength: 1000 });

    const shift = await this.prisma.shift.findUnique({ where: { id: shiftId } });
    if (!shift) throw new NotFoundException('Shift not found');

    const existingOpen = await this.prisma.shiftReport.findFirst({
      where: {
        shiftId,
        reporterUserId: user.userId,
        status: 'OPEN',
      },
    });
    if (existingOpen) {
      throw new ConflictException('You already have an open report for this listing');
    }

    return this.prisma.shiftReport.create({
      data: {
        shiftId,
        reporterUserId: user.userId,
        reasonCategory,
        details,
        status: 'OPEN',
      },
    });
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
    if (!['CONFIRMED', 'EN_ROUTE'].includes(app.status)) {
      throw new BadRequestException(`Cannot lock in from status ${app.status}`);
    }

    const nextStatus = body?.enRoute ? 'EN_ROUTE' : 'CONFIRMED';
    const updated = await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.shiftApplication.updateMany({
        where: { id: app.id, status: { in: ['CONFIRMED', 'EN_ROUTE'] } },
        data: { status: nextStatus, lockInConfirmedAt: app.lockInConfirmedAt || new Date() },
      });
      if (claimed.count === 0) {
        throw new BadRequestException(`Cannot lock in from status ${app.status}`);
      }
      return tx.shiftApplication.findUnique({ where: { id: app.id } });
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
    if (biz.kycStatus !== 'VERIFIED') {
      throw new ForbiddenException('Business verification (GST KYC) is required before requesting backup');
    }
    if (shift.moderationStatus !== 'APPROVED' || !['OPEN', 'FILLED', 'IN_PROGRESS'].includes(shift.status)) {
      throw new BadRequestException(`Cannot request backup for shift in status ${shift.status} (${shift.moderationStatus})`);
    }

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
        this.adapters
          .notifyUser(
            uid,
            'WHATSAPP',
            'Urgent Backup Shift Available!',
            `${biz.companyName} needs immediate backup for "${shift.title}" at ₹${shift.payRate}/hr.`,
            { shiftId, urgentBackup: true },
          )
          .catch(() => undefined),
      ),
    );

    await this.prisma.shift.update({
      where: { id: shiftId },
      data: { status: 'OPEN', instantBook: true },
    });

    this.realtime.emitShiftUpdate(shiftId, 'backup_requested', { alertedCount: notifiedUserIds.size });
    return { ok: true, alertedWorkersCount: notifiedUserIds.size };
  }
}
