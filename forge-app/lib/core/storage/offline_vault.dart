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
  bool _ephemeralSession = false;
  final Map<String, Map<String, String>> _ephemeralBoxes = {};

  bool get isEphemeralSession => _ephemeralSession;
  void setEphemeralSession(bool value) {
    _ephemeralSession = value;
    if (!value) _ephemeralBoxes.clear();
  }

  String _boxId(Box<String>? box) {
    if (identical(box, _sessionBox)) return _sessionBoxName;
    if (identical(box, _foodBox)) return _foodBoxName;
    if (identical(box, _outboxBox)) return _outboxBoxName;
    if (identical(box, _workoutBox)) return _workoutBoxName;
    if (identical(box, _planBox)) return _planBoxName;
    if (identical(box, _draftBox)) return _draftBoxName;
    if (identical(box, _onboardingBox)) return _onboardingBoxName;
    return box?.name ?? 'default';
  }

  String? _readBox(Box<String>? box, String key) {
    if (!isOpen || box == null) return null;
    if (_ephemeralSession) return _ephemeralBoxes[_boxId(box)]?[key];
    return box.get(key);
  }

  Future<void> _writeBox(Box<String>? box, String key, String value) async {
    if (!isOpen || box == null) return;
    if (_ephemeralSession) {
      _ephemeralBoxes.putIfAbsent(_boxId(box), () => <String, String>{})[key] =
          value;
      return;
    }
    await box.put(key, value);
  }

  Future<void> _deleteBoxKey(Box<String>? box, String key) async {
    if (!isOpen || box == null) return;
    if (_ephemeralSession) {
      _ephemeralBoxes[_boxId(box)]?.remove(key);
      return;
    }
    await box.delete(key);
  }

  Iterable<String> _boxKeys(Box<String>? box) {
    if (!isOpen || box == null) return const [];
    if (_ephemeralSession) {
      return _ephemeralBoxes[_boxId(box)]?.keys ?? const [];
    }
    return box.keys.map((k) => k.toString());
  }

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
    Future<void> closeBoxSafely(Box<String>? box) async {
      try {
        await box?.close();
      } catch (_) {}
    }

    try {
      await closeBoxSafely(_sessionBox);
      await closeBoxSafely(_foodBox);
      await closeBoxSafely(_outboxBox);
      await closeBoxSafely(_workoutBox);
      await closeBoxSafely(_planBox);
      await closeBoxSafely(_draftBox);
      await closeBoxSafely(_onboardingBox);
      try {
        await Hive.close();
      } catch (_) {}
    } finally {
      _ephemeralBoxes.clear();
      _sessionBox = null;
      _foodBox = null;
      _outboxBox = null;
      _workoutBox = null;
      _planBox = null;
      _draftBox = null;
      _onboardingBox = null;
      _initialized = false;
    }
  }

  Future<void> saveSession(ForgeSession session) async {
    if (!isOpen || _ephemeralSession) return;
    await _sessionBox!.put(_activeSessionKey, jsonEncode(session.toJson()));
  }

  ForgeSession? loadSession() {
    if (!isOpen || _ephemeralSession) return null;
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
    _ephemeralBoxes.clear();
    await _sessionBox!.delete(_activeSessionKey);
  }

  String _foodKey(String userId, String loggedDate) => '${userId}_$loggedDate';

  List<Map<String, dynamic>> loadFoodLogs(String userId, String loggedDate) {
    if (!isOpen) return [];
    final raw = _readBox(_foodBox, _foodKey(userId, loggedDate));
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
    await _writeBox(_foodBox, _foodKey(userId, loggedDate), jsonEncode(logs));
  }

  String _outboxKey(String userId) => 'outbox_$userId';

  List<Map<String, dynamic>> loadOutbox(String userId) {
    if (!isOpen) return [];
    final raw = _readBox(_outboxBox, _outboxKey(userId));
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
    await _writeBox(_outboxBox, _outboxKey(userId), jsonEncode(items));
  }

  String _workoutsKey(String userId) => 'workouts_$userId';
  String _plansKey(String userId) => 'plans_$userId';
  String _draftKey(String userId) => 'draft_$userId';

  List<Map<String, dynamic>> _readJsonList(Box<String>? box, String key) {
    final raw = _readBox(box, key);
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
    await _writeBox(_workoutBox, _workoutsKey(userId), jsonEncode(workouts));
  }

  List<Map<String, dynamic>> loadWorkoutPlans(String userId) =>
      _readJsonList(_planBox, _plansKey(userId));

  Future<void> saveWorkoutPlans(
    String userId,
    List<Map<String, dynamic>> plans,
  ) async {
    await _writeBox(_planBox, _plansKey(userId), jsonEncode(plans));
  }

  Map<String, dynamic>? loadWorkoutDraft(String userId) {
    final raw = _readBox(_draftBox, _draftKey(userId));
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
    await _writeBox(_draftBox, _draftKey(userId), jsonEncode(draft));
  }

  Future<void> clearWorkoutDraft(String userId) async {
    await _deleteBoxKey(_draftBox, _draftKey(userId));
  }

  String _onboardingKey(String userId) => 'onboarding_$userId';

  /// Returns the device-local onboarding answers, or null when the member has
  /// never started setup on this device.
  Map<String, dynamic>? loadOnboarding(String userId) {
    final raw = _readBox(_onboardingBox, _onboardingKey(userId));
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
    await _writeBox(
      _onboardingBox,
      _onboardingKey(userId),
      jsonEncode(profile),
    );
  }

  Future<void> clearOnboarding(String userId) async {
    await _deleteBoxKey(_onboardingBox, _onboardingKey(userId));
  }

  String _waterKey(String userId, String dateKey) => '${userId}_water_$dateKey';

  int loadHydrationMl(String userId, String dateKey) {
    final raw = _readBox(_foodBox, _waterKey(userId, dateKey));
    return int.tryParse(raw ?? '') ?? 0;
  }

  Future<void> saveHydrationMl(String userId, String dateKey, int ml) async {
    await _writeBox(_foodBox, _waterKey(userId, dateKey), '${ml < 0 ? 0 : ml}');
  }

  Map<String, int> loadHydrationHistory(String userId) {
    if (!isOpen) return {};
    final prefix = '${userId}_water_';
    final out = <String, int>{};
    for (final ks in _boxKeys(_foodBox)) {
      if (ks.startsWith(prefix)) {
        final dateKey = ks.substring(prefix.length);
        out[dateKey] = int.tryParse(_readBox(_foodBox, ks) ?? '') ?? 0;
      }
    }
    return out;
  }

  String _bookmarksKey(String userId) => '${userId}_article_bookmarks';

  String _measurementsKey(String userId) => 'body_measurements_$userId';

  List<Map<String, dynamic>> loadBodyMeasurements(String userId) =>
      _readJsonList(_onboardingBox, _measurementsKey(userId));

  Future<void> saveBodyMeasurements(
    String userId,
    List<Map<String, dynamic>> items,
  ) async {
    await _writeBox(
      _onboardingBox,
      _measurementsKey(userId),
      jsonEncode(items),
    );
  }

  Set<String> loadArticleBookmarks(String userId) {
    final raw = _readBox(_onboardingBox, _bookmarksKey(userId));
    if (raw == null || raw.isEmpty) return {};
    try {
      final list = jsonDecode(raw) as List<dynamic>;
      return list.map((e) => e.toString()).toSet();
    } catch (_) {
      return {};
    }
  }

  Future<void> saveArticleBookmarks(String userId, Set<String> slugs) async {
    await _writeBox(
      _onboardingBox,
      _bookmarksKey(userId),
      jsonEncode(slugs.toList()),
    );
  }

  String _customFoodsKey(String userId) => '${userId}_custom_foods';

  List<Map<String, dynamic>> loadCustomFoods(String userId) =>
      _readJsonList(_onboardingBox, _customFoodsKey(userId));

  Future<void> saveCustomFoods(
    String userId,
    List<Map<String, dynamic>> items,
  ) async {
    await _writeBox(_onboardingBox, _customFoodsKey(userId), jsonEncode(items));
  }

  String _spaceOutboxKey(String userId) => '${userId}_space_outbox';

  List<Map<String, dynamic>> loadSpaceOutbox(String userId) =>
      _readJsonList(_outboxBox, _spaceOutboxKey(userId));

  Future<void> saveSpaceOutbox(
    String userId,
    List<Map<String, dynamic>> items,
  ) async {
    await _writeBox(_outboxBox, _spaceOutboxKey(userId), jsonEncode(items));
  }

  Map<String, dynamic>? loadJsonMap(String key) {
    final raw = _readBox(_onboardingBox, key);
    if (raw == null || raw.isEmpty) return null;
    try {
      return Map<String, dynamic>.from(jsonDecode(raw) as Map);
    } catch (_) {
      return null;
    }
  }

  Future<void> saveJsonMap(String key, Map<String, dynamic> value) async {
    await _writeBox(_onboardingBox, key, jsonEncode(value));
  }

  List<Map<String, dynamic>> loadJsonList(String key) =>
      _readJsonList(_onboardingBox, key);

  Future<void> saveJsonList(
    String key,
    List<Map<String, dynamic>> items,
  ) async {
    await _writeBox(_onboardingBox, key, jsonEncode(items));
  }

  Future<void> wipeUserData(String userId) async {
    if (!isOpen) return;
    if (loadSession()?.userId == userId) {
      await clearSession();
    }
    await _outboxBox!.delete(_outboxKey(userId));
    await _outboxBox!.delete(_spaceOutboxKey(userId));
    await _workoutBox!.delete(_workoutsKey(userId));
    await _planBox!.delete(_plansKey(userId));
    await _draftBox!.delete(_draftKey(userId));
    await _onboardingBox!.delete(_onboardingKey(userId));
    await _onboardingBox!.delete(_bookmarksKey(userId));
    await _onboardingBox!.delete(_customFoodsKey(userId));
    await _onboardingBox!.delete(_measurementsKey(userId));
    await _onboardingBox!.delete('nutrition_targets_$userId');
    await _onboardingBox!.delete('grocery_list_v2_$userId');
    await _onboardingBox!.delete('nutrition_recipes_$userId');
    await _onboardingBox!.delete('member_portal_$userId');
    await _onboardingBox!.delete('member_card_$userId');
    final prefix = '${userId}_';
    final scopedOnboardingKeys = _onboardingBox!.keys
        .where((k) => k.toString().startsWith(prefix))
        .toList();
    if (scopedOnboardingKeys.isNotEmpty) {
      await _onboardingBox!.deleteAll(scopedOnboardingKeys);
    }
    final keysToDelete = _foodBox!.keys
        .where((k) => k.toString().startsWith(prefix))
        .toList();
    if (keysToDelete.isNotEmpty) {
      await _foodBox!.deleteAll(keysToDelete);
    }
  }
}
