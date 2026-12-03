# FORGE FITNESS Owner OS — Bank Statement Import & Reconciliation

## 1. CSV Import & Occurrence-Indexed Deduplication

`POST /finance/banking/statements/import` supports flexible column mapping (`Date`, `Description`, `Reference`, `Debit`, `Credit`, or signed `Amount`), multiple date formats (`YYYY-MM-DD`, `DD/MM/YYYY`, `DD-MM-YYYY`, `MM/DD/YYYY`), and `dryRun` preview:
- Row fingerprinting computes a normalized SHA-256 `rowFingerprint` combined with an intra-batch occurrence index (`occIdx`) so two genuinely identical same-day deposits without references (`e.g. 2x ₹1,000.00 walk-in deposits`) are BOTH preserved inside a single statement file, while re-uploading the same file safely skips already-imported rows (`duplicateSkippedCount`).
- Importing statements records `BankStatementLine` rows (`UNMATCHED`) and **never posts accounting entries** (preventing duplicate revenue/expense inflation).

## 2. Human-Confirmed Split-Pane Reconciliation

- `GET /finance/banking/reconciliation/workspace` returns unmatched/partial statement lines alongside unmatched/partial GL lines (`10xx`), deterministic match suggestions (exact amount, reference match, date proximity), and running book vs statement balances.
- `POST /finance/banking/reconciliation/match` supports 1-to-1, 1-to-many, many-to-1, and partial amount matching (`ReconciliationMatch`), rejecting cross-account or over-remaining allocations cleanly.
- `POST /finance/banking/reconciliation/matches/:matchId/unmatch` preserves audit history (`status = UNMATCHED`, `unmatchedByUserId`, `unmatchReason`) rather than deleting match records.
- `POST /finance/banking/reconciliation/finalize` snapshots `BankReconciliation` statement period closing balance, GL closing balance, and computed variance.
