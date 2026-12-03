-- CreateEnum
CREATE TYPE "FinancialAccountKind" AS ENUM ('CURRENT', 'SAVINGS', 'CASH_COUNTER', 'PETTY_CASH', 'UPI_CLEARING', 'CARD_CLEARING', 'GATEWAY_CLEARING');

-- CreateEnum
CREATE TYPE "CashTransferStatus" AS ENUM ('POSTED', 'REVERSED');

-- CreateEnum
CREATE TYPE "BankMatchType" AS ENUM ('EXACT', 'ONE_TO_MANY', 'MANY_TO_ONE', 'PARTIAL', 'MANUAL');

-- CreateEnum
CREATE TYPE "BankMatchStatus" AS ENUM ('ACTIVE', 'UNMATCHED');

-- CreateEnum
CREATE TYPE "CustomerStatus" AS ENUM ('ACTIVE', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "PreferredContactChannel" AS ENUM ('NONE', 'SMS', 'WHATSAPP', 'EMAIL');

-- CreateEnum
CREATE TYPE "MembershipPlanKind" AS ENUM ('DAY_PASS', 'MONTHLY', 'QUARTERLY', 'HALF_YEARLY', 'ANNUAL', 'CUSTOM', 'PT_PACKAGE', 'GROUP_CLASS');

-- CreateEnum
CREATE TYPE "RevenueRecognitionPolicy" AS ENUM ('IMMEDIATE', 'MONTHLY_PRORATED', 'DAILY_PRORATED');

-- CreateEnum
CREATE TYPE "MembershipContractStatus" AS ENUM ('DRAFT', 'PENDING_PAYMENT', 'ACTIVE', 'EXPIRED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "InvoiceType" AS ENUM ('MEMBERSHIP', 'PERSONAL_TRAINING', 'GROUP_CLASS', 'REGISTRATION', 'CUSTOM_SERVICE');

-- CreateEnum
CREATE TYPE "InvoiceStatus" AS ENUM ('DRAFT', 'APPROVED', 'POSTED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "InvoicePaymentStatus" AS ENUM ('UNPAID', 'PARTIALLY_PAID', 'PAID', 'VOID');

-- CreateEnum
CREATE TYPE "PaymentMethodType" AS ENUM ('CASH', 'UPI', 'BANK_TRANSFER', 'CARD', 'CHEQUE', 'OTHER');

-- CreateEnum
CREATE TYPE "PaymentLifecycleStatus" AS ENUM ('PENDING', 'VERIFIED', 'POSTED', 'FAILED', 'REVERSED');

-- CreateEnum
CREATE TYPE "PaymentVerificationStatus" AS ENUM ('UNVERIFIED', 'VERIFIED', 'FAILED');

-- CreateEnum
CREATE TYPE "ExpenseStatus" AS ENUM ('DRAFT', 'SUBMITTED', 'APPROVED', 'POSTED', 'REJECTED', 'REVERSED');

-- CreateEnum
CREATE TYPE "ExpenseCategoryClass" AS ENUM ('OPERATING', 'DIRECT_COGS', 'CAPITAL_BLOCKED', 'LOAN_BLOCKED', 'STOCK_BLOCKED');

-- CreateEnum
CREATE TYPE "LoanMethod" AS ENUM ('FIXED_FLAT', 'REDUCING_BALANCE', 'MANUAL');

-- CreateEnum
CREATE TYPE "LoanStatus" AS ENUM ('ACTIVE', 'CLOSED', 'DEFAULTED');

-- CreateEnum
CREATE TYPE "BudgetPeriodType" AS ENUM ('MONTHLY', 'QUARTERLY', 'ANNUAL');

-- CreateEnum
CREATE TYPE "CreditNoteStatus" AS ENUM ('DRAFT', 'APPROVED', 'POSTED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "RefundStatus" AS ENUM ('DRAFT', 'APPROVED', 'POSTED', 'FAILED');

-- CreateEnum
CREATE TYPE "PaymentProviderKind" AS ENUM ('MOCK', 'RAZORPAY_SANDBOX');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "JournalSourceType" ADD VALUE 'BANK_TRANSFER';
ALTER TYPE "JournalSourceType" ADD VALUE 'EXPENSE_POST';
ALTER TYPE "JournalSourceType" ADD VALUE 'LOAN_DISBURSEMENT';
ALTER TYPE "JournalSourceType" ADD VALUE 'LOAN_REPAYMENT';
ALTER TYPE "JournalSourceType" ADD VALUE 'PAYABLE_SETTLEMENT';
ALTER TYPE "JournalSourceType" ADD VALUE 'PAYMENT_ALLOCATION';

-- DropIndex
DROP INDEX "JournalLine_accountId_entry_cover_idx";

-- CreateTable
CREATE TABLE "OperationalSequence" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "legalEntityId" TEXT NOT NULL,
    "seqKey" TEXT NOT NULL,
    "prefix" TEXT NOT NULL,
    "lastNumber" INTEGER NOT NULL DEFAULT 0,
    "padding" INTEGER NOT NULL DEFAULT 6,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OperationalSequence_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FinancialAttachment" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "legalEntityId" TEXT,
    "storageKey" TEXT NOT NULL,
    "originalFileName" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "sha256Hex" TEXT NOT NULL,
    "ocrSuggestionJson" TEXT,
    "uploadedByUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FinancialAttachment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BankAccountProfile" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "legalEntityId" TEXT NOT NULL,
    "branchId" TEXT,
    "accountId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "bankName" TEXT,
    "maskedAccountNumber" TEXT,
    "ifscCode" TEXT,
    "upiId" TEXT,
    "upiPayeeName" TEXT,
    "kind" "FinancialAccountKind" NOT NULL DEFAULT 'CURRENT',
    "currency" TEXT NOT NULL DEFAULT 'INR',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "isDefaultForReceipts" BOOLEAN NOT NULL DEFAULT false,
    "lastReconciledDate" DATE,
    "lastReconciledBalancePaise" BIGINT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BankAccountProfile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CashTransfer" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "legalEntityId" TEXT NOT NULL,
    "transferNumber" TEXT NOT NULL,
    "fromAccountId" TEXT NOT NULL,
    "toAccountId" TEXT NOT NULL,
    "amountPaise" BIGINT NOT NULL,
    "transferDate" DATE NOT NULL,
    "referenceNumber" TEXT,
    "notes" TEXT,
    "status" "CashTransferStatus" NOT NULL DEFAULT 'POSTED',
    "idempotencyKey" TEXT NOT NULL,
    "journalEntryId" TEXT,
    "reversalJournalId" TEXT,
    "createdByUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CashTransfer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BankStatementImportBatch" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "legalEntityId" TEXT NOT NULL,
    "financialAccountId" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "fileSha256" TEXT NOT NULL,
    "dateFormat" TEXT NOT NULL DEFAULT 'YYYY-MM-DD',
    "columnMappingJson" TEXT NOT NULL,
    "rawCsvContent" TEXT NOT NULL,
    "importedCount" INTEGER NOT NULL DEFAULT 0,
    "duplicateSkippedCount" INTEGER NOT NULL DEFAULT 0,
    "invalidSkippedCount" INTEGER NOT NULL DEFAULT 0,
    "openingStatementBalancePaise" BIGINT,
    "closingStatementBalancePaise" BIGINT,
    "importedByUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BankStatementImportBatch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BankStatementLine" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "legalEntityId" TEXT NOT NULL,
    "importBatchId" TEXT NOT NULL,
    "financialAccountId" TEXT NOT NULL,
    "rowNumber" INTEGER NOT NULL,
    "txnDate" DATE NOT NULL,
    "valueDate" DATE,
    "description" TEXT NOT NULL,
    "referenceNumber" TEXT,
    "debitPaise" BIGINT NOT NULL DEFAULT 0,
    "creditPaise" BIGINT NOT NULL DEFAULT 0,
    "signedAmountPaise" BIGINT NOT NULL,
    "runningBalancePaise" BIGINT,
    "dedupKey" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BankStatementLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BankReconciliation" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "legalEntityId" TEXT NOT NULL,
    "financialAccountId" TEXT NOT NULL,
    "statementStartDate" DATE NOT NULL,
    "statementEndDate" DATE NOT NULL,
    "statementClosingBalancePaise" BIGINT NOT NULL,
    "ledgerClosingBalancePaise" BIGINT NOT NULL,
    "differencePaise" BIGINT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'IN_PROGRESS',
    "finalizedByUserId" TEXT,
    "finalizedAt" TIMESTAMP(3),
    "createdByUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BankReconciliation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReconciliationMatch" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "legalEntityId" TEXT NOT NULL,
    "financialAccountId" TEXT NOT NULL,
    "reconciliationId" TEXT,
    "statementLineId" TEXT NOT NULL,
    "journalLineId" TEXT NOT NULL,
    "matchedAmountPaise" BIGINT NOT NULL,
    "matchType" "BankMatchType" NOT NULL DEFAULT 'EXACT',
    "matchReason" TEXT,
    "status" "BankMatchStatus" NOT NULL DEFAULT 'ACTIVE',
    "matchedByUserId" TEXT NOT NULL,
    "matchedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "unmatchedByUserId" TEXT,
    "unmatchedAt" TIMESTAMP(3),
    "unmatchReason" TEXT,

    CONSTRAINT "ReconciliationMatch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Customer" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "homeBranchId" TEXT,
    "customerCode" TEXT NOT NULL,
    "fullName" TEXT NOT NULL,
    "phone" TEXT,
    "normalizedPhone" TEXT,
    "email" TEXT,
    "photoAttachmentId" TEXT,
    "joiningDate" DATE NOT NULL,
    "membershipInterest" TEXT,
    "assignedTrainerUserId" TEXT,
    "preferredContact" "PreferredContactChannel" NOT NULL DEFAULT 'NONE',
    "communicationConsent" BOOLEAN NOT NULL DEFAULT false,
    "notes" TEXT,
    "status" "CustomerStatus" NOT NULL DEFAULT 'ACTIVE',
    "linkedUserId" TEXT,
    "createdByUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Customer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CustomerCommitment" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "invoiceId" TEXT,
    "assignedEmployeeId" TEXT,
    "promisedDate" DATE NOT NULL,
    "promisedAmountPaise" BIGINT NOT NULL,
    "note" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "createdByUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CustomerCommitment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MembershipPlan" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "legalEntityId" TEXT NOT NULL,
    "branchId" TEXT,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "planKind" "MembershipPlanKind" NOT NULL,
    "durationDays" INTEGER NOT NULL,
    "durationMonths" INTEGER,
    "pricePaise" BIGINT NOT NULL,
    "registrationFeePaise" BIGINT NOT NULL DEFAULT 0,
    "currency" TEXT NOT NULL DEFAULT 'INR',
    "taxCodeId" TEXT,
    "taxMode" "TaxMode" NOT NULL DEFAULT 'NONE',
    "recognitionPolicy" "RevenueRecognitionPolicy" NOT NULL DEFAULT 'MONTHLY_PRORATED',
    "allowPartialActivation" BOOLEAN NOT NULL DEFAULT false,
    "description" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MembershipPlan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MembershipContract" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "legalEntityId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "planId" TEXT NOT NULL,
    "contractNumber" TEXT NOT NULL,
    "planNameSnapshot" TEXT NOT NULL,
    "planKindSnapshot" "MembershipPlanKind" NOT NULL,
    "priceSnapshotPaise" BIGINT NOT NULL,
    "registrationFeeSnapshotPaise" BIGINT NOT NULL DEFAULT 0,
    "recognitionPolicySnapshot" "RevenueRecognitionPolicy" NOT NULL,
    "allowPartialActivationSnapshot" BOOLEAN NOT NULL DEFAULT false,
    "startDate" DATE NOT NULL,
    "endDate" DATE NOT NULL,
    "status" "MembershipContractStatus" NOT NULL DEFAULT 'PENDING_PAYMENT',
    "paymentStatusSnapshot" "InvoicePaymentStatus" NOT NULL DEFAULT 'UNPAID',
    "linkedGymMembershipId" TEXT,
    "createdByUserId" TEXT NOT NULL,
    "cancelledAt" TIMESTAMP(3),
    "cancellationReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MembershipContract_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Invoice" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "legalEntityId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "membershipContractId" TEXT,
    "invoiceType" "InvoiceType" NOT NULL DEFAULT 'MEMBERSHIP',
    "draftNumber" TEXT NOT NULL,
    "invoiceNumber" TEXT,
    "status" "InvoiceStatus" NOT NULL DEFAULT 'DRAFT',
    "paymentStatus" "InvoicePaymentStatus" NOT NULL DEFAULT 'UNPAID',
    "issueDate" DATE NOT NULL,
    "serviceStartDate" DATE,
    "serviceEndDate" DATE,
    "dueDate" DATE NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'INR',
    "subtotalPaise" BIGINT NOT NULL,
    "discountPaise" BIGINT NOT NULL DEFAULT 0,
    "taxTotalPaise" BIGINT NOT NULL DEFAULT 0,
    "grandTotalPaise" BIGINT NOT NULL,
    "paidPaise" BIGINT NOT NULL DEFAULT 0,
    "creditedPaise" BIGINT NOT NULL DEFAULT 0,
    "outstandingPaise" BIGINT NOT NULL,
    "notes" TEXT,
    "paymentTerms" TEXT,
    "upiUriSnapshot" TEXT,
    "idempotencyKey" TEXT,
    "journalEntryId" TEXT,
    "reversalJournalId" TEXT,
    "createdByUserId" TEXT NOT NULL,
    "approvedByUserId" TEXT,
    "postedByUserId" TEXT,
    "postedAt" TIMESTAMP(3),
    "cancelledAt" TIMESTAMP(3),
    "cancellationReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Invoice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InvoiceLine" (
    "id" TEXT NOT NULL,
    "invoiceId" TEXT NOT NULL,
    "lineOrder" INTEGER NOT NULL,
    "description" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "deferRevenue" BOOLEAN NOT NULL DEFAULT false,
    "deferralMonths" INTEGER,
    "quantity" DECIMAL(18,4) NOT NULL DEFAULT 1,
    "unitPricePaise" BIGINT NOT NULL,
    "discountPaise" BIGINT NOT NULL DEFAULT 0,
    "taxCodeId" TEXT,
    "taxMode" "TaxMode" NOT NULL DEFAULT 'NONE',
    "taxableBasePaise" BIGINT NOT NULL,
    "cgstPaise" BIGINT NOT NULL DEFAULT 0,
    "sgstPaise" BIGINT NOT NULL DEFAULT 0,
    "igstPaise" BIGINT NOT NULL DEFAULT 0,
    "taxPaise" BIGINT NOT NULL DEFAULT 0,
    "lineTotalPaise" BIGINT NOT NULL,

    CONSTRAINT "InvoiceLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RevenueRecognitionSchedule" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "legalEntityId" TEXT NOT NULL,
    "invoiceId" TEXT NOT NULL,
    "invoiceLineId" TEXT,
    "startDate" DATE NOT NULL,
    "endDate" DATE NOT NULL,
    "method" "RevenueRecognitionPolicy" NOT NULL DEFAULT 'MONTHLY_PRORATED',
    "totalRecognizablePaise" BIGINT NOT NULL,
    "recognizedPaise" BIGINT NOT NULL DEFAULT 0,
    "remainingDeferredPaise" BIGINT NOT NULL,
    "deferredAccountId" TEXT NOT NULL,
    "revenueAccountId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RevenueRecognitionSchedule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RevenueRecognitionInstallment" (
    "id" TEXT NOT NULL,
    "scheduleId" TEXT NOT NULL,
    "periodNumber" INTEGER NOT NULL,
    "recognitionDate" DATE NOT NULL,
    "amountPaise" BIGINT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "journalEntryId" TEXT,
    "recognizedAt" TIMESTAMP(3),

    CONSTRAINT "RevenueRecognitionInstallment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Payment" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "legalEntityId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "financialAccountId" TEXT NOT NULL,
    "paymentNumber" TEXT,
    "status" "PaymentLifecycleStatus" NOT NULL DEFAULT 'PENDING',
    "paymentMethod" "PaymentMethodType" NOT NULL,
    "paymentDate" DATE NOT NULL,
    "amountPaise" BIGINT NOT NULL,
    "allocatedPaise" BIGINT NOT NULL DEFAULT 0,
    "refundedPaise" BIGINT NOT NULL DEFAULT 0,
    "unallocatedAdvancePaise" BIGINT NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'INR',
    "transactionReference" TEXT,
    "verificationStatus" "PaymentVerificationStatus" NOT NULL DEFAULT 'UNVERIFIED',
    "verificationMethod" TEXT,
    "verifiedByUserId" TEXT,
    "verifiedAt" TIMESTAMP(3),
    "notes" TEXT,
    "attachmentId" TEXT,
    "upiRequestUri" TEXT,
    "idempotencyKey" TEXT,
    "journalEntryId" TEXT,
    "reversalJournalId" TEXT,
    "createdByUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Payment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaymentAllocation" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "legalEntityId" TEXT NOT NULL,
    "paymentId" TEXT NOT NULL,
    "invoiceId" TEXT NOT NULL,
    "amountPaise" BIGINT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "journalEntryId" TEXT,
    "allocatedByUserId" TEXT NOT NULL,
    "allocatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PaymentAllocation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaymentReceipt" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "legalEntityId" TEXT NOT NULL,
    "paymentId" TEXT NOT NULL,
    "receiptNumber" TEXT NOT NULL,
    "issuedDate" DATE NOT NULL,
    "amountPaise" BIGINT NOT NULL,
    "issuedByUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PaymentReceipt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaymentProviderConfig" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "legalEntityId" TEXT NOT NULL,
    "provider" "PaymentProviderKind" NOT NULL DEFAULT 'MOCK',
    "mode" TEXT NOT NULL DEFAULT 'SANDBOX_DISABLED',
    "liveEnabled" BOOLEAN NOT NULL DEFAULT false,
    "defaultUpiId" TEXT,
    "defaultPayeeName" TEXT,
    "merchantKeyId" TEXT,
    "webhookSecretHash" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PaymentProviderConfig_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaymentProviderEvent" (
    "id" TEXT NOT NULL,
    "configId" TEXT NOT NULL,
    "providerEventId" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "payloadJson" TEXT NOT NULL,
    "signatureValid" BOOLEAN NOT NULL,
    "processed" BOOLEAN NOT NULL DEFAULT false,
    "paymentId" TEXT,
    "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PaymentProviderEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CreditNote" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "legalEntityId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "invoiceId" TEXT,
    "creditNoteNumber" TEXT,
    "status" "CreditNoteStatus" NOT NULL DEFAULT 'DRAFT',
    "issueDate" DATE NOT NULL,
    "reason" TEXT NOT NULL,
    "subtotalReversalPaise" BIGINT NOT NULL,
    "taxReversalPaise" BIGINT NOT NULL DEFAULT 0,
    "totalAmountPaise" BIGINT NOT NULL,
    "appliedPaise" BIGINT NOT NULL DEFAULT 0,
    "refundedPaise" BIGINT NOT NULL DEFAULT 0,
    "adjustsDeferredRevenuePaise" BIGINT NOT NULL DEFAULT 0,
    "adjustsRecognizedRevenuePaise" BIGINT NOT NULL DEFAULT 0,
    "idempotencyKey" TEXT,
    "journalEntryId" TEXT,
    "createdByUserId" TEXT NOT NULL,
    "approvedByUserId" TEXT,
    "postedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CreditNote_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CreditNoteAllocation" (
    "id" TEXT NOT NULL,
    "creditNoteId" TEXT NOT NULL,
    "invoiceId" TEXT NOT NULL,
    "amountPaise" BIGINT NOT NULL,
    "allocatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CreditNoteAllocation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Refund" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "legalEntityId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "paymentId" TEXT,
    "creditNoteId" TEXT,
    "financialAccountId" TEXT NOT NULL,
    "refundNumber" TEXT,
    "status" "RefundStatus" NOT NULL DEFAULT 'DRAFT',
    "refundDate" DATE NOT NULL,
    "amountPaise" BIGINT NOT NULL,
    "method" "PaymentMethodType" NOT NULL,
    "referenceNumber" TEXT,
    "reason" TEXT NOT NULL,
    "idempotencyKey" TEXT,
    "journalEntryId" TEXT,
    "createdByUserId" TEXT NOT NULL,
    "approvedByUserId" TEXT,
    "postedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Refund_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SupplierContact" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "legalEntityId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "phone" TEXT,
    "email" TEXT,
    "gstin" TEXT,
    "notes" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SupplierContact_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ExpenseCategory" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "legalEntityId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "classification" "ExpenseCategoryClass" NOT NULL DEFAULT 'OPERATING',
    "isFixed" BOOLEAN NOT NULL DEFAULT false,
    "defaultAccountId" TEXT NOT NULL,
    "isSystem" BOOLEAN NOT NULL DEFAULT true,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ExpenseCategory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Expense" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "legalEntityId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "categoryId" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "supplierId" TEXT,
    "payeeName" TEXT NOT NULL,
    "expenseNumber" TEXT,
    "draftNumber" TEXT NOT NULL,
    "status" "ExpenseStatus" NOT NULL DEFAULT 'DRAFT',
    "isPaid" BOOLEAN NOT NULL DEFAULT true,
    "financialAccountId" TEXT,
    "paymentMethod" "PaymentMethodType",
    "expenseDate" DATE NOT NULL,
    "postingDate" DATE NOT NULL,
    "dueDate" DATE,
    "description" TEXT NOT NULL,
    "subtotalPaise" BIGINT NOT NULL,
    "taxCodeId" TEXT,
    "taxMode" "TaxMode" NOT NULL DEFAULT 'NONE',
    "taxPaise" BIGINT NOT NULL DEFAULT 0,
    "totalAmountPaise" BIGINT NOT NULL,
    "attachmentId" TEXT,
    "notes" TEXT,
    "recurringTemplateId" TEXT,
    "idempotencyKey" TEXT,
    "journalEntryId" TEXT,
    "reversalJournalId" TEXT,
    "createdByUserId" TEXT NOT NULL,
    "approvedByUserId" TEXT,
    "postedByUserId" TEXT,
    "postedAt" TIMESTAMP(3),
    "rejectedReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Expense_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RecurringExpenseTemplate" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "legalEntityId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "categoryId" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "supplierId" TEXT,
    "payeeName" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "amountPaise" BIGINT NOT NULL,
    "frequency" TEXT NOT NULL DEFAULT 'MONTHLY',
    "nextDueDate" DATE NOT NULL,
    "isPaidByDefault" BOOLEAN NOT NULL DEFAULT false,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdByUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RecurringExpenseTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PayableDocument" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "legalEntityId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "supplierId" TEXT,
    "expenseId" TEXT,
    "vendorName" TEXT NOT NULL,
    "vendorType" TEXT NOT NULL DEFAULT 'VENDOR',
    "documentNumber" TEXT NOT NULL,
    "issueDate" DATE NOT NULL,
    "dueDate" DATE NOT NULL,
    "totalPaise" BIGINT NOT NULL,
    "paidPaise" BIGINT NOT NULL DEFAULT 0,
    "outstandingPaise" BIGINT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'UNPAID',
    "attachmentId" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PayableDocument_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PayableSettlement" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "legalEntityId" TEXT NOT NULL,
    "payableId" TEXT NOT NULL,
    "financialAccountId" TEXT NOT NULL,
    "settlementNumber" TEXT NOT NULL,
    "paymentDate" DATE NOT NULL,
    "amountPaise" BIGINT NOT NULL,
    "method" "PaymentMethodType" NOT NULL,
    "referenceNumber" TEXT,
    "notes" TEXT,
    "idempotencyKey" TEXT,
    "journalEntryId" TEXT,
    "createdByUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PayableSettlement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Loan" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "legalEntityId" TEXT NOT NULL,
    "branchId" TEXT,
    "disbursementAccountId" TEXT NOT NULL,
    "loanNumber" TEXT NOT NULL,
    "lenderName" TEXT NOT NULL,
    "purpose" TEXT,
    "method" "LoanMethod" NOT NULL DEFAULT 'REDUCING_BALANCE',
    "repaymentFrequency" TEXT NOT NULL DEFAULT 'MONTHLY',
    "principalPaise" BIGINT NOT NULL,
    "interestRateBps" INTEGER NOT NULL DEFAULT 0,
    "termMonths" INTEGER NOT NULL DEFAULT 12,
    "startDate" DATE NOT NULL,
    "principalPaidPaise" BIGINT NOT NULL DEFAULT 0,
    "interestPaidPaise" BIGINT NOT NULL DEFAULT 0,
    "outstandingPrincipalPaise" BIGINT NOT NULL,
    "status" "LoanStatus" NOT NULL DEFAULT 'ACTIVE',
    "idempotencyKey" TEXT,
    "disbursementJournalId" TEXT,
    "createdByUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Loan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LoanInstallment" (
    "id" TEXT NOT NULL,
    "loanId" TEXT NOT NULL,
    "installmentNumber" INTEGER NOT NULL,
    "dueDate" DATE NOT NULL,
    "principalDuePaise" BIGINT NOT NULL,
    "interestDuePaise" BIGINT NOT NULL,
    "principalPaidPaise" BIGINT NOT NULL DEFAULT 0,
    "interestPaidPaise" BIGINT NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'PENDING',

    CONSTRAINT "LoanInstallment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LoanRepayment" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "legalEntityId" TEXT NOT NULL,
    "loanId" TEXT NOT NULL,
    "installmentId" TEXT,
    "financialAccountId" TEXT NOT NULL,
    "repaymentNumber" TEXT NOT NULL,
    "paymentDate" DATE NOT NULL,
    "principalPaise" BIGINT NOT NULL,
    "interestPaise" BIGINT NOT NULL DEFAULT 0,
    "feesPaise" BIGINT NOT NULL DEFAULT 0,
    "totalPaise" BIGINT NOT NULL,
    "method" "PaymentMethodType" NOT NULL DEFAULT 'BANK_TRANSFER',
    "referenceNumber" TEXT,
    "notes" TEXT,
    "idempotencyKey" TEXT,
    "journalEntryId" TEXT,
    "createdByUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LoanRepayment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Budget" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "legalEntityId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "periodType" "BudgetPeriodType" NOT NULL DEFAULT 'MONTHLY',
    "startDate" DATE NOT NULL,
    "endDate" DATE NOT NULL,
    "notes" TEXT,
    "createdByUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Budget_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BudgetLine" (
    "id" TEXT NOT NULL,
    "budgetId" TEXT NOT NULL,
    "categoryId" TEXT,
    "accountId" TEXT,
    "branchId" TEXT,
    "budgetAmountPaise" BIGINT NOT NULL,

    CONSTRAINT "BudgetLine_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "OperationalSequence_legalEntityId_seqKey_key" ON "OperationalSequence"("legalEntityId", "seqKey");

-- CreateIndex
CREATE UNIQUE INDEX "FinancialAttachment_storageKey_key" ON "FinancialAttachment"("storageKey");

-- CreateIndex
CREATE INDEX "FinancialAttachment_organizationId_createdAt_idx" ON "FinancialAttachment"("organizationId", "createdAt");

-- CreateIndex
CREATE INDEX "BankAccountProfile_legalEntityId_kind_isActive_idx" ON "BankAccountProfile"("legalEntityId", "kind", "isActive");

-- CreateIndex
CREATE INDEX "BankAccountProfile_organizationId_accountId_idx" ON "BankAccountProfile"("organizationId", "accountId");

-- CreateIndex
CREATE UNIQUE INDEX "CashTransfer_journalEntryId_key" ON "CashTransfer"("journalEntryId");

-- CreateIndex
CREATE INDEX "CashTransfer_legalEntityId_transferDate_idx" ON "CashTransfer"("legalEntityId", "transferDate");

-- CreateIndex
CREATE UNIQUE INDEX "CashTransfer_legalEntityId_transferNumber_key" ON "CashTransfer"("legalEntityId", "transferNumber");

-- CreateIndex
CREATE UNIQUE INDEX "CashTransfer_legalEntityId_idempotencyKey_key" ON "CashTransfer"("legalEntityId", "idempotencyKey");

-- CreateIndex
CREATE INDEX "BankStatementImportBatch_financialAccountId_fileSha256_idx" ON "BankStatementImportBatch"("financialAccountId", "fileSha256");

-- CreateIndex
CREATE INDEX "BankStatementLine_financialAccountId_txnDate_idx" ON "BankStatementLine"("financialAccountId", "txnDate");

-- CreateIndex
CREATE UNIQUE INDEX "BankStatementLine_financialAccountId_dedupKey_key" ON "BankStatementLine"("financialAccountId", "dedupKey");

-- CreateIndex
CREATE INDEX "BankReconciliation_financialAccountId_statementEndDate_idx" ON "BankReconciliation"("financialAccountId", "statementEndDate");

-- CreateIndex
CREATE INDEX "ReconciliationMatch_statementLineId_status_idx" ON "ReconciliationMatch"("statementLineId", "status");

-- CreateIndex
CREATE INDEX "ReconciliationMatch_journalLineId_status_idx" ON "ReconciliationMatch"("journalLineId", "status");

-- CreateIndex
CREATE INDEX "ReconciliationMatch_financialAccountId_status_idx" ON "ReconciliationMatch"("financialAccountId", "status");

-- CreateIndex
CREATE INDEX "Customer_organizationId_normalizedPhone_idx" ON "Customer"("organizationId", "normalizedPhone");

-- CreateIndex
CREATE INDEX "Customer_organizationId_status_fullName_idx" ON "Customer"("organizationId", "status", "fullName");

-- CreateIndex
CREATE INDEX "Customer_homeBranchId_idx" ON "Customer"("homeBranchId");

-- CreateIndex
CREATE UNIQUE INDEX "Customer_organizationId_customerCode_key" ON "Customer"("organizationId", "customerCode");

-- CreateIndex
CREATE UNIQUE INDEX "Customer_organizationId_linkedUserId_key" ON "Customer"("organizationId", "linkedUserId");

-- CreateIndex
CREATE INDEX "CustomerCommitment_organizationId_customerId_promisedDate_idx" ON "CustomerCommitment"("organizationId", "customerId", "promisedDate");

-- CreateIndex
CREATE INDEX "MembershipPlan_organizationId_isActive_idx" ON "MembershipPlan"("organizationId", "isActive");

-- CreateIndex
CREATE UNIQUE INDEX "MembershipPlan_legalEntityId_code_key" ON "MembershipPlan"("legalEntityId", "code");

-- CreateIndex
CREATE INDEX "MembershipContract_customerId_status_idx" ON "MembershipContract"("customerId", "status");

-- CreateIndex
CREATE INDEX "MembershipContract_branchId_status_endDate_idx" ON "MembershipContract"("branchId", "status", "endDate");

-- CreateIndex
CREATE UNIQUE INDEX "MembershipContract_legalEntityId_contractNumber_key" ON "MembershipContract"("legalEntityId", "contractNumber");

-- CreateIndex
CREATE UNIQUE INDEX "Invoice_journalEntryId_key" ON "Invoice"("journalEntryId");

-- CreateIndex
CREATE INDEX "Invoice_legalEntityId_status_paymentStatus_dueDate_idx" ON "Invoice"("legalEntityId", "status", "paymentStatus", "dueDate");

-- CreateIndex
CREATE INDEX "Invoice_customerId_issueDate_idx" ON "Invoice"("customerId", "issueDate");

-- CreateIndex
CREATE INDEX "Invoice_branchId_issueDate_idx" ON "Invoice"("branchId", "issueDate");

-- CreateIndex
CREATE UNIQUE INDEX "Invoice_legalEntityId_invoiceNumber_key" ON "Invoice"("legalEntityId", "invoiceNumber");

-- CreateIndex
CREATE UNIQUE INDEX "Invoice_legalEntityId_idempotencyKey_key" ON "Invoice"("legalEntityId", "idempotencyKey");

-- CreateIndex
CREATE UNIQUE INDEX "InvoiceLine_invoiceId_lineOrder_key" ON "InvoiceLine"("invoiceId", "lineOrder");

-- CreateIndex
CREATE INDEX "RevenueRecognitionSchedule_legalEntityId_status_idx" ON "RevenueRecognitionSchedule"("legalEntityId", "status");

-- CreateIndex
CREATE INDEX "RevenueRecognitionSchedule_invoiceId_idx" ON "RevenueRecognitionSchedule"("invoiceId");

-- CreateIndex
CREATE INDEX "RevenueRecognitionInstallment_recognitionDate_status_idx" ON "RevenueRecognitionInstallment"("recognitionDate", "status");

-- CreateIndex
CREATE UNIQUE INDEX "RevenueRecognitionInstallment_scheduleId_periodNumber_key" ON "RevenueRecognitionInstallment"("scheduleId", "periodNumber");

-- CreateIndex
CREATE UNIQUE INDEX "Payment_journalEntryId_key" ON "Payment"("journalEntryId");

-- CreateIndex
CREATE INDEX "Payment_legalEntityId_status_paymentDate_idx" ON "Payment"("legalEntityId", "status", "paymentDate");

-- CreateIndex
CREATE INDEX "Payment_customerId_paymentDate_idx" ON "Payment"("customerId", "paymentDate");

-- CreateIndex
CREATE INDEX "Payment_legalEntityId_transactionReference_idx" ON "Payment"("legalEntityId", "transactionReference");

-- CreateIndex
CREATE UNIQUE INDEX "Payment_legalEntityId_paymentNumber_key" ON "Payment"("legalEntityId", "paymentNumber");

-- CreateIndex
CREATE UNIQUE INDEX "Payment_legalEntityId_idempotencyKey_key" ON "Payment"("legalEntityId", "idempotencyKey");

-- CreateIndex
CREATE INDEX "PaymentAllocation_paymentId_status_idx" ON "PaymentAllocation"("paymentId", "status");

-- CreateIndex
CREATE INDEX "PaymentAllocation_invoiceId_status_idx" ON "PaymentAllocation"("invoiceId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "PaymentReceipt_paymentId_key" ON "PaymentReceipt"("paymentId");

-- CreateIndex
CREATE UNIQUE INDEX "PaymentReceipt_legalEntityId_receiptNumber_key" ON "PaymentReceipt"("legalEntityId", "receiptNumber");

-- CreateIndex
CREATE UNIQUE INDEX "PaymentProviderConfig_legalEntityId_provider_key" ON "PaymentProviderConfig"("legalEntityId", "provider");

-- CreateIndex
CREATE UNIQUE INDEX "PaymentProviderEvent_configId_providerEventId_key" ON "PaymentProviderEvent"("configId", "providerEventId");

-- CreateIndex
CREATE UNIQUE INDEX "CreditNote_journalEntryId_key" ON "CreditNote"("journalEntryId");

-- CreateIndex
CREATE INDEX "CreditNote_customerId_status_idx" ON "CreditNote"("customerId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "CreditNote_legalEntityId_creditNoteNumber_key" ON "CreditNote"("legalEntityId", "creditNoteNumber");

-- CreateIndex
CREATE UNIQUE INDEX "CreditNote_legalEntityId_idempotencyKey_key" ON "CreditNote"("legalEntityId", "idempotencyKey");

-- CreateIndex
CREATE UNIQUE INDEX "Refund_journalEntryId_key" ON "Refund"("journalEntryId");

-- CreateIndex
CREATE INDEX "Refund_customerId_refundDate_idx" ON "Refund"("customerId", "refundDate");

-- CreateIndex
CREATE UNIQUE INDEX "Refund_legalEntityId_refundNumber_key" ON "Refund"("legalEntityId", "refundNumber");

-- CreateIndex
CREATE UNIQUE INDEX "Refund_legalEntityId_idempotencyKey_key" ON "Refund"("legalEntityId", "idempotencyKey");

-- CreateIndex
CREATE INDEX "SupplierContact_legalEntityId_isActive_name_idx" ON "SupplierContact"("legalEntityId", "isActive", "name");

-- CreateIndex
CREATE UNIQUE INDEX "ExpenseCategory_legalEntityId_code_key" ON "ExpenseCategory"("legalEntityId", "code");

-- CreateIndex
CREATE UNIQUE INDEX "Expense_journalEntryId_key" ON "Expense"("journalEntryId");

-- CreateIndex
CREATE INDEX "Expense_legalEntityId_status_postingDate_idx" ON "Expense"("legalEntityId", "status", "postingDate");

-- CreateIndex
CREATE INDEX "Expense_branchId_postingDate_idx" ON "Expense"("branchId", "postingDate");

-- CreateIndex
CREATE UNIQUE INDEX "Expense_legalEntityId_expenseNumber_key" ON "Expense"("legalEntityId", "expenseNumber");

-- CreateIndex
CREATE UNIQUE INDEX "Expense_legalEntityId_idempotencyKey_key" ON "Expense"("legalEntityId", "idempotencyKey");

-- CreateIndex
CREATE INDEX "RecurringExpenseTemplate_legalEntityId_isActive_nextDueDate_idx" ON "RecurringExpenseTemplate"("legalEntityId", "isActive", "nextDueDate");

-- CreateIndex
CREATE UNIQUE INDEX "PayableDocument_expenseId_key" ON "PayableDocument"("expenseId");

-- CreateIndex
CREATE INDEX "PayableDocument_legalEntityId_status_dueDate_idx" ON "PayableDocument"("legalEntityId", "status", "dueDate");

-- CreateIndex
CREATE UNIQUE INDEX "PayableDocument_legalEntityId_documentNumber_key" ON "PayableDocument"("legalEntityId", "documentNumber");

-- CreateIndex
CREATE UNIQUE INDEX "PayableSettlement_journalEntryId_key" ON "PayableSettlement"("journalEntryId");

-- CreateIndex
CREATE UNIQUE INDEX "PayableSettlement_legalEntityId_settlementNumber_key" ON "PayableSettlement"("legalEntityId", "settlementNumber");

-- CreateIndex
CREATE UNIQUE INDEX "PayableSettlement_legalEntityId_idempotencyKey_key" ON "PayableSettlement"("legalEntityId", "idempotencyKey");

-- CreateIndex
CREATE UNIQUE INDEX "Loan_disbursementJournalId_key" ON "Loan"("disbursementJournalId");

-- CreateIndex
CREATE INDEX "Loan_legalEntityId_status_idx" ON "Loan"("legalEntityId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "Loan_legalEntityId_loanNumber_key" ON "Loan"("legalEntityId", "loanNumber");

-- CreateIndex
CREATE UNIQUE INDEX "Loan_legalEntityId_idempotencyKey_key" ON "Loan"("legalEntityId", "idempotencyKey");

-- CreateIndex
CREATE INDEX "LoanInstallment_dueDate_status_idx" ON "LoanInstallment"("dueDate", "status");

-- CreateIndex
CREATE UNIQUE INDEX "LoanInstallment_loanId_installmentNumber_key" ON "LoanInstallment"("loanId", "installmentNumber");

-- CreateIndex
CREATE UNIQUE INDEX "LoanRepayment_journalEntryId_key" ON "LoanRepayment"("journalEntryId");

-- CreateIndex
CREATE UNIQUE INDEX "LoanRepayment_legalEntityId_repaymentNumber_key" ON "LoanRepayment"("legalEntityId", "repaymentNumber");

-- CreateIndex
CREATE UNIQUE INDEX "LoanRepayment_legalEntityId_idempotencyKey_key" ON "LoanRepayment"("legalEntityId", "idempotencyKey");

-- CreateIndex
CREATE INDEX "Budget_legalEntityId_startDate_endDate_idx" ON "Budget"("legalEntityId", "startDate", "endDate");

-- CreateIndex
CREATE INDEX "BudgetLine_budgetId_idx" ON "BudgetLine"("budgetId");

-- AddForeignKey
ALTER TABLE "OperationalSequence" ADD CONSTRAINT "OperationalSequence_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OperationalSequence" ADD CONSTRAINT "OperationalSequence_legalEntityId_fkey" FOREIGN KEY ("legalEntityId") REFERENCES "LegalEntity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinancialAttachment" ADD CONSTRAINT "FinancialAttachment_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinancialAttachment" ADD CONSTRAINT "FinancialAttachment_legalEntityId_fkey" FOREIGN KEY ("legalEntityId") REFERENCES "LegalEntity"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinancialAttachment" ADD CONSTRAINT "FinancialAttachment_uploadedByUserId_fkey" FOREIGN KEY ("uploadedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BankAccountProfile" ADD CONSTRAINT "BankAccountProfile_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BankAccountProfile" ADD CONSTRAINT "BankAccountProfile_legalEntityId_fkey" FOREIGN KEY ("legalEntityId") REFERENCES "LegalEntity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BankAccountProfile" ADD CONSTRAINT "BankAccountProfile_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BankAccountProfile" ADD CONSTRAINT "BankAccountProfile_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CashTransfer" ADD CONSTRAINT "CashTransfer_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CashTransfer" ADD CONSTRAINT "CashTransfer_legalEntityId_fkey" FOREIGN KEY ("legalEntityId") REFERENCES "LegalEntity"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CashTransfer" ADD CONSTRAINT "CashTransfer_fromAccountId_fkey" FOREIGN KEY ("fromAccountId") REFERENCES "BankAccountProfile"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CashTransfer" ADD CONSTRAINT "CashTransfer_toAccountId_fkey" FOREIGN KEY ("toAccountId") REFERENCES "BankAccountProfile"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CashTransfer" ADD CONSTRAINT "CashTransfer_journalEntryId_fkey" FOREIGN KEY ("journalEntryId") REFERENCES "JournalEntry"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BankStatementImportBatch" ADD CONSTRAINT "BankStatementImportBatch_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BankStatementImportBatch" ADD CONSTRAINT "BankStatementImportBatch_legalEntityId_fkey" FOREIGN KEY ("legalEntityId") REFERENCES "LegalEntity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BankStatementImportBatch" ADD CONSTRAINT "BankStatementImportBatch_financialAccountId_fkey" FOREIGN KEY ("financialAccountId") REFERENCES "BankAccountProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BankStatementLine" ADD CONSTRAINT "BankStatementLine_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BankStatementLine" ADD CONSTRAINT "BankStatementLine_legalEntityId_fkey" FOREIGN KEY ("legalEntityId") REFERENCES "LegalEntity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BankStatementLine" ADD CONSTRAINT "BankStatementLine_importBatchId_fkey" FOREIGN KEY ("importBatchId") REFERENCES "BankStatementImportBatch"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BankStatementLine" ADD CONSTRAINT "BankStatementLine_financialAccountId_fkey" FOREIGN KEY ("financialAccountId") REFERENCES "BankAccountProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BankReconciliation" ADD CONSTRAINT "BankReconciliation_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BankReconciliation" ADD CONSTRAINT "BankReconciliation_legalEntityId_fkey" FOREIGN KEY ("legalEntityId") REFERENCES "LegalEntity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BankReconciliation" ADD CONSTRAINT "BankReconciliation_financialAccountId_fkey" FOREIGN KEY ("financialAccountId") REFERENCES "BankAccountProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReconciliationMatch" ADD CONSTRAINT "ReconciliationMatch_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReconciliationMatch" ADD CONSTRAINT "ReconciliationMatch_legalEntityId_fkey" FOREIGN KEY ("legalEntityId") REFERENCES "LegalEntity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReconciliationMatch" ADD CONSTRAINT "ReconciliationMatch_financialAccountId_fkey" FOREIGN KEY ("financialAccountId") REFERENCES "BankAccountProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReconciliationMatch" ADD CONSTRAINT "ReconciliationMatch_reconciliationId_fkey" FOREIGN KEY ("reconciliationId") REFERENCES "BankReconciliation"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReconciliationMatch" ADD CONSTRAINT "ReconciliationMatch_statementLineId_fkey" FOREIGN KEY ("statementLineId") REFERENCES "BankStatementLine"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReconciliationMatch" ADD CONSTRAINT "ReconciliationMatch_journalLineId_fkey" FOREIGN KEY ("journalLineId") REFERENCES "JournalLine"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Customer" ADD CONSTRAINT "Customer_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Customer" ADD CONSTRAINT "Customer_homeBranchId_fkey" FOREIGN KEY ("homeBranchId") REFERENCES "Branch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Customer" ADD CONSTRAINT "Customer_photoAttachmentId_fkey" FOREIGN KEY ("photoAttachmentId") REFERENCES "FinancialAttachment"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Customer" ADD CONSTRAINT "Customer_assignedTrainerUserId_fkey" FOREIGN KEY ("assignedTrainerUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Customer" ADD CONSTRAINT "Customer_linkedUserId_fkey" FOREIGN KEY ("linkedUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Customer" ADD CONSTRAINT "Customer_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CustomerCommitment" ADD CONSTRAINT "CustomerCommitment_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CustomerCommitment" ADD CONSTRAINT "CustomerCommitment_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CustomerCommitment" ADD CONSTRAINT "CustomerCommitment_assignedEmployeeId_fkey" FOREIGN KEY ("assignedEmployeeId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MembershipPlan" ADD CONSTRAINT "MembershipPlan_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MembershipPlan" ADD CONSTRAINT "MembershipPlan_legalEntityId_fkey" FOREIGN KEY ("legalEntityId") REFERENCES "LegalEntity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MembershipPlan" ADD CONSTRAINT "MembershipPlan_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MembershipPlan" ADD CONSTRAINT "MembershipPlan_taxCodeId_fkey" FOREIGN KEY ("taxCodeId") REFERENCES "TaxCode"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MembershipContract" ADD CONSTRAINT "MembershipContract_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MembershipContract" ADD CONSTRAINT "MembershipContract_legalEntityId_fkey" FOREIGN KEY ("legalEntityId") REFERENCES "LegalEntity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MembershipContract" ADD CONSTRAINT "MembershipContract_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MembershipContract" ADD CONSTRAINT "MembershipContract_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MembershipContract" ADD CONSTRAINT "MembershipContract_planId_fkey" FOREIGN KEY ("planId") REFERENCES "MembershipPlan"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MembershipContract" ADD CONSTRAINT "MembershipContract_linkedGymMembershipId_fkey" FOREIGN KEY ("linkedGymMembershipId") REFERENCES "GymMembership"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_legalEntityId_fkey" FOREIGN KEY ("legalEntityId") REFERENCES "LegalEntity"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_membershipContractId_fkey" FOREIGN KEY ("membershipContractId") REFERENCES "MembershipContract"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_journalEntryId_fkey" FOREIGN KEY ("journalEntryId") REFERENCES "JournalEntry"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InvoiceLine" ADD CONSTRAINT "InvoiceLine_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InvoiceLine" ADD CONSTRAINT "InvoiceLine_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InvoiceLine" ADD CONSTRAINT "InvoiceLine_taxCodeId_fkey" FOREIGN KEY ("taxCodeId") REFERENCES "TaxCode"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RevenueRecognitionSchedule" ADD CONSTRAINT "RevenueRecognitionSchedule_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RevenueRecognitionSchedule" ADD CONSTRAINT "RevenueRecognitionSchedule_legalEntityId_fkey" FOREIGN KEY ("legalEntityId") REFERENCES "LegalEntity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RevenueRecognitionSchedule" ADD CONSTRAINT "RevenueRecognitionSchedule_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RevenueRecognitionSchedule" ADD CONSTRAINT "RevenueRecognitionSchedule_invoiceLineId_fkey" FOREIGN KEY ("invoiceLineId") REFERENCES "InvoiceLine"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RevenueRecognitionSchedule" ADD CONSTRAINT "RevenueRecognitionSchedule_deferredAccountId_fkey" FOREIGN KEY ("deferredAccountId") REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RevenueRecognitionSchedule" ADD CONSTRAINT "RevenueRecognitionSchedule_revenueAccountId_fkey" FOREIGN KEY ("revenueAccountId") REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RevenueRecognitionInstallment" ADD CONSTRAINT "RevenueRecognitionInstallment_scheduleId_fkey" FOREIGN KEY ("scheduleId") REFERENCES "RevenueRecognitionSchedule"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RevenueRecognitionInstallment" ADD CONSTRAINT "RevenueRecognitionInstallment_journalEntryId_fkey" FOREIGN KEY ("journalEntryId") REFERENCES "JournalEntry"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_legalEntityId_fkey" FOREIGN KEY ("legalEntityId") REFERENCES "LegalEntity"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_financialAccountId_fkey" FOREIGN KEY ("financialAccountId") REFERENCES "BankAccountProfile"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_attachmentId_fkey" FOREIGN KEY ("attachmentId") REFERENCES "FinancialAttachment"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_journalEntryId_fkey" FOREIGN KEY ("journalEntryId") REFERENCES "JournalEntry"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentAllocation" ADD CONSTRAINT "PaymentAllocation_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentAllocation" ADD CONSTRAINT "PaymentAllocation_legalEntityId_fkey" FOREIGN KEY ("legalEntityId") REFERENCES "LegalEntity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentAllocation" ADD CONSTRAINT "PaymentAllocation_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "Payment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentAllocation" ADD CONSTRAINT "PaymentAllocation_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentAllocation" ADD CONSTRAINT "PaymentAllocation_journalEntryId_fkey" FOREIGN KEY ("journalEntryId") REFERENCES "JournalEntry"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentReceipt" ADD CONSTRAINT "PaymentReceipt_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentReceipt" ADD CONSTRAINT "PaymentReceipt_legalEntityId_fkey" FOREIGN KEY ("legalEntityId") REFERENCES "LegalEntity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentReceipt" ADD CONSTRAINT "PaymentReceipt_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "Payment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentProviderConfig" ADD CONSTRAINT "PaymentProviderConfig_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentProviderConfig" ADD CONSTRAINT "PaymentProviderConfig_legalEntityId_fkey" FOREIGN KEY ("legalEntityId") REFERENCES "LegalEntity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentProviderEvent" ADD CONSTRAINT "PaymentProviderEvent_configId_fkey" FOREIGN KEY ("configId") REFERENCES "PaymentProviderConfig"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CreditNote" ADD CONSTRAINT "CreditNote_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CreditNote" ADD CONSTRAINT "CreditNote_legalEntityId_fkey" FOREIGN KEY ("legalEntityId") REFERENCES "LegalEntity"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CreditNote" ADD CONSTRAINT "CreditNote_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CreditNote" ADD CONSTRAINT "CreditNote_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CreditNote" ADD CONSTRAINT "CreditNote_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CreditNote" ADD CONSTRAINT "CreditNote_journalEntryId_fkey" FOREIGN KEY ("journalEntryId") REFERENCES "JournalEntry"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CreditNoteAllocation" ADD CONSTRAINT "CreditNoteAllocation_creditNoteId_fkey" FOREIGN KEY ("creditNoteId") REFERENCES "CreditNote"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CreditNoteAllocation" ADD CONSTRAINT "CreditNoteAllocation_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Refund" ADD CONSTRAINT "Refund_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Refund" ADD CONSTRAINT "Refund_legalEntityId_fkey" FOREIGN KEY ("legalEntityId") REFERENCES "LegalEntity"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Refund" ADD CONSTRAINT "Refund_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Refund" ADD CONSTRAINT "Refund_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Refund" ADD CONSTRAINT "Refund_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "Payment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Refund" ADD CONSTRAINT "Refund_creditNoteId_fkey" FOREIGN KEY ("creditNoteId") REFERENCES "CreditNote"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Refund" ADD CONSTRAINT "Refund_financialAccountId_fkey" FOREIGN KEY ("financialAccountId") REFERENCES "BankAccountProfile"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Refund" ADD CONSTRAINT "Refund_journalEntryId_fkey" FOREIGN KEY ("journalEntryId") REFERENCES "JournalEntry"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupplierContact" ADD CONSTRAINT "SupplierContact_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupplierContact" ADD CONSTRAINT "SupplierContact_legalEntityId_fkey" FOREIGN KEY ("legalEntityId") REFERENCES "LegalEntity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExpenseCategory" ADD CONSTRAINT "ExpenseCategory_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExpenseCategory" ADD CONSTRAINT "ExpenseCategory_legalEntityId_fkey" FOREIGN KEY ("legalEntityId") REFERENCES "LegalEntity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExpenseCategory" ADD CONSTRAINT "ExpenseCategory_defaultAccountId_fkey" FOREIGN KEY ("defaultAccountId") REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Expense" ADD CONSTRAINT "Expense_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Expense" ADD CONSTRAINT "Expense_legalEntityId_fkey" FOREIGN KEY ("legalEntityId") REFERENCES "LegalEntity"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Expense" ADD CONSTRAINT "Expense_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Expense" ADD CONSTRAINT "Expense_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "ExpenseCategory"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Expense" ADD CONSTRAINT "Expense_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Expense" ADD CONSTRAINT "Expense_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "SupplierContact"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Expense" ADD CONSTRAINT "Expense_financialAccountId_fkey" FOREIGN KEY ("financialAccountId") REFERENCES "BankAccountProfile"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Expense" ADD CONSTRAINT "Expense_taxCodeId_fkey" FOREIGN KEY ("taxCodeId") REFERENCES "TaxCode"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Expense" ADD CONSTRAINT "Expense_attachmentId_fkey" FOREIGN KEY ("attachmentId") REFERENCES "FinancialAttachment"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Expense" ADD CONSTRAINT "Expense_recurringTemplateId_fkey" FOREIGN KEY ("recurringTemplateId") REFERENCES "RecurringExpenseTemplate"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Expense" ADD CONSTRAINT "Expense_journalEntryId_fkey" FOREIGN KEY ("journalEntryId") REFERENCES "JournalEntry"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecurringExpenseTemplate" ADD CONSTRAINT "RecurringExpenseTemplate_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecurringExpenseTemplate" ADD CONSTRAINT "RecurringExpenseTemplate_legalEntityId_fkey" FOREIGN KEY ("legalEntityId") REFERENCES "LegalEntity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecurringExpenseTemplate" ADD CONSTRAINT "RecurringExpenseTemplate_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecurringExpenseTemplate" ADD CONSTRAINT "RecurringExpenseTemplate_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "ExpenseCategory"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecurringExpenseTemplate" ADD CONSTRAINT "RecurringExpenseTemplate_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecurringExpenseTemplate" ADD CONSTRAINT "RecurringExpenseTemplate_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "SupplierContact"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PayableDocument" ADD CONSTRAINT "PayableDocument_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PayableDocument" ADD CONSTRAINT "PayableDocument_legalEntityId_fkey" FOREIGN KEY ("legalEntityId") REFERENCES "LegalEntity"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PayableDocument" ADD CONSTRAINT "PayableDocument_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PayableDocument" ADD CONSTRAINT "PayableDocument_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "SupplierContact"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PayableDocument" ADD CONSTRAINT "PayableDocument_expenseId_fkey" FOREIGN KEY ("expenseId") REFERENCES "Expense"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PayableDocument" ADD CONSTRAINT "PayableDocument_attachmentId_fkey" FOREIGN KEY ("attachmentId") REFERENCES "FinancialAttachment"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PayableSettlement" ADD CONSTRAINT "PayableSettlement_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PayableSettlement" ADD CONSTRAINT "PayableSettlement_legalEntityId_fkey" FOREIGN KEY ("legalEntityId") REFERENCES "LegalEntity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PayableSettlement" ADD CONSTRAINT "PayableSettlement_payableId_fkey" FOREIGN KEY ("payableId") REFERENCES "PayableDocument"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PayableSettlement" ADD CONSTRAINT "PayableSettlement_financialAccountId_fkey" FOREIGN KEY ("financialAccountId") REFERENCES "BankAccountProfile"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PayableSettlement" ADD CONSTRAINT "PayableSettlement_journalEntryId_fkey" FOREIGN KEY ("journalEntryId") REFERENCES "JournalEntry"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Loan" ADD CONSTRAINT "Loan_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Loan" ADD CONSTRAINT "Loan_legalEntityId_fkey" FOREIGN KEY ("legalEntityId") REFERENCES "LegalEntity"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Loan" ADD CONSTRAINT "Loan_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Loan" ADD CONSTRAINT "Loan_disbursementAccountId_fkey" FOREIGN KEY ("disbursementAccountId") REFERENCES "BankAccountProfile"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Loan" ADD CONSTRAINT "Loan_disbursementJournalId_fkey" FOREIGN KEY ("disbursementJournalId") REFERENCES "JournalEntry"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LoanInstallment" ADD CONSTRAINT "LoanInstallment_loanId_fkey" FOREIGN KEY ("loanId") REFERENCES "Loan"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LoanRepayment" ADD CONSTRAINT "LoanRepayment_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LoanRepayment" ADD CONSTRAINT "LoanRepayment_legalEntityId_fkey" FOREIGN KEY ("legalEntityId") REFERENCES "LegalEntity"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LoanRepayment" ADD CONSTRAINT "LoanRepayment_loanId_fkey" FOREIGN KEY ("loanId") REFERENCES "Loan"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LoanRepayment" ADD CONSTRAINT "LoanRepayment_installmentId_fkey" FOREIGN KEY ("installmentId") REFERENCES "LoanInstallment"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LoanRepayment" ADD CONSTRAINT "LoanRepayment_financialAccountId_fkey" FOREIGN KEY ("financialAccountId") REFERENCES "BankAccountProfile"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LoanRepayment" ADD CONSTRAINT "LoanRepayment_journalEntryId_fkey" FOREIGN KEY ("journalEntryId") REFERENCES "JournalEntry"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Budget" ADD CONSTRAINT "Budget_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Budget" ADD CONSTRAINT "Budget_legalEntityId_fkey" FOREIGN KEY ("legalEntityId") REFERENCES "LegalEntity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BudgetLine" ADD CONSTRAINT "BudgetLine_budgetId_fkey" FOREIGN KEY ("budgetId") REFERENCES "Budget"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BudgetLine" ADD CONSTRAINT "BudgetLine_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "ExpenseCategory"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BudgetLine" ADD CONSTRAINT "BudgetLine_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BudgetLine" ADD CONSTRAINT "BudgetLine_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- ============================================================================
-- PHASE 3 POSTGRESQL CONSERVATION & INVARIANT CHECK CONSTRAINTS
-- ============================================================================

ALTER TABLE "CashTransfer"
  ADD CONSTRAINT "chk_cash_transfer_positive" CHECK ("amountPaise" > 0),
  ADD CONSTRAINT "chk_cash_transfer_distinct_accounts" CHECK ("fromAccountId" <> "toAccountId");

ALTER TABLE "BankStatementLine"
  ADD CONSTRAINT "chk_bank_stmt_non_negative" CHECK ("debitPaise" >= 0 AND "creditPaise" >= 0),
  ADD CONSTRAINT "chk_bank_stmt_single_side" CHECK (NOT ("debitPaise" > 0 AND "creditPaise" > 0)),
  ADD CONSTRAINT "chk_bank_stmt_non_zero" CHECK ("debitPaise" > 0 OR "creditPaise" > 0);

ALTER TABLE "ReconciliationMatch"
  ADD CONSTRAINT "chk_recon_match_positive" CHECK ("matchedAmountPaise" > 0);

ALTER TABLE "Invoice"
  ADD CONSTRAINT "chk_invoice_non_negative" CHECK (
    "subtotalPaise" >= 0 AND "discountPaise" >= 0 AND "taxTotalPaise" >= 0 AND
    "grandTotalPaise" >= 0 AND "paidPaise" >= 0 AND "creditedPaise" >= 0 AND "outstandingPaise" >= 0
  ),
  ADD CONSTRAINT "chk_invoice_balance_conservation" CHECK (
    status = 'CANCELLED' OR ("paidPaise" + "creditedPaise" + "outstandingPaise" = "grandTotalPaise")
  );

ALTER TABLE "Payment"
  ADD CONSTRAINT "chk_payment_positive_and_non_neg" CHECK (
    "amountPaise" > 0 AND "allocatedPaise" >= 0 AND "refundedPaise" >= 0 AND "unallocatedAdvancePaise" >= 0
  ),
  ADD CONSTRAINT "chk_payment_conservation" CHECK (
    "allocatedPaise" + "refundedPaise" + "unallocatedAdvancePaise" = "amountPaise"
  );

ALTER TABLE "PaymentAllocation"
  ADD CONSTRAINT "chk_payment_alloc_positive" CHECK ("amountPaise" > 0);

ALTER TABLE "CreditNote"
  ADD CONSTRAINT "chk_credit_note_conservation" CHECK (
    "totalAmountPaise" > 0 AND "appliedPaise" >= 0 AND "refundedPaise" >= 0 AND
    ("appliedPaise" + "refundedPaise" <= "totalAmountPaise")
  );

ALTER TABLE "Refund"
  ADD CONSTRAINT "chk_refund_positive" CHECK ("amountPaise" > 0);

ALTER TABLE "RevenueRecognitionSchedule"
  ADD CONSTRAINT "chk_rev_sched_conservation" CHECK (
    "totalRecognizablePaise" >= 0 AND "recognizedPaise" >= 0 AND "remainingDeferredPaise" >= 0 AND
    (status = 'CANCELLED' OR "recognizedPaise" + "remainingDeferredPaise" = "totalRecognizablePaise")
  );

ALTER TABLE "Expense"
  ADD CONSTRAINT "chk_expense_positive" CHECK (
    "subtotalPaise" >= 0 AND "taxPaise" >= 0 AND "totalAmountPaise" > 0
  );

ALTER TABLE "PayableDocument"
  ADD CONSTRAINT "chk_payable_conservation" CHECK (
    "totalPaise" > 0 AND "paidPaise" >= 0 AND "outstandingPaise" >= 0 AND
    (status = 'CANCELLED' OR "paidPaise" + "outstandingPaise" = "totalPaise")
  );

ALTER TABLE "Loan"
  ADD CONSTRAINT "chk_loan_principal_conservation" CHECK (
    "principalPaise" > 0 AND "principalPaidPaise" >= 0 AND "interestPaidPaise" >= 0 AND
    "outstandingPrincipalPaise" >= 0 AND
    ("principalPaidPaise" + "outstandingPrincipalPaise" = "principalPaise")
  );

ALTER TABLE "LoanRepayment"
  ADD CONSTRAINT "chk_loan_repayment_conservation" CHECK (
    "principalPaise" >= 0 AND "interestPaise" >= 0 AND "feesPaise" >= 0 AND "totalPaise" > 0 AND
    ("principalPaise" + "interestPaise" + "feesPaise" = "totalPaise")
  );

ALTER TABLE "BudgetLine"
  ADD CONSTRAINT "chk_budget_line_non_negative" CHECK ("budgetAmountPaise" >= 0);
