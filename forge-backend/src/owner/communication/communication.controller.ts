import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import {
  AuthenticatedUser,
  CurrentUser,
  OwnerConsoleOnly,
  Phase2Only,
} from '../../auth/decorators';
import {
  BranchScopeFrom,
  OrgScopeFrom,
  OwnerContext,
  OwnerResolvedContext,
  RequireOwnerPermissions,
} from '../rbac/owner-rbac.decorator';
import { OwnerRbacGuard } from '../rbac/owner-rbac.guard';
import {
  AssignConversationDto,
  CampaignDecisionDto,
  CompleteInstagramOAuthDto,
  CreateCampaignDto,
  CreateChannelAccountDto,
  CreateDocumentAccessLinkDto,
  CreateKnowledgeEntryDto,
  CreateQuickReplyDto,
  CreateSimulatedInstagramDto,
  CreateSupportTicketDto,
  EvaluateOptOutMessageDto,
  LinkExternalIdentityDto,
  PreviewTemplateDto,
  ProcessQueueDto,
  ReconcileUnknownJobDto,
  RecordConsentDecisionDto,
  SendDocumentWhatsappDto,
  SendInboxMessageDto,
  SetEmergencyPauseDto,
  SimulateAckEventDto,
  SimulateInboundInboxMessageDto,
  SimulateInstagramWebhookDto,
  StartInstagramOAuthDto,
  SuggestReplyDto,
  TestAutomationWorkflowDto,
  UpdateChannelAccountDto,
  UpdateConversationDto,
  UpdateInstagramHealthDto,
  UpdateOrgCommPolicyDto,
  UpdateSupportTicketDto,
  UploadAttachmentBase64Dto,
  UpsertAutomationWorkflowDto,
  UpsertMessageTemplateDto,
} from './communication.dto';
import { CommunicationChannelsService } from './communication-channels.service';
import { CommunicationConsentService } from './communication-consent.service';
import { CommunicationGateway } from './communication.gateway';
import { CommunicationInboxService } from './communication-inbox.service';
import { CommunicationQueueBillingService } from './communication-queue-billing.service';
import { CommunicationTemplatesService } from './communication-templates.service';
import { CommunicationWacrmService } from './communication-wacrm.service';
import { CommunicationWorkflowsService } from './communication-workflows.service';
import { InstagramInboundService } from './instagram-inbound.service';
import { InstagramOAuthIdentityService } from './instagram-oauth-identity.service';

@Phase2Only()
@OwnerConsoleOnly()
@UseGuards(OwnerRbacGuard)
@Controller('owner/organizations/:orgId/communication')
export class CommunicationController {
  constructor(
    private readonly channelsService: CommunicationChannelsService,
    private readonly inboxService: CommunicationInboxService,
    private readonly templatesService: CommunicationTemplatesService,
    private readonly consentService: CommunicationConsentService,
    private readonly queueBillingService: CommunicationQueueBillingService,
    private readonly workflowsService: CommunicationWorkflowsService,
    private readonly wacrmService: CommunicationWacrmService,
    private readonly gateway: CommunicationGateway,
    private readonly instagramOAuthService: InstagramOAuthIdentityService,
    private readonly instagramInboundService: InstagramInboundService,
  ) {}

  // ---------- CHANNELS, DIAGNOSTICS & EMERGENCY PAUSE ----------

  @Get('channels')
  @OrgScopeFrom('params', 'orgId')
  @RequireOwnerPermissions('CHANNEL_CONFIG_READ')
  listChannels(@OwnerContext() ctx: OwnerResolvedContext) {
    return this.channelsService.listChannelsAndDiagnostics(ctx.organizationId, ctx);
  }

  @Patch('policy')
  @OrgScopeFrom('params', 'orgId')
  @RequireOwnerPermissions('CHANNEL_CONFIG_WRITE')
  updatePolicy(
    @CurrentUser() user: AuthenticatedUser,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Body() dto: UpdateOrgCommPolicyDto,
  ) {
    return this.channelsService.updateOrgPolicy(ctx.organizationId, user.userId, dto);
  }

  @Post('emergency-pause')
  @OrgScopeFrom('params', 'orgId')
  @RequireOwnerPermissions('EMERGENCY_PAUSE_MANAGE')
  setGlobalPause(
    @CurrentUser() user: AuthenticatedUser,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Body() dto: SetEmergencyPauseDto,
  ) {
    return this.channelsService.setGlobalEmergencyPause(
      ctx.organizationId,
      user.userId,
      dto,
    );
  }

  @Post('channels')
  @OrgScopeFrom('params', 'orgId')
  @RequireOwnerPermissions('CHANNEL_CONFIG_WRITE')
  createChannel(
    @CurrentUser() user: AuthenticatedUser,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Body() dto: CreateChannelAccountDto,
  ) {
    return this.channelsService.createChannelAccount(ctx.organizationId, user.userId, dto);
  }

  @Patch('channels/:accountId')
  @OrgScopeFrom('params', 'orgId')
  @RequireOwnerPermissions('CHANNEL_CONFIG_WRITE')
  updateChannel(
    @CurrentUser() user: AuthenticatedUser,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Param('accountId') accountId: string,
    @Body() dto: UpdateChannelAccountDto,
  ) {
    return this.channelsService.updateChannelAccount(
      ctx.organizationId,
      user.userId,
      accountId,
      dto,
    );
  }

  @Post('channels/:accountId/session/:action')
  @OrgScopeFrom('params', 'orgId')
  @RequireOwnerPermissions('SESSION_CONNECT')
  sessionAction(
    @CurrentUser() user: AuthenticatedUser,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Param('accountId') accountId: string,
    @Param('action') action: string,
  ) {
    const normalized = action.toUpperCase();
    if (!['CONNECT', 'REFRESH', 'RECONNECT', 'DISCONNECT', 'QR'].includes(normalized)) {
      throw new BadRequestException('Invalid session action.');
    }
    if (
      normalized === 'DISCONNECT' &&
      !ctx.permissions.includes('SESSION_DISCONNECT')
    ) {
      throw new ForbiddenException('Missing SESSION_DISCONNECT permission.');
    }
    return this.channelsService.connectOrRefreshSession(
      ctx.organizationId,
      user.userId,
      accountId,
      normalized as 'CONNECT' | 'REFRESH' | 'RECONNECT' | 'DISCONNECT' | 'QR',
    );
  }

  // ---------- BUSINESS INBOX & ATTACHMENTS ----------

  @Get('conversations')
  @OrgScopeFrom('params', 'orgId')
  @BranchScopeFrom('query', 'branchId', true)
  @RequireOwnerPermissions('INBOX_READ')
  listConversations(
    @CurrentUser() user: AuthenticatedUser,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Query('view') view?: string,
    @Query('status') status?: string,
    @Query('branchId') branchId?: string,
    @Query('channelAccountId') channelAccountId?: string,
    @Query('channelType') channelType?: string,
    @Query('windowStatus') windowStatus?: string,
    @Query('search') search?: string,
    @Query('limit') limit?: string,
  ) {
    return this.inboxService.listConversations(
      ctx.organizationId,
      user.userId,
      {
        view,
        status,
        branchId,
        channelAccountId,
        channelType,
        windowStatus,
        search,
        limit: limit ? Number(limit) : undefined,
      },
      ctx,
    );
  }

  @Post('conversations/simulate-inbound')
  @OrgScopeFrom('params', 'orgId')
  @BranchScopeFrom('body', 'branchId', true)
  @RequireOwnerPermissions('INBOX_WRITE')
  simulateInbound(
    @CurrentUser() user: AuthenticatedUser,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Body() dto: SimulateInboundInboxMessageDto,
  ) {
    return this.inboxService.simulateInboundMessage(
      ctx.organizationId,
      user.userId,
      dto,
      ctx,
    );
  }

  @Post('messages/simulate-ack')
  @OrgScopeFrom('params', 'orgId')
  @RequireOwnerPermissions('INBOX_WRITE')
  simulateAck(
    @CurrentUser() user: AuthenticatedUser,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Body() dto: SimulateAckEventDto,
  ) {
    return this.inboxService.simulateAckEvent(ctx.organizationId, user.userId, dto);
  }

  @Get('conversations/:conversationId')
  @OrgScopeFrom('params', 'orgId')
  @RequireOwnerPermissions('INBOX_READ')
  getConversation(
    @CurrentUser() user: AuthenticatedUser,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Param('conversationId') conversationId: string,
    @Query('search') search?: string,
  ) {
    return this.inboxService.getConversationDetail(
      ctx.organizationId,
      conversationId,
      user.userId,
      ctx,
      search,
    );
  }

  @Post('conversations/:conversationId/assign')
  @OrgScopeFrom('params', 'orgId')
  @RequireOwnerPermissions('INBOX_ASSIGN')
  assignConversation(
    @CurrentUser() user: AuthenticatedUser,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Param('conversationId') conversationId: string,
    @Body() dto: AssignConversationDto,
  ) {
    return this.inboxService.assignConversation(
      ctx.organizationId,
      user.userId,
      conversationId,
      dto,
    );
  }

  @Patch('conversations/:conversationId')
  @OrgScopeFrom('params', 'orgId')
  @RequireOwnerPermissions('INBOX_RESOLVE')
  updateConversation(
    @CurrentUser() user: AuthenticatedUser,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Param('conversationId') conversationId: string,
    @Body() dto: UpdateConversationDto,
  ) {
    return this.inboxService.updateConversationStatus(
      ctx.organizationId,
      user.userId,
      conversationId,
      dto,
    );
  }

  @Post('conversations/:conversationId/messages')
  @OrgScopeFrom('params', 'orgId')
  @RequireOwnerPermissions('INBOX_WRITE')
  sendMessage(
    @CurrentUser() user: AuthenticatedUser,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Param('conversationId') conversationId: string,
    @Body() dto: SendInboxMessageDto,
  ) {
    return this.inboxService.sendConversationMessage(
      ctx.organizationId,
      user.userId,
      conversationId,
      dto,
      ctx,
    );
  }

  @Post('conversations/:conversationId/attachments')
  @OrgScopeFrom('params', 'orgId')
  @RequireOwnerPermissions('INBOX_WRITE')
  uploadAttachment(
    @CurrentUser() user: AuthenticatedUser,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Param('conversationId') conversationId: string,
    @Body() dto: UploadAttachmentBase64Dto,
  ) {
    return this.inboxService.uploadDraftAttachment(
      ctx.organizationId,
      user.userId,
      conversationId,
      dto,
    );
  }

  @Get('attachments/:attachmentId')
  @OrgScopeFrom('params', 'orgId')
  @RequireOwnerPermissions('MESSAGE_ATTACHMENT_READ')
  async downloadAttachment(
    @OwnerContext() ctx: OwnerResolvedContext,
    @Param('attachmentId') attachmentId: string,
    @Res() res: Response,
  ) {
    const file = await this.inboxService.getPrivateAttachmentBinary(
      ctx.organizationId,
      attachmentId,
    );
    res.setHeader('Content-Type', file.mimeType);
    res.setHeader('Content-Disposition', `attachment; filename="${file.filename}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(file.buffer);
  }

  // ---------- ELECTRONIC BILLING (SEND TO WHATSAPP) ----------

  @Post('documents/send')
  @OrgScopeFrom('params', 'orgId')
  @RequireOwnerPermissions('INVOICE_WHATSAPP_SEND')
  sendDocumentWhatsapp(
    @CurrentUser() user: AuthenticatedUser,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Body() dto: SendDocumentWhatsappDto,
  ) {
    return this.queueBillingService.sendDocumentToWhatsapp(
      ctx.organizationId,
      user.userId,
      dto,
      ctx,
    );
  }

  @Post('reminders/sync-invoices')
  @OrgScopeFrom('params', 'orgId')
  @RequireOwnerPermissions('REMINDERS_MANAGE')
  syncInvoiceReminders(
    @CurrentUser() user: AuthenticatedUser,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Body() body: { channelAccountId?: string },
  ) {
    return this.queueBillingService.syncInvoiceDueReminders(
      ctx.organizationId,
      user.userId,
      body?.channelAccountId,
    );
  }

  // ---------- TEMPLATES & VARIABLE REGISTRY ----------

  @Get('templates')
  @OrgScopeFrom('params', 'orgId')
  @RequireOwnerPermissions('INBOX_READ')
  listTemplates(
    @OwnerContext() ctx: OwnerResolvedContext,
    @Query('category') category?: string,
    @Query('language') language?: string,
    @Query('search') search?: string,
  ) {
    return this.templatesService.listTemplates(ctx.organizationId, {
      category,
      language,
      search,
    });
  }

  @Post('templates')
  @OrgScopeFrom('params', 'orgId')
  @RequireOwnerPermissions('TEMPLATE_MANAGE')
  upsertTemplate(
    @CurrentUser() user: AuthenticatedUser,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Body() dto: UpsertMessageTemplateDto,
  ) {
    return this.templatesService.upsertTemplate(
      ctx.organizationId,
      user.userId,
      ctx.permissions.includes('TEMPLATE_APPROVE'),
      dto,
    );
  }

  @Post('templates/:templateId/approve')
  @OrgScopeFrom('params', 'orgId')
  @RequireOwnerPermissions('TEMPLATE_APPROVE')
  approveTemplate(
    @CurrentUser() user: AuthenticatedUser,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Param('templateId') templateId: string,
  ) {
    return this.templatesService.approveTemplate(
      ctx.organizationId,
      user.userId,
      templateId,
    );
  }

  @Post('templates/:templateId/archive')
  @OrgScopeFrom('params', 'orgId')
  @RequireOwnerPermissions('TEMPLATE_MANAGE')
  archiveTemplate(
    @CurrentUser() user: AuthenticatedUser,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Param('templateId') templateId: string,
  ) {
    return this.templatesService.archiveTemplate(
      ctx.organizationId,
      user.userId,
      templateId,
    );
  }

  @Post('templates/preview')
  @OrgScopeFrom('params', 'orgId')
  @RequireOwnerPermissions('INBOX_READ')
  previewTemplate(@Body() dto: PreviewTemplateDto) {
    return this.templatesService.renderDeterministic(dto.bodyText, dto.variables);
  }

  // ---------- CONSENT & SUPPRESSION ----------

  @Get('consent')
  @OrgScopeFrom('params', 'orgId')
  @RequireOwnerPermissions('INBOX_READ')
  listConsent(@OwnerContext() ctx: OwnerResolvedContext) {
    return this.consentService.listConsentAndSuppressions(ctx.organizationId);
  }

  @Post('consent/decision')
  @OrgScopeFrom('params', 'orgId')
  @RequireOwnerPermissions('COMMUNICATION_CONSENT_MANAGE')
  recordConsent(
    @CurrentUser() user: AuthenticatedUser,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Body() dto: RecordConsentDecisionDto,
  ) {
    return this.consentService.recordDecision(ctx.organizationId, user.userId, dto);
  }

  @Post('consent/evaluate-optout')
  @OrgScopeFrom('params', 'orgId')
  @RequireOwnerPermissions('INBOX_READ')
  evaluateOptOut(@Body() dto: EvaluateOptOutMessageDto) {
    return this.consentService.evaluateOptOutSignal(dto.text);
  }

  // ---------- QUEUE & DEAD LETTERS ----------

  @Get('queue')
  @OrgScopeFrom('params', 'orgId')
  @BranchScopeFrom('query', 'branchId', true)
  @RequireOwnerPermissions('INBOX_READ')
  listQueue(
    @OwnerContext() ctx: OwnerResolvedContext,
    @Query('branchId') branchId?: string,
  ) {
    return this.queueBillingService.listQueueAndDeadLetters(
      ctx.organizationId,
      branchId,
      ctx,
    );
  }

  @Post('queue/process')
  @OrgScopeFrom('params', 'orgId')
  @RequireOwnerPermissions('INBOX_WRITE')
  processQueue(
    @CurrentUser() user: AuthenticatedUser,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Body() dto: ProcessQueueDto,
  ) {
    return this.queueBillingService.processPendingJobs(
      ctx.organizationId,
      user.userId,
      dto,
    );
  }

  @Post('queue/:jobId/reconcile')
  @OrgScopeFrom('params', 'orgId')
  @RequireOwnerPermissions('DELIVERY_RETRY')
  reconcileJob(
    @CurrentUser() user: AuthenticatedUser,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Param('jobId') jobId: string,
    @Body() dto: ReconcileUnknownJobDto,
  ) {
    return this.queueBillingService.reconcileOrRetryJob(
      ctx.organizationId,
      user.userId,
      jobId,
      dto,
    );
  }

  // ---------- ELIGIBLE CAMPAIGNS ----------

  @Get('campaigns')
  @OrgScopeFrom('params', 'orgId')
  @BranchScopeFrom('query', 'branchId', true)
  @RequireOwnerPermissions('INBOX_READ')
  listCampaigns(
    @OwnerContext() ctx: OwnerResolvedContext,
    @Query('branchId') branchId?: string,
  ) {
    return this.queueBillingService.listCampaigns(ctx.organizationId, branchId, ctx);
  }

  @Post('campaigns/preview')
  @OrgScopeFrom('params', 'orgId')
  @BranchScopeFrom('body', 'branchId', true)
  @RequireOwnerPermissions('CAMPAIGN_CREATE')
  createCampaignPreview(
    @CurrentUser() user: AuthenticatedUser,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Body() dto: CreateCampaignDto,
  ) {
    return this.queueBillingService.createCampaignPreview(
      ctx.organizationId,
      user.userId,
      dto,
      ctx,
    );
  }

  @Get('campaigns/:campaignId')
  @OrgScopeFrom('params', 'orgId')
  @RequireOwnerPermissions('INBOX_READ')
  getCampaign(
    @OwnerContext() ctx: OwnerResolvedContext,
    @Param('campaignId') campaignId: string,
  ) {
    return this.queueBillingService.getCampaignDetail(ctx.organizationId, campaignId);
  }

  @Post('campaigns/:campaignId/:action')
  @OrgScopeFrom('params', 'orgId')
  @RequireOwnerPermissions('INBOX_READ')
  decideCampaign(
    @CurrentUser() user: AuthenticatedUser,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Param('campaignId') campaignId: string,
    @Param('action') action: string,
    @Body() dto: CampaignDecisionDto,
  ) {
    const act = action.toUpperCase();
    if (!['APPROVE', 'EXECUTE', 'PAUSE', 'CANCEL'].includes(act)) {
      throw new BadRequestException('Invalid campaign action.');
    }
    if (act === 'APPROVE' && !ctx.permissions.includes('CAMPAIGN_APPROVE')) {
      throw new ForbiddenException('Missing CAMPAIGN_APPROVE permission.');
    }
    if (act === 'EXECUTE' && !ctx.permissions.includes('CAMPAIGN_EXECUTE')) {
      throw new ForbiddenException('Missing CAMPAIGN_EXECUTE permission.');
    }
    if (
      (act === 'PAUSE' || act === 'CANCEL') &&
      !ctx.permissions.includes('CAMPAIGN_CANCEL') &&
      !ctx.permissions.includes('CAMPAIGN_APPROVE')
    ) {
      throw new ForbiddenException('Missing CAMPAIGN_CANCEL or CAMPAIGN_APPROVE permission.');
    }
    return this.queueBillingService.approveAndExecuteCampaign(
      ctx.organizationId,
      user.userId,
      campaignId,
      act as 'APPROVE' | 'EXECUTE' | 'PAUSE' | 'CANCEL',
      dto,
    );
  }

  // ---------- AUTOMATION WORKFLOWS, ANALYTICS & REALTIME EVENTS ----------

  @Get('workflows')
  @OrgScopeFrom('params', 'orgId')
  @BranchScopeFrom('query', 'branchId', true)
  @RequireOwnerPermissions('AUTOMATION_READ')
  listWorkflows(
    @CurrentUser() user: AuthenticatedUser,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Query('branchId') branchId?: string,
  ) {
    return this.workflowsService.listWorkflowsAndExecutions(
      ctx.organizationId,
      user.userId,
      branchId,
      ctx,
    );
  }

  @Post('workflows')
  @OrgScopeFrom('params', 'orgId')
  @RequireOwnerPermissions('AUTOMATION_WRITE')
  upsertWorkflow(
    @CurrentUser() user: AuthenticatedUser,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Body() dto: UpsertAutomationWorkflowDto,
  ) {
    return this.workflowsService.upsertWorkflow(
      ctx.organizationId,
      user.userId,
      ctx.permissions.includes('AUTOMATION_APPROVE'),
      dto,
    );
  }

  @Post('workflows/:workflowId/pause')
  @OrgScopeFrom('params', 'orgId')
  @RequireOwnerPermissions('AUTOMATION_APPROVE')
  pauseWorkflow(
    @CurrentUser() user: AuthenticatedUser,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Param('workflowId') workflowId: string,
    @Body() body: { paused: boolean },
  ) {
    return this.workflowsService.setWorkflowPause(
      ctx.organizationId,
      user.userId,
      workflowId,
      Boolean(body?.paused),
    );
  }

  @Post('workflows/:workflowId/test')
  @OrgScopeFrom('params', 'orgId')
  @RequireOwnerPermissions('AUTOMATION_READ')
  testWorkflowDryRun(
    @CurrentUser() user: AuthenticatedUser,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Param('workflowId') workflowId: string,
    @Body() dto: TestAutomationWorkflowDto,
  ) {
    return this.workflowsService.testWorkflowDryRun(
      ctx.organizationId,
      user.userId,
      workflowId,
      dto,
    );
  }

  @Post('workflows/:workflowId/trigger')
  @OrgScopeFrom('params', 'orgId')
  @RequireOwnerPermissions('AUTOMATION_WRITE')
  triggerWorkflow(
    @CurrentUser() user: AuthenticatedUser,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Param('workflowId') workflowId: string,
    @Body()
    body: {
      entityType: string;
      entityId: string;
      customerId?: string;
      contactId?: string;
      leadId?: string;
      payload?: Record<string, unknown>;
      dedupeSalt?: string;
    },
  ) {
    return this.workflowsService.executeWorkflowForTrigger(
      ctx.organizationId,
      user.userId,
      { workflowId, ...body },
    );
  }

  @Get('analytics')
  @OrgScopeFrom('params', 'orgId')
  @BranchScopeFrom('query', 'branchId', true)
  @RequireOwnerPermissions('COMM_REPORT_READ')
  getAnalytics(
    @OwnerContext() ctx: OwnerResolvedContext,
    @Query('branchId') branchId?: string,
  ) {
    return this.workflowsService.getCommunicationAnalytics(
      ctx.organizationId,
      branchId,
      ctx,
    );
  }

  @Get('events/since')
  @OrgScopeFrom('params', 'orgId')
  @RequireOwnerPermissions('INBOX_READ')
  pollEventsSince(
    @OwnerContext() ctx: OwnerResolvedContext,
    @Query('since') since?: string,
  ) {
    return {
      events: this.gateway.getEventsSince(ctx.organizationId, since),
      serverTime: new Date().toISOString(),
    };
  }

  // ---------- OWNER PHASE 7: INSTAGRAM OAUTH, IDENTITIES, PLAN DRAFT & SECURE DOCS ----------

  @Post('instagram/oauth/start')
  @OrgScopeFrom('params', 'orgId')
  @BranchScopeFrom('body', 'branchId', true)
  @RequireOwnerPermissions('CHANNEL_CONFIG_WRITE')
  startInstagramOAuth(
    @CurrentUser() user: AuthenticatedUser,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Body() dto: StartInstagramOAuthDto,
  ) {
    return this.instagramOAuthService.startOAuthAuthorization(
      ctx.organizationId,
      user.userId,
      {
        branchIds: dto.branchId ? [dto.branchId] : [],
        loginMode: dto.loginMode,
        redirectUri: dto.redirectUri,
      },
    );
  }

  @Post('instagram/oauth/callback')
  @OrgScopeFrom('params', 'orgId')
  @RequireOwnerPermissions('CHANNEL_CONFIG_WRITE')
  completeInstagramOAuth(
    @CurrentUser() user: AuthenticatedUser,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Body() dto: CompleteInstagramOAuthDto,
  ) {
    return this.instagramOAuthService.completeOAuthCallback(
      ctx.organizationId,
      user.userId,
      dto,
      ctx,
    );
  }

  @Post('instagram/simulate-account')
  @OrgScopeFrom('params', 'orgId')
  @BranchScopeFrom('body', 'branchId', true)
  @RequireOwnerPermissions('CHANNEL_CONFIG_WRITE')
  createSimulatedInstagramAccount(
    @CurrentUser() user: AuthenticatedUser,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Body() dto: CreateSimulatedInstagramDto,
  ) {
    return this.instagramOAuthService.createSimulatedInstagramAccount(
      ctx.organizationId,
      user.userId,
      {
        displayName: dto.displayName || 'FORGE Instagram',
        username: dto.username || 'forge_fitness_sim',
        branchIds: dto.branchId ? [dto.branchId] : [],
        humanAgentAuthorized: dto.humanAgentAuthorized,
      },
    );
  }

  @Post('instagram/accounts/:accountId/health')
  @OrgScopeFrom('params', 'orgId')
  @RequireOwnerPermissions('CHANNEL_CONFIG_WRITE')
  updateInstagramHealth(
    @CurrentUser() user: AuthenticatedUser,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Param('accountId') accountId: string,
    @Body() dto: UpdateInstagramHealthDto,
  ) {
    return this.instagramOAuthService.disconnectOrUpdateInstagramHealth(
      ctx.organizationId,
      user.userId,
      accountId,
      dto.action,
      ctx,
    );
  }

  @Post('instagram/simulate-webhook')
  @OrgScopeFrom('params', 'orgId')
  @RequireOwnerPermissions('CHANNEL_CONFIG_WRITE')
  simulateInstagramWebhook(
    @OwnerContext() ctx: OwnerResolvedContext,
    @Body() dto: SimulateInstagramWebhookDto,
  ) {
    return this.instagramInboundService.simulateInstagramWebhook(
      ctx.organizationId,
      dto.channelAccountId,
      dto.payload,
    );
  }

  @Get('identities')
  @OrgScopeFrom('params', 'orgId')
  @RequireOwnerPermissions('INBOX_READ')
  listExternalIdentities(
    @OwnerContext() ctx: OwnerResolvedContext,
    @Query('linkStatus') linkStatus?: string,
  ) {
    return this.instagramOAuthService.listExternalIdentities(ctx.organizationId, {
      status: linkStatus,
    });
  }

  @Post('identities/:identityId/link')
  @OrgScopeFrom('params', 'orgId')
  @RequireOwnerPermissions('INBOX_WRITE')
  linkOrUnlinkExternalIdentity(
    @CurrentUser() user: AuthenticatedUser,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Param('identityId') identityId: string,
    @Body() dto: LinkExternalIdentityDto,
  ) {
    return this.instagramOAuthService.linkOrUnlinkExternalIdentity(
      ctx.organizationId,
      user.userId,
      identityId,
      dto,
    );
  }

  @Post('documents/access-link')
  @OrgScopeFrom('params', 'orgId')
  @RequireOwnerPermissions('INBOX_WRITE')
  createDocumentAccessLink(
    @CurrentUser() user: AuthenticatedUser,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Body() dto: CreateDocumentAccessLinkDto,
  ) {
    return this.instagramOAuthService.createProtectedDocumentAccess(
      ctx.organizationId,
      user.userId,
      dto,
      ctx,
    );
  }

  @Post('conversations/:conversationId/ig-plan-draft')
  @OrgScopeFrom('params', 'orgId')
  @RequireOwnerPermissions('INBOX_READ')
  generateInstagramPlanDraft(
    @OwnerContext() ctx: OwnerResolvedContext,
    @Param('conversationId') conversationId: string,
  ) {
    return this.inboxService.generateInstagramPlanReplyDraft(
      ctx.organizationId,
      conversationId,
      ctx,
    );
  }

  // ---------- WACRM DATABASE-BACKED QUICK REPLIES ----------

  @Get('quick-replies')
  @OrgScopeFrom('params', 'orgId')
  @RequireOwnerPermissions('INBOX_READ')
  listQuickReplies(@OwnerContext() ctx: OwnerResolvedContext) {
    return this.templatesService.listQuickReplies(ctx.organizationId);
  }

  @Post('quick-replies')
  @OrgScopeFrom('params', 'orgId')
  @RequireOwnerPermissions('INBOX_WRITE')
  createQuickReply(
    @CurrentUser() user: AuthenticatedUser,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Body() dto: CreateQuickReplyDto,
  ) {
    return this.templatesService.createQuickReply(ctx.organizationId, user.userId, dto);
  }

  @Delete('quick-replies/:replyId')
  @OrgScopeFrom('params', 'orgId')
  @RequireOwnerPermissions('INBOX_WRITE')
  deleteQuickReply(
    @CurrentUser() user: AuthenticatedUser,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Param('replyId') replyId: string,
  ) {
    return this.templatesService.deleteQuickReply(ctx.organizationId, user.userId, replyId);
  }

  // ---------- GROUNDED ORG KNOWLEDGE BASE & SUGGESTED REPLIES ----------

  @Get('knowledge')
  @OrgScopeFrom('params', 'orgId')
  @RequireOwnerPermissions('INBOX_READ')
  listKnowledge(
    @OwnerContext() ctx: OwnerResolvedContext,
    @Query('branchId') branchId?: string,
  ) {
    return this.wacrmService.listKnowledgeEntries(ctx.organizationId, branchId, ctx);
  }

  @Post('knowledge')
  @OrgScopeFrom('params', 'orgId')
  @RequireOwnerPermissions('INBOX_WRITE')
  upsertKnowledge(
    @CurrentUser() user: AuthenticatedUser,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Body() dto: CreateKnowledgeEntryDto,
  ) {
    return this.wacrmService.upsertKnowledgeEntry(ctx.organizationId, user.userId, dto);
  }

  @Delete('knowledge/:entryId')
  @OrgScopeFrom('params', 'orgId')
  @RequireOwnerPermissions('INBOX_WRITE')
  deleteKnowledge(
    @CurrentUser() user: AuthenticatedUser,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Param('entryId') entryId: string,
  ) {
    return this.wacrmService.deleteKnowledgeEntry(ctx.organizationId, user.userId, entryId);
  }

  @Post('conversations/:conversationId/suggest-reply')
  @OrgScopeFrom('params', 'orgId')
  @RequireOwnerPermissions('INBOX_WRITE')
  suggestGroundedReply(
    @OwnerContext() ctx: OwnerResolvedContext,
    @Param('conversationId') conversationId: string,
    @Body() dto: SuggestReplyDto,
  ) {
    return this.wacrmService.suggestGroundedReply(
      ctx.organizationId,
      conversationId,
      dto,
      ctx,
    );
  }

  // ---------- SUPPORT TICKET WORKFLOWS ----------

  @Get('tickets')
  @OrgScopeFrom('params', 'orgId')
  @RequireOwnerPermissions('INBOX_READ')
  listTickets(
    @OwnerContext() ctx: OwnerResolvedContext,
    @Query('status') status?: string,
    @Query('conversationId') conversationId?: string,
    @Query('contactId') contactId?: string,
  ) {
    return this.wacrmService.listSupportTickets(
      ctx.organizationId,
      { status, conversationId, contactId },
      ctx,
    );
  }

  @Post('tickets')
  @OrgScopeFrom('params', 'orgId')
  @RequireOwnerPermissions('INBOX_WRITE')
  createTicket(
    @CurrentUser() user: AuthenticatedUser,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Body() dto: CreateSupportTicketDto,
  ) {
    return this.wacrmService.createSupportTicket(ctx.organizationId, user.userId, dto, ctx);
  }

  @Patch('tickets/:ticketId')
  @OrgScopeFrom('params', 'orgId')
  @RequireOwnerPermissions('INBOX_WRITE')
  updateTicket(
    @CurrentUser() user: AuthenticatedUser,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Param('ticketId') ticketId: string,
    @Body() dto: UpdateSupportTicketDto,
  ) {
    return this.wacrmService.updateSupportTicket(
      ctx.organizationId,
      user.userId,
      ticketId,
      dto,
      ctx,
    );
  }
}
