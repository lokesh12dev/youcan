# FORGE FITNESS Owner OS — Verified Design System Specification (`ForgeColors` & Tokens)

> **Source of Truth:** Verified directly against [`forge-app/lib/theme/forge_theme.dart`](file:///Users/m.lokesh/Desktop/youcan/forge-app/lib/theme/forge_theme.dart) (L1–40) and approved Home PNG (`Pasted 02-12-2026 at 13.01.27 copy.png`).

---

## 1. Shared Brand & Semantic Palette (Flutter + Next.js)

| Token | Light Mode (Default — Verified `ForgeColors`) | Dark Mode (Accessible Complement) | Intended Usage |
| :--- | :--- | :--- | :--- |
| `--forge-bg` / `ForgeColors.background` | `#F7F7F5` | `#111210` | Primary workspace & page canvas |
| `--forge-surface` / `ForgeColors.surface` | `#FFFFFF` | `#1A1B18` | KPI cards, Ledger containers, Navigation panels |
| `--forge-surface-muted` / `ForgeColors.surfaceMuted` | `#EEEEEC` | `#262722` | Table headers, filter chips, neutral inputs |
| `--forge-lime` / `ForgeColors.lime` | `#D4F95A` | `#D4F95A` | Primary CTA buttons, active indicator badges *(always pair with `#161616` dark text for >= 4.5:1 WCAG AA contrast!)* |
| `--forge-lime-soft` / `ForgeColors.limeSoft` | `#ECF9B8` | `#2B3516` | Active tags, positive KPI deltas, highlight chips |
| `--forge-ink` / `ForgeColors.charcoal` | `#161616` | `#F4F4F0` | Headings, KPI figures, table primary copy |
| `--forge-ink-muted` / `ForgeColors.textSecondary` | `#6E6E6A` | `#A1A19A` | Captions, breadcrumbs, secondary labels |
| `--forge-border` / `ForgeColors.border` | `#E6E6E2` | `#2F302B` | `1px` crisp card & table hairlines (zero heavy elevation shadows!) |
| `--forge-success` / `ForgeColors.success` | `#2E8B57` | `#4ADE80` | Active status, paid state, balanced reconciliation |
| `--forge-warning` / `ForgeColors.warning` | `#D97706` | `#FBBF24` | Grace window, unconfigured Phase 2–7 notice, SLA warning |
| `--forge-danger` / `ForgeColors.danger` | `#DC2626` | `#F87171` | Overdue debt, error states, denied access, revoked roles |

---

## 2. Typography, Numerals & Geometry

- **Font Stack:** Plus Jakarta Sans / Inter fallback sans-serif (`tabular-nums` / `FontFeature.tabularFigures()` mandatory on every currency figure, branch ID, count, and timestamp).
- **Radii:** Cards `20px` (Mobile Flutter `CardThemeData` `RoundedRectangleBorder(borderRadius: 20)` matching verified `forge_theme.dart:35`!) / `16px–20px` cards & `12px` buttons/inputs on Desktop Next.js.
- **Motion & Contrast:** Zero flashy gradients or fake glow shadows; calm matte hairline cards (`1px solid #E6E6E2`), high-contrast lime CTAs with `#161616` foreground text.

---

## 3. Dual-Surface Navigation Specification (Section 6 Aligned)

### Pocket Owner Mobile (`forge-app/` — 5 Destinations)
1. **Overview** (`Icons.dashboard_outlined`) — Branch selector, Owner KPI cards (honest `"Configured in Phase 2/3/5"` placeholders for unbuilt ledgers + live real Branch stats), Quick Org/Branch details, Audit snapshot.
2. **Finance** (`Icons.account_balance_wallet_outlined`) — Honest Phase 2 Accounting / Billing readiness container (`NOT CONFIGURED YET — Phase 2/3`) with currency/FY entity config summary.
3. **CRM** (`Icons.people_alt_outlined`) — Phase 5–6 Lead Pipeline & Omnichannel readiness card + OpenWA/Meta Channel Config Status (live messaging disabled).
4. **Operations** (`Icons.storefront_outlined`) — Active Branch details, facility occupancy/hours metadata, staff/branch role assignment list.
5. **More** (`Icons.grid_view_outlined`) — RBAC Roles & Staff Assignment summary, Audit Log feed, Settings, Theme toggle, Workspace switcher / Sign Out.

### Desktop Owner Console (`forge-owner-web/` — Next.js Collapsible Sidebar, 14 Sections)
Grouped cleanly into 4 logical bands:
- **Core:** `Overview`
- **Finance & Money:** `Accounting`, `Transactions`, `Sales and Invoices`, `Purchasing`
- **Growth & Members:** `Members`, `CRM`, `Inbox`, `Automation`
- **Operations & Governance:** `Inventory`, `Equipment`, `HR and Payroll`, `Reports`, `Settings`

> Every Phase 2–7 unimplemented sidebar route renders an honest, accessible **`Planned Module (Phase X)`** container clearly naming its scheduled Phase and permission requirements — zero fake metrics, zero dummy success buttons.
