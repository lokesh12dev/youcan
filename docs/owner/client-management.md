# FORGE FITNESS Owner OS — Client Management & Privacy Firewall

## 1. Customer Directory (`Customer`) & Household-Safe Phones

- Clients (`WALK_IN` or `LINKED_USER`) hold a unique internal `id` and organization-scoped sequential code (`CUST-000001`).
- Phone normalization (`normalizePhone`) removes formatting (`spaces`, `-`, `(`, `)`), querying a non-unique composite index (`organizationId`, `phoneNormalized`).
- **No Auto-Merge / Household Safety:** When a new client shares a phone number with existing household members (e.g., spouse or parent/child), `POST /finance/customers` and `GET /finance/customers/check-duplicate-phone` return `duplicatePhoneWarnings[]` without blocking signup or merging profiles.

## 2. Member Privacy Firewall (`linkedUserId` & Client 360)

- Linking a `Customer` to a mobile app `User` (`linkedUserId`) syncs basic `GymMembership` entitlement state on contract activation — it **never** exposes personal `WorkoutSession`, `WorkoutPlan`, `FoodLog`, `FormSession`, or `/space` direct coaching messages.
- `GET /finance/customers/:customerId/360` returns financial obligations (`invoices`, `payments`, `commitments`, `contracts`, `creditNotes`, `refunds`, unallocated `2120` balance, receipts/attachments) with an explicit privacy notice.

## 3. Financial Attachments (`FinancialAttachment`)

Client profile photos and expense/payment proof uploads (`POST /finance/attachments`) are stored outside public web roots in `.private_uploads/` (`.private_uploads_test/` in test runs), validated by magic bytes (`PNG`, `JPEG`, `WEBP`, `PDF`), SHA-256 hashed, and streamed strictly through `GET /finance/attachments/:attachmentId` after `ATTACHMENT_READ` RBAC + org verification.
