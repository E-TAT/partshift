import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { AdaptersService } from '../../integrations/adapters.service';
import { RealtimeGateway } from '../../realtime/realtime.gateway';
import { QueueService } from './queue.service';

@Injectable()
export class SchedulerService implements OnModuleInit, OnModuleDestroy {
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private prisma: PrismaService,
    private adapters: AdaptersService,
    private realtime: RealtimeGateway,
    private queueService: QueueService,
  ) {}

  async onModuleInit() {
    if (process.env.NODE_ENV === 'test') {
      return;
    }

    const intervalMs = 60 * 1000;
    const usingBullMq = await this.queueService.startSchedulerQueue(
      intervalMs,
      () => this.runCycle(),
      'partshift-scheduler',
    );

    if (!usingBullMq) {
      this.timer = setInterval(() => {
        this.runCycle().catch(() => undefined);
      }, intervalMs);
    }
  }

  onModuleDestroy() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  async runCycle(now = new Date()) {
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

      const existing = await this.prisma.notification.findFirst({
        where: {
          userId: app.worker.userId,
          metaJson: { contains: `"reminderKey":"${app.id}:${windowTag}"` },
        },
      });
      if (existing) continue;

      await this.adapters.notifyUser(
        app.worker.userId,
        'WHATSAPP',
        `Shift Reminder (${windowTag === 'T2H' ? 'Starts in < 2 hrs' : 'Tomorrow'})`,
        `Confirm lock-in for "${app.shift.title}" starting at ${app.shift.startAt.toISOString()}.`,
        { reminderKey: `${app.id}:${windowTag}`, shiftId: app.shiftId },
      );
      this.realtime.emitWorkerEvent(app.workerId, 'shift_reminder', {
        shiftId: app.shiftId,
        windowTag,
      });
      remindersSent++;
    }

    // 2. Auto-flag NO_SHOW when startAt + 45m has passed without check-in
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
      await this.prisma.shiftApplication.update({
        where: { id: app.id },
        data: { status: 'NO_SHOW' },
      });
      await this.prisma.workerProfile.update({
        where: { id: app.workerId },
        data: {
          strikesCount: { increment: 1 },
          reliabilityScore: Math.max(30, app.worker.reliabilityScore - 10),
        },
      });
      this.realtime.emitShiftUpdate(app.shiftId, 'no_show_alert', {
        applicationId: app.id,
        workerName: app.worker.fullName,
      });
      this.realtime.emitBusinessEvent(app.shift.businessId, 'no_show_alert', {
        shiftId: app.shiftId,
        workerName: app.worker.fullName,
      });
      noShowsFlagged++;
    }

    return { ok: true, remindersSent, noShowsFlagged, checkedAt: now.toISOString() };
  }
}
