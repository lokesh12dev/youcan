# FORGE FITNESS Owner Phase 6 — Communication, OpenWA & Automation Architecture Guide

**Last Updated:** 2026-12-04  
**Scope:** OpenWA Self-Hosted Discovery & Adapter (`forge-backend/src/owner/messaging/`), Business Inbox, E-Billing (`Send to WhatsApp`), Templates, Durable Queue, Consent Shield, Campaigns, Automation Workflows (`forge-backend/src/owner/communication/`), Owner Web Console (`forge-owner-web/`), and Pocket Owner Flutter (`forge-app/`).  
**Security & Pilot Boundaries:** All Phase 6 owner endpoints enforce `JwtAuthGuard`, `OwnerRbacGuard`, `@Phase2Only()`, and `@OwnerConsoleOnly()`. Default `.env` preserves `PORT=3030`, `ENABLE_PHASE2_WORKSPACES="false"`, `ENABLE_OWNER_CONSOLE="false"`, `ENABLE_OPENWA_LIVE="false"`, and `ENABLE_INSTAGRAM_LIVE="false"`. Live external WhatsApp dispatches remain behind explicit activation review; Instagram Graph API remains deferred to Phase 7.

---

## 1. OpenWA Inspection, Provider Abstraction & Security Fence

- **Source & Runtime Verification:** See [openwa-phase6-discovery.md](openwa-phase6-discovery.md) for the complete comparison of local `OpenWA copy/` (`v0.34.0`, commit `7dd6b37eb`, MIT License) and the host container `forge-openwa-pilot` (`v0.33.0` on `127.0.0.1:2785`).
- **Deployment Pinning (`infra/openwa/docker-compose.openwa.yml`):** Pins `ghcr.io/rmyndharis/openwa:0.34.0` with `cap_drop: ALL`, `no-new-privileges: true`, no Docker socket proxy, `ENABLE_SWAGGER=false`, and `ALLOW_DEV_API_KEY=false`.
- **Provider Abstraction (`forge-backend/src/owner/messaging/`):**
  - `messaging-provider.port.ts` — Provider-independent interface, monotonic delivery state helpers, and engine capability matrix (`MOCK`, `WWJS`, `BAILEYS`, `INSTAGRAM_PHASE7_STUB`).
  - `mock-messaging.provider.ts` — Deterministic `MockMessagingProvider` used whenever `ENABLE_OPENWA_LIVE=false`, tagging simulated messages cleanly without outbound customer network calls.
  - `openwa-provider.adapter.ts` — HTTP transport adapter for OpenWA (`/api/health`, `/api/health/ready`, `/api/sessions/*`, `/api/messages/send-*`), surfacing HTTP `501` capability refusals honestly and marking gateway request timeouts as `UNKNOWN_OUTCOME` rather than blindly retrying.
  - `future-provider.stub.ts` — Reserves `INSTAGRAM_META` (`META_GRAPH`) for Phase 7 (`ENABLE_INSTAGRAM_LIVE=false`), returning HTTP `409 Conflict` inside Phase 6.

---

## 2. Database Schema (`0009_owner_phase6_communication_automation`)

Added **25** relational models deployed cleanly to both `forge_dev` and `forge_test`:

- **Policy & Channels:** `OrgCommunicationPolicy`, `ChannelAccount`, `ChannelBranchAssignment`, `ChannelHealthEvent`
- **Business Inbox & Ingestion:** `BusinessConversation`, `ConversationParticipant`, `BusinessMessage`, `MessageAttachment`, `MessageDeliveryEvent`, `ConversationReadState`, `InboundProcessingAttempt`
- **Durable Outbox & Reconciliation:** `OutboundMessageJob`, `MessageJobAttempt`, `DeadLetterMessageJob`
- **Consent & Templates:** `ConsentEvent`, `ContactSuppression`, `MessageTemplate`, `MessageTemplateVersion`
- **Campaigns & Automation:** `CommunicationCampaign`, `CampaignRecipient`, `CampaignApproval`, `AutomationWorkflow`, `AutomationWorkflowVersion`, `AutomationExecution`, `AutomationStepExecution`

---

## 3. Backend Modules (`forge-backend/src/owner/communication/`)

All HTTP routes mount under `/owner/organizations/:orgId/communication/*` (`CommunicationController` in `communication.controller.ts`), plus `@Public()` HMAC-SHA256 webhook receiver `OpenWaWebhookController` (`openwa-webhook.controller.ts`):

1. **`communication-channels.service.ts`**
   - Auto-bootstraps `Primary WhatsApp Mock Desk` (`MOCK`, `CONNECTED`) on first workspace load (`ensureDefaultMockAccount`) when no active channel account exists.
   - Manages multi-account & multi-branch routing, live gateway health diagnostics, session actions (`CONNECT`, `REFRESH`, `RECONNECT`, `DISCONNECT`, `QR`), and global/channel pause controls.
2. **`communication-inbox.service.ts` & `openwa-webhook.controller.ts`**
   - Verifies rawBody `X-OpenWA-Signature` (`sha256=<hex>`) using Nest `rawBody: true`.
   - Normalizes `@c.us`, `@lid`, and E.164 phone identities without auto-merging shared household phone contacts; deduplicates inbound deliveries per `(organizationId, channelAccountId, provider, providerEventId)`.
   - Auto-creates/links CRM contacts and leads (`CrmContact`, `CrmLeadRecord`) on new enquiries, runs deterministic classification rules (`EN`/`TA`/Tanglish) + factual reply drafts, supports private `.private_uploads/` attachments (`magic-byte` validated), internal staff notes, and backfills converted `Customer` invoices (`resolvedCustomerId`) for converted leads.
3. **`communication-queue-billing.service.ts` & `communication-lifecycle.util.ts`**
   - **E-Billing (`Send to WhatsApp`):** Generates preview & enqueues official PDFKit PDFs (`INVOICE`, `PAYMENT_RECEIPT`, `QUOTATION`) with **zero accounting journal mutation**.
   - **Household Phone Protection:** Returns `householdConflict` warning on preview and `409 HOUSEHOLD_PHONE_AMBIGUITY` on direct financial send when distinct household profiles share a phone number until explicit recipient selection (`confirmedRecipientCustomerId`).
   - **Reminder Cancellation Hooks:** Integrated with `BillingService` (`billing.service.ts`) and `RemindersService` (`reminders.service.ts`) so partial/full invoice payments, membership renewals/cancellations/freezes, and PT session completions cancel or recompute stale queued reminder jobs.
   - **Durable Outbox & Reconciliation:** PostgreSQL lease-based worker, exponential retry up to `maxAttemptsPerMessage`, `UNKNOWN_REVIEW` reconciliation (`CONFIRMED_SENT`, `CONFIRMED_NOT_SENT_RETRY`, `CANCELLED`), and targeted eligible campaign screening & scheduling (`scheduledAt`).
4. **`communication-templates.service.ts`**
   - Seeds 9 versioned `EN` / `TA` approved templates (`ENQUIRY_WELCOME_EN`, `MEMBERSHIP_EXPIRY_EN`, `INVOICE_NOTICE_EN`, `INVOICE_NOTICE_TA`, `PAYMENT_RECEIPT_EN`, `PAYMENT_RECEIPT_TA`, `PAYMENT_REMINDER_EN`, `QUOTATION_NOTICE_EN`, `APPOINTMENT_REMINDER_EN`) backed by an explicit variable registry (`MemberName`, `GymName`, `BranchName`, `InvoiceNumber`, `InvoiceAmount`, `PaidAmount`, `OutstandingAmount`, `PaymentAmount`, `ReceiptNumber`, `MembershipPlan`, `MembershipExpiryDate`, `TrainerName`, `AppointmentDate`, `AppointmentTime`).
5. **`communication-consent.service.ts`**
   - Evaluates multilingual opt-out signals (`STOP`, `unsubscribe`, `"Message anupadhinga vendam"`, `"நிறுத்தவும்"`, `"message mat bhejo"`), records `ContactSuppression` + `ConsentEvent`, and preserves opt-out suppressions across CRM CSV re-imports and lead recreation (`crm-contacts.service.ts`, `crm-leads-deals.service.ts`, `crm-quotes-conversion.service.ts`).
6. **`communication-workflows.service.ts` & `communication.gateway.ts`**
   - Seeds 5 versioned workflows (**Workflows A–E**: New Membership Invoice & Welcome, Payment Receipt & Reminder Cancel, Membership Renewal Reminder, Inbound Enquiry Triage, Confirmed Trial Visit Reminder) with idempotent `dedupeKey` loop guards and `DRY_RUN` zero-send Test Mode.
   - Publishes real-time inbox/delivery/queue events over tenant-isolated Socket.IO namespace `/owner-comms` (`communication.gateway.ts`) paired with `GET /communication/events/since` polling fallback, plus factual SLA analytics (`avgFirstHumanResponseSec` excludes automated drafts).

---

## 4. RBAC & Security Controls (`forge-backend/src/owner/rbac/permissions.ts`)

Enforces fine-grained permissions including `INBOX_READ`, `INBOX_WRITE`, `INBOX_ASSIGN`, `INBOX_RESOLVE`, `CHANNEL_CONFIG_READ`, `CHANNEL_CONFIG_WRITE`, `TEMPLATE_MANAGE`, `TEMPLATE_APPROVE`, `INVOICE_WHATSAPP_SEND`, `CAMPAIGN_CREATE`, `CAMPAIGN_APPROVE`, `CAMPAIGN_EXECUTE`, `CAMPAIGN_CANCEL`, `AUTOMATION_READ`, `AUTOMATION_WRITE`, `AUTOMATION_APPROVE`, `SESSION_CONNECT`, `SESSION_DISCONNECT`, `DELIVERY_RETRY`, `EMERGENCY_PAUSE_MANAGE`, and `COMMUNICATION_CONSENT_MANAGE`, alongside Member Privacy Firewall (`403` on `/space` isolation and financial hiding when `BILLING_READ`/`DEBT_READ` are absent).

---

## 5. Web Console (`forge-owner-web/`) & Pocket Owner (`forge-app/`)

- **Next.js Owner Console (`/owner/inbox`):** Promoted `inbox` -> `'Business Inbox'` (`phase: 6`, `isLive: true`) in `lib/modules.ts`, shell subtitle `Business OS • Phase 6 Comms & Automation` (`OwnerShell.tsx`), responsive 3-column workspace (`InboxWorkspacePanel.tsx` with `min-width: 0` / `minmax(0, 1fr)` mobile collapse in `globals.css`), `ChannelsTemplatesPanels.tsx`, `CampaignsWorkflowsQueuePanels.tsx`, and `SendToWhatsappModal.tsx` embedded in `/owner/sales` (Invoices & Receipts) and `/owner/crm` (Quotations), plus Overview KPI `unread_inbox_messages` (`Unread Inbox Messages`) in `owner-dashboard.controller.ts`.
- **Flutter Pocket Owner (`forge-app/`):** Added Phase 6 methods to `lib/services/api_client.dart` (`L1349-1427`), `PocketInboxPanel` + `openSendWhatsappDocSheet` (`lib/features/owner/pocket_inbox_panel.dart`), wired into `PocketCrmTab` (`Inbox` chip & Quotations) and `PocketFinanceOps` (Invoices `Send` action), while keeping the 5-tab Member experience isolated and clean when owner flags are `false`.
