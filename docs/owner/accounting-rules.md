# FORGE FITNESS Owner OS — Reconciled Accounting Rules & Standard Gym COA

> **Canonical Reconciliation:** Unifies all Phase 0–2 COA account codes across documentation, database seeders, and financial reports with zero code collisions.  
> **Prime Directive:** $\sum \text{Debits} = \sum \text{Credits}$, $\text{Assets} = \text{Liabilities} + \text{Equity} + \text{Unclosed Current Earnings}$ (when `YEAR_END_CLOSE` closes prior FY P&L into `3100 Retained Earnings`).

---

## 1. Accounting Basis & Core Financial Conventions

1. **Primary Basis:** **Accrual Accounting** (revenue recognized when earned, expenses when incurred) paired with an explicit **Cash Flow Statement** tracking `Cash` + `Bank` movements (`1010`, `1020`, `1040`, and explicitly classified `isCashAccount`/`isBankAccount` accounts; excluding internal cash-to-bank transfers).
2. **Normal Balance Sign Rules:**
   - **Debit-Normal (`DEBIT`):** `ASSET` (except contra-asset `1519`), `COGS`, `EXPENSE`, and contra-equity `3030 Owner Drawings`. Balance = `SUM(debit - credit)`.
   - **Credit-Normal (`CREDIT`):** `LIABILITY`, `EQUITY` (except `3030`), `INCOME`, and contra-asset `1519 Accumulated Depreciation`. Balance = `SUM(credit - debit)`.
3. **Configurable Tax Treatment (Never Hardcoded 18%):**
   - `NONE` (`0%`), `EXCLUSIVE` (`tax = round_half_up(base * rateBps / 10000)`), `INCLUSIVE` (`base = round_half_up(total * 10000 / (10000 + rateBps))`, `tax = total - base`).
   - Intra-state split: `cgst = round_half_up(tax / 2)`, `sgst = tax - cgst` -> `cgst + sgst === tax` always!
4. **Immutable Posted Entries & Reversals:**
   - Lifecycle: `DRAFT` -> `REVIEW` *(optional)* -> `APPROVED` *(optional/configured)* -> `POSTED`.
   - Posted entries are **never edited or deleted**. Errors require a balanced **Reversal Journal** (`JournalReversal`) or an explicit adjusting journal.

---

## 2. Standard Gym Chart of Accounts (Canonical Codes — Zero Collisions)

### Assets (`1000–1999`, Debit Normal except `1519`)
| Code | Account Name | Normal | System | Cash/Bank | Cash Flow Group | Notes |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `1010` | Cash in Hand | `DEBIT` | Yes | Cash | `NONE` (Cash Pool) | Physical front-desk cash |
| `1020` | Operating Bank Account | `DEBIT` | Yes | Bank | `NONE` (Cash Pool) | Primary business checking/UPI settlement |
| `1030` | Payment Gateway Clearing Account | `DEBIT` | Yes | Clearing | `OPERATING` | Unsettled Razorpay/PG clearing balance |
| `1040` | Petty Cash | `DEBIT` | Yes | Cash | `NONE` (Cash Pool) | Branch petty cash float |
| `1100` | Accounts Receivable | `DEBIT` | Yes | No | `OPERATING` | Member & corporate dues receivable |
| `1150` | Staff Advances | `DEBIT` | Yes | No | `OPERATING` | Recoverable staff salary advances |
| `1200` | Inventory | `DEBIT` | Yes | No | `OPERATING` | Supplements, retail & consumables stock |
| `1310` | Prepaid Expenses | `DEBIT` | Yes | No | `OPERATING` | Prepaid rent, annual software, insurance |
| `1320` | Input CGST | `DEBIT` | Yes | No | `OPERATING` | Input tax credit — Central GST |
| `1330` | Input SGST | `DEBIT` | Yes | No | `OPERATING` | Input tax credit — State GST |
| `1340` | Input IGST | `DEBIT` | Yes | No | `OPERATING` | Input tax credit — Integrated GST |
| `1400` | Security Deposits Paid | `DEBIT` | Yes | No | `INVESTING` | Landlord/utility refundable deposits |
| `1510` | Gym Equipment | `DEBIT` | Yes | No | `INVESTING` | Treadmills, racks, machines at cost |
| `1519` | Accumulated Depreciation — Equipment | `CREDIT` | Yes | No | `OPERATING` (Non-cash addback) | Contra-asset (`isContra = true`) |
| `1520` | Furniture & Fixtures | `DEBIT` | Yes | No | `INVESTING` | Lockers, front desk, interiors at cost |
| `1530` | Computers & Electronics | `DEBIT` | Yes | No | `INVESTING` | POS tablets, turnstiles, HVAC controls |
| `1540` | Leasehold Improvements | `DEBIT` | Yes | No | `INVESTING` | Flooring, mirrors, acoustic fitouts |

### Liabilities (`2000–2999`, Credit Normal)
| Code | Account Name | Normal | System | Cash Flow Group | Notes |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `2010` | Accounts Payable | `CREDIT` | Yes | `OPERATING` | Vendor/supplier payables |
| `2110` | Unearned Membership Revenue | `CREDIT` | Yes | `OPERATING` | Deferred multi-month membership balance |
| `2120` | Customer Advances | `CREDIT` | Yes | `OPERATING` | Booking deposits / unallocated wallet credit |
| `2130` | Customer Security Deposits | `CREDIT` | Yes | `OPERATING` | Refundable locker/keyfob deposits |
| `2210` | Output CGST | `CREDIT` | Yes | `OPERATING` | Output CGST tax liability |
| `2220` | Output SGST | `CREDIT` | Yes | `OPERATING` | Output SGST tax liability |
| `2230` | Output IGST | `CREDIT` | Yes | `OPERATING` | Output IGST tax liability |
| `2240` | TDS Payable | `CREDIT` | Yes | `OPERATING` | Statutory withholding tax payable |
| `2310` | Salaries Payable | `CREDIT` | Yes | `OPERATING` | Accrued net payroll liability |
| `2320` | Trainer Commissions Payable | `CREDIT` | Yes | `OPERATING` | Accrued PT commission liability |
| `2410` | Accrued Expenses | `CREDIT` | Yes | `OPERATING` | Unbilled utilities/contractor accruals |
| `2510` | Equipment Loan Payable | `CREDIT` | Yes | `FINANCING` | Long-term financing / equipment EMI principal |

### Equity (`3000–3999`, Credit Normal except `3030`)
| Code | Account Name | Normal | System | Cash Flow Group | Notes |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `3010` | Owner Capital | `CREDIT` | Yes | `FINANCING` | Paid-in initial business capital |
| `3020` | Owner Contributions | `CREDIT` | Yes | `FINANCING` | Additional owner capital injections |
| `3030` | Owner Drawings | `DEBIT` | Yes | `FINANCING` | Contra-equity owner withdrawals (`isContra = true`) |
| `3100` | Retained Earnings | `CREDIT` | Yes | `NONE` | Accumulated prior closed-FY earnings |
| `3900` | Opening Balance Offset | `CREDIT` | Yes | `NONE` | Clearing bridge during initial go-live migration (`should net to 0`) |

### Income (`4000–4999`, Credit Normal)
| Code | Account Name | Normal | System | Notes |
| :--- | :--- | :--- | :--- | :--- |
| `4010` | Membership Revenue | `CREDIT` | Yes | Earned monthly/plan gym memberships |
| `4020` | Personal Training Revenue | `CREDIT` | Yes | Earned PT packages |
| `4030` | Group Class Revenue | `CREDIT` | Yes | Spin/Yoga/CrossFit studio revenue |
| `4040` | Day Pass Revenue | `CREDIT` | Yes | Walk-in trial & day passes |
| `4050` | Registration & Admission Fees | `CREDIT` | Yes | One-time onboarding/joining fees |
| `4060` | Online Coaching Revenue | `CREDIT` | Yes | Remote coaching plans |
| `4110` | Merchandise & Supplement Sales | `CREDIT` | Yes | Whey, apparel, gear sales |
| `4120` | Café & Beverage Sales | `CREDIT` | Yes | Shakes, coffee, electrolyte bar |
| `4200` | Miscellaneous Income | `CREDIT` | Yes | Freeze fees, locker rental, late fees |

### Cost of Goods Sold & Direct Costs (`5000–5999`, Debit Normal)
| Code | Account Name | Normal | System | Notes |
| :--- | :--- | :--- | :--- | :--- |
| `5010` | Merchandise & Supplement COGS | `DEBIT` | Yes | Moving-average inventory cost of sales |
| `5110` | Direct Coach Session Costs | `DEBIT` | Yes | Per-session contractor delivery costs |
| `5120` | Direct Trainer Commissions | `DEBIT` | Yes | PT revenue-share direct payouts |
| `5130` | Payment Gateway MDR / Fees | `DEBIT` | Yes | Direct payment processing charges |

### Operating Expenses (`6000–6999`, Debit Normal)
| Code | Account Name | Normal | System | Notes |
| :--- | :--- | :--- | :--- | :--- |
| `6010` | Rent & Lease Expense | `DEBIT` | Yes | Facility lease expense |
| `6020` | Electricity & Utilities | `DEBIT` | Yes | Power, diesel generator, water |
| `6030` | Fixed Staff Salaries | `DEBIT` | Yes | Front desk, housekeeping, non-PT payroll |
| `6040` | Equipment Repairs & AMC | `DEBIT` | Yes | Preventive & reactive machine servicing |
| `6050` | Marketing & Advertising | `DEBIT` | Yes | Meta/Google ads, print, referrals |
| `6060` | Housekeeping & Cleaning | `DEBIT` | Yes | Sanitizers, laundry, cleaning consumables |
| `6070` | Software & Subscriptions | `DEBIT` | Yes | SaaS, access control, music licensing |
| `6080` | Bank Charges | `DEBIT` | Yes | Account maintenance, NEFT/RTGS fees |
| `6090` | Loan Interest Expense | `DEBIT` | Yes | Interest portion of `2510` loan EMIs |
| `6100` | Depreciation Expense | `DEBIT` | Yes | Periodic SLM/WDV asset depreciation (`Non-cash`) |
| `6110` | Bad Debt Expense | `DEBIT` | Yes | Uncollectible member AR write-offs |
| `6990` | Miscellaneous & Rounding Expenses | `DEBIT` | Yes | Small sundry expenses & 1-paisa rounding clearings |

---

## 3. Financial Formula Canonical Reference

- **Gross Revenue (Net of Returns/Taxes Collected):** $\sum \text{Income (4xxx)}$
- **Cost of Goods Sold (COGS):** $\sum \text{COGS (5xxx)}$
- **Gross Profit:** $\text{Gross Revenue} - \text{COGS}$
- **Operating Expenses (Excl. Interest & Depreciation):** $\sum \text{OpEx (6010–6080, 6110, 6990)}$
- **Operating EBITDA:** $\text{Gross Profit} - \text{Operating Expenses (Excl. Interest & Depreciation)}$
- **EBIT:** $\text{Operating EBITDA} - \text{6100 Depreciation Expense}$
- **Net Profit (Accrual):** $\text{Gross Profit} - \sum \text{All 6xxx Expenses (incl. 6090 Interest & 6100 Depr.)}$
- **Gross Margin %:** `null` (displayed as `Not Applicable` / `—`) when `Revenue == 0`, otherwise `(GrossProfit / Revenue) * 100` with explicit fixed precision.
- **Trial Balance:** $\sum \text{Debit Balances} = \sum \text{Credit Balances}$ across all accounts (`Difference = ₹0.00`).
- **Balance Sheet Verification:** $\text{Assets} - (\text{Liabilities} + \text{Equity 3xxx} + \text{Current Unclosed Earnings}) = \text{₹0.00}$.

---

## 4. Phase 3 Automatic Subledger-to-GL Posting Matrix

Every operational event posts through `AccountingPostingService` into the single Phase 2 ledger (`0` second ledger):

| Operational Event | Debit Account(s) | Credit Account(s) | Profit Impact |
| :--- | :--- | :--- | :--- |
| Invoice Post (Upfront Revenue) | `1100` Accounts Receivable | `4010..4050` Revenue + `2210/2220/2230` Output GST | Increases Revenue |
| Invoice Post (Deferred Plan) | `1100` Accounts Receivable | `2110` Unearned Revenue + `2210/2220/2230` Output GST | Zero until recognized |
| Monthly Revenue Recognition | `2110` Unearned Revenue | `4010/4020/...` Revenue | Increases Earned Revenue |
| Verified Payment (Allocated to Invoice) | `1010/1020/1030/1040` Bank/Cash | `1100` Accounts Receivable | Zero (AR settlement) |
| Verified Payment (Advance Prepayment) | `1010/1020/1030/1040` Bank/Cash | `2120` Customer Advances | Zero (Liability) |
| Advance Allocation to Invoice | `2120` Customer Advances | `1100` Accounts Receivable | Zero |
| Credit Note Post | `40xx` / `2110` + `2210..2230` GST | `1100` Accounts Receivable | Reduces Revenue/Deferred |
| Customer Advance Refund | `2120` Customer Advances | `1010/1020/1040` Bank/Cash | Zero |
| Paid Operating Expense | `6xxx` OpEx / `5xxx` COGS (+ Input GST) | `1010/1020/1040` Bank/Cash | Increases Expense / COGS |
| Unpaid Expense (Vendor Bill) | `6xxx` OpEx / `5xxx` COGS (+ Input GST) | `2010` Accounts Payable | Increases Expense (accrual) |
| Payable Settlement | `2010` Accounts Payable | `1010/1020/1040` Bank/Cash | Zero |
| Internal Cash/Bank Transfer | `10xx` Destination Bank/Cash | `10xx` Source Bank/Cash | Zero |
| Loan Disbursement | `1020` / `1010` Bank/Cash | `2510` Equipment Loan Payable | Zero |
| Loan Repayment | `2510` Principal + `6090` Interest + `6080` Fees | `1020` / `1010` Bank/Cash | Only `6090`/`6080` affects Net Profit |
