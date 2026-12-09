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
  SyncService({required this.api, required this.vault});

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
    outbox.add({'id': id, 'action': action, 'payload': payload});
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
    int? fiberGrams,
    String? foodItemId,
    String? servingId,
    String? servingLabel,
    double? quantity,
    String? source,
    String? notes,
    String? mutationId,
  }) async {
    final clientId = mutationId ?? generateClientId();
    final existing = vault.loadFoodLogs(userId, loggedDate);
    if (mutationId != null) {
      for (final row in existing) {
        if (row['clientId'] == mutationId) return row;
      }
    }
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
      'fiberGrams': ?fiberGrams,
      'foodItemId': ?foodItemId,
      'servingId': ?servingId,
      'servingLabel': ?servingLabel,
      'quantity': ?quantity,
      'source': ?source,
      'notes': ?notes,
      'loggedDate': loggedDate,
      'syncStatus': 'pending',
    };

    existing.insert(0, localEntry);
    await vault.saveFoodLogs(userId, loggedDate, existing);

    try {
      final serverSaved = foodItemId != null
          ? await api.logNutritionFood(
              clientId: clientId,
              foodId: foodItemId,
              servingId: servingId,
              quantity: quantity ?? 1,
              mealType: mealType,
              itemName: itemName,
              notes: notes,
              loggedDate: loggedDate,
            )
          : await api.logFood(
              clientId: clientId,
              mealType: mealType,
              itemName: itemName,
              calories: calories,
              proteinGrams: proteinGrams,
              carbsGrams: carbsGrams,
              fatsGrams: fatsGrams,
              fiberGrams: fiberGrams,
              quantity: quantity,
              servingLabel: servingLabel,
              source: source,
              notes: notes,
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
      if (!e.isNetworkError) {
        // A rejected entry must not linger in the local diary as a phantom row.
        final rows = vault
            .loadFoodLogs(userId, loggedDate)
            .where((row) => row['clientId'] != clientId)
            .toList();
        await vault.saveFoodLogs(userId, loggedDate, rows);
        rethrow;
      }
      await _enqueueCoalesced(
        userId,
        id: clientId,
        action: 'ADD_FOOD',
        payload: localEntry,
      );
      return localEntry;
    }
  }

  /// Logs a recipe as one consolidated diary row. The optimistic row carries
  /// the same scaled snapshot the server will compute; a rejected write is
  /// rolled back instead of being shown as consumed food.
  Future<Map<String, dynamic>> logRecipeOfflineFirst({
    required String userId,
    required String loggedDate,
    required String recipeId,
    required String recipeTitle,
    required double servings,
    required int recipeServings,
    required String mealType,
    required int calories,
    required int proteinGrams,
    required int carbsGrams,
    required int fatsGrams,
    int? fiberGrams,
    String? notes,
  }) async {
    final clientId = generateClientId('recipe');
    final localEntry = <String, dynamic>{
      'id': clientId,
      'clientId': clientId,
      'userId': userId,
      'mealType': mealType,
      'itemName': recipeTitle,
      'calories': calories,
      'proteinGrams': proteinGrams,
      'carbsGrams': carbsGrams,
      'fatsGrams': fatsGrams,
      'fiberGrams': ?fiberGrams,
      'servingLabel': '$servings of $recipeServings servings',
      'quantity': servings,
      'source': 'CALCULATED_RECIPE',
      'notes': ?notes,
      'loggedDate': loggedDate,
      'syncStatus': 'pending',
    };
    final existing = vault.loadFoodLogs(userId, loggedDate);
    existing.insert(0, localEntry);
    await vault.saveFoodLogs(userId, loggedDate, existing);

    try {
      final serverSaved = await api.logNutritionRecipe(
        clientId: clientId,
        recipeId: recipeId,
        servings: servings,
        mealType: mealType,
        loggedDate: loggedDate,
        notes: notes,
      );
      serverSaved['syncStatus'] = 'synced';
      final updated = vault.loadFoodLogs(userId, loggedDate).map((row) {
        if (row['clientId'] == clientId) return serverSaved;
        return row;
      }).toList();
      await vault.saveFoodLogs(userId, loggedDate, updated);
      return serverSaved;
    } on ApiException catch (e) {
      if (!e.isNetworkError) {
        final rows = vault
            .loadFoodLogs(userId, loggedDate)
            .where((row) => row['clientId'] != clientId)
            .toList();
        await vault.saveFoodLogs(userId, loggedDate, rows);
        rethrow;
      }
      await _enqueueCoalesced(
        userId,
        id: clientId,
        action: 'LOG_RECIPE',
        payload: {
          ...localEntry,
          'recipeId': recipeId,
          'servings': servings,
        },
      );
      return localEntry;
    }
  }

  /// Adds hydration immediately to the local day cache and syncs it when the
  /// network allows. The replay is idempotent because it keeps the client id.
  Future<int> addWaterOfflineFirst({
    required String userId,
    required String loggedDate,
    required int amountMl,
    String? intakeType,
    String? bottlePreset,
  }) async {
    final clientId = generateClientId();
    final local = <String, dynamic>{
      'id': clientId,
      'clientId': clientId,
      'amountMl': amountMl,
      'loggedDate': loggedDate,
      'intakeType': intakeType ?? 'water',
      if (bottlePreset != null) 'bottlePreset': bottlePreset,
      'syncStatus': 'pending',
    };
    final total = vault.loadHydrationMl(userId, loggedDate) + amountMl;
    await vault.saveHydrationMl(userId, loggedDate, total);
    final items = vault
        .loadJsonList('water_${userId}_$loggedDate')
        .toList(growable: true)
      ..insert(0, local);
    await vault.saveJsonList('water_${userId}_$loggedDate', items);

    try {
      final saved = await api.logNutritionWater(
        clientId: clientId,
        amountMl: amountMl,
        loggedDate: loggedDate,
        intakeType: intakeType,
        bottlePreset: bottlePreset,
      );
      saved['syncStatus'] = 'synced';
      final next = vault
          .loadJsonList('water_${userId}_$loggedDate')
          .map((row) => row['clientId'] == clientId ? saved : row)
          .toList();
      await vault.saveJsonList('water_${userId}_$loggedDate', next);
    } on ApiException catch (e) {
      if (!e.isNetworkError) rethrow;
      await _enqueueCoalesced(
        userId,
        id: clientId,
        action: 'ADD_WATER',
        payload: local,
      );
    }
    return total;
  }

  /// Refreshes hydration for one day, keeping not-yet-replayed local adds on top
  /// of the server total so the UI never hides water the member already drank.
  Future<
    ({
      int totalMl,
      List<Map<String, dynamic>> items,
      bool hasPending,
      String? error,
    })
  >
  refreshHydration({
    required String userId,
    required String loggedDate,
  }) async {
    final cacheKey = 'water_${userId}_$loggedDate';
    final cachedItems = vault.loadJsonList(cacheKey);
    final pending = pendingWaterMl(userId, loggedDate);
    final pendingClientIds = <String>{};
    for (final row in vault.loadOutbox(userId)) {
      if (row['action'] != 'ADD_WATER') continue;
      final payload = row['payload'] as Map?;
      if (payload?['loggedDate']?.toString() != loggedDate) continue;
      final clientId = payload?['clientId']?.toString();
      if (clientId != null && clientId.isNotEmpty) {
        pendingClientIds.add(clientId);
      }
    }

    try {
      final res = await api.fetchNutritionWater(date: loggedDate);
      final serverItems = (res['items'] as List? ?? const [])
          .whereType<Map>()
          .map((row) => Map<String, dynamic>.from(row))
          .toList(growable: false);
      final localPending = cachedItems
          .where(
            (row) => pendingClientIds.contains(row['clientId']?.toString()),
          )
          .toList(growable: false);
      final merged = <Map<String, dynamic>>[...localPending, ...serverItems];
      final serverTotal =
          (res['totalMl'] as num?)?.toInt() ??
          serverItems.fold<int>(
            0,
            (acc, row) => acc + ((row['amountMl'] as num?)?.toInt() ?? 0),
          );
      final total = serverTotal + pending;
      await vault.saveJsonList(cacheKey, merged);
      await vault.saveHydrationMl(userId, loggedDate, total);
      return (
        totalMl: total,
        items: merged,
        hasPending: pending > 0,
        error: null,
      );
    } on UnauthorizedException {
      rethrow;
    } on ApiException catch (e) {
      return (
        totalMl: vault.loadHydrationMl(userId, loggedDate),
        items: cachedItems,
        hasPending: pending > 0,
        error: e.message,
      );
    }
  }

  Future<Map<String, dynamic>> updateFoodOfflineFirst({
    required String userId,
    required String loggedDate,
    required Map<String, dynamic> existingEntry,
    required String mealType,
    required String itemName,
    required int calories,
    int proteinGrams = 0,
    int carbsGrams = 0,
    int fatsGrams = 0,
  }) async {
    final oldDate = existingEntry['loggedDate']?.toString() ?? loggedDate;
    var entryId = existingEntry['id']?.toString() ?? '';
    final clientId = existingEntry['clientId']?.toString();

    // If background sync already replaced local-* with a server ID in the vault,
    // recover the real server ID so edits never drop into an orphan local- row.
    final currentOldRows = vault.loadFoodLogs(userId, oldDate);
    if ((entryId.isEmpty || entryId.startsWith('local-')) &&
        clientId != null &&
        clientId.isNotEmpty) {
      for (final r in currentOldRows) {
        if (r['clientId']?.toString() == clientId &&
            r['id'] != null &&
            !r['id'].toString().startsWith('local-')) {
          entryId = r['id'].toString();
          break;
        }
      }
    }

    final updatedLocal = <String, dynamic>{
      ...existingEntry,
      if (entryId.isNotEmpty) 'id': entryId,
      'mealType': mealType,
      'itemName': itemName,
      'calories': calories,
      'proteinGrams': proteinGrams,
      'carbsGrams': carbsGrams,
      'fatsGrams': fatsGrams,
      'loggedDate': loggedDate,
      'syncStatus': 'pending',
    };

    bool matchesEntry(Map<String, dynamic> row) {
      final sameServerId =
          entryId.isNotEmpty && row['id']?.toString() == entryId;
      final sameClientId =
          clientId != null &&
          clientId.isNotEmpty &&
          row['clientId']?.toString() == clientId;
      return sameServerId || sameClientId;
    }

    if (oldDate != loggedDate) {
      await vault.saveFoodLogs(
        userId,
        oldDate,
        currentOldRows.where((row) => !matchesEntry(row)).toList(),
      );
      final targetRows =
          vault
              .loadFoodLogs(userId, loggedDate)
              .where((row) => !matchesEntry(row))
              .toList()
            ..insert(0, updatedLocal);
      await vault.saveFoodLogs(userId, loggedDate, targetRows);
    } else {
      final localRows = currentOldRows
          .map((row) => matchesEntry(row) ? updatedLocal : row)
          .toList();
      await vault.saveFoodLogs(userId, loggedDate, localRows);
    }

    // If this row is still sitting in ADD_FOOD outbox, coalesce directly in place.
    final outbox = vault.loadOutbox(userId);
    final matchKey = (clientId != null && clientId.isNotEmpty)
        ? clientId
        : entryId;
    final pendingAddIdx = matchKey.isEmpty
        ? -1
        : outbox.indexWhere(
            (o) => o['action'] == 'ADD_FOOD' && o['id'] == matchKey,
          );
    if (pendingAddIdx >= 0) {
      outbox[pendingAddIdx] = {
        ...outbox[pendingAddIdx],
        'payload': updatedLocal,
      };
      await vault.saveOutbox(userId, outbox);
      return updatedLocal;
    }

    if (entryId.isEmpty || entryId.startsWith('local-')) {
      return updatedLocal;
    }

    try {
      final serverSaved = await api.updateFoodLog(
        entryId,
        mealType: mealType,
        itemName: itemName,
        calories: calories,
        proteinGrams: proteinGrams,
        carbsGrams: carbsGrams,
        fatsGrams: fatsGrams,
        loggedDate: loggedDate,
      );
      serverSaved['syncStatus'] = 'synced';
      final syncedRows = vault.loadFoodLogs(userId, loggedDate).map((row) {
        return row['id']?.toString() == entryId ? serverSaved : row;
      }).toList();
      await vault.saveFoodLogs(userId, loggedDate, syncedRows);
      return serverSaved;
    } on ApiException catch (e) {
      if (!e.isNetworkError) rethrow;
      await _enqueueCoalesced(
        userId,
        id: 'upd-$entryId',
        action: 'UPDATE_FOOD',
        payload: {
          'id': entryId,
          'loggedDate': loggedDate,
          'mealType': mealType,
          'itemName': itemName,
          'calories': calories,
          'proteinGrams': proteinGrams,
          'carbsGrams': carbsGrams,
          'fatsGrams': fatsGrams,
        },
      );
      return updatedLocal;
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
    final pendingAddKey = (clientId != null && clientId.isNotEmpty)
        ? clientId
        : (entryId != null && entryId.startsWith('local-') ? entryId : null);
    final wasUnsynced =
        pendingAddKey != null &&
        outbox.any(
          (o) => o['action'] == 'ADD_FOOD' && o['id'] == pendingAddKey,
        );
    var outboxChanged = false;
    if (wasUnsynced) {
      outbox.removeWhere(
        (o) => o['action'] == 'ADD_FOOD' && o['id'] == pendingAddKey,
      );
      outboxChanged = true;
    }
    if (entryId != null && entryId.isNotEmpty) {
      final beforeLen = outbox.length;
      outbox.removeWhere(
        (o) => o['action'] == 'UPDATE_FOOD' && o['id'] == 'upd-$entryId',
      );
      if (outbox.length != beforeLen) outboxChanged = true;
    }
    if (outboxChanged) {
      await vault.saveOutbox(userId, outbox);
    }
    if (wasUnsynced || entryId == null || entryId.startsWith('local-')) {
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
      final outbox = vault.loadOutbox(userId);
      final deletedIds = outbox
          .where((o) => o['action'] == 'DELETE_FOOD')
          .map((o) => (o['payload'] as Map)['id']?.toString())
          .whereType<String>()
          .toSet();
      final pendingUpdatesById = <String, Map<String, dynamic>>{};
      for (final o in outbox.where((o) => o['action'] == 'UPDATE_FOOD')) {
        final payload = Map<String, dynamic>.from(o['payload'] as Map);
        final id = payload['id']?.toString();
        if (id != null && payload['loggedDate']?.toString() == loggedDate) {
          pendingUpdatesById[id] = {...payload, 'syncStatus': 'pending'};
        }
      }
      final merged = <Map<String, dynamic>>[];
      for (final r in serverRows) {
        final id = r['id']?.toString();
        if (id != null && deletedIds.contains(id)) continue;
        if (id != null && pendingUpdatesById.containsKey(id)) {
          merged.add(pendingUpdatesById.remove(id)!);
        } else {
          final copy = Map<String, dynamic>.from(r);
          copy['syncStatus'] = 'synced';
          merged.add(copy);
        }
      }
      for (final remainingUpd in pendingUpdatesById.values) {
        merged.insert(0, remainingUpd);
      }
      for (final o in outbox.where((o) => o['action'] == 'ADD_FOOD')) {
        final payload = Map<String, dynamic>.from(o['payload'] as Map);
        if (payload['loggedDate']?.toString() == loggedDate) {
          payload['syncStatus'] = 'pending';
          merged.insert(0, payload);
        }
      }
      await vault.saveFoodLogs(userId, loggedDate, merged);
      return (
        logs: merged,
        pendingCount: syncRes.pendingCount,
        error: syncRes.lastError,
      );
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
      if (row['id']?.toString() == serverId ||
          row['id']?.toString() == record.id) {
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
    final pendingUpsert =
        record.clientId != null &&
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
    ({List<WorkoutSessionRecord> workouts, int pendingCount, String? error})
  >
  refreshWorkouts(String userId) async {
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
          })
          .toList();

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
        pendingCount: _pendingMeasurementCount(userId),
        error: e.message,
      );
    }
  }

  // -------------------- Workout Plans --------------------

  List<WorkoutPlanRecord> loadCachedPlans(String userId) {
    return vault
        .loadWorkoutPlans(userId)
        .map(WorkoutPlanRecord.fromJson)
        .toList();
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
      if (row['id']?.toString() == serverId ||
          row['id']?.toString() == plan.id) {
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
    final pendingUpsert =
        plan.clientId != null &&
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

  Future<({List<WorkoutPlanRecord> plans, int pendingCount, String? error})>
  refreshPlans(String userId) async {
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
          })
          .toList();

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

  // -------------------- Body Measurements --------------------

  List<Map<String, dynamic>> loadCachedBodyMeasurements(String userId) {
    final rows =
        vault
            .loadBodyMeasurements(userId)
            .map((row) => Map<String, dynamic>.from(row))
            .toList()
          ..sort(
            (a, b) => (b['measuredOn'] ?? '').toString().compareTo(
              (a['measuredOn'] ?? '').toString(),
            ),
          );
    return rows;
  }

  int _pendingMeasurementCount(String userId) {
    return vault
        .loadOutbox(userId)
        .where(
          (item) =>
              item['action'] == 'UPSERT_MEASUREMENT' ||
              item['action'] == 'DELETE_MEASUREMENT',
        )
        .length;
  }

  List<Map<String, dynamic>> _upsertMeasurementList(
    List<Map<String, dynamic>> rows,
    Map<String, dynamic> item,
  ) {
    final list = rows.map((row) => Map<String, dynamic>.from(row)).toList();
    final measuredOn = item['measuredOn']?.toString();
    final id = item['id']?.toString();
    list.removeWhere(
      (row) =>
          (measuredOn != null &&
              measuredOn.isNotEmpty &&
              row['measuredOn']?.toString() == measuredOn) ||
          (id != null &&
              id.isNotEmpty &&
              !id.startsWith('local-') &&
              row['id']?.toString() == id),
    );
    list.insert(0, item);
    return list;
  }

  /// Only whitelisted metric fields are sent; local bookkeeping fields such as
  /// `syncStatus` would be rejected by the API's strict DTO validation.
  Map<String, dynamic> _measurementApiPayload(Map<String, dynamic> payload) {
    const metricKeys = [
      'weightKg',
      'bodyFatPct',
      'chestCm',
      'waistCm',
      'hipsCm',
      'armCm',
      'thighCm',
    ];
    final out = <String, dynamic>{
      'measuredOn': payload['measuredOn'].toString(),
    };
    for (final key in metricKeys) {
      if (!payload.containsKey(key)) continue;
      final value = payload[key];
      // An explicit null clears a previously stored metric; omitted keys keep
      // their existing server value.
      if (value == null) {
        out[key] = null;
      } else if (value is num) {
        out[key] = value.toDouble();
      }
    }
    if (payload.containsKey('notes')) {
      final notes = payload['notes']?.toString().trim();
      out['notes'] = (notes == null || notes.isEmpty) ? null : notes;
    }
    return out;
  }

  Future<Map<String, dynamic>> saveBodyMeasurementOfflineFirst({
    required String userId,
    required Map<String, dynamic> payload,
  }) async {
    final measuredOn = payload['measuredOn'].toString();
    final previousRows = loadCachedBodyMeasurements(userId);
    final prepared = <String, dynamic>{
      ...payload,
      'id': payload['id']?.toString().isNotEmpty == true
          ? payload['id'].toString()
          : 'local-measure-$userId-$measuredOn',
      'syncStatus': 'pending',
    };
    await vault.saveBodyMeasurements(
      userId,
      _upsertMeasurementList(previousRows, prepared),
    );

    try {
      final server = await api.upsertBodyMeasurement(
        _measurementApiPayload(payload),
      );
      server['syncStatus'] = 'synced';
      await vault.saveBodyMeasurements(
        userId,
        _upsertMeasurementList(vault.loadBodyMeasurements(userId), server),
      );
      return server;
    } on UnauthorizedException {
      rethrow;
    } on ApiException catch (e) {
      if (!e.isNetworkError) {
        // A rejected reading must not masquerade as a saved pending record.
        await vault.saveBodyMeasurements(userId, previousRows);
        rethrow;
      }
      await _enqueueCoalesced(
        userId,
        id: 'measure-$userId-$measuredOn',
        action: 'UPSERT_MEASUREMENT',
        payload: {...payload, 'syncStatus': 'pending'},
      );
      return prepared;
    }
  }

  Future<void> deleteBodyMeasurementOfflineFirst(
    String userId,
    Map<String, dynamic> record,
  ) async {
    final measuredOn = record['measuredOn']?.toString();
    final id = record['id']?.toString() ?? '';
    final previousRows = loadCachedBodyMeasurements(userId);
    final previousOutbox = vault.loadOutbox(userId);
    final remaining = previousRows
        .where(
          (row) =>
              measuredOn == null || row['measuredOn']?.toString() != measuredOn,
        )
        .toList();
    await vault.saveBodyMeasurements(userId, remaining);

    final outbox = vault.loadOutbox(userId);
    final hadPendingUpsert = outbox.any(
      (o) =>
          o['action'] == 'UPSERT_MEASUREMENT' &&
          (o['payload'] as Map)['measuredOn']?.toString() == measuredOn,
    );
    if (hadPendingUpsert) {
      outbox.removeWhere(
        (o) =>
            o['action'] == 'UPSERT_MEASUREMENT' &&
            (o['payload'] as Map)['measuredOn']?.toString() == measuredOn,
      );
      await vault.saveOutbox(userId, outbox);
    }

    if (id.isEmpty || id.startsWith('local-')) return;
    try {
      await api.deleteBodyMeasurement(id);
    } on UnauthorizedException {
      rethrow;
    } on ApiException catch (e) {
      if (!e.isNetworkError) {
        // The server refused the delete; keep the reading and any pending
        // edit so the UI does not pretend it was removed.
        await vault.saveBodyMeasurements(userId, previousRows);
        await vault.saveOutbox(userId, previousOutbox);
        rethrow;
      }
      await _enqueueCoalesced(
        userId,
        id: 'del-measure-$id',
        action: 'DELETE_MEASUREMENT',
        payload: {'id': id, 'measuredOn': measuredOn},
      );
    }
  }

  Future<
    ({List<Map<String, dynamic>> measurements, int pendingCount, String? error})
  >
  refreshBodyMeasurements(
    String userId, {
    String? from,
    String? to,
    int limit = 180,
  }) async {
    final localCached = loadCachedBodyMeasurements(userId);
    try {
      await syncPending(userId);
      final serverRows = await api.fetchBodyMeasurements(
        from: from,
        to: to,
        limit: limit,
      );
      final merged = serverRows.map((row) {
        final copy = Map<String, dynamic>.from(row);
        copy['syncStatus'] = 'synced';
        return copy;
      }).toList();

      final pendingDates = vault
          .loadOutbox(userId)
          .where((o) => o['action'] == 'UPSERT_MEASUREMENT')
          .map((o) => (o['payload'] as Map)['measuredOn']?.toString())
          .whereType<String>()
          .toSet();
      if (pendingDates.isNotEmpty) {
        for (final localRow in localCached) {
          final date = localRow['measuredOn']?.toString();
          if (date != null && pendingDates.contains(date)) {
            merged.removeWhere((row) => row['measuredOn']?.toString() == date);
            merged.add(localRow);
          }
        }
      }
      merged.sort(
        (a, b) => (b['measuredOn'] ?? '').toString().compareTo(
          (a['measuredOn'] ?? '').toString(),
        ),
      );
      await vault.saveBodyMeasurements(userId, merged);
      return (
        measurements: merged,
        pendingCount: _pendingMeasurementCount(userId),
        error: null,
      );
    } on UnauthorizedException {
      rethrow;
    } on ApiException catch (e) {
      return (
        measurements: localCached,
        pendingCount: vault.loadOutbox(userId).length,
        error: e.message,
      );
    }
  }

  int pendingWaterMl(String userId, String loggedDate) {
    var total = 0;
    for (final row in vault.loadOutbox(userId)) {
      if (row['action'] == 'ADD_WATER' &&
          (row['payload'] as Map?)?['loggedDate']?.toString() == loggedDate) {
        total += ((row['payload'] as Map)['amountMl'] as num?)?.toInt() ?? 0;
      }
    }
    return total;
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
          final foodItemId = payload['foodItemId']?.toString();
          final saved = foodItemId != null && foodItemId.isNotEmpty
              ? await api.logNutritionFood(
                  clientId: payload['clientId']?.toString(),
                  foodId: foodItemId,
                  servingId: payload['servingId']?.toString(),
                  quantity: (payload['quantity'] as num?)?.toDouble() ?? 1,
                  mealType: payload['mealType'].toString(),
                  itemName: payload['itemName']?.toString(),
                  notes: payload['notes']?.toString(),
                  loggedDate: payload['loggedDate']?.toString(),
                )
              : await api.logFood(
                  clientId: payload['clientId']?.toString(),
                  mealType: payload['mealType'].toString(),
                  itemName: payload['itemName'].toString(),
                  calories: (payload['calories'] as num).toInt(),
                  proteinGrams: (payload['proteinGrams'] as num?)?.toInt() ?? 0,
                  carbsGrams: (payload['carbsGrams'] as num?)?.toInt() ?? 0,
                  fatsGrams: (payload['fatsGrams'] as num?)?.toInt() ?? 0,
                  fiberGrams: (payload['fiberGrams'] as num?)?.toInt(),
                  quantity: (payload['quantity'] as num?)?.toDouble(),
                  servingLabel: payload['servingLabel']?.toString(),
                  source: payload['source']?.toString(),
                  notes: payload['notes']?.toString(),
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
        } else if (action == 'LOG_RECIPE') {
          final recipeId = payload['recipeId']?.toString() ?? '';
          if (recipeId.isEmpty) {
            errorMsg = 'A queued recipe log is missing its recipe id.';
            remaining.add(item);
          } else {
            final saved = await api.logNutritionRecipe(
              clientId: payload['clientId']?.toString(),
              recipeId: recipeId,
              servings: (payload['servings'] as num?)?.toDouble() ?? 1,
              mealType: payload['mealType'].toString(),
              loggedDate: payload['loggedDate']?.toString(),
              notes: payload['notes']?.toString(),
            );
            saved['syncStatus'] = 'synced';
            final date =
                (payload['loggedDate'] ?? saved['loggedDate'] ?? '').toString();
            if (date.isNotEmpty) {
              final localRows = vault.loadFoodLogs(userId, date).map((row) {
                if (row['clientId'] == payload['clientId']) return saved;
                return row;
              }).toList();
              await vault.saveFoodLogs(userId, date, localRows);
            }
            synced++;
          }
        } else if (action == 'UPDATE_FOOD') {
          final id = payload['id'].toString();
          final saved = await api.updateFoodLog(
            id,
            mealType: payload['mealType']?.toString(),
            itemName: payload['itemName']?.toString(),
            calories: (payload['calories'] as num?)?.toInt(),
            proteinGrams: (payload['proteinGrams'] as num?)?.toInt(),
            carbsGrams: (payload['carbsGrams'] as num?)?.toInt(),
            fatsGrams: (payload['fatsGrams'] as num?)?.toInt(),
            loggedDate: payload['loggedDate']?.toString(),
          );
          saved['syncStatus'] = 'synced';
          final date = (payload['loggedDate'] ?? saved['loggedDate'] ?? '')
              .toString();
          if (date.isNotEmpty) {
            final localRows = vault.loadFoodLogs(userId, date).map((row) {
              if (row['id']?.toString() == id) return saved;
              return row;
            }).toList();
            await vault.saveFoodLogs(userId, date, localRows);
          }
          synced++;
        } else if (action == 'DELETE_FOOD') {
          await api.deleteFoodLog(payload['id'].toString());
          synced++;
        } else if (action == 'ADD_WATER') {
          final saved = await api.logNutritionWater(
            clientId: payload['clientId']?.toString(),
            amountMl: (payload['amountMl'] as num).toInt(),
            loggedDate: payload['loggedDate']?.toString(),
          );
          saved['syncStatus'] = 'synced';
          final date = payload['loggedDate'].toString();
          final key = 'water_${userId}_$date';
          final rows = vault.loadJsonList(key).map((row) {
            if (row['clientId'] == payload['clientId']) return saved;
            return row;
          }).toList();
          await vault.saveJsonList(key, rows);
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
        } else if (action == 'SAVE_NUTRITION_TARGETS') {
          final saved = await api.saveNutritionTargets(
            dailyCalories: (payload['dailyCalories'] as num).toInt(),
            proteinGrams: (payload['proteinGrams'] as num).toInt(),
            carbsGrams: (payload['carbsGrams'] as num).toInt(),
            fatsGrams: (payload['fatsGrams'] as num).toInt(),
            source: (payload['source'] ?? 'CALCULATOR').toString(),
          );
          await vault.saveJsonMap('nutrition_targets_$userId', saved);
          synced++;
        } else if (action == 'UPSERT_MEASUREMENT') {
          final server = await api.upsertBodyMeasurement(
            _measurementApiPayload(payload),
          );
          server['syncStatus'] = 'synced';
          await vault.saveBodyMeasurements(
            userId,
            _upsertMeasurementList(vault.loadBodyMeasurements(userId), server),
          );
          synced++;
        } else if (action == 'DELETE_MEASUREMENT') {
          await api.deleteBodyMeasurement(payload['id'].toString());
          synced++;
        }
      } on UnauthorizedException {
        rethrow;
      } on ApiException catch (e) {
        if (e.statusCode == 404 &&
            (action == 'DELETE_FOOD' ||
                action == 'UPDATE_FOOD' ||
                action == 'DELETE_WORKOUT' ||
                action == 'DELETE_PLAN' ||
                action == 'DELETE_MEASUREMENT')) {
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

  Map<String, dynamic>? loadCachedNutritionTargets(String userId) =>
      vault.loadJsonMap('nutrition_targets_$userId');

  Future<void> cacheNutritionTargets(
    String userId,
    Map<String, dynamic> targets,
  ) => vault.saveJsonMap('nutrition_targets_$userId', targets);

  Future<Map<String, dynamic>> saveNutritionTargetsOfflineFirst({
    required String userId,
    required int dailyCalories,
    required int proteinGrams,
    required int carbsGrams,
    required int fatsGrams,
    String source = 'CALCULATOR',
  }) async {
    final payload = <String, dynamic>{
      'dailyCalories': dailyCalories,
      'proteinGrams': proteinGrams,
      'carbsGrams': carbsGrams,
      'fatsGrams': fatsGrams,
      'source': source,
      'syncStatus': 'pending',
    };
    await vault.saveJsonMap('nutrition_targets_$userId', payload);
    try {
      final saved = await api.saveNutritionTargets(
        dailyCalories: dailyCalories,
        proteinGrams: proteinGrams,
        carbsGrams: carbsGrams,
        fatsGrams: fatsGrams,
        source: source,
      );
      await vault.saveJsonMap('nutrition_targets_$userId', saved);
      return saved;
    } on ApiException catch (e) {
      if (!e.isNetworkError) rethrow;
      await _enqueueCoalesced(
        userId,
        id: 'targets-$userId',
        action: 'SAVE_NUTRITION_TARGETS',
        payload: payload,
      );
      return payload;
    }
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
      final merged = <String, dynamic>{};
      for (final item in vault.loadOutbox(userId)) {
        if (item['action'] == 'UPDATE_PREFS' &&
            item['id'] == 'prefs-$userId' &&
            item['payload'] is Map) {
          merged.addAll(Map<String, dynamic>.from(item['payload'] as Map));
        }
      }
      merged.addAll(prefs);
      await _enqueueCoalesced(
        userId,
        id: 'prefs-$userId',
        action: 'UPDATE_PREFS',
        payload: merged,
      );
    }
  }
}
