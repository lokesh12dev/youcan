import 'dart:async';

import 'package:flutter/material.dart';
import 'package:http/http.dart' as http;

import 'core/config/app_config.dart';
import 'core/storage/offline_vault.dart';
import 'core/storage/secure_token_store.dart';
import 'core/storage/sync_service.dart';
import 'features/owner/pocket_owner_shell.dart';
import 'models/onboarding_profile.dart';
import 'models/user_role.dart';
import 'screens/auth/auth_screen.dart';
import 'screens/shell/main_shell.dart';
import 'screens/trainer/trainer_main_shell.dart';
import 'services/api_client.dart';
import 'theme/forge_theme.dart';
import 'visual/screens/onboarding/onboarding_flow.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  runApp(const ForgeFitnessApp());
}

class ForgeFitnessApp extends StatefulWidget {
  const ForgeFitnessApp({
    super.key,
    this.tokenStore,
    this.httpClient,
    this.storagePath,
    this.apiBaseUrl,
    this.enableOwnerOverride,
  });

  final SecureTokenStore? tokenStore;
  final http.Client? httpClient;
  final String? storagePath;
  final String? apiBaseUrl;
  final bool? enableOwnerOverride;

  @override
  State<ForgeFitnessApp> createState() => _ForgeFitnessAppState();
}

class _ForgeFitnessAppState extends State<ForgeFitnessApp> {
  late final SecureTokenStore _tokenStore;
  late final OfflineVault _vault;
  late final ForgeApiClient _api;
  late final SyncService _sync;

  ForgeSession? _session;
  String? _temporaryAccessToken;
  String? _pendingNewUserId;
  bool _initializing = true;
  bool _preferMemberMode = false;
  bool _onboardingPending = false;
  String? _authNotice;

  bool get _ownerFeatureEnabled =>
      widget.enableOwnerOverride ??
      (AppConfig.enablePhase2Workspaces && AppConfig.enableOwnerWorkspace);

  ThemeMode get _themeMode {
    switch (_session?.preferredTheme) {
      case 'LIGHT':
        return ThemeMode.light;
      case 'DARK':
      default:
        return ThemeMode.dark;
    }
  }

  @override
  void initState() {
    super.initState();
    _tokenStore = widget.tokenStore ?? SecureTokenStore();
    _vault = OfflineVault(tokenStore: _tokenStore);
    _api = ForgeApiClient(
      baseUrl: widget.apiBaseUrl,
      httpClient: widget.httpClient,
      tokenProvider: () async =>
          _temporaryAccessToken ?? await _tokenStore.readAccessToken(),
      onUnauthorized: _handleSessionExpired,
    );
    _sync = SyncService(api: _api, vault: _vault);
    _bootstrap();
  }

  Future<void> _bootstrap() async {
    await _vault.initialize(storagePath: widget.storagePath);
    final savedSession = _vault.loadSession();
    final savedToken = await _tokenStore.readAccessToken();

    ForgeSession? activeSession;
    if (savedSession != null && savedToken != null && savedToken.isNotEmpty) {
      activeSession = savedSession;
      // Validate session silently if online; stay logged in offline if network fails.
      try {
        final freshUser = await _api.getMe();
        activeSession = ForgeSession.fromJson(freshUser);
        await _vault.saveSession(activeSession);
      } on ApiException catch (error) {
        if (error.statusCode == 401 || error.statusCode == 403) {
          await _tokenStore.clearAccessToken();
          await _vault.clearSession();
          activeSession = null;
        }
      }
    }

    if (!mounted) return;
    setState(() {
      _session = activeSession;
      _onboardingPending = _readOnboardingPending(activeSession);
      _initializing = false;
    });
  }

  /// Onboarding has no server completion field yet. A device-local `pending`
  /// marker written at sign-up resumes setup after a restart; skipping or
  /// finishing clears it. Only individual members are gated.
  bool _readOnboardingPending(ForgeSession? session) {
    if (session == null ||
        session.role != UserRole.client ||
        session.onboardingCompleted) {
      return false;
    }
    final raw = _vault.loadOnboarding(session.userId);
    if (raw == null) return false;
    return OnboardingProfile.fromJson(raw).pending;
  }

  Future<void> _handleSignedUp(ForgeSession session) async {
    if (session.role != UserRole.client || session.onboardingCompleted) return;
    _pendingNewUserId = session.userId;
  }

  Future<void> _completeOnboarding(ForgeSession updated) async {
    if (_temporaryAccessToken == null) {
      await _vault.saveSession(updated);
    }
    if (!mounted) return;
    setState(() {
      _session = updated;
      _onboardingPending = false;
    });
  }

  Future<void> _handleSessionExpired() async {
    _temporaryAccessToken = null;
    _pendingNewUserId = null;
    _vault.setEphemeralSession(false);
    await _tokenStore.clearAccessToken();
    await _vault.clearSession();
    if (!mounted) return;
    setState(() {
      _session = null;
      _authNotice = 'Your session expired. Please sign in again.';
    });
  }

  Future<void> _handleAuthenticated(
    ForgeSession session,
    String accessToken,
    bool keepSignedIn,
  ) async {
    final isPendingNewClient =
        _pendingNewUserId == session.userId &&
        session.role == UserRole.client &&
        !session.onboardingCompleted;
    _pendingNewUserId = null;
    if (keepSignedIn) {
      _temporaryAccessToken = null;
      _vault.setEphemeralSession(false);
      await _vault.saveSession(session);
      if (isPendingNewClient) {
        await _vault.saveOnboarding(
          session.userId,
          OnboardingProfile(pending: true).toJson(),
        );
      }
      try {
        await _tokenStore.saveAccessToken(accessToken);
      } catch (_) {
        await _vault.clearSession();
        rethrow;
      }
    } else {
      await _tokenStore.clearAccessToken();
      await _vault.clearSession();
      _vault.setEphemeralSession(true);
      _temporaryAccessToken = accessToken;
    }
    if (!mounted) return;
    setState(() {
      _session = session;
      _preferMemberMode = false;
      _onboardingPending = isPendingNewClient || _readOnboardingPending(session);
      _authNotice = null;
    });
  }

  Future<void> _handleLogout({bool deleteAccount = false}) async {
    final userId = _session?.userId;
    try {
      if (deleteAccount) {
        await _api.deleteAccount();
      } else {
        await _api.logout();
      }
    } on ApiException {
      // Proceed with local token/session wipe even if offline on Sign Out;
      // deleteAccount errors are surfaced in SettingsTab before calling onLogout.
      if (deleteAccount) rethrow;
    }

    _temporaryAccessToken = null;
    _vault.setEphemeralSession(false);
    await _tokenStore.clearAccessToken();
    if (deleteAccount && userId != null) {
      await _vault.wipeUserData(userId);
    } else {
      await _vault.clearSession();
    }

    if (!mounted) return;
    setState(() {
      _session = null;
      _preferMemberMode = false;
      _onboardingPending = false;
      _authNotice = null;
    });
  }

  Future<void> _updateThemePref(String themePref) async {
    final current = _session;
    if (current == null) return;
    current.preferredTheme = themePref;
    if (_temporaryAccessToken == null) {
      await _vault.saveSession(current);
    }
    if (mounted) setState(() {});
  }

  @override
  void dispose() {
    _vault.close();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final phase2Enabled =
        widget.enableOwnerOverride ?? AppConfig.enablePhase2Workspaces;
    final showPocketOwner = _session != null &&
        _ownerFeatureEnabled &&
        _session!.role == UserRole.owner &&
        !_preferMemberMode;
    final showTrainerWorkspace = _session != null &&
        phase2Enabled &&
        _session!.role == UserRole.trainer &&
        !_preferMemberMode;
    final showOnboarding = _session != null &&
        _session!.role == UserRole.client &&
        _onboardingPending;

    return MaterialApp(
      title: 'YOUCAN',
      debugShowCheckedModeBanner: false,
      theme: buildForgeTheme(),
      darkTheme: buildForgeDarkTheme(),
      themeMode: _themeMode,
      home: _initializing
          ? Scaffold(
              backgroundColor: ForgeColors.darkBackground,
              body: Center(
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Image.asset(
                      'assets/auth/forge-mark.png',
                      width: 64,
                      height: 48,
                      excludeFromSemantics: true,
                    ),
                    const SizedBox(height: 18),
                    const CircularProgressIndicator(color: ForgeColors.crimson),
                  ],
                ),
              ),
            )
          : _session == null
          ? AuthScreen(
              api: _api,
              initialNotice: _authNotice,
              onSignedUp: _handleSignedUp,
              onAuthenticated: _handleAuthenticated,
            )
          : showOnboarding
          ? OnboardingFlow(
              session: _session!,
              vault: _vault,
              sync: _sync,
              onCompleted: _completeOnboarding,
            )
          : showPocketOwner
          ? PocketOwnerShell(
              session: _session!,
              api: _api,
              onLogout: ({bool deleteAccount = false}) =>
                  _handleLogout(deleteAccount: deleteAccount),
              onSwitchToMemberMode: () =>
                  setState(() => _preferMemberMode = true),
              onThemeChanged: _updateThemePref,
            )
          : showTrainerWorkspace
          ? TrainerMainShell(
              session: _session!,
              api: _api,
              vault: _vault,
              sync: _sync,
              onLogout: ({bool deleteAccount = false}) =>
                  _handleLogout(deleteAccount: deleteAccount),
              onThemeChanged: _updateThemePref,
            )
          : MainShell(
              session: _session!,
              api: _api,
              vault: _vault,
              sync: _sync,
              onThemeChanged: _updateThemePref,
              onSessionUpdated: (updated) async {
                if (_temporaryAccessToken == null) {
                  await _vault.saveSession(updated);
                }
                if (mounted) setState(() => _session = updated);
              },
              onLogout: ({bool deleteAccount = false}) =>
                  _handleLogout(deleteAccount: deleteAccount),
            ),
    );
  }
}
