# FORGE FITNESS Owner Phase 5 — CRM Architecture & Design Specification

**Last Updated:** 2026-12-03  
**Migration Target:** `0008_owner_phase5_crm` (PostgreSQL 16)  
**Pilot Guardrails Preserved:** `ENABLE_PHASE2_WORKSPACES=false`, `ENABLE_OWNER_CONSOLE=false`, `ENABLE_OPENWA_LIVE=false`, `ENABLE_INSTAGRAM_LIVE=false` in default `.env`.

---

## 1. Competitor & Open-Source Reference Comparison

| Reference | Useful Features Studied | FORGE Adaptation | Reuse Approach | Verified License & Attribution |
| :--- | :--- | :--- | :--- | :--- |
| **Venti CRM** (`twentymobilecrm.luciosoft.com`, `adlucio87/TwentyMobile`) | Compact mobile CRM cards, quick floor actions, fast search, timeline summaries, mobile stage switching, low-friction capture | `PocketCrmTab` (`Today`, `Pipeline`, `Leads`, `Tasks`, `Trials`) integrated inside `PocketOwnerShell` (`390×844` mobile-first) | UX concepts only (Flutter clean-room built on `ForgeApiClient`) | **Open-source companion for Twenty** (interoperates with AGPL-3.0 Twenty; no external code copied) |
| **Twenty CRM** (`twentyhq/twenty`) | Contact-vs-Opportunity separation, saved views, configurable custom fields, rich record detail drawers, unified timelines, workspace RBAC | `CrmContact`/`CrmDeal`/`CrmCustomFieldDefinition`/`CrmSavedView`/`CrmActivity` in NestJS + Prisma | Architectural & UI patterns only — zero source copied | **AGPL-3.0** (+ Enterprise modules); copying server/client source avoided to prevent AGPL SaaS copyleft obligations |
| **Frappe CRM** (`frappe/crm`) | Multi-stage Kanban with drag-and-drop transitions, SLA timers, Round-Robin assignment rules, multi-channel activity thread, Lead->Deal/Customer conversion | `CrmPipeline`/`CrmPipelineStage`/`CrmSlaPolicy`/`CrmAssignmentRule`/`CrmLeadConversion` | Clean-room TypeScript implementation inside `forge-backend/` | **AGPL-3.0** (`frappe/crm`) / **MIT** (`frappe/frappe`); clean-room only |
| **ERPNext** (`frappe/erpnext`) | Customer master, non-posting Quotations, immutable Sales Invoices, Payment Allocation separation, sales analytics vs GL revenue separation | Non-posting `CrmQuotation` -> `BillingService` Invoices -> `AccountingPostingService` Journals | Domain separation concepts only | **GPL-3.0**; strict domain decoupling without copying Python/MariaDB code |
| **OpenWA** (`OpenWA copy/`, `v0.34.0`, commit `7dd6b37eb`) | Engine-neutral JID dialect (`<phone>@c.us`, `<lid>@lid`, `<id>@g.us`), `IncomingMessage` structure, `message.received`/`ack`/`receipt` webhooks, `X-OpenWA-Signature` (`sha256=...`) + `X-OpenWA-Idempotency-Key`, dual engines (`wwjs` `1.34.8` & `baileys` `7.0.0-rc14`) | `CrmInboundEvent` contract & deduplicated mock ingestion prepared for Phase 6 live webhooks | Local contract study in Phase 5; isolated container/HTTP adapter planned for Phase 6 | **MIT License** (`Copyright (c) 2026 Yudhi Armyndharis and OpenWA Contributors`) |

---

## 2. Phase 4 Pre-Flight Verification & Token Policy Summary

1. **QR Access Token Policy (`4.1`):**
   - **Lifetime:** Short-lived (`default 5 min` desk issue, `10 min` member portal refresh; `FORGE:CARD:V1:<20B random>`, SHA-256 hashed in `MembershipAccessToken.tokenHash`).
   - **Single-Use & Anti-Replay:** Atomic `SELECT ... FOR UPDATE` on `MembershipAccessToken` transitions `ACTIVE -> USED` (`usedAt`, `usedByCheckinId`) upon check-in processing. Replaying a consumed token—including after checkout or under concurrent double-scans—is rejected with HTTP `409 Conflict` without creating duplicate attendance rows. Refreshing a pass marks older active passes `REVOKED`.
   - **Branch & Tenant Isolation:** Staff branch permissions checked upfront (`403`); `MembershipPlanBranch` overrides block branch-ineligible scans (`BRANCH_NOT_ELIGIBLE`); cross-organization scans fail cleanly (`404`/`403`).
2. **Financial Integrity (`4.2` & `4.3`):** `PostingRule` dynamic resolution tested across ₹6,000 3-month deferred memberships and ₹10,000 10-session PT packs (`3` completed -> `₹3,000` earned, `₹7,000` unearned, `7` credits remaining, duplicate `409`), `?asOf` historical AR/AP aging, fiscal period locks, multi-page Unicode invoice PDF extraction via `pdf-parse`, and independent UPI QR decoding via `jsqr`.
3. **Upload Isolation (`4.5`) & Bulk Benchmark Root Cause (`4.6`):** `AttachmentsService` updated to honor `PRIVATE_UPLOADS_DIR` and default to `.private_uploads_test` when `NODE_ENV=test`; verified E2E fixture dirs cleanly separated (`forge_dev` clean). Earlier `100k`-line `benchmark-accounting.ts` bulk-insert latency (`915.8s`) traced to looping `1,000`-row chunks through PostgreSQL deferred `CONSTRAINT TRIGGER` checks + WAL commits in local Docker; report queries remain fast (`2.25ms–27.55ms`) and single-JE latency stays low (`avg ~27ms`). Large services (`membership-access.service.ts` `2095` LOC, `pt-operations.service.ts` `1206` LOC) remain documented for future post-Phase-5 decomposition.

---

## 3. Phase 5 CRM Domain Architecture (`forge-backend/src/owner/crm/`)

- **Single Tenant Database:** Extends existing PostgreSQL 16 schema with `0008_owner_phase5_crm`; links `CrmContact` / `CrmLead` / `CrmDeal` / `CrmLeadConversion` directly to `Customer`, `MembershipContract`, `TrainingPackageContract`, and `Invoice`.
- **Distinct Entities:** Contact (human/family/corporate record with multiple `CrmContactMethod`s) != Lead (enquiry/opportunity) != Deal (qualified sales opportunity in a pipeline) != Customer (operational gym client). Two family members sharing a phone number trigger duplicate suggestions without auto-merging.
- **No Fake Revenue or Mock Automations Misrepresented:** Non-posting `CrmQuotation` never touches GL; estimated/weighted pipeline forecast metrics are isolated from invoiced sales, verified cash, and recognized revenue. Live WhatsApp/Instagram remain disabled (`ENABLE_OPENWA_LIVE=false`, `ENABLE_INSTAGRAM_LIVE=false`); inbound simulations are explicitly flagged `isSimulated=true`.
- **Deterministic Classification + Untrusted Input Fence:** Keyword/phrase multi-language rules (English, Tamil, Hindi, mixed-language) run cleanly without external AI keys, emit rule-strength transparency + `reviewRequired` queue for ambiguous/low-confidence items, and sanitize untrusted inbound message strings against prompt injection or spreadsheet formula export risks.
