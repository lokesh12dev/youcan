import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import {
  BusinessConversationPriority,
  BusinessConversationStatus,
  BusinessMessageKind,
  BusinessMessageState,
  ConsentScopeType,
  CrmContactMethodKind,
  CrmInboundChannel,
  MessagingChannelType,
  Prisma,
} from '@prisma/client';
import * as crypto from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import { PrismaService } from '../../prisma/prisma.service';
import { AccountingSetupService } from '../accounting/accounting-setup.service';
import { OwnerAuditService } from '../audit/owner-audit.service';
import { classifyTextAgainstRules, DeterministicRuleInput } from '../crm/crm-classifier.util';
import { CrmContactsService } from '../crm/crm-contacts.service';
import { CrmPipelinesService } from '../crm/crm-pipelines.service';
import { parseChannelSenderIdentity, sanitizeUntrustedText } from '../crm/crm.helpers';
import { allocateOperationalNumberTx, resolveEffectiveBranchFilter, toMoney } from '../finance/finance.helpers';
import { MockMessagingProvider } from '../messaging/mock-messaging.provider';
import { OpenWaProviderAdapter } from '../messaging/openwa-provider.adapter';
import { OwnerResolvedContext } from '../rbac/owner-rbac.decorator';
import {
  AssignConversationDto,
  SendInboxMessageDto,
  SimulateAckEventDto,
  SimulateInboundInboxMessageDto,
  UpdateConversationDto,
  UploadAttachmentBase64Dto,
} from './communication.dto';
import { CommunicationChannelsService } from './communication-channels.service';
import { CommunicationConsentService } from './communication-consent.service';
import { canAdvanceMessageState } from './communication-lifecycle.util';
import { CommunicationTemplatesService } from './communication-templates.service';
import { CommunicationGateway } from './communication.gateway';
import { InstagramPolicyService } from './instagram-policy.service';

const MAX_INBOUND_WEBHOOK_BYTES = 512 * 1024;
const MAX_MEDIA_BYTES = 5 * 1024 * 1024;

@Injectable()
export class CommunicationInboxService {
  private readonly storageRoot: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly setupService: AccountingSetupService,
    private readonly auditService: OwnerAuditService,
    private readonly pipelines: CrmPipelinesService,
    private readonly contacts: CrmContactsService,
    private readonly consentService: CommunicationConsentService,
    private readonly templatesService: CommunicationTemplatesService,
    private readonly channelsService: CommunicationChannelsService,
    private readonly gateway: CommunicationGateway,
    private readonly mockProvider: MockMessagingProvider,
    private readonly openWaProvider: OpenWaProviderAdapter,
    private readonly instagramPolicy: InstagramPolicyService,
  ) {
    const configuredDir = process.env.PRIVATE_UPLOADS_DIR?.trim();
    const fallbackDir =
      process.env.NODE_ENV === 'test' ? '.private_uploads_test' : '.private_uploads';
    this.storageRoot = path.resolve(process.cwd(), configuredDir || fallbackDir, 'comms');
    fs.mkdirSync(this.storageRoot, { recursive: true });
  }

  private detectSafeAttachmentMagic(buf: Buffer): { mimeType: string; ext: string } | null {
    if (buf.length < 4) return null;
    if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
      return { mimeType: 'image/jpeg', ext: 'jpg' };
    }
    if (
      buf.length >= 8 &&
      buf[0] === 0x89 &&
      buf[1] === 0x50 &&
      buf[2] === 0x4e &&
      buf[3] === 0x47
    ) {
      return { mimeType: 'image/png', ext: 'png' };
    }
    if (
      buf.length >= 12 &&
      buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buf.subarray(8, 12).toString('ascii') === 'WEBP'
    ) {
      return { mimeType: 'image/webp', ext: 'webp' };
    }
    if (buf.subarray(0, 5).toString('ascii') === '%PDF-') {
      return { mimeType: 'application/pdf', ext: 'pdf' };
    }
    if (buf.subarray(0, 4).toString('ascii') === 'OggS') {
      return { mimeType: 'audio/ogg', ext: 'ogg' };
    }
    if (buf.length >= 12 && buf.subarray(4, 8).toString('ascii') === 'ftyp') {
      return { mimeType: 'video/mp4', ext: 'mp4' };
    }
    return null;
  }

  /**
   * Stores a validated attachment strictly inside private non-public storage (never exposes host path).
   */
  async storePrivateAttachmentBuffer(params: {
    organizationId: string;
    messageId: string;
    originalFilename: string;
    buffer: Buffer;
    sourceUrlRedacted?: string | null;
  }) {
    if (params.buffer.length === 0 || params.buffer.length > MAX_MEDIA_BYTES) {
      throw new BadRequestException('Attachment size must be between 1 byte and 5 MiB.');
    }
    const detected = this.detectSafeAttachmentMagic(params.buffer);
    if (!detected) {
      throw new BadRequestException(
        'Unsupported or unsafe file payload rejected by magic-byte inspection (only JPEG/PNG/WEBP/PDF/OGG/MP4 permitted).',
      );
    }

    const sha256 = crypto.createHash('sha256').update(params.buffer).digest('hex');
    const safeBasename =
      path
        .basename(params.originalFilename || `file.${detected.ext}`)
        .replace(/[^a-zA-Z0-9._-]/g, '_')
        .slice(0, 80) || `attachment.${detected.ext}`;
    const relName = `${params.organizationId.slice(-8)}_${sha256.slice(0, 16)}.${detected.ext}`;
    const orgDir = path.join(this.storageRoot, params.organizationId);
    fs.mkdirSync(orgDir, { recursive: true });
    const absPath = path.join(orgDir, relName);
    if (!fs.existsSync(absPath)) {
      fs.writeFileSync(absPath, params.buffer);
    }

    return this.prisma.messageAttachment.create({
      data: {
        organizationId: params.organizationId,
        messageId: params.messageId,
        storagePathRel: `${params.organizationId}/${relName}`,
        originalFilename: safeBasename,
        safeFilename: relName,
        mimeType: detected.mimeType,
        sizeBytes: params.buffer.length,
        sha256,
        sourceUrlRedacted: params.sourceUrlRedacted ?? null,
        scanStatus: 'VALIDATED',
      },
    });
  }

  async uploadDraftAttachment(
    organizationId: string,
    actorUserId: string,
    conversationId: string,
    dto: UploadAttachmentBase64Dto,
  ) {
    const conv = await this.prisma.businessConversation.findFirst({
      where: { id: conversationId, organizationId },
    });
    if (!conv) throw new NotFoundException('Conversation not found.');
    const rawBase64 = dto.contentBase64.replace(/^data:[^;]+;base64,/, '');
    const buffer = Buffer.from(rawBase64, 'base64');
    if (buffer.length === 0 || buffer.length > MAX_MEDIA_BYTES) {
      throw new BadRequestException('Attachment payload is empty or exceeds 5 MiB limit.');
    }
    const detected = this.detectSafeAttachmentMagic(buffer);
    if (!detected) {
      throw new BadRequestException('Rejected unsafe file content (magic bytes mismatch).');
    }

    const kind: BusinessMessageKind =
      detected.mimeType === 'application/pdf'
        ? 'DOCUMENT'
        : detected.mimeType.startsWith('image/')
          ? 'IMAGE'
          : detected.mimeType.startsWith('audio/')
            ? 'AUDIO'
            : 'VIDEO';

    const msg = await this.prisma.businessMessage.create({
      data: {
        organizationId,
        conversationId: conv.id,
        direction: 'OUTBOUND',
        messageKind: kind,
        isInternalNote: false,
        senderActorType: 'STAFF',
        senderUserId: actorUserId,
        bodyText: `[Attachment staged: ${path.basename(dto.filename).slice(0, 80)}]`,
        state: 'DRAFT',
        isSimulated: conv.isSimulated,
      },
    });
    const att = await this.storePrivateAttachmentBuffer({
      organizationId,
      messageId: msg.id,
      originalFilename: dto.filename,
      buffer,
    });
    return { message: msg, attachment: { ...att, storagePathRel: undefined } };
  }

  async getPrivateAttachmentBinary(organizationId: string, attachmentId: string) {
    const att = await this.prisma.messageAttachment.findFirst({
      where: { id: attachmentId, organizationId },
    });
    if (!att) throw new NotFoundException('Message attachment not found.');
    const resolved = path.resolve(this.storageRoot, att.storagePathRel);
    if (!resolved.startsWith(this.storageRoot + path.sep) || !fs.existsSync(resolved)) {
      throw new NotFoundException('Attachment payload unavailable.');
    }
    return {
      mimeType: att.mimeType,
      filename: att.originalFilename,
      buffer: fs.readFileSync(resolved),
    };
  }

  /**
   * Public OpenWA webhook receiver verified with constant-time raw-body HMAC-SHA256.
   */
  async receiveOpenWaWebhook(params: {
    channelAccountId: string;
    rawBody: Buffer | string;
    signatureHeader?: string;
    eventHeader?: string;
    deliveryIdHeader?: string;
    payload: Record<string, unknown>;
  }) {
    const rawStr = typeof params.rawBody === 'string' ? params.rawBody : params.rawBody.toString('utf8');
    if (!rawStr || Buffer.byteLength(rawStr, 'utf8') > MAX_INBOUND_WEBHOOK_BYTES) {
      throw new BadRequestException('Invalid or oversized webhook payload.');
    }

    const account = await this.prisma.channelAccount.findUnique({
      where: { id: params.channelAccountId },
      include: { branchAssignments: { orderBy: { isDefault: 'desc' }, take: 1 } },
    });
    if (!account) {
      throw new NotFoundException('Target OpenWA channel account not found.');
    }

    const policy = await this.prisma.orgCommunicationPolicy.findUnique({
      where: { organizationId: account.organizationId },
    });
    const secret = this.channelsService.resolveWebhookSecretForAccount(
      account.id,
      policy?.webhookHmacKeyRef,
    );
    if (!secret || !this.openWaProvider.verifyIncomingWebhook(params.rawBody, params.signatureHeader, secret)) {
      throw new UnauthorizedException('Invalid or missing X-OpenWA-Signature.');
    }

    const normalized = this.openWaProvider.normalizeInboundEvent(
      params.eventHeader,
      params.payload,
    );

    if (
      normalized.providerSessionId &&
      account.providerSessionId &&
      normalized.providerSessionId !== account.providerSessionId
    ) {
      throw new ForbiddenException('Webhook session mismatch against bound channel account.');
    }

    if (normalized.eventType.startsWith('session.')) {
      return this.handleSessionWebhookEvent(account.id, account.organizationId, normalized);
    }

    if (
      normalized.eventType === 'message.ack' ||
      normalized.eventType === 'message.sent' ||
      normalized.eventType === 'message.failed'
    ) {
      return this.handleAckWebhookEvent(account.id, account.organizationId, normalized);
    }

    if (normalized.eventType === 'message.received') {
      if (normalized.isStatusBroadcast || normalized.fromMe) {
        return { accepted: true, ignored: true, reason: 'Status broadcast or own echo ignored cleanly.' };
      }
      if (!normalized.senderRawId) {
        throw new BadRequestException('Missing sender identity in message.received payload.');
      }
      return this.ingestInboundCore({
        organizationId: account.organizationId,
        channelAccountId: account.id,
        branchId: account.branchAssignments[0]?.branchId,
        provider: 'OPENWA',
        channel: 'WHATSAPP_OPENWA',
        providerEventId: params.deliveryIdHeader || normalized.providerEventId,
        providerMessageId: normalized.providerMessageId,
        senderRawId: normalized.senderRawId,
        externalThreadId: normalized.chatId || normalized.senderRawId,
        senderDisplayName: normalized.senderDisplayName,
        bodyText: normalized.bodyText || `[${normalized.messageType || 'media'}]`,
        messageType: normalized.messageType,
        quotedProviderMessageId: normalized.quotedMessageId,
        eventTimestamp: normalized.timestamp,
        isSimulated: false,
        rawRedacted: normalized.rawRedacted,
        actorUserId: account.createdByUserId,
      });
    }

    return {
      accepted: true,
      ignored: true,
      reason: `Unrecognized or informational OpenWA event (${normalized.eventType}) safely ignored.`,
    };
  }

  private async handleSessionWebhookEvent(
    channelAccountId: string,
    organizationId: string,
    normalized: ReturnType<OpenWaProviderAdapter['normalizeInboundEvent']>,
  ) {
    const rawState = String(
      (normalized.rawRedacted.status as string) ||
        normalized.eventType.replace(/^session\./, ''),
    );
    const restriction =
      normalized.eventType === 'session.restriction' ? { event: 'session.restriction' } : null;
    const mapped = this.channelsService.mapProviderStatus(rawState, restriction);

    await this.prisma.$transaction([
      this.prisma.channelAccount.update({
        where: { id: channelAccountId },
        data: {
          connectionState: mapped,
          ...(mapped === 'CONNECTED' ? { lastConnectedAt: new Date() } : {}),
        },
      }),
      this.prisma.channelHealthEvent.create({
        data: {
          organizationId,
          channelAccountId,
          state: mapped,
          eventKind: restriction ? 'RESTRICTION' : 'STATE_CHANGE',
          detail: `Webhook event ${normalized.eventType} (${rawState})`,
        },
      }),
    ]);

    this.gateway.publishEvent(organizationId, 'channel:status', {
      channelAccountId,
      connectionState: mapped,
      eventType: normalized.eventType,
    });
    return { accepted: true, channelAccountId, connectionState: mapped };
  }

  private mapAckToMessageState(
    eventType: string,
    ackLevel: number | null,
    ackStatus: string | null,
  ): BusinessMessageState {
    if (eventType === 'message.failed' || ackStatus === 'FAILED' || ackStatus === 'ERROR') {
      return 'FAILED';
    }
    if (ackStatus === 'READ' || ackStatus === 'PLAYED' || (ackLevel !== null && ackLevel >= 3)) {
      return 'READ';
    }
    if (ackStatus === 'DELIVERED' || ackLevel === 2) {
      return 'DELIVERED';
    }
    if (eventType === 'message.sent' || ackStatus === 'SENT' || ackLevel === 1) {
      return 'SENT';
    }
    return 'PROVIDER_ACCEPTED';
  }

  private async handleAckWebhookEvent(
    channelAccountId: string,
    organizationId: string,
    normalized: ReturnType<OpenWaProviderAdapter['normalizeInboundEvent']>,
  ) {
    if (!normalized.providerMessageId) {
      return { accepted: true, updated: false, detail: 'Ack lacked providerMessageId.' };
    }
    const targetState = this.mapAckToMessageState(
      normalized.eventType,
      normalized.ackLevel,
      normalized.ackStatus,
    );
    return this.applyMonotonicMessageState({
      organizationId,
      channelAccountId,
      providerMessageId: normalized.providerMessageId,
      targetState,
      evidenceSource: 'OPENWA_WEBHOOK_ACK',
      detail: `OpenWA webhook ${normalized.eventType} ack=${normalized.ackLevel ?? normalized.ackStatus ?? 'n/a'}`,
    });
  }

  async simulateAckEvent(
    organizationId: string,
    actorUserId: string,
    dto: SimulateAckEventDto,
  ) {
    if (!dto.messageId && !dto.providerMessageId) {
      throw new BadRequestException('Provide either messageId or providerMessageId.');
    }
    return this.applyMonotonicMessageState({
      organizationId,
      messageId: dto.messageId,
      providerMessageId: dto.providerMessageId,
      targetState: dto.targetState,
      evidenceSource: 'MOCK_PROVIDER',
      detail: dto.detail || `Simulated provider ack transition to ${dto.targetState}`,
      actorUserId,
    });
  }

  async applyMonotonicMessageState(params: {
    organizationId: string;
    channelAccountId?: string;
    messageId?: string;
    providerMessageId?: string;
    targetState: BusinessMessageState;
    evidenceSource: string;
    detail: string;
    actorUserId?: string;
  }) {
    const msg = await this.prisma.businessMessage.findFirst({
      where: {
        organizationId: params.organizationId,
        ...(params.messageId ? { id: params.messageId } : {}),
        ...(params.providerMessageId ? { providerMessageId: params.providerMessageId } : {}),
        ...(params.channelAccountId
          ? { conversation: { channelAccountId: params.channelAccountId } }
          : {}),
      },
      include: { conversation: { select: { channelAccountId: true } } },
    });
    if (!msg) {
      return { accepted: true, updated: false, reason: 'No matching BusinessMessage found.' };
    }

    if (!canAdvanceMessageState(msg.state, params.targetState)) {
      return {
        accepted: true,
        updated: false,
        currentState: msg.state,
        ignoredRegression: true,
        detail: `Preserved ${msg.state} cleanly against delayed/out-of-order ${params.targetState}.`,
      };
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const m = await tx.businessMessage.update({
        where: { id: msg.id },
        data: { state: params.targetState, stateUpdatedAt: new Date() },
      });
      await tx.messageDeliveryEvent.create({
        data: {
          organizationId: params.organizationId,
          messageId: msg.id,
          fromState: msg.state,
          toState: params.targetState,
          evidenceSource: params.evidenceSource,
          providerStatus: params.targetState,
          detail: params.detail,
        },
      });
      await tx.channelAccount.update({
        where: { id: msg.conversation.channelAccountId },
        data: { lastOutgoingAckAt: new Date() },
      });
      // Mirror confirmed delivery state onto CampaignRecipient rows if linked
      await tx.campaignRecipient.updateMany({
        where: {
          organizationId: params.organizationId,
          outboundJob: { messageId: msg.id },
        },
        data: { deliveryState: params.targetState },
      });
      return m;
    });

    this.gateway.publishEvent(params.organizationId, 'inbox:ack', {
      conversationId: updated.conversationId,
      messageId: updated.id,
      state: updated.state,
    });

    return { accepted: true, updated: true, message: updated };
  }

  /**
   * Simulates inbound enquiry for QA / Sandbox without touching genuine WhatsApp accounts.
   */
  async simulateInboundMessage(
    organizationId: string,
    actorUserId: string,
    dto: SimulateInboundInboxMessageDto,
    ownerCtx?: OwnerResolvedContext,
  ) {
    const channelAccount = await this.channelsService.resolveAuthorizedChannel(organizationId, {
      channelAccountId: dto.channelAccountId,
      branchId: dto.branchId,
      ownerCtx,
    });
    const ts = dto.eventTimestampIso ? new Date(dto.eventTimestampIso) : new Date();
    if (Number.isNaN(ts.getTime())) {
      throw new BadRequestException('Invalid eventTimestampIso.');
    }

    return this.ingestInboundCore({
      organizationId,
      channelAccountId: channelAccount.id,
      branchId:
        dto.branchId ??
        channelAccount.branchAssignments[0]?.branchId,
      provider: channelAccount.providerMode === 'OPENWA' ? 'OPENWA_MOCK' : 'OPENWA_MOCK',
      channel: 'WHATSAPP_MOCK',
      providerEventId: dto.providerEventId.trim(),
      providerMessageId: dto.providerMessageId?.trim() || `sim_${Date.now()}`,
      senderRawId: dto.senderRawId.trim(),
      externalThreadId: dto.senderRawId.trim(),
      senderDisplayName: dto.senderDisplayName?.trim() || null,
      bodyText: dto.bodyText,
      messageType: dto.messageType || 'text',
      quotedProviderMessageId: dto.quotedProviderMessageId || null,
      eventTimestamp: ts,
      isSimulated: true,
      rawRedacted: { simulated: true, channelAccountId: channelAccount.id },
      actorUserId,
    });
  }

  /**
   * Core durable inbound processor shared cleanly between real OpenWA webhooks and QA simulator.
   */
  private async ingestInboundCore(input: {
    organizationId: string;
    channelAccountId: string;
    branchId?: string;
    provider: string;
    channel: CrmInboundChannel;
    providerEventId: string;
    providerMessageId?: string | null;
    senderRawId: string;
    externalThreadId: string;
    senderDisplayName?: string | null;
    bodyText: string;
    messageType: string;
    quotedProviderMessageId?: string | null;
    eventTimestamp: Date;
    isSimulated: boolean;
    rawRedacted: Record<string, unknown>;
    actorUserId: string;
  }) {
    const existingEvent = await this.prisma.crmInboundEvent.findUnique({
      where: {
        organizationId_channelAccountId_provider_providerEventId: {
          organizationId: input.organizationId,
          channelAccountId: input.channelAccountId,
          provider: input.provider,
          providerEventId: input.providerEventId,
        },
      },
      include: { classifications: { take: 1 } },
    });
    if (existingEvent) {
      await this.prisma.inboundProcessingAttempt.create({
        data: {
          organizationId: input.organizationId,
          inboundEventId: existingEvent.id,
          attemptNumber: existingEvent.attemptsCount + 1,
          outcome: 'DUPLICATE',
        },
      });
      return {
        idempotentReplay: true,
        isSimulated: existingEvent.isSimulated,
        event: existingEvent,
        conversationId: existingEvent.conversationId,
        leadId: existingEvent.createdLeadId,
        contactId: existingEvent.contactId,
      };
    }

    const cleanBody = sanitizeUntrustedText(input.bodyText, 4000);
    if (!cleanBody) {
      throw new BadRequestException('Inbound bodyText cannot be empty.');
    }
    const cleanName = input.senderDisplayName
      ? sanitizeUntrustedText(input.senderDisplayName, 120)
      : null;

    const defaultPipeline = await this.pipelines.ensureBootstrapped(input.organizationId);
    const { organization, legalEntity } = await this.setupService.resolveEntity(input.organizationId);
    const parsedIdentity = parseChannelSenderIdentity(input.channel, input.senderRawId);
    const optOutEval = this.consentService.evaluateOptOutSignal(cleanBody);

    const rulesRows = await this.prisma.crmClassificationRule.findMany({
      where: { organizationId: input.organizationId, isActive: true },
      orderBy: { priorityOrder: 'asc' },
    });
    const rules: DeterministicRuleInput[] = rulesRows.map((r) => ({
      code: r.code,
      name: r.name,
      languageHint: r.languageHint,
      intentCategory: r.intentCategory,
      patterns: JSON.parse(r.patternsJson) as string[],
      suggestedTags: r.suggestedTagsJson ? (JSON.parse(r.suggestedTagsJson) as string[]) : [],
      suggestedAction: r.suggestedAction,
      ruleStrengthPct: r.ruleStrengthPct,
      priorityOrder: r.priorityOrder,
      version: r.version,
    }));
    const cls = classifyTextAgainstRules(cleanBody, rules);

    const out = await this.prisma.$transaction(async (tx) => {
      const branch = input.branchId
        ? await tx.branch.findFirst({ where: { id: input.branchId, organizationId: input.organizationId } })
        : await tx.branch.findFirst({
            where: { organizationId: input.organizationId },
            orderBy: { createdAt: 'asc' },
          });
      if (!branch) throw new NotFoundException('Branch not found for organization.');

      // Resolve Contact conservatively without merging conflicting household identities
      const methodNormVal =
        parsedIdentity.senderLid?.toLowerCase() ??
        parsedIdentity.normalizedE164 ??
        parsedIdentity.normalizedPhone ??
        input.senderRawId.trim().toLowerCase();

      const matchedMethod = await tx.crmContactMethod.findFirst({
        where: {
          organizationId: input.organizationId,
          normalizedValue: methodNormVal,
          contact: { status: 'ACTIVE' },
        },
        include: { contact: true },
      });

      let contact = matchedMethod?.contact ?? null;
      if (!contact && parsedIdentity.normalizedPhone) {
        const phoneMatches = await tx.crmContact.findMany({
          where: {
            organizationId: input.organizationId,
            status: 'ACTIVE',
            normalizedPhone: parsedIdentity.normalizedPhone,
          },
          take: 2,
        });
        if (phoneMatches.length === 1) {
          const existingName = phoneMatches[0].fullName.trim().toLowerCase();
          if (
            !cleanName ||
            existingName === cleanName.toLowerCase() ||
            existingName.startsWith('con-')
          ) {
            contact = phoneMatches[0];
          }
        }
      }

      if (!contact) {
        const contactCode = await allocateOperationalNumberTx(
          tx,
          organization.id,
          legalEntity.id,
          'CRM_CONTACT',
          'CON',
        );
        contact = await tx.crmContact.create({
          data: {
            organizationId: input.organizationId,
            branchId: branch.id,
            contactCode,
            fullName:
              cleanName ||
              parsedIdentity.normalizedE164 ||
              parsedIdentity.senderLid ||
              contactCode,
            displayPhone: parsedIdentity.normalizedE164,
            normalizedPhone: parsedIdentity.normalizedPhone,
            normalizedE164: parsedIdentity.normalizedE164,
            preferredChannel: 'WHATSAPP',
            sourceChannelOrigin: 'WHATSAPP',
            createdByUserId: input.actorUserId,
          },
        });
      }

      // Also check linked or phone-matched single Customer if contact.customerId is null
      let customerId = contact.customerId;
      if (!customerId && parsedIdentity.normalizedPhone) {
        const custMatches = await tx.customer.findMany({
          where: {
            organizationId: input.organizationId,
            normalizedPhone: parsedIdentity.normalizedPhone,
            status: 'ACTIVE',
          },
          take: 2,
        });
        if (custMatches.length === 1) {
          customerId = custMatches[0].id;
        }
      }

      const methodKind: CrmContactMethodKind = 'WHATSAPP_ID';
      await this.contacts.upsertContactMethodsTx(tx, input.organizationId, contact.id, [
        {
          kind: methodKind,
          rawValue: input.senderRawId.trim(),
          normalizedValue: methodNormVal,
          isPrimary: true,
        },
        ...(parsedIdentity.normalizedPhone && parsedIdentity.normalizedE164
          ? [
              {
                kind: 'PHONE' as CrmContactMethodKind,
                rawValue: parsedIdentity.normalizedE164,
                normalizedValue: parsedIdentity.normalizedE164,
                isPrimary: true,
              },
            ]
          : []),
      ]);

      // Apply Opt-out / STOP suppression or preserve operational enquiry context
      const isOptOut = cls.optOutSignal || optOutEval.status === 'OPT_OUT_CLEAR';
      let optOutCancelledJobs = 0;
      if (isOptOut) {
        const optRes = await this.consentService.recordOptOutTx(tx, {
          organizationId: input.organizationId,
          contactId: contact.id,
          customerId,
          normalizedPhone: parsedIdentity.normalizedPhone,
          externalJid: input.externalThreadId,
          source: 'INBOUND_STOP',
          evidenceText: cleanBody,
          actorUserId: input.actorUserId,
        });
        optOutCancelledJobs = optRes.cancelledJobsCount;
      } else {
        const existingConsent = await tx.crmCommunicationConsent.findFirst({
          where: { organizationId: input.organizationId, contactId: contact.id },
        });
        if (!existingConsent) {
          await tx.crmCommunicationConsent.create({
            data: {
              organizationId: input.organizationId,
              contactId: contact.id,
              customerId,
              operationalOptIn: true,
              preferredChannel: 'WHATSAPP',
              globalOptOut: false,
              consentSource: 'INBOUND_ENQUIRY',
              consentedAt: input.eventTimestamp,
              updatedByUserId: input.actorUserId,
            },
          });
        }
      }

      // Distinguish Existing Customer/Member Support vs New Sales Enquiry Lead!
      const isExistingMemberSupport =
        Boolean(customerId) &&
        ['INVOICE_PAYMENT', 'PAYMENT_ENQUIRY', 'EXISTING_MEMBER_SUPPORT', 'COMPLAINT', 'CANCELLATION', 'GENERAL_SUPPORT'].includes(
          cls.detectedIntent,
        );

      let lead = await tx.crmLeadRecord.findFirst({
        where: {
          organizationId: input.organizationId,
          contactId: contact.id,
          branchId: branch.id,
          status: { in: ['OPEN', 'QUALIFIED'] },
        },
        orderBy: { createdAt: 'desc' },
      });

      let leadAssignedUserId = lead?.assignedToUserId ?? null;
      if (!lead && !isExistingMemberSupport && !isOptOut) {
        // Assign via active Round-Robin/Branch rule cleanly if configured
        const rrRule = await tx.crmAssignmentRule.findFirst({
          where: {
            organizationId: input.organizationId,
            isActive: true,
            OR: [{ branchId: null }, { branchId: branch.id }],
          },
          orderBy: { createdAt: 'asc' },
        });
        if (rrRule) {
          const pool = JSON.parse(rrRule.eligibleUserIdsJson || '[]') as string[];
          if (pool.length > 0) {
            const idx = rrRule.roundRobinCursor % pool.length;
            leadAssignedUserId = pool[idx];
            await tx.crmAssignmentRule.update({
              where: { id: rrRule.id },
              data: { roundRobinCursor: idx + 1 },
            });
          }
        }

        const firstStage =
          defaultPipeline.stages.find((s) => s.code === 'NEW_LEAD') ?? defaultPipeline.stages[0];
        const leadNumber = await allocateOperationalNumberTx(
          tx,
          organization.id,
          legalEntity.id,
          'CRM_LEAD',
          'LD',
        );
        lead = await tx.crmLeadRecord.create({
          data: {
            organizationId: input.organizationId,
            branchId: branch.id,
            contactId: contact.id,
            customerId,
            pipelineId: defaultPipeline.id,
            currentStageId: firstStage.id,
            leadNumber,
            fullName: cleanName || contact.fullName,
            displayPhone: parsedIdentity.normalizedE164 ?? contact.displayPhone,
            normalizedPhone: parsedIdentity.normalizedPhone ?? contact.normalizedPhone,
            normalizedE164: parsedIdentity.normalizedE164 ?? contact.normalizedE164,
            preferredChannel: 'WHATSAPP',
            originalSource: 'WHATSAPP',
            latestSource: 'WHATSAPP',
            sourceReference: input.senderRawId.trim(),
            assignedToUserId: leadAssignedUserId,
            enquiryAt: input.eventTimestamp,
            membershipInterest: sanitizeUntrustedText(cleanBody, 150),
            ptInterest: cls.detectedIntent === 'PERSONAL_TRAINING',
            nextFollowUpAt: new Date(input.eventTimestamp.getTime() + 30 * 60000),
            reviewRequired: cls.reviewRequired || optOutEval.status === 'REVIEW_REQUIRED',
            detectedIntent: cls.detectedIntent,
            classificationVersion: cls.classifierVersion,
            createdByUserId: input.actorUserId,
          },
        });

        // Auto-create initial follow-up task for genuine new enquiry
        await tx.crmFollowUpTask.create({
          data: {
            organizationId: input.organizationId,
            branchId: branch.id,
            leadId: lead.id,
            contactId: contact.id,
            customerId,
            title: `WhatsApp Enquiry Follow-up: ${lead.fullName} (${cls.detectedIntent})`,
            dueAt: new Date(input.eventTimestamp.getTime() + 30 * 60000),
            slaDueAt: new Date(input.eventTimestamp.getTime() + 60 * 60000),
            priority: cls.detectedIntent === 'TRIAL_REQUEST' ? 'HIGH' : 'MEDIUM',
            assignedToUserId: leadAssignedUserId,
            createdByUserId: input.actorUserId,
          },
        });
      }

      const categoryTag = isOptOut
        ? 'OPTOUT'
        : isExistingMemberSupport
          ? cls.detectedIntent.includes('PAYMENT') || cls.detectedIntent.includes('INVOICE')
            ? 'PAYMENTS'
            : 'EXISTING_MEMBER'
          : cls.detectedIntent === 'MEMBERSHIP_RENEWAL'
            ? 'RENEWALS'
            : 'NEW_LEAD';

      // Upsert account-scoped BusinessConversation
      const existingConv = await tx.businessConversation.findUnique({
        where: {
          organizationId_channelAccountId_externalThreadId: {
            organizationId: input.organizationId,
            channelAccountId: input.channelAccountId,
            externalThreadId: input.externalThreadId,
          },
        },
      });

      const conversation = existingConv
        ? await tx.businessConversation.update({
            where: { id: existingConv.id },
            data: {
              branchId: existingConv.branchId ?? branch.id,
              contactId: contact.id,
              customerId: customerId ?? existingConv.customerId,
              leadId: lead?.id ?? existingConv.leadId,
              assignedToUserId: existingConv.assignedToUserId ?? leadAssignedUserId,
              status: 'OPEN',
              categoryTag,
              unreadCount: { increment: 1 },
              lastMessagePreview: cleanBody.slice(0, 140),
              lastMessageAt: input.eventTimestamp,
              lastInboundAt: input.eventTimestamp,
            },
          })
        : await tx.businessConversation.create({
            data: {
              organizationId: input.organizationId,
              branchId: branch.id,
              channelAccountId: input.channelAccountId,
              externalThreadId: input.externalThreadId,
              title: contact.fullName,
              contactId: contact.id,
              customerId,
              leadId: lead?.id ?? null,
              assignedToUserId: leadAssignedUserId,
              status: 'OPEN',
              priority:
                cls.detectedIntent === 'COMPLAINT' || cls.detectedIntent === 'TRIAL_REQUEST'
                  ? 'HIGH'
                  : 'NORMAL',
              categoryTag,
              tagsJson: JSON.stringify(cls.suggestedTags ?? []),
              unreadCount: 1,
              lastMessagePreview: cleanBody.slice(0, 140),
              lastMessageAt: input.eventTimestamp,
              lastInboundAt: input.eventTimestamp,
              isSimulated: input.isSimulated,
            },
          });

      await tx.conversationParticipant.upsert({
        where: {
          conversationId_externalId: {
            conversationId: conversation.id,
            externalId: input.senderRawId.trim(),
          },
        },
        create: {
          organizationId: input.organizationId,
          conversationId: conversation.id,
          externalId: input.senderRawId.trim(),
          displayName: contact.fullName,
          contactId: contact.id,
          customerId,
          resolvedVia: parsedIdentity.senderLid ? 'LID' : 'DIRECT_JID',
        },
        update: {
          contactId: contact.id,
          customerId,
        },
      });

      // Resolve quoted reply link if present
      let replyToMessageId: string | null = null;
      if (input.quotedProviderMessageId) {
        const quoted = await tx.businessMessage.findFirst({
          where: {
            organizationId: input.organizationId,
            conversationId: conversation.id,
            providerMessageId: input.quotedProviderMessageId,
          },
          select: { id: true },
        });
        replyToMessageId = quoted?.id ?? null;
      }

      const inboundMsg = await tx.businessMessage.create({
        data: {
          organizationId: input.organizationId,
          conversationId: conversation.id,
          direction: 'INBOUND',
          messageKind: this.mapInboundKind(input.messageType),
          isInternalNote: false,
          senderActorType: 'CUSTOMER',
          senderDisplay: contact.fullName,
          bodyText: cleanBody,
          replyToMessageId,
          quotedProviderMessageId: input.quotedProviderMessageId ?? null,
          providerMessageId: input.providerMessageId ?? null,
          externalEventId: input.providerEventId,
          state: 'DELIVERED',
          isSimulated: input.isSimulated,
          occurredAt: input.eventTimestamp,
        },
      });

      await tx.messageDeliveryEvent.create({
        data: {
          organizationId: input.organizationId,
          messageId: inboundMsg.id,
          toState: 'DELIVERED',
          evidenceSource: input.isSimulated ? 'MOCK_PROVIDER' : 'OPENWA_WEBHOOK_INBOUND',
          detail: 'Inbound customer message persisted.',
          occurredAt: input.eventTimestamp,
        },
      });

      // Mirror into Phase 5 CrmInboundEvent + Classification + Factual Draft Reply
      const inboundEvent = await tx.crmInboundEvent.create({
        data: {
          organizationId: input.organizationId,
          branchId: branch.id,
          channel: input.channel,
          provider: input.provider,
          channelAccountId: input.channelAccountId,
          channelAccountRefId: input.channelAccountId,
          conversationId: conversation.id,
          providerEventId: input.providerEventId,
          providerMessageId: input.providerMessageId ?? null,
          senderRawId: input.senderRawId.trim(),
          senderNormalizedPhone: parsedIdentity.normalizedPhone,
          senderLid: parsedIdentity.senderLid,
          senderDisplayName: cleanName,
          messageType: input.messageType,
          bodyText: cleanBody,
          rawPayloadRedactedJson: JSON.stringify(input.rawRedacted),
          eventTimestamp: input.eventTimestamp,
          isSimulated: input.isSimulated,
          processingStatus: input.isSimulated ? 'PROCESSED_MOCK' : 'PROCESSED',
          attemptsCount: 1,
          contactId: contact.id,
          customerId,
          createdLeadId: lead?.id ?? null,
        },
      });

      await tx.inboundProcessingAttempt.create({
        data: {
          organizationId: input.organizationId,
          inboundEventId: inboundEvent.id,
          attemptNumber: 1,
          outcome: 'PROCESSED',
        },
      });

      const clsRow = await tx.crmClassificationResult.create({
        data: {
          organizationId: input.organizationId,
          leadId: lead?.id ?? null,
          inboundEventId: inboundEvent.id,
          rawText: cleanBody,
          detectedIntent: cls.detectedIntent,
          secondaryIntent: cls.secondaryIntent,
          ruleStrengthLabel: cls.ruleStrengthLabel,
          confidenceScore: cls.confidenceScore,
          matchedRuleCode: cls.matchedRuleCode,
          suggestedTagsJson: JSON.stringify(cls.suggestedTags),
          suggestedAction: cls.suggestedAction,
          suggestedStageCode: cls.suggestedStageCode,
          reviewRequired: cls.reviewRequired || optOutEval.status === 'REVIEW_REQUIRED',
          classifierVersion: cls.classifierVersion,
          providerKind: 'DETERMINISTIC',
        },
      });

      const suggestedDraftText = await this.buildFactualDraftTx(
        tx,
        input.organizationId,
        branch.name,
        cls.detectedIntent,
        isOptOut,
      );

      await tx.crmMessageDraft.create({
        data: {
          organizationId: input.organizationId,
          leadId: lead?.id ?? null,
          channel: input.channel,
          draftBody: suggestedDraftText,
          source: 'RULE_SUGGESTION',
          status: 'DRAFT',
          createdByUserId: input.actorUserId,
        },
      });

      await tx.crmActivity.create({
        data: {
          organizationId: input.organizationId,
          contactId: contact.id,
          leadId: lead?.id ?? null,
          customerId,
          kind: isOptOut ? 'SYSTEM_AUTOMATION' : 'ENQUIRY_INBOUND',
          summary: `${input.isSimulated ? '[SIMULATED WHATSAPP]' : '[OPENWA WHATSAPP]'} ${cleanBody.slice(0, 110)}`,
          detail: `Intent: ${cls.detectedIntent} (${cls.confidenceScore}%)`,
          systemSource: input.provider,
          isVerifiedIntegration: !input.isSimulated,
          referenceType: 'BUSINESS_MESSAGE',
          referenceId: inboundMsg.id,
          actorUserId: input.actorUserId,
          occurredAt: input.eventTimestamp,
        },
      });

      await tx.channelAccount.update({
        where: { id: input.channelAccountId },
        data: { lastInboundAt: input.eventTimestamp },
      });

      return {
        conversation,
        inboundMsg,
        inboundEvent,
        contact,
        lead,
        classification: clsRow,
        suggestedDraftText,
        isOptOut,
        optOutCancelledJobs,
      };
    });

    this.gateway.publishEvent(input.organizationId, 'inbox:message', {
      conversationId: out.conversation.id,
      messageId: out.inboundMsg.id,
      direction: 'INBOUND',
      leadId: out.lead?.id ?? null,
    });

    await this.auditService.record({
      organizationId: input.organizationId,
      branchId: out.conversation.branchId ?? undefined,
      actorUserId: input.actorUserId,
      action: input.isSimulated ? 'INBOX_INBOUND_SIMULATED' : 'INBOX_OPENWA_INBOUND_PROCESSED',
      resourceType: 'BUSINESS_CONVERSATION',
      resourceId: out.conversation.id,
      metadata: {
        messageId: out.inboundMsg.id,
        leadId: out.lead?.id ?? null,
        isOptOut: out.isOptOut,
        cancelledJobs: out.optOutCancelledJobs,
        isSimulated: input.isSimulated,
      },
    });

    return {
      idempotentReplay: false,
      isSimulated: input.isSimulated,
      conversationId: out.conversation.id,
      messageId: out.inboundMsg.id,
      contactId: out.contact.id,
      leadId: out.lead?.id ?? null,
      classification: out.classification,
      suggestedDraftText: out.suggestedDraftText,
      optOutTriggered: out.isOptOut,
      optOutCancelledJobs: out.optOutCancelledJobs,
    };
  }

  private mapInboundKind(typeStr: string): BusinessMessageKind {
    const t = (typeStr || '').toLowerCase();
    if (t === 'image') return 'IMAGE';
    if (t === 'document') return 'DOCUMENT';
    if (t === 'audio' || t === 'voice' || t === 'ptt') return 'AUDIO';
    if (t === 'video') return 'VIDEO';
    return 'TEXT';
  }

  private async buildFactualDraftTx(
    tx: Prisma.TransactionClient,
    organizationId: string,
    branchName: string,
    intent: string,
    optOutSignal: boolean,
  ): Promise<string> {
    if (optOutSignal || intent === 'CANCELLATION') {
      return 'Your opt-out / STOP preference has been applied immediately. Promotional and reminder messages are cancelled.';
    }
    if (intent === 'MEMBERSHIP_PRICING') {
      const plans = await tx.membershipPlan.findMany({
        where: { organizationId, isActive: true },
        orderBy: { pricePaise: 'asc' },
        take: 3,
      });
      if (plans.length > 0) {
        const org = await tx.organization.findUniqueOrThrow({ where: { id: organizationId } });
        const summary = plans
          .map(
            (p) =>
              `${p.name}: ${org.baseCurrency} ${toMoney(p.pricePaise, org.baseCurrency, org.currencyExponent).amountDecimal}`,
          )
          .join(' | ');
        return `Thank you for contacting ${branchName}. Current active membership plans: ${summary}. Would you like a formal quotation or a branch tour?`;
      }
      return `Thank you for contacting ${branchName}. Please let us know which branch or membership duration you prefer so our team can share an exact quotation.`;
    }
    if (intent === 'TRIAL_REQUEST') {
      return `We can schedule a trial visit at ${branchName}. Please share your preferred date and time slot.`;
    }
    if (intent === 'PERSONAL_TRAINING') {
      return `Thank you for enquiring about Personal Training at ${branchName}. Our coach coordinator can share trainer availability for a consultation.`;
    }
    if (intent === 'PAYMENT_ENQUIRY' || intent === 'INVOICE_PAYMENT') {
      return `Thank you. A billing staff member will review your verified invoice balance and share your official PDF invoice or payment receipt shortly.`;
    }
    return `Thank you for messaging ${branchName}. Our reception team has received your enquiry and will respond with verified details shortly.`;
  }

  async listConversations(
    organizationId: string,
    actorUserId: string,
    query: {
      view?: string;
      status?: string;
      branchId?: string;
      channelAccountId?: string;
      channelType?: string;
      windowStatus?: string;
      search?: string;
      limit?: number;
    },
    ownerCtx?: OwnerResolvedContext,
  ) {
    const effBranch = ownerCtx
      ? resolveEffectiveBranchFilter(ownerCtx, query.branchId, true)
      : query.branchId;

    const now = new Date();
    const channelTypeFilter =
      query.channelType &&
      (query.channelType === 'WHATSAPP_OPENWA' ||
        query.channelType === 'INSTAGRAM_META')
        ? (query.channelType as MessagingChannelType)
        : undefined;

    const windowStatusUpper = (query.windowStatus || '').toUpperCase();
    const windowWhere: Prisma.BusinessConversationWhereInput =
      windowStatusUpper === 'OPEN_WINDOW'
        ? { windowExpiresAt: { gt: now } }
        : windowStatusUpper === 'AD_EXTENDED_7D'
          ? { windowSource: 'AD_CLICK_7D', windowExpiresAt: { gt: now } }
          : windowStatusUpper === 'EXPIRED'
            ? {
                channelType: MessagingChannelType.INSTAGRAM_META,
                OR: [{ windowExpiresAt: null }, { windowExpiresAt: { lte: now } }],
              }
            : {};

    const where: Prisma.BusinessConversationWhereInput = {
      organizationId,
      ...(effBranch
        ? { OR: [{ branchId: effBranch }, { branchId: null }] }
        : ownerCtx && !ownerCtx.hasAllBranchAccess
          ? { branchId: { in: ownerCtx.allowedBranchIds } }
          : {}),
      ...(query.channelAccountId ? { channelAccountId: query.channelAccountId } : {}),
      ...(channelTypeFilter ? { channelType: channelTypeFilter } : {}),
      ...windowWhere,
      ...(query.status ? { status: query.status as BusinessConversationStatus } : {}),
      ...(query.search
        ? {
            OR: [
              { title: { contains: query.search, mode: 'insensitive' } },
              { externalThreadId: { contains: query.search, mode: 'insensitive' } },
              { lastMessagePreview: { contains: query.search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const view = (query.view || 'ALL').toUpperCase();
    if (view === 'UNREAD') where.unreadCount = { gt: 0 };
    else if (view === 'ASSIGNED_TO_ME' || view === 'MINE') where.assignedToUserId = actorUserId;
    else if (view === 'UNASSIGNED') where.assignedToUserId = null;
    else if (view === 'HIGH_PRIORITY') where.priority = 'HIGH';
    else if (view === 'NEW_LEADS') where.categoryTag = 'NEW_LEAD';
    else if (view === 'EXISTING_MEMBERS') where.categoryTag = 'EXISTING_MEMBER';
    else if (view === 'PAYMENTS') where.categoryTag = 'PAYMENTS';
    else if (view === 'RENEWALS') where.categoryTag = 'RENEWALS';
    else if (view === 'REVIEW') where.categoryTag = 'OPTOUT';
    else if (view === 'RESOLVED') where.status = 'RESOLVED';
    else if (view === 'ARCHIVED') where.status = 'ARCHIVED';
    else if (view === 'NEEDS_FOLLOWUP') {
      where.status = 'OPEN';
      where.unreadCount = { gt: 0 };
    }

    const conversations = await this.prisma.businessConversation.findMany({
      where,
      include: {
        branch: { select: { id: true, code: true, name: true } },
        channelAccount: {
          select: {
            id: true,
            displayName: true,
            channelType: true,
            providerMode: true,
            engine: true,
            connectionState: true,
            maskedPhoneNumber: true,
          },
        },
        assignedTo: { select: { id: true, name: true } },
        activeResponder: { select: { id: true, name: true } },
        contact: { select: { id: true, contactCode: true, fullName: true, displayPhone: true } },
        customer: { select: { id: true, customerCode: true, fullName: true } },
        lead: {
          select: {
            id: true,
            leadNumber: true,
            status: true,
            detectedIntent: true,
            currentStage: { select: { name: true, code: true } },
          },
        },
        referrals: {
          orderBy: { firstInboundAt: 'desc' },
          take: 1,
          select: {
            id: true,
            sourceType: true,
            adId: true,
            adTitle: true,
            isAdExtended7d: true,
          },
        },
      },
      orderBy: { lastMessageAt: 'desc' },
      take: Math.min(100, Math.max(1, query.limit ?? 50)),
    });

    const scopeWhere: Prisma.BusinessConversationWhereInput = {
      organizationId,
      ...(effBranch
        ? { OR: [{ branchId: effBranch }, { branchId: null }] }
        : ownerCtx && !ownerCtx.hasAllBranchAccess
          ? { branchId: { in: ownerCtx.allowedBranchIds } }
          : {}),
    };
    const [openCount, unreadCount, unassignedCount, optOutReviewCount] = await Promise.all([
      this.prisma.businessConversation.count({
        where: { ...scopeWhere, status: 'OPEN' },
      }),
      this.prisma.businessConversation.count({
        where: { ...scopeWhere, status: 'OPEN', unreadCount: { gt: 0 } },
      }),
      this.prisma.businessConversation.count({
        where: { ...scopeWhere, status: 'OPEN', assignedToUserId: null },
      }),
      this.prisma.businessConversation.count({
        where: { ...scopeWhere, categoryTag: 'OPTOUT' },
      }),
    ]);

    return {
      conversations,
      counts: {
        open: openCount,
        unread: unreadCount,
        unassigned: unassignedCount,
        optOutReview: optOutReviewCount,
      },
    };
  }

  async getConversationDetail(
    organizationId: string,
    conversationId: string,
    actorUserId: string,
    ownerCtx: OwnerResolvedContext,
    messageSearch?: string,
  ) {
    const conv = await this.prisma.businessConversation.findFirst({
      where: { id: conversationId, organizationId },
      include: {
        organization: { select: { baseCurrency: true, currencyExponent: true } },
        branch: { select: { id: true, code: true, name: true } },
        channelAccount: {
          select: {
            id: true,
            displayName: true,
            channelType: true,
            providerMode: true,
            engine: true,
            connectionState: true,
            outgoingPaused: true,
            capabilitiesJson: true,
          },
        },
        assignedTo: { select: { id: true, name: true, email: true } },
        activeResponder: { select: { id: true, name: true } },
        contact: {
          include: {
            methods: true,
            consents: { take: 1 },
          },
        },
        lead: {
          include: {
            currentStage: true,
            assignedTo: { select: { id: true, name: true } },
            tasks: {
              where: { status: { in: ['OPEN', 'IN_PROGRESS', 'WAITING'] } },
              orderBy: { dueAt: 'asc' },
              take: 5,
            },
            quotations: {
              orderBy: { createdAt: 'desc' },
              take: 5,
              select: { id: true, quotationNumber: true, status: true, grandTotalPaise: true, expiryDate: true },
            },
            messageDrafts: { orderBy: { createdAt: 'desc' }, take: 3 },
          },
        },
      },
    });
    if (!conv) throw new NotFoundException('Conversation not found.');
    if (conv.branchId && !ownerCtx.hasAllBranchAccess && !ownerCtx.allowedBranchIds.includes(conv.branchId)) {
      throw new ForbiddenException('Branch access denied for this conversation.');
    }

    const resolvedCustomerId =
      conv.customerId ?? conv.contact?.customerId ?? conv.lead?.customerId ?? null;

    // Track read marker + gentle active responder indicator (+ backfill converted customer link)
    await this.prisma.$transaction([
      this.prisma.conversationReadState.upsert({
        where: { conversationId_userId: { conversationId: conv.id, userId: actorUserId } },
        create: { organizationId, conversationId: conv.id, userId: actorUserId },
        update: { lastReadAt: new Date() },
      }),
      this.prisma.businessConversation.update({
        where: { id: conv.id },
        data: {
          unreadCount: 0,
          activeResponderUserId: actorUserId,
          activeResponderAt: new Date(),
          ...(!conv.customerId && resolvedCustomerId ? { customerId: resolvedCustomerId } : {}),
        },
      }),
    ]);

    const messages = await this.prisma.businessMessage.findMany({
      where: {
        organizationId,
        conversationId: conv.id,
        ...(messageSearch
          ? { bodyText: { contains: messageSearch, mode: 'insensitive' } }
          : {}),
      },
      include: {
        sender: { select: { id: true, name: true } },
        replyTo: { select: { id: true, bodyText: true, direction: true, senderDisplay: true } },
        attachments: {
          select: {
            id: true,
            originalFilename: true,
            mimeType: true,
            sizeBytes: true,
            scanStatus: true,
          },
        },
        deliveryEvents: { orderBy: { occurredAt: 'asc' } },
      },
      orderBy: { occurredAt: 'asc' },
      take: 150,
    });

    // Respect customer financial privacy/permissions: only populate invoice/outstanding if permitted!
    const canSeeFinance =
      ownerCtx.permissions.includes('BILLING_READ') || ownerCtx.permissions.includes('DEBT_READ');
    const cur = conv.organization.baseCurrency;
    const exp = conv.organization.currencyExponent;

    let customerContext: Record<string, unknown> | null = null;
    if (resolvedCustomerId) {
      const cust = await this.prisma.customer.findFirst({
        where: { id: resolvedCustomerId, organizationId },
        include: {
          contracts: {
            orderBy: { startDate: 'desc' },
            take: 2,
            select: {
              id: true,
              contractNumber: true,
              planNameSnapshot: true,
              status: true,
              startDate: true,
              endDate: true,
            },
          },
          invoices: canSeeFinance
            ? {
                orderBy: { issueDate: 'desc' },
                take: 5,
                select: {
                  id: true,
                  invoiceNumber: true,
                  draftNumber: true,
                  status: true,
                  paymentStatus: true,
                  grandTotalPaise: true,
                  outstandingPaise: true,
                  dueDate: true,
                },
              }
            : false,
        },
      });
      if (cust) {
        const openInvoices = canSeeFinance && Array.isArray(cust.invoices) ? cust.invoices : [];
        const totalOutstandingPaise = openInvoices
          .filter((i) => i.status === 'POSTED')
          .reduce((acc, i) => acc + i.outstandingPaise, 0n);

        customerContext = {
          id: cust.id,
          customerCode: cust.customerCode,
          fullName: cust.fullName,
          communicationConsent: cust.communicationConsent,
          memberships: cust.contracts,
          financialAuthorized: canSeeFinance,
          outstandingTotal: canSeeFinance ? toMoney(totalOutstandingPaise, cur, exp) : null,
          invoices: canSeeFinance
            ? openInvoices.map((i) => ({
                id: i.id,
                invoiceNumber: i.invoiceNumber ?? i.draftNumber,
                status: i.status,
                paymentStatus: i.paymentStatus,
                dueDate: i.dueDate,
                grandTotal: toMoney(i.grandTotalPaise, cur, exp),
                outstanding: toMoney(i.outstandingPaise, cur, exp),
              }))
            : null,
        };
      }
    }

    const [activeSuppression, referrals, windowEvents, externalIdentity] =
      await Promise.all([
        this.prisma.contactSuppression.findFirst({
          where: {
            organizationId,
            isActive: true,
            OR: [
              ...(conv.contactId ? [{ contactId: conv.contactId }] : []),
              ...(conv.customerId ? [{ customerId: conv.customerId }] : []),
            ],
          },
        }),
        this.prisma.communicationReferral.findMany({
          where: { organizationId, conversationId: conv.id },
          orderBy: { firstInboundAt: 'desc' },
          take: 10,
        }),
        this.prisma.messagingWindowEvent.findMany({
          where: { organizationId, conversationId: conv.id },
          orderBy: { evaluatedAt: 'desc' },
          take: 10,
        }),
        this.prisma.externalContactIdentity.findUnique({
          where: {
            organizationId_channelType_externalScopedId: {
              organizationId,
              channelType: conv.channelType,
              externalScopedId: conv.externalThreadId,
            },
          },
          include: {
            contact: { select: { id: true, contactCode: true, fullName: true } },
            customer: { select: { id: true, customerCode: true, fullName: true } },
          },
        }),
      ]);

    const instagramPolicy =
      conv.channelType === MessagingChannelType.INSTAGRAM_META
        ? await this.instagramPolicy.evaluateOutbound({
            organizationId,
            channelAccountId: conv.channelAccountId,
            conversationId: conv.id,
            actorUserId,
            messageKind: 'TEXT',
            purpose: 'ENQUIRY',
            isManualHumanReply: true,
            requestHumanAgentTag: false,
            recordAuditEvent: false,
          })
        : null;

    const leadSafe = conv.lead
      ? {
          ...conv.lead,
          estimatedValue: toMoney(conv.lead.estimatedValuePaise, cur, exp),
          estimatedValuePaise: undefined,
          quotations: conv.lead.quotations.map((q) => ({
            ...q,
            total: toMoney(q.grandTotalPaise, cur, exp),
            grandTotalPaise: undefined,
          })),
        }
      : null;

    return {
      conversation: {
        ...conv,
        organization: undefined,
        lead: leadSafe,
      },
      messages,
      customerContext,
      suppression: activeSuppression,
      referrals,
      windowEvents,
      externalIdentity,
      instagramPolicy,
    };
  }

  async assignConversation(
    organizationId: string,
    actorUserId: string,
    conversationId: string,
    dto: AssignConversationDto,
  ) {
    const conv = await this.prisma.businessConversation.findFirst({
      where: { id: conversationId, organizationId },
    });
    if (!conv) throw new NotFoundException('Conversation not found.');

    if (dto.assignedToUserId) {
      const mem = await this.prisma.orgMembership.findFirst({
        where: { organizationId, userId: dto.assignedToUserId, isActive: true, revokedAt: null },
      });
      if (!mem) throw new BadRequestException('Assignee has no active membership in organization.');
    }

    const updated = await this.prisma.businessConversation.update({
      where: { id: conv.id },
      data: { assignedToUserId: dto.assignedToUserId || null },
    });
    await this.auditService.record({
      organizationId,
      branchId: conv.branchId ?? undefined,
      actorUserId,
      action: 'INBOX_CONVERSATION_ASSIGNED',
      resourceType: 'BUSINESS_CONVERSATION',
      resourceId: conv.id,
      metadata: { assignedToUserId: updated.assignedToUserId },
    });
    this.gateway.publishEvent(organizationId, 'inbox:conversation', {
      conversationId: updated.id,
      assignedToUserId: updated.assignedToUserId,
    });
    return updated;
  }

  async updateConversationStatus(
    organizationId: string,
    actorUserId: string,
    conversationId: string,
    dto: UpdateConversationDto,
  ) {
    const conv = await this.prisma.businessConversation.findFirst({
      where: { id: conversationId, organizationId },
    });
    if (!conv) throw new NotFoundException('Conversation not found.');

    const updated = await this.prisma.businessConversation.update({
      where: { id: conv.id },
      data: {
        ...(dto.status !== undefined
          ? { status: dto.status, resolvedAt: dto.status === 'RESOLVED' ? new Date() : null }
          : {}),
        ...(dto.priority !== undefined ? { priority: dto.priority } : {}),
        ...(dto.categoryTag !== undefined ? { categoryTag: dto.categoryTag.trim() } : {}),
        ...(dto.tags !== undefined ? { tagsJson: JSON.stringify(dto.tags) } : {}),
      },
    });
    await this.auditService.record({
      organizationId,
      branchId: conv.branchId ?? undefined,
      actorUserId,
      action: 'INBOX_CONVERSATION_UPDATED',
      resourceType: 'BUSINESS_CONVERSATION',
      resourceId: conv.id,
      metadata: { status: updated.status, priority: updated.priority },
    });
    this.gateway.publishEvent(organizationId, 'inbox:conversation', {
      conversationId: updated.id,
      status: updated.status,
    });
    return updated;
  }

  /**
   * Handles both private staff internal notes (`isInternalNote: true`, NEVER sent externally)
   * and external customer replies (queued into durable OutboundMessageJob).
   */
  async sendConversationMessage(
    organizationId: string,
    actorUserId: string,
    conversationId: string,
    dto: SendInboxMessageDto,
    ownerCtx: OwnerResolvedContext,
  ) {
    const conv = await this.prisma.businessConversation.findFirst({
      where: { id: conversationId, organizationId },
      include: { channelAccount: true },
    });
    if (!conv) throw new NotFoundException('Conversation not found.');
    if (conv.branchId && !ownerCtx.hasAllBranchAccess && !ownerCtx.allowedBranchIds.includes(conv.branchId)) {
      throw new ForbiddenException('Branch access denied for this conversation.');
    }

    let finalBody = (dto.bodyText ?? '').trim();
    let templateVersionId: string | null = null;
    if (dto.templateId) {
      const tpl = await this.prisma.messageTemplate.findFirst({
        where: { id: dto.templateId, organizationId },
        include: { versions: { orderBy: { versionNumber: 'desc' }, take: 1 } },
      });
      if (!tpl || !tpl.versions[0]) {
        throw new NotFoundException('Selected template not found.');
      }
      const latestVer = tpl.versions[0];
      if (!latestVer.isApproved) {
        throw new ConflictException('Template version must be approved before sending.');
      }
      const rendered = this.templatesService.renderDeterministic(
        latestVer.bodyText,
        dto.templateVariables ?? {},
      );
      finalBody = rendered.renderedText;
      templateVersionId = latestVer.id;
    }

    if (!finalBody) {
      throw new BadRequestException('Message text or templateId is required.');
    }

    // Internal Notes: saved inside BusinessMessage history ONLY, zero external queue job!
    if (dto.isInternalNote) {
      if (!ownerCtx.permissions.includes('INTERNAL_NOTE_CREATE')) {
        throw new ForbiddenException('Missing INTERNAL_NOTE_CREATE permission.');
      }
      const noteMsg = await this.prisma.businessMessage.create({
        data: {
          organizationId,
          conversationId: conv.id,
          direction: 'OUTBOUND',
          messageKind: 'NOTE',
          isInternalNote: true,
          senderActorType: 'STAFF',
          senderUserId: actorUserId,
          bodyText: finalBody,
          state: 'DELIVERED',
          isSimulated: conv.isSimulated,
        },
        include: { sender: { select: { id: true, name: true } } },
      });
      this.gateway.publishEvent(organizationId, 'inbox:message', {
        conversationId: conv.id,
        messageId: noteMsg.id,
        isInternalNote: true,
      });
      return { internalNote: true, message: noteMsg };
    }

    // Check consent & policy upfront before even queuing
    const eligibility = await this.consentService.checkOutboundEligibility({
      organizationId,
      channelAccountId: conv.channelAccountId,
      recipientAddress: conv.externalThreadId,
      contactId: conv.contactId,
      customerId: conv.customerId,
      scope: 'OPERATIONAL',
      ignoreQuietHours: true, // Staff reply to open conversation ignores promotional quiet hours
    });
    if (!eligibility.eligible) {
      throw new ConflictException(
        `${eligibility.reasonCode}: ${eligibility.reasonDetail ?? 'Message blocked by communication policy.'}`,
      );
    }

    let policyTagUsed: string | null = null;
    if (conv.channelType === MessagingChannelType.INSTAGRAM_META) {
      const igPolicy = await this.instagramPolicy.evaluateOutbound({
        organizationId,
        channelAccountId: conv.channelAccountId,
        conversationId: conv.id,
        actorUserId,
        messageKind: 'TEXT',
        purpose: 'ENQUIRY',
        isManualHumanReply: true,
        requestHumanAgentTag: Boolean(dto.useHumanAgentTag),
        recordAuditEvent: true,
      });
      if (!igPolicy.allowed) {
        throw new ConflictException(`${igPolicy.outcome}: ${igPolicy.reasonDetail}`);
      }
      policyTagUsed = igPolicy.policyTagUsed;
    }

    const idempotencyKey =
      dto.idempotencyKey?.trim() ||
      `conv:${conv.id}:${crypto.randomBytes(6).toString('hex')}`;

    const existingIdem = await this.prisma.outboundMessageJob.findUnique({
      where: { organizationId_idempotencyKey: { organizationId, idempotencyKey } },
    });
    if (existingIdem) {
      return {
        idempotentReplay: true,
        job: existingIdem,
      };
    }

    let quotedProviderMessageId: string | null = null;
    if (dto.replyToMessageId) {
      const targetReply = await this.prisma.businessMessage.findFirst({
        where: { id: dto.replyToMessageId, organizationId, conversationId: conv.id },
      });
      quotedProviderMessageId = targetReply?.providerMessageId ?? null;
    }

    let attachmentMeta: {
      attachmentId: string;
      messageKind: BusinessMessageKind;
      filename: string;
      mimeType: string;
    } | null = null;
    if (dto.attachmentId) {
      const att = await this.prisma.messageAttachment.findFirst({
        where: { id: dto.attachmentId, organizationId },
        include: { message: true },
      });
      if (!att) throw new NotFoundException('Staged attachment not found.');
      if (
        conv.channelType === MessagingChannelType.INSTAGRAM_META &&
        (att.message.messageKind === 'DOCUMENT' ||
          att.mimeType === 'application/pdf')
      ) {
        throw new BadRequestException(
          'Direct PDF/document attachments are not supported on Instagram Messaging API. Issue a protected Document Access link instead.',
        );
      }
      attachmentMeta = {
        attachmentId: att.id,
        messageKind: att.message.messageKind,
        filename: att.originalFilename,
        mimeType: att.mimeType,
      };
    }

    const now = new Date();
    const { msg, job } = await this.prisma.$transaction(async (tx) => {
      const m = await tx.businessMessage.create({
        data: {
          organizationId,
          conversationId: conv.id,
          direction: 'OUTBOUND',
          messageKind: attachmentMeta?.messageKind ?? 'TEXT',
          isInternalNote: false,
          senderActorType: 'STAFF',
          senderUserId: actorUserId,
          bodyText: finalBody,
          replyToMessageId: dto.replyToMessageId ?? null,
          quotedProviderMessageId,
          policyTagUsed,
          state: 'QUEUED',
          templateVersionId,
          idempotencyKey,
          isSimulated: conv.channelAccount.providerMode === 'MOCK',
          occurredAt: now,
        },
      });
      await tx.messageDeliveryEvent.create({
        data: {
          organizationId,
          messageId: m.id,
          toState: 'QUEUED',
          evidenceSource: 'QUEUE_WORKER',
          detail: 'Queued into durable OutboundMessageJob.',
          occurredAt: now,
        },
      });

      const j = await tx.outboundMessageJob.create({
        data: {
          organizationId,
          branchId: conv.branchId,
          channelAccountId: conv.channelAccountId,
          conversationId: conv.id,
          messageId: m.id,
          customerId: conv.customerId,
          contactId: conv.contactId,
          recipientAddress: conv.externalThreadId,
          consentScope: ConsentScopeType.OPERATIONAL,
          messageCategory: 'ENQUIRY',
          templateVersionId,
          payloadJson: JSON.stringify({
            bodyText: finalBody,
            quotedProviderMessageId,
            attachmentId: attachmentMeta?.attachmentId ?? null,
            messageKind: attachmentMeta?.messageKind ?? 'TEXT',
            policyTag: policyTagUsed,
            simulateOutcome: dto.simulateOutcome ?? 'NORMAL',
          }),
          status: 'PENDING',
          scheduledFor: now,
          nextAttemptAt: now,
          idempotencyKey,
        },
      });

      await tx.businessConversation.update({
        where: { id: conv.id },
        data: {
          lastMessagePreview: finalBody.slice(0, 140),
          lastMessageAt: now,
          lastOutboundAt: now,
          ...(conv.firstHumanResponseAt ? {} : { firstHumanResponseAt: now }),
        },
      });

      if (conv.leadId || conv.contactId) {
        await tx.crmActivity.create({
          data: {
            organizationId,
            contactId: conv.contactId,
            leadId: conv.leadId,
            customerId: conv.customerId,
            kind: 'SYSTEM_AUTOMATION',
            summary: `Queued Business Inbox reply: ${finalBody.slice(0, 90)}`,
            systemSource: conv.channelAccount.providerMode,
            isVerifiedIntegration: conv.channelAccount.providerMode === 'OPENWA',
            referenceType: 'BUSINESS_MESSAGE',
            referenceId: m.id,
            actorUserId,
            occurredAt: now,
          },
        });
      }

      return { msg: m, job: j };
    });

    this.gateway.publishEvent(organizationId, 'inbox:message', {
      conversationId: conv.id,
      messageId: msg.id,
      direction: 'OUTBOUND',
      state: msg.state,
    });

    return { internalNote: false, message: msg, job };
  }

  /**
   * 7D Social CRM: Generate factual membership plan reply draft from real database records (never invents prices).
   */
  async generateInstagramPlanReplyDraft(
    organizationId: string,
    conversationId: string,
    ownerCtx: OwnerResolvedContext,
  ) {
    const conv = await this.prisma.businessConversation.findFirst({
      where: { id: conversationId, organizationId },
      include: {
        branch: { select: { id: true, name: true, code: true } },
        organization: { select: { name: true, baseCurrency: true, currencyExponent: true } },
      },
    });
    if (!conv) throw new NotFoundException('Conversation not found.');
    if (
      conv.branchId &&
      !ownerCtx.hasAllBranchAccess &&
      !ownerCtx.allowedBranchIds.includes(conv.branchId)
    ) {
      throw new ForbiddenException('Branch access denied.');
    }

    const plans = await this.prisma.membershipPlan.findMany({
      where: {
        organizationId,
        isActive: true,
        ...(conv.branchId
          ? { OR: [{ branchId: conv.branchId }, { branchId: null }] }
          : {}),
      },
      orderBy: { pricePaise: 'asc' },
      take: 5,
    });

    if (plans.length === 0) {
      return {
        hasPlans: false,
        draftText: `Hi! Thanks for reaching out to ${conv.organization.name}. Please share your preferred branch or fitness goals and our team will share our latest membership options.`,
        plans: [],
      };
    }

    const cur = conv.organization.baseCurrency || 'INR';
    const lines = plans.map((p) => {
      const amount = (Number(p.pricePaise) / Math.pow(10, conv.organization.currencyExponent || 2)).toFixed(0);
      return `• ${p.name} (${p.durationDays} days): ${cur} ${amount}`;
    });
    const branchLabel = conv.branch ? ` at ${conv.branch.name}` : '';
    const draftText = `Hi! Here are our active membership plans${branchLabel}:\n${lines.join('\n')}\nWould you like to book a free gym tour or trial session?`;

    return {
      hasPlans: true,
      draftText,
      plans: plans.map((p) => ({
        id: p.id,
        name: p.name,
        durationDays: p.durationDays,
        pricePaise: p.pricePaise,
      })),
    };
  }
}
