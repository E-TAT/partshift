import { Controller, Get, Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { PrismaModule } from './prisma/prisma.module';
import { PrismaService } from './prisma/prisma.service';
import { AuthController } from './modules/auth/auth.controller';
import { AccountDeletionService } from './modules/auth/account-deletion.service';
import {
  RedisThrottlerModule,
  RedisThrottlerStorage,
} from './common/redis-throttler.storage';
import { WorkersController } from './modules/workers/workers.controller';
import { BusinessesController } from './modules/businesses/businesses.controller';
import { ShiftsController } from './modules/shifts/shifts.controller';
import { AttendanceController } from './modules/attendance/attendance.controller';
import { PaymentsController } from './modules/payments/payments.controller';
import { WebhooksController } from './modules/payments/webhooks.controller';
import { SettlementService } from './modules/payments/settlement.service';
import { AdminController } from './modules/admin/admin.controller';
import { StorageController } from './modules/storage/storage.controller';
import { PublicController } from './modules/public/public.controller';
import {
  NotificationsController,
  UsersController,
} from './modules/notifications/notifications.controller';
import { QueueService } from './modules/scheduler/queue.service';
import { SchedulerService } from './modules/scheduler/scheduler.service';
import { AiClientService } from './integrations/ai-client.service';
import { AdaptersService } from './integrations/adapters.service';
import { RealtimeGateway } from './realtime/realtime.gateway';

@Controller('health')
export class HealthController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly queueService: QueueService,
  ) {}

  @Get()
  health() {
    return { status: 'ok', service: 'partshift-backend', timestamp: new Date().toISOString() };
  }

  @Get('ready')
  async ready() {
    let db = 'connected';
    try {
      await this.prisma.$queryRaw`SELECT 1`;
    } catch {
      db = 'error';
    }

    if (process.env.NODE_ENV === 'production') {
      return {
        status: db === 'connected' ? 'ok' : 'degraded',
        service: 'partshift-backend',
        db,
        timestamp: new Date().toISOString(),
      };
    }

    return {
      status: db === 'connected' ? 'ok' : 'degraded',
      service: 'partshift-backend',
      db,
      aiServiceUrl: process.env.AI_SERVICE_URL || 'http://localhost:8000',
      redisMode: this.queueService.getMode(),
      storageProvider: process.env.STORAGE_PROVIDER || 'local_disk',
      otpProvider: process.env.OTP_PROVIDER || 'sandbox',
      timestamp: new Date().toISOString(),
    };
  }
}

@Module({
  imports: [
    PrismaModule,
    RedisThrottlerModule,
    ThrottlerModule.forRootAsync({
      imports: [RedisThrottlerModule],
      inject: [RedisThrottlerStorage],
      useFactory: (storage: RedisThrottlerStorage) => ({
        storage,
        throttlers: [
          {
            ttl: 60000,
            limit: 120,
            skipIf: () => process.env.NODE_ENV === 'test',
          },
        ],
      }),
    }),
  ],
  controllers: [
    HealthController,
    AuthController,
    WorkersController,
    BusinessesController,
    ShiftsController,
    AttendanceController,
    PaymentsController,
    WebhooksController,
    AdminController,
    StorageController,
    PublicController,
    NotificationsController,
    UsersController,
  ],
  providers: [
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
    AccountDeletionService,
    AiClientService,
    AdaptersService,
    RealtimeGateway,
    QueueService,
    SchedulerService,
    SettlementService,
  ],
})
export class AppModule {}
