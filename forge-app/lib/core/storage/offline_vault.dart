import 'dart:convert';
import 'package:hive_ce_flutter/hive_ce_flutter.dart';
import '../../models/user_role.dart';
import 'secure_token_store.dart';

class OfflineVault {
  OfflineVault({required this.tokenStore});

  static const _sessionBoxName = 'forge_session_v1';
  static const _foodBoxName = 'forge_food_logs_v1';
  static const _outboxBoxName = 'forge_outbox_v1';
  static const _workoutBoxName = 'forge_workouts_v1';
  static const _planBoxName = 'forge_workout_plans_v1';
  static const _draftBoxName = 'forge_workout_draft_v1';
  static const _onboardingBoxName = 'forge_onboarding_v1';
  static const _activeSessionKey = 'active_session';

  final SecureTokenStore tokenStore;
  Box<String>? _sessionBox;
  Box<String>? _foodBox;
  Box<String>? _outboxBox;
  Box<String>? _workoutBox;
  Box<String>? _planBox;
  Box<String>? _draftBox;
  Box<String>? _onboardingBox;
  bool _initialized = false;

  bool get isOpen =>
      _initialized &&
      (_sessionBox?.isOpen ?? false) &&
      (_foodBox?.isOpen ?? false) &&
      (_outboxBox?.isOpen ?? false) &&
      (_workoutBox?.isOpen ?? false) &&
      (_planBox?.isOpen ?? false) &&
      (_draftBox?.isOpen ?? false) &&
      (_onboardingBox?.isOpen ?? false);

  /// Initializes encrypted Hive boxes.
  /// Pass [storagePath] in unit/integration tests for real disk isolation.
  Future<void> initialize({String? storagePath}) async {
    if (isOpen) return;

    if (storagePath != null) {
      Hive.init(storagePath);
    } else {
      await Hive.initFlutter('forge_vault');
    }

    final aesKey = await tokenStore.getOrCreateVaultKey();
    final cipher = HiveAesCipher(aesKey);

    _sessionBox = await Hive.openBox<String>(
      _sessionBoxName,
      encryptionCipher: cipher,
    );
    _foodBox = await Hive.openBox<String>(
      _foodBoxName,
      encryptionCipher: cipher,
    );
    _outboxBox = await Hive.openBox<String>(
      _outboxBoxName,
      encryptionCipher: cipher,
    );
    _workoutBox = await Hive.openBox<String>(
      _workoutBoxName,
      encryptionCipher: cipher,
    );
    _planBox = await Hive.openBox<String>(
      _planBoxName,
      encryptionCipher: cipher,
    );
    _draftBox = await Hive.openBox<String>(
      _draftBoxName,
      encryptionCipher: cipher,
    );
    _onboardingBox = await Hive.openBox<String>(
      _onboardingBoxName,
      encryptionCipher: cipher,
    );
    _initialized = true;
  }

  Future<void> close() async {
    await _sessionBox?.close();
    await _foodBox?.close();
    await _outboxBox?.close();
    await _workoutBox?.close();
    await _planBox?.close();
    await _draftBox?.close();
    await _onboardingBox?.close();
    await Hive.close();
    _sessionBox = null;
    _foodBox = null;
    _outboxBox = null;
    _workoutBox = null;
    _planBox = null;
    _draftBox = null;
    _onboardingBox = null;
    _initialized = false;
  }

  Future<void> saveSession(ForgeSession session) async {
    if (!isOpen) return;
    await _sessionBox!.put(_activeSessionKey, jsonEncode(session.toJson()));
  }

  ForgeSession? loadSession() {
    if (!isOpen) return null;
    final raw = _sessionBox!.get(_activeSessionKey);
    if (raw == null || raw.isEmpty) return null;
    try {
      final map = jsonDecode(raw) as Map<String, dynamic>;
      final session = ForgeSession.fromJson(map);
      if (session.userId.isEmpty) return null;
      return session;
    } catch (_) {
      return null;
    }
  }

  Future<void> clearSession() async {
    if (!isOpen) return;
    await _sessionBox!.delete(_activeSessionKey);
  }

  String _foodKey(String userId, String loggedDate) => '${userId}_$loggedDate';

  List<Map<String, dynamic>> loadFoodLogs(String userId, String loggedDate) {
    if (!isOpen) return [];
    final raw = _foodBox!.get(_foodKey(userId, loggedDate));
    if (raw == null || raw.isEmpty) return [];
    try {
      final list = jsonDecode(raw) as List<dynamic>;
      return list.map((e) => Map<String, dynamic>.from(e as Map)).toList();
    } catch (_) {
      return [];
    }
  }

  Future<void> saveFoodLogs(
    String userId,
    String loggedDate,
    List<Map<String, dynamic>> logs,
  ) async {
    if (!isOpen) return;
    await _foodBox!.put(_foodKey(userId, loggedDate), jsonEncode(logs));
  }

  String _outboxKey(String userId) => 'outbox_$userId';

  List<Map<String, dynamic>> loadOutbox(String userId) {
    if (!isOpen) return [];
    final raw = _outboxBox!.get(_outboxKey(userId));
    if (raw == null || raw.isEmpty) return [];
    try {
      final list = jsonDecode(raw) as List<dynamic>;
      return list.map((e) => Map<String, dynamic>.from(e as Map)).toList();
    } catch (_) {
      return [];
    }
  }

  Future<void> saveOutbox(
    String userId,
    List<Map<String, dynamic>> items,
  ) async {
    if (!isOpen) return;
    await _outboxBox!.put(_outboxKey(userId), jsonEncode(items));
  }

  String _workoutsKey(String userId) => 'workouts_$userId';
  String _plansKey(String userId) => 'plans_$userId';
  String _draftKey(String userId) => 'draft_$userId';

  List<Map<String, dynamic>> _readJsonList(Box<String>? box, String key) {
    if (!isOpen || box == null) return [];
    final raw = box.get(key);
    if (raw == null || raw.isEmpty) return [];
    try {
      final list = jsonDecode(raw) as List<dynamic>;
      return list.map((e) => Map<String, dynamic>.from(e as Map)).toList();
    } catch (_) {
      return [];
    }
  }

  List<Map<String, dynamic>> loadWorkouts(String userId) =>
      _readJsonList(_workoutBox, _workoutsKey(userId));

  Future<void> saveWorkouts(
    String userId,
    List<Map<String, dynamic>> workouts,
  ) async {
    if (!isOpen) return;
    await _workoutBox!.put(_workoutsKey(userId), jsonEncode(workouts));
  }

  List<Map<String, dynamic>> loadWorkoutPlans(String userId) =>
      _readJsonList(_planBox, _plansKey(userId));

  Future<void> saveWorkoutPlans(
    String userId,
    List<Map<String, dynamic>> plans,
  ) async {
    if (!isOpen) return;
    await _planBox!.put(_plansKey(userId), jsonEncode(plans));
  }

  Map<String, dynamic>? loadWorkoutDraft(String userId) {
    if (!isOpen) return null;
    final raw = _draftBox!.get(_draftKey(userId));
    if (raw == null || raw.isEmpty) return null;
    try {
      return Map<String, dynamic>.from(jsonDecode(raw) as Map);
    } catch (_) {
      return null;
    }
  }

  Future<void> saveWorkoutDraft(
    String userId,
    Map<String, dynamic> draft,
  ) async {
    if (!isOpen) return;
    await _draftBox!.put(_draftKey(userId), jsonEncode(draft));
  }

  Future<void> clearWorkoutDraft(String userId) async {
    if (!isOpen) return;
    await _draftBox!.delete(_draftKey(userId));
  }

  String _onboardingKey(String userId) => 'onboarding_$userId';

  /// Returns the device-local onboarding answers, or null when the member has
  /// never started setup on this device.
  Map<String, dynamic>? loadOnboarding(String userId) {
    if (!isOpen) return null;
    final raw = _onboardingBox!.get(_onboardingKey(userId));
    if (raw == null || raw.isEmpty) return null;
    try {
      return Map<String, dynamic>.from(jsonDecode(raw) as Map);
    } catch (_) {
      return null;
    }
  }

  Future<void> saveOnboarding(
    String userId,
    Map<String, dynamic> profile,
  ) async {
    if (!isOpen) return;
    await _onboardingBox!.put(_onboardingKey(userId), jsonEncode(profile));
  }

  Future<void> clearOnboarding(String userId) async {
    if (!isOpen) return;
    await _onboardingBox!.delete(_onboardingKey(userId));
  }

  String _waterKey(String userId, String dateKey) => '${userId}_water_$dateKey';

  int loadHydrationMl(String userId, String dateKey) {
    if (!isOpen) return 0;
    final raw = _foodBox!.get(_waterKey(userId, dateKey));
    return int.tryParse(raw ?? '') ?? 0;
  }

  Future<void> saveHydrationMl(
    String userId,
    String dateKey,
    int ml,
  ) async {
    if (!isOpen) return;
    await _foodBox!.put(_waterKey(userId, dateKey), '${ml < 0 ? 0 : ml}');
  }

  Map<String, int> loadHydrationHistory(String userId) {
    if (!isOpen) return {};
    final prefix = '${userId}_water_';
    final out = <String, int>{};
    for (final k in _foodBox!.keys) {
      final ks = k.toString();
      if (ks.startsWith(prefix)) {
        final dateKey = ks.substring(prefix.length);
        out[dateKey] = int.tryParse(_foodBox!.get(k) ?? '') ?? 0;
      }
    }
    return out;
  }

  String _bookmarksKey(String userId) => '${userId}_article_bookmarks';

  Set<String> loadArticleBookmarks(String userId) {
    if (!isOpen) return {};
    final raw = _onboardingBox!.get(_bookmarksKey(userId));
    if (raw == null || raw.isEmpty) return {};
    try {
      final list = jsonDecode(raw) as List<dynamic>;
      return list.map((e) => e.toString()).toSet();
    } catch (_) {
      return {};
    }
  }

  Future<void> saveArticleBookmarks(String userId, Set<String> slugs) async {
    if (!isOpen) return;
    await _onboardingBox!.put(_bookmarksKey(userId), jsonEncode(slugs.toList()));
  }

  String _customFoodsKey(String userId) => '${userId}_custom_foods';

  List<Map<String, dynamic>> loadCustomFoods(String userId) =>
      _readJsonList(_onboardingBox, _customFoodsKey(userId));

  Future<void> saveCustomFoods(
    String userId,
    List<Map<String, dynamic>> items,
  ) async {
    if (!isOpen) return;
    await _onboardingBox!.put(_customFoodsKey(userId), jsonEncode(items));
  }

  String _spaceOutboxKey(String userId) => '${userId}_space_outbox';

  List<Map<String, dynamic>> loadSpaceOutbox(String userId) =>
      _readJsonList(_outboxBox, _spaceOutboxKey(userId));

  Future<void> saveSpaceOutbox(
    String userId,
    List<Map<String, dynamic>> items,
  ) async {
    if (!isOpen) return;
    await _outboxBox!.put(_spaceOutboxKey(userId), jsonEncode(items));
  }

  Future<void> wipeUserData(String userId) async {
    if (!isOpen) return;
    await clearSession();
    await _outboxBox!.delete(_outboxKey(userId));
    await _outboxBox!.delete(_spaceOutboxKey(userId));
    await _workoutBox!.delete(_workoutsKey(userId));
    await _planBox!.delete(_plansKey(userId));
    await _draftBox!.delete(_draftKey(userId));
    await _onboardingBox!.delete(_onboardingKey(userId));
    await _onboardingBox!.delete(_bookmarksKey(userId));
    await _onboardingBox!.delete(_customFoodsKey(userId));
    final prefix = '${userId}_';
    final keysToDelete = _foodBox!.keys
        .where((k) => k.toString().startsWith(prefix))
        .toList();
    if (keysToDelete.isNotEmpty) {
      await _foodBox!.deleteAll(keysToDelete);
    }
  }
}
