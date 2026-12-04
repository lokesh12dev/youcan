-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "BusinessMessageKind" ADD VALUE 'STORY_REPLY';
ALTER TYPE "BusinessMessageKind" ADD VALUE 'STORY_MENTION';
ALTER TYPE "BusinessMessageKind" ADD VALUE 'POST_SHARE';
ALTER TYPE "BusinessMessageKind" ADD VALUE 'REACTION';
ALTER TYPE "BusinessMessageKind" ADD VALUE 'REFERRAL';

-- AlterEnum
BEGIN;
CREATE TYPE "ChannelConnectionState_new" AS ENUM ('NOT_CONFIGURED', 'AUTHORIZATION_REQUIRED', 'DISCONNECTED', 'WAITING_FOR_AUTH', 'CONNECTING', 'CONNECTED', 'RECONNECTING', 'LIMITED_PERMISSIONS', 'TOKEN_EXPIRED', 'REAUTHORIZATION_REQUIRED', 'WEBHOOK_ERROR', 'RESTRICTED', 'DISABLED', 'ERROR', 'DISABLED_BY_POLICY', 'SIMULATED');
ALTER TABLE "ChannelAccount" ALTER COLUMN "connectionState" DROP DEFAULT;
ALTER TABLE "ChannelAccount" ALTER COLUMN "connectionState" TYPE "ChannelConnectionState_new" USING ("connectionState"::text::"ChannelConnectionState_new");
ALTER TABLE "ChannelHealthEvent" ALTER COLUMN "state" TYPE "ChannelConnectionState_new" USING ("state"::text::"ChannelConnectionState_new");
ALTER TYPE "ChannelConnectionState" RENAME TO "ChannelConnectionState_old";
ALTER TYPE "ChannelConnectionState_new" RENAME TO "ChannelConnectionState";
DROP TYPE "ChannelConnectionState_old";
ALTER TABLE "ChannelAccount" ALTER COLUMN "connectionState" SET DEFAULT 'NOT_CONFIGURED';
COMMIT;

-- AlterEnum
ALTER TYPE "CrmInboundChannel" ADD VALUE 'INSTAGRAM_META';

-- AlterEnum
ALTER TYPE "MessagingProviderMode" ADD VALUE 'INSTAGRAM_SIMULATOR';

-- AlterEnum
ALTER TYPE "PreferredContactChannel" ADD VALUE 'INSTAGRAM';

-- AlterTable
ALTER TABLE "BusinessConversation" ADD COLUMN     "channelType" "MessagingChannelType" NOT NULL DEFAULT 'WHATSAPP_OPENWA',
ADD COLUMN     "humanAgentEligible" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "lastCustomerInboundAt" TIMESTAMP(3),
ADD COLUMN     "windowExpiresAt" TIMESTAMP(3),
ADD COLUMN     "windowSource" TEXT;

-- AlterTable
ALTER TABLE "BusinessMessage" ADD COLUMN     "documentAccessRequestId" TEXT,
ADD COLUMN     "editedAt" TIMESTAMP(3),
ADD COLUMN     "isEdited" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "policyTagUsed" TEXT,
ADD COLUMN     "reactionSummaryJson" TEXT,
ADD COLUMN     "referralMetadataJson" TEXT;

-- AlterTable
ALTER TABLE "ChannelAccount" ADD COLUMN     "accountType" TEXT,
ADD COLUMN     "accountUsername" TEXT,
ADD COLUMN     "externalAccountId" TEXT,
ADD COLUMN     "isSimulated" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "lastSyncedAt" TIMESTAMP(3),
ADD COLUMN     "loginMode" TEXT,
ADD COLUMN     "profilePictureUrl" TEXT;

-- AlterTable
ALTER TABLE "ConsentEvent" ADD COLUMN     "channelType" "MessagingChannelType",
ADD COLUMN     "externalIdentityId" TEXT;

-- AlterTable
ALTER TABLE "ContactSuppression" ADD COLUMN     "channelType" "MessagingChannelType",
ADD COLUMN     "externalIdentityId" TEXT;

-- AlterTable
ALTER TABLE "CrmCommunicationConsent" ADD COLUMN     "instagramOperationalOptIn" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "instagramPromotionalOptIn" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "whatsappOperationalOptIn" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "whatsappPromotionalOptIn" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "OutboundMessageJob" ADD COLUMN     "blockedPolicyCode" TEXT,
ADD COLUMN     "channelType" "MessagingChannelType" NOT NULL DEFAULT 'WHATSAPP_OPENWA',
ADD COLUMN     "policyTag" TEXT,
ADD COLUMN     "windowExpiresAtSnapshot" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "OAuthAuthorizationAttempt" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "initiatedByUserId" TEXT NOT NULL,
    "branchId" TEXT,
    "channelAccountId" TEXT,
    "provider" TEXT NOT NULL DEFAULT 'META_INSTAGRAM',
    "loginMode" TEXT NOT NULL DEFAULT 'INSTAGRAM_LOGIN',
    "stateTokenHash" TEXT NOT NULL,
    "pkceVerifierEnc" TEXT,
    "redirectUri" TEXT NOT NULL,
    "requestedScopesJson" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "consumedAt" TIMESTAMP(3),
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "failureReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OAuthAuthorizationAttempt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProviderAccountAuthorization" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "channelAccountId" TEXT NOT NULL,
    "provider" TEXT NOT NULL DEFAULT 'META_INSTAGRAM',
    "loginMode" TEXT NOT NULL DEFAULT 'INSTAGRAM_LOGIN',
    "instagramAccountId" TEXT NOT NULL,
    "accountUsername" TEXT,
    "accountType" TEXT,
    "grantedScopesJson" TEXT NOT NULL DEFAULT '[]',
    "permissionsHealth" TEXT NOT NULL DEFAULT 'FULL',
    "tokenEncrypted" TEXT,
    "tokenKeyVersion" INTEGER NOT NULL DEFAULT 1,
    "tokenExpiresAt" TIMESTAMP(3),
    "lastRefreshedAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "webhookSubscribed" BOOLEAN NOT NULL DEFAULT false,
    "webhookLastVerifiedAt" TIMESTAMP(3),
    "humanAgentAuthorized" BOOLEAN NOT NULL DEFAULT false,
    "isSimulated" BOOLEAN NOT NULL DEFAULT false,
    "createdByUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProviderAccountAuthorization_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ExternalContactIdentity" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "channelType" "MessagingChannelType" NOT NULL,
    "channelAccountId" TEXT,
    "externalScopedId" TEXT NOT NULL,
    "username" TEXT,
    "displayName" TEXT,
    "profilePicRedacted" TEXT,
    "contactId" TEXT,
    "customerId" TEXT,
    "linkStatus" TEXT NOT NULL DEFAULT 'UNLINKED',
    "matchConfidencePct" INTEGER NOT NULL DEFAULT 0,
    "matchReason" TEXT,
    "verifiedByUserId" TEXT,
    "verifiedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ExternalContactIdentity_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CommunicationReferral" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "channelAccountId" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "leadId" TEXT,
    "customerId" TEXT,
    "sourceType" TEXT NOT NULL,
    "adId" TEXT,
    "adTitle" TEXT,
    "campaignId" TEXT,
    "flowId" TEXT,
    "refParam" TEXT,
    "mediaUrlRedacted" TEXT,
    "isAdExtended7d" BOOLEAN NOT NULL DEFAULT false,
    "firstInboundAt" TIMESTAMP(3) NOT NULL,
    "metadataJson" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CommunicationReferral_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MessagingWindowEvent" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "jobId" TEXT,
    "evaluatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "policyVersion" TEXT NOT NULL DEFAULT 'IG_META_2026_09',
    "windowKind" TEXT NOT NULL,
    "windowExpiresAt" TIMESTAMP(3),
    "outcome" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "actorUserId" TEXT,

    CONSTRAINT "MessagingWindowEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DocumentAccessRequest" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "contactId" TEXT,
    "conversationId" TEXT,
    "documentType" TEXT NOT NULL,
    "documentId" TEXT NOT NULL,
    "documentNumber" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "shortCode" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "maxUses" INTEGER NOT NULL DEFAULT 3,
    "usedCount" INTEGER NOT NULL DEFAULT 0,
    "verifiedRecipientCustomerId" TEXT NOT NULL,
    "verifiedRelationship" TEXT NOT NULL DEFAULT 'SELF_OWNER',
    "issuedByUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DocumentAccessRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DataDeletionRequest" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT,
    "provider" TEXT NOT NULL DEFAULT 'META_INSTAGRAM',
    "externalUserId" TEXT NOT NULL,
    "confirmationCode" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'RECEIVED',
    "requestedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),
    "detailJson" TEXT,

    CONSTRAINT "DataDeletionRequest_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "OAuthAuthorizationAttempt_stateTokenHash_key" ON "OAuthAuthorizationAttempt"("stateTokenHash");

-- CreateIndex
CREATE INDEX "OAuthAuthorizationAttempt_organizationId_status_expiresAt_idx" ON "OAuthAuthorizationAttempt"("organizationId", "status", "expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "ProviderAccountAuthorization_channelAccountId_key" ON "ProviderAccountAuthorization"("channelAccountId");

-- CreateIndex
CREATE INDEX "ProviderAccountAuthorization_organizationId_permissionsHeal_idx" ON "ProviderAccountAuthorization"("organizationId", "permissionsHealth");

-- CreateIndex
CREATE UNIQUE INDEX "ProviderAccountAuthorization_provider_instagramAccountId_key" ON "ProviderAccountAuthorization"("provider", "instagramAccountId");

-- CreateIndex
CREATE INDEX "ExternalContactIdentity_organizationId_linkStatus_idx" ON "ExternalContactIdentity"("organizationId", "linkStatus");

-- CreateIndex
CREATE INDEX "ExternalContactIdentity_contactId_idx" ON "ExternalContactIdentity"("contactId");

-- CreateIndex
CREATE INDEX "ExternalContactIdentity_customerId_idx" ON "ExternalContactIdentity"("customerId");

-- CreateIndex
CREATE UNIQUE INDEX "ExternalContactIdentity_organizationId_channelType_external_key" ON "ExternalContactIdentity"("organizationId", "channelType", "externalScopedId");

-- CreateIndex
CREATE INDEX "CommunicationReferral_organizationId_sourceType_firstInboun_idx" ON "CommunicationReferral"("organizationId", "sourceType", "firstInboundAt");

-- CreateIndex
CREATE INDEX "CommunicationReferral_conversationId_firstInboundAt_idx" ON "CommunicationReferral"("conversationId", "firstInboundAt");

-- CreateIndex
CREATE INDEX "CommunicationReferral_leadId_idx" ON "CommunicationReferral"("leadId");

-- CreateIndex
CREATE INDEX "MessagingWindowEvent_conversationId_evaluatedAt_idx" ON "MessagingWindowEvent"("conversationId", "evaluatedAt");

-- CreateIndex
CREATE INDEX "MessagingWindowEvent_organizationId_outcome_evaluatedAt_idx" ON "MessagingWindowEvent"("organizationId", "outcome", "evaluatedAt");

-- CreateIndex
CREATE UNIQUE INDEX "DocumentAccessRequest_tokenHash_key" ON "DocumentAccessRequest"("tokenHash");

-- CreateIndex
CREATE INDEX "DocumentAccessRequest_organizationId_customerId_documentTyp_idx" ON "DocumentAccessRequest"("organizationId", "customerId", "documentType", "documentId");

-- CreateIndex
CREATE UNIQUE INDEX "DocumentAccessRequest_organizationId_shortCode_key" ON "DocumentAccessRequest"("organizationId", "shortCode");

-- CreateIndex
CREATE UNIQUE INDEX "DataDeletionRequest_confirmationCode_key" ON "DataDeletionRequest"("confirmationCode");

-- CreateIndex
CREATE INDEX "DataDeletionRequest_externalUserId_requestedAt_idx" ON "DataDeletionRequest"("externalUserId", "requestedAt");

-- CreateIndex
CREATE INDEX "BusinessConversation_organizationId_channelType_status_last_idx" ON "BusinessConversation"("organizationId", "channelType", "status", "lastMessageAt");

-- CreateIndex
CREATE INDEX "ChannelAccount_organizationId_externalAccountId_idx" ON "ChannelAccount"("organizationId", "externalAccountId");

-- CreateIndex
CREATE INDEX "ConsentEvent_organizationId_channelType_occurredAt_idx" ON "ConsentEvent"("organizationId", "channelType", "occurredAt");

-- CreateIndex
CREATE INDEX "ContactSuppression_organizationId_channelType_isActive_idx" ON "ContactSuppression"("organizationId", "channelType", "isActive");

-- AddForeignKey
ALTER TABLE "OAuthAuthorizationAttempt" ADD CONSTRAINT "OAuthAuthorizationAttempt_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OAuthAuthorizationAttempt" ADD CONSTRAINT "OAuthAuthorizationAttempt_initiatedByUserId_fkey" FOREIGN KEY ("initiatedByUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OAuthAuthorizationAttempt" ADD CONSTRAINT "OAuthAuthorizationAttempt_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OAuthAuthorizationAttempt" ADD CONSTRAINT "OAuthAuthorizationAttempt_channelAccountId_fkey" FOREIGN KEY ("channelAccountId") REFERENCES "ChannelAccount"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProviderAccountAuthorization" ADD CONSTRAINT "ProviderAccountAuthorization_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProviderAccountAuthorization" ADD CONSTRAINT "ProviderAccountAuthorization_channelAccountId_fkey" FOREIGN KEY ("channelAccountId") REFERENCES "ChannelAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProviderAccountAuthorization" ADD CONSTRAINT "ProviderAccountAuthorization_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExternalContactIdentity" ADD CONSTRAINT "ExternalContactIdentity_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExternalContactIdentity" ADD CONSTRAINT "ExternalContactIdentity_channelAccountId_fkey" FOREIGN KEY ("channelAccountId") REFERENCES "ChannelAccount"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExternalContactIdentity" ADD CONSTRAINT "ExternalContactIdentity_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "CrmContact"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExternalContactIdentity" ADD CONSTRAINT "ExternalContactIdentity_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExternalContactIdentity" ADD CONSTRAINT "ExternalContactIdentity_verifiedByUserId_fkey" FOREIGN KEY ("verifiedByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommunicationReferral" ADD CONSTRAINT "CommunicationReferral_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommunicationReferral" ADD CONSTRAINT "CommunicationReferral_channelAccountId_fkey" FOREIGN KEY ("channelAccountId") REFERENCES "ChannelAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommunicationReferral" ADD CONSTRAINT "CommunicationReferral_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "BusinessConversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommunicationReferral" ADD CONSTRAINT "CommunicationReferral_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "CrmLeadRecord"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommunicationReferral" ADD CONSTRAINT "CommunicationReferral_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MessagingWindowEvent" ADD CONSTRAINT "MessagingWindowEvent_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MessagingWindowEvent" ADD CONSTRAINT "MessagingWindowEvent_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "BusinessConversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MessagingWindowEvent" ADD CONSTRAINT "MessagingWindowEvent_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "OutboundMessageJob"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MessagingWindowEvent" ADD CONSTRAINT "MessagingWindowEvent_actorUserId_fkey" FOREIGN KEY ("actorUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DocumentAccessRequest" ADD CONSTRAINT "DocumentAccessRequest_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DocumentAccessRequest" ADD CONSTRAINT "DocumentAccessRequest_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DocumentAccessRequest" ADD CONSTRAINT "DocumentAccessRequest_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "CrmContact"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DocumentAccessRequest" ADD CONSTRAINT "DocumentAccessRequest_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "BusinessConversation"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DocumentAccessRequest" ADD CONSTRAINT "DocumentAccessRequest_issuedByUserId_fkey" FOREIGN KEY ("issuedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DataDeletionRequest" ADD CONSTRAINT "DataDeletionRequest_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE SET NULL ON UPDATE CASCADE;

