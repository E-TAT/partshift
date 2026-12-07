import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import * as jwt from 'jsonwebtoken';
import { Server, Socket } from 'socket.io';
import { AuthUser, JWT_SECRET } from '../common/auth.guard';
import { PrismaService } from '../prisma/prisma.service';

function getAllowedWsOrigins(): string[] {
  return (process.env.WEB_ORIGINS || 'http://localhost:3000,http://127.0.0.1:3000')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
}

@WebSocketGateway({
  cors: {
    origin: (origin: string | undefined, callback: (err: Error | null, allow?: boolean) => void) => {
      if (process.env.NODE_ENV !== 'production') {
        callback(null, true);
        return;
      }
      const allowed = getAllowedWsOrigins();
      if (!origin || allowed.includes(origin)) {
        callback(null, true);
      } else {
        callback(new Error(`WebSocket origin ${origin} not allowed`), false);
      }
    },
    credentials: true,
  },
})
export class RealtimeGateway implements OnGatewayConnection {
  @WebSocketServer()
  server: Server;

  constructor(private readonly prisma: PrismaService) {}

  async handleConnection(client: Socket) {
    const authToken = client.handshake.auth?.token as string | undefined;
    const authHeader = client.handshake.headers?.authorization as string | undefined;
    const bearerToken =
      authHeader && authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : undefined;
    const cookieHeader = client.handshake.headers?.cookie || '';
    const cookieMatch = cookieHeader.match(/(?:^|;\s*)ps_access=([^;]+)/);
    const token =
      authToken || bearerToken || (cookieMatch ? decodeURIComponent(cookieMatch[1]) : undefined);

    if (!token) {
      client.disconnect(true);
      return;
    }

    try {
      const user = jwt.verify(token, JWT_SECRET) as AuthUser;
      if (!user?.userId) {
        client.disconnect(true);
        return;
      }

      if (user.sessionId) {
        const session = await this.prisma.session.findUnique({
          where: { id: user.sessionId },
          include: { user: { select: { status: true } } },
        });
        if (
          !session ||
          session.userId !== user.userId ||
          session.expiresAt.getTime() < Date.now() ||
          session.user.status !== 'ACTIVE'
        ) {
          client.disconnect(true);
          return;
        }
      } else {
        const dbUser = await this.prisma.user.findUnique({
          where: { id: user.userId },
          select: { status: true },
        });
        if (!dbUser || dbUser.status !== 'ACTIVE') {
          client.disconnect(true);
          return;
        }
      }

      client.data.user = user;
      await client.join(`user:${user.userId}`);
    } catch {
      client.disconnect(true);
    }
  }

  @SubscribeMessage('join_room')
  async handleJoinRoom(@ConnectedSocket() client: Socket, @MessageBody() data: { room: string }) {
    const user = client.data.user as AuthUser | undefined;
    if (!user) {
      return { error: 'Unauthorized' };
    }

    if (user.sessionId) {
      const session = await this.prisma.session.findUnique({
        where: { id: user.sessionId },
        include: { user: { select: { status: true } } },
      });
      if (
        !session ||
        session.userId !== user.userId ||
        session.expiresAt.getTime() <= Date.now() ||
        session.user.status !== 'ACTIVE'
      ) {
        client.disconnect(true);
        return { error: 'Unauthorized' };
      }
    } else {
      const dbUser = await this.prisma.user.findUnique({
        where: { id: user.userId },
        select: { status: true },
      });
      if (!dbUser || dbUser.status !== 'ACTIVE') {
        client.disconnect(true);
        return { error: 'Unauthorized' };
      }
    }

    const room = (data?.room || '').trim();
    if (!room) {
      return { error: 'room required' };
    }

    const [prefix, targetId] = room.split(':', 2);
    if (!prefix || !targetId) {
      return { error: 'Forbidden' };
    }

    let authorized = false;

    if (prefix === 'user') {
      authorized = user.userId === targetId;
    } else if (prefix === 'worker') {
      if (user.role === 'ADMIN') {
        authorized = true;
      } else {
        const worker = await this.prisma.workerProfile.findUnique({
          where: { id: targetId },
          select: { userId: true },
        });
        authorized = Boolean(worker && worker.userId === user.userId);
      }
    } else if (prefix === 'business') {
      if (user.role === 'ADMIN') {
        authorized = true;
      } else {
        const biz = await this.prisma.businessProfile.findUnique({
          where: { id: targetId },
          select: { userId: true },
        });
        authorized = Boolean(biz && biz.userId === user.userId);
      }
    } else if (prefix === 'shift') {
      if (user.role === 'ADMIN') {
        authorized = true;
      } else if (user.role === 'BUSINESS') {
        const shift = await this.prisma.shift.findUnique({
          where: { id: targetId },
          include: { business: { select: { userId: true } } },
        });
        authorized = Boolean(shift && shift.business.userId === user.userId);
      } else if (user.role === 'WORKER') {
        const worker = await this.prisma.workerProfile.findUnique({
          where: { userId: user.userId },
          select: { id: true },
        });
        if (worker) {
          const app = await this.prisma.shiftApplication.findUnique({
            where: { shiftId_workerId: { shiftId: targetId, workerId: worker.id } },
            select: { id: true },
          });
          authorized = Boolean(app);
        }
      }
    }

    if (!authorized) {
      return { error: 'Forbidden' };
    }

    await client.join(room);
    return { joined: room };
  }

  emitShiftUpdate(shiftId: string, event: string, payload: unknown) {
    this.server?.to(`shift:${shiftId}`).emit(event, payload);
  }

  emitWorkerEvent(workerId: string, event: string, payload: unknown) {
    this.server?.to(`worker:${workerId}`).emit(event, payload);
  }

  emitBusinessEvent(businessId: string, event: string, payload: unknown) {
    this.server?.to(`business:${businessId}`).emit(event, payload);
  }
}
