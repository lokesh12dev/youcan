# FORGE FITNESS Owner OS — GST-Configurable Invoice Engine

## 1. Authoritative Server-Side Math (`BigInt`)

`BillingService` ignores client totals and recomputes every `InvoiceLine` server-side using `MoneyHelper.calculateLineTotals`:
- `NONE`: `tax = 0`
- `EXCLUSIVE`: `taxableBase = gross - discount`, `tax = roundHalfUp(taxableBase * rateBps / 10000)`
- `INCLUSIVE`: extracts `taxableBase = roundHalfUp(net * 10000 / (10000 + rateBps))` and `tax = net - taxableBase`, guaranteeing `taxableBase + tax === net` to the single paisa.
- **GST Split:** Intra-state (`isIntraStateSplit !== false`) splits `tax` into `CGST` (`2210`) + `SGST` (`2220`) with exact remainder conservation; inter-state posts `IGST` (`2230`).

## 2. Lifecycle (`DRAFT -> POSTED | CANCELLED`) & Double-Entry Posting

- Drafts (`DRAFT-INV-xxxxxx`) reserve no revenue or receivable in the ledger.
- `POST /finance/invoices/:invoiceId/post` (`INVOICE_POST`) assigns a row-locked legal-entity sequence number (`INV-000001`), posts via `AccountingPostingService`:
  - `DR 1100 Accounts Receivable` (`grandTotal`)
  - `CR 4010..4050` (immediate earned lines) OR `CR 2110 Unearned Membership Revenue` (lines with `deferRevenue = true`)
  - `CR 2210/2220/2230` Output GST liabilities
- If any line defers revenue across multiple months, posting atomically generates a deterministic `RevenueRecognitionSchedule` & monthly `RevenueRecognitionInstallment` rows whose sum equals the deferred base to the exact paisa.
- Cancelling a zero-paid posted invoice reverses its journal atomically (`reverseJournalInTx`) and cancels pending recognition installments (`CREDIT_NOTE` required once payments/recognitions exist).
