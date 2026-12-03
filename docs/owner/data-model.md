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

**Phase 2 Implemented (Double-Entry Accounting Engine Core):**
- **Chart of Accounts:** `AccountGroup`, `Account` (entity-scoped, parent hierarchy, `normalBalance`, `cashFlowCategory`, `isCashAccount`, `isBankAccount`, `isContra`, `isGroup`, `isSystem`).
- **Fiscal Calendar & Sequences:** `FiscalYear`, `FiscalPeriod` (`OPEN | SOFT_CLOSED | LOCKED`), `DocumentSequence` (`FOR UPDATE` row-locked sequential numbering).
- **Double-Entry Ledger:** `JournalEntry`, `JournalLine` (`BigInt debitPaise/creditPaise` + CHECK & PostgreSQL deferred constraint trigger + immutability trigger), `JournalReversal` (external immutable reversal linkage).
- **Configuration & Integration Foundations:** `AccountingSettings`, `TaxCode`, `CostCenter`, `FinancialDocumentReference`, `PostingRule` (`20` seeded internal automation templates for Phases 3–7), `OpeningBalanceBatch` (`3900` clearing support).

**Phases 3–7 Will Add Cleanly via Modular Prisma Migrations:**
- **Phase 2 (Accounting Core):** `Account`, `FiscalPeriod`, `DocumentSequence`, `JournalEntry` (`BigInt` `debitPaise`/`creditPaise` + `Prisma.Decimal` tax/unit fields), `JournalLine`, `BankAccount`, `BankStatementLine`, `LoanAccount`.
- **Phase 3 (Memberships, POS & Billing):** `MemberProfile`, `MembershipPlan`, `MemberSubscription`, `SubscriptionFreeze`, `RevenueSchedule`, `Invoice`, `InvoiceLine`, `Payment`, `PaymentAllocation`, `CreditNote`.
- **Phase 4 (Purchasing, Inventory & Equipment):** `Vendor`, `PurchaseOrder`, `GoodsReceipt`, `PurchaseBill`, `ProductItem`, `WarehouseStock` (`Decimal(12,3)` qty, `Decimal(18,4)` moving avg unit cost), `StockLedgerEntry`, `EquipmentAsset`, `MaintenanceTicket`, `DepreciationEntry`.
- **Phase 5 (CRM & Workflows):** Next-gen `CrmLead`, `DuplicateCandidate`, `MemberMergeLog`, `AutomationWorkflow`, `WorkflowRunLog`.
- **Phase 6 (Inbox, OpenWA & Instagram):** `WhatsappChannel`, `InstagramChannel`, `InboxThread`, `InboxMessage`, `MessageConsentLog`.
- **Phase 7 (HRMS & Payroll):** `StaffProfile`, `ShiftSchedule`, `AttendancePunch`, `LeaveRequest`, `CommissionLedger`, `PayrollRun`, `SalarySlip`.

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
