# FORGE FITNESS Owner OS — Membership Plans & Contracts

## 1. Plans (`MembershipPlan`)

Plans support kinds `MEMBERSHIP`, `PT_PACKAGE`, `GROUP_CLASS`, `DAY_PASS`, configurable duration (`durationDays`, optional `durationMonths`), optional registration fee, tax configuration (`NONE`, `EXCLUSIVE`, `INCLUSIVE` + `TaxCode`), `recognitionPolicy` (`UPFRONT` vs `STRAIGHT_LINE_MONTHLY`), and `allowPartialActivation`.

## 2. Contracts (`MembershipContract`) & Draft Invoice Linkage

- `POST /finance/membership-contracts` snapshots plan pricing, kind, registration fee, and recognition policy onto the contract at assignment time (`CONTRACT-000001`), preventing future catalog price edits from mutating existing member agreements.
- Optionally auto-generates a linked `DRAFT` `Invoice` (zero-price complimentary plans activate immediately; paid plans remain `PENDING_PAYMENT` until posted/settled).
- When `Invoice` payment allocation reaches full settlement (or partial >= threshold when `allowPartialActivationSnapshot` is `true`), `syncContractActivationFromInvoicesTx` transitions the contract to `ACTIVE` and mirrors operational validity into `GymMembership` only if `customer.linkedUserId` is set.
- *(Phase 4 Deferral Note: Freeze windows, upgrades/proration, renewals, turnstile check-in gating, and member self-service portal remain explicitly deferred to Phase 4.)*
