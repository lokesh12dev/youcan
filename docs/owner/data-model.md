# FORGE FITNESS Owner OS — Database Plan & ERD (Deliverable F — Corrected)

> **Database Upgrade Plan:** Migrate `forge-backend` from SQLite (`dev.db` / `test.db`) to **PostgreSQL 16 (Docker Compose)** in **Phase 1**, creating isolated `forge_dev` and `forge_test` databases while preserving backup snapshots & migration equivalence reports for all existing member data.

---

## 1. Phase 1 Foundation vs. Later Phase Entities

**Phase 1 Implements NOW:**
- Existing Member Pilot Models preserved 100% cleanly on PostgreSQL (`User`, `OtpCode`, `Gym`, `GymMembership`, `Exercise`, `SpaceMessage`, `ExerciseFeedback`, `WorkoutProgram`, `Article`, `DietPlan`, `Recipe`, `FoodLog`, `FormSession`, `WorkoutPlan`, `WorkoutPlanExercise`, `WorkoutSession`, `WorkoutSessionExercise`, `WorkoutSet`).
- New **Owner Foundation Models**:
  - `Organization` (tenant root, brand name, base currency, timezone, FY start month)
  - `LegalEntity` (legal business name, billing address, optional GSTIN/PAN, tax registration config)
  - `Branch` (operational gym branch linked to `Organization` & `LegalEntity`, optional `directoryGymId` link to public `Gym` catalog without mixing ledgers, status `ACTIVE | SETUP | INACTIVE`, address, phone, timezone)
  - `RoleDefinition` / `OrgRole` (the 9 canonical roles: `OWNER`, `BRANCH_MANAGER`, `ACCOUNTANT`, `SALES_RECEPTION`, `TRAINER`, `INVENTORY_MANAGER`, `HR_MANAGER`, `AUDITOR`, `MEMBER`)
  - `OrgMembership` & `OrgMembershipBranchScope` (allows a single `User` to hold scoped multi-role assignments across specific branches or all branches in an Org)
  - `AuditLog` (immutable append-only trail storing `actorUserId`, `organizationId`, `branchId`, `action`, `resourceType`, `resourceId`, `status`, `metadataJson`, `ipAddress`, `requestId`, `createdAt`)
  - `MessagingChannelConfig` (Phase 1 OpenWA/Instagram provider configuration boundary & emergency pause switch — credentials encrypted / server-env referenced)
- **Existing Legacy Prototype Tables (Preserved During Migration Verification, Formally Marked Deprecated — NEVER auto-posted to Accounting Journals):** `CrmLead`, `EquipmentItem`, `ErpTransaction`.

- **Phase 2 Implemented (Double-Entry Accounting Engine Core):**
- **Chart of Accounts:** `AccountGroup`, `Account` (entity-scoped, parent hierarchy, `normalBalance`, `cashFlowCategory`, `isCashAccount`, `isBankAccount`, `isContra`, `isGroup`, `isSystem`).
- **Fiscal Calendar & Sequences:** `FiscalYear`, `FiscalPeriod` (`OPEN | SOFT_CLOSED | LOCKED`), `DocumentSequence` (`FOR UPDATE` row-locked sequential numbering).
- **Double-Entry Ledger:** `JournalEntry`, `JournalLine` (`BigInt debitPaise/creditPaise` + CHECK & PostgreSQL deferred constraint trigger + immutability trigger), `JournalReversal` (external immutable reversal linkage).
- **Configuration & Integration Foundations:** `AccountingSettings`, `TaxCode`, `CostCenter`, `FinancialDocumentReference`, `PostingRule` (`20` seeded internal automation templates for Phases 3–7), `OpeningBalanceBatch` (`3900` clearing support).

- **Phase 3 Implemented (`0004_owner_phase3_finance_ops` — 35 Operational Finance Models):**
  - **Sequences & Attachments:** `OperationalSequence`, `FinancialAttachment` (private disk storage `.private_uploads/` + SHA-256).
  - **Banking & Recon:** `BankAccountProfile`, `CashTransfer`, `BankStatementImportBatch`, `BankStatementLine` (SHA-256 `rowFingerprint` + intra-batch `occurrenceIndex`), `BankReconciliation`, `ReconciliationMatch`.
  - **Clients & Memberships:** `Customer` (household-safe non-unique `[organizationId, phoneNormalized]` index + optional `linkedUserId`), `CustomerCommitment`, `MembershipPlan`, `MembershipContract`.
  - **Billing, Payments & Credits:** `Invoice`, `InvoiceLine`, `RevenueRecognitionSchedule`, `RevenueRecognitionInstallment`, `Payment`, `PaymentAllocation`, `PaymentReceipt`, `PaymentProviderConfig`, `PaymentProviderEvent`, `CreditNote`, `CreditNoteAllocation`, `Refund`.
  - **Expenses, AP, Loans & Budgets:** `SupplierContact`, `ExpenseCategory` (with `OPERATING`, `DIRECT_COGS`, `CAPITAL_BLOCKED`, `LOAN_BLOCKED`, `STOCK_BLOCKED`), `Expense`, `RecurringExpenseTemplate`, `PayableDocument`, `PayableSettlement`, `Loan`, `LoanInstallment`, `LoanRepayment`, `Budget`, `BudgetLine`.

**Phases 4–9 Will Add Cleanly via Modular Prisma Migrations:**
- **Phase 4 (Advanced Membership Lifecycle, Attendance, Personal Training & Member Portal):** `MembershipPlanVersion`, `MembershipEvent`, `MembershipRenewal`, `MembershipFreeze`, `MembershipExtension`, `MembershipPlanChange`, `MembershipCancellation`, `MembershipBranchEntitlement`, `MembershipInvitation`, `MembershipAccessToken`, `MemberAttendanceCheckin`, `AttendanceCorrection`, `TrainerAssignment`, `TrainerAvailability`, `PtPackageLedger`, `TrainingAppointment`, `ReminderRule`, `ReminderIntent`, `ReminderExecution`.
- **Phase 5 (CRM & Pipeline):** `CrmLead`, `DuplicateCandidate`, `MemberMergeLog`, CRM deals/pipeline stages & follow-up tasks.
- **Phase 6 Implemented (`0009_owner_phase6_communication_automation` — 25 Communication & Automation Models):**
  - **Policy & Channels:** `OrgCommunicationPolicy`, `ChannelAccount`, `ChannelBranchAssignment`, `ChannelHealthEvent`.
  - **Inbox & Webhooks:** `BusinessConversation`, `ConversationParticipant`, `BusinessMessage`, `MessageAttachment`, `MessageDeliveryEvent`, `ConversationReadState`, `InboundProcessingAttempt`.
  - **Outbox & Reconciliation:** `OutboundMessageJob`, `MessageJobAttempt`, `DeadLetterMessageJob`.
  - **Consent & Templates:** `ConsentEvent`, `ContactSuppression`, `MessageTemplate`, `MessageTemplateVersion`.
  - **Campaigns & Workflows:** `CommunicationCampaign`, `CampaignRecipient`, `CampaignApproval`, `AutomationWorkflow`, `AutomationWorkflowVersion`, `AutomationExecution`, `AutomationStepExecution`.
- **Phase 7 (Instagram & Unified Inbox):** `InstagramChannel` Meta Graph connection & IG DM unified routing (`ENABLE_INSTAGRAM_LIVE=false` strictly enforced until Phase 7).
- **Phase 8 (Purchasing, Inventory & Fixed Assets):** `Vendor`, `PurchaseOrder`, `GoodsReceipt`, `PurchaseBill`, `ProductItem`, `WarehouseStock` (`Decimal(12,3)` qty, `Decimal(18,4)` moving avg unit cost), `StockLedgerEntry`, `EquipmentAsset`, `MaintenanceTicket`, `DepreciationEntry`.
- **Phase 9 (HRMS, Attendance Punches & Payroll):** `StaffProfile`, `ShiftSchedule`, `AttendancePunch`, `LeaveRequest`, `CommissionLedger`, `PayrollRun`, `SalarySlip`.

---

## 2. Client Identity & Duplicate Phone Management Rule (Correction 2.3)

- **REMOVED `UNIQUE(organizationId, phoneE164)`** on future `MemberProfile` and `CrmLead`!
- **Why:** Household members (spouses, parents & teens, siblings) legitimately share one contact phone number. Forcing unique phone locks would falsely block valid signups or corrupt accounts by auto-merging distinct people!
- **Corrected Design:**
  1. Each `MemberProfile` holds a unique internal `id` (`cuid`) + optional unique `memberCode` per organization (`MEM-0001`).
  2. `phoneE164` and `email` carry **non-unique composite search indexes**: `@@index([organizationId, phoneE164])` and `@@index([organizationId, email])`.
  3. On creation matching an existing `phoneE164` or `email`, API returns non-blocking **Duplicate Match Warnings** (`potentialDuplicates[]`) + `relationshipHint` (`HOUSEHOLD_SHARED_PHONE` vs `DUPLICATE_PERSON`) recorded in `DuplicateCandidate` when flagged.
  4. Merging two profiles is **explicitly human-approved only** (`OWNER`/`BRANCH_MANAGER`) with a full side-by-side preview, never forced automatically.

---

## 3. Financial Types & API Serialization Rule (Correction 2.2)

- Monetary column convention in PostgreSQL Prisma schema: `@db.BigInt` (`amountPaise BigInt`).
- Fractional quantity / cost / rate convention: `@db.Decimal(18, 4)` (`Decimal`).
- Global JSON Serialization Strategy in `forge-backend`:
  - `MoneyHelper.toJsonPaise(value: bigint): number` validates `value >= -9007199254740991n && value <= 9007199254740991n`, emitting exact integer `paise`, paired with `MoneyHelper.formatDecimal(value: bigint, exponent = 2): string` (`"6000.00"`).
  - Never pass raw Prisma `BigInt` directly into Express `res.json()` (prevents runtime `TypeError: Do not know how to serialize a BigInt`), and never perform float division on `paise` before rounding!
