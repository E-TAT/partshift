import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { v4 as uuid } from 'uuid';
import { PrismaService } from '../../prisma/prisma.service';
import { AdaptersService } from '../../integrations/adapters.service';
import { RealtimeGateway } from '../../realtime/realtime.gateway';
import { QueueService } from './queue.service';

const SCHEDULER_LEASE_NAME = 'partshift-scheduler-cycle';

@Injectable()
export class SchedulerService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(SchedulerService.name);
  private timer: NodeJS.Timeout | null = null;
  private readonly intervalMs = 60 * 1000;

  constructor(
    private prisma: PrismaService,
    private adapters: AdaptersService,
    private realtime: RealtimeGateway,
    private queueService: QueueService,
  ) {}

  private startLocalTimer() {
    if (this.timer) return;
    this.timer = setInterval(() => {
      this.runCycle().catch((err) => {
        this.logger.warn(`Scheduler cycle error: ${(err as Error).message}`);
      });
    }, this.intervalMs);
  }

  private stopLocalTimer() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  async onModuleInit() {
    if (process.env.NODE_ENV === 'test') {
      return;
    }

    const usingBullMq = await this.queueService.startSchedulerQueue(
      this.intervalMs,
      () => this.runCycle(),
      'partshift-scheduler',
      {
        onRedisUnavailable: () => this.startLocalTimer(),
        onRedisRecovered: () => this.stopLocalTimer(),
      },
    );

    if (!usingBullMq) {
      this.startLocalTimer();
    }
  }

  onModuleDestroy() {
    this.stopLocalTimer();
  }

  private async tryAcquireLease(holderId: string, now: Date): Promise<boolean> {
    const lockedUntil = new Date(now.getTime() + 55_000);

    try {
      await this.prisma.schedulerLease.create({
        data: {
          name: SCHEDULER_LEASE_NAME,
          holderId,
          lockedUntil,
        },
      });
      return true;
    } catch (err) {
      if (!(err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002')) {
        throw err;
      }
    }

    const claimed = await this.prisma.schedulerLease.updateMany({
      where: {
        name: SCHEDULER_LEASE_NAME,
        lockedUntil: { lt: now },
      },
      data: {
        holderId,
        lockedUntil,
      },
    });
    return claimed.count === 1;
  }

  private async releaseLease(holderId: string) {
    await this.prisma.schedulerLease
      .updateMany({
        where: {
          name: SCHEDULER_LEASE_NAME,
          holderId,
        },
        data: {
          lockedUntil: new Date(0),
        },
      })
      .catch(() => undefined);
  }

  async runCycle(now = new Date()) {
    const holderId = uuid();
    const acquired = await this.tryAcquireLease(holderId, now);
    if (!acquired) {
      return {
        ok: true,
        skipped: true,
        reason: 'lease_held_by_another_worker',
        remindersSent: 0,
        noShowsFlagged: 0,
        checkedAt: now.toISOString(),
      };
    }

    try {
      if (process.env.DATABASE_URL?.startsWith('postgres')) {
        return await this.prisma.$transaction(async (tx) => {
          const lockRows = await tx.$queryRaw<Array<{ acquired: boolean }>>`
            SELECT pg_try_advisory_xact_lock(948271) AS acquired
          `;
          if (lockRows[0] && !lockRows[0].acquired) {
            return {
              ok: true,
              skipped: true,
              reason: 'pg_advisory_lock_held',
              remindersSent: 0,
              noShowsFlagged: 0,
              checkedAt: now.toISOString(),
            };
          }
          return this.executeCycleBody(now);
        });
      }

      return await this.executeCycleBody(now);
    } finally {
      await this.releaseLease(holderId);
    }
  }

  private async executeCycleBody(now: Date) {
    let remindersSent = 0;
    let noShowsFlagged = 0;

    // 1. T-24h and T-2h lock-in reminders for SHORTLISTED / CONFIRMED applications
    const upcomingApps = await this.prisma.shiftApplication.findMany({
      where: {
        status: { in: ['SHORTLISTED', 'CONFIRMED'] },
        shift: { startAt: { gt: now }, status: { in: ['OPEN', 'FILLED'] } },
      },
      include: { shift: true, worker: true },
    });

    for (const app of upcomingApps) {
      const hoursUntil = (app.shift.startAt.getTime() - now.getTime()) / (1000 * 3600);
      const windowTag = hoursUntil <= 2.5 ? 'T2H' : hoursUntil <= 24.5 ? 'T24H' : null;
      if (!windowTag) continue;

      const reminderKey = `${app.id}:${windowTag}`;
      const existing = await this.prisma.notification.findFirst({
        where: {
          userId: app.worker.userId,
          metaJson: { contains: `"reminderKey":"${reminderKey}"` },
        },
      });
      if (existing) continue;

      try {
        await this.adapters.notifyUser(
          app.worker.userId,
          'WHATSAPP',
          `Shift Reminder (${windowTag === 'T2H' ? 'Starts in < 2 hrs' : 'Tomorrow'})`,
          `Confirm lock-in for "${app.shift.title}" starting at ${app.shift.startAt.toISOString()}.`,
          { reminderKey, shiftId: app.shiftId },
        );
        remindersSent++;
      } catch {
        // Isolate notification failure
      }

      try {
        this.realtime.emitWorkerEvent(app.workerId, 'shift_reminder', {
          shiftId: app.shiftId,
          windowTag,
        });
      } catch {
        // Ignore realtime errors
      }
    }

    // 2. Auto-flag NO_SHOW when startAt + 45m has passed without check-in (atomic conditional claim)
    const graceCutoff = new Date(now.getTime() - 45 * 60 * 1000);
    const missedApps = await this.prisma.shiftApplication.findMany({
      where: {
        status: { in: ['CONFIRMED', 'EN_ROUTE'] },
        shift: { startAt: { lt: graceCutoff }, status: { in: ['OPEN', 'FILLED', 'IN_PROGRESS'] } },
        attendance: null,
      },
      include: { shift: true, worker: true },
    });

    for (const app of missedApps) {
      const flagged = await this.prisma.$transaction(async (tx) => {
        const claimed = await tx.shiftApplication.updateMany({
          where: {
            id: app.id,
            status: { in: ['CONFIRMED', 'EN_ROUTE'] },
          },
          data: { status: 'NO_SHOW' },
        });
        if (claimed.count === 0) return false;

        await tx.workerProfile.update({
          where: { id: app.workerId },
          data: {
            strikesCount: { increment: 1 },
            reliabilityScore: Math.max(30, app.worker.reliabilityScore - 10),
          },
        });
        return true;
      });

      if (flagged) {
        try {
          this.realtime.emitShiftUpdate(app.shiftId, 'no_show_alert', {
            applicationId: app.id,
            workerName: app.worker.fullName,
          });
          this.realtime.emitBusinessEvent(app.shift.businessId, 'no_show_alert', {
            shiftId: app.shiftId,
            workerName: app.worker.fullName,
          });
        } catch {
          // Ignore realtime errors
        }
        noShowsFlagged++;
      }
    }

    return { ok: true, remindersSent, noShowsFlagged, checkedAt: now.toISOString() };
  }
}
