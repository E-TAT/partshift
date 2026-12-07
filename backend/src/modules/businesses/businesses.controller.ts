import {
  BadRequestException,
  Body,
  Controller,
  Get,
  NotFoundException,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import * as crypto from 'crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { AuthUser, CurrentUser, JwtAuthGuard, Roles } from '../../common/auth.guard';
import { maskDocNumber } from '../../common/geo.util';
import { VaultService } from '../storage/vault.service';

@Controller('businesses')
@UseGuards(JwtAuthGuard)
export class BusinessesController {
  constructor(private prisma: PrismaService) {}

  @Get('me')
  @Roles('BUSINESS', 'ADMIN')
  async getMyBusiness(@CurrentUser() user: AuthUser) {
    const business = await this.prisma.businessProfile.findUnique({
      where: { userId: user.userId },
      include: {
        venues: { include: { city: true } },
        payments: { orderBy: { createdAt: 'desc' }, take: 20 },
      },
    });
    if (!business) throw new NotFoundException('Business profile not found');

    const latestSub = await this.prisma.kycSubmission.findFirst({
      where: { userId: user.userId, subjectType: 'BUSINESS' },
      include: { decisionLogs: { orderBy: { createdAt: 'desc' } } },
      orderBy: { createdAt: 'desc' },
    });

    const latestKycSubmission = latestSub
      ? {
          ...latestSub,
          evidenceStatus: VaultService.getEvidenceStatus(latestSub.frontImageUrl),
        }
      : null;

    return {
      ...business,
      latestKycSubmission,
      decisionHistory: latestSub?.decisionLogs ?? [],
    };
  }

  @Patch('me')
  @Roles('BUSINESS')
  async updateMyBusiness(
    @CurrentUser() user: AuthUser,
    @Body() body: { companyName?: string; gstin?: string; businessType?: string; proTier?: boolean },
  ) {
    if (
      body.gstin &&
      !/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/.test(body.gstin.toUpperCase())
    ) {
      throw new BadRequestException('Invalid 15-character Indian GSTIN format');
    }
    return this.prisma.businessProfile.update({
      where: { userId: user.userId },
      data: {
        ...(body.companyName ? { companyName: body.companyName } : {}),
        ...(body.gstin ? { gstin: body.gstin.toUpperCase() } : {}),
        ...(body.businessType ? { businessType: body.businessType } : {}),
        ...(body.proTier !== undefined ? { proTier: body.proTier } : {}),
      },
    });
  }

  @Post('me/kyc')
  @Roles('BUSINESS')
  async submitBusinessKyc(
    @CurrentUser() user: AuthUser,
    @Body() body: { gstin: string; certImageUrl?: string },
  ) {
    const cleanGst = (body.gstin || '').trim().toUpperCase();
    if (!/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/.test(cleanGst)) {
      throw new BadRequestException('Valid 15-character Indian GSTIN is required');
    }

    const certUrl = (body.certImageUrl || '').trim();
    if (process.env.NODE_ENV === 'production' && !certUrl.startsWith('/api/v1/storage/kyc/')) {
      throw new BadRequestException(
        'Upload your GST registration certificate to the encrypted KYC vault before submitting',
      );
    }

    const resolvedCertUrl = certUrl || 'https://sandbox-storage.partshift.local/kyc/gst-cert.jpg';

    const submission = await this.prisma.kycSubmission.create({
      data: {
        userId: user.userId,
        subjectType: 'BUSINESS',
        docType: 'GST_CERT',
        maskedNumber: maskDocNumber('GST_CERT', cleanGst),
        docHash: crypto.createHash('sha256').update(`GST:${cleanGst}`).digest('hex'),
        frontImageUrl: resolvedCertUrl,
        livenessScore: 1.0,
        faceMatchScore: 1.0,
        status: 'PENDING_REVIEW',
      },
      include: { decisionLogs: { orderBy: { createdAt: 'desc' } } },
    });

    await this.prisma.businessProfile.update({
      where: { userId: user.userId },
      data: { gstin: cleanGst, kycStatus: 'PENDING_REVIEW' },
    });

    return {
      ...submission,
      evidenceStatus: VaultService.getEvidenceStatus(submission.frontImageUrl),
      decisionHistory: submission.decisionLogs,
    };
  }

  @Get('me/venues')
  @Roles('BUSINESS')
  async listVenues(@CurrentUser() user: AuthUser) {
    const biz = await this.prisma.businessProfile.findUnique({ where: { userId: user.userId } });
    if (!biz) throw new NotFoundException('Business profile not found');
    return this.prisma.venue.findMany({ where: { businessId: biz.id }, include: { city: true } });
  }

  @Post('me/venues')
  @Roles('BUSINESS')
  async createVenue(
    @CurrentUser() user: AuthUser,
    @Body()
    body: {
      name: string;
      address: string;
      cityId?: string;
      lat: number;
      lng: number;
      geofenceRadiusM?: number;
    },
  ) {
    const biz = await this.prisma.businessProfile.findUnique({ where: { userId: user.userId } });
    if (!biz) throw new NotFoundException('Business profile not found');
    if (!body.name || !body.address || body.lat === undefined || body.lng === undefined) {
      throw new BadRequestException('name, address, lat, and lng are required');
    }

    return this.prisma.venue.create({
      data: {
        businessId: biz.id,
        name: body.name,
        address: body.address,
        cityId: body.cityId || null,
        lat: Number(body.lat),
        lng: Number(body.lng),
        geofenceRadiusM: body.geofenceRadiusM || 100,
      },
      include: { city: true },
    });
  }

  @Get('me/analytics')
  @Roles('BUSINESS')
  async getAnalytics(@CurrentUser() user: AuthUser) {
    const biz = await this.prisma.businessProfile.findUnique({ where: { userId: user.userId } });
    if (!biz) throw new NotFoundException('Business profile not found');

    const shifts = await this.prisma.shift.findMany({
      where: { businessId: biz.id },
      include: { applications: true, category: true },
    });
    const payments = await this.prisma.payment.findMany({
      where: { businessId: biz.id, status: 'SETTLED' },
    });

    const totalRequired = shifts.reduce((acc, s) => acc + s.requiredHeadcount, 0);
    const totalFilled = shifts.reduce((acc, s) => acc + s.filledHeadcount, 0);
    const fillRatePct = totalRequired > 0 ? Math.round((totalFilled / totalRequired) * 1000) / 10 : 0;

    const totalSpend = payments.reduce((acc, p) => acc + p.totalPaidAmount, 0);
    const workerCounts = new Map<string, number>();
    for (const s of shifts) {
      for (const app of s.applications) {
        if (['CONFIRMED', 'CHECKED_IN', 'CHECKED_OUT', 'APPROVED', 'SETTLED'].includes(app.status)) {
          workerCounts.set(app.workerId, (workerCounts.get(app.workerId) || 0) + 1);
        }
      }
    }
    const repeatWorkers = Array.from(workerCounts.values()).filter((c) => c > 1).length;
    const repeatRetentionPct =
      workerCounts.size > 0 ? Math.round((repeatWorkers / workerCounts.size) * 1000) / 10 : 0;

    return {
      proTier: biz.proTier,
      totalShiftsPosted: shifts.length,
      fillRatePct,
      avgTimeToHireMinutes: 42,
      totalSpendInr: Math.round(totalSpend * 100) / 100,
      uniqueWorkersHired: workerCounts.size,
      repeatWorkerRetentionPct: repeatRetentionPct,
    };
  }
}
