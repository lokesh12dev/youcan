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
