# FORGE FITNESS Owner OS — Loan Management & Amortization

## 1. Loan Disbursement (`DR Bank 10xx / CR 2510 Loan Payable`)

`POST /finance/loans` (`LOAN_MANAGE`) creates a `Loan` record (`FIXED_FLAT`, `REDUCING_BALANCE`, or `MANUAL` terms) and posts `DR Bank / Cash` and `CR 2510 Equipment Loan Payable` (`JournalSourceType.LOAN_DISBURSEMENT`). **Zero income (`4xxx`) is booked**, ensuring borrowed cash never inflates gym revenue or net profit.

## 2. Deterministic Schedule Generation & Waterfall Repayment

- `FIXED_FLAT`: Equal monthly principal (`floor` + remainder on final installment) + fixed flat interest per period.
- `REDUCING_BALANCE`: Monthly PMT calculation using `BigInt` micro-precision `(P * r * (1+r)^n) / ((1+r)^n - 1)`, decomposing each installment into diminishing interest (`6090`) and rising principal (`2510`), adjusting the final installment so cumulative principal equals 100% of `principalPaise`.
- `POST /finance/loans/:loanId/repayments` enforces over-principal protection (`409` if principal repayment exceeds `outstandingPrincipalPaise`), splits the ledger entry strictly into:
  - `DR 2510 Loan Principal Payable` (reduces balance-sheet debt)
  - `DR 6090 Loan Interest Expense` (affects P&L Net Profit below EBITDA)
  - `DR 6080 Bank/Loan Processing Fees` *(if fees > 0)*
  - `CR Operating Bank / Cash`
- **Schedule Waterfall:** Updates installments sequentially (`PENDING -> PARTIAL -> PAID`) using exact principal + interest allocations and marks `Loan.status = CLOSED` once principal reaches `0n`.
