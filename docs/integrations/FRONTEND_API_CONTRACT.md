# OpenCode integration contract

HTTP routes are relative to `/api/v1`. Keep using the current FORGE bearer and `GET /auth/me` for identity, role and profile. `PATCH /auth/me` retains its current fields. The Clerk adapter is available for isolated development QA.

## Clerk development authentication

Registration, verification, password sign-in and password recovery run in Clerk. After Clerk issues an active session, send its current token as `Authorization: Clerk <session-token>` for the FORGE HTTP API. Request a fresh session token from Clerk on restore. `GET /auth/me` returns the existing FORGE identity and effective app role. Legacy sign-in continues to use `Authorization: Bearer <forge-token>`.

| Endpoint | Request and response |
| --- | --- |
| POST /auth/clerk/enroll | Use the Clerk authorization header. A verified synthetic subject approved as `NEW_CLIENT` receives `{userId, linked: true}` and a PostgreSQL `CLIENT` role. The same request returns the same ID. |
| POST /auth/clerk/link | Send a FORGE bearer issued in the past five minutes plus `X-Forge-Clerk-Token: <session-token>`. The allowlist must pair this exact Clerk subject with the signed-in FORGE user ID. Returns `{userId, linked: true}`. |
| POST /auth/logout | For Clerk authorization, revokes the FORGE session locally and requests Clerk revocation. Returns `{loggedOut: true, providerRevoked}`. A false provider result requires the caller to complete provider sign-out. |
| POST /auth/clerk/webhook | Server-to-server. Requires the selected Clerk instance and a verified signature over the original request bytes. Session removal and user deletion revoke Clerk access. Linked FORGE records are preserved. |

The adapter returns 404 when disabled, 401 for invalid or revoked tokens and unlinked identities, 403 for an unverified synthetic address or unauthorized link, 409 for an identity or email conflict, and 503 for unavailable provider configuration or session lookup. Keep the user signed out if restore fails. Existing real-time sockets still use FORGE bearer tokens.

Set the server-only environment in `forge-backend/.env.example` for a loopback PostgreSQL database named `forge_test`. Use the selected development instance, include the frontend origin in `FORGE_CLERK_DEV_AUTHORIZED_PARTIES`, and make each synthetic primary email a verified `forge-qa-…+clerk_test@example.com` address. Keep the Clerk secret and webhook signing key on the server. The frontend test instance must provide an origin claim in its Clerk session token. The local fixture tests do not establish whether the selected instance or the Flutter SDK flow meets this requirement.

## Media

| Endpoint | Request and response |
| --- | --- |
| POST /media/uploads | JSON `{purpose, sha256, bytes, category?, gymId?, peerId?}`. Purposes are AVATAR, COACHING_ATTACHMENT and CATALOG. Returns `{asset, uploadToken, expiresAt?}`. An existing finished record returns a null token. |
| POST /media/uploads/:id/complete | Multipart with exactly one `file` field and the `X-Forge-Media-Upload` header. Returns the ready asset with verified MIME, format, byte count, dimensions, optional duration, provider and content path. |
| GET /media/:id | Returns metadata and an optional `cdn` object for approved published catalog files. |
| GET /media/:id/content | Returns verified bytes. Send the bearer, including on player range requests. Single-range requests return 206 or 416. A CDN error can fall back to this path. Published assets return the versioned original CDN URL. Optional transformed URLs are disabled by default. |
| DELETE /media/:id | Owner deletes a private or staging copy. Returns 204. Published catalog assets require operator withdrawal before local deletion. |
| POST /media/:id/publish | Designated owner publisher only. Exact catalog approval plus Cloudinary enablement and server credentials are required. |
| GET /media/catalog/usage | Designated publisher only. Returns FORGE publication count and original bytes against local caps. |

For private avatar rendering, use an authenticated byte fetch. This checkpoint does not replace `User.avatarUrl` or bundle an approved avatar into a different screen. Coaching can carry the media ID in existing card or message metadata. Both participants must remain assigned at the same gym to retrieve it. The sender can delete their own local attachment even after the assignment ends. Exercise or recipe cards may use a vetted catalog ID once OpenCode maps it to the approved asset manifest. Retain the current bundled exercise and nutrition routes before integration.

Use client-side byte progress from the multipart request. Display 401 for invalid authentication or ticket, 403 for missing approval or scope, 404 for unavailable or private assets, 409 for conflict or expired reservation, 413 for size or quota limits, 422 for invalid bytes, and 502/503 for the optional provider. Retry an interrupted upload with the same reservation while it remains valid.

## Supplier ledger

`GET /owner/organizations/:orgId/finance/suppliers/:supplierId/ledger` requires `DEBT_READ` and an authorized branch for branch-scoped staff. Query options are `asOf` (YYYY-MM-DD), `branchId`, `limit` (1–100) and `after`. Returns supplier details, payable items, `statusAsOf`, settlement history, aging totals and `nextCursor`. Totals are for all matching records, not just the displayed page. It reads existing payable and settlement records. Supplier payments continue through `POST /finance/debt/payables/:payableId/settle` and the existing journal engine.

## Instagram development contract

The existing OAuth callback accepts a state once, for the initiating actor and approved branch. A reused state returns 409. A live code returns 403 while the live flag is off. Simulated health commands verified locally include `EXPIRE_TOKEN`, `REFRESH_TOKEN` and `DISCONNECT`. Health changes require access to the account's assigned branches. Existing organization and private member scopes remain in effect.

The Meta lifecycle callbacks accept signed provider requests. A repeated payload returns the same confirmation. Deauthorization disconnects the channel. Data deletion creates a `RECEIVED` compliance request after credential revocation. The callback URL now resolves to a code-gated backend status endpoint that returns only the request state. Retention review and data purge are pending.

## Purchase requests and orders

The following paths start at `/owner/organizations/:orgId/branches/:branchId/purchasing/requests`. All requests require organization membership, branch access and the indicated permission.

| Method and path | Permission | Contract |
| --- | --- | --- |
| GET / | `PURCHASING_READ` | Optional `status`, `after` and `limit` (1–100). Returns `{items, nextCursor}`. |
| GET /:id | `PURCHASING_READ` | Returns one scoped request, product and quantity snapshots, the approval decision, and the attached order when present. |
| POST / | `PURCHASING_WRITE` | Send `{idempotencyKey, notes?, lines: [{productId, quantityMilli}]}`. Use 1000 milliunits per unit. Resubmitting the same normalized request returns the same ID. |
| POST /:id/decision | `PURCHASING_APPROVE` | Send `{status: "APPROVED" \| "REJECTED", reason?}`. Rejection requires a reason. This permission is held by the organization owner. |
| POST /:id/order | `PURCHASING_WRITE` | Send `{supplierId, lines: [{requestLineId, unitPriceMinor}]}` with every approved request line. The supplier must be active in the branch's legal entity. Returns the attached order. |

Price and total minor units are decimal strings. Line totals round half up from milliunit quantities. The order total is the sum of the rounded line totals. Issuing the same order concurrently returns the same order ID. Changed payloads on reused request keys and changes to issued orders return 409. Submissions, decisions and orders do not post journals or create payables.

## Goods receipts and stock

Use the same owner organization and branch prefix. `POST /purchasing/orders/:orderId/receipts` requires `PURCHASING_WRITE` and `INVENTORY_WRITE`. Send `{idempotencyKey, warehouseId, receivedDate, supplierDeliveryReference?, lines: [{orderLineId, quantityMilli}]}`. Dates use YYYY-MM-DD in an open fiscal period. The warehouse must belong to the order's branch. The same payload and key return the same receipt. Over-receipts and changed replays return 409. The response contains receipt and line IDs, `totalMinor`, each line's `receivedCostMinor`, and `journalId` when the receipt has value.

`GET /purchasing/orders/:orderId/receipts` requires `PURCHASING_READ`. `GET /inventory/warehouses/:warehouseId/stock` requires `INVENTORY_READ` and supports an `after` product cursor. It returns `{items, nextCursor}`, with quantity and value as decimal strings. Partial receipts allocate cumulative rounding so the sum of receipts equals the order line. Positive-value receipts debit Inventory (1200) and credit Goods Received Not Billed (2090) in the existing accounting engine.

## Purchase bills and supplier settlement

Within the owner organization and branch prefix, `POST /purchasing/orders/:orderId/bills` requires `PURCHASING_BILL_POST`, granted to owners and accountants. Send `{idempotencyKey, supplierInvoiceNumber, invoiceDate, dueDate, postingDate, totalMinor, lines: [{receiptLineId, quantityMilli, unitPriceMinor, netMinor}]}`. Bills require an exact match after returns. For tax-exclusive invoices, include `taxCodeId` and declared `taxMinor` on each taxed line. The entity’s tax code determines the expected amount, and `totalMinor` includes tax. Match each whole, unbilled receipt line with the original PO unit price, receipt quantity and allocated receipt cost. The separate `postingDate` must be on or after the invoice and matched receipt dates and within an open fiscal period. Monetary values are decimal strings. Reused receipt lines, duplicate supplier invoice numbers and price, quantity or total variances return 409.

Bills debit Goods Received Not Billed (2090), credit Accounts Payable (2010), and return `payableId` for the existing supplier settlement route. `GET /purchasing/orders/:orderId/bills` requires `PURCHASING_READ` and `DEBT_READ` and returns `{items, nextCursor}` with current payable balances and status. Tax-inclusive bills, partial billing of a single receipt line, billed supplier returns and variance tolerance remain pending.

## Warehouse and branch transfers

`POST /owner/organizations/:orgId/branches/:branchId/inventory/warehouses/:warehouseId/transfers` requires inventory write access at both branches. Send `{idempotencyKey, destinationWarehouseId, postingDate, note?, lines: [{productId, quantityMilli}]}`. Returns the transfer ID, paired movements, exact `totalValueMinor` and a `journalId` for a valued transfer between branches of the same legal entity. Same-branch warehouse transfers keep the branch GL unchanged. The transfer carries the source warehouse's moving-average value into the destination. A locked period, conflicting retry, insufficient stock or a posting date before a later movement prevents mutation. Intercompany transfers are outside this endpoint.

`GET /owner/organizations/:orgId/branches/:branchId/inventory/warehouses/:warehouseId/movements` requires `INVENTORY_READ`, accepts an optional `after` cursor and returns `{items, nextCursor}`. Quantity and value deltas are signed decimal strings.

## Stock issues and physical counts

Under the warehouse path above, `POST /issues` requires `INVENTORY_WRITE`. Send `{idempotencyKey, postingDate, reason, lines: [{productId, quantityMilli}]}` for stock consumed in operations. A valued issue debits Inventory Consumption (6120) and credits Inventory (1200).

`POST /counts` requires `INVENTORY_RECONCILE`, granted to owners and accountants. Send `{idempotencyKey, postingDate, reason, lines: [{productId, expectedQuantityMilli, countedQuantityMilli, unitCostMinor?}]}`. Send the count quantities as decimal strings. Capture the expected quantity when starting the physical count. A stale expected quantity returns 409. Supply a minor-unit cost only when a count introduces a positive quantity at a zero-stock location. Count increases and decreases post through Inventory Count Variance (6130), with an immutable movement for every changed quantity. Unchanged counts are recorded with `journalId: null`.

## Retail sales

Under the warehouse path above, GET and POST `/retail-sales` require `RETAIL_SALE_POST`. POST accepts `{idempotencyKey, financialAccountId, postingDate, paymentReference?, lines: [{productId, quantityMilli, unitPriceMinor}]}`. It records an already-collected retail sale against an authorized cash or bank account. A line can carry a `taxCodeId` for configured tax-exclusive pricing. The returned total includes tax. It returns the retail document number, sales total, COGS and journal ID. The journal records cash or bank, merchandise revenue and moving-average COGS in one transaction with the stock deduction. GET uses an optional `after` cursor. This endpoint does not initiate a payment or send an invoice.

## Equipment and fixed assets

Use `/owner/organizations/:orgId/branches/:branchId/equipment`. Register an asset with `{assetTag, name, serialNumber?}`. Equipment read access exposes operational fields only. Maintenance accepts `{idempotencyKey, date, title, detail?, nextServiceDate?, resultingStatus}` under `/:id/maintenance`. Valid resulting statuses are `ACTIVE` and `OUT_OF_SERVICE`.

Owners and accountants with `EQUIPMENT_FINANCE` can use the following endpoints:

| Method and path | Contract |
| --- | --- |
| GET /:id/financials | Returns cost, residual, accumulated depreciation, carrying value and linked posting records. |
| POST /:id/capitalization | Send `{idempotencyKey, date, acquisitionMinor, residualMinor, usefulLifeMonths, financialAccountId}`. Records a paid acquisition already made through the designated cash or bank account. |
| POST /:id/depreciation | Send `{idempotencyKey, date}` on the next scheduled month-end. Straight-line depreciation begins with the first full month of service. The first month qualifies when service starts on day one. |
| POST /:id/disposal | Send `{idempotencyKey, date, proceedsMinor, financialAccountId?}`. Provide a cash or bank account for proceeds greater than zero. Earlier months must be depreciated before disposal. |

Amounts are decimal strings. Financial postings use the existing journal engine and fiscal-period guard. Write-down methods, automated monthly jobs and unpaid capitalization remain open.

## Purchase returns

Use `/owner/organizations/:orgId/branches/:branchId/purchasing/receipts/:receiptId/returns`. POST requires `PURCHASING_WRITE` and `INVENTORY_WRITE`. Send `{idempotencyKey, postingDate, reason, lines: [{receiptLineId, quantityMilli}]}`. A return reduces the original receipt warehouse using moving-average cost and reverses the corresponding unbilled vendor accrual. Account 6140 records any valuation difference. The next exact-match bill uses the remaining receipt quantity and net receipt cost. GET requires `PURCHASING_READ` and supports `after`. Returns against already billed quantities require a future supplier credit workflow. Returned quantities do not reopen the original purchase order for replacement stock.

## Phase 9 staff and shifts

Use `/owner/organizations/:orgId/branches/:branchId/hr/employees`. GET requires `HR_READ`. POST requires `HR_WRITE` and accepts `{code, fullName, jobTitle, hiredOn}`. `GET /:id/shifts` returns attendance records for authorized viewers. `POST /:id/shifts` takes `{idempotencyKey, startsAt, endsAt}` using timestamps with time zone offsets. Hire dates are compared against the shift's date in the branch time zone.

`POST /:id/shifts/:shiftId/attendance` requires `HR_WRITE` and takes `{absent, checkedInAt?, checkedOutAt?, note?}`. Both timestamps are required for completed attendance. An absence requires no timestamps and a completed shift. The API rejects overlap and conflicting retries. Staff management remains separate from member attendance and private fitness data.

## Phase 9 payroll accrual and payslips

Use `/owner/organizations/:orgId/branches/:branchId/hr/payroll`. POST requires `PAYROLL_PREPARE` and takes `{month, expectedRevision?, lines: [{employeeId, grossMinor, withholdingMinor}]}`. One draft is allowed per branch and month. To revise amounts, submit the current revision. Gross pay and approved TDS are supplied as exact minor-unit strings.

`POST /:id/approve` requires owner payroll approval and takes `{expectedRevision}`. Approval after month-end posts the accrual in the existing ledger if the fiscal period is open. The run becomes immutable. Approval retries return the same journal. `GET /` and `GET /:id` require `PAYROLL_READ`. `GET /:id/payslips/:employeeId` returns an authenticated PDF for a posted run. The accrual creates a salary payable in the ledger. Disbursement, attendance-based salary, other deductions and trainer commissions remain open.
