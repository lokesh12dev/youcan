# Integration test evidence

Workstream A continued from `1391027` in its original separate worktree. The recovered application and OpenCode's frontend source were preserved. The isolated PostgreSQL cluster used database `forge_test` on loopback port 55445 and applied 12 migrations.

| Scope | Evidence |
| --- | --- |
| Media API | Local upload, server checksum and decoding, invalid media, duplicate reservation, private avatar access, byte-range delivery, recipient authorization, expired assignment, approved catalog staging, provider disabled and local fallback. |
| Instagram | Simulator and signed inbound regression, callback concurrency, live callback refusal, default branch, token expiry, refresh and disconnection. Provider live account workflows and complete lifecycle and deletion acceptance remain open. |
| Financial regression | Supplier historical balances and posted settlement, cross-organization denial, existing finance/GL reconciliation and CRM suites. |
| Flutter | Analyze and all 27 tests passed, including the offline vault, replay, rejected credentials and 390×844 layout tests. No Clerk or Cloudinary client adapter was installed. |
| Owner web | Lint returned 0 errors and two existing warnings. Build and TypeScript passed. There was no UI source change. |
| Account and device scope | This checkpoint made no calls using live Clerk or Cloudinary credentials. Clerk development login, provider-backed media delivery, new mobile media UI and complete iOS acceptance are open. Android member sign-in and restart were previously verified at `1391027`. |

Follow [the frontend contract](FRONTEND_API_CONTRACT.md) and [Clerk migration approval](CLERK_MIGRATION_PLAN.md).

Final commands passed: Prisma validate, generate, migrate deploy and migrate status; backend TypeScript and Nest build; 25 backend unit tests and 44 backend E2E tests across 14 suites. The targeted media, Instagram and supplier finance suites passed 12 tests, and the final full suite included the publisher quota and usage checks.

## Workstream A regression, 2026-12-05

The isolated backend checkpoint replayed 24 PostgreSQL migrations and passed 53 E2E and 28 unit tests after the NestJS and CSV parser upgrade. Type checking, the production build and both HTTP readiness probes passed. The production npm audit reported zero findings. Flutter analysis and 27 tests passed. Owner web lint, build and type checking passed with two existing lint warnings.

Fixture evidence covers Clerk linking and role isolation, Cloudinary publisher validation, the Meta Unified Inbox simulator, and branch-scoped purchasing, stock, equipment and payroll. The selected Clerk and Cloudinary accounts still require authenticated access. Real messaging, production payments and deployment were disabled throughout QA.
