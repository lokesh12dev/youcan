# FORGE FITNESS Owner OS — Debt Center Architecture

## 1. Unified Debt & Obligations Position

`GET /finance/debt/overview` aggregates live organizational debt & credit exposure optionally reconstructed at any historical `?asOf=YYYY-MM-DD` date:
- **Receivables (`AR`, GL `1100`):** Total open invoice obligations minus post-dated payments/credits as of `asOf`.
- **Payables (`AP`, GL `2010`):** Total unpaid vendor `PayableDocument` obligations (`PENDING`, `PARTIALLY_PAID`, `OVERDUE`).
- **Loans (`2510`):** Total outstanding `Loan.outstandingPrincipalPaise` (`non-revenue liability`).
- **Customer Advances (`2120`):** Unallocated verified customer prepayments awaiting invoice application or refund.

## 2. Subledger-to-GL Control Reconciliation

`DebtService` computes live GL balances for control accounts `1100` (`DEBIT`-normal), `2010` (`CREDIT`-normal), and `2510` (`CREDIT`-normal) as of `asOf` and compares each against its transactional subledger sum (`difference === 0n` -> `isReconciled: true`), surfacing any manual-journal discrepancy honestly rather than hiding or auto-plugging it.
