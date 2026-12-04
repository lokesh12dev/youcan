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
import { Server, Socket } from 'socket.io';
import { getJwtSecret, isOwnerConsoleEnabled } from '../../auth/auth.constants';
import { JwtPayload } from '../../auth/jwt.strategy';
import { PrismaService } from '../../prisma/prisma.service';
import { OwnerAccessService } from '../rbac/owner-access.service';

export interface CommsRealtimeEnvelope {
  id: string;
  organizationId: string;
  eventType:
    | 'inbox:message'
    | 'inbox:ack'
    | 'inbox:conversation'
    | 'channel:status'
    | 'workflow:execution';
  payload: Record<string, unknown>;
  occurredAt: string;
}

/**
 * Isolated real-time gateway strictly for Owner Business Inbox & Communication events.
 * Private Member-Trainer coaching `/space` gateway remains untouched and completely separate.
 */
@WebSocketGateway({
  namespace: '/owner-comms',
  cors: {
    origin: process.env.CORS_ORIGIN
      ? process.env.CORS_ORIGIN.split(',').map((s) => s.trim())
      : [/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/],
  },
})
export class CommunicationGateway implements OnGatewayConnection {
  private readonly logger = new Logger(CommunicationGateway.name);
  private readonly recentEventsByOrg = new Map<string, CommsRealtimeEnvelope[]>();

  @WebSocketServer()
  server: Server;

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly accessService: OwnerAccessService,
  ) {}

  async handleConnection(client: Socket) {
    if (!isOwnerConsoleEnabled()) {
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
    } catch {
      this.logger.warn('Rejected unauthenticated /owner-comms WebSocket client');
      client.disconnect(true);
    }
  }

  @SubscribeMessage('subscribe:org')
  async handleSubscribeOrg(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { organizationId: string },
  ) {
    const userId = client.data?.userId as string | undefined;
    const organizationId = data?.organizationId?.trim();
    if (!userId || !organizationId || !isOwnerConsoleEnabled()) {
      throw new WsException('Unauthorized');
    }

    try {
      await this.accessService.resolveAccess({
        userId,
        organizationId,
        requiredPermissions: ['INBOX_READ'],
        actionLabel: 'WS /owner-comms subscribe',
        resourceType: 'BUSINESS_INBOX',
        resourceId: organizationId,
      });
    } catch {
      throw new WsException('Forbidden');
    }

    client.join(`org:${organizationId}:comms`);
    return { subscribed: true, organizationId };
  }

  publishEvent(
    organizationId: string,
    eventType: CommsRealtimeEnvelope['eventType'],
    payload: Record<string, unknown>,
  ) {
    const env: CommsRealtimeEnvelope = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      organizationId,
      eventType,
      payload,
      occurredAt: new Date().toISOString(),
    };
    const arr = this.recentEventsByOrg.get(organizationId) ?? [];
    arr.push(env);
    if (arr.length > 200) arr.shift();
    this.recentEventsByOrg.set(organizationId, arr);

    this.server?.to(`org:${organizationId}:comms`).emit(eventType, env);
  }

  getEventsSince(organizationId: string, sinceIso?: string): CommsRealtimeEnvelope[] {
    const all = this.recentEventsByOrg.get(organizationId) ?? [];
    if (!sinceIso) return all.slice(-50);
    const sinceMs = new Date(sinceIso).getTime();
    if (Number.isNaN(sinceMs)) return all.slice(-50);
    return all.filter((e) => new Date(e.occurredAt).getTime() > sinceMs);
  }
}
