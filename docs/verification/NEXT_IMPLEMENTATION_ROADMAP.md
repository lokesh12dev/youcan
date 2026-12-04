# Workstream A implementation order

1. Integrate OpenCode's Flutter and owner portal from reviewed diffs. Run the real client and trainer flows with the workspace enabled in QA, then rerun authorization, offline replay and phone viewport checks. Use the [API integration contract](API_INTEGRATION_MATRIX.md).
2. Complete the camera data provenance contract and integrate a verified on-device input. Keep synthetic demo data out of the real session history. Finish the member nutrition and trainer coaching gaps with explicit member-scoped access.
3. Finish Phase 7 local consent, channel policy and recovery journeys. Live provider verification requires an authorized test account and approved staging settings.
4. Build Phase 8 purchasing and stock journals on the product and warehouse records. A goods receipt must commit its inventory ledger and accounting entry together. Reconcile inventory value to the GL and add purchase bills, matching, returns, counts, transfers and fixed assets.
5. Build Phase 9 timekeeping and approved payroll posting, then Phase 10 analytics sourced from reconciled accounting and membership events.
6. Close Phase 11 with staging rehearsal, backup restore, monitoring, role isolation and reviewed deployment. Production payments and live messaging require authorization.

The integration checkpoint consists of the Workstream A branch, its documented API contracts, dated test evidence, and the OpenCode branch diff once it is available. Changes to shared application contracts and schema migrations should be reconciled there.

The infrastructure batch added local authenticated media, an optional Cloudinary public catalog adapter and a supplier history view. OpenCode's integration starts from the [frontend API contract](../integrations/FRONTEND_API_CONTRACT.md). Clerk development implementation follows the [migration approval](../integrations/CLERK_MIGRATION_PLAN.md). Phase 8B purchasing and the remaining Meta consent and data deletion checks are next backend gates.
