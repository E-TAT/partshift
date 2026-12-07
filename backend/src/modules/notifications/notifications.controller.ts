import {
  BadRequestException,
  Body,
  Controller,
  Get,
  NotFoundException,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { AuthUser, CurrentUser, JwtAuthGuard, Roles } from '../../common/auth.guard';

@Controller('notifications')
@UseGuards(JwtAuthGuard)
export class NotificationsController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  @Roles('WORKER', 'BUSINESS', 'ADMIN')
  async listNotifications(@CurrentUser() user: AuthUser) {
    const notifications = await this.prisma.notification.findMany({
      where: { userId: user.userId },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    const unreadCount = notifications.filter((n) => !n.readAt).length;
    return { notifications, unreadCount };
  }

  @Patch(':id/read')
  @Roles('WORKER', 'BUSINESS', 'ADMIN')
  async markRead(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    const notif = await this.prisma.notification.findUnique({ where: { id } });
    if (!notif || notif.userId !== user.userId) {
      throw new NotFoundException('Notification not found');
    }
    return this.prisma.notification.update({
      where: { id },
      data: { readAt: notif.readAt || new Date() },
    });
  }
}

@Controller('users')
@UseGuards(JwtAuthGuard)
export class UsersController {
  constructor(private readonly prisma: PrismaService) {}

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
