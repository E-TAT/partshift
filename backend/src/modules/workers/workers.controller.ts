import { BadRequestException, Body, Controller, Get, NotFoundException, Patch, Post, UseGuards } from '@nestjs/common';
import * as crypto from 'crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { AuthUser, CurrentUser, JwtAuthGuard, Roles } from '../../common/auth.guard';
import { maskDocNumber } from '../../common/geo.util';
import { AiClientService } from '../../integrations/ai-client.service';
import { AdaptersService } from '../../integrations/adapters.service';

@Controller('workers')
@UseGuards(JwtAuthGuard)
export class WorkersController {
  constructor(
    private prisma: PrismaService,
    private aiClient: AiClientService,
    private adapters: AdaptersService,
  ) {}

  @Get('me')
  @Roles('WORKER', 'ADMIN')
  async getProfile(@CurrentUser() user: AuthUser) {
    const profile = await this.prisma.workerProfile.findUnique({
      where: { userId: user.userId },
      include: {
        user: { select: { id: true, phone: true, role: true, status: true } },
        applications: {
          include: {
            shift: { include: { venue: true, business: { select: { companyName: true, avgRating: true } } } },
            attendance: true,
          },
          orderBy: { appliedAt: 'desc' },
        },
      },
    });
    if (!profile) throw new NotFoundException('Worker profile not found');
    const notifications = await this.prisma.notification.findMany({
      where: { userId: user.userId },
      orderBy: { createdAt: 'desc' },
      take: 20,
    });
    return {
      ...profile,
      skills: JSON.parse(profile.skillsJson || '[]'),
      languages: JSON.parse(profile.languagesJson || '[]'),
      availability: JSON.parse(profile.availabilityJson || '{}'),
      notifications,
    };
  }

  @Patch('me')
  @Roles('WORKER')
  async updateProfile(
    @CurrentUser() user: AuthUser,
    @Body()
    body: {
      fullName?: string;
      dob?: string;
      workStatus?: 'STUDENT' | 'JOB_SEEKER' | 'GIG_FREELANCER';
      skills?: string[];
      languages?: string[];
      bio?: string;
      availability?: Record<string, string[]>;
      homeLat?: number;
      homeLng?: number;
    },
  ) {
    if (body.dob) {
      const birth = new Date(body.dob);
      const ageMs = Date.now() - birth.getTime();
      const age = ageMs / (1000 * 60 * 60 * 24 * 365.25);
      if (Number.isNaN(age) || age < 18) {
        throw new BadRequestException('Workers must be 18 years or older to register on PartShift');
      }
    }

    const updated = await this.prisma.workerProfile.update({
      where: { userId: user.userId },
      data: {
        ...(body.fullName !== undefined ? { fullName: body.fullName } : {}),
        ...(body.dob !== undefined ? { dob: body.dob } : {}),
        ...(body.workStatus !== undefined ? { workStatus: body.workStatus } : {}),
        ...(body.skills !== undefined ? { skillsJson: JSON.stringify(body.skills) } : {}),
        ...(body.languages !== undefined ? { languagesJson: JSON.stringify(body.languages) } : {}),
        ...(body.bio !== undefined ? { bio: body.bio } : {}),
        ...(body.availability !== undefined
          ? { availabilityJson: JSON.stringify(body.availability) }
          : {}),
        ...(body.homeLat !== undefined ? { homeLat: body.homeLat } : {}),
        ...(body.homeLng !== undefined ? { homeLng: body.homeLng } : {}),
      },
    });
    return updated;
  }

  @Post('me/kyc')
  @Roles('WORKER')
  async submitKyc(
    @CurrentUser() user: AuthUser,
    @Body()
    body: {
      docType: 'AADHAAR' | 'PAN';
      docNumber: string;
      dob: string;
      frontImageUrl?: string;
      backImageUrl?: string;
      selfieImageUrl?: string;
      autoApproveIfHighConfidence?: boolean;
    },
  ) {
    if (!body.docNumber || !body.dob) {
      throw new BadRequestException('docNumber and dob are required');
    }
    const birth = new Date(body.dob);
    const age = (Date.now() - birth.getTime()) / (1000 * 60 * 60 * 24 * 365.25);
    if (Number.isNaN(age) || age < 18) {
      throw new BadRequestException('Age verification failed: must be 18+');
    }

    const aiScore = await this.aiClient.scoreKycDocument({ docType: body.docType, dob: body.dob });
    const maskedNumber = maskDocNumber(body.docType, body.docNumber);
    const docHash = crypto.createHash('sha256').update(`${body.docType}:${body.docNumber}`).digest('hex');

    const submission = await this.prisma.kycSubmission.create({
      data: {
        userId: user.userId,
        subjectType: 'WORKER',
        docType: body.docType,
        maskedNumber,
        docHash,
        frontImageUrl: body.frontImageUrl || 'https://sandbox-storage.partshift.local/kyc/front.jpg',
        backImageUrl: body.backImageUrl || null,
        selfieImageUrl: body.selfieImageUrl || 'https://sandbox-storage.partshift.local/kyc/selfie.jpg',
        ocrPayloadJson: JSON.stringify(aiScore.ocrExtracted || {}),
        livenessScore: aiScore.livenessScore ?? 0.94,
        faceMatchScore: aiScore.faceMatchScore ?? 0.91,
        status: 'PENDING_REVIEW',
      },
    });

    await this.prisma.workerProfile.update({
      where: { userId: user.userId },
      data: { kycStatus: 'PENDING_REVIEW', dob: body.dob },
    });

    return submission;
  }

  @Post('me/payout-method')
  @Roles('WORKER')
  async updatePayoutMethod(
    @CurrentUser() user: AuthUser,
    @Body() body: { upiVpa?: string; bankAccountLast4?: string; bankIfsc?: string },
  ) {
    if (!body.upiVpa && (!body.bankAccountLast4 || !body.bankIfsc)) {
      throw new BadRequestException('Provide a UPI VPA or Bank Account details');
    }
    let verified = true;
    if (body.upiVpa) {
      const check = await this.adapters.verifyUpiVpa(body.upiVpa);
      if (!check.verified) {
        throw new BadRequestException('Invalid UPI ID format (e.g. name@okaxis)');
      }
      verified = check.verified;
    }
    return this.prisma.workerProfile.update({
      where: { userId: user.userId },
      data: {
        ...(body.upiVpa ? { upiVpa: body.upiVpa.trim() } : {}),
        ...(body.bankAccountLast4 ? { bankAccountLast4: body.bankAccountLast4 } : {}),
        ...(body.bankIfsc ? { bankIfsc: body.bankIfsc.toUpperCase() } : {}),
        payoutVerified: verified,
      },
    });
  }

  @Get('me/wallet')
  @Roles('WORKER')
  async getWallet(@CurrentUser() user: AuthUser) {
    const profile = await this.prisma.workerProfile.findUnique({ where: { userId: user.userId } });
    if (!profile) throw new NotFoundException('Worker profile not found');

    const accountCode = `WORKER_${user.userId}`;
    const ledgerAccount = await this.prisma.ledgerAccount.findUnique({
      where: { code: accountCode },
      include: { entries: { orderBy: { createdAt: 'desc' }, take: 30 } },
    });

    const settledApps = await this.prisma.shiftApplication.findMany({
      where: { workerId: profile.id, status: { in: ['APPROVED', 'SETTLED'] } },
      include: { shift: { include: { venue: true } }, attendance: true },
      orderBy: { updatedAt: 'desc' },
    });

    const payoutTransfers = await this.prisma.payoutTransfer.findMany({
      where: { workerId: profile.id },
      orderBy: { createdAt: 'desc' },
      take: 25,
    });

    return {
      balance: ledgerAccount?.balance ?? 0,
      upiVpa: profile.upiVpa,
      bankAccountLast4: profile.bankAccountLast4,
      bankIfsc: profile.bankIfsc,
      payoutVerified: profile.payoutVerified,
      transactions: ledgerAccount?.entries ?? [],
      payoutTransfers,
      completedShiftPayouts: settledApps,
    };
  }

  @Post('me/push-token')
  @Roles('WORKER', 'BUSINESS', 'ADMIN')
  async registerPushToken(
    @CurrentUser() user: AuthUser,
    @Body() body: { token: string; platform?: 'ANDROID_FCM' | 'IOS_APNS' | 'WEB_PUSH' },
  ) {
    const token = (body?.token || '').trim();
    if (!token) {
      throw new BadRequestException('Push token is required');
    }

    const allowedPlatforms = ['ANDROID_FCM', 'IOS_APNS', 'WEB_PUSH'] as const;
    const platform = body?.platform ?? 'ANDROID_FCM';
    if (!allowedPlatforms.includes(platform)) {
      throw new BadRequestException('Invalid push platform. Expected ANDROID_FCM, IOS_APNS, or WEB_PUSH');
    }

    const updated = await this.prisma.user.update({
      where: { id: user.userId },
      data: {
        pushToken: token,
        pushPlatform: platform,
      },
      select: {
        id: true,
        pushToken: true,
        pushPlatform: true,
      },
    });

    return {
      ok: true,
      userId: updated.id,
      pushToken: updated.pushToken,
      pushPlatform: updated.pushPlatform,
    };
  }
}
