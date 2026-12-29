import { BadRequestException, Body, Controller, Get, NotFoundException, Patch, Post, UseGuards } from '@nestjs/common';
import * as crypto from 'crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { AuthUser, CurrentUser, JwtAuthGuard, Roles } from '../../common/auth.guard';
import { maskDocNumber } from '../../common/geo.util';
import { sanitizeStringArray, sanitizeText } from '../../common/input-sanitize.util';
import { AiClientService } from '../../integrations/ai-client.service';
import { AdaptersService } from '../../integrations/adapters.service';
import { VaultService } from '../storage/vault.service';

function isAdult18Plus(dobStr: string): boolean {
  const trimmed = (dobStr || '').trim();
  const match = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) {
    const parsed = new Date(trimmed);
    if (Number.isNaN(parsed.getTime())) return false;
    const today = new Date();
    const adultCutoff = new Date(today.getUTCFullYear() - 18, today.getUTCMonth(), today.getUTCDate());
    return parsed <= adultCutoff;
  }
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const dob = new Date(Date.UTC(year, month, day));
  if (Number.isNaN(dob.getTime())) return false;
  const now = new Date();
  const cutoff = new Date(Date.UTC(now.getUTCFullYear() - 18, now.getUTCMonth(), now.getUTCDate()));
  return dob <= cutoff;
}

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
            shift: { include: { venue: true, business: { select: { id: true, companyName: true, avgRating: true, kycStatus: true } } } },
            attendance: true,
          },
          orderBy: { appliedAt: 'desc' },
        },
      },
    });
    if (!profile) throw new NotFoundException('Worker profile not found');

    const [notifications, latestSub] = await Promise.all([
      this.prisma.notification.findMany({
        where: { userId: user.userId },
        orderBy: { createdAt: 'desc' },
        take: 20,
      }),
      this.prisma.kycSubmission.findFirst({
        where: { userId: user.userId, subjectType: 'WORKER' },
        include: { decisionLogs: { orderBy: { createdAt: 'desc' } } },
        orderBy: { createdAt: 'desc' },
      }),
    ]);

    const latestKycSubmission = latestSub
      ? {
          ...latestSub,
          evidenceStatus: VaultService.getEvidenceStatus(latestSub.frontImageUrl),
        }
      : null;

    return {
      ...profile,
      skills: JSON.parse(profile.skillsJson || '[]'),
      languages: JSON.parse(profile.languagesJson || '[]'),
      availability: JSON.parse(profile.availabilityJson || '{}'),
      notifications,
      latestKycSubmission,
      decisionHistory: latestSub?.decisionLogs ?? [],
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
      collegeName?: string;
      preferredArea?: string;
      availability?: Record<string, string[]>;
      homeLat?: number;
      homeLng?: number;
    },
  ) {
    if (body.dob && !isAdult18Plus(body.dob)) {
      throw new BadRequestException('Workers must be 18 years or older to register on PartShift');
    }
    if (body.workStatus !== undefined && !['STUDENT', 'JOB_SEEKER', 'GIG_FREELANCER'].includes(body.workStatus)) {
      throw new BadRequestException('Invalid workStatus');
    }
    if (body.availability !== undefined && (typeof body.availability !== 'object' || body.availability === null || Array.isArray(body.availability))) {
      throw new BadRequestException('availability must be an object');
    }
    const cleanFullName = body.fullName !== undefined ? sanitizeText(body.fullName, 'fullName', { maxLength: 120 }) : undefined;
    const cleanBio = body.bio !== undefined ? sanitizeText(body.bio, 'bio', { maxLength: 1000 }) : undefined;
    const cleanCollege = body.collegeName !== undefined ? sanitizeText(body.collegeName, 'collegeName', { maxLength: 160 }) : undefined;
    const cleanPreferredArea = body.preferredArea !== undefined ? sanitizeText(body.preferredArea, 'preferredArea', { maxLength: 120 }) : undefined;
    const cleanSkills = body.skills !== undefined ? sanitizeStringArray(body.skills, 'skills', 25, 60) : undefined;
    const cleanLanguages = body.languages !== undefined ? sanitizeStringArray(body.languages, 'languages', 15, 40) : undefined;

    if (body.homeLat !== undefined) {
      const lat = Number(body.homeLat);
      if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
        throw new BadRequestException('homeLat must be between -90 and 90');
      }
    }
    if (body.homeLng !== undefined) {
      const lng = Number(body.homeLng);
      if (!Number.isFinite(lng) || lng < -180 || lng > 180) {
        throw new BadRequestException('homeLng must be between -180 and 180');
      }
    }

    const updated = await this.prisma.workerProfile.update({
      where: { userId: user.userId },
      data: {
        ...(cleanFullName !== undefined ? { fullName: cleanFullName } : {}),
        ...(body.dob !== undefined ? { dob: sanitizeText(body.dob, 'dob', { maxLength: 32 }) } : {}),
        ...(body.workStatus !== undefined ? { workStatus: body.workStatus } : {}),
        ...(cleanSkills !== undefined ? { skillsJson: JSON.stringify(cleanSkills) } : {}),
        ...(cleanLanguages !== undefined ? { languagesJson: JSON.stringify(cleanLanguages) } : {}),
        ...(cleanBio !== undefined ? { bio: cleanBio } : {}),
        ...(cleanCollege !== undefined ? { collegeName: cleanCollege } : {}),
        ...(cleanPreferredArea !== undefined ? { preferredArea: cleanPreferredArea } : {}),
        ...(body.availability !== undefined
          ? { availabilityJson: JSON.stringify(body.availability) }
          : {}),
        ...(body.homeLat !== undefined ? { homeLat: Number(body.homeLat) } : {}),
        ...(body.homeLng !== undefined ? { homeLng: Number(body.homeLng) } : {}),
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
    if (!['AADHAAR', 'PAN'].includes(body?.docType)) {
      throw new BadRequestException('docType must be AADHAAR or PAN');
    }
    const cleanDocNumber = sanitizeText(body.docNumber, 'docNumber', { required: true, minLength: 8, maxLength: 20 })
      .replace(/\s+/g, '')
      .toUpperCase();
    if (body.docType === 'AADHAAR' && !/^\d{12}$/.test(cleanDocNumber)) {
      throw new BadRequestException('Aadhaar number must be exactly 12 digits');
    }
    if (body.docType === 'PAN' && !/^[A-Z]{5}\d{4}[A-Z]$/.test(cleanDocNumber)) {
      throw new BadRequestException('PAN must match valid 10-character format (e.g. ABCDE1234F)');
    }
    if (!body.dob) {
      throw new BadRequestException('docNumber and dob are required');
    }
    if (!isAdult18Plus(body.dob)) {
      throw new BadRequestException('Age verification failed: workers must be 18 years or older');
    }

    const frontUrl = (body.frontImageUrl || '').trim();
    const backUrl = (body.backImageUrl || '').trim();
    const selfieUrl = (body.selfieImageUrl || '').trim();
    const ownVaultPrefix = `/api/v1/storage/kyc/${user.userId}/`;
    if (process.env.NODE_ENV === 'production') {
      if (
        !frontUrl.startsWith(ownVaultPrefix) ||
        !selfieUrl.startsWith(ownVaultPrefix) ||
        (backUrl && !backUrl.startsWith(ownVaultPrefix))
      ) {
        throw new BadRequestException(
          'Upload ID front and live selfie to your encrypted KYC vault before submitting',
        );
      }
    } else if (
      (frontUrl.startsWith('/api/v1/storage/kyc/') && !frontUrl.startsWith(ownVaultPrefix)) ||
      (selfieUrl.startsWith('/api/v1/storage/kyc/') && !selfieUrl.startsWith(ownVaultPrefix)) ||
      (backUrl.startsWith('/api/v1/storage/kyc/') && !backUrl.startsWith(ownVaultPrefix))
    ) {
      throw new BadRequestException('KYC evidence URLs must belong to your own account');
    }

    const aiScore = await this.aiClient.scoreKycDocument({ docType: body.docType, dob: body.dob });
    const maskedNumber = maskDocNumber(body.docType, cleanDocNumber);
    const docHash = crypto.createHash('sha256').update(`${body.docType}:${cleanDocNumber}`).digest('hex');

    const resolvedFrontUrl = frontUrl || 'https://sandbox-storage.partshift.local/kyc/front.jpg';
    const resolvedSelfieUrl = selfieUrl || 'https://sandbox-storage.partshift.local/kyc/selfie.jpg';

    const submission = await this.prisma.kycSubmission.create({
      data: {
        userId: user.userId,
        subjectType: 'WORKER',
        docType: body.docType,
        maskedNumber,
        docHash,
        frontImageUrl: resolvedFrontUrl,
        backImageUrl: body.backImageUrl || null,
        selfieImageUrl: resolvedSelfieUrl,
        ocrPayloadJson: JSON.stringify(aiScore.ocrExtracted || {}),
        livenessScore: aiScore.livenessScore ?? 0.94,
        faceMatchScore: aiScore.faceMatchScore ?? 0.91,
        status: 'PENDING_REVIEW',
      },
      include: { decisionLogs: { orderBy: { createdAt: 'desc' } } },
    });

    await this.prisma.workerProfile.update({
      where: { userId: user.userId },
      data: { kycStatus: 'PENDING_REVIEW', dob: body.dob },
    });

    return {
      ...submission,
      evidenceStatus: VaultService.getEvidenceStatus(submission.frontImageUrl),
      decisionHistory: submission.decisionLogs,
    };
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
    const cleanLast4 = body.bankAccountLast4
      ? sanitizeText(body.bankAccountLast4, 'bankAccountLast4', { maxLength: 4 })
      : undefined;
    const cleanIfsc = body.bankIfsc
      ? sanitizeText(body.bankIfsc, 'bankIfsc', { maxLength: 11 }).toUpperCase()
      : undefined;
    if (cleanLast4 && !/^\d{4}$/.test(cleanLast4)) {
      throw new BadRequestException('bankAccountLast4 must be 4 digits');
    }
    if (cleanIfsc && !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(cleanIfsc)) {
      throw new BadRequestException('bankIfsc must match valid 11-character Indian IFSC format');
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
        ...(cleanLast4 ? { bankAccountLast4: cleanLast4 } : {}),
        ...(cleanIfsc ? { bankIfsc: cleanIfsc } : {}),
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
