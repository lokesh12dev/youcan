# FORGE FITNESS Owner OS — Payment Provider & Razorpay Sandbox Boundary

## 1. Architecture Boundary (`PaymentAdapterService`)

`PaymentProviderConfig` and `PaymentProviderEvent` support configuring per-entity default UPI (`PAYEE_VPA` / payee name) and an optional Razorpay **Sandbox (`TEST`)** integration while strictly blocking live gateway processing in Phase 3:
- Selecting `RAZORPAY_LIVE` or `environment = 'PRODUCTION'` is rejected (`400 BadRequestException`) in Phase 3.
- Secrets (`webhookSecretEnc` / encrypted credentials) are stripped from read responses (returning only masked suffix / presence boolean).

## 2. Sandbox Webhook Verification (`HMAC-SHA256`)

`POST /finance/payment-providers/sandbox-webhook` (`PAYMENT_VERIFY`):
1. Verifies `X-Razorpay-Signature` (canonical `HMAC-SHA256` over raw/canonical body using timing-safe comparison `crypto.timingSafeEqual`) against the configured sandbox webhook secret (`401 Unauthorized` on mismatch).
2. Deduplicates webhook delivery IDs (`PaymentProviderEvent.providerEventId` unique constraint).
3. Records an audit/log event without auto-collecting real customer funds or modifying production bank ledgers.
