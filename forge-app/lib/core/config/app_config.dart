import 'package:flutter/foundation.dart';

class AppConfig {
  static const String _envApiUrl = String.fromEnvironment(
    'FORGE_API_URL',
    defaultValue: '',
  );

  /// Feature gate for Phase 2 multi-role workspaces (Trainer & Owner).
  /// Remains false throughout Stages 1–8 (individual-user pilot).
  static const bool enablePhase2Workspaces = bool.fromEnvironment(
    'FORGE_ENABLE_PHASE2',
    defaultValue: false,
  );

  /// Dedicated Pocket Owner flag. Remains false unless explicitly enabled
  /// alongside Phase 2 workspaces.
  static const bool enableOwnerWorkspace = bool.fromEnvironment(
    'FORGE_ENABLE_OWNER',
    defaultValue: false,
  );

  /// External OAuth sign-in flags remain hidden unless configured.
  static const bool enableGoogleAuth = bool.fromEnvironment(
    'FORGE_ENABLE_GOOGLE_AUTH',
    defaultValue: false,
  );

  static const bool enableAppleAuth = bool.fromEnvironment(
    'FORGE_ENABLE_APPLE_AUTH',
    defaultValue: false,
  );

  /// Base origin (scheme + host + port) without `/api/v1`.
  static String get apiOrigin {
    if (_envApiUrl.isNotEmpty) {
      return _envApiUrl.replaceAll(RegExp(r'/+$'), '');
    }
    if (!kIsWeb && defaultTargetPlatform == TargetPlatform.android) {
      // Android emulator routes host loopback through 10.0.2.2
      return 'http://10.0.2.2:3030';
    }
    return 'http://localhost:3030';
  }

  static String get apiBaseUrl => '$apiOrigin/api/v1';

  static String get socketBaseUrl => apiOrigin;
}
