# app.md — FORGE FITNESS Mobile Client Specification (`forge-app/`)

**Last Updated:** 2026-12-02  
**Target Framework:** Flutter `3.47.9` / Dart `3.13.7`  
**Platforms:** Android (minSdk Flutter default, targetSdk Flutter default) & iOS (`IPHONEOS_DEPLOYMENT_TARGET = 15.0`); Web/Desktop supported for local testing.

---

## 1. Module & Directory Architecture

```text
forge-app/lib/
├── main.dart                         # App bootstrap, secure vault init, Auth vs MainShell routing
├── core/
│   ├── config/
│   │   └── app_config.dart           # Env-based API URLs (--dart-define=FORGE_API_URL), pilot feature flags
│   └── storage/
│       ├── secure_token_store.dart   # Keychain/Keystore JWT + 256-bit AES vault key storage
│       ├── offline_vault.dart        # Encrypted hive_ce boxes (session, food_logs, outbox_queue)
│       └── sync_service.dart         # Idempotent outbox replay & server reconciliation
├── ai_coach/
│   ├── biomechanics.dart             # Joint angles, torso lean, framing checks
│   ├── form_analyzer.dart            # Rep phase state machine & scoring
│   └── one_euro_filter.dart          # Velocity-adaptive landmark smoothing
├── models/
│   ├── user_role.dart                # UserRole enum, ForgeSession model (JSON-serializable)
│   └── workout_models.dart           # Workout/Plan/Set models, MET burn, Epley 1RM, PRs, WeeklyAnalytics
├── services/
│   ├── api_client.dart               # Authenticated HTTP client (Bearer token, typed errors, no fake fallback)
│   └── space_service.dart            # Authenticated Socket.IO / messaging service (Phase 2 gated)
├── theme/
│   └── forge_theme.dart              # Light theme tokens (#F7F7F5, #FFFFFF, #D4F95A, #161616)
└── screens/
    ├── auth/auth_screen.dart         # Real login/register UI with explicit error banner
    ├── shell/main_shell.dart         # 5-tab navigation shell preserving tab state (IndexedStack)
    ├── home/home_tab.dart            # Approved weekly calendar, real workout/food KPIs, weekly insight & draft resume
    ├── workouts/
    │   ├── workout_session_screen.dart  # Live workout runner, rest timer, overload hints & editor
    │   ├── workout_plans_screen.dart    # Workout splits builder + opt-in starter templates
    │   └── workout_history_screen.dart  # Filterable session history, edit/repeat/delete & PR leaderboard
    ├── exercises/exercises_tab.dart  # Exercise catalog browser + video sheet + feedback
    ├── learn/learn_tab.dart          # Workouts, Articles, Diets, Recipes, Calculators
    ├── space/space_tab.dart          # Pilot-gated Inbox placeholder (coaching deferred to Stage 9)
    ├── settings/settings_tab.dart    # Profile info, privacy persistence, secure logout
    ├── gyms/find_gym_screen.dart     # Chennai gym directory search
    ├── ai_coach/ai_form_coach_screen.dart  # Form simulator (explicitly labeled until Stage 8 real ML)
    └── owner/owner_dashboard_view.dart     # Phase 2 Owner workspace (disabled during pilot)
```

---

## 2. Environment & Endpoint Configuration

- **`FORGE_API_URL`** (`--dart-define=FORGE_API_URL=https://api.example.com`):
  - When omitted in debug/dev: uses `http://10.0.2.2:3030` on Android (`!kIsWeb && defaultTargetPlatform == TargetPlatform.android`) and `http://localhost:3030` on iOS Simulator, macOS, Linux, Windows, and Web.
  - Physical mobile devices in LAN testing MUST pass `--dart-define=FORGE_API_URL=http://<LAN_IP>:3030`; production releases MUST use `https://...`.
- **`FORGE_ENABLE_PHASE2`** (`bool.fromEnvironment('FORGE_ENABLE_PHASE2', defaultValue: false)`):
  - Must remain `false` for the Stage 1–8 individual-user pilot.

---

## 3. Security & Offline Persistence Contract (Stage 1)

1. **Token & Key Storage (`SecureTokenStore`):**
   - Stores JWT `accessToken` and a 32-byte random AES-256 key (`forge_vault_aes_key`) in `FlutterSecureStorage` (iOS Keychain / Android EncryptedSharedPreferences).
   - Exposes a clean `KeyValueSecretDriver` interface so unit/widget tests can inject an isolated in-memory driver while production uses `FlutterSecureStorage`.
2. **Encrypted Local Database (`OfflineVault`):**
   - Backed by `hive_ce` opened with `HiveAesCipher(aesKey)`.
   - Boxes:
     - `forge_session`: persists active `ForgeSession` (`userId`, `userName`, `email`, `role`, `hidePhoneNumber`, `preferredUnits`, `preferredTheme`) so offline restarts keep the user authenticated.
     - `forge_food_logs`: keyed by `userId` so switching accounts never exposes a previous user's food entries; stores `clientId`, `serverId`, `mealType`, `itemName`, `calories`, macros, `loggedDate`, `syncStatus`.
     - `forge_outbox`: ordered list of pending mutations (`ADD_FOOD`, `DELETE_FOOD`, `UPDATE_PREFS`) replayed automatically when connectivity returns.
3. **Authentication Rules:**
   - Wrong password (`401`), invalid registration (`400`/`409`), unverified Google login (`401`), or unreachable backend on first login **must display an explicit error message and keep the user on `AuthScreen`**.
   - Any `401` received during an authenticated API call clears local session/tokens and returns the user to `AuthScreen` with a re-authentication notice.
   - `Sign Out` calls `POST /api/v1/auth/logout` (revoking `tokenVersion` on server when online), clears `SecureTokenStore`, clears `OfflineVault` user boxes, and resets UI state.
4. **Platform Permissions & Network Hardening:**
   - **Android (`android/app/src/main/AndroidManifest.xml`):** Declares `android.permission.INTERNET`, sets `android:allowBackup="false"`, and references `@xml/network_security_config` (disallowing cleartext HTTP except `localhost` and `10.0.2.2` for local dev). Camera and fine/coarse location permissions will be added in Stages 7–8 alongside those native plugins.
   - **iOS (`ios/Runner/Info.plist`):** Sets `CFBundleDisplayName` to `Forge Fitness` and `NSAppTransportSecurity` with `NSAllowsArbitraryLoads = false` and `NSAllowsLocalNetworking = true`.

---

## 4. Navigation & Visual Design Tokens

- **Colors:** Background `#F7F7F5`, Surface `#FFFFFF`, Muted `#EEEEEC`, Lime Accent `#D4F95A`, Soft Lime `#ECF9B8`, Ink `#161616`, Secondary Ink `#6E6E6A`, Border `#E6E6E2`.
- **Tab Bar State Preservation:** `MainShell` uses `IndexedStack` so switching among the 5 tabs preserves controllers, scroll positions, search text, and loaded lists.
- **Tab 4 Naming Note:** Currently rendered as `Inbox` vs `Space` — Stage 6 awaits explicit owner approval (prompt Stage 6 proposes `Home, Exercises, Learn, Inbox, Settings`, while the Home PNG depicts `Space`). In Stage 1, Tab 4 displays the honest solo-pilot status without fake trainers or conversations.
