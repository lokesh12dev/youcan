import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  ChannelConnectionState,
  MessagingChannelType,
  MessagingEngineType,
  MessagingProviderMode,
} from '@prisma/client';
import * as crypto from 'crypto';
import { isInstagramLiveEnabled, isOpenWaLiveEnabled } from '../../auth/auth.constants';
import { PrismaService } from '../../prisma/prisma.service';
import { OwnerAuditService } from '../audit/owner-audit.service';
import { resolveEffectiveBranchFilter } from '../finance/finance.helpers';
import { FutureInstagramProviderStub } from '../messaging/future-provider.stub';
import { MetaInstagramProviderAdapter } from '../messaging/meta-instagram-provider.adapter';
import { MockMessagingProvider } from '../messaging/mock-messaging.provider';
import { OpenWaProviderAdapter } from '../messaging/openwa-provider.adapter';
import { OwnerResolvedContext } from '../rbac/owner-rbac.decorator';
import {
  CreateChannelAccountDto,
  SetEmergencyPauseDto,
  UpdateChannelAccountDto,
  UpdateOrgCommPolicyDto,
} from './communication.dto';
import { maskPhoneNumber } from './communication-lifecycle.util';

@Injectable()
export class CommunicationChannelsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: OwnerAuditService,
    private readonly mockProvider: MockMessagingProvider,
    private readonly openWaProvider: OpenWaProviderAdapter,
    private readonly igStub: FutureInstagramProviderStub,
    private readonly igProvider: MetaInstagramProviderAdapter,
  ) {}

  async getOrgPolicyReadOnly(organizationId: string) {
    const existing = await this.prisma.orgCommunicationPolicy.findUnique({
      where: { organizationId },
    });
    return (
      existing ?? {
        id: null,
        organizationId,
        globalPauseActive: false,
        pauseReason: null,
        pausedAt: null,
        pausedByUserId: null,
        quietHoursEnabled: true,
        quietHoursStart: '21:00',
        quietHoursEnd: '09:00',
        defaultTimezone: 'Asia/Kolkata',
        maxAttemptsPerMessage: 3,
        webhookHmacKeyRef: null,
      }
    );
  }

  async ensureOrgPolicy(organizationId: string) {
    return this.prisma.orgCommunicationPolicy.upsert({
      where: { organizationId },
      create: {
        organizationId,
        globalPauseActive: false,
        quietHoursEnabled: true,
        quietHoursStart: '21:00',
        quietHoursEnd: '09:00',
        defaultTimezone: 'Asia/Kolkata',
        maxAttemptsPerMessage: 3,
      },
      update: {},
    });
  }

  async ensureDefaultMockAccount(organizationId: string, actorUserId?: string) {
    const count = await this.prisma.channelAccount.count({
      where: { organizationId, isActive: true },
    });
    if (count > 0) return;

    const resolvedActorId =
      actorUserId ||
      (
        await this.prisma.orgMembership.findFirst({
          where: { organizationId, isActive: true },
          select: { userId: true },
          orderBy: { createdAt: 'asc' },
        })
      )?.userId;
    if (!resolvedActorId) return;

    const firstBranch = await this.prisma.branch.findFirst({
      where: { organizationId },
      orderBy: { createdAt: 'asc' },
    });

    const created = await this.prisma.channelAccount.create({
      data: {
        organizationId,
        channelType: 'WHATSAPP_OPENWA',
        providerMode: 'MOCK',
        engine: 'MOCK',
        displayName: 'Primary WhatsApp Mock Desk',
        maskedPhoneNumber: '91****0000',
        identityJid: '919000000000@c.us',
        isSimulated: true,
        providerSessionId: `mock-default-${organizationId.slice(-6)}`,
        connectionState: 'CONNECTED',
        outgoingPaused: false,
        isDefaultForOrg: true,
        isActive: true,
        capabilitiesJson: JSON.stringify(this.mockProvider.getCapabilities('MOCK')),
        createdByUserId: resolvedActorId,
      },
    });
    if (firstBranch) {
      await this.prisma.channelBranchAssignment.create({
        data: {
          organizationId,
          channelAccountId: created.id,
          branchId: firstBranch.id,
          isDefault: true,
        },
      });
    }
    return created;
  }

  /**
   * Strictly READ-ONLY diagnostics endpoint: zero database mutations on GET /channels (Pre-Flight 5.5).
   */
  async listChannelsAndDiagnostics(
    organizationId: string,
    ownerCtx?: OwnerResolvedContext,
  ) {
    const [policy, accounts, gatewayHealth, recentHealthEvents] = await Promise.all([
      this.getOrgPolicyReadOnly(organizationId),
      this.prisma.channelAccount.findMany({
        where: {
          organizationId,
          ...(ownerCtx && !ownerCtx.hasAllBranchAccess
            ? {
                branchAssignments: {
                  some: { branchId: { in: ownerCtx.allowedBranchIds } },
                },
              }
            : {}),
        },
        include: {
          branchAssignments: {
            include: { branch: { select: { id: true, code: true, name: true } } },
          },
          providerAuthorization: {
            select: {
              id: true,
              provider: true,
              loginMode: true,
              instagramAccountId: true,
              accountUsername: true,
              accountType: true,
              grantedScopesJson: true,
              permissionsHealth: true,
              tokenKeyVersion: true,
              tokenExpiresAt: true,
              lastRefreshedAt: true,
              revokedAt: true,
              webhookSubscribed: true,
              webhookLastVerifiedAt: true,
              humanAgentAuthorized: true,
              isSimulated: true,
            },
          },
          _count: {
            select: {
              conversations: true,
              outboundJobs: { where: { status: { in: ['PENDING', 'FAILED', 'UNKNOWN_REVIEW'] } } },
            },
          },
        },
        orderBy: [{ isDefaultForOrg: 'desc' }, { createdAt: 'asc' }],
      }),
      this.openWaProvider.probeHealth(),
      this.prisma.channelHealthEvent.findMany({
        where: { organizationId },
        orderBy: { createdAt: 'desc' },
        take: 30,
      }),
    ]);

    return {
      policy,
      runtimeFlags: {
        openWaLiveEnabled: isOpenWaLiveEnabled(),
        instagramLiveEnabled: isInstagramLiveEnabled(),
      },
      metaConfig: this.igProvider.getMetaConfigStatus(),
      gatewayHealth,
      capabilityMatrix: {
        MOCK: this.mockProvider.getCapabilities('MOCK'),
        WWJS: this.openWaProvider.getCapabilities('WWJS'),
        BAILEYS: this.openWaProvider.getCapabilities('BAILEYS'),
        INSTAGRAM_META: this.igProvider.getCapabilities('MOCK'),
        INSTAGRAM_MATRIX: this.igProvider.getInstagramCapabilityMatrix(),
        INSTAGRAM_PHASE7_STUB: this.igStub.getCapabilities('MOCK'),
      },
      accounts: accounts.map((a) => ({
        ...a,
        webhookSecretHash: a.webhookSecretHash ? '<CONFIGURED_REDACTED>' : null,
      })),
      recentHealthEvents,
    };
  }

  async updateOrgPolicy(
    organizationId: string,
    actorUserId: string,
    dto: UpdateOrgCommPolicyDto,
  ) {
    await this.ensureOrgPolicy(organizationId);
    const updated = await this.prisma.orgCommunicationPolicy.update({
      where: { organizationId },
      data: {
        ...(dto.quietHoursEnabled !== undefined
          ? { quietHoursEnabled: dto.quietHoursEnabled }
          : {}),
        ...(dto.quietHoursStart !== undefined
          ? { quietHoursStart: dto.quietHoursStart }
          : {}),
        ...(dto.quietHoursEnd !== undefined
          ? { quietHoursEnd: dto.quietHoursEnd }
          : {}),
        ...(dto.maxAttemptsPerMessage !== undefined
          ? { maxAttemptsPerMessage: dto.maxAttemptsPerMessage }
          : {}),
        ...(dto.webhookHmacKeyRef !== undefined
          ? { webhookHmacKeyRef: dto.webhookHmacKeyRef.trim() }
          : {}),
        updatedByUserId: actorUserId,
      },
    });
    await this.auditService.record({
      organizationId,
      actorUserId,
      action: 'COMM_POLICY_UPDATED',
      resourceType: 'ORG_COMM_POLICY',
      resourceId: updated.id,
      metadata: {
        quietHoursEnabled: updated.quietHoursEnabled,
        quietHoursStart: updated.quietHoursStart,
        quietHoursEnd: updated.quietHoursEnd,
      },
    });
    return updated;
  }

  async setGlobalEmergencyPause(
    organizationId: string,
    actorUserId: string,
    dto: SetEmergencyPauseDto,
  ) {
    await this.ensureOrgPolicy(organizationId);
    const updated = await this.prisma.orgCommunicationPolicy.update({
      where: { organizationId },
      data: {
        globalPauseActive: dto.paused,
        pauseReason: dto.paused
          ? dto.reason?.trim() || 'Emergency pause activated by owner'
          : null,
        pausedAt: dto.paused ? new Date() : null,
        pausedByUserId: dto.paused ? actorUserId : null,
        updatedByUserId: actorUserId,
      },
    });

    await this.auditService.record({
      organizationId,
      actorUserId,
      action: dto.paused ? 'COMM_GLOBAL_PAUSE_ENABLED' : 'COMM_GLOBAL_PAUSE_RESUMED',
      resourceType: 'ORG_COMM_POLICY',
      resourceId: updated.id,
      metadata: { paused: dto.paused, reason: updated.pauseReason },
    });
    return updated;
  }

  async createChannelAccount(
    organizationId: string,
    actorUserId: string,
    dto: CreateChannelAccountDto,
  ) {
    if (dto.channelType === 'INSTAGRAM_META' || dto.providerMode === 'META_GRAPH') {
      throw new ConflictException(
        'Direct Instagram Graph channel creation is blocked: use the verified Meta OAuth handshake (/instagram/oauth/start -> callback) or /instagram/simulator.',
      );
    }

    const branches = await this.prisma.branch.findMany({
      where: { organizationId, id: { in: dto.branchIds } },
      select: { id: true },
    });
    if (branches.length !== dto.branchIds.length) {
      throw new NotFoundException('One or more assigned branches do not belong to this organization.');
    }

    const providerSessionId =
      dto.providerSessionId?.trim() ||
      `forge-${organizationId.slice(-5)}-${crypto.randomBytes(3).toString('hex')}`;

    const initialState: ChannelConnectionState =
      dto.providerMode === 'MOCK'
        ? 'CONNECTED'
        : isOpenWaLiveEnabled()
          ? 'DISCONNECTED'
          : 'DISABLED_BY_POLICY';

    const capabilities =
      dto.providerMode === 'MOCK'
        ? this.mockProvider.getCapabilities('MOCK')
        : this.openWaProvider.getCapabilities(dto.engine);

    const created = await this.prisma.$transaction(async (tx) => {
      if (dto.isDefaultForOrg) {
        await tx.channelAccount.updateMany({
          where: { organizationId, isDefaultForOrg: true },
          data: { isDefaultForOrg: false },
        });
      }

      const acc = await tx.channelAccount.create({
        data: {
          organizationId,
          channelType: dto.channelType,
          providerMode: dto.providerMode,
          engine: dto.engine,
          displayName: dto.displayName.trim(),
          maskedPhoneNumber: dto.maskedPhoneNumber
            ? maskPhoneNumber(dto.maskedPhoneNumber) ?? dto.maskedPhoneNumber.trim()
            : null,
          providerSessionId,
          connectionState: initialState,
          outgoingPaused: dto.outgoingPaused ?? false,
          isDefaultForOrg: dto.isDefaultForOrg ?? false,
          isActive: true,
          capabilitiesJson: JSON.stringify(capabilities),
          createdByUserId: actorUserId,
        },
      });

      for (const bId of dto.branchIds) {
        await tx.channelBranchAssignment.create({
          data: {
            organizationId,
            channelAccountId: acc.id,
            branchId: bId,
            isDefault: Boolean(dto.isDefaultForOrg),
          },
        });
      }

      await tx.channelHealthEvent.create({
        data: {
          organizationId,
          channelAccountId: acc.id,
          state: initialState,
          eventKind: 'STATE_CHANGE',
          detail: `Channel configured (${dto.providerMode}/${dto.engine}). Live flag=${isOpenWaLiveEnabled()}.`,
        },
      });
      return acc;
    });

    await this.auditService.record({
      organizationId,
      actorUserId,
      action: 'COMM_CHANNEL_CREATED',
      resourceType: 'CHANNEL_ACCOUNT',
      resourceId: created.id,
      metadata: {
        providerMode: created.providerMode,
        engine: created.engine,
        state: created.connectionState,
        branches: dto.branchIds.length,
      },
    });
    return created;
  }

  async updateChannelAccount(
    organizationId: string,
    actorUserId: string,
    accountId: string,
    dto: UpdateChannelAccountDto,
  ) {
    const existing = await this.prisma.channelAccount.findFirst({
      where: { id: accountId, organizationId },
    });
    if (!existing) throw new NotFoundException('Channel account not found.');

    if (dto.branchIds) {
      const branches = await this.prisma.branch.findMany({
        where: { organizationId, id: { in: dto.branchIds } },
        select: { id: true },
      });
      if (branches.length !== dto.branchIds.length) {
        throw new BadRequestException('Invalid branch assignment for organization.');
      }
    }

    const nextEngine = dto.engine ?? existing.engine;
    const nextMode = dto.providerMode ?? existing.providerMode;
    const updated = await this.prisma.$transaction(async (tx) => {
      if (dto.branchIds) {
        await tx.channelBranchAssignment.deleteMany({
          where: { channelAccountId: existing.id, organizationId },
        });
        for (const bId of dto.branchIds) {
          await tx.channelBranchAssignment.create({
            data: { organizationId, channelAccountId: existing.id, branchId: bId },
          });
        }
      }
      const caps =
        nextMode === 'MOCK'
          ? this.mockProvider.getCapabilities('MOCK')
          : this.openWaProvider.getCapabilities(nextEngine);

      return tx.channelAccount.update({
        where: { id: existing.id },
        data: {
          ...(dto.displayName !== undefined ? { displayName: dto.displayName.trim() } : {}),
          ...(dto.engine !== undefined ? { engine: dto.engine } : {}),
          ...(dto.providerMode !== undefined ? { providerMode: dto.providerMode } : {}),
          ...(dto.outgoingPaused !== undefined ? { outgoingPaused: dto.outgoingPaused } : {}),
          ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
          capabilitiesJson: JSON.stringify(caps),
        },
        include: {
          branchAssignments: {
            include: { branch: { select: { id: true, code: true, name: true } } },
          },
        },
      });
    });

    await this.auditService.record({
      organizationId,
      actorUserId,
      action: 'COMM_CHANNEL_UPDATED',
      resourceType: 'CHANNEL_ACCOUNT',
      resourceId: updated.id,
      metadata: { outgoingPaused: updated.outgoingPaused, engine: updated.engine },
    });
    return updated;
  }

  async connectOrRefreshSession(
    organizationId: string,
    actorUserId: string,
    accountId: string,
    action: 'CONNECT' | 'REFRESH' | 'RECONNECT' | 'DISCONNECT' | 'QR',
  ) {
    const account = await this.prisma.channelAccount.findFirst({
      where: { id: accountId, organizationId },
    });
    if (!account) throw new NotFoundException('Channel account not found.');

    if (account.providerMode === 'MOCK') {
      if (action === 'QR') {
        const qr = await this.mockProvider.getSessionQr(account.providerSessionId || account.id);
        return { account, qr, liveEnabled: false };
      }
      const nextState: ChannelConnectionState =
        action === 'DISCONNECT' ? 'DISCONNECTED' : 'CONNECTED';
      const updated = await this.prisma.channelAccount.update({
        where: { id: account.id },
        data: {
          connectionState: nextState,
          ...(nextState === 'CONNECTED' ? { lastConnectedAt: new Date(), lastErrorText: null } : {}),
        },
      });
      await this.prisma.channelHealthEvent.create({
        data: {
          organizationId,
          channelAccountId: account.id,
          state: nextState,
          eventKind: 'SESSION_ACTION',
          detail: `Mock provider session ${action} -> ${nextState}.`,
        },
      });
      return { account: updated, liveEnabled: false };
    }

    // OpenWA live path — strictly protected by ENABLE_OPENWA_LIVE=true
    if (!isOpenWaLiveEnabled()) {
      const updated = await this.prisma.channelAccount.update({
        where: { id: account.id },
        data: {
          connectionState: 'DISABLED_BY_POLICY',
          lastErrorText: 'ENABLE_OPENWA_LIVE=false prevents live WhatsApp linking.',
        },
      });
      await this.auditService.record({
        organizationId,
        actorUserId,
        action: `COMM_SESSION_${action}_BLOCKED_FLAG`,
        resourceType: 'CHANNEL_ACCOUNT',
        resourceId: account.id,
      });
      return {
        account: updated,
        liveEnabled: false,
        blockedByPolicy: true,
        detail: 'Live WhatsApp session linking is disabled while ENABLE_OPENWA_LIVE=false.',
      };
    }

    if (action === 'QR') {
      const qr = await this.openWaProvider.getSessionQr(account.providerSessionId || account.id);
      return { account, qr, liveEnabled: true };
    }

    let result;
    const sessionId = account.providerSessionId || account.id;
    if (action === 'CONNECT' || action === 'RECONNECT') {
      result = await this.openWaProvider.startSession(sessionId);
      if (result.httpStatus === 404) {
        result = await this.openWaProvider.createSession({ name: sessionId });
        if (result.ok && result.sessionId) {
          result = await this.openWaProvider.startSession(result.sessionId);
        }
      }
    } else if (action === 'DISCONNECT') {
      result = await this.openWaProvider.stopSession(sessionId);
    } else {
      result = await this.openWaProvider.getSessionStatus(sessionId);
    }

    const mappedState = this.mapProviderStatus(result.providerState, result.restriction);
    const updated = await this.prisma.channelAccount.update({
      where: { id: account.id },
      data: {
        providerSessionId: result.sessionId ?? account.providerSessionId,
        connectionState: mappedState,
        maskedPhoneNumber: result.phone
          ? maskPhoneNumber(result.phone)
          : account.maskedPhoneNumber,
        lastErrorText: result.lastError ?? (result.ok ? null : result.detail),
        ...(mappedState === 'CONNECTED' ? { lastConnectedAt: new Date() } : {}),
      },
    });
    await this.prisma.channelHealthEvent.create({
      data: {
        organizationId,
        channelAccountId: account.id,
        state: mappedState,
        eventKind: 'SESSION_ACTION',
        detail: result.detail,
      },
    });
    await this.auditService.record({
      organizationId,
      actorUserId,
      action: `COMM_SESSION_${action}`,
      resourceType: 'CHANNEL_ACCOUNT',
      resourceId: account.id,
      metadata: { state: mappedState },
    });
    return { account: updated, liveEnabled: true, result };
  }

  mapProviderStatus(
    providerState: string,
    restriction?: Record<string, unknown> | null,
  ): ChannelConnectionState {
    if (restriction) return 'RESTRICTED';
    const norm = (providerState || '').toLowerCase();
    if (norm === 'ready') return 'CONNECTED';
    if (norm === 'qr_ready' || norm === 'authenticating') return 'WAITING_FOR_AUTH';
    if (norm === 'initializing') return 'CONNECTING';
    if (norm === 'action_required') return 'TOKEN_EXPIRED';
    if (norm === 'failed') return 'ERROR';
    if (norm === 'disconnected') return 'DISCONNECTED';
    return 'DISCONNECTED';
  }

  /**
   * Resolves the authorized ChannelAccount for an organization + optional branch without crossing orgs.
   */
  async resolveAuthorizedChannel(
    organizationId: string,
    params: {
      channelAccountId?: string;
      branchId?: string;
      ownerCtx?: OwnerResolvedContext;
    },
  ) {
    if (params.ownerCtx && params.branchId) {
      resolveEffectiveBranchFilter(params.ownerCtx, params.branchId, true);
    }

    if (params.channelAccountId) {
      const explicit = await this.prisma.channelAccount.findFirst({
        where: { id: params.channelAccountId, organizationId, isActive: true },
        include: { branchAssignments: true },
      });
      if (!explicit) {
        throw new NotFoundException('Channel account not found in this organization.');
      }
      if (
        params.branchId &&
        explicit.branchAssignments.length > 0 &&
        !explicit.branchAssignments.some((b) => b.branchId === params.branchId)
      ) {
        throw new ConflictException(
          `Channel "${explicit.displayName}" is not assigned to the target branch.`,
        );
      }
      return explicit;
    }

    if (params.branchId) {
      const byBranch = await this.prisma.channelAccount.findFirst({
        where: {
          organizationId,
          isActive: true,
          branchAssignments: { some: { branchId: params.branchId } },
        },
        orderBy: [{ isDefaultForOrg: 'desc' }, { createdAt: 'asc' }],
        include: { branchAssignments: true },
      });
      if (byBranch) return byBranch;
    }

    const orgDefault = await this.prisma.channelAccount.findFirst({
      where: { organizationId, isActive: true },
      orderBy: [{ isDefaultForOrg: 'desc' }, { createdAt: 'asc' }],
      include: { branchAssignments: true },
    });
    if (!orgDefault) {
      throw new NotFoundException('No active communication channel account configured.');
    }
    return orgDefault;
  }

  /**
   * Resolves the HMAC secret for OpenWA webhook signature verification strictly from env/config.
   */
  resolveWebhookSecretForAccount(accountId: string, orgPolicyKeyRef?: string | null): string {
    const specificKey = `OPENWA_WEBHOOK_SECRET_${accountId}`;
    if (process.env[specificKey]) return process.env[specificKey]!.trim();
    if (orgPolicyKeyRef && process.env[orgPolicyKeyRef]) {
      return process.env[orgPolicyKeyRef]!.trim();
    }
    return (process.env.OPENWA_WEBHOOK_SECRET || '').trim();
  }
}
