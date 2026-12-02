import {
  ConnectedSocket,
  MessageBody,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';

@WebSocketGateway({
  cors: { origin: '*' },
})
export class RealtimeGateway {
  @WebSocketServer()
  server: Server;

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
