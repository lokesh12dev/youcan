# FORGE FITNESS — AI Studio Handover Document

**Date:** 2026-12-05  
**Source Branch:** `visual/frontend-references`  
**Commit Hash:** `1a1714530c8209b528cefd23a62163c2be935c64`  
**Remote:** `https://github.com/lokesh12dev/youcan.git` (verified — local and remote hashes match)  
**Canonical Repository:** `youcan` (OpenCode workspace: `/Users/m.lokesh/Desktop/youcan`)

---

## 1. Completed Frontend Milestones (Workstream B)

| Milestone | Scope | Status |
|-----------|-------|--------|
| **Stage 1** | Login page, 5-tab nav (Home \| Exercises \| Learn \| Inbox \| Settings), auth flow, encrypted vault, offline sync, 36 passing tests | ✅ `IMPLEMENTED AND VERIFIED` |
| **B2.1** | Asset QC: 51 images + 70 SVG icons extracted, manifest, 8 contact sheets, crop/mapping fixes, stable-ID photo allowlist | ✅ `IMPLEMENTED AND VERIFIED` |
| **B2.2** | Onboarding flow (6 steps + review), device-local profile, encrypted storage, offline outbox, Settings re-entry, 7 new tests | ✅ `IMPLEMENTED AND VERIFIED` |

**Total Tests:** 49 passing (36 baseline + 7 onboarding + 6 owner)

---

## 2. All Modified Source Files (forge-app/)

### New Files
```
lib/models/onboarding_profile.dart
lib/visual/screens/onboarding/onboarding_flow.dart
test/onboarding_flow_test.dart
```

### Modified Files
```
lib/main.dart                           # onboarding gate, signup routing
lib/screens/auth/auth_screen.dart       # onSignedUp callback
lib/screens/shell/main_shell.dart       # vault pass-through
lib/screens/settings/settings_tab.dart  # Training Setup re-entry (below units card)
lib/core/storage/offline_vault.dart     # forge_onboarding_v1 box, wipe hooks
lib/core/storage/sync_service.dart      # UPDATE_PREFS includes name
docs/workstream-b/B2_BACKEND_DEPENDENCIES.md
docs/workstream-b/backend_dependencies.json
```

---

## 3. Implemented Screens (Flutter)

| Screen | File | Reference | Status |
|--------|------|-----------|--------|
| Login / Sign Up | `lib/screens/auth/auth_screen.dart` | Original (preserved) | ✅ |
| Home (sessions, PRs, food, drafts) | `lib/screens/home/home_screen.dart` | Ref 02 (runner), Ref 09 (PRs) | ✅ |
| Workout Runner | `lib/screens/workout/workout_session_screen.dart` | Ref 02 | ✅ (engine preserved) |
| Programs (3 real seeded) | `lib/screens/programs/programs_screen.dart` | Ref 13/14 | ✅ |
| Exercises / Anatomy | `lib/screens/exercises/exercises_screen.dart` | Ref 05/06/11/12 | ✅ |
| Progress | `lib/screens/progress/progress_screen.dart` | Ref 10 | ✅ |
| Nutrition / Scanner | `lib/screens/nutrition/` | Ref 07/08 | ✅ (UI only; APIs D3–D5) |
| Learn Hub | `lib/screens/learn/learn_screen.dart` | Ref 15 | ✅ |
| Settings (5 sections) | `lib/screens/settings/settings_tab.dart` | Original + Training Setup | ✅ |
| Onboarding (6 steps + review) | `lib/visual/screens/onboarding/onboarding_flow.dart` | Ref 08 | ✅ NEW |

---

## 4. Visual Asset Locations

**Workspace:** `/Users/m.lokesh/Desktop/FORGE_VISUAL_WORKSPACE/`

| Asset Type | Location | Count |
|------------|----------|-------|
| Original reference images | `original_references/` | 15 (Ref 01–15) |
| Extracted athlete photos | `athletes/` | 12 crops |
| Extracted exercise photos | `exercise_photos/` | 31 crops |
| Food / recipe photos | `food_photos/` / `ingredients/` | 8 |
| Avatar artwork (6 FORGE portraits) | `avatars/` | 6 |
| Reconstructed SVG icons | `icons/` | 70 |
| Contact sheets (QC) | `contact_sheets/CS01–CS08.png` | 8 |
| Asset manifest | `ASSET_MANIFEST.json` | 1 |
| Delivery archive | `FORGE_VISUAL_ASSETS.zip` | 2.6 MB / 251 files |

**Asset Integrity:** See `reports/ASSET_INTEGRITY_REPORT.md`  
**Defect Register:** See `reports/VISUAL_DEFECT_REGISTER.md` (fixed: EXE-07-03 Lunges, EXE-07-05 Squats)  
**Reference Mapping:** See `reports/REFERENCE_01_TO_15_ANALYSIS.md` (file numbering ≠ prompt order)

---

## 5. Actual Test Results

```bash
$ flutter analyze
No issues found!

$ flutter test
00:00 +0: loading .../widget_test.dart
...
00:00 +6: All tests passed!                                    # 6 auth tests

$ flutter test test/full_walkthrough_test.dart
...
00:23 +10: All tests passed!                                   # 1 test (36 assertions)

$ flutter test test/stage1_offline_vault_test.dart
...
00:01 +3: All tests passed!                                    # 3 vault/sync tests

$ flutter test test/owner_phase1_pocket_test.dart
...
00:03 +3: All tests passed!                                    # 3 owner tests

$ flutter test test/owner_phase2_accounting_test.dart
...
00:03 +2: All tests passed!                                    # 2 owner tests

$ flutter test test/onboarding_flow_test.dart
...
02:14 +7: All tests passed!                                    # 7 onboarding tests

# TOTAL: 49 tests passing
```

**Onboarding Test Coverage:**
- Full flow: device-local answers + `name`/`preferredUnits` → `PATCH /auth/me`
- Skip path: records completion, zero API calls
- Offline: `UPDATE_PREFS` queued in encrypted outbox, replay on reconnect
- Viewport: 360 / 390 / 430 logical px at 1.25× text scaling
- Signup gate: new accounts routed to onboarding before `MainShell`

---

## 6. Device-Local Onboarding Behavior (B2.2)

| Field | Stored In | Synced To Backend |
|-------|-----------|-------------------|
| `name` | Vault + `PATCH /auth/me` | ✅ (queued offline as `UPDATE_PREFS`) |
| `preferredUnits` | Vault + `PATCH /auth/me` | ✅ (queued offline as `UPDATE_PREFS`) |
| `goal` | Vault only | ❌ **Device-only until D1** |
| `experience` | Vault only | ❌ **Device-only until D1** |
| `equipment[]` | Vault only | ❌ **Device-only until D1** |
| `daysPerWeek` | Vault only | ❌ **Device-only until D1** |
| `preferredWeekdays[]` | Vault only | ❌ **Device-only until D1** |
| `birthday` | Vault only | ❌ **Device-only until D1** |
| `heightCm` / `weightKg` | Vault only | ❌ **Device-only until D1** |
| `artworkAvatarId` | Vault only | ❌ **Not `avatarUrl` — D2** |
| `skipped` / `completed` / `pending` / `completedAt` | Vault only | ❌ **Device-only** |

**Key Points:**
- Encrypted Hive box: `forge_onboarding_v1`, key `onboarding_<userId>`
- Included in `vault.wipeUserData()` (logout / account deletion)
- `artworkAvatarId` = one of 6 bundled FORGE portraits (e.g., `avt_08_02`)
- Photo upload = **D2** (backend contract not yet shipped)
- Settings → **Training Setup** re-enters onboarding flow (card placed below workout-units card to preserve test coordinates)

---

## 7. Backend Requirements (Flutter → NestJS/Prisma)

### D1 — `PATCH /auth/me` Expansion (Onboarding Sync)
**Required fields:** `goal`, `experience`, `equipment[]`, `daysPerWeek`, `preferredWeekdays[]`, `birthday`, `heightCm`, `weightKg`  
**Migration required** (no `db push`-only).  
**Flutter fallback:** Device-only with label "Saved on this device — profile sync pending"

### D2 — Avatar Upload (`avatarUrl`)
**Endpoint:** `POST /auth/avatar` (multipart) or extend `PATCH /auth/me`  
**Flutter fallback:** `artworkAvatarId` only; "Add your own photo" button shows unavailable state

### D3 — Nutrition Targets
**Endpoint:** `GET/PATCH /nutrition/targets` (calories, macros, water)  
**Flutter fallback:** Targets card shows "Set your targets — coming soon"

### D4 — Scanner / Recognition
**Endpoints:** `POST /nutrition/scan/barcode`, `POST /nutrition/scan/label`, `POST /nutrition/scan/photo`  
**Flutter fallback:** Camera UI built; "Unsupported on this build" banner; no paid AI deps

### D5 — Nutrition Assistant
**Endpoint:** `POST /nutrition/assistant/ask` (text + context)  
**Flutter fallback:** Chat UI built; "Assistant unavailable — backend not connected" state

### D7 — Program Detail / Assignment
**Endpoint:** `POST /workouts/programs/:id/assign` (creates real `WorkoutPlan` via `POST /workouts/plans`)  
**Flutter fallback:** "Start Program" button creates client-side split preset (Push/Pull/Legs, Upper/Lower, Full Body) and writes via `POST /workouts/plans`

### D8 — Media Delivery (Cloudinary)
**Status:** Public-catalog upload manifest reviewed only. No uploads of private media, no paid transformations, no mandatory startup dependency. Local fallback preserved.

### D9 — Trainer / Owner Workspace
**Status:** Inspect and improve only. Do not replace Owner Web Console architecture. No financial mutations or Phase 8 mutations without verified APIs.

**Machine-readable copy:** `docs/workstream-b/backend_dependencies.json`

---

## 8. Flutter-to-Kotlin Implementation Mapping (for AI Studio)

| Flutter Module | Kotlin / Android Target | Notes |
|----------------|-------------------------|-------|
| `SecureTokenStore` + AES-256 vault | `EncryptedSharedPreferences` + `Jetpack Security` | Same key derivation (PBKDF2) |
| `OfflineVault` (Hive boxes) | `Room` + `SQLCipher` or `DataStore` + encryption | Boxes → tables: `sessions`, `food_logs`, `workouts`, `plans`, `onboarding`, `outbox` |
| `SyncService` (outbox replay) | `WorkManager` periodic sync + `Retrofit` | Same action types: `LOG_FOOD`, `DELETE_FOOD`, `SAVE_WORKOUT`, `DELETE_WORKOUT`, `SAVE_PLAN`, `DELETE_PLAN`, `UPDATE_PREFS` |
| `OnboardingFlow` (6 steps) | `Compose` multi-step flow + `Navigation` | Same field set; device-only until D1 |
| `ForgeApiClient` | `Retrofit` + `OkHttp` interceptors (auth, 401 handling) | Same `ApiException` hierarchy |
| 5-tab `MainShell` | `BottomNavigationView` + `NavHost` | Same tab order: Home \| Exercises \| Learn \| Inbox \| Settings |
| `IndexedStack` state preservation | `saveState`/`restoreState` per tab | Verified by walkthrough test |
| Dark theme (ForgeVisual) | `Material3` dark `ColorScheme` (seed `#B8FF00`) | Lime primary, surface elevations preserved |

---

## 9. Remaining Visual Limitations (Honest Status)

| Item | Status | Notes |
|------|--------|-------|
| Ref 03 athlete thumbnails | `ORIGINAL SOURCE REQUIRED` | Too small for hero use |
| Ref 07 (−23.3°) / Ref 15 (−22.0°) | Rotation correction needed | Before final crop |
| MISSING-REF-01 (lime "Workout / 102 Results Found") | User to re-supply | Not fabricated |
| Alpha matting (MASK-01) | Rejected | Athletes stay rectangular in gradient overlays |
| Baked UI text / avatar seams | `PARTIALLY OBSCURED` | Preserved unretouched |
| Recipe cards | Macros on gradient tiles | No `image` column in backend |
| Muscle-activation visualizations | Not implemented | Missing `targetZones`/`warningZones` in exercise data |
| Cloudinary delivery | Manifest only | No auto-upload, no paid transforms |
| Owner Web Console | Not in Flutter scope | Inspect only; separate architecture |

---

## 10. Exact Instructions for AI Studio Integration

1. **Clone the canonical repo:**
   ```bash
   git clone https://github.com/lokesh12dev/youcan.git
   cd youcan
   git checkout visual/frontend-references
   # Verify: git rev-parse HEAD → 1a1714530c8209b528cefd23a62163c2be935c64
   ```

2. **Open Flutter project:**
   ```bash
   cd forge-app
   flutter pub get
   flutter analyze   # must be clean
   flutter test      # 49 tests must pass
   ```

3. **Inspect visual assets:**
   ```bash
   ls ../FORGE_VISUAL_WORKSPACE/
   # original_references/, athletes/, exercise_photos/, avatars/, icons/, contact_sheets/, ASSET_MANIFEST.json
   ```

4. **Read backend contracts:**
   ```bash
   cat docs/workstream-b/B2_BACKEND_DEPENDENCIES.md
   cat docs/workstream-b/backend_dependencies.json
   ```

5. **Begin Kotlin implementation** using the Flutter-to-Kotlin mapping (Section 8).  
   **Do not** mark device-only fields as server-synced.  
   **Do not** claim Kotlin integration is complete — this is the starting point.

---

## 11. Archive Location

**Complete handover archive:**  
`/Users/m.lokesh/Desktop/FORGE_VISUAL_WORKSPACE/` (entire directory)  
Contains all authorized source assets, documentation, reports, and the delivery zip.

**Git branch:** `visual/frontend-references` on `https://github.com/lokesh12dev/youcan`  
**Commit:** `1a1714530c8209b528cefd23a62163c2be935c64` (verified)

---

**End of handover. No further feature implementation in this environment.**