-- CreateEnum
CREATE TYPE "ChannelConnectionState" AS ENUM ('NOT_CONFIGURED', 'DISCONNECTED', 'WAITING_FOR_AUTH', 'CONNECTING', 'CONNECTED', 'RECONNECTING', 'AUTH_EXPIRED', 'RESTRICTED', 'ERROR', 'DISABLED_BY_POLICY');

-- CreateEnum
CREATE TYPE "BusinessConversationStatus" AS ENUM ('OPEN', 'RESOLVED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "BusinessConversationPriority" AS ENUM ('LOW', 'NORMAL', 'HIGH');

-- CreateEnum
CREATE TYPE "BusinessMessageDirection" AS ENUM ('INBOUND', 'OUTBOUND');

-- CreateEnum
CREATE TYPE "BusinessMessageKind" AS ENUM ('TEXT', 'IMAGE', 'DOCUMENT', 'AUDIO', 'VIDEO', 'SYSTEM', 'NOTE');

-- CreateEnum
CREATE TYPE "BusinessMessageState" AS ENUM ('DRAFT', 'PENDING_APPROVAL', 'SCHEDULED', 'QUEUED', 'SENDING', 'PROVIDER_ACCEPTED', 'SENT', 'DELIVERED', 'READ', 'FAILED', 'CANCELLED', 'SUPPRESSED', 'UNKNOWN');

-- CreateEnum
CREATE TYPE "MessageTemplateCategory" AS ENUM ('ENQUIRY', 'MEMBERSHIP', 'FINANCIAL', 'OPERATIONAL', 'PROMOTIONAL');

-- CreateEnum
CREATE TYPE "MessageTemplateStatus" AS ENUM ('DRAFT', 'APPROVED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "CommunicationCampaignStatus" AS ENUM ('DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'SCHEDULED', 'RUNNING', 'PAUSED', 'COMPLETED', 'CANCELLED', 'FAILED', 'BLOCKED');

-- CreateEnum
CREATE TYPE "ConsentScopeType" AS ENUM ('OPERATIONAL', 'FINANCIAL', 'MEMBERSHIP', 'SUPPORT', 'PROMOTIONAL');

-- CreateEnum
CREATE TYPE "OutboundJobStatus" AS ENUM ('PENDING', 'LEASED', 'COMPLETED', 'FAILED', 'CANCELLED', 'SUPPRESSED', 'UNKNOWN_REVIEW');

-- CreateEnum
CREATE TYPE "AutomationWorkflowExecutionStatus" AS ENUM ('DRY_RUN', 'RUNNING', 'WAITING', 'COMPLETED', 'CANCELLED', 'FAILED', 'SKIPPED');

-- AlterEnum
ALTER TYPE "CrmInboundChannel" ADD VALUE 'WHATSAPP_OPENWA';

-- AlterEnum
ALTER TYPE "ReminderChannel" ADD VALUE 'WHATSAPP_OPENWA';

-- AlterEnum
ALTER TYPE "ReminderIntentStatus" ADD VALUE 'CANCELLED';

-- DropIndex
DROP INDEX "CrmConversationReference_organizationId_channel_externalThr_key";

-- DropIndex
DROP INDEX "CrmInboundEvent_organizationId_provider_providerEventId_key";

-- AlterTable
ALTER TABLE "CrmInboundEvent" ADD COLUMN     "attemptsCount" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "channelAccountRefId" TEXT,
ADD COLUMN     "conversationId" TEXT,
ADD COLUMN     "lastError" TEXT,
ADD COLUMN     "rawPayloadRedactedJson" TEXT;

-- CreateTable
CREATE TABLE "OrgCommunicationPolicy" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "globalPauseActive" BOOLEAN NOT NULL DEFAULT false,
    "pauseReason" TEXT,
    "pausedAt" TIMESTAMP(3),
    "pausedByUserId" TEXT,
    "quietHoursEnabled" BOOLEAN NOT NULL DEFAULT true,
    "quietHoursStart" TEXT NOT NULL DEFAULT '21:00',
    "quietHoursEnd" TEXT NOT NULL DEFAULT '09:00',
    "defaultTimezone" TEXT NOT NULL DEFAULT 'Asia/Kolkata',
    "maxAttemptsPerMessage" INTEGER NOT NULL DEFAULT 3,
    "webhookHmacKeyRef" TEXT,
    "updatedByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OrgCommunicationPolicy_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ChannelAccount" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "channelType" "MessagingChannelType" NOT NULL DEFAULT 'WHATSAPP_OPENWA',
    "providerMode" "MessagingProviderMode" NOT NULL DEFAULT 'MOCK',
    "engine" "MessagingEngineType" NOT NULL DEFAULT 'MOCK',
    "displayName" TEXT NOT NULL,
    "maskedPhoneNumber" TEXT,
    "identityJid" TEXT,
    "providerSessionId" TEXT,
    "webhookSecretHash" TEXT,
    "connectionState" "ChannelConnectionState" NOT NULL DEFAULT 'NOT_CONFIGURED',
    "outgoingPaused" BOOLEAN NOT NULL DEFAULT false,
    "isDefaultForOrg" BOOLEAN NOT NULL DEFAULT false,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "capabilitiesJson" TEXT,
    "lastConnectedAt" TIMESTAMP(3),
    "lastInboundAt" TIMESTAMP(3),
    "lastOutgoingAckAt" TIMESTAMP(3),
    "lastErrorText" TEXT,
    "createdByUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ChannelAccount_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ChannelBranchAssignment" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "channelAccountId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ChannelBranchAssignment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ChannelHealthEvent" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "channelAccountId" TEXT NOT NULL,
    "state" "ChannelConnectionState" NOT NULL,
    "eventKind" TEXT NOT NULL,
    "detail" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ChannelHealthEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BusinessConversation" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "branchId" TEXT,
    "channelAccountId" TEXT NOT NULL,
    "externalThreadId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "contactId" TEXT,
    "customerId" TEXT,
    "leadId" TEXT,
    "assignedToUserId" TEXT,
    "activeResponderUserId" TEXT,
    "activeResponderAt" TIMESTAMP(3),
    "status" "BusinessConversationStatus" NOT NULL DEFAULT 'OPEN',
    "priority" "BusinessConversationPriority" NOT NULL DEFAULT 'NORMAL',
    "categoryTag" TEXT,
    "tagsJson" TEXT,
    "unreadCount" INTEGER NOT NULL DEFAULT 0,
    "lastMessagePreview" TEXT,
    "lastMessageAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastInboundAt" TIMESTAMP(3),
    "lastOutboundAt" TIMESTAMP(3),
    "firstHumanResponseAt" TIMESTAMP(3),
    "resolvedAt" TIMESTAMP(3),
    "isSimulated" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BusinessConversation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ConversationParticipant" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "externalId" TEXT NOT NULL,
    "displayName" TEXT,
    "contactId" TEXT,
    "customerId" TEXT,
    "resolvedVia" TEXT NOT NULL DEFAULT 'DIRECT_JID',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ConversationParticipant_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BusinessMessage" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "direction" "BusinessMessageDirection" NOT NULL,
    "messageKind" "BusinessMessageKind" NOT NULL DEFAULT 'TEXT',
    "isInternalNote" BOOLEAN NOT NULL DEFAULT false,
    "senderActorType" TEXT NOT NULL DEFAULT 'STAFF',
    "senderUserId" TEXT,
    "senderDisplay" TEXT,
    "bodyText" TEXT NOT NULL,
    "replyToMessageId" TEXT,
    "quotedProviderMessageId" TEXT,
    "providerMessageId" TEXT,
    "externalEventId" TEXT,
    "state" "BusinessMessageState" NOT NULL DEFAULT 'QUEUED',
    "stateUpdatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "templateVersionId" TEXT,
    "sourceDocumentType" TEXT,
    "sourceDocumentId" TEXT,
    "idempotencyKey" TEXT,
    "isSimulated" BOOLEAN NOT NULL DEFAULT true,
    "occurredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BusinessMessage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MessageAttachment" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "messageId" TEXT NOT NULL,
    "storagePathRel" TEXT NOT NULL,
    "originalFilename" TEXT NOT NULL,
    "safeFilename" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "sha256" TEXT NOT NULL,
    "sourceUrlRedacted" TEXT,
    "scanStatus" TEXT NOT NULL DEFAULT 'VALIDATED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MessageAttachment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MessageDeliveryEvent" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "messageId" TEXT NOT NULL,
    "fromState" "BusinessMessageState",
    "toState" "BusinessMessageState" NOT NULL,
    "evidenceSource" TEXT NOT NULL,
    "providerStatus" TEXT,
    "detail" TEXT NOT NULL,
    "occurredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MessageDeliveryEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ConversationReadState" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "lastReadAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ConversationReadState_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InboundProcessingAttempt" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "inboundEventId" TEXT NOT NULL,
    "attemptNumber" INTEGER NOT NULL,
    "outcome" TEXT NOT NULL,
    "errorMessage" TEXT,
    "attemptedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InboundProcessingAttempt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OutboundMessageJob" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "branchId" TEXT,
    "channelAccountId" TEXT NOT NULL,
    "conversationId" TEXT,
    "messageId" TEXT,
    "customerId" TEXT,
    "contactId" TEXT,
    "recipientAddress" TEXT NOT NULL,
    "consentScope" "ConsentScopeType" NOT NULL DEFAULT 'OPERATIONAL',
    "messageCategory" TEXT NOT NULL DEFAULT 'ENQUIRY',
    "templateVersionId" TEXT,
    "payloadJson" TEXT NOT NULL,
    "status" "OutboundJobStatus" NOT NULL DEFAULT 'PENDING',
    "attemptCount" INTEGER NOT NULL DEFAULT 0,
    "maxAttempts" INTEGER NOT NULL DEFAULT 3,
    "scheduledFor" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "nextAttemptAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "leaseOwner" TEXT,
    "leaseExpiresAt" TIMESTAMP(3),
    "idempotencyKey" TEXT NOT NULL,
    "requiresApproval" BOOLEAN NOT NULL DEFAULT false,
    "approvedByUserId" TEXT,
    "suppressedReason" TEXT,
    "lastError" TEXT,
    "providerMessageId" TEXT,
    "sourceDocumentType" TEXT,
    "sourceDocumentId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OutboundMessageJob_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MessageJobAttempt" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "jobId" TEXT NOT NULL,
    "attemptNumber" INTEGER NOT NULL,
    "providerName" TEXT NOT NULL,
    "outcome" TEXT NOT NULL,
    "httpStatus" INTEGER,
    "providerMessageId" TEXT,
    "detail" TEXT NOT NULL,
    "attemptedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MessageJobAttempt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DeadLetterMessageJob" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "jobId" TEXT NOT NULL,
    "reasonCode" TEXT NOT NULL,
    "detail" TEXT NOT NULL,
    "resolvedStatus" TEXT NOT NULL DEFAULT 'OPEN',
    "resolvedByUserId" TEXT,
    "resolvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DeadLetterMessageJob_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ConsentEvent" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "contactId" TEXT,
    "customerId" TEXT,
    "scope" "ConsentScopeType" NOT NULL,
    "action" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "evidenceText" TEXT,
    "actorUserId" TEXT,
    "occurredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ConsentEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ContactSuppression" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "contactId" TEXT,
    "customerId" TEXT,
    "normalizedPhone" TEXT,
    "externalJid" TEXT,
    "reason" TEXT NOT NULL,
    "sourceEventId" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "suppressedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "liftedAt" TIMESTAMP(3),
    "liftedByUserId" TEXT,

    CONSTRAINT "ContactSuppression_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MessageTemplate" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "category" "MessageTemplateCategory" NOT NULL,
    "language" TEXT NOT NULL DEFAULT 'EN',
    "status" "MessageTemplateStatus" NOT NULL DEFAULT 'DRAFT',
    "currentVersion" INTEGER NOT NULL DEFAULT 1,
    "isSystemPreset" BOOLEAN NOT NULL DEFAULT false,
    "createdByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MessageTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MessageTemplateVersion" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "templateId" TEXT NOT NULL,
    "versionNumber" INTEGER NOT NULL,
    "bodyText" TEXT NOT NULL,
    "variableKeysJson" TEXT NOT NULL,
    "isApproved" BOOLEAN NOT NULL DEFAULT false,
    "approvedByUserId" TEXT,
    "approvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MessageTemplateVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CommunicationCampaign" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "branchId" TEXT,
    "channelAccountId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "purpose" TEXT NOT NULL,
    "category" "MessageTemplateCategory" NOT NULL,
    "audienceFilterJson" TEXT NOT NULL,
    "templateVersionId" TEXT,
    "customBodyText" TEXT,
    "status" "CommunicationCampaignStatus" NOT NULL DEFAULT 'DRAFT',
    "scheduledAt" TIMESTAMP(3),
    "startedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "pausedReason" TEXT,
    "totalCandidateCount" INTEGER NOT NULL DEFAULT 0,
    "eligibleCount" INTEGER NOT NULL DEFAULT 0,
    "suppressedCount" INTEGER NOT NULL DEFAULT 0,
    "createdByUserId" TEXT NOT NULL,
    "approvedByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CommunicationCampaign_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CampaignRecipient" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "contactId" TEXT,
    "customerId" TEXT,
    "recipientName" TEXT NOT NULL,
    "recipientAddress" TEXT NOT NULL,
    "resolvedVarsJson" TEXT,
    "renderedBody" TEXT,
    "eligibilityStatus" TEXT NOT NULL,
    "suppressionReason" TEXT,
    "deliveryState" TEXT NOT NULL DEFAULT 'PENDING',
    "outboundJobId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CampaignRecipient_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CampaignApproval" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "decision" TEXT NOT NULL,
    "note" TEXT,
    "actorUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CampaignApproval_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AutomationWorkflow" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "branchId" TEXT,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "triggerEvent" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT false,
    "isPaused" BOOLEAN NOT NULL DEFAULT false,
    "currentVersion" INTEGER NOT NULL DEFAULT 1,
    "maxAttempts" INTEGER NOT NULL DEFAULT 2,
    "createdByUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AutomationWorkflow_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AutomationWorkflowVersion" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "workflowId" TEXT NOT NULL,
    "versionNumber" INTEGER NOT NULL,
    "triggerEvent" TEXT NOT NULL,
    "conditionsJson" TEXT NOT NULL,
    "actionsJson" TEXT NOT NULL,
    "delayMinutes" INTEGER NOT NULL DEFAULT 0,
    "stopConditionsJson" TEXT,
    "isApproved" BOOLEAN NOT NULL DEFAULT true,
    "approvedByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AutomationWorkflowVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AutomationExecution" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "workflowId" TEXT NOT NULL,
    "workflowVersionId" TEXT NOT NULL,
    "triggerEvent" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "dedupeKey" TEXT NOT NULL,
    "conversationId" TEXT,
    "leadId" TEXT,
    "customerId" TEXT,
    "contactId" TEXT,
    "status" "AutomationWorkflowExecutionStatus" NOT NULL DEFAULT 'RUNNING',
    "isDryRun" BOOLEAN NOT NULL DEFAULT false,
    "stopReason" TEXT,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),

    CONSTRAINT "AutomationExecution_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AutomationStepExecution" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "executionId" TEXT NOT NULL,
    "stepOrder" INTEGER NOT NULL,
    "actionType" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "detailJson" TEXT,
    "executedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AutomationStepExecution_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "OrgCommunicationPolicy_organizationId_key" ON "OrgCommunicationPolicy"("organizationId");

-- CreateIndex
CREATE INDEX "ChannelAccount_organizationId_channelType_isActive_idx" ON "ChannelAccount"("organizationId", "channelType", "isActive");

-- CreateIndex
CREATE INDEX "ChannelAccount_providerSessionId_idx" ON "ChannelAccount"("providerSessionId");

-- CreateIndex
CREATE INDEX "ChannelBranchAssignment_organizationId_branchId_idx" ON "ChannelBranchAssignment"("organizationId", "branchId");

-- CreateIndex
CREATE UNIQUE INDEX "ChannelBranchAssignment_channelAccountId_branchId_key" ON "ChannelBranchAssignment"("channelAccountId", "branchId");

-- CreateIndex
CREATE INDEX "ChannelHealthEvent_channelAccountId_createdAt_idx" ON "ChannelHealthEvent"("channelAccountId", "createdAt");

-- CreateIndex
CREATE INDEX "ChannelHealthEvent_organizationId_createdAt_idx" ON "ChannelHealthEvent"("organizationId", "createdAt");

-- CreateIndex
CREATE INDEX "BusinessConversation_organizationId_status_lastMessageAt_idx" ON "BusinessConversation"("organizationId", "status", "lastMessageAt");

-- CreateIndex
CREATE INDEX "BusinessConversation_organizationId_branchId_assignedToUser_idx" ON "BusinessConversation"("organizationId", "branchId", "assignedToUserId");

-- CreateIndex
CREATE INDEX "BusinessConversation_customerId_idx" ON "BusinessConversation"("customerId");

-- CreateIndex
CREATE INDEX "BusinessConversation_leadId_idx" ON "BusinessConversation"("leadId");

-- CreateIndex
CREATE UNIQUE INDEX "BusinessConversation_organizationId_channelAccountId_extern_key" ON "BusinessConversation"("organizationId", "channelAccountId", "externalThreadId");

-- CreateIndex
CREATE INDEX "ConversationParticipant_organizationId_externalId_idx" ON "ConversationParticipant"("organizationId", "externalId");

-- CreateIndex
CREATE UNIQUE INDEX "ConversationParticipant_conversationId_externalId_key" ON "ConversationParticipant"("conversationId", "externalId");

-- CreateIndex
CREATE INDEX "BusinessMessage_organizationId_conversationId_occurredAt_idx" ON "BusinessMessage"("organizationId", "conversationId", "occurredAt");

-- CreateIndex
CREATE INDEX "BusinessMessage_providerMessageId_idx" ON "BusinessMessage"("providerMessageId");

-- CreateIndex
CREATE INDEX "BusinessMessage_sourceDocumentType_sourceDocumentId_idx" ON "BusinessMessage"("sourceDocumentType", "sourceDocumentId");

-- CreateIndex
CREATE UNIQUE INDEX "BusinessMessage_organizationId_idempotencyKey_key" ON "BusinessMessage"("organizationId", "idempotencyKey");

-- CreateIndex
CREATE INDEX "MessageAttachment_messageId_idx" ON "MessageAttachment"("messageId");

-- CreateIndex
CREATE INDEX "MessageAttachment_organizationId_sha256_idx" ON "MessageAttachment"("organizationId", "sha256");

-- CreateIndex
CREATE INDEX "MessageDeliveryEvent_messageId_occurredAt_idx" ON "MessageDeliveryEvent"("messageId", "occurredAt");

-- CreateIndex
CREATE INDEX "MessageDeliveryEvent_organizationId_occurredAt_idx" ON "MessageDeliveryEvent"("organizationId", "occurredAt");

-- CreateIndex
CREATE INDEX "ConversationReadState_userId_lastReadAt_idx" ON "ConversationReadState"("userId", "lastReadAt");

-- CreateIndex
CREATE UNIQUE INDEX "ConversationReadState_conversationId_userId_key" ON "ConversationReadState"("conversationId", "userId");

-- CreateIndex
CREATE INDEX "InboundProcessingAttempt_inboundEventId_attemptNumber_idx" ON "InboundProcessingAttempt"("inboundEventId", "attemptNumber");

-- CreateIndex
CREATE INDEX "OutboundMessageJob_organizationId_status_nextAttemptAt_idx" ON "OutboundMessageJob"("organizationId", "status", "nextAttemptAt");

-- CreateIndex
CREATE INDEX "OutboundMessageJob_sourceDocumentType_sourceDocumentId_stat_idx" ON "OutboundMessageJob"("sourceDocumentType", "sourceDocumentId", "status");

-- CreateIndex
CREATE INDEX "OutboundMessageJob_customerId_status_idx" ON "OutboundMessageJob"("customerId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "OutboundMessageJob_organizationId_idempotencyKey_key" ON "OutboundMessageJob"("organizationId", "idempotencyKey");

-- CreateIndex
CREATE INDEX "MessageJobAttempt_jobId_attemptNumber_idx" ON "MessageJobAttempt"("jobId", "attemptNumber");

-- CreateIndex
CREATE INDEX "DeadLetterMessageJob_organizationId_resolvedStatus_createdA_idx" ON "DeadLetterMessageJob"("organizationId", "resolvedStatus", "createdAt");

-- CreateIndex
CREATE INDEX "ConsentEvent_organizationId_contactId_occurredAt_idx" ON "ConsentEvent"("organizationId", "contactId", "occurredAt");

-- CreateIndex
CREATE INDEX "ConsentEvent_organizationId_customerId_occurredAt_idx" ON "ConsentEvent"("organizationId", "customerId", "occurredAt");

-- CreateIndex
CREATE INDEX "ContactSuppression_organizationId_isActive_normalizedPhone_idx" ON "ContactSuppression"("organizationId", "isActive", "normalizedPhone");

-- CreateIndex
CREATE INDEX "ContactSuppression_organizationId_isActive_contactId_idx" ON "ContactSuppression"("organizationId", "isActive", "contactId");

-- CreateIndex
CREATE INDEX "ContactSuppression_organizationId_isActive_customerId_idx" ON "ContactSuppression"("organizationId", "isActive", "customerId");

-- CreateIndex
CREATE INDEX "MessageTemplate_organizationId_category_status_idx" ON "MessageTemplate"("organizationId", "category", "status");

-- CreateIndex
CREATE UNIQUE INDEX "MessageTemplate_organizationId_code_language_key" ON "MessageTemplate"("organizationId", "code", "language");

-- CreateIndex
CREATE INDEX "MessageTemplateVersion_organizationId_isApproved_idx" ON "MessageTemplateVersion"("organizationId", "isApproved");

-- CreateIndex
CREATE UNIQUE INDEX "MessageTemplateVersion_templateId_versionNumber_key" ON "MessageTemplateVersion"("templateId", "versionNumber");

-- CreateIndex
CREATE INDEX "CommunicationCampaign_organizationId_status_createdAt_idx" ON "CommunicationCampaign"("organizationId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "CampaignRecipient_organizationId_campaignId_eligibilityStat_idx" ON "CampaignRecipient"("organizationId", "campaignId", "eligibilityStatus");

-- CreateIndex
CREATE UNIQUE INDEX "CampaignRecipient_campaignId_recipientAddress_key" ON "CampaignRecipient"("campaignId", "recipientAddress");

-- CreateIndex
CREATE INDEX "CampaignApproval_campaignId_createdAt_idx" ON "CampaignApproval"("campaignId", "createdAt");

-- CreateIndex
CREATE INDEX "AutomationWorkflow_organizationId_triggerEvent_isActive_idx" ON "AutomationWorkflow"("organizationId", "triggerEvent", "isActive");

-- CreateIndex
CREATE UNIQUE INDEX "AutomationWorkflow_organizationId_code_key" ON "AutomationWorkflow"("organizationId", "code");

-- CreateIndex
CREATE INDEX "AutomationWorkflowVersion_organizationId_triggerEvent_idx" ON "AutomationWorkflowVersion"("organizationId", "triggerEvent");

-- CreateIndex
CREATE UNIQUE INDEX "AutomationWorkflowVersion_workflowId_versionNumber_key" ON "AutomationWorkflowVersion"("workflowId", "versionNumber");

-- CreateIndex
CREATE INDEX "AutomationExecution_workflowId_startedAt_idx" ON "AutomationExecution"("workflowId", "startedAt");

-- CreateIndex
CREATE UNIQUE INDEX "AutomationExecution_organizationId_dedupeKey_key" ON "AutomationExecution"("organizationId", "dedupeKey");

-- CreateIndex
CREATE INDEX "AutomationStepExecution_executionId_stepOrder_idx" ON "AutomationStepExecution"("executionId", "stepOrder");

-- CreateIndex
CREATE UNIQUE INDEX "CrmConversationReference_organizationId_channel_externalAcc_key" ON "CrmConversationReference"("organizationId", "channel", "externalAccountId", "externalThreadId");

-- CreateIndex
CREATE INDEX "CrmInboundEvent_channelAccountRefId_receivedAt_idx" ON "CrmInboundEvent"("channelAccountRefId", "receivedAt");

-- CreateIndex
CREATE UNIQUE INDEX "CrmInboundEvent_organizationId_channelAccountId_provider_pr_key" ON "CrmInboundEvent"("organizationId", "channelAccountId", "provider", "providerEventId");

-- AddForeignKey
ALTER TABLE "CrmInboundEvent" ADD CONSTRAINT "CrmInboundEvent_channelAccountRefId_fkey" FOREIGN KEY ("channelAccountRefId") REFERENCES "ChannelAccount"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrgCommunicationPolicy" ADD CONSTRAINT "OrgCommunicationPolicy_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChannelAccount" ADD CONSTRAINT "ChannelAccount_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChannelBranchAssignment" ADD CONSTRAINT "ChannelBranchAssignment_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChannelBranchAssignment" ADD CONSTRAINT "ChannelBranchAssignment_channelAccountId_fkey" FOREIGN KEY ("channelAccountId") REFERENCES "ChannelAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChannelBranchAssignment" ADD CONSTRAINT "ChannelBranchAssignment_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChannelHealthEvent" ADD CONSTRAINT "ChannelHealthEvent_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChannelHealthEvent" ADD CONSTRAINT "ChannelHealthEvent_channelAccountId_fkey" FOREIGN KEY ("channelAccountId") REFERENCES "ChannelAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BusinessConversation" ADD CONSTRAINT "BusinessConversation_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BusinessConversation" ADD CONSTRAINT "BusinessConversation_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BusinessConversation" ADD CONSTRAINT "BusinessConversation_channelAccountId_fkey" FOREIGN KEY ("channelAccountId") REFERENCES "ChannelAccount"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BusinessConversation" ADD CONSTRAINT "BusinessConversation_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "CrmContact"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BusinessConversation" ADD CONSTRAINT "BusinessConversation_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BusinessConversation" ADD CONSTRAINT "BusinessConversation_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "CrmLeadRecord"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BusinessConversation" ADD CONSTRAINT "BusinessConversation_assignedToUserId_fkey" FOREIGN KEY ("assignedToUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BusinessConversation" ADD CONSTRAINT "BusinessConversation_activeResponderUserId_fkey" FOREIGN KEY ("activeResponderUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConversationParticipant" ADD CONSTRAINT "ConversationParticipant_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConversationParticipant" ADD CONSTRAINT "ConversationParticipant_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "BusinessConversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConversationParticipant" ADD CONSTRAINT "ConversationParticipant_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "CrmContact"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConversationParticipant" ADD CONSTRAINT "ConversationParticipant_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BusinessMessage" ADD CONSTRAINT "BusinessMessage_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BusinessMessage" ADD CONSTRAINT "BusinessMessage_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "BusinessConversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BusinessMessage" ADD CONSTRAINT "BusinessMessage_senderUserId_fkey" FOREIGN KEY ("senderUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BusinessMessage" ADD CONSTRAINT "BusinessMessage_replyToMessageId_fkey" FOREIGN KEY ("replyToMessageId") REFERENCES "BusinessMessage"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BusinessMessage" ADD CONSTRAINT "BusinessMessage_templateVersionId_fkey" FOREIGN KEY ("templateVersionId") REFERENCES "MessageTemplateVersion"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MessageAttachment" ADD CONSTRAINT "MessageAttachment_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MessageAttachment" ADD CONSTRAINT "MessageAttachment_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "BusinessMessage"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MessageDeliveryEvent" ADD CONSTRAINT "MessageDeliveryEvent_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MessageDeliveryEvent" ADD CONSTRAINT "MessageDeliveryEvent_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "BusinessMessage"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConversationReadState" ADD CONSTRAINT "ConversationReadState_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConversationReadState" ADD CONSTRAINT "ConversationReadState_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "BusinessConversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConversationReadState" ADD CONSTRAINT "ConversationReadState_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InboundProcessingAttempt" ADD CONSTRAINT "InboundProcessingAttempt_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InboundProcessingAttempt" ADD CONSTRAINT "InboundProcessingAttempt_inboundEventId_fkey" FOREIGN KEY ("inboundEventId") REFERENCES "CrmInboundEvent"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OutboundMessageJob" ADD CONSTRAINT "OutboundMessageJob_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OutboundMessageJob" ADD CONSTRAINT "OutboundMessageJob_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OutboundMessageJob" ADD CONSTRAINT "OutboundMessageJob_channelAccountId_fkey" FOREIGN KEY ("channelAccountId") REFERENCES "ChannelAccount"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OutboundMessageJob" ADD CONSTRAINT "OutboundMessageJob_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "BusinessConversation"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OutboundMessageJob" ADD CONSTRAINT "OutboundMessageJob_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "BusinessMessage"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OutboundMessageJob" ADD CONSTRAINT "OutboundMessageJob_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OutboundMessageJob" ADD CONSTRAINT "OutboundMessageJob_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "CrmContact"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OutboundMessageJob" ADD CONSTRAINT "OutboundMessageJob_templateVersionId_fkey" FOREIGN KEY ("templateVersionId") REFERENCES "MessageTemplateVersion"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OutboundMessageJob" ADD CONSTRAINT "OutboundMessageJob_approvedByUserId_fkey" FOREIGN KEY ("approvedByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MessageJobAttempt" ADD CONSTRAINT "MessageJobAttempt_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MessageJobAttempt" ADD CONSTRAINT "MessageJobAttempt_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "OutboundMessageJob"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DeadLetterMessageJob" ADD CONSTRAINT "DeadLetterMessageJob_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DeadLetterMessageJob" ADD CONSTRAINT "DeadLetterMessageJob_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "OutboundMessageJob"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConsentEvent" ADD CONSTRAINT "ConsentEvent_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConsentEvent" ADD CONSTRAINT "ConsentEvent_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "CrmContact"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConsentEvent" ADD CONSTRAINT "ConsentEvent_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConsentEvent" ADD CONSTRAINT "ConsentEvent_actorUserId_fkey" FOREIGN KEY ("actorUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContactSuppression" ADD CONSTRAINT "ContactSuppression_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContactSuppression" ADD CONSTRAINT "ContactSuppression_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "CrmContact"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContactSuppression" ADD CONSTRAINT "ContactSuppression_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MessageTemplate" ADD CONSTRAINT "MessageTemplate_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MessageTemplate" ADD CONSTRAINT "MessageTemplate_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MessageTemplateVersion" ADD CONSTRAINT "MessageTemplateVersion_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MessageTemplateVersion" ADD CONSTRAINT "MessageTemplateVersion_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "MessageTemplate"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MessageTemplateVersion" ADD CONSTRAINT "MessageTemplateVersion_approvedByUserId_fkey" FOREIGN KEY ("approvedByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommunicationCampaign" ADD CONSTRAINT "CommunicationCampaign_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommunicationCampaign" ADD CONSTRAINT "CommunicationCampaign_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommunicationCampaign" ADD CONSTRAINT "CommunicationCampaign_channelAccountId_fkey" FOREIGN KEY ("channelAccountId") REFERENCES "ChannelAccount"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommunicationCampaign" ADD CONSTRAINT "CommunicationCampaign_templateVersionId_fkey" FOREIGN KEY ("templateVersionId") REFERENCES "MessageTemplateVersion"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommunicationCampaign" ADD CONSTRAINT "CommunicationCampaign_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommunicationCampaign" ADD CONSTRAINT "CommunicationCampaign_approvedByUserId_fkey" FOREIGN KEY ("approvedByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CampaignRecipient" ADD CONSTRAINT "CampaignRecipient_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CampaignRecipient" ADD CONSTRAINT "CampaignRecipient_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "CommunicationCampaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CampaignRecipient" ADD CONSTRAINT "CampaignRecipient_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "CrmContact"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CampaignRecipient" ADD CONSTRAINT "CampaignRecipient_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CampaignRecipient" ADD CONSTRAINT "CampaignRecipient_outboundJobId_fkey" FOREIGN KEY ("outboundJobId") REFERENCES "OutboundMessageJob"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CampaignApproval" ADD CONSTRAINT "CampaignApproval_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CampaignApproval" ADD CONSTRAINT "CampaignApproval_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "CommunicationCampaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CampaignApproval" ADD CONSTRAINT "CampaignApproval_actorUserId_fkey" FOREIGN KEY ("actorUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AutomationWorkflow" ADD CONSTRAINT "AutomationWorkflow_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AutomationWorkflow" ADD CONSTRAINT "AutomationWorkflow_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AutomationWorkflow" ADD CONSTRAINT "AutomationWorkflow_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AutomationWorkflowVersion" ADD CONSTRAINT "AutomationWorkflowVersion_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AutomationWorkflowVersion" ADD CONSTRAINT "AutomationWorkflowVersion_workflowId_fkey" FOREIGN KEY ("workflowId") REFERENCES "AutomationWorkflow"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AutomationWorkflowVersion" ADD CONSTRAINT "AutomationWorkflowVersion_approvedByUserId_fkey" FOREIGN KEY ("approvedByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AutomationExecution" ADD CONSTRAINT "AutomationExecution_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AutomationExecution" ADD CONSTRAINT "AutomationExecution_workflowId_fkey" FOREIGN KEY ("workflowId") REFERENCES "AutomationWorkflow"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AutomationExecution" ADD CONSTRAINT "AutomationExecution_workflowVersionId_fkey" FOREIGN KEY ("workflowVersionId") REFERENCES "AutomationWorkflowVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AutomationExecution" ADD CONSTRAINT "AutomationExecution_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "BusinessConversation"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AutomationExecution" ADD CONSTRAINT "AutomationExecution_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "CrmLeadRecord"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AutomationExecution" ADD CONSTRAINT "AutomationExecution_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AutomationExecution" ADD CONSTRAINT "AutomationExecution_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "CrmContact"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AutomationStepExecution" ADD CONSTRAINT "AutomationStepExecution_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AutomationStepExecution" ADD CONSTRAINT "AutomationStepExecution_executionId_fkey" FOREIGN KEY ("executionId") REFERENCES "AutomationExecution"("id") ON DELETE CASCADE ON UPDATE CASCADE;

