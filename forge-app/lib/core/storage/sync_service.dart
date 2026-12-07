import 'dart:math';
import '../../models/workout_models.dart';
import '../../services/api_client.dart';
import 'offline_vault.dart';

class SyncResult {
  const SyncResult({
    required this.syncedCount,
    required this.pendingCount,
    this.lastError,
  });

  final int syncedCount;
  final int pendingCount;
  final String? lastError;
}

class SyncService {
  SyncService({
    required this.api,
    required this.vault,
  });

  final ForgeApiClient api;
  final OfflineVault vault;
  final Random _rng = Random.secure();

  String generateClientId([String prefix = 'local']) {
    final ts = DateTime.now().microsecondsSinceEpoch;
    final rand = _rng.nextInt(1 << 20).toRadixString(16);
    return '$prefix-$ts-$rand';
  }

  int pendingCount(String userId) => vault.loadOutbox(userId).length;

  Future<void> _enqueueCoalesced(
    String userId, {
    required String id,
    required String action,
    required Map<String, dynamic> payload,
  }) async {
    final outbox = vault.loadOutbox(userId);
    outbox.removeWhere((o) => o['action'] == action && o['id'] == id);
    outbox.add({
      'id': id,
      'action': action,
      'payload': payload,
    });
    await vault.saveOutbox(userId, outbox);
  }

  List<Map<String, dynamic>> _upsertListByKey(
    List<Map<String, dynamic>> list,
    Map<String, dynamic> item,
  ) {
    final clientId = item['clientId']?.toString();
    final id = item['id']?.toString();
    final copy = list.map((e) => Map<String, dynamic>.from(e)).toList();
    final idx = copy.indexWhere((row) {
      if (clientId != null && clientId.isNotEmpty) {
        if (row['clientId']?.toString() == clientId) return true;
      }
      if (id != null && id.isNotEmpty) {
        if (row['id']?.toString() == id) return true;
      }
      return false;
    });
    if (idx >= 0) {
      copy[idx] = item;
    } else {
      copy.insert(0, item);
    }
    return copy;
  }

  String _resolveServerId(
    List<Map<String, dynamic>> current,
    String fallbackId,
    String? clientId,
  ) {
    for (final row in current) {
      final rid = row['id']?.toString();
      if (rid == fallbackId) return rid!;
      if (clientId != null &&
          clientId.isNotEmpty &&
          row['clientId']?.toString() == clientId &&
          rid != null &&
          rid.isNotEmpty) {
        return rid;
      }
    }
    return fallbackId;
  }

  // -------------------- Food Logs --------------------

  /// Writes food log locally immediately, then attempts server sync or queues outbox.
  Future<Map<String, dynamic>> logFoodOfflineFirst({
    required String userId,
    required String loggedDate,
    required String mealType,
    required String itemName,
    required int calories,
    int proteinGrams = 0,
    int carbsGrams = 0,
    int fatsGrams = 0,
  }) async {
    final clientId = generateClientId();
    final localEntry = <String, dynamic>{
      'id': clientId,
      'clientId': clientId,
      'userId': userId,
      'mealType': mealType,
      'itemName': itemName,
      'calories': calories,
      'proteinGrams': proteinGrams,
      'carbsGrams': carbsGrams,
      'fatsGrams': fatsGrams,
      'loggedDate': loggedDate,
      'syncStatus': 'pending',
    };

    final existing = vault.loadFoodLogs(userId, loggedDate);
    existing.insert(0, localEntry);
    await vault.saveFoodLogs(userId, loggedDate, existing);

    try {
      final serverSaved = await api.logFood(
        clientId: clientId,
        mealType: mealType,
        itemName: itemName,
        calories: calories,
        proteinGrams: proteinGrams,
        carbsGrams: carbsGrams,
        fatsGrams: fatsGrams,
        loggedDate: loggedDate,
      );
      serverSaved['syncStatus'] = 'synced';
      final updated = vault.loadFoodLogs(userId, loggedDate).map((row) {
        if (row['clientId'] == clientId) {
          return serverSaved;
        }
        return row;
      }).toList();
      await vault.saveFoodLogs(userId, loggedDate, updated);
      return serverSaved;
    } on ApiException catch (e) {
      if (!e.isNetworkError) rethrow;
      await _enqueueCoalesced(
        userId,
        id: clientId,
        action: 'ADD_FOOD',
        payload: localEntry,
      );
      return localEntry;
    }
  }

  Future<void> deleteFoodOfflineFirst({
    required String userId,
    required String loggedDate,
    required Map<String, dynamic> entry,
  }) async {
    final entryId = entry['id']?.toString();
    final clientId = entry['clientId']?.toString();

    final remainingLogs = vault.loadFoodLogs(userId, loggedDate).where((row) {
      if (entryId != null && row['id']?.toString() == entryId) return false;
      if (clientId != null && row['clientId']?.toString() == clientId) {
        return false;
      }
      return true;
    }).toList();
    await vault.saveFoodLogs(userId, loggedDate, remainingLogs);

    final outbox = vault.loadOutbox(userId);
    final wasUnsynced = clientId != null &&
        outbox.any((o) => o['action'] == 'ADD_FOOD' && o['id'] == clientId);
    if (wasUnsynced) {
      outbox.removeWhere(
        (o) => o['action'] == 'ADD_FOOD' && o['id'] == clientId,
      );
      await vault.saveOutbox(userId, outbox);
      return;
    }

    if (entryId == null || entryId.startsWith('local-')) {
      return;
    }

    try {
      await api.deleteFoodLog(entryId);
    } on ApiException catch (e) {
      if (!e.isNetworkError) rethrow;
      await _enqueueCoalesced(
        userId,
        id: 'del-$entryId',
        action: 'DELETE_FOOD',
        payload: {'id': entryId},
      );
    }
  }

  Future<({List<Map<String, dynamic>> logs, int pendingCount, String? error})>
      refreshFoodLogs(String userId, String loggedDate) async {
    final localCached = vault.loadFoodLogs(userId, loggedDate);
    try {
      final syncRes = await syncPending(userId);
      final serverRows = await api.fetchLearnList(
        'food-logs',
        queryParameters: {'date': loggedDate},
      );
      final tagged = serverRows.map((r) {
        final copy = Map<String, dynamic>.from(r);
        copy['syncStatus'] = 'synced';
        return copy;
      }).toList();
      await vault.saveFoodLogs(userId, loggedDate, tagged);
      return (logs: tagged, pendingCount: syncRes.pendingCount, error: null);
    } on UnauthorizedException {
      rethrow;
    } on ApiException catch (e) {
      final pending = vault.loadOutbox(userId).length;
      return (logs: localCached, pendingCount: pending, error: e.message);
    }
  }

  // -------------------- Workouts --------------------

  List<WorkoutSessionRecord> loadCachedWorkouts(String userId) {
    return vault
        .loadWorkouts(userId)
        .map(WorkoutSessionRecord.fromJson)
        .toList()
      ..sort((a, b) {
        final cmp = b.workoutDate.compareTo(a.workoutDate);
        return cmp != 0 ? cmp : b.startedAt.compareTo(a.startedAt);
      });
  }

  Future<WorkoutSessionRecord> saveWorkoutOfflineFirst(
    String userId,
    WorkoutSessionRecord record,
  ) async {
    final prepared = record.copy();
    prepared.clientId ??= generateClientId('workout');
    if (prepared.id.isEmpty) {
      prepared.id = prepared.clientId!;
    }
    prepared.recomputeMetrics();
    prepared.syncStatus = 'pending';

    final existing = vault.loadWorkouts(userId);
    await vault.saveWorkouts(
      userId,
      _upsertListByKey(existing, prepared.toJson()),
    );

    try {
      final serverMap = await api.upsertWorkoutSession(prepared.toApiJson());
      serverMap['syncStatus'] = 'synced';
      final synced = WorkoutSessionRecord.fromJson(serverMap);
      final latestLocal = vault.loadWorkouts(userId);
      await vault.saveWorkouts(
        userId,
        _upsertListByKey(latestLocal, synced.toJson()),
      );
      return synced;
    } on ApiException catch (e) {
      if (!e.isNetworkError) rethrow;
      await _enqueueCoalesced(
        userId,
        id: prepared.clientId!,
        action: 'UPSERT_WORKOUT',
        payload: prepared.toJson(),
      );
      return prepared;
    }
  }

  Future<void> deleteWorkoutOfflineFirst(
    String userId,
    WorkoutSessionRecord record,
  ) async {
    final existingRows = vault.loadWorkouts(userId);
    final serverId = _resolveServerId(existingRows, record.id, record.clientId);
    final remaining = existingRows.where((row) {
      if (row['id']?.toString() == serverId || row['id']?.toString() == record.id) {
        return false;
      }
      if (record.clientId != null &&
          row['clientId']?.toString() == record.clientId) {
        return false;
      }
      return true;
    }).toList();
    await vault.saveWorkouts(userId, remaining);

    final outbox = vault.loadOutbox(userId);
    final pendingUpsert = record.clientId != null &&
        outbox.any(
          (o) => o['action'] == 'UPSERT_WORKOUT' && o['id'] == record.clientId,
        );
    if (pendingUpsert) {
      outbox.removeWhere(
        (o) => o['action'] == 'UPSERT_WORKOUT' && o['id'] == record.clientId,
      );
      await vault.saveOutbox(userId, outbox);
    }

    if (serverId.startsWith('local-') || serverId.startsWith('workout-')) {
      return;
    }

    try {
      await api.deleteWorkoutSession(serverId);
    } on ApiException catch (e) {
      if (!e.isNetworkError) rethrow;
      await _enqueueCoalesced(
        userId,
        id: 'del-w-$serverId',
        action: 'DELETE_WORKOUT',
        payload: {'id': serverId},
      );
    }
  }

  Future<
      ({
        List<WorkoutSessionRecord> workouts,
        int pendingCount,
        String? error,
      })> refreshWorkouts(String userId) async {
    final localCached = loadCachedWorkouts(userId);
    try {
      final syncRes = await syncPending(userId);
      final serverRows = await api.fetchWorkoutSessions();
      final outbox = vault.loadOutbox(userId);
      final deletedIds = outbox
          .where((o) => o['action'] == 'DELETE_WORKOUT')
          .map((o) => (o['payload'] as Map)['id']?.toString())
          .whereType<String>()
          .toSet();
      final pendingClientIds = outbox
          .where((o) => o['action'] == 'UPSERT_WORKOUT')
          .map((o) => o['id']?.toString())
          .whereType<String>()
          .toSet();

      var merged = serverRows
          .where((r) => !deletedIds.contains(r['id']?.toString()))
          .map((r) {
        final copy = Map<String, dynamic>.from(r);
        copy['syncStatus'] = 'synced';
        return copy;
      }).toList();

      for (final localRow in vault.loadWorkouts(userId)) {
        final cid = localRow['clientId']?.toString();
        if (cid != null && pendingClientIds.contains(cid)) {
          merged = _upsertListByKey(merged, localRow);
        }
      }

      await vault.saveWorkouts(userId, merged);
      final parsed = merged.map(WorkoutSessionRecord.fromJson).toList()
        ..sort((a, b) {
          final cmp = b.workoutDate.compareTo(a.workoutDate);
          return cmp != 0 ? cmp : b.startedAt.compareTo(a.startedAt);
        });
      return (
        workouts: parsed,
        pendingCount: syncRes.pendingCount,
        error: null,
      );
    } on UnauthorizedException {
      rethrow;
    } on ApiException catch (e) {
      return (
        workouts: localCached,
        pendingCount: vault.loadOutbox(userId).length,
        error: e.message,
      );
    }
  }

  // -------------------- Workout Plans --------------------

  List<WorkoutPlanRecord> loadCachedPlans(String userId) {
    return vault.loadWorkoutPlans(userId).map(WorkoutPlanRecord.fromJson).toList();
  }

  Future<WorkoutPlanRecord> savePlanOfflineFirst(
    String userId,
    WorkoutPlanRecord plan,
  ) async {
    final copy = WorkoutPlanRecord.fromJson(plan.toJson());
    copy.clientId ??= generateClientId('plan');
    if (copy.id.isEmpty || copy.id.startsWith('tpl-')) {
      copy.id = copy.clientId!;
    }
    copy.syncStatus = 'pending';

    await vault.saveWorkoutPlans(
      userId,
      _upsertListByKey(vault.loadWorkoutPlans(userId), copy.toJson()),
    );

    try {
      final serverMap = await api.upsertWorkoutPlan(copy.toApiJson());
      serverMap['syncStatus'] = 'synced';
      final synced = WorkoutPlanRecord.fromJson(serverMap);
      await vault.saveWorkoutPlans(
        userId,
        _upsertListByKey(vault.loadWorkoutPlans(userId), synced.toJson()),
      );
      return synced;
    } on ApiException catch (e) {
      if (!e.isNetworkError) rethrow;
      await _enqueueCoalesced(
        userId,
        id: copy.clientId!,
        action: 'UPSERT_PLAN',
        payload: copy.toJson(),
      );
      return copy;
    }
  }

  Future<void> deletePlanOfflineFirst(
    String userId,
    WorkoutPlanRecord plan,
  ) async {
    final existingRows = vault.loadWorkoutPlans(userId);
    final serverId = _resolveServerId(existingRows, plan.id, plan.clientId);
    final remaining = existingRows.where((row) {
      if (row['id']?.toString() == serverId || row['id']?.toString() == plan.id) {
        return false;
      }
      if (plan.clientId != null &&
          row['clientId']?.toString() == plan.clientId) {
        return false;
      }
      return true;
    }).toList();
    await vault.saveWorkoutPlans(userId, remaining);

    final outbox = vault.loadOutbox(userId);
    final pendingUpsert = plan.clientId != null &&
        outbox.any(
          (o) => o['action'] == 'UPSERT_PLAN' && o['id'] == plan.clientId,
        );
    if (pendingUpsert) {
      outbox.removeWhere(
        (o) => o['action'] == 'UPSERT_PLAN' && o['id'] == plan.clientId,
      );
      await vault.saveOutbox(userId, outbox);
    }

    if (serverId.startsWith('local-') ||
        serverId.startsWith('plan-') ||
        serverId.startsWith('tpl-')) {
      return;
    }

    try {
      await api.deleteWorkoutPlan(serverId);
    } on ApiException catch (e) {
      if (!e.isNetworkError) rethrow;
      await _enqueueCoalesced(
        userId,
        id: 'del-p-$serverId',
        action: 'DELETE_PLAN',
        payload: {'id': serverId},
      );
    }
  }

  Future<
      ({
        List<WorkoutPlanRecord> plans,
        int pendingCount,
        String? error,
      })> refreshPlans(String userId) async {
    final localCached = loadCachedPlans(userId);
    try {
      final syncRes = await syncPending(userId);
      final serverRows = await api.fetchWorkoutPlans();
      final outbox = vault.loadOutbox(userId);
      final deletedIds = outbox
          .where((o) => o['action'] == 'DELETE_PLAN')
          .map((o) => (o['payload'] as Map)['id']?.toString())
          .whereType<String>()
          .toSet();
      final pendingClientIds = outbox
          .where((o) => o['action'] == 'UPSERT_PLAN')
          .map((o) => o['id']?.toString())
          .whereType<String>()
          .toSet();

      var merged = serverRows
          .where((r) => !deletedIds.contains(r['id']?.toString()))
          .map((r) {
        final copy = Map<String, dynamic>.from(r);
        copy['syncStatus'] = 'synced';
        return copy;
      }).toList();

      for (final localRow in vault.loadWorkoutPlans(userId)) {
        final cid = localRow['clientId']?.toString();
        if (cid != null && pendingClientIds.contains(cid)) {
          merged = _upsertListByKey(merged, localRow);
        }
      }

      await vault.saveWorkoutPlans(userId, merged);
      return (
        plans: merged.map(WorkoutPlanRecord.fromJson).toList(),
        pendingCount: syncRes.pendingCount,
        error: null,
      );
    } on UnauthorizedException {
      rethrow;
    } on ApiException catch (e) {
      return (
        plans: localCached,
        pendingCount: vault.loadOutbox(userId).length,
        error: e.message,
      );
    }
  }

  // -------------------- Outbox Sync & Preferences --------------------

  Future<SyncResult> syncPending(String userId) async {
    final outbox = vault.loadOutbox(userId);
    if (outbox.isEmpty) {
      return const SyncResult(syncedCount: 0, pendingCount: 0);
    }

    final remaining = <Map<String, dynamic>>[];
    int synced = 0;
    String? errorMsg;

    for (final item in outbox) {
      if (errorMsg != null) {
        remaining.add(item);
        continue;
      }

      final action = item['action']?.toString();
      final payload = Map<String, dynamic>.from(item['payload'] as Map);

      try {
        if (action == 'ADD_FOOD') {
          final saved = await api.logFood(
            clientId: payload['clientId']?.toString(),
            mealType: payload['mealType'].toString(),
            itemName: payload['itemName'].toString(),
            calories: (payload['calories'] as num).toInt(),
            proteinGrams: (payload['proteinGrams'] as num?)?.toInt() ?? 0,
            carbsGrams: (payload['carbsGrams'] as num?)?.toInt() ?? 0,
            fatsGrams: (payload['fatsGrams'] as num?)?.toInt() ?? 0,
            loggedDate: payload['loggedDate']?.toString(),
          );
          saved['syncStatus'] = 'synced';
          final date = payload['loggedDate'].toString();
          final localRows = vault.loadFoodLogs(userId, date).map((row) {
            if (row['clientId'] == payload['clientId']) return saved;
            return row;
          }).toList();
          await vault.saveFoodLogs(userId, date, localRows);
          synced++;
        } else if (action == 'DELETE_FOOD') {
          await api.deleteFoodLog(payload['id'].toString());
          synced++;
        } else if (action == 'UPSERT_WORKOUT') {
          final parsed = WorkoutSessionRecord.fromJson(payload);
          final serverMap = await api.upsertWorkoutSession(parsed.toApiJson());
          serverMap['syncStatus'] = 'synced';
          await vault.saveWorkouts(
            userId,
            _upsertListByKey(vault.loadWorkouts(userId), serverMap),
          );
          synced++;
        } else if (action == 'DELETE_WORKOUT') {
          await api.deleteWorkoutSession(payload['id'].toString());
          synced++;
        } else if (action == 'UPSERT_PLAN') {
          final parsed = WorkoutPlanRecord.fromJson(payload);
          final serverMap = await api.upsertWorkoutPlan(parsed.toApiJson());
          serverMap['syncStatus'] = 'synced';
          await vault.saveWorkoutPlans(
            userId,
            _upsertListByKey(vault.loadWorkoutPlans(userId), serverMap),
          );
          synced++;
        } else if (action == 'DELETE_PLAN') {
          await api.deleteWorkoutPlan(payload['id'].toString());
          synced++;
        } else if (action == 'UPDATE_PREFS') {
          await api.updateMe(
            name: payload['name']?.toString(),
            hidePhoneNumber: payload['hidePhoneNumber'] as bool?,
            preferredUnits: payload['preferredUnits']?.toString(),
            preferredTheme: payload['preferredTheme']?.toString(),
            extra: _extractExtraPrefs(payload),
          );
          synced++;
        }
      } on UnauthorizedException {
        rethrow;
      } on ApiException catch (e) {
        if (e.statusCode == 404 &&
            (action == 'DELETE_FOOD' ||
                action == 'DELETE_WORKOUT' ||
                action == 'DELETE_PLAN')) {
          synced++;
        } else {
          errorMsg = e.message;
          remaining.add(item);
        }
      }
    }

    await vault.saveOutbox(userId, remaining);
    return SyncResult(
      syncedCount: synced,
      pendingCount: remaining.length,
      lastError: errorMsg,
    );
  }

  Map<String, dynamic>? _extractExtraPrefs(Map<String, dynamic> prefs) {
    final extra = <String, dynamic>{};
    for (final entry in prefs.entries) {
      if (entry.key == 'name' ||
          entry.key == 'hidePhoneNumber' ||
          entry.key == 'preferredUnits' ||
          entry.key == 'preferredTheme') {
        continue;
      }
      extra[entry.key] = entry.value;
    }
    return extra.isEmpty ? null : extra;
  }

  Future<void> queuePreferenceUpdate(
    String userId,
    Map<String, dynamic> prefs,
  ) async {
    try {
      await api.updateMe(
        name: prefs['name']?.toString(),
        hidePhoneNumber: prefs['hidePhoneNumber'] as bool?,
        preferredUnits: prefs['preferredUnits']?.toString(),
        preferredTheme: prefs['preferredTheme']?.toString(),
        extra: _extractExtraPrefs(prefs),
      );
    } on ApiException catch (e) {
      if (!e.isNetworkError) rethrow;
      await _enqueueCoalesced(
        userId,
        id: 'prefs-$userId',
        action: 'UPDATE_PREFS',
        payload: prefs,
      );
    }
  }
}
