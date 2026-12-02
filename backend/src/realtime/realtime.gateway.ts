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

@WebSocketGateway({
  cors: { origin: true, credentials: true },
})
export class RealtimeGateway implements OnGatewayConnection {
  @WebSocketServer()
  server: Server;

  handleConnection(client: Socket) {
    const authToken = client.handshake.auth?.token as string | undefined;
    const cookieHeader = client.handshake.headers?.cookie || '';
    const cookieMatch = cookieHeader.match(/(?:^|;\s*)ps_access=([^;]+)/);
    const token = authToken || (cookieMatch ? decodeURIComponent(cookieMatch[1]) : undefined);

    if (token) {
      try {
        const user = jwt.verify(token, JWT_SECRET) as AuthUser;
        client.data.user = user;
        client.join(`user:${user.userId}`);
      } catch {
        // Unauthenticated socket still allowed in dev unless strict WS auth is enabled
      }
    }
  }

  @SubscribeMessage('join_room')
  handleJoinRoom(@ConnectedSocket() client: Socket, @MessageBody() data: { room: string }) {
    if (data?.room) {
      client.join(data.room);
      return { joined: data.room };
    }
    return { error: 'room required' };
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
