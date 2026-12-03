-- CreateEnum
CREATE TYPE "CrmContactType" AS ENUM ('INDIVIDUAL', 'FAMILY', 'CORPORATE');

-- CreateEnum
CREATE TYPE "CrmContactMethodKind" AS ENUM ('PHONE', 'EMAIL', 'WHATSAPP_ID', 'INSTAGRAM_HANDLE', 'INSTAGRAM_SCOPED_ID');

-- CreateEnum
CREATE TYPE "CrmSourceCategory" AS ENUM ('WALK_IN', 'WHATSAPP', 'INSTAGRAM', 'WEBSITE', 'PHONE_ENQUIRY', 'REFERRAL', 'EXISTING_CUSTOMER', 'QR_FORM', 'TRIAL_BOOKING', 'SOCIAL_CAMPAIGN', 'LOCAL_AD', 'CORPORATE_PARTNERSHIP', 'MANUAL', 'OTHER');

-- CreateEnum
CREATE TYPE "CrmLeadStatus" AS ENUM ('OPEN', 'QUALIFIED', 'DISQUALIFIED', 'CONVERTED', 'LOST', 'ARCHIVED', 'MERGED');

-- CreateEnum
CREATE TYPE "CrmPriority" AS ENUM ('LOW', 'MEDIUM', 'HIGH', 'URGENT');

-- CreateEnum
CREATE TYPE "CrmPipelineServiceKind" AS ENUM ('MEMBERSHIP', 'PERSONAL_TRAINING', 'GROUP_CLASS', 'ONLINE_COACHING', 'CORPORATE', 'RENEWAL', 'GENERAL');

-- CreateEnum
CREATE TYPE "CrmStageCategory" AS ENUM ('OPEN', 'WON', 'LOST');

-- CreateEnum
CREATE TYPE "CrmDealStatus" AS ENUM ('OPEN', 'WON', 'LOST', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "CrmActivityKind" AS ENUM ('ENQUIRY_INBOUND', 'CLASSIFICATION', 'NOTE', 'CALL_LOG', 'MEETING', 'STAGE_CHANGE', 'ASSIGNMENT', 'TASK_EVENT', 'TRIAL_EVENT', 'QUOTATION_EVENT', 'CONVERSION', 'DUPLICATE_REVIEW', 'SYSTEM_AUTOMATION');

-- CreateEnum
CREATE TYPE "CrmTaskType" AS ENUM ('CONTACT_NEW_LEAD', 'CALL_CUSTOMER', 'SEND_APPROVED_MESSAGE', 'CONFIRM_TRIAL', 'FOLLOW_UP_AFTER_TRIAL', 'PREPARE_QUOTATION', 'REVIEW_PENDING_PAYMENT', 'FOLLOW_UP_OFFER', 'RENEWAL_ENQUIRY', 'OTHER');

-- CreateEnum
CREATE TYPE "CrmTaskStatus" AS ENUM ('OPEN', 'IN_PROGRESS', 'WAITING', 'COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "CrmTrialType" AS ENUM ('FREE_TRIAL', 'PAID_TRIAL', 'GYM_TOUR', 'PT_CONSULTATION', 'ORIENTATION', 'GROUP_CLASS_INTRO');

-- CreateEnum
CREATE TYPE "CrmTrialStatus" AS ENUM ('REQUESTED', 'CONFIRMED', 'RESCHEDULED', 'COMPLETED', 'CANCELLED', 'NO_SHOW');

-- CreateEnum
CREATE TYPE "CrmQuotationStatus" AS ENUM ('DRAFT', 'APPROVED', 'SHARED_MANUAL', 'ACCEPTED', 'REJECTED', 'EXPIRED', 'CONVERTED');

-- CreateEnum
CREATE TYPE "CrmCustomFieldType" AS ENUM ('TEXT', 'LONG_TEXT', 'NUMBER', 'CURRENCY', 'DATE', 'DATETIME', 'BOOLEAN', 'SINGLE_SELECT', 'MULTI_SELECT', 'USER_REF', 'BRANCH_REF', 'URL', 'RELATION_REF');

-- CreateEnum
CREATE TYPE "CrmAssignmentStrategy" AS ENUM ('MANUAL', 'ROUND_ROBIN', 'BRANCH_BASED', 'SERVICE_BASED', 'LANGUAGE_BASED', 'WORKLOAD_BASED');

-- CreateEnum
CREATE TYPE "CrmInboundChannel" AS ENUM ('WHATSAPP_MOCK', 'INSTAGRAM_MOCK', 'WEBSITE', 'QR_FORM', 'MANUAL');

-- CreateTable
CREATE TABLE "CrmContact" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "branchId" TEXT,
    "customerId" TEXT,
    "contactCode" TEXT NOT NULL,
    "contactType" "CrmContactType" NOT NULL DEFAULT 'INDIVIDUAL',
    "fullName" TEXT NOT NULL,
    "displayPhone" TEXT,
    "normalizedPhone" TEXT,
    "normalizedE164" TEXT,
    "email" TEXT,
    "normalizedEmail" TEXT,
    "companyName" TEXT,
    "preferredLanguage" TEXT,
    "preferredChannel" "PreferredContactChannel" NOT NULL DEFAULT 'NONE',
    "sourceChannelOrigin" "CrmSourceCategory",
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "mergedIntoContactId" TEXT,
    "notes" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdByUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CrmContact_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CrmContactMethod" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "contactId" TEXT NOT NULL,
    "kind" "CrmContactMethodKind" NOT NULL,
    "rawValue" TEXT NOT NULL,
    "normalizedValue" TEXT NOT NULL,
    "isPrimary" BOOLEAN NOT NULL DEFAULT false,
    "isVerified" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CrmContactMethod_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CrmContactRelationship" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "primaryContactId" TEXT NOT NULL,
    "relatedContactId" TEXT NOT NULL,
    "relationLabel" TEXT NOT NULL,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CrmContactRelationship_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CrmLeadSourceConfig" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "branchId" TEXT,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "category" "CrmSourceCategory" NOT NULL,
    "defaultCampaign" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "isArchived" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CrmLeadSourceConfig_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CrmPipeline" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "serviceKind" "CrmPipelineServiceKind" NOT NULL DEFAULT 'MEMBERSHIP',
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "isArchived" BOOLEAN NOT NULL DEFAULT false,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CrmPipeline_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CrmPipelineStage" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "pipelineId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "displayOrder" INTEGER NOT NULL,
    "colorHex" TEXT NOT NULL DEFAULT '#D4F95A',
    "category" "CrmStageCategory" NOT NULL DEFAULT 'OPEN',
    "probabilityPct" INTEGER NOT NULL DEFAULT 20,
    "slaMinutes" INTEGER,
    "requiredFieldsJson" TEXT,
    "allowedFromJson" TEXT,
    "entryActionNote" TEXT,
    "exitActionNote" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "isArchived" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CrmPipelineStage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CrmLostReason" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "isSystem" BOOLEAN NOT NULL DEFAULT false,
    "isArchived" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CrmLostReason_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CrmTag" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "colorHex" TEXT NOT NULL DEFAULT '#E6E6E2',
    "isSystem" BOOLEAN NOT NULL DEFAULT false,
    "isArchived" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CrmTag_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CrmEntityTag" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "tagId" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CrmEntityTag_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CrmCustomFieldDefinition" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "targetEntity" TEXT NOT NULL,
    "fieldKey" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "fieldType" "CrmCustomFieldType" NOT NULL,
    "optionsJson" TEXT,
    "defaultValue" TEXT,
    "isRequired" BOOLEAN NOT NULL DEFAULT false,
    "displayOrder" INTEGER NOT NULL DEFAULT 100,
    "isArchived" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CrmCustomFieldDefinition_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CrmCustomFieldValue" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "definitionId" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "valueJson" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CrmCustomFieldValue_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CrmSavedView" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "targetEntity" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT,
    "filtersJson" TEXT NOT NULL,
    "columnsJson" TEXT,
    "isShared" BOOLEAN NOT NULL DEFAULT true,
    "ownerUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CrmSavedView_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CrmLeadRecord" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "contactId" TEXT NOT NULL,
    "customerId" TEXT,
    "pipelineId" TEXT NOT NULL,
    "currentStageId" TEXT NOT NULL,
    "assignedToUserId" TEXT,
    "leadNumber" TEXT NOT NULL,
    "fullName" TEXT,
    "displayPhone" TEXT,
    "normalizedPhone" TEXT,
    "normalizedE164" TEXT,
    "email" TEXT,
    "normalizedEmail" TEXT,
    "preferredLanguage" TEXT,
    "preferredChannel" "PreferredContactChannel" NOT NULL DEFAULT 'NONE',
    "originalSource" "CrmSourceCategory" NOT NULL DEFAULT 'MANUAL',
    "latestSource" "CrmSourceCategory" NOT NULL DEFAULT 'MANUAL',
    "sourceReference" TEXT,
    "campaignName" TEXT,
    "referralRef" TEXT,
    "enquiryAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "membershipInterest" TEXT,
    "ptInterest" BOOLEAN NOT NULL DEFAULT false,
    "preferredLocation" TEXT,
    "preferredJoiningDate" DATE,
    "budgetNote" TEXT,
    "estimatedValuePaise" BIGINT NOT NULL DEFAULT 0,
    "status" "CrmLeadStatus" NOT NULL DEFAULT 'OPEN',
    "priority" "CrmPriority" NOT NULL DEFAULT 'MEDIUM',
    "nextFollowUpAt" TIMESTAMP(3),
    "lastContactAt" TIMESTAMP(3),
    "firstAssignedAt" TIMESTAMP(3),
    "firstResponseAt" TIMESTAMP(3),
    "stageEnteredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "qualifiedAt" TIMESTAMP(3),
    "convertedAt" TIMESTAMP(3),
    "lostAt" TIMESTAMP(3),
    "lostReasonId" TEXT,
    "lostReasonDetail" TEXT,
    "disqualifyReason" TEXT,
    "archivedAt" TIMESTAMP(3),
    "mergedIntoLeadId" TEXT,
    "notes" TEXT,
    "reviewRequired" BOOLEAN NOT NULL DEFAULT false,
    "detectedIntent" TEXT,
    "classificationVersion" TEXT,
    "isDuplicateDismissed" BOOLEAN NOT NULL DEFAULT false,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdByUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CrmLeadRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CrmDeal" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "legalEntityId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "contactId" TEXT NOT NULL,
    "leadId" TEXT,
    "customerId" TEXT,
    "pipelineId" TEXT NOT NULL,
    "currentStageId" TEXT NOT NULL,
    "assignedToUserId" TEXT,
    "dealNumber" TEXT NOT NULL,
    "dealName" TEXT NOT NULL,
    "serviceKind" "CrmPipelineServiceKind" NOT NULL DEFAULT 'MEMBERSHIP',
    "interestedPlanId" TEXT,
    "interestedPackageId" TEXT,
    "estimatedValuePaise" BIGINT NOT NULL DEFAULT 0,
    "currency" TEXT NOT NULL DEFAULT 'INR',
    "probabilityPct" INTEGER NOT NULL DEFAULT 25,
    "expectedCloseDate" DATE,
    "priority" "CrmPriority" NOT NULL DEFAULT 'MEDIUM',
    "status" "CrmDealStatus" NOT NULL DEFAULT 'OPEN',
    "stageEnteredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "wonAt" TIMESTAMP(3),
    "lostAt" TIMESTAMP(3),
    "lostReasonId" TEXT,
    "lostReasonDetail" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdByUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CrmDeal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CrmStageTransition" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "leadId" TEXT,
    "dealId" TEXT,
    "fromStageId" TEXT,
    "toStageId" TEXT NOT NULL,
    "timeInPreviousStageSeconds" INTEGER,
    "reason" TEXT,
    "idempotencyKey" TEXT,
    "changedByUserId" TEXT,
    "changedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CrmStageTransition_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CrmActivity" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "contactId" TEXT,
    "leadId" TEXT,
    "dealId" TEXT,
    "customerId" TEXT,
    "kind" "CrmActivityKind" NOT NULL,
    "summary" TEXT NOT NULL,
    "detail" TEXT,
    "previousValueJson" TEXT,
    "newValueJson" TEXT,
    "visibilityScope" TEXT NOT NULL DEFAULT 'BUSINESS_TEAM',
    "systemSource" TEXT NOT NULL DEFAULT 'MANUAL',
    "isVerifiedIntegration" BOOLEAN NOT NULL DEFAULT false,
    "referenceType" TEXT,
    "referenceId" TEXT,
    "dedupeKey" TEXT,
    "actorUserId" TEXT,
    "occurredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CrmActivity_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CrmFollowUpTask" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "leadId" TEXT,
    "dealId" TEXT,
    "contactId" TEXT,
    "customerId" TEXT,
    "taskType" "CrmTaskType" NOT NULL DEFAULT 'CONTACT_NEW_LEAD',
    "title" TEXT NOT NULL,
    "description" TEXT,
    "assignedToUserId" TEXT,
    "priority" "CrmPriority" NOT NULL DEFAULT 'MEDIUM',
    "dueAt" TIMESTAMP(3) NOT NULL,
    "remindAt" TIMESTAMP(3),
    "status" "CrmTaskStatus" NOT NULL DEFAULT 'OPEN',
    "completionNotes" TEXT,
    "completedByUserId" TEXT,
    "completedAt" TIMESTAMP(3),
    "slaDueAt" TIMESTAMP(3),
    "slaBreachedAt" TIMESTAMP(3),
    "escalatedAt" TIMESTAMP(3),
    "dedupeKey" TEXT,
    "createdByUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CrmFollowUpTask_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CrmBusinessHoursConfig" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "branchId" TEXT,
    "timezone" TEXT NOT NULL DEFAULT 'Asia/Kolkata',
    "weeklyHoursJson" TEXT NOT NULL,
    "holidaysJson" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CrmBusinessHoursConfig_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CrmSlaPolicy" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "branchId" TEXT,
    "name" TEXT NOT NULL,
    "stageId" TEXT,
    "priority" "CrmPriority",
    "firstResponseMins" INTEGER NOT NULL DEFAULT 30,
    "nextActionHours" INTEGER NOT NULL DEFAULT 24,
    "pauseWhenSnoozed" BOOLEAN NOT NULL DEFAULT true,
    "escalateToManager" BOOLEAN NOT NULL DEFAULT true,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CrmSlaPolicy_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CrmAssignmentRule" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "branchId" TEXT,
    "name" TEXT NOT NULL,
    "strategy" "CrmAssignmentStrategy" NOT NULL DEFAULT 'ROUND_ROBIN',
    "serviceKind" "CrmPipelineServiceKind",
    "language" TEXT,
    "eligibleUserIdsJson" TEXT NOT NULL,
    "roundRobinCursor" INTEGER NOT NULL DEFAULT 0,
    "priorityOrder" INTEGER NOT NULL DEFAULT 100,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CrmAssignmentRule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CrmTrialBooking" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "legalEntityId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "leadId" TEXT NOT NULL,
    "contactId" TEXT NOT NULL,
    "customerId" TEXT,
    "trialType" "CrmTrialType" NOT NULL DEFAULT 'FREE_TRIAL',
    "assignedStaffUserId" TEXT,
    "scheduledStartAt" TIMESTAMP(3) NOT NULL,
    "scheduledEndAt" TIMESTAMP(3) NOT NULL,
    "durationMinutes" INTEGER NOT NULL DEFAULT 60,
    "status" "CrmTrialStatus" NOT NULL DEFAULT 'REQUESTED',
    "notes" TEXT,
    "offerQuotationId" TEXT,
    "invoiceId" TEXT,
    "temporaryPassCode" TEXT,
    "passExpiresAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "cancelledAt" TIMESTAMP(3),
    "createdByUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CrmTrialBooking_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CrmQuotation" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "legalEntityId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "leadId" TEXT,
    "dealId" TEXT,
    "contactId" TEXT NOT NULL,
    "customerId" TEXT,
    "quotationNumber" TEXT NOT NULL,
    "versionNumber" INTEGER NOT NULL DEFAULT 1,
    "status" "CrmQuotationStatus" NOT NULL DEFAULT 'DRAFT',
    "issueDate" DATE NOT NULL,
    "expiryDate" DATE NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'INR',
    "taxMode" "TaxMode" NOT NULL DEFAULT 'NONE',
    "subtotalPaise" BIGINT NOT NULL,
    "discountPaise" BIGINT NOT NULL DEFAULT 0,
    "discountRequiresApproval" BOOLEAN NOT NULL DEFAULT false,
    "taxTotalPaise" BIGINT NOT NULL DEFAULT 0,
    "grandTotalPaise" BIGINT NOT NULL,
    "terms" TEXT,
    "notes" TEXT,
    "preparedByUserId" TEXT NOT NULL,
    "approvedByUserId" TEXT,
    "approvedAt" TIMESTAMP(3),
    "acceptedAt" TIMESTAMP(3),
    "convertedInvoiceId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CrmQuotation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CrmQuotationLine" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "quotationId" TEXT NOT NULL,
    "lineOrder" INTEGER NOT NULL,
    "itemType" TEXT NOT NULL,
    "membershipPlanId" TEXT,
    "trainingPackageId" TEXT,
    "description" TEXT NOT NULL,
    "quantity" DECIMAL(12,4) NOT NULL,
    "unitPricePaise" BIGINT NOT NULL,
    "discountPaise" BIGINT NOT NULL DEFAULT 0,
    "taxCodeId" TEXT,
    "taxMode" "TaxMode" NOT NULL DEFAULT 'NONE',
    "taxableBasePaise" BIGINT NOT NULL,
    "taxPaise" BIGINT NOT NULL DEFAULT 0,
    "lineTotalPaise" BIGINT NOT NULL,

    CONSTRAINT "CrmQuotationLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CrmLeadConversion" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "legalEntityId" TEXT NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "leadId" TEXT NOT NULL,
    "dealId" TEXT,
    "contactId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "quotationId" TEXT,
    "membershipPlanId" TEXT,
    "membershipContractId" TEXT,
    "trainingPackageId" TEXT,
    "ptContractId" TEXT,
    "invoiceId" TEXT,
    "originalSource" "CrmSourceCategory" NOT NULL,
    "assignedEmployeeId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'COMPLETED',
    "commercialAmountPaise" BIGINT NOT NULL,
    "paymentStatus" TEXT NOT NULL DEFAULT 'UNPAID',
    "convertedByUserId" TEXT NOT NULL,
    "convertedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CrmLeadConversion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CrmClassificationRule" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "languageHint" TEXT NOT NULL DEFAULT 'multi',
    "intentCategory" TEXT NOT NULL,
    "patternsJson" TEXT NOT NULL,
    "suggestedTagsJson" TEXT,
    "suggestedAction" TEXT,
    "ruleStrengthPct" INTEGER NOT NULL DEFAULT 80,
    "priorityOrder" INTEGER NOT NULL DEFAULT 100,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "version" TEXT NOT NULL DEFAULT 'det-v1',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CrmClassificationRule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CrmClassificationResult" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "leadId" TEXT,
    "inboundEventId" TEXT,
    "rawText" TEXT NOT NULL,
    "detectedIntent" TEXT NOT NULL,
    "secondaryIntent" TEXT,
    "ruleStrengthLabel" TEXT NOT NULL,
    "confidenceScore" INTEGER NOT NULL,
    "matchedRuleCode" TEXT,
    "suggestedTagsJson" TEXT,
    "suggestedAction" TEXT,
    "suggestedStageCode" TEXT,
    "reviewRequired" BOOLEAN NOT NULL DEFAULT false,
    "reviewedByUserId" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "classifierVersion" TEXT NOT NULL DEFAULT 'det-v1',
    "providerKind" TEXT NOT NULL DEFAULT 'DETERMINISTIC',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CrmClassificationResult_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CrmCommunicationConsent" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "contactId" TEXT,
    "customerId" TEXT,
    "operationalOptIn" BOOLEAN NOT NULL DEFAULT true,
    "membershipRemindersOptIn" BOOLEAN NOT NULL DEFAULT false,
    "paymentNoticesOptIn" BOOLEAN NOT NULL DEFAULT false,
    "trialFollowUpOptIn" BOOLEAN NOT NULL DEFAULT false,
    "promotionalOptIn" BOOLEAN NOT NULL DEFAULT false,
    "preferredChannel" "PreferredContactChannel" NOT NULL DEFAULT 'NONE',
    "globalOptOut" BOOLEAN NOT NULL DEFAULT false,
    "consentSource" TEXT NOT NULL DEFAULT 'MANUAL',
    "consentedAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "updatedByUserId" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CrmCommunicationConsent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CrmInboundEvent" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "branchId" TEXT,
    "channel" "CrmInboundChannel" NOT NULL,
    "provider" TEXT NOT NULL,
    "channelAccountId" TEXT NOT NULL,
    "providerEventId" TEXT NOT NULL,
    "providerMessageId" TEXT,
    "senderRawId" TEXT NOT NULL,
    "senderNormalizedPhone" TEXT,
    "senderLid" TEXT,
    "senderDisplayName" TEXT,
    "messageType" TEXT NOT NULL DEFAULT 'text',
    "bodyText" TEXT NOT NULL,
    "attachmentsMetaJson" TEXT,
    "replyRef" TEXT,
    "deliveryMetaJson" TEXT,
    "eventTimestamp" TIMESTAMP(3) NOT NULL,
    "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "isSimulated" BOOLEAN NOT NULL DEFAULT true,
    "processingStatus" TEXT NOT NULL DEFAULT 'PROCESSED_MOCK',
    "contactId" TEXT,
    "customerId" TEXT,
    "createdLeadId" TEXT,

    CONSTRAINT "CrmInboundEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CrmConversationReference" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "branchId" TEXT,
    "channel" "CrmInboundChannel" NOT NULL,
    "externalAccountId" TEXT NOT NULL,
    "externalThreadId" TEXT NOT NULL,
    "contactId" TEXT,
    "lastMessageAt" TIMESTAMP(3),
    "isSimulated" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CrmConversationReference_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CrmMessageDraft" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "conversationId" TEXT,
    "leadId" TEXT,
    "channel" "CrmInboundChannel" NOT NULL,
    "draftBody" TEXT NOT NULL,
    "source" TEXT NOT NULL DEFAULT 'RULE_SUGGESTION',
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "createdByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CrmMessageDraft_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CrmAutomationRule" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "branchId" TEXT,
    "name" TEXT NOT NULL,
    "triggerEvent" TEXT NOT NULL,
    "conditionsJson" TEXT NOT NULL,
    "actionsJson" TEXT NOT NULL,
    "stopConditionsJson" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CrmAutomationRule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CrmAutomationRun" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "ruleId" TEXT NOT NULL,
    "ruleVersion" INTEGER NOT NULL,
    "triggerEvent" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "dedupeKey" TEXT NOT NULL,
    "outcome" TEXT NOT NULL,
    "detailJson" TEXT,
    "executedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CrmAutomationRun_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CrmImportBatch" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "sourceCategory" "CrmSourceCategory" NOT NULL DEFAULT 'MANUAL',
    "fileHash" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "totalRows" INTEGER NOT NULL DEFAULT 0,
    "createdCount" INTEGER NOT NULL DEFAULT 0,
    "skippedDupCount" INTEGER NOT NULL DEFAULT 0,
    "errorCount" INTEGER NOT NULL DEFAULT 0,
    "errorsJson" TEXT,
    "importedByUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CrmImportBatch_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CrmContact_organizationId_normalizedPhone_idx" ON "CrmContact"("organizationId", "normalizedPhone");

-- CreateIndex
CREATE INDEX "CrmContact_organizationId_normalizedE164_idx" ON "CrmContact"("organizationId", "normalizedE164");

-- CreateIndex
CREATE INDEX "CrmContact_organizationId_normalizedEmail_idx" ON "CrmContact"("organizationId", "normalizedEmail");

-- CreateIndex
CREATE INDEX "CrmContact_organizationId_customerId_idx" ON "CrmContact"("organizationId", "customerId");

-- CreateIndex
CREATE UNIQUE INDEX "CrmContact_organizationId_contactCode_key" ON "CrmContact"("organizationId", "contactCode");

-- CreateIndex
CREATE INDEX "CrmContactMethod_organizationId_kind_normalizedValue_idx" ON "CrmContactMethod"("organizationId", "kind", "normalizedValue");

-- CreateIndex
CREATE INDEX "CrmContactMethod_contactId_idx" ON "CrmContactMethod"("contactId");

-- CreateIndex
CREATE UNIQUE INDEX "CrmContactMethod_organizationId_kind_normalizedValue_contac_key" ON "CrmContactMethod"("organizationId", "kind", "normalizedValue", "contactId");

-- CreateIndex
CREATE INDEX "CrmContactRelationship_organizationId_primaryContactId_idx" ON "CrmContactRelationship"("organizationId", "primaryContactId");

-- CreateIndex
CREATE UNIQUE INDEX "CrmContactRelationship_primaryContactId_relatedContactId_re_key" ON "CrmContactRelationship"("primaryContactId", "relatedContactId", "relationLabel");

-- CreateIndex
CREATE INDEX "CrmLeadSourceConfig_organizationId_category_isActive_idx" ON "CrmLeadSourceConfig"("organizationId", "category", "isActive");

-- CreateIndex
CREATE UNIQUE INDEX "CrmLeadSourceConfig_organizationId_code_key" ON "CrmLeadSourceConfig"("organizationId", "code");

-- CreateIndex
CREATE INDEX "CrmPipeline_organizationId_serviceKind_isDefault_idx" ON "CrmPipeline"("organizationId", "serviceKind", "isDefault");

-- CreateIndex
CREATE UNIQUE INDEX "CrmPipeline_organizationId_code_key" ON "CrmPipeline"("organizationId", "code");

-- CreateIndex
CREATE INDEX "CrmPipelineStage_pipelineId_isArchived_displayOrder_idx" ON "CrmPipelineStage"("pipelineId", "isArchived", "displayOrder");

-- CreateIndex
CREATE UNIQUE INDEX "CrmPipelineStage_pipelineId_code_key" ON "CrmPipelineStage"("pipelineId", "code");

-- CreateIndex
CREATE UNIQUE INDEX "CrmLostReason_organizationId_code_key" ON "CrmLostReason"("organizationId", "code");

-- CreateIndex
CREATE UNIQUE INDEX "CrmTag_organizationId_code_key" ON "CrmTag"("organizationId", "code");

-- CreateIndex
CREATE INDEX "CrmEntityTag_organizationId_entityType_entityId_idx" ON "CrmEntityTag"("organizationId", "entityType", "entityId");

-- CreateIndex
CREATE UNIQUE INDEX "CrmEntityTag_tagId_entityType_entityId_key" ON "CrmEntityTag"("tagId", "entityType", "entityId");

-- CreateIndex
CREATE INDEX "CrmCustomFieldDefinition_organizationId_targetEntity_isArch_idx" ON "CrmCustomFieldDefinition"("organizationId", "targetEntity", "isArchived", "displayOrder");

-- CreateIndex
CREATE UNIQUE INDEX "CrmCustomFieldDefinition_organizationId_targetEntity_fieldK_key" ON "CrmCustomFieldDefinition"("organizationId", "targetEntity", "fieldKey");

-- CreateIndex
CREATE INDEX "CrmCustomFieldValue_organizationId_entityType_entityId_idx" ON "CrmCustomFieldValue"("organizationId", "entityType", "entityId");

-- CreateIndex
CREATE UNIQUE INDEX "CrmCustomFieldValue_definitionId_entityId_key" ON "CrmCustomFieldValue"("definitionId", "entityId");

-- CreateIndex
CREATE INDEX "CrmSavedView_organizationId_targetEntity_isShared_idx" ON "CrmSavedView"("organizationId", "targetEntity", "isShared");

-- CreateIndex
CREATE INDEX "CrmLeadRecord_organizationId_branchId_status_enquiryAt_idx" ON "CrmLeadRecord"("organizationId", "branchId", "status", "enquiryAt");

-- CreateIndex
CREATE INDEX "CrmLeadRecord_organizationId_currentStageId_updatedAt_idx" ON "CrmLeadRecord"("organizationId", "currentStageId", "updatedAt");

-- CreateIndex
CREATE INDEX "CrmLeadRecord_organizationId_assignedToUserId_status_idx" ON "CrmLeadRecord"("organizationId", "assignedToUserId", "status");

-- CreateIndex
CREATE INDEX "CrmLeadRecord_organizationId_normalizedPhone_idx" ON "CrmLeadRecord"("organizationId", "normalizedPhone");

-- CreateIndex
CREATE INDEX "CrmLeadRecord_organizationId_reviewRequired_idx" ON "CrmLeadRecord"("organizationId", "reviewRequired");

-- CreateIndex
CREATE UNIQUE INDEX "CrmLeadRecord_organizationId_leadNumber_key" ON "CrmLeadRecord"("organizationId", "leadNumber");

-- CreateIndex
CREATE INDEX "CrmDeal_organizationId_branchId_status_idx" ON "CrmDeal"("organizationId", "branchId", "status");

-- CreateIndex
CREATE INDEX "CrmDeal_organizationId_currentStageId_idx" ON "CrmDeal"("organizationId", "currentStageId");

-- CreateIndex
CREATE INDEX "CrmDeal_organizationId_leadId_idx" ON "CrmDeal"("organizationId", "leadId");

-- CreateIndex
CREATE UNIQUE INDEX "CrmDeal_organizationId_dealNumber_key" ON "CrmDeal"("organizationId", "dealNumber");

-- CreateIndex
CREATE INDEX "CrmStageTransition_leadId_changedAt_idx" ON "CrmStageTransition"("leadId", "changedAt");

-- CreateIndex
CREATE INDEX "CrmStageTransition_dealId_changedAt_idx" ON "CrmStageTransition"("dealId", "changedAt");

-- CreateIndex
CREATE UNIQUE INDEX "CrmStageTransition_organizationId_idempotencyKey_key" ON "CrmStageTransition"("organizationId", "idempotencyKey");

-- CreateIndex
CREATE INDEX "CrmActivity_organizationId_leadId_occurredAt_idx" ON "CrmActivity"("organizationId", "leadId", "occurredAt");

-- CreateIndex
CREATE INDEX "CrmActivity_organizationId_contactId_occurredAt_idx" ON "CrmActivity"("organizationId", "contactId", "occurredAt");

-- CreateIndex
CREATE INDEX "CrmActivity_organizationId_customerId_occurredAt_idx" ON "CrmActivity"("organizationId", "customerId", "occurredAt");

-- CreateIndex
CREATE UNIQUE INDEX "CrmActivity_organizationId_dedupeKey_key" ON "CrmActivity"("organizationId", "dedupeKey");

-- CreateIndex
CREATE INDEX "CrmFollowUpTask_organizationId_branchId_status_dueAt_idx" ON "CrmFollowUpTask"("organizationId", "branchId", "status", "dueAt");

-- CreateIndex
CREATE INDEX "CrmFollowUpTask_assignedToUserId_status_dueAt_idx" ON "CrmFollowUpTask"("assignedToUserId", "status", "dueAt");

-- CreateIndex
CREATE UNIQUE INDEX "CrmFollowUpTask_organizationId_dedupeKey_key" ON "CrmFollowUpTask"("organizationId", "dedupeKey");

-- CreateIndex
CREATE UNIQUE INDEX "CrmBusinessHoursConfig_organizationId_branchId_key" ON "CrmBusinessHoursConfig"("organizationId", "branchId");

-- CreateIndex
CREATE INDEX "CrmSlaPolicy_organizationId_isActive_idx" ON "CrmSlaPolicy"("organizationId", "isActive");

-- CreateIndex
CREATE INDEX "CrmAssignmentRule_organizationId_branchId_isActive_priority_idx" ON "CrmAssignmentRule"("organizationId", "branchId", "isActive", "priorityOrder");

-- CreateIndex
CREATE INDEX "CrmTrialBooking_organizationId_branchId_scheduledStartAt_st_idx" ON "CrmTrialBooking"("organizationId", "branchId", "scheduledStartAt", "status");

-- CreateIndex
CREATE INDEX "CrmTrialBooking_assignedStaffUserId_scheduledStartAt_status_idx" ON "CrmTrialBooking"("assignedStaffUserId", "scheduledStartAt", "status");

-- CreateIndex
CREATE INDEX "CrmTrialBooking_leadId_idx" ON "CrmTrialBooking"("leadId");

-- CreateIndex
CREATE INDEX "CrmQuotation_organizationId_status_issueDate_idx" ON "CrmQuotation"("organizationId", "status", "issueDate");

-- CreateIndex
CREATE INDEX "CrmQuotation_leadId_idx" ON "CrmQuotation"("leadId");

-- CreateIndex
CREATE INDEX "CrmQuotation_dealId_idx" ON "CrmQuotation"("dealId");

-- CreateIndex
CREATE UNIQUE INDEX "CrmQuotation_legalEntityId_quotationNumber_key" ON "CrmQuotation"("legalEntityId", "quotationNumber");

-- CreateIndex
CREATE UNIQUE INDEX "CrmQuotationLine_quotationId_lineOrder_key" ON "CrmQuotationLine"("quotationId", "lineOrder");

-- CreateIndex
CREATE INDEX "CrmLeadConversion_organizationId_convertedAt_idx" ON "CrmLeadConversion"("organizationId", "convertedAt");

-- CreateIndex
CREATE INDEX "CrmLeadConversion_leadId_idx" ON "CrmLeadConversion"("leadId");

-- CreateIndex
CREATE UNIQUE INDEX "CrmLeadConversion_organizationId_idempotencyKey_key" ON "CrmLeadConversion"("organizationId", "idempotencyKey");

-- CreateIndex
CREATE INDEX "CrmClassificationRule_organizationId_isActive_priorityOrder_idx" ON "CrmClassificationRule"("organizationId", "isActive", "priorityOrder");

-- CreateIndex
CREATE UNIQUE INDEX "CrmClassificationRule_organizationId_code_key" ON "CrmClassificationRule"("organizationId", "code");

-- CreateIndex
CREATE INDEX "CrmClassificationResult_organizationId_reviewRequired_creat_idx" ON "CrmClassificationResult"("organizationId", "reviewRequired", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "CrmCommunicationConsent_organizationId_contactId_key" ON "CrmCommunicationConsent"("organizationId", "contactId");

-- CreateIndex
CREATE UNIQUE INDEX "CrmCommunicationConsent_organizationId_customerId_key" ON "CrmCommunicationConsent"("organizationId", "customerId");

-- CreateIndex
CREATE INDEX "CrmInboundEvent_organizationId_branchId_receivedAt_idx" ON "CrmInboundEvent"("organizationId", "branchId", "receivedAt");

-- CreateIndex
CREATE UNIQUE INDEX "CrmInboundEvent_organizationId_provider_providerEventId_key" ON "CrmInboundEvent"("organizationId", "provider", "providerEventId");

-- CreateIndex
CREATE INDEX "CrmConversationReference_contactId_idx" ON "CrmConversationReference"("contactId");

-- CreateIndex
CREATE UNIQUE INDEX "CrmConversationReference_organizationId_channel_externalThr_key" ON "CrmConversationReference"("organizationId", "channel", "externalThreadId");

-- CreateIndex
CREATE INDEX "CrmMessageDraft_organizationId_leadId_status_idx" ON "CrmMessageDraft"("organizationId", "leadId", "status");

-- CreateIndex
CREATE INDEX "CrmAutomationRule_organizationId_triggerEvent_isActive_idx" ON "CrmAutomationRule"("organizationId", "triggerEvent", "isActive");

-- CreateIndex
CREATE INDEX "CrmAutomationRun_ruleId_executedAt_idx" ON "CrmAutomationRun"("ruleId", "executedAt");

-- CreateIndex
CREATE UNIQUE INDEX "CrmAutomationRun_organizationId_dedupeKey_key" ON "CrmAutomationRun"("organizationId", "dedupeKey");

-- CreateIndex
CREATE INDEX "CrmImportBatch_organizationId_createdAt_idx" ON "CrmImportBatch"("organizationId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "CrmImportBatch_organizationId_fileHash_key" ON "CrmImportBatch"("organizationId", "fileHash");

-- AddForeignKey
ALTER TABLE "CrmContact" ADD CONSTRAINT "CrmContact_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmContact" ADD CONSTRAINT "CrmContact_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmContact" ADD CONSTRAINT "CrmContact_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmContact" ADD CONSTRAINT "CrmContact_mergedIntoContactId_fkey" FOREIGN KEY ("mergedIntoContactId") REFERENCES "CrmContact"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmContactMethod" ADD CONSTRAINT "CrmContactMethod_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmContactMethod" ADD CONSTRAINT "CrmContactMethod_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "CrmContact"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmContactRelationship" ADD CONSTRAINT "CrmContactRelationship_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmContactRelationship" ADD CONSTRAINT "CrmContactRelationship_primaryContactId_fkey" FOREIGN KEY ("primaryContactId") REFERENCES "CrmContact"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmContactRelationship" ADD CONSTRAINT "CrmContactRelationship_relatedContactId_fkey" FOREIGN KEY ("relatedContactId") REFERENCES "CrmContact"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmLeadSourceConfig" ADD CONSTRAINT "CrmLeadSourceConfig_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmLeadSourceConfig" ADD CONSTRAINT "CrmLeadSourceConfig_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmPipeline" ADD CONSTRAINT "CrmPipeline_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmPipelineStage" ADD CONSTRAINT "CrmPipelineStage_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmPipelineStage" ADD CONSTRAINT "CrmPipelineStage_pipelineId_fkey" FOREIGN KEY ("pipelineId") REFERENCES "CrmPipeline"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmLostReason" ADD CONSTRAINT "CrmLostReason_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmTag" ADD CONSTRAINT "CrmTag_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmEntityTag" ADD CONSTRAINT "CrmEntityTag_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmEntityTag" ADD CONSTRAINT "CrmEntityTag_tagId_fkey" FOREIGN KEY ("tagId") REFERENCES "CrmTag"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmCustomFieldDefinition" ADD CONSTRAINT "CrmCustomFieldDefinition_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmCustomFieldValue" ADD CONSTRAINT "CrmCustomFieldValue_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmCustomFieldValue" ADD CONSTRAINT "CrmCustomFieldValue_definitionId_fkey" FOREIGN KEY ("definitionId") REFERENCES "CrmCustomFieldDefinition"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmSavedView" ADD CONSTRAINT "CrmSavedView_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmLeadRecord" ADD CONSTRAINT "CrmLeadRecord_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmLeadRecord" ADD CONSTRAINT "CrmLeadRecord_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmLeadRecord" ADD CONSTRAINT "CrmLeadRecord_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "CrmContact"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmLeadRecord" ADD CONSTRAINT "CrmLeadRecord_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmLeadRecord" ADD CONSTRAINT "CrmLeadRecord_pipelineId_fkey" FOREIGN KEY ("pipelineId") REFERENCES "CrmPipeline"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmLeadRecord" ADD CONSTRAINT "CrmLeadRecord_currentStageId_fkey" FOREIGN KEY ("currentStageId") REFERENCES "CrmPipelineStage"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmLeadRecord" ADD CONSTRAINT "CrmLeadRecord_assignedToUserId_fkey" FOREIGN KEY ("assignedToUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmLeadRecord" ADD CONSTRAINT "CrmLeadRecord_lostReasonId_fkey" FOREIGN KEY ("lostReasonId") REFERENCES "CrmLostReason"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmLeadRecord" ADD CONSTRAINT "CrmLeadRecord_mergedIntoLeadId_fkey" FOREIGN KEY ("mergedIntoLeadId") REFERENCES "CrmLeadRecord"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmDeal" ADD CONSTRAINT "CrmDeal_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmDeal" ADD CONSTRAINT "CrmDeal_legalEntityId_fkey" FOREIGN KEY ("legalEntityId") REFERENCES "LegalEntity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmDeal" ADD CONSTRAINT "CrmDeal_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmDeal" ADD CONSTRAINT "CrmDeal_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "CrmContact"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmDeal" ADD CONSTRAINT "CrmDeal_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "CrmLeadRecord"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmDeal" ADD CONSTRAINT "CrmDeal_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmDeal" ADD CONSTRAINT "CrmDeal_pipelineId_fkey" FOREIGN KEY ("pipelineId") REFERENCES "CrmPipeline"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmDeal" ADD CONSTRAINT "CrmDeal_currentStageId_fkey" FOREIGN KEY ("currentStageId") REFERENCES "CrmPipelineStage"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmDeal" ADD CONSTRAINT "CrmDeal_assignedToUserId_fkey" FOREIGN KEY ("assignedToUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmDeal" ADD CONSTRAINT "CrmDeal_interestedPlanId_fkey" FOREIGN KEY ("interestedPlanId") REFERENCES "MembershipPlan"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmDeal" ADD CONSTRAINT "CrmDeal_interestedPackageId_fkey" FOREIGN KEY ("interestedPackageId") REFERENCES "TrainingPackage"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmDeal" ADD CONSTRAINT "CrmDeal_lostReasonId_fkey" FOREIGN KEY ("lostReasonId") REFERENCES "CrmLostReason"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmStageTransition" ADD CONSTRAINT "CrmStageTransition_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmStageTransition" ADD CONSTRAINT "CrmStageTransition_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "CrmLeadRecord"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmStageTransition" ADD CONSTRAINT "CrmStageTransition_dealId_fkey" FOREIGN KEY ("dealId") REFERENCES "CrmDeal"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmStageTransition" ADD CONSTRAINT "CrmStageTransition_fromStageId_fkey" FOREIGN KEY ("fromStageId") REFERENCES "CrmPipelineStage"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmStageTransition" ADD CONSTRAINT "CrmStageTransition_toStageId_fkey" FOREIGN KEY ("toStageId") REFERENCES "CrmPipelineStage"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmStageTransition" ADD CONSTRAINT "CrmStageTransition_changedByUserId_fkey" FOREIGN KEY ("changedByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmActivity" ADD CONSTRAINT "CrmActivity_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmActivity" ADD CONSTRAINT "CrmActivity_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "CrmContact"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmActivity" ADD CONSTRAINT "CrmActivity_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "CrmLeadRecord"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmActivity" ADD CONSTRAINT "CrmActivity_dealId_fkey" FOREIGN KEY ("dealId") REFERENCES "CrmDeal"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmActivity" ADD CONSTRAINT "CrmActivity_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmActivity" ADD CONSTRAINT "CrmActivity_actorUserId_fkey" FOREIGN KEY ("actorUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmFollowUpTask" ADD CONSTRAINT "CrmFollowUpTask_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmFollowUpTask" ADD CONSTRAINT "CrmFollowUpTask_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmFollowUpTask" ADD CONSTRAINT "CrmFollowUpTask_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "CrmLeadRecord"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmFollowUpTask" ADD CONSTRAINT "CrmFollowUpTask_dealId_fkey" FOREIGN KEY ("dealId") REFERENCES "CrmDeal"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmFollowUpTask" ADD CONSTRAINT "CrmFollowUpTask_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "CrmContact"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmFollowUpTask" ADD CONSTRAINT "CrmFollowUpTask_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmFollowUpTask" ADD CONSTRAINT "CrmFollowUpTask_assignedToUserId_fkey" FOREIGN KEY ("assignedToUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmFollowUpTask" ADD CONSTRAINT "CrmFollowUpTask_completedByUserId_fkey" FOREIGN KEY ("completedByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmBusinessHoursConfig" ADD CONSTRAINT "CrmBusinessHoursConfig_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmBusinessHoursConfig" ADD CONSTRAINT "CrmBusinessHoursConfig_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmSlaPolicy" ADD CONSTRAINT "CrmSlaPolicy_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmSlaPolicy" ADD CONSTRAINT "CrmSlaPolicy_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmSlaPolicy" ADD CONSTRAINT "CrmSlaPolicy_stageId_fkey" FOREIGN KEY ("stageId") REFERENCES "CrmPipelineStage"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmAssignmentRule" ADD CONSTRAINT "CrmAssignmentRule_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmAssignmentRule" ADD CONSTRAINT "CrmAssignmentRule_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmTrialBooking" ADD CONSTRAINT "CrmTrialBooking_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmTrialBooking" ADD CONSTRAINT "CrmTrialBooking_legalEntityId_fkey" FOREIGN KEY ("legalEntityId") REFERENCES "LegalEntity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmTrialBooking" ADD CONSTRAINT "CrmTrialBooking_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmTrialBooking" ADD CONSTRAINT "CrmTrialBooking_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "CrmLeadRecord"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmTrialBooking" ADD CONSTRAINT "CrmTrialBooking_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "CrmContact"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmTrialBooking" ADD CONSTRAINT "CrmTrialBooking_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmTrialBooking" ADD CONSTRAINT "CrmTrialBooking_assignedStaffUserId_fkey" FOREIGN KEY ("assignedStaffUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmTrialBooking" ADD CONSTRAINT "CrmTrialBooking_offerQuotationId_fkey" FOREIGN KEY ("offerQuotationId") REFERENCES "CrmQuotation"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmTrialBooking" ADD CONSTRAINT "CrmTrialBooking_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmQuotation" ADD CONSTRAINT "CrmQuotation_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmQuotation" ADD CONSTRAINT "CrmQuotation_legalEntityId_fkey" FOREIGN KEY ("legalEntityId") REFERENCES "LegalEntity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmQuotation" ADD CONSTRAINT "CrmQuotation_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmQuotation" ADD CONSTRAINT "CrmQuotation_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "CrmLeadRecord"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmQuotation" ADD CONSTRAINT "CrmQuotation_dealId_fkey" FOREIGN KEY ("dealId") REFERENCES "CrmDeal"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmQuotation" ADD CONSTRAINT "CrmQuotation_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "CrmContact"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmQuotation" ADD CONSTRAINT "CrmQuotation_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmQuotation" ADD CONSTRAINT "CrmQuotation_preparedByUserId_fkey" FOREIGN KEY ("preparedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmQuotation" ADD CONSTRAINT "CrmQuotation_approvedByUserId_fkey" FOREIGN KEY ("approvedByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmQuotation" ADD CONSTRAINT "CrmQuotation_convertedInvoiceId_fkey" FOREIGN KEY ("convertedInvoiceId") REFERENCES "Invoice"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmQuotationLine" ADD CONSTRAINT "CrmQuotationLine_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmQuotationLine" ADD CONSTRAINT "CrmQuotationLine_quotationId_fkey" FOREIGN KEY ("quotationId") REFERENCES "CrmQuotation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmQuotationLine" ADD CONSTRAINT "CrmQuotationLine_membershipPlanId_fkey" FOREIGN KEY ("membershipPlanId") REFERENCES "MembershipPlan"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmQuotationLine" ADD CONSTRAINT "CrmQuotationLine_trainingPackageId_fkey" FOREIGN KEY ("trainingPackageId") REFERENCES "TrainingPackage"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmLeadConversion" ADD CONSTRAINT "CrmLeadConversion_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmLeadConversion" ADD CONSTRAINT "CrmLeadConversion_legalEntityId_fkey" FOREIGN KEY ("legalEntityId") REFERENCES "LegalEntity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmLeadConversion" ADD CONSTRAINT "CrmLeadConversion_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "CrmLeadRecord"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmLeadConversion" ADD CONSTRAINT "CrmLeadConversion_dealId_fkey" FOREIGN KEY ("dealId") REFERENCES "CrmDeal"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmLeadConversion" ADD CONSTRAINT "CrmLeadConversion_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "CrmContact"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmLeadConversion" ADD CONSTRAINT "CrmLeadConversion_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmLeadConversion" ADD CONSTRAINT "CrmLeadConversion_quotationId_fkey" FOREIGN KEY ("quotationId") REFERENCES "CrmQuotation"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmLeadConversion" ADD CONSTRAINT "CrmLeadConversion_membershipPlanId_fkey" FOREIGN KEY ("membershipPlanId") REFERENCES "MembershipPlan"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmLeadConversion" ADD CONSTRAINT "CrmLeadConversion_membershipContractId_fkey" FOREIGN KEY ("membershipContractId") REFERENCES "MembershipContract"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmLeadConversion" ADD CONSTRAINT "CrmLeadConversion_trainingPackageId_fkey" FOREIGN KEY ("trainingPackageId") REFERENCES "TrainingPackage"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmLeadConversion" ADD CONSTRAINT "CrmLeadConversion_ptContractId_fkey" FOREIGN KEY ("ptContractId") REFERENCES "TrainingPackageContract"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmLeadConversion" ADD CONSTRAINT "CrmLeadConversion_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmLeadConversion" ADD CONSTRAINT "CrmLeadConversion_convertedByUserId_fkey" FOREIGN KEY ("convertedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmClassificationRule" ADD CONSTRAINT "CrmClassificationRule_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmClassificationResult" ADD CONSTRAINT "CrmClassificationResult_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmClassificationResult" ADD CONSTRAINT "CrmClassificationResult_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "CrmLeadRecord"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmClassificationResult" ADD CONSTRAINT "CrmClassificationResult_inboundEventId_fkey" FOREIGN KEY ("inboundEventId") REFERENCES "CrmInboundEvent"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmCommunicationConsent" ADD CONSTRAINT "CrmCommunicationConsent_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmCommunicationConsent" ADD CONSTRAINT "CrmCommunicationConsent_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "CrmContact"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmCommunicationConsent" ADD CONSTRAINT "CrmCommunicationConsent_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmInboundEvent" ADD CONSTRAINT "CrmInboundEvent_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmInboundEvent" ADD CONSTRAINT "CrmInboundEvent_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmInboundEvent" ADD CONSTRAINT "CrmInboundEvent_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "CrmContact"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmInboundEvent" ADD CONSTRAINT "CrmInboundEvent_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmInboundEvent" ADD CONSTRAINT "CrmInboundEvent_createdLeadId_fkey" FOREIGN KEY ("createdLeadId") REFERENCES "CrmLeadRecord"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmConversationReference" ADD CONSTRAINT "CrmConversationReference_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmConversationReference" ADD CONSTRAINT "CrmConversationReference_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmConversationReference" ADD CONSTRAINT "CrmConversationReference_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "CrmContact"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmMessageDraft" ADD CONSTRAINT "CrmMessageDraft_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmMessageDraft" ADD CONSTRAINT "CrmMessageDraft_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "CrmConversationReference"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmMessageDraft" ADD CONSTRAINT "CrmMessageDraft_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "CrmLeadRecord"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmAutomationRule" ADD CONSTRAINT "CrmAutomationRule_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmAutomationRule" ADD CONSTRAINT "CrmAutomationRule_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmAutomationRun" ADD CONSTRAINT "CrmAutomationRun_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmAutomationRun" ADD CONSTRAINT "CrmAutomationRun_ruleId_fkey" FOREIGN KEY ("ruleId") REFERENCES "CrmAutomationRule"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmImportBatch" ADD CONSTRAINT "CrmImportBatch_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmImportBatch" ADD CONSTRAINT "CrmImportBatch_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Phase 5 CRM Integrity Constraints
ALTER TABLE "CrmLeadRecord" ADD CONSTRAINT "chk_crm_lead_val_nonneg" CHECK ("estimatedValuePaise" >= 0 AND "version" >= 1);
ALTER TABLE "CrmDeal" ADD CONSTRAINT "chk_crm_deal_val_prob" CHECK ("estimatedValuePaise" >= 0 AND "probabilityPct" BETWEEN 0 AND 100 AND "version" >= 1);
ALTER TABLE "CrmTrialBooking" ADD CONSTRAINT "chk_crm_trial_time_range" CHECK ("scheduledEndAt" > "scheduledStartAt" AND "durationMinutes" > 0);
ALTER TABLE "CrmQuotation" ADD CONSTRAINT "chk_crm_quote_totals_nonneg" CHECK ("subtotalPaise" >= 0 AND "discountPaise" >= 0 AND "taxTotalPaise" >= 0 AND "grandTotalPaise" >= 0 AND "versionNumber" >= 1);
ALTER TABLE "CrmLeadConversion" ADD CONSTRAINT "chk_crm_conversion_nonneg" CHECK ("commercialAmountPaise" >= 0);
