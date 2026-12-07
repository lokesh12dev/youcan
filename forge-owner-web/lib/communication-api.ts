import { bffRequest, downloadBffFile } from './api';

export interface ChannelAccountDto {
  id: string;
  organizationId: string;
  channelType: 'WHATSAPP_OPENWA' | 'INSTAGRAM_META';
  providerMode: 'MOCK' | 'OPENWA' | 'META_GRAPH';
  engine: 'WWJS' | 'BAILEYS' | 'MOCK';
  displayName: string;
  maskedPhoneNumber: string | null;
  identityJid: string | null;
  providerSessionId: string | null;
  connectionState: string;
  outgoingPaused: boolean;
  isDefaultForOrg: boolean;
  isActive: boolean;
  lastConnectedAt: string | null;
  lastInboundAt: string | null;
  lastOutgoingAckAt: string | null;
  webhookSecretHash: string | null;
  branchAssignments: Array<{
    id: string;
    branchId: string;
    isDefault: boolean;
    branch: { id: string; code: string; name: string };
  }>;
  _count?: { conversations: number; outboundJobs: number };
}

export interface OrgCommPolicyDto {
  id: string;
  organizationId: string;
  globalPauseActive: boolean;
  pauseReason: string | null;
  pausedAt: string | null;
  quietHoursEnabled: boolean;
  quietHoursStart: string;
  quietHoursEnd: string;
  defaultTimezone: string;
  maxAttemptsPerMessage: number;
}

export interface ChannelsOverviewDto {
  policy: OrgCommPolicyDto;
  runtimeFlags: { openWaLiveEnabled: boolean; instagramLiveEnabled: boolean };
  gatewayHealth: {
    reachable: boolean;
    status: string;
    detail?: string;
    version?: string | null;
    uptimeSeconds?: number | null;
  };
  capabilityMatrix: Record<
    string,
    {
      provider: string;
      engine: string;
      liveEnabled: boolean;
      supportsText: boolean;
      supportsImage: boolean;
      supportsDocumentPdf: boolean;
      supportsAudioVoice: boolean;
      supportsVideo: boolean;
      supportsQuotedReply: boolean;
      supportsDeliveryAck: boolean;
      supportsReadAck: boolean;
      supportsReceiptReadback: boolean;
      supportsNativeButtons: boolean;
      supportsCalling: boolean;
      instagramSupported: boolean;
      notes: string[];
    }
  >;
  accounts: ChannelAccountDto[];
  recentHealthEvents: Array<{
    id: string;
    channelAccountId: string;
    state: string;
    eventKind: string;
    detail: string | null;
    createdAt: string;
  }>;
}

export interface ConversationSummaryDto {
  id: string;
  channelAccountId: string;
  branchId: string | null;
  externalThreadId: string;
  title: string;
  status: 'OPEN' | 'RESOLVED' | 'ARCHIVED';
  priority: string;
  categoryTag: string | null;
  tagsJson: string | null;
  unreadCount: number;
  isSimulated: boolean;
  requiresOptOutReview: boolean;
  lastMessagePreview: string | null;
  lastMessageAt: string | null;
  assignedToUserId: string | null;
  assignedTo: { id: string; name: string } | null;
  branch: { id: string; code: string; name: string } | null;
  channelAccount: { id: string; displayName: string; providerMode: string; channelType: string };
  contact: {
    id: string;
    contactCode: string;
    fullName: string;
    displayPhone: string | null;
    senderLid: string | null;
  } | null;
  customer: { id: string; customerCode: string; fullName: string } | null;
  lead: { id: string; leadNumber: string; detectedIntent: string | null } | null;
}

export interface BusinessMessageDto {
  id: string;
  direction: 'INBOUND' | 'OUTBOUND';
  messageKind: string;
  isInternalNote: boolean;
  senderActorType: string;
  senderUserId: string | null;
  senderDisplay: string | null;
  bodyText: string;
  state: string;
  isSimulated: boolean;
  occurredAt: string;
  sender: { id: string; name: string } | null;
  replyTo: { id: string; bodyText: string; direction: string; senderDisplay: string | null } | null;
  attachments: Array<{
    id: string;
    originalFilename: string;
    mimeType: string;
    sizeBytes: number;
    scanStatus: string;
  }>;
  deliveryEvents: Array<{
    id: string;
    fromState: string | null;
    toState: string;
    evidenceSource: string;
    detail: string | null;
    occurredAt: string;
  }>;
}

export interface ConversationDetailDto {
  conversation: ConversationSummaryDto & {
    lead: {
      id: string;
      leadNumber: string;
      status: string;
      detectedIntent: string | null;
      estimatedValue: { amountDecimal: string };
      currentStage?: { name: string };
      quotations: Array<{
        id: string;
        quotationNumber: string;
        status: string;
        expiryDate: string;
        grandTotal: { amountDecimal: string };
      }>;
      tasks: Array<{ id: string; title: string; dueAt: string; status: string }>;
      messageDrafts: Array<{ id: string; draftBody: string; status: string }>;
    } | null;
  };
  messages: BusinessMessageDto[];
  customerContext: {
    id: string;
    customerCode: string;
    fullName: string;
    communicationConsent: boolean;
    financialAuthorized: boolean;
    outstandingTotal: { amountDecimal: string } | null;
    memberships: Array<{
      id: string;
      contractNumber: string;
      planNameSnapshot: string;
      status: string;
      startDate: string;
      endDate: string;
    }>;
    invoices: Array<{
      id: string;
      invoiceNumber: string;
      status: string;
      paymentStatus: string;
      dueDate: string;
      grandTotal: { amountDecimal: string };
      outstanding: { amountDecimal: string };
    }> | null;
  } | null;
  activeSuppression: { id: string; reason: string; suppressedAt: string } | null;
}

export interface MessageTemplateDto {
  id: string;
  code: string;
  name: string;
  category: string;
  language: string;
  status: string;
  currentVersion: number;
  isSystemPreset: boolean;
  versions: Array<{
    id: string;
    versionNumber: number;
    bodyText: string;
    variableKeysJson: string;
    isApproved: boolean;
    createdAt: string;
  }>;
}

export interface DocumentWhatsappPreviewDto {
  previewOnly: true;
  documentType: string;
  documentNumber: string;
  pdfFileName: string;
  pdfBytes: number;
  recipientName: string;
  recipientMasked: string;
  channelAccount: { id: string; displayName: string; providerMode: string };
  templateCode: string;
  templateVersion: number;
  renderedMessage: string;
  eligibility: { eligible: boolean; reasonCode?: string; reasonDetail?: string };
  householdConflict: {
    required: boolean;
    candidates: Array<{ id: string; contactCode: string; fullName: string; customerId: string | null }>;
  } | null;
}

export interface CampaignDto {
  id: string;
  name: string;
  purpose: string;
  category: string;
  status: string;
  totalCandidateCount: number;
  eligibleCount: number;
  suppressedCount: number;
  scheduledAt: string | null;
  createdAt: string;
  channelAccount?: { id: string; displayName: string; providerMode: string };
}

export interface AutomationWorkflowDto {
  id: string;
  code: string;
  name: string;
  description: string | null;
  isActive: boolean;
  isPaused: boolean;
  currentVersion: number;
  versions: Array<{
    id: string;
    versionNumber: number;
    triggerEvent: string;
    conditionsJson: string;
    actionsJson: string;
    delayMinutes: number;
    stopConditionsJson: string | null;
  }>;
}

function buildQs(params: Record<string, string | undefined | null>) {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== '') sp.set(k, v);
  }
  const s = sp.toString();
  return s ? `?${s}` : '';
}

export const communicationApi = {
  listChannels(orgId: string) {
    return bffRequest<ChannelsOverviewDto>(`/owner/organizations/${orgId}/communication/channels`);
  },
  updatePolicy(orgId: string, body: Record<string, unknown>) {
    return bffRequest<OrgCommPolicyDto>(`/owner/organizations/${orgId}/communication/policy`, {
      method: 'PATCH',
      body,
    });
  },
  setEmergencyPause(orgId: string, paused: boolean, reason?: string) {
    return bffRequest<OrgCommPolicyDto>(`/owner/organizations/${orgId}/communication/emergency-pause`, {
      method: 'POST',
      body: { paused, reason },
    });
  },
  createChannel(orgId: string, body: Record<string, unknown>) {
    return bffRequest<ChannelAccountDto>(`/owner/organizations/${orgId}/communication/channels`, {
      method: 'POST',
      body,
    });
  },
  updateChannel(orgId: string, accountId: string, body: Record<string, unknown>) {
    return bffRequest<ChannelAccountDto>(
      `/owner/organizations/${orgId}/communication/channels/${accountId}`,
      { method: 'PATCH', body },
    );
  },
  sessionAction(orgId: string, accountId: string, action: 'CONNECT' | 'REFRESH' | 'RECONNECT' | 'DISCONNECT' | 'QR') {
    return bffRequest<{
      liveEnabled: boolean;
      result: { ok: boolean; available?: boolean; qrPayload?: string; providerState?: string; detail: string };
    }>(`/owner/organizations/${orgId}/communication/channels/${accountId}/session/${action}`, {
      method: 'POST',
      body: {},
    });
  },

  listConversations(
    orgId: string,
    query: { view?: string; status?: string; branchId?: string; channelAccountId?: string; search?: string } = {},
  ) {
    return bffRequest<{
      conversations: ConversationSummaryDto[];
      counts: Record<string, number>;
    }>(`/owner/organizations/${orgId}/communication/conversations${buildQs(query)}`);
  },
  getConversation(orgId: string, conversationId: string, search?: string) {
    return bffRequest<ConversationDetailDto>(
      `/owner/organizations/${orgId}/communication/conversations/${conversationId}${buildQs({ search })}`,
    );
  },
  simulateInbound(orgId: string, body: Record<string, unknown>) {
    return bffRequest<{ idempotentReplay: boolean; conversationId: string; leadId: string | null }>(
      `/owner/organizations/${orgId}/communication/conversations/simulate-inbound`,
      { method: 'POST', body },
    );
  },
  assignConversation(orgId: string, conversationId: string, assignedToUserId: string | null) {
    return bffRequest(
      `/owner/organizations/${orgId}/communication/conversations/${conversationId}/assign`,
      { method: 'POST', body: { assignedToUserId } },
    );
  },
  updateConversation(orgId: string, conversationId: string, body: Record<string, unknown>) {
    return bffRequest(
      `/owner/organizations/${orgId}/communication/conversations/${conversationId}`,
      { method: 'PATCH', body },
    );
  },
  sendMessage(orgId: string, conversationId: string, body: Record<string, unknown>) {
    return bffRequest<{ internalNote: boolean; message: BusinessMessageDto }>(
      `/owner/organizations/${orgId}/communication/conversations/${conversationId}/messages`,
      { method: 'POST', body },
    );
  },
  simulateAck(orgId: string, messageId: string, targetState: 'SENT' | 'DELIVERED' | 'READ' | 'FAILED') {
    return bffRequest(`/owner/organizations/${orgId}/communication/messages/simulate-ack`, {
      method: 'POST',
      body: { messageId, targetState },
    });
  },
  uploadAttachment(orgId: string, conversationId: string, body: { filename: string; mimeType: string; contentBase64: string }) {
    return bffRequest<{ attachment: { id: string; originalFilename: string; mimeType: string } }>(
      `/owner/organizations/${orgId}/communication/conversations/${conversationId}/attachments`,
      { method: 'POST', body },
    );
  },
  downloadAttachment(orgId: string, attachmentId: string, filename: string) {
    return downloadBffFile(`/owner/organizations/${orgId}/communication/attachments/${attachmentId}`, filename);
  },

  sendDocumentWhatsapp(orgId: string, body: Record<string, unknown>) {
    return bffRequest<DocumentWhatsappPreviewDto & { idempotentReplay?: boolean; documentNumber?: string; zeroGlMutationVerified?: boolean }>(
      `/owner/organizations/${orgId}/communication/documents/send`,
      { method: 'POST', body },
    );
  },
  syncInvoiceReminders(orgId: string, channelAccountId?: string) {
    return bffRequest<{ cancelledCount: number; queuedCount: number; skippedCount: number }>(
      `/owner/organizations/${orgId}/communication/reminders/sync-invoices`,
      { method: 'POST', body: { channelAccountId } },
    );
  },

  listTemplates(orgId: string, query: { category?: string; language?: string; search?: string } = {}) {
    return bffRequest<{
      templates: MessageTemplateDto[];
      variableRegistry: Array<{ key: string; description: string; example: string; scope: string }>;
    }>(`/owner/organizations/${orgId}/communication/templates${buildQs(query)}`);
  },
  upsertTemplate(orgId: string, body: Record<string, unknown>) {
    return bffRequest(`/owner/organizations/${orgId}/communication/templates`, {
      method: 'POST',
      body,
    });
  },
  approveTemplate(orgId: string, templateId: string) {
    return bffRequest(`/owner/organizations/${orgId}/communication/templates/${templateId}/approve`, {
      method: 'POST',
      body: {},
    });
  },
  previewTemplate(orgId: string, bodyText: string, variables: Record<string, string>) {
    return bffRequest<{ renderedText: string; usedKeys: string[] }>(
      `/owner/organizations/${orgId}/communication/templates/preview`,
      { method: 'POST', body: { bodyText, variables } },
    );
  },

  listConsent(orgId: string) {
    return bffRequest<{
      suppressions: Array<{
        id: string;
        contactId: string | null;
        customerId: string | null;
        normalizedPhone: string | null;
        externalJid: string | null;
        reason: string;
        isActive: boolean;
        suppressedAt: string;
        contact?: { fullName: string } | null;
        customer?: { fullName: string } | null;
      }>;
      consents: Array<{
        id: string;
        operationalOptIn: boolean;
        promotionalOptIn: boolean;
        globalOptOut: boolean;
        consentSource: string;
        contact?: { id: string; fullName: string; displayPhone: string | null } | null;
        customer?: { id: string; fullName: string; phone: string | null } | null;
      }>;
      recentEvents: Array<{
        id: string;
        scope: string;
        action: string;
        source: string;
        evidenceText: string | null;
        occurredAt: string;
      }>;
    }>(`/owner/organizations/${orgId}/communication/consent`);
  },
  recordConsentDecision(orgId: string, body: Record<string, unknown>) {
    return bffRequest(`/owner/organizations/${orgId}/communication/consent/decision`, {
      method: 'POST',
      body,
    });
  },
  evaluateOptOutText(orgId: string, text: string) {
    return bffRequest<{ status: string; matchedPhrase?: string; normalizedReason: string }>(
      `/owner/organizations/${orgId}/communication/consent/evaluate-optout`,
      { method: 'POST', body: { text } },
    );
  },

  listQueue(orgId: string, branchId?: string) {
    return bffRequest<{
      jobs: Array<{
        id: string;
        status: string;
        recipientAddress: string;
        messageCategory: string;
        attemptCount: number;
        maxAttempts: number;
        lastError: string | null;
        suppressedReason: string | null;
        previewText: string;
        createdAt: string;
        channelAccount?: { displayName: string; providerMode: string };
      }>;
      deadLetters: Array<{
        id: string;
        jobId: string;
        reasonCode: string;
        detail: string | null;
        resolvedStatus: string;
        createdAt: string;
      }>;
    }>(`/owner/organizations/${orgId}/communication/queue${buildQs({ branchId })}`);
  },
  processQueue(orgId: string, limit = 25) {
    return bffRequest<{ processedCount: number; results: Array<{ jobId: string; status: string; detail: string }> }>(
      `/owner/organizations/${orgId}/communication/queue/process`,
      { method: 'POST', body: { limit } },
    );
  },
  reconcileJob(orgId: string, jobId: string, resolution: 'CONFIRMED_SENT' | 'CONFIRMED_NOT_SENT_RETRY' | 'CANCELLED', note?: string) {
    return bffRequest(`/owner/organizations/${orgId}/communication/queue/${jobId}/reconcile`, {
      method: 'POST',
      body: { resolution, note },
    });
  },

  listCampaigns(orgId: string, branchId?: string) {
    return bffRequest<{ campaigns: CampaignDto[] }>(
      `/owner/organizations/${orgId}/communication/campaigns${buildQs({ branchId })}`,
    );
  },
  createCampaignPreview(orgId: string, body: Record<string, unknown>) {
    return bffRequest<{
      campaign: CampaignDto & { recipients: Array<{ id: string; recipientName: string; recipientAddress: string; eligibilityStatus: string; suppressionReason: string | null; deliveryState: string }> };
    }>(`/owner/organizations/${orgId}/communication/campaigns/preview`, {
      method: 'POST',
      body,
    });
  },
  getCampaign(orgId: string, campaignId: string) {
    return bffRequest<{
      campaign: CampaignDto & { recipients: Array<{ id: string; recipientName: string; recipientAddress: string; eligibilityStatus: string; suppressionReason: string | null; deliveryState: string }> };
      analyticsSummary: Record<string, number>;
    }>(`/owner/organizations/${orgId}/communication/campaigns/${campaignId}`);
  },
  decideCampaign(orgId: string, campaignId: string, action: 'APPROVE' | 'EXECUTE' | 'PAUSE' | 'CANCEL', note?: string) {
    return bffRequest(`/owner/organizations/${orgId}/communication/campaigns/${campaignId}/${action}`, {
      method: 'POST',
      body: { note },
    });
  },

  listWorkflows(orgId: string, branchId?: string) {
    return bffRequest<{
      workflows: AutomationWorkflowDto[];
      executions: Array<{
        id: string;
        triggerEvent: string;
        entityType: string;
        status: string;
        isDryRun: boolean;
        stopReason: string | null;
        startedAt?: string;
        createdAt?: string;
        workflow: { code: string; name: string };
        steps: Array<{ stepOrder: number; actionType: string; status: string }>;
      }>;
    }>(`/owner/organizations/${orgId}/communication/workflows${buildQs({ branchId })}`);
  },
  upsertWorkflow(orgId: string, body: Record<string, unknown>) {
    return bffRequest(`/owner/organizations/${orgId}/communication/workflows`, {
      method: 'POST',
      body,
    });
  },
  pauseWorkflow(orgId: string, workflowId: string, paused: boolean) {
    return bffRequest(`/owner/organizations/${orgId}/communication/workflows/${workflowId}/pause`, {
      method: 'POST',
      body: { paused },
    });
  },
  testWorkflow(orgId: string, workflowId: string, body: Record<string, unknown>) {
    return bffRequest<{
      dryRun: boolean;
      zeroMessagesSent: boolean;
      conditionsEvaluated: { matched: boolean; details: string[] };
      recipientEligibility: { eligible: boolean; reasonCode?: string; reasonDetail?: string };
      plannedActions: Array<{ actionType: string; wouldExecute: boolean; suppressedReason: string | null; renderedPreview: string | null }>;
    }>(`/owner/organizations/${orgId}/communication/workflows/${workflowId}/test`, {
      method: 'POST',
      body,
    });
  },

  getAnalytics(orgId: string, branchId?: string) {
    return bffRequest<{
      summary: {
        totalConversations: number;
        openConversations: number;
        unansweredConversations: number;
        avgFirstHumanResponseSec: number;
        avgResolutionSec: number;
        whatsAppLeadsConverted: number;
      };
      deliveryBreakdown: Record<string, number>;
      queueHealth: Record<string, number>;
      staffWorkload: Array<{ userId: string; name: string; openAssigned: number; resolvedAssigned: number }>;
      disclosure: string;
    }>(`/owner/organizations/${orgId}/communication/analytics${buildQs({ branchId })}`);
  },
  pollEventsSince(orgId: string, since?: string) {
    return bffRequest<{
      events: Array<{ id: string; eventType: string; payload: Record<string, unknown>; occurredAt: string }>;
      serverTime: string;
    }>(`/owner/organizations/${orgId}/communication/events/since${buildQs({ since })}`);
  },
  createSimulatedInstagramAccount(orgId: string, body: { displayName?: string; username?: string; branchId?: string; humanAgentAuthorized?: boolean }) {
    return bffRequest<{ channelAccount: ChannelAccountDto }>(`/owner/organizations/${orgId}/communication/instagram/simulate-account`, {
      method: 'POST',
      body,
    });
  },
  listExternalIdentities(orgId: string, linkStatus?: string) {
    return bffRequest<{ identities: Array<Record<string, unknown>> }>(
      `/owner/organizations/${orgId}/communication/identities${buildQs({ linkStatus })}`,
    );
  },
  linkExternalIdentity(orgId: string, identityId: string, body: { action: 'LINK' | 'UNLINK' | 'REJECT'; contactId?: string; customerId?: string }) {
    return bffRequest(`/owner/organizations/${orgId}/communication/identities/${identityId}/link`, {
      method: 'POST',
      body,
    });
  },
  generateInstagramPlanDraft(orgId: string, conversationId: string) {
    return bffRequest<{ hasPlans: boolean; draftText: string }>(
      `/owner/organizations/${orgId}/communication/conversations/${conversationId}/ig-plan-draft`,
      { method: 'POST' },
    );
  },
  listQuickReplies(orgId: string) {
    return bffRequest<
      Array<{
        id: string;
        shortcut: string;
        title: string;
        category: 'SALES' | 'SUPPORT' | 'BILLING' | 'CUSTOM';
        contentText: string;
        isSystem: boolean;
      }>
    >(`/owner/organizations/${orgId}/communication/quick-replies`);
  },
  createQuickReply(
    orgId: string,
    body: { shortcut: string; title: string; category?: string; contentText: string },
  ) {
    return bffRequest<{
      id: string;
      shortcut: string;
      title: string;
      category: 'SALES' | 'SUPPORT' | 'BILLING' | 'CUSTOM';
      contentText: string;
      isSystem: boolean;
    }>(`/owner/organizations/${orgId}/communication/quick-replies`, {
      method: 'POST',
      body,
    });
  },
  deleteQuickReply(orgId: string, replyId: string) {
    return bffRequest<{ deleted: boolean; id: string }>(
      `/owner/organizations/${orgId}/communication/quick-replies/${replyId}`,
      { method: 'DELETE' },
    );
  },
  listKnowledge(orgId: string, branchId?: string) {
    return bffRequest<{
      entries: Array<{
        id: string;
        branchId: string | null;
        category: string;
        title: string;
        contentText: string;
        keywordsJson: string | null;
        isActive: boolean;
        updatedAt: string;
      }>;
    }>(`/owner/organizations/${orgId}/communication/knowledge${buildQs({ branchId })}`);
  },
  upsertKnowledge(
    orgId: string,
    body: {
      entryId?: string;
      branchId?: string;
      category: 'PRICING' | 'TIMINGS' | 'POLICIES' | 'TRIALS' | 'FAQ';
      title: string;
      contentText: string;
      keywords?: string[];
      isActive?: boolean;
    },
  ) {
    return bffRequest(`/owner/organizations/${orgId}/communication/knowledge`, {
      method: 'POST',
      body,
    });
  },
  deleteKnowledge(orgId: string, entryId: string) {
    return bffRequest<{ deleted: boolean; entryId: string }>(
      `/owner/organizations/${orgId}/communication/knowledge/${entryId}`,
      { method: 'DELETE' },
    );
  },
  suggestGroundedReply(orgId: string, conversationId: string, promptHint?: string) {
    return bffRequest<{
      draftText: string;
      groundedSources: Array<{ type: 'KB' | 'PLAN' | 'BRANCH'; title: string; snippet: string }>;
      isStrictlyGrounded: boolean;
      analyzedQuery: string;
    }>(`/owner/organizations/${orgId}/communication/conversations/${conversationId}/suggest-reply`, {
      method: 'POST',
      body: { promptHint },
    });
  },
  listTickets(orgId: string, params: { status?: string; conversationId?: string; contactId?: string } = {}) {
    return bffRequest<{
      tickets: Array<{
        id: string;
        branchId: string | null;
        ticketNumber: string;
        conversationId: string | null;
        contactId: string | null;
        customerId: string | null;
        subject: string;
        category: string;
        priority: string;
        status: string;
        assignedToUserId: string | null;
        resolutionNote: string | null;
        slaDueAt: string | null;
        resolvedAt: string | null;
        createdAt: string;
      }>;
    }>(`/owner/organizations/${orgId}/communication/tickets${buildQs(params)}`);
  },
  createTicket(
    orgId: string,
    body: {
      branchId?: string;
      conversationId?: string;
      contactId?: string;
      customerId?: string;
      subject: string;
      category?: 'BILLING' | 'MEMBERSHIP' | 'FACILITY' | 'APP_ACCESS' | 'GENERAL';
      priority?: 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
      assignedToUserId?: string;
    },
  ) {
    return bffRequest(`/owner/organizations/${orgId}/communication/tickets`, {
      method: 'POST',
      body,
    });
  },
  updateTicket(
    orgId: string,
    ticketId: string,
    body: {
      status?: 'OPEN' | 'IN_PROGRESS' | 'WAITING_MEMBER' | 'RESOLVED' | 'CLOSED';
      priority?: 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
      assignedToUserId?: string;
      resolutionNote?: string;
    },
  ) {
    return bffRequest(`/owner/organizations/${orgId}/communication/tickets/${ticketId}`, {
      method: 'PATCH',
      body,
    });
  },
};
