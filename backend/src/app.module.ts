import { Controller, Get, Module } from '@nestjs/common';
import { PrismaModule } from './prisma/prisma.module';
import { AuthController } from './modules/auth/auth.controller';
import { WorkersController } from './modules/workers/workers.controller';
import { BusinessesController } from './modules/businesses/businesses.controller';
import { ShiftsController } from './modules/shifts/shifts.controller';
import { AttendanceController } from './modules/attendance/attendance.controller';
import { PaymentsController } from './modules/payments/payments.controller';
import { WebhooksController } from './modules/payments/webhooks.controller';
import { SettlementService } from './modules/payments/settlement.service';
import { AdminController } from './modules/admin/admin.controller';
import { StorageController } from './modules/storage/storage.controller';
import { SchedulerService } from './modules/scheduler/scheduler.service';
import { AiClientService } from './integrations/ai-client.service';
import { AdaptersService } from './integrations/adapters.service';
import { RealtimeGateway } from './realtime/realtime.gateway';

@Controller('health')
export class HealthController {
  @Get()
  health() {
    return { status: 'ok', service: 'partshift-backend', timestamp: new Date().toISOString() };
  }
}

@Module({
  imports: [PrismaModule],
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
  ],
  providers: [AiClientService, AdaptersService, RealtimeGateway, SchedulerService, SettlementService],
})
export class AppModule {}
