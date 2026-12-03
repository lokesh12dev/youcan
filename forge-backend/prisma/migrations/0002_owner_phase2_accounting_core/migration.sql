-- CreateEnum
CREATE TYPE "AccountType" AS ENUM ('ASSET', 'LIABILITY', 'EQUITY', 'INCOME', 'COGS', 'EXPENSE');

-- CreateEnum
CREATE TYPE "NormalBalance" AS ENUM ('DEBIT', 'CREDIT');

-- CreateEnum
CREATE TYPE "CashFlowCategory" AS ENUM ('OPERATING', 'INVESTING', 'FINANCING', 'NONE');

-- CreateEnum
CREATE TYPE "FiscalPeriodStatus" AS ENUM ('OPEN', 'SOFT_CLOSED', 'LOCKED');

-- CreateEnum
CREATE TYPE "JournalEntryType" AS ENUM ('STANDARD', 'ADJUSTMENT', 'OPENING_BALANCE', 'REVERSAL', 'SYSTEM_POSTING', 'YEAR_END_CLOSE');

-- CreateEnum
CREATE TYPE "JournalStatus" AS ENUM ('DRAFT', 'REVIEW', 'APPROVED', 'POSTED', 'REJECTED');

-- CreateEnum
CREATE TYPE "AccountingDocType" AS ENUM ('JOURNAL_VOUCHER', 'OPENING_BALANCE', 'REVERSAL', 'ADJUSTMENT', 'SYSTEM_POSTING', 'YEAR_END_CLOSE');

-- CreateEnum
CREATE TYPE "OpeningBalanceStatus" AS ENUM ('DRAFT', 'POSTED');

-- CreateEnum
CREATE TYPE "JournalSourceType" AS ENUM ('MANUAL', 'OPENING_BALANCE', 'REVERSAL', 'YEAR_END_CLOSE', 'MEMBERSHIP_INVOICE', 'PAYMENT_RECEIPT', 'REVENUE_RECOGNITION', 'CREDIT_NOTE', 'REFUND', 'PURCHASE_BILL', 'PAYROLL_RUN', 'DEPRECIATION', 'DEMO_SEED');

-- CreateTable
CREATE TABLE "AccountGroup" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "legalEntityId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "accountType" "AccountType" NOT NULL,
    "normalBalance" "NormalBalance" NOT NULL,
    "parentId" TEXT,
    "displayOrder" INTEGER NOT NULL DEFAULT 0,
    "isSystem" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AccountGroup_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Account" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "legalEntityId" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "parentAccountId" TEXT,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "accountType" "AccountType" NOT NULL,
    "subType" TEXT,
    "normalBalance" "NormalBalance" NOT NULL,
    "cashFlowCategory" "CashFlowCategory" NOT NULL DEFAULT 'OPERATING',
    "isGroup" BOOLEAN NOT NULL DEFAULT false,
    "isSystem" BOOLEAN NOT NULL DEFAULT false,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "isCashAccount" BOOLEAN NOT NULL DEFAULT false,
    "isBankAccount" BOOLEAN NOT NULL DEFAULT false,
    "isContra" BOOLEAN NOT NULL DEFAULT false,
    "allowManualPosting" BOOLEAN NOT NULL DEFAULT true,
    "currency" TEXT NOT NULL DEFAULT 'INR',
    "displayOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Account_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FiscalYear" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "legalEntityId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "startDate" DATE NOT NULL,
    "endDate" DATE NOT NULL,
    "isClosed" BOOLEAN NOT NULL DEFAULT false,
    "closedAt" TIMESTAMP(3),
    "closedByUserId" TEXT,
    "closingJournalId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FiscalYear_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FiscalPeriod" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "legalEntityId" TEXT NOT NULL,
    "fiscalYearId" TEXT NOT NULL,
    "periodNumber" INTEGER NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "startDate" DATE NOT NULL,
    "endDate" DATE NOT NULL,
    "status" "FiscalPeriodStatus" NOT NULL DEFAULT 'OPEN',
    "lockedAt" TIMESTAMP(3),
    "lockedByUserId" TEXT,
    "reopenedAt" TIMESTAMP(3),
    "reopenedByUserId" TEXT,
    "lastReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FiscalPeriod_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DocumentSequence" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "legalEntityId" TEXT NOT NULL,
    "fiscalYearId" TEXT NOT NULL,
    "docType" "AccountingDocType" NOT NULL,
    "prefix" TEXT NOT NULL,
    "lastNumber" INTEGER NOT NULL DEFAULT 0,
    "padding" INTEGER NOT NULL DEFAULT 6,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DocumentSequence_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AccountingSettings" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "legalEntityId" TEXT NOT NULL,
    "requireJournalApproval" BOOLEAN NOT NULL DEFAULT true,
    "preventSelfApproval" BOOLEAN NOT NULL DEFAULT true,
    "allowSoftCloseOverride" BOOLEAN NOT NULL DEFAULT false,
    "defaultRetainedEarningsAccountId" TEXT,
    "defaultOpeningOffsetAccountId" TEXT,
    "defaultRoundingAccountId" TEXT,
    "isDemoDatasetPresent" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AccountingSettings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TaxCode" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "legalEntityId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "taxMode" "TaxMode" NOT NULL,
    "rateBps" INTEGER NOT NULL,
    "isIntraStateSplit" BOOLEAN NOT NULL DEFAULT true,
    "cgstRateBps" INTEGER NOT NULL DEFAULT 0,
    "sgstRateBps" INTEGER NOT NULL DEFAULT 0,
    "igstRateBps" INTEGER NOT NULL DEFAULT 0,
    "outputCgstAccountId" TEXT,
    "outputSgstAccountId" TEXT,
    "outputIgstAccountId" TEXT,
    "inputCgstAccountId" TEXT,
    "inputSgstAccountId" TEXT,
    "inputIgstAccountId" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TaxCode_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CostCenter" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "legalEntityId" TEXT NOT NULL,
    "branchId" TEXT,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CostCenter_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PostingRule" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "legalEntityId" TEXT NOT NULL,
    "ruleCode" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "modulePhase" INTEGER NOT NULL,
    "triggerEvent" TEXT NOT NULL,
    "debitAccountCode" TEXT NOT NULL,
    "creditAccountCode" TEXT NOT NULL,
    "taxAccountCodesJson" TEXT,
    "isSystem" BOOLEAN NOT NULL DEFAULT true,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PostingRule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OpeningBalanceBatch" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "legalEntityId" TEXT NOT NULL,
    "fiscalPeriodId" TEXT NOT NULL,
    "asOfDate" DATE NOT NULL,
    "status" "OpeningBalanceStatus" NOT NULL DEFAULT 'DRAFT',
    "journalEntryId" TEXT,
    "notes" TEXT,
    "totalDebitPaise" BIGINT NOT NULL DEFAULT 0,
    "totalCreditPaise" BIGINT NOT NULL DEFAULT 0,
    "linesJson" TEXT NOT NULL,
    "createdByUserId" TEXT NOT NULL,
    "postedByUserId" TEXT,
    "postedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OpeningBalanceBatch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FinancialDocumentReference" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "legalEntityId" TEXT NOT NULL,
    "sourceModule" TEXT NOT NULL,
    "sourceEntityType" TEXT NOT NULL,
    "sourceEntityId" TEXT NOT NULL,
    "documentNumber" TEXT,
    "externalMetadataJson" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FinancialDocumentReference_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "JournalEntry" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "legalEntityId" TEXT NOT NULL,
    "fiscalYearId" TEXT NOT NULL,
    "fiscalPeriodId" TEXT NOT NULL,
    "branchId" TEXT,
    "docReferenceId" TEXT,
    "entryType" "JournalEntryType" NOT NULL DEFAULT 'STANDARD',
    "status" "JournalStatus" NOT NULL DEFAULT 'DRAFT',
    "draftNumber" TEXT NOT NULL,
    "voucherNumber" TEXT,
    "postingDate" DATE NOT NULL,
    "description" TEXT NOT NULL,
    "referenceNumber" TEXT,
    "sourceType" "JournalSourceType" NOT NULL DEFAULT 'MANUAL',
    "sourceDocumentId" TEXT,
    "idempotencyKey" TEXT,
    "isDemoData" BOOLEAN NOT NULL DEFAULT false,
    "totalDebitPaise" BIGINT NOT NULL DEFAULT 0,
    "totalCreditPaise" BIGINT NOT NULL DEFAULT 0,
    "currency" TEXT NOT NULL DEFAULT 'INR',
    "createdByUserId" TEXT NOT NULL,
    "reviewedByUserId" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "approvedByUserId" TEXT,
    "approvedAt" TIMESTAMP(3),
    "postedByUserId" TEXT,
    "postedAt" TIMESTAMP(3),
    "rejectedByUserId" TEXT,
    "rejectedReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "JournalEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "JournalLine" (
    "id" TEXT NOT NULL,
    "journalEntryId" TEXT NOT NULL,
    "lineOrder" INTEGER NOT NULL,
    "accountId" TEXT NOT NULL,
    "branchId" TEXT,
    "costCenterId" TEXT,
    "taxCodeId" TEXT,
    "description" TEXT,
    "debitPaise" BIGINT NOT NULL DEFAULT 0,
    "creditPaise" BIGINT NOT NULL DEFAULT 0,
    "taxableBasePaise" BIGINT,
    "taxPaise" BIGINT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "JournalLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "JournalReversal" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "legalEntityId" TEXT NOT NULL,
    "originalJournalId" TEXT NOT NULL,
    "reversalJournalId" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "reversedByUserId" TEXT NOT NULL,
    "reversedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "JournalReversal_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AccountGroup_legalEntityId_accountType_displayOrder_idx" ON "AccountGroup"("legalEntityId", "accountType", "displayOrder");

-- CreateIndex
CREATE UNIQUE INDEX "AccountGroup_legalEntityId_code_key" ON "AccountGroup"("legalEntityId", "code");

-- CreateIndex
CREATE INDEX "Account_legalEntityId_accountType_isActive_idx" ON "Account"("legalEntityId", "accountType", "isActive");

-- CreateIndex
CREATE INDEX "Account_organizationId_code_idx" ON "Account"("organizationId", "code");

-- CreateIndex
CREATE INDEX "Account_parentAccountId_idx" ON "Account"("parentAccountId");

-- CreateIndex
CREATE UNIQUE INDEX "Account_legalEntityId_code_key" ON "Account"("legalEntityId", "code");

-- CreateIndex
CREATE INDEX "FiscalYear_legalEntityId_startDate_endDate_idx" ON "FiscalYear"("legalEntityId", "startDate", "endDate");

-- CreateIndex
CREATE UNIQUE INDEX "FiscalYear_legalEntityId_code_key" ON "FiscalYear"("legalEntityId", "code");

-- CreateIndex
CREATE INDEX "FiscalPeriod_legalEntityId_startDate_endDate_idx" ON "FiscalPeriod"("legalEntityId", "startDate", "endDate");

-- CreateIndex
CREATE UNIQUE INDEX "FiscalPeriod_legalEntityId_code_key" ON "FiscalPeriod"("legalEntityId", "code");

-- CreateIndex
CREATE UNIQUE INDEX "FiscalPeriod_fiscalYearId_periodNumber_key" ON "FiscalPeriod"("fiscalYearId", "periodNumber");

-- CreateIndex
CREATE UNIQUE INDEX "DocumentSequence_legalEntityId_fiscalYearId_docType_key" ON "DocumentSequence"("legalEntityId", "fiscalYearId", "docType");

-- CreateIndex
CREATE UNIQUE INDEX "AccountingSettings_legalEntityId_key" ON "AccountingSettings"("legalEntityId");

-- CreateIndex
CREATE INDEX "TaxCode_legalEntityId_isActive_idx" ON "TaxCode"("legalEntityId", "isActive");

-- CreateIndex
CREATE UNIQUE INDEX "TaxCode_legalEntityId_code_key" ON "TaxCode"("legalEntityId", "code");

-- CreateIndex
CREATE INDEX "CostCenter_legalEntityId_branchId_idx" ON "CostCenter"("legalEntityId", "branchId");

-- CreateIndex
CREATE UNIQUE INDEX "CostCenter_legalEntityId_code_key" ON "CostCenter"("legalEntityId", "code");

-- CreateIndex
CREATE UNIQUE INDEX "PostingRule_legalEntityId_ruleCode_key" ON "PostingRule"("legalEntityId", "ruleCode");

-- CreateIndex
CREATE UNIQUE INDEX "OpeningBalanceBatch_journalEntryId_key" ON "OpeningBalanceBatch"("journalEntryId");

-- CreateIndex
CREATE INDEX "OpeningBalanceBatch_legalEntityId_status_idx" ON "OpeningBalanceBatch"("legalEntityId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "FinancialDocumentReference_legalEntityId_sourceEntityType_s_key" ON "FinancialDocumentReference"("legalEntityId", "sourceEntityType", "sourceEntityId");

-- CreateIndex
CREATE INDEX "JournalEntry_legalEntityId_status_postingDate_id_idx" ON "JournalEntry"("legalEntityId", "status", "postingDate", "id");

-- CreateIndex
CREATE INDEX "JournalEntry_fiscalPeriodId_status_idx" ON "JournalEntry"("fiscalPeriodId", "status");

-- CreateIndex
CREATE INDEX "JournalEntry_organizationId_legalEntityId_postedAt_idx" ON "JournalEntry"("organizationId", "legalEntityId", "postedAt");

-- CreateIndex
CREATE INDEX "JournalEntry_sourceType_sourceDocumentId_idx" ON "JournalEntry"("sourceType", "sourceDocumentId");

-- CreateIndex
CREATE UNIQUE INDEX "JournalEntry_legalEntityId_voucherNumber_key" ON "JournalEntry"("legalEntityId", "voucherNumber");

-- CreateIndex
CREATE UNIQUE INDEX "JournalEntry_legalEntityId_idempotencyKey_key" ON "JournalEntry"("legalEntityId", "idempotencyKey");

-- CreateIndex
CREATE INDEX "JournalLine_accountId_journalEntryId_idx" ON "JournalLine"("accountId", "journalEntryId");

-- CreateIndex
CREATE INDEX "JournalLine_branchId_accountId_idx" ON "JournalLine"("branchId", "accountId");

-- CreateIndex
CREATE INDEX "JournalLine_journalEntryId_idx" ON "JournalLine"("journalEntryId");

-- CreateIndex
CREATE UNIQUE INDEX "JournalLine_journalEntryId_lineOrder_key" ON "JournalLine"("journalEntryId", "lineOrder");

-- CreateIndex
CREATE UNIQUE INDEX "JournalReversal_originalJournalId_key" ON "JournalReversal"("originalJournalId");

-- CreateIndex
CREATE UNIQUE INDEX "JournalReversal_reversalJournalId_key" ON "JournalReversal"("reversalJournalId");

-- CreateIndex
CREATE INDEX "JournalReversal_legalEntityId_reversedAt_idx" ON "JournalReversal"("legalEntityId", "reversedAt");

-- AddForeignKey
ALTER TABLE "AccountGroup" ADD CONSTRAINT "AccountGroup_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AccountGroup" ADD CONSTRAINT "AccountGroup_legalEntityId_fkey" FOREIGN KEY ("legalEntityId") REFERENCES "LegalEntity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AccountGroup" ADD CONSTRAINT "AccountGroup_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "AccountGroup"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Account" ADD CONSTRAINT "Account_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Account" ADD CONSTRAINT "Account_legalEntityId_fkey" FOREIGN KEY ("legalEntityId") REFERENCES "LegalEntity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Account" ADD CONSTRAINT "Account_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "AccountGroup"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Account" ADD CONSTRAINT "Account_parentAccountId_fkey" FOREIGN KEY ("parentAccountId") REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FiscalYear" ADD CONSTRAINT "FiscalYear_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FiscalYear" ADD CONSTRAINT "FiscalYear_legalEntityId_fkey" FOREIGN KEY ("legalEntityId") REFERENCES "LegalEntity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FiscalPeriod" ADD CONSTRAINT "FiscalPeriod_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FiscalPeriod" ADD CONSTRAINT "FiscalPeriod_legalEntityId_fkey" FOREIGN KEY ("legalEntityId") REFERENCES "LegalEntity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FiscalPeriod" ADD CONSTRAINT "FiscalPeriod_fiscalYearId_fkey" FOREIGN KEY ("fiscalYearId") REFERENCES "FiscalYear"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DocumentSequence" ADD CONSTRAINT "DocumentSequence_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DocumentSequence" ADD CONSTRAINT "DocumentSequence_legalEntityId_fkey" FOREIGN KEY ("legalEntityId") REFERENCES "LegalEntity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DocumentSequence" ADD CONSTRAINT "DocumentSequence_fiscalYearId_fkey" FOREIGN KEY ("fiscalYearId") REFERENCES "FiscalYear"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AccountingSettings" ADD CONSTRAINT "AccountingSettings_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AccountingSettings" ADD CONSTRAINT "AccountingSettings_legalEntityId_fkey" FOREIGN KEY ("legalEntityId") REFERENCES "LegalEntity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TaxCode" ADD CONSTRAINT "TaxCode_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TaxCode" ADD CONSTRAINT "TaxCode_legalEntityId_fkey" FOREIGN KEY ("legalEntityId") REFERENCES "LegalEntity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CostCenter" ADD CONSTRAINT "CostCenter_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CostCenter" ADD CONSTRAINT "CostCenter_legalEntityId_fkey" FOREIGN KEY ("legalEntityId") REFERENCES "LegalEntity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CostCenter" ADD CONSTRAINT "CostCenter_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PostingRule" ADD CONSTRAINT "PostingRule_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PostingRule" ADD CONSTRAINT "PostingRule_legalEntityId_fkey" FOREIGN KEY ("legalEntityId") REFERENCES "LegalEntity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OpeningBalanceBatch" ADD CONSTRAINT "OpeningBalanceBatch_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OpeningBalanceBatch" ADD CONSTRAINT "OpeningBalanceBatch_legalEntityId_fkey" FOREIGN KEY ("legalEntityId") REFERENCES "LegalEntity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OpeningBalanceBatch" ADD CONSTRAINT "OpeningBalanceBatch_fiscalPeriodId_fkey" FOREIGN KEY ("fiscalPeriodId") REFERENCES "FiscalPeriod"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OpeningBalanceBatch" ADD CONSTRAINT "OpeningBalanceBatch_journalEntryId_fkey" FOREIGN KEY ("journalEntryId") REFERENCES "JournalEntry"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OpeningBalanceBatch" ADD CONSTRAINT "OpeningBalanceBatch_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OpeningBalanceBatch" ADD CONSTRAINT "OpeningBalanceBatch_postedByUserId_fkey" FOREIGN KEY ("postedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinancialDocumentReference" ADD CONSTRAINT "FinancialDocumentReference_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinancialDocumentReference" ADD CONSTRAINT "FinancialDocumentReference_legalEntityId_fkey" FOREIGN KEY ("legalEntityId") REFERENCES "LegalEntity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JournalEntry" ADD CONSTRAINT "JournalEntry_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JournalEntry" ADD CONSTRAINT "JournalEntry_legalEntityId_fkey" FOREIGN KEY ("legalEntityId") REFERENCES "LegalEntity"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JournalEntry" ADD CONSTRAINT "JournalEntry_fiscalYearId_fkey" FOREIGN KEY ("fiscalYearId") REFERENCES "FiscalYear"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JournalEntry" ADD CONSTRAINT "JournalEntry_fiscalPeriodId_fkey" FOREIGN KEY ("fiscalPeriodId") REFERENCES "FiscalPeriod"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JournalEntry" ADD CONSTRAINT "JournalEntry_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JournalEntry" ADD CONSTRAINT "JournalEntry_docReferenceId_fkey" FOREIGN KEY ("docReferenceId") REFERENCES "FinancialDocumentReference"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JournalEntry" ADD CONSTRAINT "JournalEntry_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JournalEntry" ADD CONSTRAINT "JournalEntry_reviewedByUserId_fkey" FOREIGN KEY ("reviewedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JournalEntry" ADD CONSTRAINT "JournalEntry_approvedByUserId_fkey" FOREIGN KEY ("approvedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JournalEntry" ADD CONSTRAINT "JournalEntry_postedByUserId_fkey" FOREIGN KEY ("postedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JournalLine" ADD CONSTRAINT "JournalLine_journalEntryId_fkey" FOREIGN KEY ("journalEntryId") REFERENCES "JournalEntry"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JournalLine" ADD CONSTRAINT "JournalLine_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JournalLine" ADD CONSTRAINT "JournalLine_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JournalLine" ADD CONSTRAINT "JournalLine_costCenterId_fkey" FOREIGN KEY ("costCenterId") REFERENCES "CostCenter"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JournalLine" ADD CONSTRAINT "JournalLine_taxCodeId_fkey" FOREIGN KEY ("taxCodeId") REFERENCES "TaxCode"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JournalReversal" ADD CONSTRAINT "JournalReversal_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JournalReversal" ADD CONSTRAINT "JournalReversal_legalEntityId_fkey" FOREIGN KEY ("legalEntityId") REFERENCES "LegalEntity"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JournalReversal" ADD CONSTRAINT "JournalReversal_originalJournalId_fkey" FOREIGN KEY ("originalJournalId") REFERENCES "JournalEntry"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JournalReversal" ADD CONSTRAINT "JournalReversal_reversalJournalId_fkey" FOREIGN KEY ("reversalJournalId") REFERENCES "JournalEntry"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JournalReversal" ADD CONSTRAINT "JournalReversal_reversedByUserId_fkey" FOREIGN KEY ("reversedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ============================================================================
-- OWNER PHASE 2 — POSTGRESQL PERFORMANCE INDEXES, CHECK CONSTRAINTS & TRIGGERS
-- ============================================================================

-- Covering and partial indexes for high-volume (100k+ line) ledger reporting
CREATE INDEX "JournalLine_accountId_entry_cover_idx"
  ON "JournalLine" ("accountId", "journalEntryId")
  INCLUDE ("debitPaise", "creditPaise", "branchId");

CREATE INDEX "JournalEntry_posted_entity_date_idx"
  ON "JournalEntry" ("legalEntityId", "postingDate", "postedAt")
  WHERE status = 'POSTED';

-- Line-level monetary invariant check constraints
ALTER TABLE "JournalLine"
  ADD CONSTRAINT "chk_journal_line_non_negative" CHECK ("debitPaise" >= 0 AND "creditPaise" >= 0),
  ADD CONSTRAINT "chk_journal_line_single_side" CHECK (NOT ("debitPaise" > 0 AND "creditPaise" > 0)),
  ADD CONSTRAINT "chk_journal_line_non_zero" CHECK ("debitPaise" > 0 OR "creditPaise" > 0);

-- Entry-level non-negative totals check
ALTER TABLE "JournalEntry"
  ADD CONSTRAINT "chk_journal_entry_non_negative_totals" CHECK ("totalDebitPaise" >= 0 AND "totalCreditPaise" >= 0);

-- Immutability Guard 1: Prevent UPDATE or DELETE on already-POSTED JournalEntry rows
CREATE OR REPLACE FUNCTION fn_guard_posted_journal_entry()
RETURNS TRIGGER AS $$
BEGIN
  IF OLD.status = 'POSTED' THEN
    RAISE EXCEPTION 'Posted JournalEntry (%) is immutable and cannot be modified or deleted. Post a reversal instead.', OLD.id;
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_guard_posted_journal_entry
  BEFORE UPDATE OR DELETE ON "JournalEntry"
  FOR EACH ROW
  EXECUTE FUNCTION fn_guard_posted_journal_entry();

-- Immutability Guard 2: Prevent INSERT, UPDATE, or DELETE on JournalLine of a POSTED entry
CREATE OR REPLACE FUNCTION fn_guard_posted_journal_line()
RETURNS TRIGGER AS $$
DECLARE
  v_entry_id TEXT;
  v_status "JournalStatus";
BEGIN
  v_entry_id := COALESCE(NEW."journalEntryId", OLD."journalEntryId");
  SELECT status INTO v_status FROM "JournalEntry" WHERE id = v_entry_id;
  IF v_status = 'POSTED' THEN
    RAISE EXCEPTION 'JournalLine (%) cannot be inserted, modified, or deleted once JournalEntry (%) is POSTED.', COALESCE(NEW.id, OLD.id), v_entry_id;
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_guard_posted_journal_line
  BEFORE INSERT OR UPDATE OR DELETE ON "JournalLine"
  FOR EACH ROW
  EXECUTE FUNCTION fn_guard_posted_journal_line();

-- Deferred Commit Constraint Trigger: Guarantees balanced lines, active accounts,
-- matching LegalEntity & Branch ownership, and open/non-locked FiscalPeriod on COMMIT
CREATE OR REPLACE FUNCTION fn_verify_posted_journal_commit()
RETURNS TRIGGER AS $$
DECLARE
  v_line_count INTEGER;
  v_sum_debit BIGINT;
  v_sum_credit BIGINT;
  v_invalid_account_count INTEGER;
  v_disallowed_manual_count INTEGER;
  v_invalid_branch_count INTEGER;
  v_period_status "FiscalPeriodStatus";
  v_period_entity TEXT;
  v_period_start DATE;
  v_period_end DATE;
BEGIN
  IF NEW.status <> 'POSTED' THEN
    RETURN NULL;
  END IF;

  SELECT COUNT(*)::int, COALESCE(SUM("debitPaise"), 0)::bigint, COALESCE(SUM("creditPaise"), 0)::bigint
  INTO v_line_count, v_sum_debit, v_sum_credit
  FROM "JournalLine"
  WHERE "journalEntryId" = NEW.id;

  IF v_line_count < 2 THEN
    RAISE EXCEPTION 'Posted JournalEntry (%) must have at least 2 lines (found %).', NEW.id, v_line_count;
  END IF;

  IF v_sum_debit <= 0 OR v_sum_debit <> v_sum_credit THEN
    RAISE EXCEPTION 'Posted JournalEntry (%) is unbalanced at commit: debit=%, credit=%.', NEW.id, v_sum_debit, v_sum_credit;
  END IF;

  IF NEW."totalDebitPaise" <> v_sum_debit OR NEW."totalCreditPaise" <> v_sum_credit THEN
    RAISE EXCEPTION 'Posted JournalEntry (%) header totals (% / %) do not match line sums (% / %).', NEW.id, NEW."totalDebitPaise", NEW."totalCreditPaise", v_sum_debit, v_sum_credit;
  END IF;

  SELECT COUNT(*)::int INTO v_invalid_account_count
  FROM "JournalLine" jl
  JOIN "Account" a ON a.id = jl."accountId"
  WHERE jl."journalEntryId" = NEW.id
    AND (a."legalEntityId" <> NEW."legalEntityId" OR a."isActive" = false OR a."isGroup" = true);

  IF v_invalid_account_count > 0 THEN
    RAISE EXCEPTION 'Posted JournalEntry (%) references inactive, group, or cross-entity accounts.', NEW.id;
  END IF;

  IF NEW."sourceType" = 'MANUAL' THEN
    SELECT COUNT(*)::int INTO v_disallowed_manual_count
    FROM "JournalLine" jl
    JOIN "Account" a ON a.id = jl."accountId"
    WHERE jl."journalEntryId" = NEW.id
      AND a."allowManualPosting" = false;

    IF v_disallowed_manual_count > 0 THEN
      RAISE EXCEPTION 'Posted manual JournalEntry (%) targets an account that disallows manual posting.', NEW.id;
    END IF;
  END IF;

  SELECT COUNT(*)::int INTO v_invalid_branch_count
  FROM "JournalLine" jl
  JOIN "Branch" b ON b.id = jl."branchId"
  WHERE jl."journalEntryId" = NEW.id
    AND jl."branchId" IS NOT NULL
    AND b."legalEntityId" <> NEW."legalEntityId";

  IF v_invalid_branch_count > 0 THEN
    RAISE EXCEPTION 'Posted JournalEntry (%) references a branch belonging to a different LegalEntity.', NEW.id;
  END IF;

  SELECT status, "legalEntityId", "startDate", "endDate"
  INTO v_period_status, v_period_entity, v_period_start, v_period_end
  FROM "FiscalPeriod"
  WHERE id = NEW."fiscalPeriodId";

  IF v_period_status IS NULL OR v_period_entity <> NEW."legalEntityId" THEN
    RAISE EXCEPTION 'Posted JournalEntry (%) references invalid FiscalPeriod (%).', NEW.id, NEW."fiscalPeriodId";
  END IF;

  IF v_period_status = 'LOCKED' THEN
    RAISE EXCEPTION 'Cannot post JournalEntry (%) into LOCKED FiscalPeriod (%).', NEW.id, NEW."fiscalPeriodId";
  END IF;

  IF NEW."postingDate" < v_period_start OR NEW."postingDate" > v_period_end THEN
    RAISE EXCEPTION 'JournalEntry (%) postingDate (%) falls outside FiscalPeriod (%) [% .. %].', NEW.id, NEW."postingDate", NEW."fiscalPeriodId", v_period_start, v_period_end;
  END IF;

  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE CONSTRAINT TRIGGER trg_verify_posted_journal_commit
  AFTER INSERT OR UPDATE ON "JournalEntry"
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW
  EXECUTE FUNCTION fn_verify_posted_journal_commit();

