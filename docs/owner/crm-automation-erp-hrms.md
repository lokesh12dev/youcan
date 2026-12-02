# FORGE FITNESS Owner OS — CRM, Automation, ERP, HRMS & BI Functional Specification

---

## 1. Membership & Subscription Lifecycle (Section 12)

### State Machine
`DRAFT -> ACTIVE -> EXPIRING_SOON (T-7d) -> GRACE (configurable e.g. 5d) -> EXPIRED -> CHURNED (T+30d)`  
With bidirectional branches: `ACTIVE <-> FROZEN` (with automatic end-date extension equal to exact frozen days once unfrozen) and `ACTIVE -> TRANSFERRED` / `UPGRADED` / `CANCELLED` (triggers prorated `CreditNote`).

### Operational Policies
- **Installments & Part-Payments:** A `MemberSubscription` generates an `Invoice` + `PaymentSchedule[]`. Check-in access checks branch policy: `ALLOW_WITH_GRACE_WARNING` vs `HARD_BLOCK_OVERDUE > X days`.
- **Plan Upgrade / Transfer:** Credits unused days on old plan (`CreditNote` reversing `2110 Unearned`) against new plan invoice/branch invoice so cross-branch revenue allocates fairly!
- **Biometric / Check-In Gate:** QR check-in / reception desk tap creates `GymAccessLog` (strictly operational timestamp, zero workout data). Feeds occupancy gauges (`Branch.activeOccupancy`) honestly from live check-in/check-out windows.

---

## 2. Client 360 & Strict Privacy Boundary (Section 13)

- **Duplicate Prevention & Safe Merge:** Normalizes phone numbers to strict **E.164** (`+91XXXXXXXXXX`). Attempting to create a Lead or Member with an existing phone/email returns a `409 DUPLICATE_PROFILE_FOUND` prompt with `Open Existing` or `Merge Wizard`. Merge atomically re-links Subscriptions, Invoices, InboxThreads, Notes, and marks the secondary record `MERGED` (soft-archived with redirect pointer).
- **Privacy Firewall (Summary):** Client 360 in Owner OS displays: Contact details, Active/Past Subscriptions, Payment/AR ledger, Attendance check-in frequency, Assigned Trainer name, Follow-up notes, WhatsApp/IG messages. **Blocked from Owner API responses:** `WorkoutSession`, weight/rep PRs, `FoodLog` calories/macros, `FormSession` camera scores, and private `/space` Member↔Trainer chat history.

---

## 3. CRM Pipeline, Hybrid Classifier & Lead Conversion (Section 14)

- **Stages:** `NEW_ENQUIRY` -> `CONTACTED` -> `TRIAL_BOOKED` -> `TRIAL_COMPLETED` -> `PROPOSAL_SENT` -> `WON_CONVERTED` (or `LOST_ARCHIVED`) + Retention tracks `RENEWAL_DUE`, `WIN_BACK`.
- **Hybrid Rule + Optional LLM Message Classifier (Fail-Safe):**
  1. **Layer 1 (Deterministic Rules — Default On):** Keyword/regex pattern matching (`"price"`, `"fees"`, `"monthly"`, `"trial"`, `"timing"`, `"location"`, `"cancel"`, `"stop"`) assigns `intentTag`, suggests FAQ reply draft, and alerts unassigned SLA queues. Works 100% offline/without external LLM cost.
  2. **Layer 2 (Optional AI Assistant — Flag-Gated & Human-in-the-Loop):** Suggests reply drafts + intent classification when configured; **never auto-sends unreviewed pricing commitments or medical/training advice without template guardrails**.
- **Idempotent Lead-to-Member Conversion:** One-click `Convert Lead` requires `idempotencyKey`, validates duplicate phone, creates `MemberProfile` + `MemberSubscription` + `Invoice` + optional `Payment` + updates `CrmLead.stage = WON_CONVERTED` inside a single DB transaction (`SELECT ... FOR UPDATE` on lead row).

---

## 4. Unified Inbox & Automated Follow-Up Engine (Section 15)

- **Inbox Threading:** Incoming messages from `OpenWA` (WhatsApp), `Meta Graph API` (Instagram DM / Story Reply / Comment), or `Find Gym` Lead Forms land in `InboxThread`.
- **Safe Workflow Recipes (All Respect Consent + Opt-Out + Quiet Hours + 24h Cooldown):**
  1. **New Enquiry Instant Welcome:** Trigger `LEAD_CREATED` -> sends branch welcome + hours + location pin + trial booking prompt (if WhatsApp consent exists or initiated via inbound reply!).
  2. **Trial Booking Reminder & No-Show:** `T-24h` & `T-2h` before trial -> polite reminder; `T+3h` after missed trial -> reschedule nudge.
  3. **Renewal Sequence:** `T-7 days`, `T-3 days`, `Expiry Day`, `T+7 days` win-back.
  4. **Overdue Installment Reminder:** `Due +3d`, `+7d`, `+15d` with payment reference / UPI link (requires `STOP` honor).
  5. **Birthday / Inactive Member Check-in:** Friendly automated nudge when `lastCheckin > 14 days`.
  6. **Owner Daily Digest (9:00 PM IST):** Single summary card to Owner WhatsApp/Notification with Today Cash, New Leads, Unanswered Inbox Count, Expiring Renewals.

---

## 5. Sales, POS, GST Billing & PDF Engine (Section 16)

- **Tax Compliance (India-Ready, Configurable):** Supports Intra-state (`CGST + SGST`, e.g., `9% + 9% = 18%` SAC `999723` Fitness/Gym Services), Inter-state (`IGST 18%`), Exempt/Zero-rated items, Inclusive vs Exclusive pricing calculations down to exact paise, HSN/SAC codes on every `ProductItem` & `MembershipPlan`.
- **Checkout & Receipts:**
  - Single-screen POS handles mixed cart (`3-Month Plan + 1kg Whey Protein + Admission Fee`) -> computes plan unearned deferral, retail COGS, and split tax lines accurately on one `Invoice`.
  - Generates deterministic **UPI Dynamic Intent QR (`upi://pay?pa=...&am=...&tr=INV...`)** + prints/exports crisp **80mm thermal** or **A4 GST Tax Invoice PDF** -> archived to S3/MinIO + one-tap WhatsApp `send-document`.

---

## 6. Purchasing, Moving-Average Inventory & Fixed Equipment (Section 17)

- **Three-Way Purchasing Flow:** `PurchaseOrder (ORDERED)` -> `GoodsReceiptNote (GRN)` (updates `WarehouseStock` & `StockLedgerEntry` using **Weighted Moving Average Cost** and debits `1200 Inventory` vs `2090 GRN Not Billed` or direct `PurchaseBill`) -> `PurchaseBill (POSTED)` verifies qty/rate variance and books `2010 AP` + `1310/1320 Input GST`.
- **Moving-Average Cost Formula:**
  $$\text{NewAvgCost} = \frac{\text{OldQty} \times \text{OldAvgCost} + \text{ReceiptQty} \times \text{ReceiptUnitCost}}{\text{OldQty} + \text{ReceiptQty}}$$
  On sale/consumption: reduces `qtyOnHand` at current `NewAvgCost`, debits `5010 COGS`, credits `1200 Inventory`.
- **Equipment Fixed Asset & Maintenance:** Track serial number, vendor warranty, AMC renewal date, preventive service checklist, downtime cost, and automated monthly **SLM/WDV depreciation** posting (`DR 6610 / CR 1519`).

---

## 7. HRMS, Trainer Commissions & Payroll (Section 18)

- **Time & Shifts:** Morning/Evening gym splits (`05:30–11:30`, `16:00–21:30`) supported! Attendance punches flag late arrival beyond configurable grace period (`15m`), early leave, and missing punch-outs.
- **Payroll & Trainer Commissions:**
  - Supports Fixed Salary, Per-Hour Floor Shift, Tiered PT Commission (% of collected PT invoice or per delivered session verified by member check-in/session code — never paid blindly on unpaid/cancelled invoices!), Salary Advance recovery (`CR 1150`), TDS (`CR 2250`), PF/ESIC (`CR 2320`).
  - Claws back unearned commission automatically in next payroll cycle if a PT package is refunded.
- **Single-Click Payroll Posting:** Approval by `OWNER` locks the pay month, generates downloadable PDF Payslips, posts the balanced Accrual Journal Entry, and produces bank disbursement batch export (NEFT/CSV).

---

## 8. Business Intelligence & Unit Economics (Sections 22 & 23)

All KPIs reconcile mathematically with Accounting GL + Subscription logs (explicitly marked `INSUFFICIENT DATA` rather than fabricated when sample window < 1 month):
- **MRR / ARR** = Sum of normalized active monthly recurring subscription values (`3-month ₹6,000 -> ₹2,000 MRR`).
- **Gross & Net Revenue Retention / Monthly Churn %** = `(Expired + Cancelled Subscriptions in Month not renewed within grace) / Active Start-of-Month Count`.
- **CAC (Customer Acquisition Cost)** = `Sum(6310 Marketing Spend in Period) / Count(Converted New Members with Lead Acquisition Source in Period)`.
- **LTV (Lifetime Value)** = `(ARPM × Gross Margin %) / Monthly Churn Rate` (displayed alongside realized historical collected cash per member so new branches with low history don't show inflated infinite LTV!).
- **Branch Occupancy Utilization & Capacity Heatmap** = Live `GymAccessLog` hourly check-ins / `Branch.maxCapacity`.
- **Competitor Price Benchmark Panel** = Reads existing `GymsController` (`Chennai Gym Locations.csv` + `gym-directory.json` verified rates) strictly with source timestamp & URL attribution, clearly badge-labeled `"Public Market Reference — Last Checked YYYY-MM-DD"`.
