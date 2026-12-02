import { Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
  WsException,
} from '@nestjs/websockets';
import { SpaceMessage } from '@prisma/client';
import { Server, Socket } from 'socket.io';
import { getJwtSecret, isPhase2Enabled } from '../auth/auth.constants';
import { JwtPayload } from '../auth/jwt.strategy';
import { PrismaService } from '../prisma/prisma.service';

interface SendSpaceMessagePayload {
  gymId?: string;
  receiverId: string;
  type?: string;
  body: string;
  metadataJson?: string;
}

@WebSocketGateway({
  namespace: '/space',
  cors: {
    origin: process.env.CORS_ORIGIN
      ? process.env.CORS_ORIGIN.split(',').map((s) => s.trim())
      : [/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/],
  },
})
export class SpaceGateway implements OnGatewayConnection {
  private readonly logger = new Logger(SpaceGateway.name);

  @WebSocketServer()
  server: Server;

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
  ) {}

  async handleConnection(client: Socket) {
    if (!isPhase2Enabled()) {
      client.disconnect(true);
      return;
    }

    try {
      const authToken =
        (client.handshake.auth?.token as string | undefined) ||
        client.handshake.headers?.authorization?.replace(/^Bearer\s+/i, '');
      if (!authToken) {
        client.disconnect(true);
        return;
      }

      const payload = await this.jwtService.verifyAsync<JwtPayload>(authToken, {
        secret: getJwtSecret(),
      });
      const user = await this.prisma.user.findUnique({
        where: { id: payload.sub },
        select: { id: true, tokenVersion: true },
      });
      if (!user || user.tokenVersion !== payload.tv) {
        client.disconnect(true);
        return;
      }

      client.data.userId = user.id;
      client.join(`user:${user.id}`);
    } catch {
      this.logger.warn('Rejected unauthenticated /space WebSocket connection');
      client.disconnect(true);
    }
  }

  emitNewMessage(saved: SpaceMessage) {
    this.server?.to(`user:${saved.receiverId}`).emit('message:new', saved);
    this.server?.to(`user:${saved.senderId}`).emit('message:ack', saved);
  }

  emitReadReceipt(updated: SpaceMessage) {
    this.server?.to(`user:${updated.senderId}`).emit('message:read', {
      id: updated.id,
      readAt: updated.readAt,
    });
  }

  @SubscribeMessage('typing')
  handleTyping(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { receiverId: string; isTyping: boolean },
  ) {
    const senderId = client.data?.userId as string | undefined;
    if (!senderId || !isPhase2Enabled()) {
      throw new WsException('Unauthorized');
    }
    this.server?.to(`user:${data.receiverId}`).emit('typing', {
      senderId,
      isTyping: Boolean(data.isTyping),
    });
  }

  @SubscribeMessage('message:send')
  async handleMessage(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: SendSpaceMessagePayload,
  ) {
    const senderId = client.data?.userId as string | undefined;
    if (!senderId || !isPhase2Enabled()) {
      throw new WsException('Unauthorized');
    }
    if (!payload?.receiverId || typeof payload.body !== 'string' || !payload.body.trim()) {
      throw new WsException('Invalid message payload');
    }

    const saved = await this.prisma.spaceMessage.create({
      data: {
        gymId: payload.gymId ?? null,
        senderId,
        receiverId: payload.receiverId,
        type: payload.type || 'TEXT',
        body: payload.body.trim().slice(0, 2000),
        metadataJson: payload.metadataJson ?? null,
      },
    });

    this.emitNewMessage(saved);
    return saved;
  }
}
