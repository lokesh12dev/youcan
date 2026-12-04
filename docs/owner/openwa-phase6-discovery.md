# FORGE FITNESS Phase 6 — OpenWA Source Discovery, Engine Matrix & Deployment Foundation

**Inspection Date:** 2026-12-04  
**Scope:** Independent source verification of the provided local OpenWA codebase (`OpenWA copy/`) and observation of the running host container (`forge-openwa-pilot`). Live WhatsApp sending remains gated behind `ENABLE_OPENWA_LIVE=false`.

---

## 1. Source Repository & Local Runtime Metadata

| Attribute | Local Source (`OpenWA copy/`) | Host Container (`forge-openwa-pilot`) |
| :--- | :--- | :--- |
| **Location / Image** | `/Users/m.lokesh/Desktop/youcan/OpenWA copy` | Docker `ghcr.io/rmyndharis/openwa:0.33.0` |
| **Origin** | `https://github.com/rmyndharis/OpenWA.git` | Pre-provisioned local pilot gateway container |
| **Version** | **`0.34.0`** (`package.json`) | **`0.33.0`** |
| **Commit** | **`7dd6b37eb`** | Container image tag `0.33.0` |
| **License** | **MIT License** (`Copyright (c) 2026 Yudhi Armyndharis and OpenWA Contributors`) | MIT License |
| **Runtime Stack** | Node `>=22.19` (`.nvmrc`: `22`), NestJS 11, Express 5, TypeORM (`pg` / `better-sqlite3`), BullMQ (`ioredis`), Socket.IO | Node `22.23.5`, `ENGINE_TYPE=whatsapp-web.js`, `PUPPETEER_EXECUTABLE_PATH=/usr/local/bin/puppeteer-chrome`, `/app/data` SQLite (`main.sqlite`, `openwa.sqlite`), `127.0.0.1:2785` |
| **Installed Status** | Source checkout only (`node_modules` & `dist` not installed locally; unchanged upstream copy preserved) | Running healthy (`34h+` uptime, idle RAM `294MiB`, `0.34% CPU`, `12` PIDs) |
| **Engines** | `whatsapp-web.js` `1.34.8` (Puppeteer `25.19.0`) & `@whiskeysockets/baileys` `7.0.0-rc14` | `whatsapp-web.js` active (`ENABLE_OPENWA_LIVE` in FORGE `.env` stays `false`) |
| **Global API Prefix** | `/api` (Swagger `/api/docs`, must be disabled in production via `ENABLE_SWAGGER=false`) | `/api/health` (`200`), `/api/health/live` (`200`), `/api/health/ready` (`200`), `/api/sessions` unauthenticated (`401 Unauthorized`) |

**Upstream Skew & Pinning Policy:** Local `OpenWA copy/` is `v0.34.0` while the pre-running Docker container `forge-openwa-pilot` runs `v0.33.0`. Key `0.34.0` additions include `send-album` (Baileys only), `hdCopyOf` (Baileys), `watchdog_probe_slow` logging, `ws 8.23.1`/`engine.io 6.6.13` security bumps, and SSRF multi-hop redirect hardening (`#2187`). FORGE leaves the upstream directory unmodified (`OpenWA copy/`) and pins `ghcr.io/rmyndharis/openwa:0.34.0` in [docker-compose.openwa.yml](../../infra/openwa/docker-compose.openwa.yml) for clean standalone container deployment.

---

## 2. Verified Engine Capability Matrix (`OpenWA copy/src/engine/engine-capability-matrix.ts` & Controllers)

Per OpenWA's parity contract (`engine-parity.spec.ts`), unsupported engine capabilities throw `EngineNotSupportedError` (HTTP `501`), never returning fabricated `200` success.

| Capability | `whatsapp-web.js` (`1.34.8`) | `@whiskeysockets/baileys` (`7.0.0-rc14`) | Local OpenWA Verification | FORGE Phase 6 Support |
| :--- | :--- | :--- | :--- | :--- |
| **Session linking (QR & Pairing Code)** | `✅` QR (`GET /api/sessions/:id/qr`) + Pairing (`POST .../pairing-code`,🔧¹⁸ login route patch) | `✅` QR + Pairing Code (companion device flow) | Source-verified (`session.controller.ts:572-635`); pilot gateway routes verified `401` fenced | **Supported** (owner/admin only, ephemeral QR never logged/stored persistently) |
| **Send text** | `✅` (`POST .../messages/send-text`, 🔧³ newsletter preview patch, `@IdempotentSend`) | `✅` (`linkPreview` opt-in; supports `customLinkPreview`) | Source-verified (`message.controller.ts:227-251`, `SendTextMessageDto`) | **Supported** (`Idempotency-Key` mandatory) |
| **Receive text** | `✅` Webhook `message.received` (`MessageType: 'text'`) | `✅` Webhook `message.received` | Source-verified (`whatsapp-engine.interface.ts:106-137`) | **Supported** (HMAC-verified + normalized into `BusinessMessage`) |
| **Send image** | `✅` (`POST .../messages/send-image`, 🔧¹⁰ media repair patch) | `✅` (`url` or `base64` + `mimetype` + `caption`) | Source-verified (`message.controller.ts:281-308`) | **Supported** (private attachment validation & SSRF fence) |
| **Receive image** | `✅` `message.received` + `GET .../messages/:chatId/:msgId/media` | `✅` `message.received` + media download (`404/410` auto re-request in 0.33+) | Source-verified (`message.controller.ts:859`, `load-remote-media.ts`) | **Supported** (SSRF-guarded download into private FORGE vault) |
| **Send PDF / document** | `✅` (`POST .../messages/send-document`, base64/url, `filename`) | `✅` (`send-document`) | Source-verified (`message.controller.ts:400-425`, `SendMediaMessageDto`) | **Supported** (primary e-billing path for PDFKit Invoices/Receipts/Quotes) |
| **Receive document** | `✅` `MessageType: 'document'` | `✅` `MessageType: 'document'` | Source-verified (`whatsapp-engine.interface.ts:112`) | **Supported** (stored in `MessageAttachment` with MIME/size caps) |
| **Voice messages** | `✅` `send-audio` with `ptt=true` + optional `/media/convert/voice` (ffmpeg Ogg/Opus) | `✅` `send-audio` (`ptt=true`) + waveform probe | Source-verified (`message.controller.ts:371`, `media.controller.ts:46-73`) | **Capability-gated** (supported when audio/MIME matches; playback/storage only, no voice calling) |
| **Reply references** | `✅` `POST .../messages/reply` or `quotedMessageId` (refuses channels/broadcast `501`) | `✅` `quotedMessageId` / `reply` (must exist in local Baileys store) | Source-verified (`message.controller.ts:535-552`, `send-message.dto.ts:76-85`) | **Supported** (`replyToMessageId` FK inside `BusinessMessage`) |
| **Delivery acknowledgement (`message.ack`)** | `✅` Webhook `message.ack` + REST `GET .../:chatId/:msgId/receipts` | `⚠️` Webhook `message.ack` / `message.receipt` event only (`getMessageReceipts` throws `501` library-limitation) | Source-verified (`engine-capability-matrix.ts:235-239`, `webhook.dto.ts:82-84`) | **Supported via webhooks** (monotonic progression; REST receipt read gated by engine) |
| **Read acknowledgement** | `✅` `message.ack` / `POST /chats/read` (`sendSeen`) | `✅` Event-based `message.ack` & `chatModify` | Source-verified (`session.controller.ts:719`, `webhook.dto.ts:82`) | **Capability-gated** (only marks `READ` upon genuine ack evidence) |
| **Reconnection** | `✅` Auto-reconnect (`maxReconnectAttempts`, `reconnectBaseDelay`, `STOP_INCOMPLETE` handling) | `✅` Engine-native transient retry + gateway watchdog | Source-verified (`create-session.dto.ts:30-43`, `session.entity.ts`) | **Supported** (surfaces `RECONNECTING`, `AUTH_EXPIRED`, `RESTRICTED` states) |
| **Multiple sessions** | `✅` Full Chromium instance per session (`2048` default Compose `pids_limit` for ~8–10 sessions) | `✅` Single browser-free Node process hosting multiple sockets | Source-verified (`docker-compose.yml:101-109`) | **Supported** (`ChannelAccount` multi-branch session mapping) |
| **Webhook verification** | `✅` `X-OpenWA-Signature: sha256=<hex>` HMAC over raw serialized body + `X-OpenWA-Event` + `X-OpenWA-Delivery-Id` + `X-OpenWA-Idempotency-Key` | `✅` Identical `WebhookDeliveryService` pipeline | Source-verified (`deliver-once.ts:51-84`, `SSRF` guard `isSsrfProtectionEnabled`) | **Supported** (`@Public()` rawBody HMAC-SHA256 verification required) |
| **Unsupported / Refused Calls** | `send-album` (`501`), `click-button` (`501`), interactive CTAs (`501`), voice/video calling unsupported | Voice/video calling unsupported (call event logs only), synchronous per-chat `history` (`501`) | Source-verified (`message.controller.ts:316,560`, `matrix:194,305`) | **Blocked / Not Advertised** in FORGE UI & Adapter |

**Neutral Policy Note:** Neither `whatsapp-web.js` nor `baileys` is claimed to be immune from WhatsApp account restrictions (`reachout_timelock`, `tos_block`, `proxy_block`, `#830`/`#560`). Both automate unofficial companion protocols. No unverified RAM/throughput guarantees are claimed beyond inspected host idle telemetry (`294MiB` for idle `0.33.0` container).

---

## 3. Security Advisories & Hardening Mitigations (`OpenWA copy/SECURITY.md`, `.trivyignore`, `CHANGELOG.md`)

1. **Resolved in `0.34.0`:** Upgraded `engine.io` (`6.6.13`, `GHSA-v775-f652-7rv6`), `ws` (`8.23.1`, `GHSA-37g9-w4hg-h9qr`), `cross-spawn` (`7.1.2`, Windows cmd/arg injection advisories), and fixed SSRF redirect multi-hop bypass (`#2187`).
2. **Known Open/Accepted Risks Mitigated in FORGE Compose & Architecture:**
   - `CVE-2026-140252` (`node-tar 7.5.22` inside npm CLI in image): not on runtime request path (`node dist/main` runs app directly).
   - Linux `arm64` Debian Chromium OS CVEs: unfixed upstream Debian packages documented in `.trivyignore`; mitigated via `cap_drop: ALL`, `no-new-privileges:true`, read-only rootfs, and private Docker network.
   - `docker-proxy` sidecar risk (`SECURITY.md`): omitted from FORGE's `docker-compose.openwa.yml` so `/var/run/docker.sock` is NEVER reachable.
   - `ENABLE_SWAGGER=false` & `ALLOW_DEV_API_KEY=false`: enforced in `infra/openwa/docker-compose.openwa.yml` so `/api/docs` is disabled and `API_KEY` authentication is always required.
   - Plugins host trust: OpenWA third-party plugin installation must stay disabled inside FORGE deployments.

---

## 4. OpenWA Verification Levels (Phase 6 Status Baseline)

| Level | Meaning | Phase 6 Verification Target |
| :--- | :--- | :--- |
| **Level 1 — Source verified** | Local source inspected (`v0.34.0`, `7dd6b37eb`, MIT), routes & security rules verified | Complete |
| **Level 2 — Gateway verified** | Local gateway (`127.0.0.1:2785`, `0.33.0`) health (`/api/health`, `/live`, `/ready`) & `401` auth fence verified live | Read-only probe verified |
| **Level 3 — FORGE adapter verified** | `OpenWaProviderAdapter` HTTP calls, timeouts -> `UNKNOWN_OUTCOME`, capabilities & `401`/`501`/`503` handling | Verified against gateway + HTTP harness |
| **Level 4 — Mock transport E2E verified** | Full Inbox, CRM lead capture, e-billing PDFs, queue, opt-out, campaigns & workflows via `MockMessagingProvider` (`isSimulated=true`) | Verified across unit/E2E/Playwright/`Pixel_8` |
| **Level 5 — Authorized live test** | Live WhatsApp device link + test send to authorized QA recipient | **NOT executed automatically** (`ENABLE_OPENWA_LIVE=false`) |
| **Level 6 — Production approved** | Separate deployment/operational/platform approval gate | **Deferred / Not approved automatically** |
