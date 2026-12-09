# Historical Repository Reference (V10.1 recovery)

Targeted GitHub inspection of the earlier `lokesh12dev` repositories,
compared against this canonical working tree. No repository was cloned and
no historical repository was modified.

Inspected on 2026-12-09 with authenticated `gh` access.

## Repository inventory

| Repository | Visibility | Branches inspected | Head / reference | Finding |
| --- | --- | --- | --- | --- |
| `youcan` | public | `main`, `expermenal`, `forge/master-integration`, `gemini/v9-master-construction`, `visual/frontend-references` | current tree | Canonical project; no recovery needed. |
| `forge-aistudio-latest` | public | `main` | `ef90db8` | AI Studio export: Kotlin/Compose Android app (`app/`), Firebase config, 21 AI Studio images in `public/assets/aistudio/`, OpenNutriTracker copy. |
| `aistudio` | — | — | — | **Does not exist** under the account (HTTP 404). `forge-aistudio-latest` is the actual repository. |
| `forge-fitness-staging` | private | `main` (`f0a74b0`), `m8v-verified-import` (`6d04550`), `forge/owner-os-v2` (`c70ecd8`) | `6d04550` | Earlier full-stack version of this same product (forge-app, forge-backend, forge-owner-web, infra, scripts) plus extensive historical verification documents. |
| `youcan1` | public | `main` | `218c8e3` | AI Studio Kotlin/Compose export, structurally the same family as `forge-aistudio-latest` but a different head. |

Related repositories seen but outside the requested list: `youcan2`,
`forge-clone`, `forge-fitness-os`, `forge-fitness-os-v2`,
`forge-fitness-media`, `Forge`, `namma-forge`.

## Comparison result

`forge-fitness-staging @ m8v-verified-import` has 897 files; 63 paths do not
exist in the canonical tree. Almost all are historical reports or superseded
implementations:

- Historical reports (`FORGE_COMPLETE_FEATURE_MATRIX.md`,
  `FORGE_DEFECT_REGISTER.md`, `FORGE_SECURITY_VERIFICATION.md`,
  `FORGE_RELEASE_READINESS.md`, `M4`–`M8` reports, integration evidence).
  **Not copied**: they describe an older codebase and would conflict with the
  current acceptance register. They remain readable on GitHub for history.
- Superseded backend files (`common/env-validation.ts`,
  `request-logger.middleware.ts`, `safe-exception.filter.ts`,
  `media/cloudinary-media.service.ts`, old `hrms`/`inventory` services).
  Equivalents already exist in the current backend under evolved paths
  (`media/cloudinary-media.provider.ts`, `owner/hr`, `owner/purchasing`,
  `owner/inventory`). **Not imported.**
- Old Prisma migrations `0011`–`0014` with a legacy numbering scheme. The
  current schema has 38 newer migrations; importing old ones would corrupt
  migration history. **Not imported.**
- `forge-app/lib/services/space_service.dart`: an older chat store containing
  hardcoded demo threads, which violates the no-fake-data invariant and has
  been superseded by the current Space implementation. **Not imported.**
- `forge-app/test/member_form_simulator_safety_test.dart`: valuable intent
  (the form simulator must not POST a fake session), but it imports removed
  paths. The behavior should be re-covered by a current test if the simulator
  remains; tracked as a follow-up rather than copied verbatim.
- Owner-web `middleware.ts`, `lib/inventory-api.ts`, Clerk exchange route:
  current owner web has its own BFF/session architecture; merge would be
  risky. Reviewed only.
- `forge-backend/assets/fonts/NotoSans*` (including Tamil): potentially useful
  for Tamil PDF output. Not imported yet; OFL-licensed and safe to recover if
  a PDF/report requirement needs embedded Tamil glyphs.

The `forge-aistudio-latest` / `youcan1` Android apps are a different stack
(Kotlin/Compose + Firebase) from the canonical Flutter + NestJS product and
are preserved as historical reference only. Their `public/assets/aistudio`
images are AI Studio UI mockups, not approved product media.

## Guidance for future agents

1. Prefer the current implementation; recover an old file only after proving
   the equivalent is missing or broken here.
2. Never merge whole repositories or import legacy migrations.
3. Use the historical reports as context, never as current verification.
4. If a private repository becomes inaccessible, record the limitation and
   continue with the accessible sources.
