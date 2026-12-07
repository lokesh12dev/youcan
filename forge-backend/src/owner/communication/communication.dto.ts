import {
  BusinessConversationPriority,
  BusinessConversationStatus,
  BusinessMessageState,
  ConsentScopeType,
  MessagingChannelType,
  MessagingEngineType,
  MessagingProviderMode,
  MessageTemplateCategory,
  MessageTemplateStatus,
} from '@prisma/client';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

export class UpdateOrgCommPolicyDto {
  @IsOptional()
  @IsBoolean()
  quietHoursEnabled?: boolean;

  @IsOptional()
  @Matches(/^\d{2}:\d{2}$/)
  quietHoursStart?: string;

  @IsOptional()
  @Matches(/^\d{2}:\d{2}$/)
  quietHoursEnd?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(5)
  maxAttemptsPerMessage?: number;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  webhookHmacKeyRef?: string;
}

export class SetEmergencyPauseDto {
  @IsBoolean()
  paused!: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(240)
  reason?: string;
}

export class CreateChannelAccountDto {
  @IsEnum(MessagingChannelType)
  channelType!: MessagingChannelType;

  @IsEnum(MessagingProviderMode)
  providerMode!: MessagingProviderMode;

  @IsEnum(MessagingEngineType)
  engine!: MessagingEngineType;

  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  displayName!: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  maskedPhoneNumber?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  providerSessionId?: string;

  @IsArray()
  @ArrayMaxSize(30)
  @IsString({ each: true })
  branchIds!: string[];

  @IsOptional()
  @IsBoolean()
  isDefaultForOrg?: boolean;

  @IsOptional()
  @IsBoolean()
  outgoingPaused?: boolean;
}

export class UpdateChannelAccountDto {
  @IsOptional()
  @IsString()
  @MaxLength(80)
  displayName?: string;

  @IsOptional()
  @IsEnum(MessagingEngineType)
  engine?: MessagingEngineType;

  @IsOptional()
  @IsEnum(MessagingProviderMode)
  providerMode?: MessagingProviderMode;

  @IsOptional()
  @IsBoolean()
  outgoingPaused?: boolean;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(30)
  @IsString({ each: true })
  branchIds?: string[];
}

export class SimulateInboundInboxMessageDto {
  @IsString()
  @IsNotEmpty()
  channelAccountId!: string;

  @IsOptional()
  @IsString()
  branchId?: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  providerEventId!: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  providerMessageId?: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  senderRawId!: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  senderDisplayName?: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(4000)
  bodyText!: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  messageType?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  quotedProviderMessageId?: string;

  @IsOptional()
  @IsString()
  eventTimestampIso?: string;
}

export class SimulateAckEventDto {
  @IsOptional()
  @IsString()
  messageId?: string;

  @IsOptional()
  @IsString()
  providerMessageId?: string;

  @IsEnum(BusinessMessageState)
  targetState!: BusinessMessageState;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  detail?: string;
}

export class AssignConversationDto {
  @IsOptional()
  @IsString()
  assignedToUserId?: string | null;
}

export class UpdateConversationDto {
  @IsOptional()
  @IsEnum(BusinessConversationStatus)
  status?: BusinessConversationStatus;

  @IsOptional()
  @IsEnum(BusinessConversationPriority)
  priority?: BusinessConversationPriority;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  categoryTag?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(15)
  @IsString({ each: true })
  tags?: string[];
}

export class SendInboxMessageDto {
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  bodyText?: string;

  @IsOptional()
  @IsBoolean()
  isInternalNote?: boolean;

  @IsOptional()
  @IsString()
  replyToMessageId?: string;

  @IsOptional()
  @IsString()
  templateId?: string;

  @IsOptional()
  @IsObject()
  templateVariables?: Record<string, string>;

  @IsOptional()
  @IsString()
  attachmentId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  idempotencyKey?: string;

  @IsOptional()
  @IsBoolean()
  bypassQueueForImmediateMock?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  simulateOutcome?: 'NORMAL' | 'TIMEOUT' | 'ERROR';

  @IsOptional()
  @IsBoolean()
  useHumanAgentTag?: boolean;
}

export class UploadAttachmentBase64Dto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(180)
  filename!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  mimeType!: string;

  @IsString()
  @IsNotEmpty()
  contentBase64!: string;
}

export class SendDocumentWhatsappDto {
  @IsString()
  @IsNotEmpty()
  documentType!: 'INVOICE' | 'PAYMENT_RECEIPT' | 'QUOTATION' | 'CREDIT_NOTE';

  @IsString()
  @IsNotEmpty()
  documentId!: string;

  @IsOptional()
  @IsString()
  channelAccountId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(10)
  language?: 'EN' | 'TA';

  @IsOptional()
  @IsString()
  templateId?: string;

  @IsOptional()
  @IsString()
  confirmedContactId?: string;

  @IsOptional()
  @IsString()
  customNote?: string;

  @IsOptional()
  @IsBoolean()
  previewOnly?: boolean;

  @IsOptional()
  @IsBoolean()
  processImmediately?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  idempotencyKey?: string;
}

export class UpsertMessageTemplateDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(60)
  code!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name!: string;

  @IsEnum(MessageTemplateCategory)
  category!: MessageTemplateCategory;

  @IsString()
  @IsNotEmpty()
  @MaxLength(16)
  language!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(2500)
  bodyText!: string;

  @IsOptional()
  @IsEnum(MessageTemplateStatus)
  status?: MessageTemplateStatus;

  @IsOptional()
  @IsBoolean()
  approveImmediately?: boolean;
}

export class PreviewTemplateDto {
  @IsString()
  @IsNotEmpty()
  bodyText!: string;

  @IsObject()
  variables!: Record<string, string>;
}

export class RecordConsentDecisionDto {
  @IsOptional()
  @IsString()
  contactId?: string;

  @IsOptional()
  @IsString()
  customerId?: string;

  @IsEnum(ConsentScopeType)
  scope!: ConsentScopeType;

  @IsString()
  @IsNotEmpty()
  action!: 'OPT_IN' | 'OPT_OUT' | 'LIFT_SUPPRESSION';

  @IsOptional()
  @IsString()
  @MaxLength(200)
  reason?: string;

  @IsOptional()
  @IsBoolean()
  overrideManualReconsent?: boolean;
}

export class EvaluateOptOutMessageDto {
  @IsOptional()
  @IsString()
  contactId?: string;

  @IsOptional()
  @IsString()
  customerId?: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  text!: string;
}

export class CreateCampaignDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  purpose!: string;

  @IsEnum(MessageTemplateCategory)
  category!: MessageTemplateCategory;

  @IsString()
  @IsNotEmpty()
  channelAccountId!: string;

  @IsOptional()
  @IsString()
  branchId?: string;

  @IsOptional()
  @IsString()
  templateVersionId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  customBodyText?: string;

  @IsObject()
  audienceFilter!: {
    segment:
      | 'ACTIVE_OPTED_IN_MEMBERS'
      | 'EXPIRING_MEMBERSHIPS'
      | 'OUTSTANDING_BALANCES'
      | 'CONFIRMED_TRIALS'
      | 'OPEN_FOLLOWUPS'
      | 'EXPLICIT_CONTACTS';
    branchId?: string;
    expiryWithinDays?: number;
    contactIds?: string[];
    customerIds?: string[];
  };

  @IsOptional()
  @IsString()
  scheduledAtIso?: string;
}

export class CampaignDecisionDto {
  @IsOptional()
  @IsString()
  @MaxLength(200)
  note?: string;
}

export class WorkflowActionStepDto {
  @IsString()
  @IsNotEmpty()
  actionType!:
    | 'CREATE_TASK'
    | 'ASSIGN_LEAD'
    | 'ADD_TAG'
    | 'SUGGEST_REPLY'
    | 'CREATE_REMINDER_INTENT'
    | 'GENERATE_DOCUMENT'
    | 'QUEUE_MESSAGE'
    | 'INTERNAL_NOTIFICATION';

  @IsOptional()
  @IsObject()
  params?: Record<string, unknown>;
}

export class UpsertAutomationWorkflowDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(60)
  code!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(240)
  description?: string;

  @IsOptional()
  @IsString()
  branchId?: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  triggerEvent!: string;

  @IsObject()
  conditions!: Record<string, unknown>;

  @IsArray()
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => WorkflowActionStepDto)
  actions!: WorkflowActionStepDto[];

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(10080)
  delayMinutes?: number;

  @IsOptional()
  @IsObject()
  stopConditions?: Record<string, unknown>;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @IsBoolean()
  isPaused?: boolean;
}

export class TestAutomationWorkflowDto {
  @IsOptional()
  @IsString()
  customerId?: string;

  @IsOptional()
  @IsString()
  contactId?: string;

  @IsOptional()
  @IsString()
  leadId?: string;

  @IsOptional()
  @IsString()
  invoiceId?: string;

  @IsOptional()
  @IsObject()
  samplePayload?: Record<string, unknown>;
}

export class ProcessQueueDto {
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  simulateOutcome?: 'NORMAL' | 'TIMEOUT' | 'ERROR';

  @IsOptional()
  @IsBoolean()
  useHumanAgentTag?: boolean;
}

export class ReconcileUnknownJobDto {
  @IsString()
  @IsNotEmpty()
  resolution!: 'CONFIRMED_SENT' | 'CONFIRMED_NOT_SENT_RETRY' | 'CANCELLED';

  @IsOptional()
  @IsString()
  @MaxLength(200)
  note?: string;
}

export class StartInstagramOAuthDto {
  @IsOptional()
  @IsString()
  branchId?: string;

  @IsOptional()
  @IsString()
  channelAccountId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  loginMode?: 'INSTAGRAM_LOGIN' | 'FACEBOOK_LOGIN';

  @IsOptional()
  @IsString()
  @MaxLength(400)
  redirectUri?: string;
}

export class CompleteInstagramOAuthDto {
  @IsString()
  @IsNotEmpty()
  state!: string;

  @IsString()
  @IsNotEmpty()
  code!: string;

  @IsOptional()
  @IsString()
  @MaxLength(400)
  redirectUri?: string;
}

export class CreateSimulatedInstagramDto {
  @IsOptional()
  @IsString()
  @MaxLength(80)
  displayName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  username?: string;

  @IsOptional()
  @IsString()
  branchId?: string;

  @IsOptional()
  @IsBoolean()
  humanAgentAuthorized?: boolean;
}

export const INSTAGRAM_HEALTH_ACTIONS = [
  'DISCONNECT', 'REVOKE_TOKEN', 'EXPIRE_TOKEN', 'WEBHOOK_ERROR', 'RECONNECT_SIM', 'REFRESH_TOKEN',
] as const;

export class UpdateInstagramHealthDto {
  @IsIn(INSTAGRAM_HEALTH_ACTIONS)
  action!: (typeof INSTAGRAM_HEALTH_ACTIONS)[number];

  @IsOptional()
  @IsBoolean()
  humanAgentAuthorized?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  note?: string;
}

export class SimulateInstagramWebhookDto {
  @IsString()
  @IsNotEmpty()
  channelAccountId!: string;

  @IsObject()
  payload!: Record<string, unknown>;
}

export class LinkExternalIdentityDto {
  @IsString()
  @IsNotEmpty()
  action!: 'LINK' | 'UNLINK' | 'REJECT';

  @IsOptional()
  @IsString()
  contactId?: string;

  @IsOptional()
  @IsString()
  customerId?: string;
}

export class CreateDocumentAccessLinkDto {
  @IsString()
  @IsNotEmpty()
  documentType!: 'INVOICE' | 'PAYMENT_RECEIPT' | 'QUOTATION' | 'CREDIT_NOTE';

  @IsString()
  @IsNotEmpty()
  documentId!: string;

  @IsOptional()
  @IsString()
  conversationId?: string;

  @IsOptional()
  @IsString()
  confirmedContactId?: string;

  @IsOptional()
  @IsBoolean()
  sendInConversation?: boolean;
}

export class RedeemDocumentAccessDto {
  @IsString()
  @IsNotEmpty()
  token!: string;
}

export class CreateQuickReplyDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(32)
  shortcut!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  title!: string;

  @IsOptional()
  @IsIn(['SALES', 'SUPPORT', 'BILLING', 'CUSTOM'])
  category?: 'SALES' | 'SUPPORT' | 'BILLING' | 'CUSTOM';

  @IsString()
  @IsNotEmpty()
  @MaxLength(1200)
  contentText!: string;
}

export class CreateKnowledgeEntryDto {
  @IsOptional()
  @IsString()
  entryId?: string;

  @IsOptional()
  @IsString()
  branchId?: string;

  @IsOptional()
  @IsIn(['PRICING', 'TIMINGS', 'POLICIES', 'TRIALS', 'FAQ'])
  category?: 'PRICING' | 'TIMINGS' | 'POLICIES' | 'TRIALS' | 'FAQ';

  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  title!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(2000)
  contentText!: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  keywords?: string[];

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class SuggestReplyDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  promptHint?: string;
}

export class CreateSupportTicketDto {
  @IsOptional()
  @IsString()
  branchId?: string;

  @IsOptional()
  @IsString()
  conversationId?: string;

  @IsOptional()
  @IsString()
  contactId?: string;

  @IsOptional()
  @IsString()
  customerId?: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(160)
  subject!: string;

  @IsOptional()
  @IsIn(['BILLING', 'MEMBERSHIP', 'FACILITY', 'APP_ACCESS', 'GENERAL'])
  category?: 'BILLING' | 'MEMBERSHIP' | 'FACILITY' | 'APP_ACCESS' | 'GENERAL';

  @IsOptional()
  @IsIn(['LOW', 'MEDIUM', 'HIGH', 'URGENT'])
  priority?: 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';

  @IsOptional()
  @IsString()
  assignedToUserId?: string;
}

export class UpdateSupportTicketDto {
  @IsOptional()
  @IsIn(['OPEN', 'IN_PROGRESS', 'WAITING_MEMBER', 'RESOLVED', 'CLOSED'])
  status?: 'OPEN' | 'IN_PROGRESS' | 'WAITING_MEMBER' | 'RESOLVED' | 'CLOSED';

  @IsOptional()
  @IsIn(['LOW', 'MEDIUM', 'HIGH', 'URGENT'])
  priority?: 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';

  @IsOptional()
  @IsString()
  assignedToUserId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  resolutionNote?: string;
}
