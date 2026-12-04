# Owner feature matrix

| Phase | Status | Evidence and remaining gate |
| --- | --- | --- |
| 0 Architecture | IMPLEMENTED BUT UNVERIFIED | Architecture, RBAC and rollout specifications exist under `docs/owner/`. Full release architecture acceptance remains open. |
| 1 Foundation | IMPLEMENTED AND VERIFIED | Owner Phase 1 unit and isolated E2E suites cover organization, branches, roles and tenant isolation. |
| 2 Accounting | IMPLEMENTED AND VERIFIED | Owner Phase 2 suite covers journals, fiscal locks, isolation and financial statements. |
| 3 Finance | IMPLEMENTED AND VERIFIED | Owner Phase 3 suite covers banking, reconciliation, billing and the financial report reconciliation difference. |
| 4 Memberships and PT | PARTIALLY IMPLEMENTED | Membership, freezes, contracts, attendance and owner PT tests exist and execute. A complete trainer-side appointment journey is open. |
| 5 CRM | IMPLEMENTED AND VERIFIED | CRM unit and E2E suites cover tested lead, workflow, role and reporting paths. |
| 6 WhatsApp | PARTIALLY IMPLEMENTED | Phase 6 E2E covers the simulated business inbox, policies, queue, billing and automation. Live activation is deferred. |
| 7 Instagram | PARTIALLY IMPLEMENTED | Signed and account-bound webhook simulation and concurrent delivery deduplication passed. Live OAuth and delivery are deferred. |
| 8 ERP | PARTIALLY IMPLEMENTED | Legacy ERP summary and equipment status exist. Organization product and branch warehouse setup passed isolated E2E. Purchasing, stock valuation, depreciation and accounting integration are open. |
| 9 HRMS | NOT IMPLEMENTED | Roadmap and roles are present. No HRMS or payroll controller was found. |
| 10 Analytics | PARTIALLY IMPLEMENTED | Owner overview, CRM and channel reports exist. A unified BI implementation was not found. |
| 11 Production | PARTIALLY IMPLEMENTED | Authentication and sandbox protections exist. Staging, recovery drills, live provider activation and deployment acceptance remain open. |
