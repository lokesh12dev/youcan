# FORGE FITNESS Owner OS — Phase 3 API Contract (`/owner/organizations/:orgId/finance`)

All routes enforce `JwtAuthGuard`, `PilotFeatureGuard` (`ENABLE_PHASE2_WORKSPACES=true`, `ENABLE_OWNER_CONSOLE=true`), and `OwnerRbacGuard` (`@RequireOwnerPermissions`). All money inputs pass integer string `amountPaiseStr` and return `LosslessMoneyDto` (`amountPaiseStr`, `amountDecimal`, `currency`, `currencyExponent`, `formatted`).

## 1. Attachments
- `POST /attachments` (`ATTACHMENT_READ`, `EXPENSE_SUBMIT`) — Multipart upload (max 10 MB; `PNG/JPEG/WEBP/PDF` magic-byte verified)
- `GET /attachments/:attachmentId` (`ATTACHMENT_READ`) — Authenticated binary download

## 2. Banking, Cash & Reconciliation
- `GET /banking/accounts` (`TRANSACTIONS_READ`), `POST /banking/accounts` (`BANK_ACCOUNT_MANAGE`), `PATCH /banking/accounts/:accountId` (`BANK_ACCOUNT_MANAGE`)
- `GET /banking/transfers` (`TRANSACTIONS_READ`), `POST /banking/transfers` (`BANK_TRANSFER`)
- `POST /banking/cash-events` (`BANK_ACCOUNT_MANAGE`)
- `GET /transactions` (`TRANSACTIONS_READ`), `GET /transactions/export.csv` (`TRANSACTIONS_READ`)
- `POST /banking/statements/import` (`BANK_STATEMENT_IMPORT`)
- `GET /banking/reconciliation/workspace` (`TRANSACTIONS_READ`)
- `POST /banking/reconciliation/match` (`BANK_RECONCILE`)
- `POST /banking/reconciliation/matches/:matchId/unmatch` (`BANK_RECONCILE`)
- `POST /banking/reconciliation/finalize` (`BANK_RECONCILE`)

## 3. Debt Center & Loans
- `GET /debt/overview` (`DEBT_READ`), `GET /debt/receivables` (`DEBT_READ`), `GET /debt/payables` (`DEBT_READ`)
- `POST /debt/payables/:payableId/settle` (`EXPENSE_POST`)
- `GET /loans` (`DEBT_READ`), `POST /loans` (`LOAN_MANAGE`), `GET /loans/:loanId` (`DEBT_READ`), `POST /loans/:loanId/repayments` (`LOAN_MANAGE`)

## 4. Expenses, Recurring, Budgets & Profit Tracker
- `GET /expenses/categories` (`DEBT_READ`), `GET /suppliers` (`DEBT_READ`), `POST /suppliers` (`EXPENSE_SUBMIT`)
- `GET /expenses` (`DEBT_READ`), `POST /expenses` (`EXPENSE_SUBMIT`)
- `POST /expenses/:expenseId/submit` (`EXPENSE_SUBMIT`), `POST /expenses/:expenseId/post` (`EXPENSE_APPROVE`, `EXPENSE_POST`), `POST /expenses/:expenseId/reject` (`EXPENSE_APPROVE`), `POST /expenses/:expenseId/reverse` (`EXPENSE_POST`)
- `GET /expenses/recurring` (`DEBT_READ`), `POST /expenses/recurring` (`EXPENSE_SUBMIT`), `POST /expenses/recurring/:templateId/generate-draft` (`EXPENSE_SUBMIT`)
- `GET /budgets` (`DEBT_READ`), `POST /budgets` (`BUDGET_MANAGE`), `GET /budgets/:budgetId/variance` (`DEBT_READ`)
- `GET /performance/profit-tracker` (`ACCOUNTING_READ`)

## 5. Clients, Plans, Billing, Payments, Credits & Providers
- `GET /customers/check-duplicate-phone` (`CUSTOMER_READ`), `GET /customers` (`CUSTOMER_READ`), `POST /customers` (`CUSTOMER_CREATE`), `PATCH /customers/:customerId` (`CUSTOMER_UPDATE`), `GET /customers/:customerId/360` (`CUSTOMER_READ`), `POST /customers/:customerId/commitments` (`CUSTOMER_UPDATE`)
- `GET /membership-plans` (`BILLING_READ`), `POST /membership-plans` (`PLAN_MANAGE`)
- `GET /membership-contracts` (`BILLING_READ`), `POST /membership-contracts` (`BILLING_WRITE`)
- `GET /invoices` (`BILLING_READ`), `POST /invoices` (`INVOICE_CREATE`), `GET /invoices/:invoiceId` (`BILLING_READ`), `POST /invoices/:invoiceId/post` (`INVOICE_POST`), `POST /invoices/:invoiceId/cancel` (`INVOICE_POST`), `GET /invoices/:invoiceId/pdf` (`BILLING_READ`), `POST /invoices/:invoiceId/upi-qr` (`BILLING_READ`), `POST /invoices/:invoiceId/whatsapp-notice` (`BILLING_READ`)
- `GET /revenue-schedules` (`BILLING_READ`), `POST /revenue-schedules/recognize` (`REVENUE_RECOG_RUN`)
- `GET /payments` (`BILLING_READ`), `POST /payments` (`PAYMENT_RECORD`), `POST /payments/:paymentId/verify` (`PAYMENT_VERIFY`), `POST /payments/:paymentId/allocate` (`PAYMENT_ALLOCATE`), `GET /payments/:paymentId/receipt.pdf` (`BILLING_READ`)
- `GET /credit-notes` (`BILLING_READ`), `POST /credit-notes` (`CREDIT_NOTE_APPROVE`), `POST /credit-notes/:creditNoteId/post` (`CREDIT_NOTE_APPROVE`)
- `GET /refunds` (`BILLING_READ`), `POST /refunds` (`REFUND_APPROVE`), `POST /refunds/:refundId/post` (`REFUND_APPROVE`)
- `GET /payment-providers` (`BILLING_READ`), `POST /payment-providers` (`BANK_ACCOUNT_MANAGE`), `POST /payment-providers/sandbox-webhook` (`PAYMENT_VERIFY`)
