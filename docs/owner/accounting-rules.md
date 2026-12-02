# FORGE FITNESS Owner OS — Double-Entry Accounting Foundation (Deliverable E — Corrected)

> **Prime Directive:** Zero invented numbers, zero `float` currency arithmetic, zero direct editing of posted ledgers, and verifiable mathematical conservation ($\text{Debits} = \text{Credits}$, $\text{Assets} = \text{Liabilities} + \text{Equity} + \text{Net Income}$) in every transaction.

---

## 1. Core Accounting Standards & Precision Rules

1. **Basis of Accounting:** **Accrual Accounting** (default) paired with a real-time **Cash Flow View**. Creating an invoice records `Accounts Receivable` (`1100`) and Revenue/Unearned Liability — **an invoice never implies cash has been received** until an authorized `Payment` is recorded or settled.
2. **Currency Precision & JSON BigInt Strategy (Correction 2.2):**
   - **Database Storage:** All monetary amounts use PostgreSQL **`BIGINT`** minor units (`amountPaise`, `1 INR = 100 paise` for INR entities; extensible via `LegalEntity.currencyExponent`). Quantities (`DECIMAL(12,3)`), unit inventory costs (`DECIMAL(18,4)`), tax rates (basis points `Int` or `DECIMAL(7,4)`), and exchange rates (`DECIMAL(18,8)`) use **PostgreSQL `NUMERIC`/`DECIMAL`** (`Prisma.Decimal`) — never JS binary floats.
   - **JSON Serialization Contract:** Prisma returns `BigInt` values which JS `JSON.stringify` rejects natively. All NestJS Owner API DTOs serialize monetary amounts via a single **`MoneySerializer` / `MoneyHelper`**:
     - `amountPaise: number` (checked safely: throws `500` if `|value| > Number.MAX_SAFE_INTEGER`, covering up to ₹90 Trillion safely) **OR** exact decimal string **`amountDecimal: string`** (e.g. `"6000.00"` for summary totals/UI display).
     - All Flutter (`int paise`) and Next.js (`number` minor units up to safe bounds + formatted strings) clients render cleanly without `double` arithmetic.
   - **Rounding Rules:** Line-level tax and discounts round **Half-Up to nearest integer paisa**; multi-month deferral schedules allocate exact integer paise remainders cleanly across final installment periods (`sum(schedule) === baseAmountPaise`). Any unavoidable 1-paisa clearing variance posts explicitly to `6990 Rounding Adjustments`.
3. **Configurable Tax Treatment (Correction 2.1):**
   - **Never hardcode 18% GST universally.** Every `MembershipPlan`, `ProductItem`, `ServiceItem`, and `Branch`/`LegalEntity` supports configurable tax behavior:
     - `TAX_NONE` (0% / Non-GST / unregistered composition / exempt supply)
     - `TAX_EXCLUSIVE` (Base price + configured Tax Rate e.g. 5%, 12%, 18%)
     - `TAX_INCLUSIVE` (Total customer price divided cleanly into `base = round_half_up(total / (1 + rate))`, `tax = total - base`)
   - Supports Intra-State (`CGST + SGST`) and Inter-State (`IGST`) splits based on `Branch.stateCode` vs customer billing `stateCode`.
4. **Immutable Journal Guarantee & Fiscal Locks:**
   - Operational documents follow `DRAFT -> POSTED -> (VOIDED | REVERSED)`. Only `POSTED` documents emit `JournalEntry` + balanced `JournalLine[]` in the same DB transaction.
   - Posted rows are immutable; corrections require `CreditNote`, `DebitNote`, or `ReversalJournal (isReversal = true, reversesEntryId)`.
   - Posting into `LOCKED` `FiscalPeriod` fails `403`.

---

## 2. Standard Gym Chart of Accounts (COA)

Initialized per `LegalEntity` (System accounts cannot be deleted; entities may add sub-accounts):

- **1000 Assets (Debit Normal):** `1010 Cash in Hand`, `1020 Operating Bank Account`, `1030 Payment Gateway Clearing`, `1100 Accounts Receivable`, `1120 Unapplied Member Advances` *(Wait: liability `2125` for customer credit balances!)*, `1150 Staff Advances`, `1200 Merchandise Inventory`, `1250 Prepaid Expenses`, `1310 Input CGST`, `1320 Input SGST`, `1330 Input IGST`, `1510 Gym Equipment (Cost)`, `1519 Accum. Depreciation — Equipment (CR)`, `1520 Leasehold Interiors`, `1529 Accum. Depreciation — Interiors (CR)`.
- **2000 Liabilities (Credit Normal):** `2010 Accounts Payable`, `2110 Unearned Membership Revenue (Deferred)`, `2120 Security & Locker Deposits`, `2125 Member Advance / Wallet Credits`, `2210 Output CGST`, `2220 Output SGST`, `2230 Output IGST`, `2250 TDS Payable`, `2310 Salaries & Commissions Payable`, `2320 PF / ESIC Payable`, `2510 Equipment Term Loans`.
- **3000 Equity (Credit Normal):** `3010 Owner Capital`, `3020 Owner Drawings (DR)`, `3100 Retained Earnings`, `3900 Opening Balance Offset`.
- **4000 Income (Credit Normal):** `4010 Earned Membership Revenue`, `4020 Earned PT Revenue`, `4030 Admission Fees`, `4110 Supplement & Retail Sales`, `4120 Café & Day Pass`, `4200 Misc & Freeze Fee Income`.
- **5000 COGS & Direct Cost (Debit Normal):** `5010 Retail COGS (Moving Average)`, `5110 Direct Trainer PT Commissions`, `5120 Payment Gateway MDR`.
- **6000 Operating Expenses (Debit Normal):** `6010 Rent`, `6020 Utilities/Electricity`, `6110 Fixed Staff Salaries`, `6210 Equipment AMC/Repairs`, `6310 Marketing`, `6410 Housekeeping/Software`, `6510 Loan Interest & Bank Fees`, `6610 Depreciation`, `6710 Bad Debt Write-Off`, `6990 Shrinkage & Rounding Variance`.

---

## 3. Nine Comprehensive Accounting & GST Worked Examples (Correction 2.1)

### Case 1 — No-Tax Invoice (e.g., Non-GST Registered Gym, ₹6,000 1-Month Plan)
- Invoice (`POSTED`): `DR 1100 AR 600,000 paise` (`₹6,000.00`) / `CR 4010 Earned Revenue 600,000 paise`. No tax lines posted.

### Case 2 — Tax-Exclusive Invoice (₹6,000 Base + 18% Intra-State GST = ₹7,080)
- Base = `600,000 paise` (`₹6,000`), CGST 9% = `54,000` (`₹540`), SGST 9% = `54,000` (`₹540`), Total = `708,000` (`₹7,080`).
- **3-Month Plan Invoice (`POSTED`, Unpaid):**
  - `DR 1100 Accounts Receivable` `708,000`
  - `CR 2110 Unearned Membership Revenue` `600,000`
  - `CR 2210 Output CGST` `54,000`
  - `CR 2220 Output SGST` `54,000`

### Case 3 — Tax-Inclusive Invoice (₹6,000 Total Inclusive of 18% GST)
- Total = `600,000 paise` (`₹6,000.00`).
- Exact extraction: `Base = round(600000 / 1.18) = 508,475 paise` (`₹5,084.75`); Total Tax = `600,000 - 508,475 = 91,525 paise` (`₹915.25`); CGST = `floor(91525/2) = 45,763`, SGST = `45,762` *(or exact tax rule configured per tax rate rounding)* -> Total `45,763 + 45,762 = 91,525`, `508,475 + 91,525 = 600,000` exact!
- For 1-month earned plan (`POSTED`): `DR 1100 AR 600,000` / `CR 4010 Earned Rev 508,475` + `CR 2210 CGST 45,763` + `CR 2220 SGST 45,762`.

### Case 4 — Unpaid Invoice (Cash NOT Received)
- Invoice issued on credit (`Due in 7 days`).
- **Ledger effect:** `DR 1100 AR`, `CR Revenue/Unearned + Tax`.
- **Cash/Bank (`1010`/`1020`) effect:** **`₹0.00`**. Simple Mode *"Cash Collected Today"* remains **`₹0.00`**, while Debt Center *"Outstanding Receivables"* increases by invoice total!

### Case 5 — Partial Payment (`₹2,000` Paid on `₹7,080` Invoice)
- Customer pays `₹2,000` via UPI (`Payment PAY-001` verified):
  - `DR 1020 Bank` (or `1030 Clearing`) `200,000`
  - `CR 1100 Accounts Receivable` `200,000`
- Invoice transitions `OPEN -> PARTIAL`; remaining AR balance = `508,000 paise` (`₹5,080.00`). Note: Accrued `RevenueSchedule` still recognizes earned revenue independently of cash collection unless marked bad debt!

### Case 6 — Advance Membership Payment (Before Invoice Generated)
- Prospect pays `₹3,000` booking advance before selecting start date/branch:
  - `DR 1020 Bank` `300,000` / `CR 2125 Member Advance / Wallet Credits` `300,000`.
- When formal Invoice (`₹7,080`) posts later, allocation applies advance:
  - `DR 2125 Member Advance` `300,000` / `CR 1100 AR` `300,000` -> Net AR remaining `₹4,080`.

### Case 7 — Deferred Revenue Recognition (`₹6,000` Excl-Tax 3-Month Plan)
- Cash `₹7,080` received -> `2110 Unearned = 600,000 paise` (`0` earned on Day 1!).
- Monthly scheduler executes 3 `RevenueSchedule` rows (`Dec`, `Jan`, `Feb`):
  - Month 1: `DR 2110 Unearned 200,000` / `CR 4010 Membership Revenue 200,000` (`₹2,000.00`).
  - Month 2: `DR 2110 Unearned 200,000` / `CR 4010 Membership Revenue 200,000`.
  - Month 3: `DR 2110 Unearned 200,000` / `CR 4010 Membership Revenue 200,000`.
- If unconsumed base is non-divisible (e.g., `508,475 / 3`), schedule stores `[169492, 169492, 169491]` so total `=== 508,475` exact!

### Case 8 — Credit Note (Without Cash Payout)
- Wrong billing or concession of `₹1,000 + 18% GST = ₹1,180` on unpaid invoice:
  - `CreditNote CN-001 (POSTED)`:
    - `DR 4010 Earned Revenue` (or `2110 Unearned` if deferred) `100,000`
    - `DR 2210 CGST` `9,000`
    - `DR 2220 SGST` `9,000`
    - `CR 1100 Accounts Receivable` `118,000`
- Original posted invoice remains untouched in immutable audit trail; net customer balance falls by `₹1,180`.

### Case 9 — Cash/Bank Refund (Early Cancellation after Month 2 of 3-Month `₹6,000 + ₹1,080` Plan)
- 2 months recognized (`₹4,000` in `4010`), 1 month still sitting in `2110 Unearned` (`₹2,000`) + GST reversal (`₹360`):
  - Step A (`CreditNote` approved by `OWNER`): `DR 2110 Unearned 200,000` + `DR 2210 CGST 18,000` + `DR 2220 SGST 18,000` / `CR 1100 AR 236,000`.
  - Step B (`Refund Payout` via Bank/UPI): `DR 1100 AR 236,000` / `CR 1020 Bank 236,000`.

---

## 4. Profit Formulas & Debt / Bank Reconciliation Rules

- **Gross Profit:** $\sum \text{Income (4xxx)} - \sum \text{COGS \& Direct Cost (5xxx)}$
- **Operating EBITDA:** $\text{Gross Profit} - \sum \text{OpEx (60xx–64xx, excl. 6510 Interest \& 6610 Depr.)}$
- **Net Profit (Accrual):** $\sum \text{Income (4xxx)} - \sum \text{COGS (5xxx)} - \sum \text{All Expenses (6xxx)}$
- **Cash Flow (Operating):** Direct net movement of `1010/1020` operating inflows minus operating outflows (explicitly excluding loan principal, CapEx, and owner drawings).
- **Zero Premature Payment Assumption:** Generating an `Invoice` or dynamic `upi://pay` QR marks status `AWAITING_PAYMENT`. Transitioning to `PAID` requires either a verified server-side payment gateway webhook signature OR explicit authorized staff confirmation (`Bank Ref / UTR / Cash Shift` recorded in `AuditLog`).
