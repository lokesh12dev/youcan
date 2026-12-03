# FORGE FITNESS Owner OS — Chart of Accounts (COA) Hierarchy & Governance

## 1. Two-Level Account Structure (`AccountGroup` + `Account`)

- **`AccountGroup`:** Hierarchical structural nodes scoped per `legalEntityId` (e.g., `1000 Assets` -> `1001 Cash & Bank`, `1100 Receivables`, `1200 Inventories`, `1500 Property & Equipment`).
- **`Account`:** Posting or sub-group ledger accounts linked to `AccountGroup` and optional `parentAccountId` (allowing custom gym sub-accounts such as `1021 HDFC Bank`, `1022 ICICI Razorpay Settlement`, `1511 Treadmills & Cardio`).

## 2. Structural & Safety Rules

1. **System Account Protection:** Seeded system accounts (`isSystem = true`) cannot be deleted or have their `code`, `accountType`, `normalBalance`, or `legalEntityId` altered.
2. **Custom Sub-Account Creation:**
   - Only `OWNER` or `ACCOUNTANT` (`ACCOUNT_CREATE`) can create accounts inside their scoped `LegalEntity`.
   - `code` must be unique per `legalEntityId`.
   - Creating a sub-account validates `parentAccountId` belongs to the same `legalEntityId`, shares a compatible `accountType` (e.g., `ASSET`), and **rejects circular parent chains (`400`)**.
3. **Header / Group vs. Posting Accounts:**
   - Group summary nodes (`isGroup = true`, `allowManualPosting = false`) aggregate child balances in hierarchical views and **cannot** receive direct journal postings.
4. **Archive vs. Delete:**
   - Accounts referenced by any `JournalLine` or `OpeningBalanceBatch` line **cannot be deleted (`409`)** — users deactivate (`isActive = false`) them instead.
   - Inactive accounts block new manual journal postings (`400`) while remaining visible in historical ledgers and reports.
5. **Strict Account Category Rules:**
   - Advance booking payments -> `2120 Customer Advances` (`LIABILITY`), never negative `1100 Accounts Receivable` and never `4xxx` Revenue.
   - Deferred 3-month memberships -> `2110 Unearned Membership Revenue` (`LIABILITY`) until monthly revenue recognition.
   - Collected GST (`2210`, `2220`, `2230`) -> Liabilities, never counted as Revenue (`4010`).
   - Owner withdrawals -> `3030 Owner Drawings` (`EQUITY` contra), never `6xxx Expense`.
   - Equipment purchases -> `1510 Gym Equipment` (`ASSET`), never immediate `6xxx Expense`.
   - Equipment loan principal repayment -> `2510 Equipment Loan Payable` (`LIABILITY`), only interest -> `6090 Loan Interest Expense`.
