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
import { findCoachingMembership, SPACE_MESSAGE_TYPES } from './coaching-access';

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
      client.data.tokenVersion = user.tokenVersion;
      client.data.expiresAt = payload.exp;
      client.join(`user:${user.id}`);
    } catch {
      this.logger.warn('Rejected unauthenticated /space WebSocket connection');
      client.disconnect(true);
    }
  }

  emitNewMessage(saved: SpaceMessage) {
    void this.emitToSessions(saved.receiverId, 'message:new', saved);
    void this.emitToSessions(saved.senderId, 'message:ack', saved);
  }

  emitReadReceipt(updated: SpaceMessage) {
    void this.emitToSessions(updated.senderId, 'message:read', {
      id: updated.id,
      readAt: updated.readAt,
    });
  }

  emitReaction(updated: SpaceMessage) {
    void this.emitToSessions(updated.senderId, 'message:reaction', {
      id: updated.id,
      reactionsJson: updated.reactionsJson,
    });
    void this.emitToSessions(updated.receiverId, 'message:reaction', {
      id: updated.id,
      reactionsJson: updated.reactionsJson,
    });
  }

  @SubscribeMessage('typing')
  async handleTyping(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { receiverId: string; isTyping: boolean; gymId?: string },
  ) {
    const senderId = await this.requireSession(client);
    if (typeof data?.receiverId !== 'string' || typeof data.isTyping !== 'boolean' ||
        (data.gymId !== undefined && typeof data.gymId !== 'string')) {
      throw new WsException('Invalid typing payload');
    }
    const assignment = await findCoachingMembership(this.prisma, senderId, data.receiverId, data.gymId);
    if (!assignment) throw new WsException('No matching active coaching assignment.');
    await this.emitToSessions(data.receiverId, 'typing', {
      senderId,
      gymId: assignment.gymId,
      isTyping: data.isTyping,
    });
  }

  @SubscribeMessage('message:send')
  async handleMessage(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: SendSpaceMessagePayload,
  ) {
    const senderId = await this.requireSession(client);
    if (typeof payload?.receiverId !== 'string' ||
        typeof payload.body !== 'string' || !payload.body.trim() || payload.body.length > 2000 ||
        (payload.gymId !== undefined && typeof payload.gymId !== 'string') ||
        (payload.type !== undefined && !SPACE_MESSAGE_TYPES.includes(payload.type)) ||
        (payload.metadataJson !== undefined &&
          (typeof payload.metadataJson !== 'string' || payload.metadataJson.length > 4000))) {
      throw new WsException('Invalid message payload');
    }
    const assignment = await findCoachingMembership(this.prisma, senderId, payload.receiverId, payload.gymId);
    if (!assignment) throw new WsException('No matching active coaching assignment.');

    const saved = await this.prisma.spaceMessage.create({
      data: {
        gymId: assignment.gymId,
        senderId,
        receiverId: payload.receiverId,
        type: payload.type || 'TEXT',
        body: payload.body.trim(),
        metadataJson: payload.metadataJson ?? null,
      },
    });

    this.emitNewMessage(saved);
    return saved;
  }

  private async requireSession(client: Socket): Promise<string> {
    const { userId, tokenVersion, expiresAt } = client.data;
    if (typeof userId !== 'string' || !isPhase2Enabled() ||
        typeof expiresAt !== 'number' || expiresAt <= Date.now() / 1000) {
      throw new WsException('Unauthorized');
    }
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { tokenVersion: true },
    });
    if (!user || user.tokenVersion !== tokenVersion) {
      throw new WsException('Unauthorized');
    }
    return userId;
  }

  private async emitToSessions(userId: string, event: string, data: unknown) {
    if (!this.server || !isPhase2Enabled()) return;
    try {
      const sockets = await this.server.in(`user:${userId}`).fetchSockets();
      if (sockets.length === 0) return;
      const user = await this.prisma.user.findUnique({
        where: { id: userId },
        select: { tokenVersion: true },
      });
      for (const socket of sockets) {
        const { tokenVersion, expiresAt } = socket.data;
        if (user && user.tokenVersion === tokenVersion &&
            typeof expiresAt === 'number' && expiresAt > Date.now() / 1000) {
          socket.emit(event, data);
        } else {
          socket.disconnect();
        }
      }
    } catch {
      this.logger.warn('Could not deliver a private coaching event over WebSocket');
    }
  }
}
