-- CreateEnum
CREATE TYPE "MembershipEventType" AS ENUM ('CREATED', 'ACTIVATED', 'PARTIAL_ACTIVATED', 'RENEWED', 'FROZEN', 'UNFROZEN', 'EXTENDED', 'PLAN_UPGRADED', 'PLAN_DOWNGRADED', 'SUSPENDED', 'REACTIVATED', 'EXPIRED', 'CANCELLED', 'BENEFICIARY_ADDED', 'BENEFICIARY_REMOVED', 'LINKED_PORTAL_USER');

-- CreateEnum
CREATE TYPE "RenewalKind" AS ENUM ('EARLY', 'ON_EXPIRY', 'LATE');

-- CreateEnum
CREATE TYPE "MembershipFreezeStatus" AS ENUM ('REQUESTED', 'ACTIVE', 'ENDED', 'REJECTED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "ExtensionType" AS ENUM ('PAID', 'COMPLIMENTARY');

-- CreateEnum
CREATE TYPE "PlanChangeType" AS ENUM ('UPGRADE', 'DOWNGRADE', 'TRANSFER');

-- CreateEnum
CREATE TYPE "CancellationAccessAction" AS ENUM ('STOP_IMMEDIATE', 'END_OF_TERM');

-- CreateEnum
CREATE TYPE "BeneficiaryRole" AS ENUM ('PRIMARY', 'FAMILY_MEMBER', 'CORPORATE_SEAT');

-- CreateEnum
CREATE TYPE "InvitationStatus" AS ENUM ('PENDING', 'ACCEPTED', 'REVOKED', 'EXPIRED');

-- CreateEnum
CREATE TYPE "AccessTokenStatus" AS ENUM ('ACTIVE', 'REVOKED', 'EXPIRED');

-- CreateEnum
CREATE TYPE "CheckinMethod" AS ENUM ('QR_SCAN', 'MANUAL', 'RECEPTION_SEARCH', 'OVERRIDE');

-- CreateEnum
CREATE TYPE "AccessDecision" AS ENUM ('ALLOWED', 'DENIED', 'OVERRIDE_ALLOWED');

-- CreateEnum
CREATE TYPE "CheckinStatus" AS ENUM ('ACTIVE_SESSION', 'CHECKED_OUT', 'DENIED');

-- CreateEnum
CREATE TYPE "AttendanceCorrectionType" AS ENUM ('CHECKOUT_ADJUSTED', 'STATUS_VOIDED', 'CONTRACT_REBOUND');

-- CreateEnum
CREATE TYPE "TrainerAssignmentStatus" AS ENUM ('ACTIVE', 'ENDED');

-- CreateEnum
CREATE TYPE "PtContractStatus" AS ENUM ('PENDING_PAYMENT', 'ACTIVE', 'FROZEN', 'EXPIRED', 'EXHAUSTED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "PtLedgerEntryType" AS ENUM ('PACKAGE_PURCHASED', 'SESSION_RESERVED', 'SESSION_RELEASED', 'SESSION_COMPLETED', 'NO_SHOW_CHARGED', 'CREDIT_EXPIRED', 'ADJUSTMENT');

-- CreateEnum
CREATE TYPE "PtAppointmentStatus" AS ENUM ('SCHEDULED', 'CHECKED_IN', 'COMPLETED', 'CANCELLED_BY_MEMBER', 'CANCELLED_BY_TRAINER', 'NO_SHOW', 'RESCHEDULED');

-- CreateEnum
CREATE TYPE "ReminderEventType" AS ENUM ('INVOICE_DUE', 'EXPIRY_SOON', 'FREEZE_ENDING', 'PT_APPOINTMENT', 'LOW_PT_BALANCE');

-- CreateEnum
CREATE TYPE "ReminderChannel" AS ENUM ('IN_APP', 'WHATSAPP_MOCK');

-- CreateEnum
CREATE TYPE "ReminderIntentStatus" AS ENUM ('PENDING_APPROVAL', 'QUEUED', 'DISPATCHED_MOCK', 'SKIPPED', 'BLOCKED', 'FAILED');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "JournalSourceType" ADD VALUE 'MEMBERSHIP_FREEZE_FEE';
ALTER TYPE "JournalSourceType" ADD VALUE 'MEMBERSHIP_EXTENSION';
ALTER TYPE "JournalSourceType" ADD VALUE 'MEMBERSHIP_PLAN_CHANGE';
ALTER TYPE "JournalSourceType" ADD VALUE 'MEMBERSHIP_CANCELLATION';
ALTER TYPE "JournalSourceType" ADD VALUE 'PT_SESSION_DELIVERY';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "MembershipContractStatus" ADD VALUE 'PENDING_ACTIVATION';
ALTER TYPE "MembershipContractStatus" ADD VALUE 'FROZEN';
ALTER TYPE "MembershipContractStatus" ADD VALUE 'SUSPENDED';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "MembershipPlanKind" ADD VALUE 'TRIAL';
ALTER TYPE "MembershipPlanKind" ADD VALUE 'FAMILY';
ALTER TYPE "MembershipPlanKind" ADD VALUE 'CORPORATE';
ALTER TYPE "MembershipPlanKind" ADD VALUE 'SESSION_PACK';

-- AlterTable
ALTER TABLE "Branch" ADD COLUMN     "activeSessionStaleMinutes" INTEGER NOT NULL DEFAULT 120,
ADD COLUMN     "checkinCooldownMinutes" INTEGER NOT NULL DEFAULT 15;

-- AlterTable
ALTER TABLE "MembershipContract" ADD COLUMN     "activatedAt" TIMESTAMP(3),
ADD COLUMN     "defaultFreezeFeeSnapshotPaise" BIGINT NOT NULL DEFAULT 0,
ADD COLUMN     "freezeAllowedSnapshot" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "frozenAt" TIMESTAMP(3),
ADD COLUMN     "gracePeriodDaysSnapshot" INTEGER NOT NULL DEFAULT 3,
ADD COLUMN     "isFamilyOrCorporate" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "maxFreezeDaysSnapshot" INTEGER NOT NULL DEFAULT 30,
ADD COLUMN     "minFreezeDaysSnapshot" INTEGER NOT NULL DEFAULT 7,
ADD COLUMN     "originalEndDate" DATE,
ADD COLUMN     "renewedFromContractId" TEXT,
ADD COLUMN     "replacedByContractId" TEXT,
ADD COLUMN     "seatLimit" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN     "suspendedAt" TIMESTAMP(3),
ADD COLUMN     "suspensionReason" TEXT,
ADD COLUMN     "totalExtendedDays" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "totalFrozenDays" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "versionNumber" INTEGER NOT NULL DEFAULT 1;

UPDATE "MembershipContract" SET "originalEndDate" = "endDate" WHERE "originalEndDate" IS NULL;
ALTER TABLE "MembershipContract" ALTER COLUMN "originalEndDate" SET NOT NULL;

-- AlterTable
ALTER TABLE "MembershipPlan" ADD COLUMN     "beneficiaryLimit" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN     "currentVersion" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN     "defaultCheckinCooldownMinutes" INTEGER NOT NULL DEFAULT 15,
ADD COLUMN     "defaultFreezeFeePaise" BIGINT NOT NULL DEFAULT 0,
ADD COLUMN     "freezeAllowed" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "gracePeriodDays" INTEGER NOT NULL DEFAULT 3,
ADD COLUMN     "maxFreezeDaysPerTerm" INTEGER NOT NULL DEFAULT 30,
ADD COLUMN     "minFreezeDays" INTEGER NOT NULL DEFAULT 7;

-- CreateTable
CREATE TABLE "MembershipPlanVersion" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "planId" TEXT NOT NULL,
    "versionNumber" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "durationDays" INTEGER NOT NULL,
    "durationMonths" INTEGER,
    "pricePaise" BIGINT NOT NULL,
    "registrationFeePaise" BIGINT NOT NULL DEFAULT 0,
    "recognitionPolicy" "RevenueRecognitionPolicy" NOT NULL,
    "allowPartialActivation" BOOLEAN NOT NULL DEFAULT false,
    "freezeAllowed" BOOLEAN NOT NULL DEFAULT true,
    "maxFreezeDaysPerTerm" INTEGER NOT NULL DEFAULT 30,
    "minFreezeDays" INTEGER NOT NULL DEFAULT 7,
    "defaultFreezeFeePaise" BIGINT NOT NULL DEFAULT 0,
    "gracePeriodDays" INTEGER NOT NULL DEFAULT 3,
    "defaultCheckinCooldownMinutes" INTEGER NOT NULL DEFAULT 15,
    "beneficiaryLimit" INTEGER NOT NULL DEFAULT 1,
    "changeSummary" TEXT,
    "createdByUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MembershipPlanVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MembershipPlanBranch" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "planId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "priceOverridePaise" BIGINT,
    "isEnabled" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MembershipPlanBranch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MembershipBeneficiary" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "contractId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "role" "BeneficiaryRole" NOT NULL DEFAULT 'FAMILY_MEMBER',
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "addedByUserId" TEXT NOT NULL,
    "addedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "removedAt" TIMESTAMP(3),

    CONSTRAINT "MembershipBeneficiary_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MembershipEvent" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "contractId" TEXT NOT NULL,
    "eventType" "MembershipEventType" NOT NULL,
    "fromStatus" "MembershipContractStatus",
    "toStatus" "MembershipContractStatus",
    "effectiveDate" DATE NOT NULL,
    "description" TEXT NOT NULL,
    "invoiceId" TEXT,
    "creditNoteId" TEXT,
    "refundId" TEXT,
    "journalEntryId" TEXT,
    "actorUserId" TEXT NOT NULL,
    "metadataJson" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MembershipEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MembershipRenewal" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "previousContractId" TEXT,
    "newContractId" TEXT NOT NULL,
    "renewalKind" "RenewalKind" NOT NULL DEFAULT 'ON_EXPIRY',
    "startDate" DATE NOT NULL,
    "endDate" DATE NOT NULL,
    "invoiceId" TEXT,
    "idempotencyKey" TEXT,
    "createdByUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MembershipRenewal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MembershipFreeze" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "contractId" TEXT NOT NULL,
    "status" "MembershipFreezeStatus" NOT NULL DEFAULT 'REQUESTED',
    "startDate" DATE NOT NULL,
    "plannedEndDate" DATE NOT NULL,
    "actualEndDate" DATE,
    "frozenDaysCalculated" INTEGER NOT NULL DEFAULT 0,
    "extendedDaysApplied" INTEGER NOT NULL DEFAULT 0,
    "freezeFeePaise" BIGINT NOT NULL DEFAULT 0,
    "pauseRevenueRecognition" BOOLEAN NOT NULL DEFAULT true,
    "feeInvoiceId" TEXT,
    "reason" TEXT NOT NULL,
    "requestedByCustomer" BOOLEAN NOT NULL DEFAULT false,
    "approvedByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MembershipFreeze_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MembershipExtension" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "contractId" TEXT NOT NULL,
    "extensionType" "ExtensionType" NOT NULL,
    "daysAdded" INTEGER NOT NULL,
    "previousEndDate" DATE NOT NULL,
    "newEndDate" DATE NOT NULL,
    "amountPaise" BIGINT NOT NULL DEFAULT 0,
    "invoiceId" TEXT,
    "reason" TEXT NOT NULL,
    "approvedByUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MembershipExtension_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MembershipPlanChange" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "fromContractId" TEXT NOT NULL,
    "toContractId" TEXT NOT NULL,
    "changeType" "PlanChangeType" NOT NULL,
    "effectiveDate" DATE NOT NULL,
    "previousRemainingCreditPaise" BIGINT NOT NULL,
    "newPlanChargePaise" BIGINT NOT NULL,
    "netDeltaPaise" BIGINT NOT NULL,
    "invoiceId" TEXT,
    "creditNoteId" TEXT,
    "reason" TEXT NOT NULL,
    "approvedByUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MembershipPlanChange_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MembershipCancellation" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "contractId" TEXT NOT NULL,
    "cancellationDate" DATE NOT NULL,
    "accessAction" "CancellationAccessAction" NOT NULL DEFAULT 'STOP_IMMEDIATE',
    "reasonCategory" TEXT NOT NULL,
    "reasonDetail" TEXT NOT NULL,
    "refundAmountPaise" BIGINT NOT NULL DEFAULT 0,
    "forfeitedAmountPaise" BIGINT NOT NULL DEFAULT 0,
    "creditNoteId" TEXT,
    "refundId" TEXT,
    "approvedByUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MembershipCancellation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MembershipInvitation" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "branchId" TEXT,
    "customerId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "tokenPreview" TEXT NOT NULL,
    "invitedContact" TEXT,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "status" "InvitationStatus" NOT NULL DEFAULT 'PENDING',
    "acceptedByUserId" TEXT,
    "acceptedAt" TIMESTAMP(3),
    "createdByUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MembershipInvitation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MembershipAccessToken" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "contractId" TEXT NOT NULL,
    "branchId" TEXT,
    "tokenHash" TEXT NOT NULL,
    "shortCode" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "status" "AccessTokenStatus" NOT NULL DEFAULT 'ACTIVE',
    "issuedByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MembershipAccessToken_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MemberAttendanceCheckin" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "legalEntityId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "contractId" TEXT,
    "ptAppointmentId" TEXT,
    "checkinMethod" "CheckinMethod" NOT NULL,
    "accessDecision" "AccessDecision" NOT NULL,
    "denialReason" TEXT,
    "overrideReason" TEXT,
    "overrideByUserId" TEXT,
    "checkinAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "checkoutAt" TIMESTAMP(3),
    "status" "CheckinStatus" NOT NULL DEFAULT 'ACTIVE_SESSION',
    "recordedByUserId" TEXT NOT NULL,
    "metadataJson" TEXT,

    CONSTRAINT "MemberAttendanceCheckin_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AttendanceCorrection" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "checkinId" TEXT NOT NULL,
    "correctionType" "AttendanceCorrectionType" NOT NULL,
    "previousValueJson" TEXT NOT NULL,
    "newValueJson" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "correctedByUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AttendanceCorrection_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TrainerAssignment" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "branchId" TEXT,
    "customerId" TEXT NOT NULL,
    "trainerUserId" TEXT NOT NULL,
    "status" "TrainerAssignmentStatus" NOT NULL DEFAULT 'ACTIVE',
    "notes" TEXT,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endedAt" TIMESTAMP(3),
    "assignedByUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TrainerAssignment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TrainerAvailability" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "trainerUserId" TEXT NOT NULL,
    "dayOfWeek" INTEGER NOT NULL,
    "startTimeMinutes" INTEGER NOT NULL,
    "endTimeMinutes" INTEGER NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TrainerAvailability_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TrainingPackage" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "legalEntityId" TEXT NOT NULL,
    "branchId" TEXT,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "totalSessions" INTEGER NOT NULL,
    "validityDays" INTEGER NOT NULL,
    "pricePaise" BIGINT NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'INR',
    "taxCodeId" TEXT,
    "taxMode" "TaxMode" NOT NULL DEFAULT 'NONE',
    "commissionPerSessionPaise" BIGINT NOT NULL DEFAULT 0,
    "allowPackageFreeze" BOOLEAN NOT NULL DEFAULT false,
    "description" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TrainingPackage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TrainingPackageContract" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "legalEntityId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "packageId" TEXT NOT NULL,
    "assignedTrainerUserId" TEXT,
    "contractNumber" TEXT NOT NULL,
    "packageNameSnapshot" TEXT NOT NULL,
    "totalSessions" INTEGER NOT NULL,
    "priceSnapshotPaise" BIGINT NOT NULL,
    "taxExcludedBasePaise" BIGINT NOT NULL,
    "startDate" DATE NOT NULL,
    "expiryDate" DATE NOT NULL,
    "status" "PtContractStatus" NOT NULL DEFAULT 'PENDING_PAYMENT',
    "invoiceId" TEXT,
    "deferredAccountId" TEXT,
    "revenueAccountId" TEXT,
    "createdByUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TrainingPackageContract_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PtPackageLedger" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "packageContractId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "appointmentId" TEXT,
    "entryType" "PtLedgerEntryType" NOT NULL,
    "sessionsDelta" INTEGER NOT NULL,
    "reservedDelta" INTEGER NOT NULL DEFAULT 0,
    "recognizedAmountPaise" BIGINT NOT NULL DEFAULT 0,
    "journalEntryId" TEXT,
    "note" TEXT NOT NULL,
    "idempotencyKey" TEXT,
    "actorUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PtPackageLedger_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TrainingAppointment" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "trainerUserId" TEXT NOT NULL,
    "packageContractId" TEXT,
    "scheduledStartAt" TIMESTAMP(3) NOT NULL,
    "scheduledEndAt" TIMESTAMP(3) NOT NULL,
    "status" "PtAppointmentStatus" NOT NULL DEFAULT 'SCHEDULED',
    "notes" TEXT,
    "chargeNoShow" BOOLEAN NOT NULL DEFAULT false,
    "completedAt" TIMESTAMP(3),
    "cancelledAt" TIMESTAMP(3),
    "cancellationReason" TEXT,
    "createdByUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TrainingAppointment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReminderRule" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "branchId" TEXT,
    "eventType" "ReminderEventType" NOT NULL,
    "channel" "ReminderChannel" NOT NULL DEFAULT 'IN_APP',
    "leadDays" INTEGER NOT NULL DEFAULT 3,
    "isEnabled" BOOLEAN NOT NULL DEFAULT false,
    "templateBody" TEXT NOT NULL,
    "createdByUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ReminderRule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReminderIntent" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "branchId" TEXT,
    "ruleId" TEXT,
    "customerId" TEXT NOT NULL,
    "eventType" "ReminderEventType" NOT NULL,
    "channel" "ReminderChannel" NOT NULL,
    "dedupeKey" TEXT NOT NULL,
    "targetDate" DATE NOT NULL,
    "status" "ReminderIntentStatus" NOT NULL DEFAULT 'PENDING_APPROVAL',
    "skipReason" TEXT,
    "renderedMessage" TEXT NOT NULL,
    "approvedByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ReminderIntent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReminderExecution" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "intentId" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "outcome" TEXT NOT NULL,
    "providerMessageId" TEXT,
    "detail" TEXT NOT NULL,
    "executedByUserId" TEXT,
    "executedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReminderExecution_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "MembershipPlanVersion_organizationId_planId_idx" ON "MembershipPlanVersion"("organizationId", "planId");

-- CreateIndex
CREATE UNIQUE INDEX "MembershipPlanVersion_planId_versionNumber_key" ON "MembershipPlanVersion"("planId", "versionNumber");

-- CreateIndex
CREATE UNIQUE INDEX "MembershipPlanBranch_planId_branchId_key" ON "MembershipPlanBranch"("planId", "branchId");

-- CreateIndex
CREATE INDEX "MembershipBeneficiary_customerId_status_idx" ON "MembershipBeneficiary"("customerId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "MembershipBeneficiary_contractId_customerId_key" ON "MembershipBeneficiary"("contractId", "customerId");

-- CreateIndex
CREATE INDEX "MembershipEvent_contractId_createdAt_idx" ON "MembershipEvent"("contractId", "createdAt");

-- CreateIndex
CREATE INDEX "MembershipEvent_organizationId_eventType_createdAt_idx" ON "MembershipEvent"("organizationId", "eventType", "createdAt");

-- CreateIndex
CREATE INDEX "MembershipRenewal_newContractId_idx" ON "MembershipRenewal"("newContractId");

-- CreateIndex
CREATE UNIQUE INDEX "MembershipRenewal_organizationId_idempotencyKey_key" ON "MembershipRenewal"("organizationId", "idempotencyKey");

-- CreateIndex
CREATE INDEX "MembershipFreeze_contractId_status_idx" ON "MembershipFreeze"("contractId", "status");

-- CreateIndex
CREATE INDEX "MembershipFreeze_organizationId_status_plannedEndDate_idx" ON "MembershipFreeze"("organizationId", "status", "plannedEndDate");

-- CreateIndex
CREATE INDEX "MembershipExtension_contractId_createdAt_idx" ON "MembershipExtension"("contractId", "createdAt");

-- CreateIndex
CREATE INDEX "MembershipPlanChange_fromContractId_idx" ON "MembershipPlanChange"("fromContractId");

-- CreateIndex
CREATE INDEX "MembershipPlanChange_toContractId_idx" ON "MembershipPlanChange"("toContractId");

-- CreateIndex
CREATE INDEX "MembershipCancellation_contractId_cancellationDate_idx" ON "MembershipCancellation"("contractId", "cancellationDate");

-- CreateIndex
CREATE UNIQUE INDEX "MembershipInvitation_tokenHash_key" ON "MembershipInvitation"("tokenHash");

-- CreateIndex
CREATE INDEX "MembershipInvitation_customerId_status_idx" ON "MembershipInvitation"("customerId", "status");

-- CreateIndex
CREATE INDEX "MembershipInvitation_organizationId_status_expiresAt_idx" ON "MembershipInvitation"("organizationId", "status", "expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "MembershipAccessToken_tokenHash_key" ON "MembershipAccessToken"("tokenHash");

-- CreateIndex
CREATE INDEX "MembershipAccessToken_customerId_status_expiresAt_idx" ON "MembershipAccessToken"("customerId", "status", "expiresAt");

-- CreateIndex
CREATE INDEX "MembershipAccessToken_contractId_status_idx" ON "MembershipAccessToken"("contractId", "status");

-- CreateIndex
CREATE INDEX "MemberAttendanceCheckin_branchId_status_checkinAt_idx" ON "MemberAttendanceCheckin"("branchId", "status", "checkinAt");

-- CreateIndex
CREATE INDEX "MemberAttendanceCheckin_customerId_checkinAt_idx" ON "MemberAttendanceCheckin"("customerId", "checkinAt");

-- CreateIndex
CREATE INDEX "MemberAttendanceCheckin_organizationId_branchId_accessDecis_idx" ON "MemberAttendanceCheckin"("organizationId", "branchId", "accessDecision", "checkinAt");

-- CreateIndex
CREATE INDEX "AttendanceCorrection_checkinId_createdAt_idx" ON "AttendanceCorrection"("checkinId", "createdAt");

-- CreateIndex
CREATE INDEX "TrainerAssignment_organizationId_trainerUserId_status_idx" ON "TrainerAssignment"("organizationId", "trainerUserId", "status");

-- CreateIndex
CREATE INDEX "TrainerAssignment_customerId_status_idx" ON "TrainerAssignment"("customerId", "status");

-- CreateIndex
CREATE INDEX "TrainerAvailability_organizationId_branchId_trainerUserId_d_idx" ON "TrainerAvailability"("organizationId", "branchId", "trainerUserId", "dayOfWeek");

-- CreateIndex
CREATE INDEX "TrainingPackage_organizationId_isActive_idx" ON "TrainingPackage"("organizationId", "isActive");

-- CreateIndex
CREATE UNIQUE INDEX "TrainingPackage_legalEntityId_code_key" ON "TrainingPackage"("legalEntityId", "code");

-- CreateIndex
CREATE INDEX "TrainingPackageContract_customerId_status_idx" ON "TrainingPackageContract"("customerId", "status");

-- CreateIndex
CREATE INDEX "TrainingPackageContract_assignedTrainerUserId_status_idx" ON "TrainingPackageContract"("assignedTrainerUserId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "TrainingPackageContract_legalEntityId_contractNumber_key" ON "TrainingPackageContract"("legalEntityId", "contractNumber");

-- CreateIndex
CREATE INDEX "PtPackageLedger_packageContractId_createdAt_idx" ON "PtPackageLedger"("packageContractId", "createdAt");

-- CreateIndex
CREATE INDEX "PtPackageLedger_customerId_createdAt_idx" ON "PtPackageLedger"("customerId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "PtPackageLedger_packageContractId_idempotencyKey_key" ON "PtPackageLedger"("packageContractId", "idempotencyKey");

-- CreateIndex
CREATE INDEX "TrainingAppointment_trainerUserId_scheduledStartAt_status_idx" ON "TrainingAppointment"("trainerUserId", "scheduledStartAt", "status");

-- CreateIndex
CREATE INDEX "TrainingAppointment_customerId_scheduledStartAt_idx" ON "TrainingAppointment"("customerId", "scheduledStartAt");

-- CreateIndex
CREATE INDEX "TrainingAppointment_branchId_scheduledStartAt_status_idx" ON "TrainingAppointment"("branchId", "scheduledStartAt", "status");

-- CreateIndex
CREATE INDEX "ReminderRule_organizationId_eventType_isEnabled_idx" ON "ReminderRule"("organizationId", "eventType", "isEnabled");

-- CreateIndex
CREATE INDEX "ReminderIntent_organizationId_status_targetDate_idx" ON "ReminderIntent"("organizationId", "status", "targetDate");

-- CreateIndex
CREATE INDEX "ReminderIntent_customerId_targetDate_idx" ON "ReminderIntent"("customerId", "targetDate");

-- CreateIndex
CREATE UNIQUE INDEX "ReminderIntent_organizationId_dedupeKey_key" ON "ReminderIntent"("organizationId", "dedupeKey");

-- CreateIndex
CREATE INDEX "ReminderExecution_intentId_executedAt_idx" ON "ReminderExecution"("intentId", "executedAt");

-- AddForeignKey
ALTER TABLE "MembershipContract" ADD CONSTRAINT "MembershipContract_renewedFromContractId_fkey" FOREIGN KEY ("renewedFromContractId") REFERENCES "MembershipContract"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MembershipContract" ADD CONSTRAINT "MembershipContract_replacedByContractId_fkey" FOREIGN KEY ("replacedByContractId") REFERENCES "MembershipContract"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MembershipPlanVersion" ADD CONSTRAINT "MembershipPlanVersion_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MembershipPlanVersion" ADD CONSTRAINT "MembershipPlanVersion_planId_fkey" FOREIGN KEY ("planId") REFERENCES "MembershipPlan"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MembershipPlanBranch" ADD CONSTRAINT "MembershipPlanBranch_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MembershipPlanBranch" ADD CONSTRAINT "MembershipPlanBranch_planId_fkey" FOREIGN KEY ("planId") REFERENCES "MembershipPlan"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MembershipPlanBranch" ADD CONSTRAINT "MembershipPlanBranch_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MembershipBeneficiary" ADD CONSTRAINT "MembershipBeneficiary_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MembershipBeneficiary" ADD CONSTRAINT "MembershipBeneficiary_contractId_fkey" FOREIGN KEY ("contractId") REFERENCES "MembershipContract"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MembershipBeneficiary" ADD CONSTRAINT "MembershipBeneficiary_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MembershipEvent" ADD CONSTRAINT "MembershipEvent_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MembershipEvent" ADD CONSTRAINT "MembershipEvent_contractId_fkey" FOREIGN KEY ("contractId") REFERENCES "MembershipContract"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MembershipEvent" ADD CONSTRAINT "MembershipEvent_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MembershipEvent" ADD CONSTRAINT "MembershipEvent_creditNoteId_fkey" FOREIGN KEY ("creditNoteId") REFERENCES "CreditNote"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MembershipEvent" ADD CONSTRAINT "MembershipEvent_refundId_fkey" FOREIGN KEY ("refundId") REFERENCES "Refund"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MembershipEvent" ADD CONSTRAINT "MembershipEvent_journalEntryId_fkey" FOREIGN KEY ("journalEntryId") REFERENCES "JournalEntry"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MembershipRenewal" ADD CONSTRAINT "MembershipRenewal_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MembershipRenewal" ADD CONSTRAINT "MembershipRenewal_previousContractId_fkey" FOREIGN KEY ("previousContractId") REFERENCES "MembershipContract"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MembershipRenewal" ADD CONSTRAINT "MembershipRenewal_newContractId_fkey" FOREIGN KEY ("newContractId") REFERENCES "MembershipContract"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MembershipRenewal" ADD CONSTRAINT "MembershipRenewal_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MembershipFreeze" ADD CONSTRAINT "MembershipFreeze_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MembershipFreeze" ADD CONSTRAINT "MembershipFreeze_contractId_fkey" FOREIGN KEY ("contractId") REFERENCES "MembershipContract"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MembershipFreeze" ADD CONSTRAINT "MembershipFreeze_feeInvoiceId_fkey" FOREIGN KEY ("feeInvoiceId") REFERENCES "Invoice"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MembershipExtension" ADD CONSTRAINT "MembershipExtension_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MembershipExtension" ADD CONSTRAINT "MembershipExtension_contractId_fkey" FOREIGN KEY ("contractId") REFERENCES "MembershipContract"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MembershipExtension" ADD CONSTRAINT "MembershipExtension_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MembershipPlanChange" ADD CONSTRAINT "MembershipPlanChange_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MembershipPlanChange" ADD CONSTRAINT "MembershipPlanChange_fromContractId_fkey" FOREIGN KEY ("fromContractId") REFERENCES "MembershipContract"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MembershipPlanChange" ADD CONSTRAINT "MembershipPlanChange_toContractId_fkey" FOREIGN KEY ("toContractId") REFERENCES "MembershipContract"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MembershipPlanChange" ADD CONSTRAINT "MembershipPlanChange_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MembershipPlanChange" ADD CONSTRAINT "MembershipPlanChange_creditNoteId_fkey" FOREIGN KEY ("creditNoteId") REFERENCES "CreditNote"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MembershipCancellation" ADD CONSTRAINT "MembershipCancellation_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MembershipCancellation" ADD CONSTRAINT "MembershipCancellation_contractId_fkey" FOREIGN KEY ("contractId") REFERENCES "MembershipContract"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MembershipCancellation" ADD CONSTRAINT "MembershipCancellation_creditNoteId_fkey" FOREIGN KEY ("creditNoteId") REFERENCES "CreditNote"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MembershipCancellation" ADD CONSTRAINT "MembershipCancellation_refundId_fkey" FOREIGN KEY ("refundId") REFERENCES "Refund"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MembershipInvitation" ADD CONSTRAINT "MembershipInvitation_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MembershipInvitation" ADD CONSTRAINT "MembershipInvitation_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MembershipInvitation" ADD CONSTRAINT "MembershipInvitation_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MembershipInvitation" ADD CONSTRAINT "MembershipInvitation_acceptedByUserId_fkey" FOREIGN KEY ("acceptedByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MembershipAccessToken" ADD CONSTRAINT "MembershipAccessToken_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MembershipAccessToken" ADD CONSTRAINT "MembershipAccessToken_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MembershipAccessToken" ADD CONSTRAINT "MembershipAccessToken_contractId_fkey" FOREIGN KEY ("contractId") REFERENCES "MembershipContract"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MembershipAccessToken" ADD CONSTRAINT "MembershipAccessToken_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberAttendanceCheckin" ADD CONSTRAINT "MemberAttendanceCheckin_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberAttendanceCheckin" ADD CONSTRAINT "MemberAttendanceCheckin_legalEntityId_fkey" FOREIGN KEY ("legalEntityId") REFERENCES "LegalEntity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberAttendanceCheckin" ADD CONSTRAINT "MemberAttendanceCheckin_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberAttendanceCheckin" ADD CONSTRAINT "MemberAttendanceCheckin_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberAttendanceCheckin" ADD CONSTRAINT "MemberAttendanceCheckin_contractId_fkey" FOREIGN KEY ("contractId") REFERENCES "MembershipContract"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberAttendanceCheckin" ADD CONSTRAINT "MemberAttendanceCheckin_ptAppointmentId_fkey" FOREIGN KEY ("ptAppointmentId") REFERENCES "TrainingAppointment"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AttendanceCorrection" ADD CONSTRAINT "AttendanceCorrection_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AttendanceCorrection" ADD CONSTRAINT "AttendanceCorrection_checkinId_fkey" FOREIGN KEY ("checkinId") REFERENCES "MemberAttendanceCheckin"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TrainerAssignment" ADD CONSTRAINT "TrainerAssignment_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TrainerAssignment" ADD CONSTRAINT "TrainerAssignment_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TrainerAssignment" ADD CONSTRAINT "TrainerAssignment_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TrainerAssignment" ADD CONSTRAINT "TrainerAssignment_trainerUserId_fkey" FOREIGN KEY ("trainerUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TrainerAvailability" ADD CONSTRAINT "TrainerAvailability_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TrainerAvailability" ADD CONSTRAINT "TrainerAvailability_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TrainerAvailability" ADD CONSTRAINT "TrainerAvailability_trainerUserId_fkey" FOREIGN KEY ("trainerUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TrainingPackage" ADD CONSTRAINT "TrainingPackage_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TrainingPackage" ADD CONSTRAINT "TrainingPackage_legalEntityId_fkey" FOREIGN KEY ("legalEntityId") REFERENCES "LegalEntity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TrainingPackage" ADD CONSTRAINT "TrainingPackage_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TrainingPackage" ADD CONSTRAINT "TrainingPackage_taxCodeId_fkey" FOREIGN KEY ("taxCodeId") REFERENCES "TaxCode"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TrainingPackageContract" ADD CONSTRAINT "TrainingPackageContract_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TrainingPackageContract" ADD CONSTRAINT "TrainingPackageContract_legalEntityId_fkey" FOREIGN KEY ("legalEntityId") REFERENCES "LegalEntity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TrainingPackageContract" ADD CONSTRAINT "TrainingPackageContract_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TrainingPackageContract" ADD CONSTRAINT "TrainingPackageContract_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TrainingPackageContract" ADD CONSTRAINT "TrainingPackageContract_packageId_fkey" FOREIGN KEY ("packageId") REFERENCES "TrainingPackage"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TrainingPackageContract" ADD CONSTRAINT "TrainingPackageContract_assignedTrainerUserId_fkey" FOREIGN KEY ("assignedTrainerUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TrainingPackageContract" ADD CONSTRAINT "TrainingPackageContract_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TrainingPackageContract" ADD CONSTRAINT "TrainingPackageContract_deferredAccountId_fkey" FOREIGN KEY ("deferredAccountId") REFERENCES "Account"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TrainingPackageContract" ADD CONSTRAINT "TrainingPackageContract_revenueAccountId_fkey" FOREIGN KEY ("revenueAccountId") REFERENCES "Account"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PtPackageLedger" ADD CONSTRAINT "PtPackageLedger_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PtPackageLedger" ADD CONSTRAINT "PtPackageLedger_packageContractId_fkey" FOREIGN KEY ("packageContractId") REFERENCES "TrainingPackageContract"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PtPackageLedger" ADD CONSTRAINT "PtPackageLedger_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PtPackageLedger" ADD CONSTRAINT "PtPackageLedger_appointmentId_fkey" FOREIGN KEY ("appointmentId") REFERENCES "TrainingAppointment"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PtPackageLedger" ADD CONSTRAINT "PtPackageLedger_journalEntryId_fkey" FOREIGN KEY ("journalEntryId") REFERENCES "JournalEntry"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TrainingAppointment" ADD CONSTRAINT "TrainingAppointment_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TrainingAppointment" ADD CONSTRAINT "TrainingAppointment_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TrainingAppointment" ADD CONSTRAINT "TrainingAppointment_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TrainingAppointment" ADD CONSTRAINT "TrainingAppointment_trainerUserId_fkey" FOREIGN KEY ("trainerUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TrainingAppointment" ADD CONSTRAINT "TrainingAppointment_packageContractId_fkey" FOREIGN KEY ("packageContractId") REFERENCES "TrainingPackageContract"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReminderRule" ADD CONSTRAINT "ReminderRule_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReminderRule" ADD CONSTRAINT "ReminderRule_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReminderIntent" ADD CONSTRAINT "ReminderIntent_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReminderIntent" ADD CONSTRAINT "ReminderIntent_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReminderIntent" ADD CONSTRAINT "ReminderIntent_ruleId_fkey" FOREIGN KEY ("ruleId") REFERENCES "ReminderRule"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReminderIntent" ADD CONSTRAINT "ReminderIntent_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReminderExecution" ADD CONSTRAINT "ReminderExecution_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReminderExecution" ADD CONSTRAINT "ReminderExecution_intentId_fkey" FOREIGN KEY ("intentId") REFERENCES "ReminderIntent"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Domain Integrity Constraints (Phase 4)
ALTER TABLE "MembershipContract" ADD CONSTRAINT "chk_contract_seat_limit_positive" CHECK ("seatLimit" >= 1);
ALTER TABLE "MembershipFreeze" ADD CONSTRAINT "chk_freeze_date_range" CHECK ("plannedEndDate" >= "startDate");
ALTER TABLE "MembershipExtension" ADD CONSTRAINT "chk_extension_days_positive" CHECK ("daysAdded" > 0);
ALTER TABLE "TrainingPackage" ADD CONSTRAINT "chk_pt_package_positive" CHECK ("totalSessions" > 0 AND "validityDays" > 0 AND "pricePaise" >= 0);
ALTER TABLE "TrainingPackageContract" ADD CONSTRAINT "chk_pt_contract_positive" CHECK ("totalSessions" > 0 AND "expiryDate" >= "startDate");
ALTER TABLE "TrainingAppointment" ADD CONSTRAINT "chk_pt_appt_time_range" CHECK ("scheduledEndAt" > "scheduledStartAt");
ALTER TABLE "TrainerAvailability" ADD CONSTRAINT "chk_trainer_avail_range" CHECK ("dayOfWeek" BETWEEN 0 AND 6 AND "startTimeMinutes" >= 0 AND "endTimeMinutes" <= 1440 AND "endTimeMinutes" > "startTimeMinutes");


