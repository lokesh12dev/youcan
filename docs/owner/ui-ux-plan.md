# FORGE FITNESS Owner OS — UI/UX Architecture & Dual-Interface Plan (Corrected)

> Exact verified visual tokens imported from [`forge-app/lib/theme/forge_theme.dart`](file:///Users/m.lokesh/Desktop/youcan/forge-app/lib/theme/forge_theme.dart):  
> Background `#F7F7F5`, Card Surface `#FFFFFF`, Surface Muted `#EEEEEC`, Lime Accent `#D4F95A`, Soft Lime `#ECF9B8`, Charcoal Ink `#161616`, Secondary Ink `#6E6E6A`, Hairline Border `#E6E6E2`, Success `#2E8B57`, Warning `#D97706`, Danger `#DC2626`.

---

## 1. Pocket Owner Mobile Navigation (`forge-app/` — 5 Destinations)

Mounted cleanly behind feature flag `FORGE_ENABLE_PHASE2` / `ENABLE_OWNER_CONSOLE` + verified non-`CLIENT` owner/staff authorization (never disrupting `CLIENT` member 5-tab `MainShell`):

1. **Overview** — Org & Branch Switcher, Honest KPI Cards (live counts + explicit `"Not Configured — Scheduled Phase 2/3/5"` placeholders for unbuilt ledgers), Today's Actions / Readiness checklist.
2. **Finance** — Entity Currency/Tax/FY summary + Planned Accounting/Transactions/Invoices module boundary cards (Phase 2–3).
3. **CRM** — Lead & Inquiry readiness + Messaging Channel Boundary status (`OpenWA Mock Contract` / live disabled).
4. **Operations** — Branch directory & profile details, operational capacity settings, staff branch assignments.
5. **More** — RBAC Role Matrix viewer, Immutable Audit Logs, Settings, Light/Dark theme switch, Member Mode / Sign Out.

---

## 2. Desktop Owner Console Navigation (`forge-owner-web/` — Next.js Collapsible Sidebar)

14 structured sidebar items grouped into crisp domain sections + Top Header (`Organization Selector`, `Branch Selector`, `Global Search`, `Notification Center`, `Theme Toggle`, `User Profile Menu`) + Breadcrumbs:

- **Home:** `Overview`
- **Finance:** `Accounting` *(Planned Ph 2)*, `Transactions` *(Planned Ph 2)*, `Sales and Invoices` *(Planned Ph 3)*, `Purchasing` *(Planned Ph 4)*
- **Members & Growth:** `Members` *(Planned Ph 3)*, `CRM` *(Planned Ph 5)*, `Inbox` *(Planned Ph 6)*, `Automation` *(Planned Ph 5)*
- **Operations & Governance:** `Inventory` *(Planned Ph 4)*, `Equipment` *(Planned Ph 4)*, `HR and Payroll` *(Planned Ph 7)*, `Reports` *(Planned Ph 2/10)*, `Settings` *(Active Ph 1: Org, Legal Entities, Branches, RBAC Roles, OpenWA Boundary Config, Audit Logs)*

---

## 3. Shared Component Foundation (Flutter + Next.js)

Both apps implement identical behavior for:
- `KpiCard`, `MoneyDisplay` (tabular numerals + `"Not configured (Phase 2)"` state), `StatusBadge`
- `DataTable` with Pagination, `SearchInput`, `FilterBar`, `DateRangePicker` (Next.js), `BranchSelector`
- `ConfirmDialog` / `Modal` / `ResponsiveDrawer`, `EmptyState`, `ErrorState`, `DeniedAccessState`, `ToastProvider`
- `AuditTimeline`, `DocumentPreviewCard` (interface container for future PDF previews)
