import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  NotFoundException,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { AuthUser, CurrentUser, JwtAuthGuard, Roles } from '../../common/auth.guard';
import {
  generateAttendanceToken,
  haversineDistanceMeters,
  verifyAttendanceProof,
} from '../../common/geo.util';
import { RealtimeGateway } from '../../realtime/realtime.gateway';

@Controller('attendance')
@UseGuards(JwtAuthGuard)
export class AttendanceController {
  constructor(
    private prisma: PrismaService,
    private realtime: RealtimeGateway,
  ) {}

  private parseAndCheckGeofence(
    rawLat: unknown,
    rawLng: unknown,
    venueLat: number,
    venueLng: number,
    radiusM: number,
  ): { lat: number; lng: number; distanceM: number } {
    const lat = Number(rawLat);
    const lng = Number(rawLng);
    if (!Number.isFinite(lat) || lat < -90 || lat > 90 || !Number.isFinite(lng) || lng < -180 || lng > 180) {
      throw new BadRequestException('Valid GPS coordinates (lat, lng) are required');
    }
    const distanceM = haversineDistanceMeters(lat, lng, venueLat, venueLng);
    if (!Number.isFinite(distanceM) || distanceM > radiusM) {
      throw new BadRequestException(
        `Outside venue geofence (${distanceM}m away; must be within ${radiusM}m)`,
      );
    }
    return { lat, lng, distanceM };
  }

  @Get('shifts/:shiftId/token')
  @Roles('BUSINESS', 'ADMIN')
  async getDynamicToken(@CurrentUser() user: AuthUser, @Param('shiftId') shiftId: string) {
    const shift = await this.prisma.shift.findUnique({
      where: { id: shiftId },
      include: { business: true, venue: true },
    });
    if (!shift) throw new NotFoundException('Shift not found');
    if (user.role === 'BUSINESS' && shift.business.userId !== user.userId) {
      throw new ForbiddenException('Not your shift');
    }
    const token = generateAttendanceToken(shift.id, shift.venueId);
    return {
      shiftId: shift.id,
      venueName: shift.venue.name,
      geofenceRadiusM: shift.venue.geofenceRadiusM,
      ...token,
    };
  }

  @Post('check-in')
  @Roles('WORKER')
  async checkIn(
    @CurrentUser() user: AuthUser,
    @Body()
    body: {
      shiftId: string;
      lat: number;
      lng: number;
      isMockLocation?: boolean;
      method: 'QR' | 'OTP';
      proof: string;
    },
  ) {
    if (body.isMockLocation) {
      throw new ForbiddenException('Mock GPS location detected. Disable mock location to check in.');
    }

    const worker = await this.prisma.workerProfile.findUnique({ where: { userId: user.userId } });
    if (!worker) throw new NotFoundException('Worker not found');

    const app = await this.prisma.shiftApplication.findUnique({
      where: { shiftId_workerId: { shiftId: body.shiftId, workerId: worker.id } },
      include: { shift: { include: { venue: true } } },
    });
    if (!app || !['CONFIRMED', 'EN_ROUTE'].includes(app.status)) {
      throw new BadRequestException('Only confirmed workers can check in');
    }

    const { lat, lng, distanceM } = this.parseAndCheckGeofence(
      body.lat,
      body.lng,
      app.shift.venue.lat,
      app.shift.venue.lng,
      app.shift.venue.geofenceRadiusM,
    );

    const validProof = verifyAttendanceProof(
      app.shiftId,
      app.shift.venueId,
      body.method,
      body.proof,
    );
    if (!validProof) {
      throw new BadRequestException('Invalid or expired QR / 4-digit OTP from manager');
    }

    const attendance = await this.prisma.attendanceLog.upsert({
      where: { applicationId: app.id },
      update: {
        checkInAt: new Date(),
        checkInLat: lat,
        checkInLng: lng,
        checkInDistanceM: distanceM,
        checkInMethod: body.method,
      },
      create: {
        applicationId: app.id,
        checkInAt: new Date(),
        checkInLat: lat,
        checkInLng: lng,
        checkInDistanceM: distanceM,
        checkInMethod: body.method,
      },
    });

    await this.prisma.shiftApplication.update({
      where: { id: app.id },
      data: { status: 'CHECKED_IN' },
    });
    await this.prisma.shift.update({
      where: { id: app.shiftId },
      data: { status: 'IN_PROGRESS' },
    });

    this.realtime.emitShiftUpdate(app.shiftId, 'worker_checked_in', {
      applicationId: app.id,
      workerName: worker.fullName,
      distanceM,
    });

    return { ok: true, distanceM, attendance };
  }

  @Post('check-out')
  @Roles('WORKER')
  async checkOut(
    @CurrentUser() user: AuthUser,
    @Body()
    body: {
      shiftId: string;
      lat: number;
      lng: number;
      isMockLocation?: boolean;
      method: 'QR' | 'OTP';
      proof: string;
    },
  ) {
    if (body.isMockLocation) {
      throw new ForbiddenException('Mock GPS location detected');
    }
    const worker = await this.prisma.workerProfile.findUnique({ where: { userId: user.userId } });
    if (!worker) throw new NotFoundException('Worker not found');

    const app = await this.prisma.shiftApplication.findUnique({
      where: { shiftId_workerId: { shiftId: body.shiftId, workerId: worker.id } },
      include: { shift: { include: { venue: true } }, attendance: true },
    });
    if (!app || app.status !== 'CHECKED_IN' || !app.attendance?.checkInAt) {
      throw new BadRequestException('Worker must be checked in before checking out');
    }

    const { lat, lng, distanceM } = this.parseAndCheckGeofence(
      body.lat,
      body.lng,
      app.shift.venue.lat,
      app.shift.venue.lng,
      app.shift.venue.geofenceRadiusM,
    );

    const validProof = verifyAttendanceProof(
      app.shiftId,
      app.shift.venueId,
      body.method,
      body.proof,
    );
    if (!validProof) {
      throw new BadRequestException('Invalid or expired QR / OTP');
    }

    const now = new Date();
    const scheduledMin = Math.max(
      60,
      Math.round((app.shift.endAt.getTime() - app.shift.startAt.getTime()) / 60000),
    );
    const workedMin = Math.max(1, Math.round((now.getTime() - app.attendance.checkInAt.getTime()) / 60000));
    const overtimeMinutes = Math.max(0, workedMin - scheduledMin);

    const attendance = await this.prisma.attendanceLog.update({
      where: { applicationId: app.id },
      data: {
        checkOutAt: now,
        checkOutLat: lat,
        checkOutLng: lng,
        checkOutDistanceM: distanceM,
        overtimeMinutes,
        approvedMinutes: Math.max(scheduledMin, workedMin),
      },
    });

    await this.prisma.shiftApplication.update({
      where: { id: app.id },
      data: { status: 'CHECKED_OUT' },
    });

    this.realtime.emitShiftUpdate(app.shiftId, 'worker_checked_out', {
      applicationId: app.id,
      workerName: worker.fullName,
      workedMin,
    });

    return { ok: true, workedMin, attendance };
  }

  @Post(':applicationId/approve')
  @Roles('BUSINESS', 'ADMIN')
  async approveHours(
    @CurrentUser() user: AuthUser,
    @Param('applicationId') applicationId: string,
    @Body() body: { approvedMinutes?: number; overtimeMinutes?: number; overtimeReason?: string },
  ) {
    const app = await this.prisma.shiftApplication.findUnique({
      where: { id: applicationId },
      include: { shift: { include: { business: true } }, attendance: true },
    });
    if (!app) throw new NotFoundException('Application not found');
    if (user.role === 'BUSINESS' && app.shift.business.userId !== user.userId) {
      throw new ForbiddenException('Not authorized for this shift');
    }
    if (!['CONFIRMED', 'EN_ROUTE', 'CHECKED_IN', 'CHECKED_OUT', 'APPROVED'].includes(app.status)) {
      throw new BadRequestException(`Cannot approve hours for application in status ${app.status}`);
    }

    const scheduledMin = Math.max(
      60,
      Math.round((app.shift.endAt.getTime() - app.shift.startAt.getTime()) / 60000),
    );
    const rawApproved =
      body.approvedMinutes !== undefined
        ? Number(body.approvedMinutes)
        : (app.attendance?.approvedMinutes ?? scheduledMin);
    if (!Number.isFinite(rawApproved) || rawApproved < 1 || rawApproved > 1440) {
      throw new BadRequestException('approvedMinutes must be between 1 and 1440');
    }
    const rawOvertime =
      body.overtimeMinutes !== undefined
        ? Number(body.overtimeMinutes)
        : (app.attendance?.overtimeMinutes ?? 0);
    if (!Number.isFinite(rawOvertime) || rawOvertime < 0 || rawOvertime > 720) {
      throw new BadRequestException('overtimeMinutes must be between 0 and 720');
    }
    const finalMinutes = Math.round(rawApproved);
    const finalOvertime = Math.round(rawOvertime);

    const attendance = await this.prisma.attendanceLog.upsert({
      where: { applicationId: app.id },
      update: {
        approvedMinutes: finalMinutes,
        overtimeMinutes: finalOvertime,
        overtimeReason: body.overtimeReason || null,
        approvedBy: user.userId,
        approvedAt: new Date(),
      },
      create: {
        applicationId: app.id,
        approvedMinutes: finalMinutes,
        overtimeMinutes: finalOvertime,
        overtimeReason: body.overtimeReason || null,
        approvedBy: user.userId,
        approvedAt: new Date(),
      },
    });

    await this.prisma.shiftApplication.update({
      where: { id: app.id },
      data: { status: 'APPROVED' },
    });

    this.realtime.emitShiftUpdate(app.shiftId, 'attendance_approved', {
      applicationId: app.id,
      approvedMinutes: finalMinutes,
    });

    return { ok: true, attendance };
  }
}
