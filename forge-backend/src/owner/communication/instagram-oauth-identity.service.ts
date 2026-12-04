import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ChannelAccount, ChannelConnectionState, ConsentScopeType, OAuthAuthorizationAttempt } from '@prisma/client';
import * as crypto from 'crypto';
import { isInstagramLiveEnabled } from '../../auth/auth.constants';
import { PrismaService } from '../../prisma/prisma.service';
import { OwnerAuditService } from '../audit/owner-audit.service';
import { BillingService } from '../finance/billing.service';
import { resolveEffectiveBranchFilter } from '../finance/finance.helpers';
import { CrmQuotesConversionService } from '../crm/crm-quotes-conversion.service';
import { InstagramTokenCryptoService } from '../messaging/instagram-token-crypto.service';
import { MetaInstagramProviderAdapter } from '../messaging/meta-instagram-provider.adapter';
import { OwnerResolvedContext } from '../rbac/owner-rbac.decorator';
import { CommunicationConsentService } from './communication-consent.service';
import { CommunicationGateway } from './communication.gateway';

const ALLOWED_MINIMAL_IG_SCOPES = new Set([
  'instagram_business_basic',
  'instagram_business_manage_messages',
]);

type InstagramOAuthCallbackInput = {
  state: string;
  code?: string;
  redirectUri?: string;
  branchIds?: string[];
  simulatedProfile?: {
    instagramAccountId: string;
    username: string;
    displayName?: string;
    accountType?: 'BUSINESS' | 'CREATOR';
    humanAgentAuthorized?: boolean;
  };
};

@Injectable()
export class InstagramOAuthIdentityService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: OwnerAuditService,
    private readonly cryptoSvc: InstagramTokenCryptoService,
    private readonly igProvider: MetaInstagramProviderAdapter,
    private readonly consentService: CommunicationConsentService,
    private readonly billingService: BillingService,
    private readonly quotesService: CrmQuotesConversionService,
    private readonly gateway: CommunicationGateway,
  ) {}

  // ---------- 1. OAUTH AUTHORIZATION, SIMULATED ACCOUNT & TOKEN LIFECYCLE ----------

  async startOAuthAuthorization(
    organizationId: string,
    actorUserId: string,
    dto: {
      branchIds: string[];
      loginMode?: 'INSTAGRAM_LOGIN' | 'FACEBOOK_LOGIN';
      requestedScopes?: string[];
      redirectUri?: string;
    },
  ) {
    const branches = await this.prisma.branch.findMany({
      where: { organizationId, id: { in: dto.branchIds } },
      select: { id: true },
    });
    if (branches.length === 0 || branches.length !== dto.branchIds.length) {
      throw new NotFoundException('Valid organization branch assignment is required.');
    }

    const scopes =
      dto.requestedScopes && dto.requestedScopes.length > 0
        ? dto.requestedScopes
        : ['instagram_business_basic', 'instagram_business_manage_messages'];

    for (const sc of scopes) {
      if (!ALLOWED_MINIMAL_IG_SCOPES.has(sc)) {
        throw new ForbiddenException(
          `Disallowed Instagram OAuth scope "${sc}" blocked under minimal-permission Phase 7 policy. Only instagram_business_basic & instagram_business_manage_messages are approved.`,
        );
      }
    }

    const loginMode = dto.loginMode ?? 'INSTAGRAM_LOGIN';
    const configuredRedirect =
      dto.redirectUri?.trim() ||
      (process.env.META_INSTAGRAM_REDIRECT_URI || '').trim() ||
      'https://localhost:3046/owner/inbox?ig_oauth=callback';

    // Strict redirect URI check if META_INSTAGRAM_REDIRECT_URI is pinned
    const pinnedRedirect = (process.env.META_INSTAGRAM_REDIRECT_URI || '').trim();
    if (pinnedRedirect && dto.redirectUri && dto.redirectUri.trim() !== pinnedRedirect) {
      throw new ForbiddenException(
        'OAuth redirectUri mismatch against configured META_INSTAGRAM_REDIRECT_URI.',
      );
    }

    const stateToken = crypto.randomBytes(32).toString('hex');
    const stateTokenHash = this.cryptoSvc.hashToken(stateToken);
    const { codeVerifier, codeChallenge } = this.cryptoSvc.generatePkcePair();
    const pkceVerifierEnc = this.cryptoSvc.encryptSecret(codeVerifier);
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

    const attempt = await this.prisma.oAuthAuthorizationAttempt.create({
      data: {
        organizationId,
        initiatedByUserId: actorUserId,
        branchId: dto.branchIds[0],
        provider: 'META_INSTAGRAM',
        loginMode,
        stateTokenHash,
        pkceVerifierEnc,
        redirectUri: configuredRedirect,
        requestedScopesJson: JSON.stringify(scopes),
        expiresAt,
        status: 'PENDING',
      },
    });

    const built = this.igProvider.buildOAuthAuthorizeUrl({
      state: stateToken,
      codeChallenge,
      redirectUri: configuredRedirect,
      loginMode,
      scopes,
    });

    await this.auditService.record({
      organizationId,
      branchId: dto.branchIds[0],
      actorUserId,
      action: 'IG_OAUTH_STATE_ISSUED',
      resourceType: 'OAUTH_ATTEMPT',
      resourceId: attempt.id,
      metadata: { loginMode, scopesCount: scopes.length, simulatedOnly: built.simulatedOnly },
    });

    return {
      attemptId: attempt.id,
      state: stateToken,
      authorizeUrl: built.authorizeUrl,
      redirectUri: configuredRedirect,
      loginMode,
      requestedScopes: scopes,
      expiresAt: expiresAt.toISOString(),
      missingEnvVars: built.missingEnvVars,
      simulatedOnly: built.simulatedOnly,
      liveEnabled: isInstagramLiveEnabled(),
    };
  }

  async completeOAuthCallback(
    organizationId: string,
    actorUserId: string,
    dto: InstagramOAuthCallbackInput,
    scope?: OwnerResolvedContext,
  ) {
    const stateHash = this.cryptoSvc.hashToken((dto.state || '').trim());
    const attempt = await this.prisma.oAuthAuthorizationAttempt.findUnique({
      where: { stateTokenHash: stateHash },
    });

    if (!attempt || attempt.organizationId !== organizationId) {
      throw new ForbiddenException('Invalid or cross-organization OAuth state.');
    }
    if (attempt.initiatedByUserId !== actorUserId) {
      throw new ForbiddenException('OAuth state does not belong to the initiating authenticated user.');
    }
    if (attempt.consumedAt || attempt.status !== 'PENDING') {
      throw new ConflictException('OAuth state already consumed (replay rejected).');
    }
    if (attempt.expiresAt.getTime() <= Date.now()) {
      await this.prisma.oAuthAuthorizationAttempt.update({
        where: { id: attempt.id },
        data: { status: 'EXPIRED', failureReason: 'State expired before callback.' },
      });
      throw new UnauthorizedException('OAuth authorization state expired. Restart authorization.');
    }
    if (dto.redirectUri && dto.redirectUri.trim() !== attempt.redirectUri) {
      throw new ForbiddenException('OAuth callback redirectUri mismatch.');
    }

    if (!dto.simulatedProfile && !dto.code) {
      throw new BadRequestException('Either live OAuth code or simulatedProfile is required.');
    }
    if (!dto.simulatedProfile && !isInstagramLiveEnabled()) {
      throw new ForbiddenException('Live Instagram authorization is disabled.');
    }
    if (!attempt.branchId || (dto.branchIds && (
      dto.branchIds.length !== 1 || dto.branchIds[0] !== attempt.branchId
    ))) {
      throw new ForbiddenException('OAuth callback must retain its original branch assignment.');
    }
    if (scope) resolveEffectiveBranchFilter(scope, attempt.branchId, false);

    const now = new Date();
    const claim = await this.prisma.oAuthAuthorizationAttempt.updateMany({
      where: { id: attempt.id, status: 'PENDING', consumedAt: null, expiresAt: { gt: now } },
      data: { status: 'PROCESSING', consumedAt: now },
    });
    if (claim.count !== 1) throw new ConflictException('OAuth state already consumed or expired.');
    try {
      return await this.completeClaimedOAuth(
        organizationId, actorUserId, { ...attempt, branchId: attempt.branchId }, dto,
      );
    } catch (error) {
      await this.prisma.oAuthAuthorizationAttempt.updateMany({
        where: { id: attempt.id, status: 'PROCESSING' },
        data: { status: 'REJECTED', failureReason: 'OAuth authorization could not be completed.' },
      });
      throw error;
    }
  }

  private async completeClaimedOAuth(
    organizationId: string,
    actorUserId: string,
    attempt: OAuthAuthorizationAttempt & { branchId: string },
    dto: InstagramOAuthCallbackInput,
  ) {
    const isSim = Boolean(dto.simulatedProfile);
    let instagramAccountId = '';
    let accountUsername = '';
    let displayName = '';
    let accountType = 'BUSINESS';
    let profilePictureUrl: string | undefined;
    let grantedScopes = JSON.parse(attempt.requestedScopesJson) as string[];
    let plainAccessToken = '';
    let expiresAt: Date | null = null;

    if (dto.simulatedProfile) {
      instagramAccountId = dto.simulatedProfile.instagramAccountId.trim();
      accountUsername = dto.simulatedProfile.username.replace(/^@/, '').trim().toLowerCase();
      displayName = dto.simulatedProfile.displayName?.trim() || `@${accountUsername} (IG Sim)`;
      accountType = dto.simulatedProfile.accountType || 'BUSINESS';
      plainAccessToken = `ig_sim_tok_${crypto.randomBytes(16).toString('hex')}`;
      expiresAt = new Date(Date.now() + 60 * 24 * 60 * 60 * 1000);
    } else {
      const codeVerifier = attempt.pkceVerifierEnc
        ? this.cryptoSvc.decryptSecret(attempt.pkceVerifierEnc)
        : undefined;
      const exch = await this.igProvider.exchangeCodeForLongLivedToken({
        code: dto.code!,
        redirectUri: attempt.redirectUri,
        loginMode: attempt.loginMode === 'FACEBOOK_LOGIN' ? 'FACEBOOK_LOGIN' : 'INSTAGRAM_LOGIN',
        codeVerifier,
      });
      if (!exch.ok || !exch.accessToken || !exch.instagramAccountId) {
        await this.prisma.oAuthAuthorizationAttempt.update({
          where: { id: attempt.id },
          data: { status: 'REJECTED', consumedAt: new Date(), failureReason: exch.errorDetail },
        });
        throw new BadRequestException(exch.errorDetail || 'Meta token exchange failed.');
      }
      instagramAccountId = exch.instagramAccountId;
      accountUsername = (exch.username || instagramAccountId).replace(/^@/, '').toLowerCase();
      displayName = `@${accountUsername}`;
      accountType = exch.accountType || 'BUSINESS';
      profilePictureUrl = exch.profilePictureUrl;
      grantedScopes = exch.grantedScopes ?? grantedScopes;
      plainAccessToken = exch.accessToken;
      expiresAt = new Date(Date.now() + (exch.expiresInSec ?? 5184000) * 1000);
    }

    // Prevent another org from claiming an already-bound Instagram Professional Account ID!
    const encryptedToken = this.cryptoSvc.encryptSecret(plainAccessToken);
    const keyVer = this.cryptoSvc.getCurrentKeyVersion();
    const targetBranch = attempt.branchId;
    const capsJson = JSON.stringify(this.igProvider.getCapabilities('MOCK'));
    const nextConnState: ChannelConnectionState = isSim ? 'SIMULATED' : 'CONNECTED';

    const saved = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM (SELECT pg_advisory_xact_lock(hashtextextended(${'forge-ig-oauth:' + instagramAccountId}, 0))) AS lock`;
      const existing = await tx.providerAccountAuthorization.findUnique({
        where: { provider_instagramAccountId: { provider: 'META_INSTAGRAM', instagramAccountId } },
        include: { channelAccount: { include: { branchAssignments: true } } },
      });
      if (existing && (existing.organizationId !== organizationId || existing.isSimulated !== isSim ||
        !existing.channelAccount.branchAssignments.some((branch) => branch.branchId === targetBranch))) {
        throw new ConflictException('Instagram identity already has a different account or branch binding.');
      }
      await tx.oAuthAuthorizationAttempt.update({
        where: { id: attempt.id },
        data: { status: 'COMPLETED' },
      });

      let channelAcc: ChannelAccount | undefined = existing?.channelAccount;
      if (!channelAcc) {
        channelAcc = await tx.channelAccount.create({
          data: {
            organizationId,
            channelType: 'INSTAGRAM_META',
            providerMode: isSim ? 'INSTAGRAM_SIMULATOR' : 'META_GRAPH',
            engine: 'MOCK',
            displayName,
            externalAccountId: instagramAccountId,
            accountUsername,
            profilePictureUrl: profilePictureUrl ?? null,
            accountType: isSim ? 'SIMULATED' : accountType,
            loginMode: isSim ? 'SIMULATOR' : attempt.loginMode,
            isSimulated: isSim,
            providerSessionId: `ig-${instagramAccountId}`,
            connectionState: nextConnState,
            outgoingPaused: false,
            isDefaultForOrg: false,
            isActive: true,
            capabilitiesJson: capsJson,
            lastConnectedAt: new Date(),
            lastSyncedAt: new Date(),
            lastErrorText: null,
            createdByUserId: actorUserId,
          },
        });
        await tx.channelBranchAssignment.create({
          data: { organizationId, channelAccountId: channelAcc.id, branchId: targetBranch, isDefault: true },
        });
      } else {
        channelAcc = await tx.channelAccount.update({
          where: { id: channelAcc.id },
          data: {
            displayName,
            accountUsername,
            profilePictureUrl: profilePictureUrl ?? channelAcc.profilePictureUrl,
            accountType: isSim ? 'SIMULATED' : accountType,
            loginMode: isSim ? 'SIMULATOR' : attempt.loginMode,
            providerMode: isSim ? 'INSTAGRAM_SIMULATOR' : 'META_GRAPH',
            isSimulated: isSim,
            connectionState: nextConnState,
            lastConnectedAt: new Date(),
            lastSyncedAt: new Date(),
            lastErrorText: null,
          },
        });
      }

      const authRow = await tx.providerAccountAuthorization.upsert({
        where: { channelAccountId: channelAcc.id },
        create: {
          organizationId,
          channelAccountId: channelAcc.id,
          provider: 'META_INSTAGRAM',
          loginMode: isSim ? 'SIMULATOR' : attempt.loginMode,
          instagramAccountId,
          accountUsername,
          accountType: isSim ? 'SIMULATED' : accountType,
          grantedScopesJson: JSON.stringify(grantedScopes),
          permissionsHealth: 'FULL',
          tokenEncrypted: encryptedToken,
          tokenKeyVersion: keyVer,
          tokenExpiresAt: expiresAt,
          lastRefreshedAt: new Date(),
          webhookSubscribed: isSim,
          webhookLastVerifiedAt: isSim ? new Date() : null,
          humanAgentAuthorized: Boolean(dto.simulatedProfile?.humanAgentAuthorized),
          isSimulated: isSim,
          createdByUserId: actorUserId,
        },
        update: {
          loginMode: isSim ? 'SIMULATOR' : attempt.loginMode,
          accountUsername,
          accountType: isSim ? 'SIMULATED' : accountType,
          grantedScopesJson: JSON.stringify(grantedScopes),
          permissionsHealth: 'FULL',
          tokenEncrypted: encryptedToken,
          tokenKeyVersion: keyVer,
          tokenExpiresAt: expiresAt,
          lastRefreshedAt: new Date(),
          revokedAt: null,
          webhookSubscribed: isSim,
          humanAgentAuthorized: Boolean(dto.simulatedProfile?.humanAgentAuthorized),
          isSimulated: isSim,
        },
      });

      await tx.channelHealthEvent.create({
        data: {
          organizationId,
          channelAccountId: channelAcc.id,
          state: nextConnState,
          eventKind: 'SESSION_ACTION',
          detail: isSim
            ? `Simulated Instagram account @${accountUsername} authorized via OAuth handshake.`
            : `Live Instagram Professional @${accountUsername} connected via ${attempt.loginMode}.`,
        },
      });

      return { channelAcc, authRow };
    });

    await this.auditService.record({
      organizationId,
      branchId: targetBranch,
      actorUserId,
      action: 'IG_ACCOUNT_AUTHORIZED',
      resourceType: 'CHANNEL_ACCOUNT',
      resourceId: saved.channelAcc.id,
      metadata: {
        instagramAccountId,
        username: accountUsername,
        isSimulated: isSim,
        keyVersion: keyVer,
      },
    });

    return {
      channelAccount: saved.channelAcc,
      authorization: this.redactAuthRow(saved.authRow),
    };
  }

  async createSimulatedInstagramAccount(
    organizationId: string,
    actorUserId: string,
    dto: {
      displayName: string;
      username: string;
      instagramAccountId?: string;
      branchIds: string[];
      accountType?: 'BUSINESS' | 'CREATOR';
      humanAgentAuthorized?: boolean;
    },
  ) {
    const start = await this.startOAuthAuthorization(organizationId, actorUserId, {
      branchIds: dto.branchIds,
      loginMode: 'INSTAGRAM_LOGIN',
    });
    const igId =
      dto.instagramAccountId?.trim() ||
      `178414${Date.now().toString().slice(-8)}${crypto.randomInt(10, 99)}`;
    return this.completeOAuthCallback(organizationId, actorUserId, {
      state: start.state,
      branchIds: dto.branchIds,
      simulatedProfile: {
        instagramAccountId: igId,
        username: dto.username,
        displayName: dto.displayName,
        accountType: dto.accountType ?? 'BUSINESS',
        humanAgentAuthorized: dto.humanAgentAuthorized,
      },
    });
  }

  async disconnectOrUpdateInstagramHealth(
    organizationId: string,
    actorUserId: string,
    accountId: string,
    action: 'DISCONNECT' | 'REVOKE_TOKEN' | 'EXPIRE_TOKEN' | 'WEBHOOK_ERROR' | 'RECONNECT_SIM' | 'REFRESH_TOKEN',
    scope?: OwnerResolvedContext,
  ) {
    const acc = await this.prisma.channelAccount.findFirst({
      where: { id: accountId, organizationId, channelType: 'INSTAGRAM_META' },
      include: { providerAuthorization: true, branchAssignments: { select: { branchId: true } } },
    });
    if (!acc) throw new NotFoundException('Instagram channel account not found.');
    if (scope && !scope.hasAllBranchAccess && (
      !acc.branchAssignments.length ||
      acc.branchAssignments.some(({ branchId }) => !scope.allowedBranchIds.includes(branchId))
    )) {
      throw new ForbiddenException('Access to all branches assigned to this account is required.');
    }

    const now = new Date();
    let nextState: ChannelConnectionState = acc.connectionState;
    let permHealth = acc.providerAuthorization?.permissionsHealth || 'FULL';
    let tokenExpiresAt = acc.providerAuthorization?.tokenExpiresAt ?? null;
    let revokedAt = acc.providerAuthorization?.revokedAt ?? null;
    let encryptedToken = acc.providerAuthorization?.tokenEncrypted ?? null;
    let cancelPendingJobs = false;
    let detail = '';

    if (action === 'DISCONNECT' || action === 'REVOKE_TOKEN') {
      nextState = action === 'REVOKE_TOKEN' ? 'REAUTHORIZATION_REQUIRED' : 'DISCONNECTED';
      permHealth = 'REVOKED';
      revokedAt = now;
      encryptedToken = null;
      cancelPendingJobs = true;
      detail =
        action === 'REVOKE_TOKEN'
          ? 'Meta access token & permissions revoked. Historical threads preserved; reauthorization required.'
          : 'Instagram account disconnected cleanly; tokens cleared and pending dispatches halted.';
    } else if (action === 'EXPIRE_TOKEN') {
      nextState = 'TOKEN_EXPIRED';
      permHealth = 'EXPIRED';
      tokenExpiresAt = new Date(now.getTime() - 60_000);
      cancelPendingJobs = true;
      detail = 'Instagram long-lived OAuth token expired; refresh or reauthorize required.';
    } else if (action === 'WEBHOOK_ERROR') {
      nextState = 'WEBHOOK_ERROR';
      detail = 'Meta webhook signature/delivery error detected.';
    } else if (action === 'RECONNECT_SIM' && acc.isSimulated) {
      nextState = 'SIMULATED';
      permHealth = 'FULL';
      revokedAt = null;
      tokenExpiresAt = new Date(now.getTime() + 60 * 24 * 60 * 60 * 1000);
      encryptedToken = this.cryptoSvc.encryptSecret(`ig_sim_tok_${crypto.randomBytes(16).toString('hex')}`);
      detail = 'Simulated Instagram connection re-authorized cleanly.';
    } else if (action === 'REFRESH_TOKEN') {
      if (acc.isSimulated) {
        nextState = 'SIMULATED';
        permHealth = 'FULL';
        revokedAt = null;
        tokenExpiresAt = new Date(now.getTime() + 60 * 24 * 60 * 60 * 1000);
        encryptedToken = this.cryptoSvc.encryptSecret(`ig_sim_ref_${crypto.randomBytes(16).toString('hex')}`);
        detail = 'Simulated long-lived Instagram token refreshed (60 days).';
      } else {
        if (!acc.providerAuthorization?.tokenEncrypted) {
          throw new BadRequestException('No encrypted token available to refresh; reauthorize via OAuth.');
        }
        const plain = this.cryptoSvc.decryptSecret(acc.providerAuthorization.tokenEncrypted);
        const ref = await this.igProvider.refreshLongLivedToken(plain);
        if (!ref.ok || !ref.accessToken) {
          throw new BadRequestException(ref.errorDetail || 'Meta token refresh failed.');
        }
        nextState = 'CONNECTED';
        permHealth = 'FULL';
        revokedAt = null;
        tokenExpiresAt = new Date(now.getTime() + (ref.expiresInSec ?? 5184000) * 1000);
        encryptedToken = this.cryptoSvc.encryptSecret(ref.accessToken);
        detail = 'Live Meta Instagram long-lived token refreshed (60 days).';
      }
    } else {
      throw new BadRequestException(`Action ${action} requires interactive OAuth reauthorization for live accounts.`);
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const change = await tx.channelAccount.updateMany({
        where: { id: acc.id, updatedAt: acc.updatedAt, connectionState: acc.connectionState },
        data: {
          connectionState: nextState,
          lastErrorText: cancelPendingJobs || nextState === 'WEBHOOK_ERROR' ? detail : null,
          lastSyncedAt: now,
        },
      });
      if (change.count !== 1) {
        throw new ConflictException('Instagram account changed while processing this action.');
      }
      if (acc.providerAuthorization) {
        await tx.providerAccountAuthorization.update({
          where: { id: acc.providerAuthorization.id },
          data: {
            permissionsHealth: permHealth,
            tokenEncrypted: encryptedToken,
            tokenExpiresAt,
            revokedAt,
            ...(action === 'REFRESH_TOKEN' ? { lastRefreshedAt: now } : {}),
          },
        });
      }
      if (cancelPendingJobs) {
        await tx.outboundMessageJob.updateMany({
          where: {
            organizationId,
            channelAccountId: acc.id,
            status: { in: ['PENDING', 'LEASED'] },
          },
          data: {
            status: 'FAILED',
            blockedPolicyCode: nextState,
            lastError: detail,
          },
        });
      }
      await tx.channelHealthEvent.create({
        data: {
          organizationId,
          channelAccountId: acc.id,
          state: nextState,
          eventKind: 'STATE_CHANGE',
          detail,
        },
      });
      return tx.channelAccount.findUniqueOrThrow({ where: { id: acc.id } });
    });

    this.gateway.publishEvent(organizationId, 'channel:status', {
      channelAccountId: acc.id,
      connectionState: nextState,
      action,
    });

    await this.auditService.record({
      organizationId,
      actorUserId,
      action: `IG_ACCOUNT_${action}`,
      resourceType: 'CHANNEL_ACCOUNT',
      resourceId: acc.id,
      metadata: { connectionState: nextState, permHealth },
    });

    return { channelAccount: updated, detail };
  }

  /**
   * Meta Platform Data Deletion & Deauthorization callback (`POST` w/ Meta `signed_request`).
   */
  async handleMetaSignedLifecycleCallback(params: {
    signedRequest: string;
    mode: 'DEAUTHORIZE' | 'DATA_DELETION';
  }) {
    const appSecret = (
      process.env.META_INSTAGRAM_APP_SECRET ||
      process.env.META_APP_SECRET ||
      ''
    ).trim();
    if (!appSecret) {
      throw new UnauthorizedException('META_APP_SECRET is not configured.');
    }
    const decoded = this.cryptoSvc.verifyAndDecodeMetaSignedRequest(params.signedRequest, appSecret);
    if (!decoded || !decoded.user_id) {
      throw new UnauthorizedException('Invalid or tampered Meta signed_request signature.');
    }

    const statusUrl = params.mode === 'DATA_DELETION' ? this.metaDeletionStatusUrl() : null;
    const externalUserId = String(decoded.user_id);
    const signedPayload = params.signedRequest.split('.')[1];
    const confirmationCode = 'fgdel_' + crypto.createHmac('sha256', appSecret)
      .update(`forge-meta-lifecycle:${params.mode}:${signedPayload}`).digest('hex').slice(0, 32);
    const revokedAccounts = await this.prisma.$transaction(async (tx) => {
      const lockKey = `forge-meta-lifecycle:${externalUserId}`;
      await tx.$queryRaw`SELECT 1 FROM (SELECT pg_advisory_xact_lock(hashtextextended(${lockKey}, 0))) AS lock`;
      const existing = await tx.dataDeletionRequest.findUnique({ where: { confirmationCode } });
      if (existing) return JSON.parse(existing.detailJson || '{}').revokedChannelCount ?? 0;

      const authorization = await tx.providerAccountAuthorization.findUnique({
        where: { provider_instagramAccountId: { provider: 'META_INSTAGRAM', instagramAccountId: externalUserId } },
      });
      const now = new Date();
      if (authorization && !authorization.revokedAt) {
        await tx.providerAccountAuthorization.update({
          where: { id: authorization.id },
          data: {
            permissionsHealth: 'REVOKED', tokenEncrypted: null, tokenExpiresAt: null,
            webhookSubscribed: false, humanAgentAuthorized: false, revokedAt: now,
          },
        });
        await tx.channelAccount.update({
          where: { id: authorization.channelAccountId },
          data: {
            connectionState: 'DISCONNECTED',
            lastErrorText: `Meta ${params.mode} callback invoked by app-scoped user.`,
          },
        });
      }

      const count = authorization ? 1 : 0;
      const deauthorized = params.mode === 'DEAUTHORIZE';
      await tx.dataDeletionRequest.create({
        data: {
          organizationId: authorization?.organizationId ?? null,
          provider: 'META_INSTAGRAM', externalUserId, confirmationCode,
          status: deauthorized ? 'DEAUTHORIZED' : 'RECEIVED',
          completedAt: deauthorized ? now : null,
          detailJson: JSON.stringify({ mode: params.mode, revokedChannelCount: count }),
        },
      });
      return count;
    });

    if (statusUrl) {
      statusUrl.searchParams.set('code', confirmationCode);
      return { url: statusUrl.toString(), confirmation_code: confirmationCode, revokedAccounts };
    }
    return { revokedAccounts };
  }

  async metaDeletionStatus(code?: string) {
    if (!code || !/^fgdel_(?:[0-9a-f]{32}|[0-9a-f]{16})$/.test(code)) {
      throw new NotFoundException('Meta deletion confirmation was not found.');
    }
    const request = await this.prisma.dataDeletionRequest.findUnique({
      where: { confirmationCode: code }, select: { provider: true, status: true },
    });
    if (request?.provider !== 'META_INSTAGRAM' || request.status === 'DEAUTHORIZED') {
      throw new NotFoundException('Meta deletion confirmation was not found.');
    }
    // The previous format marked the credential revocation itself as a completed purge.
    const purged = request.status === 'PURGED' && code.length === 'fgdel_'.length + 32;
    return { status: purged ? 'PURGED' : 'RECEIVED' };
  }

  private metaDeletionStatusUrl() {
    try {
      const origin = new URL(process.env.META_DELETION_STATUS_ORIGIN || `http://127.0.0.1:${process.env.PORT || '3030'}`);
      const isLoopback = ['localhost', '127.0.0.1', '[::1]'].includes(origin.hostname);
      if (origin.username || origin.password || origin.pathname !== '/' || origin.search || origin.hash ||
          (origin.protocol !== 'https:' && !(origin.protocol === 'http:' && isLoopback && !isInstagramLiveEnabled()))) {
        throw new Error('Invalid public API origin.');
      }
      return new URL('/api/v1/webhooks/instagram/data-deletion/status', origin);
    } catch {
      throw new ServiceUnavailableException('Meta deletion status origin is not configured.');
    }
  }

  // ---------- 2. EXTERNAL IDENTITY LINKING & CLIENT 360 REVIEW ----------

  async listExternalIdentities(
    organizationId: string,
    filters: { status?: string; contactId?: string; customerId?: string } = {},
  ) {
    return this.prisma.externalContactIdentity.findMany({
      where: {
        organizationId,
        ...(filters.status ? { linkStatus: filters.status } : {}),
        ...(filters.contactId ? { contactId: filters.contactId } : {}),
        ...(filters.customerId ? { customerId: filters.customerId } : {}),
      },
      include: {
        channelAccount: {
          select: { id: true, displayName: true, channelType: true, accountUsername: true },
        },
        contact: {
          select: { id: true, contactCode: true, fullName: true, displayPhone: true, customerId: true },
        },
        customer: {
          select: { id: true, customerCode: true, fullName: true, phone: true },
        },
      },
      orderBy: [{ linkStatus: 'asc' }, { updatedAt: 'desc' }],
      take: 80,
    });
  }

  async linkOrUnlinkExternalIdentity(
    organizationId: string,
    actorUserId: string,
    identityId: string,
    dto: {
      action: 'LINK' | 'UNLINK' | 'REJECT';
      targetContactId?: string;
      targetCustomerId?: string;
      reason?: string;
    },
  ) {
    const ext = await this.prisma.externalContactIdentity.findFirst({
      where: { id: identityId, organizationId },
    });
    if (!ext) throw new NotFoundException('External channel identity not found.');

    if (dto.action === 'REJECT') {
      const upd = await this.prisma.externalContactIdentity.update({
        where: { id: ext.id },
        data: {
          linkStatus: 'REJECTED',
          verifiedByUserId: actorUserId,
          verifiedAt: new Date(),
          matchReason: dto.reason?.trim() || 'Rejected by staff review (distinct individual).',
        },
      });
      await this.auditService.record({
        organizationId,
        actorUserId,
        action: 'CHANNEL_IDENTITY_REJECTED',
        resourceType: 'EXTERNAL_IDENTITY',
        resourceId: ext.id,
      });
      return upd;
    }

    if (dto.action === 'UNLINK') {
      const upd = await this.prisma.$transaction(async (tx) => {
        const res = await tx.externalContactIdentity.update({
          where: { id: ext.id },
          data: {
            customerId: null,
            linkStatus: 'UNLINKED',
            verifiedByUserId: actorUserId,
            verifiedAt: new Date(),
            matchReason: dto.reason?.trim() || 'Unlinked via human review.',
          },
        });
        await tx.businessConversation.updateMany({
          where: {
            organizationId,
            channelType: ext.channelType,
            externalThreadId: ext.externalScopedId,
          },
          data: { customerId: null },
        });
        return res;
      });
      await this.auditService.record({
        organizationId,
        actorUserId,
        action: 'CHANNEL_IDENTITY_UNLINKED',
        resourceType: 'EXTERNAL_IDENTITY',
        resourceId: ext.id,
      });
      return upd;
    }

    // LINK action — strictly human-approved linking within organization
    if (!dto.targetContactId && !dto.targetCustomerId) {
      throw new BadRequestException('Specify targetContactId or targetCustomerId to link.');
    }
    const targetContact = dto.targetContactId
      ? await this.prisma.crmContact.findFirst({
          where: { id: dto.targetContactId, organizationId, status: 'ACTIVE' },
        })
      : null;
    if (dto.targetContactId && !targetContact) {
      throw new NotFoundException('Target CRM contact not found in organization.');
    }

    const resolvedCustomerId = dto.targetCustomerId ?? targetContact?.customerId ?? null;
    const targetCustomer = resolvedCustomerId
      ? await this.prisma.customer.findFirst({
          where: { id: resolvedCustomerId, organizationId },
        })
      : null;
    if (dto.targetCustomerId && !targetCustomer) {
      throw new NotFoundException('Target customer not found in organization.');
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const nextContactId = targetContact?.id ?? ext.contactId;
      const nextCustId = targetCustomer?.id ?? null;

      const linked = await tx.externalContactIdentity.update({
        where: { id: ext.id },
        data: {
          contactId: nextContactId,
          customerId: nextCustId,
          linkStatus: 'LINKED',
          verifiedByUserId: actorUserId,
          verifiedAt: new Date(),
          matchReason: dto.reason?.trim() || 'Verified human identity link approved.',
        },
      });

      if (nextContactId && ext.channelType === 'INSTAGRAM_META') {
        await tx.crmContactMethod.upsert({
          where: {
            organizationId_kind_normalizedValue_contactId: {
              organizationId,
              kind: 'INSTAGRAM_SCOPED_ID',
              normalizedValue: ext.externalScopedId.toLowerCase(),
              contactId: nextContactId,
            },
          },
          create: {
            organizationId,
            contactId: nextContactId,
            kind: 'INSTAGRAM_SCOPED_ID',
            rawValue: ext.externalScopedId,
            normalizedValue: ext.externalScopedId.toLowerCase(),
            isPrimary: false,
          },
          update: { contactId: nextContactId },
        });
      }

      // Update conversation contextual link WITHOUT rewriting provider message records or merging WhatsApp/IG threads
      await tx.businessConversation.updateMany({
        where: {
          organizationId,
          channelType: ext.channelType,
          externalThreadId: ext.externalScopedId,
        },
        data: {
          ...(nextContactId ? { contactId: nextContactId } : {}),
          ...(nextCustId ? { customerId: nextCustId } : {}),
        },
      });

      return linked;
    });

    await this.auditService.record({
      organizationId,
      actorUserId,
      action: 'CHANNEL_IDENTITY_LINKED',
      resourceType: 'EXTERNAL_IDENTITY',
      resourceId: ext.id,
      metadata: {
        contactId: updated.contactId,
        customerId: updated.customerId,
      },
    });

    return updated;
  }

  // ---------- 3. PROTECTED FINANCIAL DOCUMENT ACCESS REQUESTS (INSTAGRAM & PORTAL) ----------

  async createProtectedDocumentAccess(
    organizationId: string,
    actorUserId: string,
    dto: {
      documentType: 'INVOICE' | 'PAYMENT_RECEIPT' | 'QUOTATION' | 'CREDIT_NOTE';
      documentId: string;
      conversationId?: string;
      confirmedContactId?: string;
      expiresHours?: number;
    },
    ownerCtx: OwnerResolvedContext,
  ) {
    let customerId: string | null = null;
    let contactId: string | null = null;
    let docNumber = '';
    let branchId = '';
    let customerName = '';
    let customerPhoneNorm = '';

    if (dto.documentType === 'INVOICE') {
      const inv = await this.prisma.invoice.findFirst({
        where: { id: dto.documentId, organizationId },
        include: { customer: true },
      });
      if (!inv) throw new NotFoundException('Invoice not found.');
      branchId = inv.branchId;
      customerId = inv.customerId;
      docNumber = inv.invoiceNumber ?? inv.draftNumber;
      customerName = inv.customer.fullName;
      customerPhoneNorm = (inv.customer.normalizedPhone || '').slice(-10);
    } else if (dto.documentType === 'PAYMENT_RECEIPT') {
      const pay = await this.prisma.payment.findFirst({
        where: { id: dto.documentId, organizationId },
        include: { customer: true, receipt: true },
      });
      if (!pay || !pay.receipt) throw new NotFoundException('Official payment receipt not found.');
      branchId = pay.branchId;
      customerId = pay.customerId;
      docNumber = pay.receipt.receiptNumber;
      customerName = pay.customer.fullName;
      customerPhoneNorm = (pay.customer.normalizedPhone || '').slice(-10);
    } else if (dto.documentType === 'CREDIT_NOTE') {
      const cn = await this.prisma.creditNote.findFirst({
        where: { id: dto.documentId, organizationId },
        include: { customer: true },
      });
      if (!cn) throw new NotFoundException('Credit note not found.');
      branchId = cn.branchId;
      customerId = cn.customerId;
      docNumber = cn.creditNoteNumber ?? cn.id;
      customerName = cn.customer.fullName;
      customerPhoneNorm = (cn.customer.normalizedPhone || '').slice(-10);
    } else {
      const q = await this.prisma.crmQuotation.findFirst({
        where: { id: dto.documentId, organizationId },
        include: { customer: true, contact: true },
      });
      if (!q) throw new NotFoundException('Quotation not found.');
      branchId = q.branchId;
      customerId = q.customerId;
      contactId = q.contactId;
      docNumber = q.quotationNumber;
      customerName = q.customer?.fullName || q.contact?.fullName || docNumber;
      customerPhoneNorm = (q.customer?.normalizedPhone || q.contact?.normalizedPhone || '').slice(-10);
    }

    resolveEffectiveBranchFilter(ownerCtx, branchId, true);

    if (!customerId) {
      throw new ConflictException(
        'Protected portal document access requires a converted FORGE customer profile linked to this document.',
      );
    }

    let verifiedRelationship = 'SELF_OWNER';
    if (dto.confirmedContactId) {
      const relCheck = await this.verifyAuthorizedDocumentRecipient(
        organizationId,
        customerId,
        customerName,
        customerPhoneNorm,
        dto.confirmedContactId,
      );
      contactId = relCheck.contactId;
      verifiedRelationship = relCheck.relationshipType;
    }

    if (dto.conversationId) {
      const conv = await this.prisma.businessConversation.findFirst({
        where: { id: dto.conversationId, organizationId },
      });
      if (!conv) throw new NotFoundException('Conversation not found.');
      const extLinked = conv.customerId === customerId;
      const verifiedExt = await this.prisma.externalContactIdentity.findFirst({
        where: {
          organizationId,
          channelType: conv.channelType,
          externalScopedId: conv.externalThreadId,
          customerId,
          linkStatus: 'LINKED',
        },
      });
      if (!extLinked && !verifiedExt && !dto.confirmedContactId) {
        throw new ForbiddenException(
          'Cannot issue financial document access into a conversation whose channel identity is not verified and linked to the document owner.',
        );
      }
    }

    const rawToken = crypto.randomBytes(24).toString('base64url');
    const tokenHash = this.cryptoSvc.hashToken(rawToken);
    const shortCode = `DOC-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    const ttlHours = Math.min(72, Math.max(1, dto.expiresHours ?? 24));
    const expiresAt = new Date(Date.now() + ttlHours * 60 * 60 * 1000);

    const created = await this.prisma.documentAccessRequest.create({
      data: {
        organizationId,
        customerId,
        contactId,
        conversationId: dto.conversationId ?? null,
        documentType: dto.documentType,
        documentId: dto.documentId,
        documentNumber: docNumber,
        tokenHash,
        shortCode,
        expiresAt,
        maxUses: 3,
        verifiedRecipientCustomerId: customerId,
        verifiedRelationship,
        issuedByUserId: actorUserId,
      },
    });

    await this.auditService.record({
      organizationId,
      branchId,
      actorUserId,
      action: 'COMM_PROTECTED_DOC_LINK_ISSUED',
      resourceType: dto.documentType,
      resourceId: dto.documentId,
      metadata: {
        accessRequestId: created.id,
        shortCode,
        verifiedRelationship,
        conversationId: dto.conversationId ?? null,
        zeroGlPosted: true,
      },
    });

    const portalInstruction = `View verified ${dto.documentType} ${docNumber} inside your authenticated FORGE Member Portal (Access Code: ${shortCode}, valid ${ttlHours}h). Never shared publicly.`;

    return {
      accessRequestId: created.id,
      shortCode,
      token: rawToken, // returned once to authenticated staff UI to share verified portal link
      expiresAt: expiresAt.toISOString(),
      verifiedRelationship,
      portalInstruction,
      zeroGlMutationVerified: true,
    };
  }

  /**
   * Enforces strict owner or verified relationship authorization for financial document recipients (Pre-Flight 5.3 + Phase 7).
   */
  async verifyAuthorizedDocumentRecipient(
    organizationId: string,
    documentCustomerId: string | null,
    documentOwnerName: string,
    documentOwnerPhoneDigits: string,
    confirmedContactId: string,
  ): Promise<{ contactId: string; relationshipType: string; contactPhone: string | null }> {
    const confirmed = await this.prisma.crmContact.findFirst({
      where: { id: confirmedContactId, organizationId, status: 'ACTIVE' },
    });
    if (!confirmed) {
      throw new NotFoundException('Confirmed recipient contact not found in organization.');
    }

    if (documentCustomerId && confirmed.customerId === documentCustomerId) {
      return {
        contactId: confirmed.id,
        relationshipType: 'SELF_OWNER',
        contactPhone: confirmed.displayPhone || confirmed.normalizedE164 || null,
      };
    }

    // Check explicit household/corporate CrmContactRelationship between confirmed & owner contact
    if (documentCustomerId) {
      const ownerContacts = await this.prisma.crmContact.findMany({
        where: { organizationId, customerId: documentCustomerId, status: 'ACTIVE' },
        select: { id: true },
      });
      const ownerContactIds = ownerContacts.map((c) => c.id);
      if (ownerContactIds.length > 0) {
        const rel = await this.prisma.crmContactRelationship.findFirst({
          where: {
            organizationId,
            OR: [
              { primaryContactId: { in: ownerContactIds }, relatedContactId: confirmed.id },
              { relatedContactId: { in: ownerContactIds }, primaryContactId: confirmed.id },
            ],
            relationLabel: { in: ['SPOUSE', 'PARENT', 'CHILD', 'GUARDIAN', 'CORPORATE_HR'] },
          },
        });
        if (rel) {
          return {
            contactId: confirmed.id,
            relationshipType: `AUTHORIZED_RELATIONSHIP:${rel.relationLabel}`,
            contactPhone: confirmed.displayPhone || confirmed.normalizedE164 || null,
          };
        }
      }
    }

    // Also allow explicit household confirmation ONLY when phone & owner name match an unlinked CRM contact created before customer conversion
    const confirmedDigits = (confirmed.normalizedPhone || '').slice(-10);
    const sameNameAndPhone =
      Boolean(documentOwnerPhoneDigits) &&
      confirmedDigits === documentOwnerPhoneDigits &&
      confirmed.customerId === null &&
      confirmed.fullName.trim().toLowerCase() === documentOwnerName.trim().toLowerCase();

    if (sameNameAndPhone) {
      return {
        contactId: confirmed.id,
        relationshipType: 'VERIFIED_IDENTITY_MATCH',
        contactPhone: confirmed.displayPhone || confirmed.normalizedE164 || null,
      };
    }

    throw new ForbiddenException(
      'Selected contact is not authorized to receive this customer financial document. Link the contact to the customer or record an authorized family/corporate relationship first.',
    );
  }

  /**
   * Authenticated member redemption of short-lived document token (strictly requires linked User === verifiedRecipientCustomerId).
   */
  async redeemDocumentAccessForMember(userId: string, token: string) {
    const tokenHash = this.cryptoSvc.hashToken((token || '').trim());
    const reqRow = await this.prisma.documentAccessRequest.findUnique({
      where: { tokenHash },
      include: { customer: true },
    });
    if (!reqRow) throw new NotFoundException('Document access request not found.');
    if (reqRow.expiresAt.getTime() <= Date.now()) {
      throw new ForbiddenException('Document access token expired.');
    }
    if (reqRow.usedCount >= reqRow.maxUses) {
      throw new ForbiddenException('Document access token download limit reached.');
    }
    if (reqRow.customer.linkedUserId !== userId) {
      throw new ForbiddenException(
        'Access denied: authenticated user is not linked as the verified recipient of this document.',
      );
    }

    await this.prisma.documentAccessRequest.update({
      where: { id: reqRow.id },
      data: { usedCount: { increment: 1 } },
    });

    if (reqRow.documentType === 'INVOICE') {
      return this.billingService.getInvoicePdf(reqRow.organizationId, reqRow.documentId);
    }
    if (reqRow.documentType === 'PAYMENT_RECEIPT') {
      return this.billingService.getReceiptPdf(reqRow.organizationId, reqRow.documentId);
    }
    if (reqRow.documentType === 'QUOTATION') {
      const pdf = await this.quotesService.getQuotationPdf(reqRow.organizationId, reqRow.documentId);
      return { buffer: pdf.buffer, fileName: pdf.filename };
    }
    throw new BadRequestException(`Unsupported protected document download type: ${reqRow.documentType}`);
  }

  redactAuthRow(row: {
    id: string;
    channelAccountId: string;
    provider: string;
    loginMode: string;
    instagramAccountId: string;
    accountUsername: string | null;
    accountType: string | null;
    grantedScopesJson: string;
    permissionsHealth: string;
    tokenKeyVersion: number;
    tokenExpiresAt: Date | null;
    lastRefreshedAt: Date | null;
    revokedAt: Date | null;
    webhookSubscribed: boolean;
    webhookLastVerifiedAt: Date | null;
    humanAgentAuthorized: boolean;
    isSimulated: boolean;
    tokenEncrypted?: string | null;
  }) {
    const { tokenEncrypted: _omit, ...safe } = row;
    return {
      ...safe,
      tokenStoredRedacted: Boolean(_omit),
      grantedScopes: JSON.parse(row.grantedScopesJson || '[]') as string[],
    };
  }
}
