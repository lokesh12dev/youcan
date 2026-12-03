# FORGE FITNESS Owner OS — Phase 3 Granular Permissions Matrix

Phase 3 expands `forge-backend/src/owner/rbac/permissions.ts` with 22 specialized financial operations tokens across `OWNER`, `BRANCH_MANAGER`, `ACCOUNTANT`, `SALES_RECEPTION`, and `AUDITOR`, while ensuring `TRAINER`, `INVENTORY_MANAGER`, `HR_MANAGER`, and `MEMBER` receive zero Phase 3 finance access (`403 Forbidden`).

## Phase 3 Permission Tokens

- **Banking & Cash:** `BANK_ACCOUNT_MANAGE`, `BANK_TRANSFER`, `BANK_STATEMENT_IMPORT`, `BANK_RECONCILE`, `TRANSACTIONS_READ`
- **Debt, Expenses & Budgets:** `DEBT_READ`, `EXPENSE_SUBMIT`, `EXPENSE_APPROVE`, `EXPENSE_POST`, `LOAN_MANAGE`, `BUDGET_MANAGE`, `ATTACHMENT_READ`
- **Clients & Plans:** `CUSTOMER_READ`, `CUSTOMER_CREATE`, `CUSTOMER_UPDATE`, `PLAN_MANAGE`
- **Billing, Payments & Credits:** `BILLING_READ`, `BILLING_WRITE`, `INVOICE_CREATE`, `INVOICE_POST`, `PAYMENT_RECORD`, `PAYMENT_VERIFY`, `PAYMENT_ALLOCATE`, `CREDIT_NOTE_APPROVE`, `REFUND_APPROVE`, `REVENUE_RECOG_RUN`

## Role Highlights & Enforced Segregations (`owner-phase3-finance.e2e-spec.ts`)

1. **`SALES_RECEPTION`:** Scoped to assigned branch (`branchIds`). Can register clients, assign membership contracts, create invoices, record payments, and inspect Customer 360 — **blocked (`403`)** from `JOURNAL_POST`, `BANK_RECONCILE`, `LOAN_MANAGE`, and cross-branch reads.
2. **`TRAINER` / `MEMBER`:** Explicitly blocked (`403`) from all `/finance/*` routes; Member workouts, nutrition (`FoodLog`), form sessions, and `/space` chats remain isolated behind the Member Privacy Firewall.
3. **`ACCOUNTANT`:** Entity-wide access to COA, banking/recon, debt settlements, loans, expenses, budgets, revenue recognition, credit notes, refunds, and financial reports.
4. **`OWNER`:** Holds full organization permission set (`...OWNER_PERMISSIONS`), while cross-organization access (`Org A` token against `Org B`) fails closed (`403`).
