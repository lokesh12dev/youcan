# FORGE FITNESS Owner OS — OpenWA Integration & Safeguards Report (Deliverable H — Corrected)

> **100% Source-Verified Inspection** against `/Users/m.lokesh/Desktop/youcan/OpenWA copy/` (`openwa v0.34.0`, commit `7dd6b37eb`, MIT License).  
> **Phase 1 Scope Boundary:** Establish **ONLY** the provider abstraction interface, configuration schema, health/capability probe, and mock-provider test contract inside `forge-backend`. **Live WhatsApp sessions and campaigns remain DISABLED during Phase 1.**

---

## 1. Inspected Repository Metadata & Gate 3 Compliance

| Attribute | Verified Observation | Source File |
| :--- | :--- | :--- |
| **Local Path** | `/Users/m.lokesh/Desktop/youcan/OpenWA copy` | Workspace inspection |
| **Package / Version** | `openwa` **`v0.34.0`** | `OpenWA copy/package.json` |
| **Git Commit (HEAD)** | **`7dd6b37eb`** (`HEAD -> main`) | `git log -1` |
| **License** | **MIT License** (`Copyright (c) 2026 Yudhi Armyndharis`) | `OpenWA copy/LICENSE` |
| **Runtime Stack** | Node `>=22.19`, NestJS v11, Express 5, TypeORM (`pg` / `better-sqlite3`), BullMQ (`ioredis`), Socket.IO | `OpenWA copy/package.json`, `src/main.ts` |
| **API Global Prefix & Docs** | **`/api`** (`app.setGlobalPrefix('api')`); Swagger at **`/api/docs`** | `src/config/app-validation.ts:116`, `src/main.ts:288` |
| **Engines Supported** | 1. `whatsapp-web.js` `1.34.8` (Puppeteer / Chromium — **initial dev engine**)<br/>2. `@whiskeysockets/baileys` `7.0.0-rc14` (direct WebSocket — configurable via provider abstraction) | `package.json`, `.env.example:133-137` |

### Gate 3 Neutral Policy & Risk Statement (Correction)
- **No Unproven Restriction Claims:** We do **NOT** assume or claim that `whatsapp-web.js` carries lower account-restriction risk than Baileys without empirical evidence. Both engines automate unofficial WhatsApp Web/companion protocols; **both** face restriction/ban risks (including `#830` cold-reachout drop risks and `#560` passkey/companion hazards noted in `OpenWA copy/README.md`).
- **Provisional Resource Estimates:** Any RAM/CPU figures (e.g., ~300–500 MB per headless Chromium vs ~30–80 MB single Node process) are **strictly provisional** and must be benchmarked against the deployed `openwa v0.34.0` container before production sizing.
- **Legitimate Pacing & Compliance:** Rate limiting, warm-up schedules, quiet hours, and cold caps exist strictly for **reliability, system stability, recipient protection, and consented transactional messaging** — **NEVER** to evade platform enforcement, rotate accounts, or conduct unsolicited bulk messaging.

---

## 2. Verified OpenWA Endpoints, Auth & Capabilities

### 2.1 Authentication & Isolation (`OpenWA copy/src/modules/auth/guards/api-key.guard.ts`)
- Accepts **`X-API-Key`** or **`Authorization: Bearer <key>`** (held exclusively inside `forge-backend` server environment — **never** shipped to Next.js or Flutter clients!).
- Supports `allowedIps`, `allowedSessions`, `allowedChats` (`@ChatScoped`), and `deniedPermissions` capability fencing.
- Multi-Org Isolation: Each gym organization registers isolated `sessionId` (`org-<orgId>-br-<branchId>-<suffix>`); FORGE resolves session ownership strictly from DB before dispatching any OpenWA API call.

### 2.2 Verified OpenWA API Surface Behind `MessagingProviderAdapter`
- **Health:** `GET /api/health`, `/api/health/ready`, `/api/health/live`
- **Session Lifecycle:** `POST /api/sessions`, `POST /api/sessions/:sessionId/start`, `POST /api/sessions/:sessionId/stop`, `POST /api/sessions/:sessionId/logout`, `GET /api/sessions/:sessionId/qr`, `POST /api/sessions/:sessionId/pairing-code`
- **Messaging (`@IdempotentSend`):** `POST /api/sessions/:sessionId/messages/send-text`, `send-template`, `send-image`, `send-document`, `reply` *(requiring deterministic `Idempotency-Key` header)*
- **Receipts & Media:** `GET /api/sessions/:sessionId/messages/:chatId/:messageId/receipts`, `GET /api/sessions/:sessionId/messages/:chatId/:messageId/media`
- **Webhooks (`HMAC-SHA256`):** `POST /api/sessions/:sessionId/webhooks` signing outbound webhooks with `X-OpenWA-Event`, `X-OpenWA-Signature` (`sha256=...`), `X-OpenWA-Delivery-Id`, `X-OpenWA-Idempotency-Key`, `X-OpenWA-Retry-Count`.
- **Capability Matrix (`engine-capability-matrix.ts`):** Both engines support text, image, document/PDF, and quoted replies; interactive buttons (`clickButton`) and photo albums (`sendAlbumMessage`) return `501` on `wwjs` — therefore FORGE abstracts text/media/document templates without assuming native interactive buttons.

---

## 3. Mandatory Safeguards & Phase 1 Abstraction Design

1. **Provider Abstraction (`MessagingGatewayPort`):**
   - `MockMessagingProvider` (Phase 1 default when `ENABLE_OPENWA_LIVE=false`)
   - `OpenWaHttpProvider` (`wwjs` / `baileys` switchable per config via `OpenWA v0.34.0` REST + HMAC webhook receiver)
   - `MetaInstagramProvider` (Phase 6 official Graph API, strictly separate from OpenWA)
2. **Consent & Opt-Out Enforcement (`MessageConsentLog`):** Zero unsolicited outbound; immediate suppression on `STOP`/`UNSUBSCRIBE`; emergency organization-level `globalMessagingPaused` kill switch.
3. **`UNKNOWN_OUTCOME` Recovery (`send-pacing.service.ts:70-87`):** When OpenWA raises a post-attempt timeout/`503` where delivery is uncertain, FORGE records `UNKNOWN_OUTCOME` and reconciles status rather than blindly retrying duplicates.
4. **No Instagram in OpenWA:** OpenWA is **strictly WhatsApp**. Instagram business enquiries integrate separately via **Official Meta Graph API** + sandbox simulator (Phase 6).
