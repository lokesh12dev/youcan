# Workstream A API integration checkpoint

Use the `/api/v1` prefix for HTTP. Send the bearer from `POST /auth/login` as `Authorization: Bearer <token>`. The Owner web session uses its existing BFF cookie contract. The server derives the acting account from the bearer and confirms roles and scoped permissions before accessing data. The individual pilot keeps workspace features disabled by default.

| Surface | Existing contract |
| --- | --- |
| Authentication | `POST /auth/register` issues client accounts only. `POST /auth/login` accepts `identifier` and `password`. `GET /auth/me` and `PATCH /auth/me` are for the authenticated account. `POST /auth/logout` revokes the token. |
| Workouts | `/workouts/plans`, `/workouts/sessions` and `/workouts/prs` derive ownership from the bearer. Keep a stable client ID across offline write retries. |
| Nutrition | `GET /learn/recipes` and `GET /learn/diet-plans` use catalog data. `/learn/food-logs` is per account and supports stable client IDs for retries. |
| Camera | `GET /form/sessions` and `POST /form/sessions` store summaries. No image ingestion or server pose inference is available. |
| Owner | `GET /owner/context` exposes organization memberships, branches and permissions. Owner API routes require both workspace flags and enforce organization and branch scope. |
| Private coaching | `GET /space/trainer/roster`, `POST /space/trainer/allocate`, `GET/POST /space/messages` and `POST /space/messages/:id/read` are pilot gated. Roster and card behavior are further described below as changes are verified. |

Use 401 as an authentication failure, 403 for a feature gate or access denial and 409 for a conflict. Preserve visible error and empty states. Client, Trainer and Owner have separate data boundaries. A trainer card never implies permission to query the member's fitness or nutrition records.


## Private coaching contract

`GET /space/member/coaches` is for clients. Each item provides `membershipId`, `trainerId`, `trainerName`, `gymId` and `gymName`. Trainers still use `GET /space/trainer/roster` for assigned client rows. Both exclude expired assignments.

Pass the selected `gymId` to message reads and writes and trainer allocation. If the pair shares exactly one active training assignment the server can infer the gym. An unassigned, expired, ambiguous or unrelated gym returns 403. Messages predating gym scoping that have no gym are retained in storage and excluded from these views. Message read acknowledgements are only for the recipient and repeat requests preserve the first read time.

Connect Socket.IO to namespace `/space` with `auth.token`. Send `typing` with `receiverId`, `gymId` and boolean `isTyping`, or `message:send` with the same fields as the REST creation payload. The server validates the active assignment and session. Client identity fields in requests are unnecessary. Legacy Flutter SpaceService needs bearer and gym integration before enabling the workspace.

## Instagram webhook contract

Scoped and global webhook routes verify the signature over the request bytes and resolve the provider account in the signed event. A mismatched scoped account returns a result with status `NO_CHANNEL_ACCOUNT`. A repeated event returns `DUPLICATE_SKIPPED`. Duplicate delivery and CRM mutation share a transaction. A conversation with no matched configured branch stays unassigned and makes no branch-scoped CRM lead automatically.

## Phase 8 inventory setup

The paths below use the existing Owner workspace flags and permissions. They provide master records for future purchasing and stock operations.

| Method and path under /owner/organizations/:orgId | Contract |
| --- | --- |
| GET /inventory/products | Requires INVENTORY_READ. Lists organization products in SKU order. An item has id, organizationId, sku, name, unit and createdAt. |
| POST /inventory/products | Requires INVENTORY_WRITE and all-branch scope because products are shared across the organization. Send sku, name and unit. |
| GET /branches/:branchId/inventory/warehouses | Requires INVENTORY_READ and access to the requested branch. Lists warehouses in code order. An item has id, organizationId, branchId, code, name and createdAt. |
| POST /branches/:branchId/inventory/warehouses | Requires INVENTORY_WRITE and access to the requested branch. Send code and name. |

Lists return `{items, nextCursor}`. Pass the previous cursor as `after` and an optional integer `limit` between 1 and 100. The default is 50. SKU and warehouse codes are normalized to uppercase and accept letters, digits, dots, underscores and hyphens. Duplicate codes return 409 within their respective scopes. A record carries no stock balance. Stock and financial postings have separate acceptance gates.

## Branch handoff

Review `codex/forge-workstream-a` against recovery revision `00d4dc6` for backend integration. This worktree contains no Flutter or owner web source changes. The historical `codex/forge-takeover` branch has a separate migration also numbered `0011`. If any of its changes are later approved, reconcile the migration directories and test the resulting sequence on clean PostgreSQL before publishing the integration revision.
