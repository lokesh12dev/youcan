# FORGE FITNESS Owner OS — Bank & Cash Management

## 1. Bank & Cash Account Profiles (`BankAccountProfile`)

Each `LegalEntity` auto-seeds 4 default liquid profiles serialized under PostgreSQL transaction-scoped advisory locking (`pg_advisory_xact_lock`):
- `1010` Cash in Hand (Front Desk) (`CASH_COUNTER`)
- `1020` Operating Bank Account (`CURRENT`, default for receipts)
- `1030` Payment Gateway Clearing (`GATEWAY_CLEARING`)
- `1040` Petty Cash Float (`PETTY_CASH`)

Owners/Accountants (`BANK_ACCOUNT_MANAGE`) can create additional accounts (`SAVINGS`, `UPI_CLEARING`, `CARD_CLEARING`, etc.), each auto-provisioning a unique sub-10xx GL `Account` inside the legal entity's COA so live balances derive strictly from `POSTED` GL lines.

## 2. Internal Transfers & Cash Events

- **Internal Transfer (`CashTransfer` -> `DR Dest / CR Source`):** Moves funds between two liquid `10xx` accounts. Uses `JournalSourceType.BANK_TRANSFER`, affects zero P&L (`4xxx`/`5xxx`/`6xxx`) accounts, and excludes internal transfers from net Cash Flow Statement totals.
- **Cash Events (`recordCashEvent`):** Posts `OWNER_CONTRIBUTION` (`DR Bank / CR 3010|3020`), `OWNER_DRAWING` (`DR 3030 / CR Bank`), `BANK_FEE` (`DR 6080 / CR Bank`), `BANK_INTEREST` (`DR Bank / CR 4200`), `CASH_DEPOSIT` (`DR Bank / CR Cash`), and `CASH_WITHDRAWAL` (`DR Cash / CR Bank`).

## 3. Unified Transactions Register & Export

`GET /finance/transactions` aggregates `10xx` `JournalLine` entries with filters (`from`, `to`, `financialAccountId`, `branchId`, `sourceType`, `direction`, `q`, `limit`, `offset`) and exports formula-injection-sanitized CSV via `GET /finance/transactions/export.csv`.
