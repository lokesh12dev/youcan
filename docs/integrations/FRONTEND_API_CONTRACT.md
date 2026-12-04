# OpenCode integration contract

HTTP routes are relative to `/api/v1`. Keep using the current FORGE bearer and `GET /auth/me` for identity, role and profile. `PATCH /auth/me` retains its current fields. Clerk flows are planned and require approval.

| Endpoint | Request and response |
| --- | --- |
| POST /media/uploads | JSON `{purpose, sha256, bytes, category?, gymId?, peerId?}`. Purposes are AVATAR, COACHING_ATTACHMENT and CATALOG. Returns `{asset, uploadToken, expiresAt?}`. An existing finished record returns a null token. |
| POST /media/uploads/:id/complete | Multipart with exactly one `file` field and the `X-Forge-Media-Upload` header. Returns the ready asset with verified MIME, format, byte count, dimensions, optional duration, provider and content path. |
| GET /media/:id | Returns metadata and an optional `cdn` object for approved published catalog files. |
| GET /media/:id/content | Returns verified bytes. Send the bearer, including on player range requests. Single-range requests return 206 or 416. A CDN error can fall back to this path. |
| DELETE /media/:id | Owner deletes a private or staging copy. Returns 204. Published catalog assets require operator withdrawal before local deletion. |
| POST /media/:id/publish | Designated owner publisher only. Exact catalog approval plus Cloudinary enablement and server credentials are required. |
| GET /media/catalog/usage | Designated publisher only. Returns FORGE publication count and original bytes against local caps. |

For private avatar rendering, use an authenticated byte fetch. This checkpoint does not replace `User.avatarUrl` or bundle an approved avatar into a different screen. Coaching can carry the media ID in existing card or message metadata. Both participants must remain assigned at the same gym to retrieve it. The sender can delete their own local attachment even after the assignment ends. Exercise or recipe cards may use a vetted catalog ID once OpenCode maps it to the approved asset manifest. Retain the current bundled exercise and nutrition routes before integration.

Use client-side byte progress from the multipart request. Display 401 for invalid authentication or ticket, 403 for missing approval or scope, 404 for unavailable or private assets, 409 for conflict or expired reservation, 413 for size or quota limits, 422 for invalid bytes, and 502/503 for the optional provider. Retry an interrupted upload with the same reservation while it remains valid.

## Supplier ledger

`GET /owner/organizations/:orgId/finance/suppliers/:supplierId/ledger` requires `DEBT_READ` and an authorized branch for branch-scoped staff. Query options are `asOf` (YYYY-MM-DD), `branchId`, `limit` (1–100) and `after`. Returns supplier details, payable items, `statusAsOf`, settlement history, aging totals and `nextCursor`. Totals are for all matching records, not just the displayed page. It reads existing payable and settlement records. Supplier payments continue through `POST /finance/debt/payables/:payableId/settle` and the existing journal engine.

## Instagram development contract

The existing OAuth callback accepts a state once, for the initiating actor and approved branch. A reused state returns 409. A live code returns 403 while the live flag is off. Simulated health commands verified locally include `EXPIRE_TOKEN`, `REFRESH_TOKEN` and `DISCONNECT`. Health changes require access to the account's assigned branches. Existing organization and private member scopes remain in effect.
