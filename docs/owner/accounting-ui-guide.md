# FORGE FITNESS Owner OS — Phase 2 Dual UI Guide (Next.js Desktop + Flutter Pocket Owner)

## 1. Visual Language & Dual Mode Parity
Preserves exact Phase 1 `ForgeColors` design system (`#F7F7F5` Off-White light background / `#111210` dark charcoal obsidian, `#C9F158` FORGE lime primary accent, `#161616` Graphite ink, tabular-numerals monospace figures, light & dark parity).

## 2. Next.js Owner Web Console (17 Accounting Screens)
Accessible via `Accounting` (`/owner/accounting/*`) and `Reports` (`/owner/reports/*`) sidebar hubs plus top accounting sub-navigation bar:
1. `/owner/accounting` — **Accounting Overview** with **`Simple Mode` ⇄ `Accountant Mode`** toggle:
   - *Simple Mode:* Plain-language cards ("Cash & Bank Available", "Income Earned This Month", "Operating Expenses", "Net Profit", "Unearned / Deferred Member Revenue", "GST Output Payable") + plain-English "Quick Record Activity" shortcuts + Demo Data banner when sample entries exist.
   - *Accountant Mode:* Account group rollups, Trial Balance health check, Pending Review/Approved journals queue, Fiscal Period lock indicator, Quick Links to all 17 screens.
2. `/owner/accounting/accounts` — **Chart of Accounts** (expandable grouped tree + flat filterable table + Create Custom Sub-Account drawer + Activate/Deactivate).
3. `/owner/accounting/accounts/[accountId]` — **Account Details & Mini-Ledger**.
4. `/owner/accounting/journals` — **Journal Entries** (searchable paginated list by date/type/status/branch).
5. `/owner/accounting/journals/new` — **New Manual Journal** (multi-line dynamic builder, Account/Branch/Tax Code pickers, live Total DR vs Total CR running diff badge that blocks submit until balanced!).
6. `/owner/accounting/journals/[journalId]/preview` — **Journal Preview & Validation** (pre-post balance & period verification summary).
7. `/owner/accounting/journals/[journalId]` — **Journal Details** (immutable voucher view, submit/approve/post actions, Reversal modal & link to compensating `REV-...` entry).
8. `/owner/accounting/general-ledger` — **General Ledger** (account picker, opening balance, dated running balance rows, CSV export).
9. `/owner/accounting/trial-balance` — **Trial Balance** (Opening, Period DR/CR, Closing DR/CR, Zero-Variance proof badge, CSV export).
10. `/owner/accounting/profit-loss` — **Profit & Loss** (Income -> COGS -> Gross Profit -> OpEx -> EBITDA -> Depr/Interest -> Net Profit + Branch filter + Period comparison + Monthly breakdown).
11. `/owner/accounting/balance-sheet` — **Balance Sheet** (Assets = Liabilities + Equity + Unclosed Current Earnings + exact ₹0.00 Reconciliation banner).
12. `/owner/accounting/cash-flow` — **Cash Flow Statement** (Operating / Investing / Financing + Intra-cash transfer elimination note + Unclassified cash-line warning if present).
13. `/owner/accounting/owner-equity` — **Statement of Owner's Equity**.
14. `/owner/accounting/opening-balances` — **Opening Balances Migration Workspace** (`3900` offset calculator, preview & one-click atomic post).
15. `/owner/accounting/fiscal-periods` — **Fiscal Years & Period Lock Matrix** (`OPEN`, `SOFT_CLOSED`, `LOCKED`, audited Reopen modal requiring reason, Year-End Close trigger).
16. `/owner/accounting/settings` — **Accounting Settings** (Approval rules, self-approval rule, Posting Rules catalog, Tax Codes, Demo Seed banner).
17. `/owner/accounting/reversals` — **Reversal History** (Side-by-side Original vs Compensating Journal audit view).

## 3. Flutter Pocket Owner (`forge-app/`, 390×844 Phone Viewport)
Within the existing `Finance` tab of `PocketOwnerShell`:
- **Mode Toggle / Quick Sub-Navigation:** Segmented Finance sub-views (`Summary`, `Balances`, `Journals`, `Statements`) linking cleanly to dedicated mobile screens (`PocketAccountBalancesView`, `PocketJournalHistoryView`, `PocketJournalDetailSheet`, `PocketStatementsView` covering General Ledger preview, Trial Balance check, Profit & Loss, Balance Sheet, Cash Flow, and Owner Equity summary cards).
- Reuses `ForgeBigIntFormat` (`BigInt.parse(amountPaiseStr)`) for lossless >`MAX_SAFE_INTEGER` formatting without `double` arithmetic, and explicitly disables manual posting/edits when offline (`"Accounting posting requires live server verification"` — zero offline fake ledger spoofing!).
