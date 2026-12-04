# Workstream A defect register

| ID | Priority | Baseline status | Finding |
| --- | --- | --- | --- |
| AUTHZ-01 | P1 | INCORRECT IMPLEMENTATION | Space messages and typing lack an active, same-gym coaching relationship check. Roster includes expired assignments. |
| IG-01 | P1 | INCORRECT IMPLEMENTATION | Instagram scoped webhook resolution trusts the URL's account hint before checking the provider account in the signed event. |
| IG-02 | P1 | PARTIALLY IMPLEMENTED | Inbound deduplication does not atomically cover concurrent deliveries and non-message events. |
| CAM-01 | P1 | MOCK DATA | The baseline live-form demo can persist a synthetic summary under the member's account. An on-device source and a provenance contract are open. |
| QA-01 | P1 | INCORRECT IMPLEMENTATION | The E2E npm command pins a local database URL and Phase 7 boot depends on an external test JWT secret. |
| WEB-01 | P2 | PARTIALLY IMPLEMENTED | Owner inbox channel filter state has an unused setter on the recovered checkpoint. OpenCode integration review is pending. |


## Corrections verified in this checkpoint

- AUTHZ-01 REST assignment and expiry checks passed in `coaching-space.e2e-spec.ts`. Authenticated realtime policy is implemented. The legacy Flutter workspace does not yet send the bearer and gym scope.
- IG-01 and IG-02 signed account mismatch and concurrent duplicate inbound delivery passed in `owner-phase7-instagram.e2e-spec.ts`. Production consent and delivery remain separate.
- QA-01 the E2E runner starts with a disposable JWT secret and refuses a database name other than `forge_test`. A negative run confirmed rejection before Jest started.
