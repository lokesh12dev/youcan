import 'package:flutter/material.dart';
import 'package:http/http.dart' as http;

import 'core/storage/offline_vault.dart';
import 'core/storage/secure_token_store.dart';
import 'core/storage/sync_service.dart';
import 'models/user_role.dart';
import 'screens/auth/auth_screen.dart';
import 'screens/shell/main_shell.dart';
import 'services/api_client.dart';
import 'theme/forge_theme.dart';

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
  });

  final SecureTokenStore? tokenStore;
  final http.Client? httpClient;
  final String? storagePath;
  final String? apiBaseUrl;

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
  bool _initializing = true;
  String? _authNotice;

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
      _initializing = false;
    });
  }

  Future<void> _handleSessionExpired() async {
    _temporaryAccessToken = null;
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
    if (keepSignedIn) {
      await _vault.saveSession(session);
      try {
        await _tokenStore.saveAccessToken(accessToken);
      } catch (_) {
        await _vault.clearSession();
        rethrow;
      }
    } else {
      await _tokenStore.clearAccessToken();
      await _vault.clearSession();
      _temporaryAccessToken = accessToken;
    }
    if (!mounted) return;
    setState(() {
      _session = session;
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
    await _tokenStore.clearAccessToken();
    if (deleteAccount && userId != null) {
      await _vault.wipeUserData(userId);
    } else {
      await _vault.clearSession();
    }

    if (!mounted) return;
    setState(() {
      _session = null;
      _authNotice = null;
    });
  }

  @override
  void dispose() {
    _vault.close();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'Forge Fitness',
      debugShowCheckedModeBanner: false,
      theme: buildForgeTheme(),
      home: _initializing
          ? const Scaffold(
              backgroundColor: ForgeColors.background,
              body: Center(child: CircularProgressIndicator()),
            )
          : _session == null
          ? AuthScreen(
              api: _api,
              initialNotice: _authNotice,
              onAuthenticated: _handleAuthenticated,
            )
          : MainShell(
              session: _session!,
              api: _api,
              vault: _vault,
              sync: _sync,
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
