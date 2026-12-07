import { ConflictException, Injectable } from '@nestjs/common';
import { v4 as uuid } from 'uuid';
import { PrismaService } from '../../prisma/prisma.service';

export function maskPhoneNumber(phone: string): string {
  const clean = phone.trim();
  if (clean.length <= 4) return '••••';
  const last4 = clean.slice(-4);
  if (clean.startsWith('+91') && clean.length >= 10) {
    return `+91 ••••• •${last4}`;
  }
  const prefix = clean.slice(0, Math.min(3, clean.length - 4));
  return `${prefix}${'•'.repeat(Math.max(2, clean.length - prefix.length - 4))}${last4}`;
}

@Injectable()
export class AccountDeletionService {
  constructor(private readonly prisma: PrismaService) {}

  async requestDeletion(params: {
    userId?: string | null;
    phone: string;
    role?: string | null;
    source: 'IN_APP' | 'WEB_PLAY_FORM';
    reason?: string | null;
  }) {
    const cleanPhone = params.phone.trim();
    const user = params.userId
      ? await this.prisma.user.findUnique({
          where: { id: params.userId },
          include: { workerProfile: true, businessProfile: true },
        })
      : await this.prisma.user.findUnique({
          where: { phone: cleanPhone },
          include: { workerProfile: true, businessProfile: true },
        });

    const targetUserId = user?.id || params.userId || null;
    const targetRole = user?.role || params.role || null;

    // Check active / unsettled shift & payout blockers for both worker and business roles
    const blockers: Array<{ type: string; id: string; detail: string }> = [];

    if (user?.workerProfile) {
      const activeApps = await this.prisma.shiftApplication.findMany({
        where: {
          workerId: user.workerProfile.id,
          status: { in: ['CONFIRMED', 'EN_ROUTE', 'CHECKED_IN', 'CHECKED_OUT', 'APPROVED'] },
          shift: { status: { notIn: ['SETTLED', 'CANCELLED', 'BLOCKED'] } },
        },
        include: { shift: { select: { id: true, title: true, status: true } } },
        take: 10,
      });
      for (const app of activeApps) {
        blockers.push({
          type: 'WORKER_ACTIVE_SHIFT',
          id: app.shiftId,
          detail: `${app.shift.title} (${app.status})`,
        });
      }

      const pendingTransfers = await this.prisma.payoutTransfer.findMany({
        where: { workerId: user.workerProfile.id, status: 'PENDING' },
        take: 10,
      });
      for (const trf of pendingTransfers) {
        blockers.push({
          type: 'WORKER_PENDING_PAYOUT',
          id: trf.id,
          detail: `Pending payout transfer of ₹${trf.amountInr}`,
        });
      }
    }

    if (user?.businessProfile) {
      const activeBizShifts = await this.prisma.shift.findMany({
        where: {
          businessId: user.businessProfile.id,
          status: { in: ['OPEN', 'FILLED', 'IN_PROGRESS', 'COMPLETED_PENDING_APPROVAL'] },
        },
        select: { id: true, title: true, status: true },
        take: 10,
      });
      for (const shift of activeBizShifts) {
        blockers.push({
          type: 'BUSINESS_ACTIVE_SHIFT',
          id: shift.id,
          detail: `${shift.title} (${shift.status})`,
        });
      }

      const pendingBizPayments = await this.prisma.payment.findMany({
        where: {
          businessId: user.businessProfile.id,
          OR: [
            { status: 'PENDING' },
            { payoutTransfers: { some: { status: 'PENDING' } } },
          ],
        },
        select: { id: true, invoiceNumber: true, status: true },
        take: 10,
      });
      for (const pay of pendingBizPayments) {
        blockers.push({
          type: 'BUSINESS_PENDING_SETTLEMENT',
          id: pay.id,
          detail: `Invoice ${pay.invoiceNumber} has pending settlement/transfer`,
        });
      }
    }

    if (blockers.length > 0) {
      throw new ConflictException({
        statusCode: 409,
        code: 'BLOCKED_PENDING_SETTLEMENT',
        status: 'BLOCKED_PENDING_SETTLEMENT',
        message:
          'You have active shifts or unsettled payouts. Complete or cancel active shifts and wait for pending transfers to settle before deleting your account.',
        blockers,
      });
    }

    // Idempotent check for existing active SCHEDULED deletion request
    const existing = await this.prisma.deletionRequest.findFirst({
      where: {
        status: 'SCHEDULED',
        OR: [
          ...(targetUserId ? [{ userId: targetUserId }] : []),
          { phone: cleanPhone },
        ],
      },
      orderBy: { requestedAt: 'desc' },
    });

    if (existing) {
      if (targetUserId) {
        await this.prisma.session.deleteMany({ where: { userId: targetUserId } });
      }
      return {
        ok: true,
        idempotentReplay: true,
        referenceCode: existing.referenceCode,
        status: existing.status,
        scheduledFor: existing.scheduledFor,
        message: 'Account deletion is already scheduled. All active sessions have been revoked.',
      };
    }

    const scheduledFor = new Date(Date.now() + 30 * 24 * 3600 * 1000);
    const referenceCode = `PS-DEL-${uuid().replace(/-/g, '').slice(0, 8).toUpperCase()}`;

    const record = await this.prisma.deletionRequest.create({
      data: {
        userId: targetUserId,
        phone: cleanPhone,
        role: targetRole,
        source: params.source,
        reason: params.reason?.trim() || null,
        status: 'SCHEDULED',
        referenceCode,
        scheduledFor,
      },
    });

    if (targetUserId) {
      await this.prisma.session.deleteMany({ where: { userId: targetUserId } });
    }

    return {
      ok: true,
      idempotentReplay: false,
      referenceCode: record.referenceCode,
      status: record.status,
      scheduledFor: record.scheduledFor,
      message:
        'Your account deletion request has been scheduled for 30 days from today and all active sessions have been signed out.',
    };
  }
}
