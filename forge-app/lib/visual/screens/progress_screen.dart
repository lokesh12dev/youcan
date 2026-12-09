import 'dart:math' as math;

import 'package:flutter/material.dart';

import '../../core/storage/offline_vault.dart';
import '../../core/storage/sync_service.dart';
import '../../models/user_role.dart';
import '../../models/workout_models.dart';
import '../../services/api_client.dart';
import '../tokens/forge_assets.dart';
import '../tokens/forge_visual_tokens.dart';
import '../widgets/forge_components.dart';
import '../widgets/forge_ring.dart';
import '../widgets/forge_scaffold.dart';

/// One day of real session volume.
@immutable
class DayVolume {
  const DayVolume({
    required this.label,
    required this.volumeKg,
    required this.sessions,
  });

  final String label;
  final double volumeKg;
  final int sessions;
}

/// Reference 04 progress ring plus a real 7-day volume chart.
class ProgressView extends StatelessWidget {
  const ProgressView({
    super.key,
    required this.consumedCalories,
    required this.calorieGoal,
    required this.proteinGrams,
    required this.carbsGrams,
    required this.fatsGrams,
    required this.week,
    required this.totalVolumeKg,
    required this.totalSessions,
  });

  final int consumedCalories;
  final int? calorieGoal;
  final int proteinGrams;
  final int carbsGrams;
  final int fatsGrams;
  final List<DayVolume> week;
  final double totalVolumeKg;
  final int totalSessions;

  @override
  Widget build(BuildContext context) {
    final hasGoal = calorieGoal != null && calorieGoal! > 0;
    final segments = <ForgeRingSegment>[
      if (proteinGrams > 0)
        ForgeRingSegment(
          value: proteinGrams.toDouble(),
          color: ForgeVisual.mossAccent,
        ),
      if (carbsGrams > 0)
        ForgeRingSegment(
          value: carbsGrams.toDouble(),
          color: ForgeVisual.limeDeep,
        ),
      if (fatsGrams > 0)
        ForgeRingSegment(
          value: fatsGrams.toDouble(),
          color: ForgeVisual.terracotta,
        ),
    ];

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Center(
          child: SizedBox(
            width: 208,
            height: 208,
            child: hasGoal
                ? ForgeRing(
                    size: 208,
                    stroke: 14,
                    value: consumedCalories / calorieGoal!,
                    child: _RingLabel(
                      value: consumedCalories,
                      caption: 'of $calorieGoal kcal',
                    ),
                  )
                : ForgeSegmentedRing(
                    size: 208,
                    stroke: 18,
                    segments: segments,
                    child: _RingLabel(
                      value: consumedCalories,
                      caption: 'kcal logged',
                    ),
                  ),
          ),
        ),
        const SizedBox(height: 8),
        Center(
          child: Text(
            hasGoal
                ? '${(consumedCalories / calorieGoal! * 100).clamp(0, 999).round()}% of daily goal'
                : 'No calorie goal set',
            style: ForgeVisual.label.copyWith(color: ForgeVisual.textTertiary),
          ),
        ),
        const SizedBox(height: 26),
        const ForgeSectionHeader('This week'),
        Container(
          padding: const EdgeInsets.fromLTRB(14, 16, 14, 12),
          decoration: BoxDecoration(
            color: ForgeVisual.surface,
            borderRadius: BorderRadius.circular(ForgeVisual.rLg),
            border: Border.all(
              color: ForgeVisual.hairline.withValues(alpha: 0.6),
            ),
          ),
          child: SizedBox(height: 132, child: _WeekBars(week: week)),
        ),
        const SizedBox(height: 18),
        Row(
          children: [
            Expanded(
              child: ForgeStatTile(
                label: 'Sessions',
                value: '$totalSessions',
                icon: ForgeAssets.iDumbbell,
              ),
            ),
            const SizedBox(width: 10),
            Expanded(
              child: ForgeStatTile(
                label: 'Volume',
                value: '${totalVolumeKg.round()}',
                unit: 'kg',
                icon: ForgeAssets.iWeight,
              ),
            ),
          ],
        ),
      ],
    );
  }
}

class _RingLabel extends StatelessWidget {
  const _RingLabel({required this.value, required this.caption});

  final int value;
  final String caption;

  @override
  Widget build(BuildContext context) {
    return Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        Text('$value', style: ForgeVisual.metric.copyWith(fontSize: 40)),
        const SizedBox(height: 2),
        Text(
          caption,
          style: ForgeVisual.overline.copyWith(color: ForgeVisual.textTertiary),
        ),
      ],
    );
  }
}

class _WeekBars extends StatelessWidget {
  const _WeekBars({required this.week});

  final List<DayVolume> week;

  @override
  Widget build(BuildContext context) {
    final maxVolume = week.fold<double>(0, (a, d) => math.max(a, d.volumeKg));
    return Row(
      crossAxisAlignment: CrossAxisAlignment.end,
      children: [
        for (var i = 0; i < week.length; i++) ...[
          if (i > 0) const SizedBox(width: 8),
          Expanded(
            child: _Bar(
              day: week[i],
              fraction: maxVolume <= 0 ? 0 : week[i].volumeKg / maxVolume,
            ),
          ),
        ],
      ],
    );
  }
}

class _Bar extends StatelessWidget {
  const _Bar({required this.day, required this.fraction});

  final DayVolume day;
  final double fraction;

  @override
  Widget build(BuildContext context) {
    return Column(
      mainAxisAlignment: MainAxisAlignment.end,
      children: [
        Expanded(
          child: LayoutBuilder(
            builder: (context, constraints) {
              final height = constraints.maxHeight * fraction.clamp(0, 1);
              return Align(
                alignment: Alignment.bottomCenter,
                child: Container(
                  width: double.infinity,
                  height: math.max(fraction > 0 ? 4 : 2, height),
                  decoration: BoxDecoration(
                    gradient: fraction > 0 ? ForgeVisual.limeGlow : null,
                    color: fraction > 0 ? null : ForgeVisual.hairline,
                    borderRadius: BorderRadius.circular(6),
                  ),
                ),
              );
            },
          ),
        ),
        const SizedBox(height: 8),
        Text(
          day.label,
          style: ForgeVisual.overline.copyWith(
            fontSize: 9,
            color: ForgeVisual.textTertiary,
          ),
        ),
      ],
    );
  }
}

/// Progress screen backed only by persisted records: body measurements,
/// completed sessions, personal records and logged nutrition.
class ProgressScreen extends StatefulWidget {
  const ProgressScreen({
    super.key,
    required this.api,
    this.calorieGoal,
    this.session,
    this.vault,
    this.sync,
  });

  final ForgeApiClient api;
  final int? calorieGoal;
  final ForgeSession? session;
  final OfflineVault? vault;
  final SyncService? sync;

  @override
  State<ProgressScreen> createState() => _ProgressScreenState();
}

class _ProgressScreenState extends State<ProgressScreen> {
  static const _ranges = <int>[30, 90, 365];
  static const _monthNames = [
    'Jan',
    'Feb',
    'Mar',
    'Apr',
    'May',
    'Jun',
    'Jul',
    'Aug',
    'Sep',
    'Oct',
    'Nov',
    'Dec',
  ];

  int _rangeDays = 30;
  bool _loading = true;
  bool _refreshing = false;
  bool _offline = false;
  String? _error;
  int _loadGeneration = 0;

  List<Map<String, dynamic>> _measurements = const [];
  List<WorkoutSessionRecord> _sessions = const [];
  List<Map<String, dynamic>> _prs = const [];
  Map<String, dynamic>? _nutrition;
  int _pendingMeasurements = 0;

  bool _measurementsAvailable = true;
  bool _trainingAvailable = true;
  bool _nutritionAvailable = true;
  bool _prsAvailable = true;
  List<Map<String, dynamic>> _checkIns = const [];
  bool _checkInsAvailable = true;
  bool _todayLogsAvailable = true;

  List<DayVolume> _week = const [];
  int _todayCalories = 0;
  int _todayProtein = 0;
  int _todayCarbs = 0;
  int _todayFats = 0;
  int? _targetCalories;
  int? _targetProtein;
  int? _targetCarbs;
  int? _targetFats;

  String get _units =>
      widget.session?.preferredUnits == 'IMPERIAL' ? 'IMPERIAL' : 'METRIC';

  String get _rangeLabel =>
      _rangeDays == 365 ? 'Last 12 months' : 'Last $_rangeDays days';

  String get _subtitle {
    final bits = <String>[_rangeLabel];
    if (_pendingMeasurements > 0) bits.add('$_pendingMeasurements pending');
    if (_offline) bits.add('offline cache');
    return bits.join(' · ');
  }

  @override
  void initState() {
    super.initState();
    _load();
  }

  // -------------------- Data loading --------------------

  Future<void> _load({bool silent = false}) async {
    final generation = ++_loadGeneration;
    if (!silent) {
      setState(() {
        _loading = true;
        _error = null;
      });
    }

    final today = DateTime.now();
    final todayKey = _isoDate(today);
    final from = today.subtract(Duration(days: _rangeDays - 1));
    final fromKey = _isoDate(from);
    final limit = math.min(_rangeDays, 500);
    final userId = widget.session?.userId;
    final vault = widget.vault ?? widget.sync?.vault;

    // Start every request before awaiting so a slow endpoint cannot serialise
    // the whole screen behind the nutrition summary.
    final measurementsFuture = _fetchMeasurements(
      userId: userId,
      vault: vault,
      from: fromKey,
      to: todayKey,
      limit: limit,
    );
    final sessionsFuture = _fetchSessions(
      userId: userId,
      vault: vault,
      from: fromKey,
      to: todayKey,
    );
    final logsFuture = _fetchTodayLogs(
      userId: userId,
      vault: vault,
      date: todayKey,
    );
    final nutritionFuture = _fetchNutrition(userId: userId, vault: vault);
    final prsFuture = _fetchPrs(userId: userId, vault: vault);
    final targetsFuture = _fetchTargets(userId: userId, vault: vault);
    final checkInsFuture = _fetchCheckIns(userId: userId, vault: vault);

    late final _MeasurementsResult measurements;
    late final _SessionsResult sessions;
    late final _LogsResult logs;
    late final _NutritionResult nutrition;
    late final _PrsResult prs;
    late final ({int? calories, int? protein, int? carbs, int? fats}) targets;
    late final _CheckInsResult checkIns;
    try {
      // Future.wait attaches listeners to every request immediately, so a 401
      // on one endpoint cannot leave the others as unhandled async errors.
      final results = await Future.wait<Object>([
        measurementsFuture,
        sessionsFuture,
        logsFuture,
        nutritionFuture,
        prsFuture,
        targetsFuture,
        checkInsFuture,
      ]);
      measurements = results[0] as _MeasurementsResult;
      sessions = results[1] as _SessionsResult;
      logs = results[2] as _LogsResult;
      nutrition = results[3] as _NutritionResult;
      prs = results[4] as _PrsResult;
      targets = results[5] as ({int? calories, int? protein, int? carbs, int? fats});
      checkIns = results[6] as _CheckInsResult;
    } on UnauthorizedException catch (error) {
      if (!mounted || generation != _loadGeneration) return;
      setState(() {
        _error = error.message;
        _loading = false;
        _refreshing = false;
      });
      return;
    }

    if (!mounted || generation != _loadGeneration) return;

    var offline = false;
    String? firstError;
    void note(_LoadStatus status) {
      if (status.offline) offline = true;
      if (status.error != null && firstError == null) {
        firstError = status.error;
      }
    }

    note(_LoadStatus(offline: measurements.offline, error: measurements.error));
    note(_LoadStatus(offline: sessions.offline, error: sessions.error));
    note(_LoadStatus(offline: logs.offline, error: logs.error));
    if (nutrition.offline || prs.offline) offline = true;
    note(_LoadStatus(offline: checkIns.offline, error: checkIns.error));

    final completed = sessions.rows
        .where((s) => s.status == WorkoutStatus.completed)
        .toList(growable: false);
    final week = _buildWeek(completed);

    var calories = 0;
    var protein = 0;
    var carbs = 0;
    var fats = 0;
    for (final log in logs.rows) {
      calories += (log['calories'] as num?)?.round() ?? 0;
      protein += (log['proteinGrams'] as num?)?.round() ?? 0;
      carbs += (log['carbsGrams'] as num?)?.round() ?? 0;
      fats += (log['fatsGrams'] as num?)?.round() ?? 0;
    }

    setState(() {
      _measurements = measurements.rows;
      _pendingMeasurements = measurements.pending;
      _measurementsAvailable = measurements.available;
      _sessions = completed;
      _trainingAvailable = sessions.available;
      _prs = prs.rows;
      _prsAvailable = prs.available;
      _checkIns = checkIns.rows;
      _checkInsAvailable = checkIns.available;
      _nutrition = nutrition.data;
      _nutritionAvailable = nutrition.available;
      _week = week;
      _todayLogsAvailable = logs.available;
      _todayCalories = calories;
      _todayProtein = protein;
      _todayCarbs = carbs;
      _todayFats = fats;
      _targetCalories =
          widget.calorieGoal ?? targets.calories ?? _targetCalories;
      _targetProtein = targets.protein ?? _targetProtein;
      _targetCarbs = targets.carbs ?? _targetCarbs;
      _targetFats = targets.fats ?? _targetFats;
      _offline = offline;
      _error = firstError;
      _loading = false;
      _refreshing = false;
    });
  }

  Future<_MeasurementsResult> _fetchMeasurements({
    required String? userId,
    required OfflineVault? vault,
    required String from,
    required String to,
    required int limit,
  }) async {
    if (widget.sync != null && userId != null) {
      final res = await widget.sync!.refreshBodyMeasurements(
        userId,
        from: from,
        to: to,
        limit: limit,
      );
      return _MeasurementsResult(
        rows: res.measurements,
        pending: res.pendingCount,
        available: res.error == null || res.measurements.isNotEmpty,
        offline: res.error != null,
        error: res.error,
      );
    }

    try {
      final rows = await widget.api.fetchBodyMeasurements(
        from: from,
        to: to,
        limit: limit,
      );
      return _MeasurementsResult(
        rows: rows,
        pending: 0,
        available: true,
        offline: false,
      );
    } on UnauthorizedException {
      rethrow;
    } on ApiException catch (e) {
      final cached = <Map<String, dynamic>>[];
      if (vault != null && userId != null) {
        for (final row in vault.loadBodyMeasurements(userId)) {
          final date = row['measuredOn']?.toString() ?? '';
          if (date.compareTo(from) >= 0 && date.compareTo(to) <= 0) {
            cached.add(row);
          }
        }
      }
      return _MeasurementsResult(
        rows: cached,
        pending: 0,
        available: cached.isNotEmpty,
        offline: e.isNetworkError,
        error: e.message,
      );
    }
  }

  Future<_SessionsResult> _fetchSessions({
    required String? userId,
    required OfflineVault? vault,
    required String from,
    required String to,
  }) async {
    try {
      final rows = await widget.api.fetchWorkoutSessions(from: from, to: to);
      return _SessionsResult(
        rows: rows.map(WorkoutSessionRecord.fromJson).toList(growable: false),
        available: true,
        offline: false,
      );
    } on UnauthorizedException {
      rethrow;
    } on ApiException catch (e) {
      final cached = <WorkoutSessionRecord>[];
      if (vault != null && userId != null) {
        for (final row in vault.loadWorkouts(userId)) {
          final date = (row['workoutDate'] ?? '').toString();
          if (date.compareTo(from) >= 0 && date.compareTo(to) <= 0) {
            cached.add(WorkoutSessionRecord.fromJson(row));
          }
        }
      }
      return _SessionsResult(
        rows: cached,
        available: cached.isNotEmpty,
        offline: e.isNetworkError,
        error: e.message,
      );
    }
  }

  Future<_LogsResult> _fetchTodayLogs({
    required String? userId,
    required OfflineVault? vault,
    required String date,
  }) async {
    try {
      if (widget.sync != null && userId != null) {
        final res = await widget.sync!.refreshFoodLogs(userId, date);
        return _LogsResult(rows: res.logs, available: true, offline: false);
      }
      final rows = await widget.api.fetchLearnList(
        'food-logs',
        queryParameters: {'date': date},
      );
      return _LogsResult(rows: rows, available: true, offline: false);
    } on UnauthorizedException {
      rethrow;
    } on ApiException catch (e) {
      final cached = vault != null && userId != null
          ? vault.loadFoodLogs(userId, date)
          : const <Map<String, dynamic>>[];
      return _LogsResult(
        rows: cached,
        available: cached.isNotEmpty,
        offline: e.isNetworkError,
        error: e.message,
      );
    }
  }

  Future<_NutritionResult> _fetchNutrition({
    required String? userId,
    required OfflineVault? vault,
  }) async {
    final cacheKey = 'progress_nutrition_${_rangeDays}_$userId';
    try {
      final data = await widget.api.fetchNutritionProgress(days: _rangeDays);
      if (vault != null && userId != null) {
        await vault.saveJsonMap(cacheKey, data);
      }
      return _NutritionResult(data: data, available: true, offline: false);
    } on UnauthorizedException {
      rethrow;
    } on ApiException catch (e) {
      final cached = vault?.loadJsonMap(cacheKey);
      return _NutritionResult(
        data: cached,
        available: cached != null,
        offline: e.isNetworkError,
      );
    }
  }

  Future<_PrsResult> _fetchPrs({
    required String? userId,
    required OfflineVault? vault,
  }) async {
    final cacheKey = 'progress_prs_$userId';
    try {
      final rows = await widget.api.fetchPersonalRecords();
      if (vault != null && userId != null) {
        await vault.saveJsonList(cacheKey, rows);
      }
      return _PrsResult(rows: rows, available: true, offline: false);
    } on UnauthorizedException {
      rethrow;
    } on ApiException catch (e) {
      final cached = vault?.loadJsonList(cacheKey) ?? const [];
      return _PrsResult(
        rows: cached,
        available: cached.isNotEmpty,
        offline: e.isNetworkError,
      );
    }
  }

  Future<_CheckInsResult> _fetchCheckIns({
    required String? userId,
    required OfflineVault? vault,
  }) async {
    final cacheKey = 'progress_checkins_$userId';
    try {
      final rows = await widget.api.fetchMemberCheckIns();
      if (vault != null && userId != null) {
        await vault.saveJsonList(cacheKey, rows);
      }
      return _CheckInsResult(rows: rows, available: true, offline: false);
    } on UnauthorizedException {
      rethrow;
    } on ApiException catch (e) {
      final cached = vault?.loadJsonList(cacheKey) ?? const [];
      return _CheckInsResult(
        rows: cached,
        available: cached.isNotEmpty,
        offline: e.isNetworkError,
        error: e.isNetworkError ? null : e.message,
      );
    }
  }

  Future<({int? calories, int? protein, int? carbs, int? fats})> _fetchTargets({
    required String? userId,
    required OfflineVault? vault,
  }) async {
    try {
      final data = await widget.api.fetchNutritionTargets();
      if (data != null && vault != null && userId != null) {
        await vault.saveJsonMap('nutrition_targets_$userId', data);
      }
      return (
        calories: (data?['dailyCalories'] as num?)?.toInt(),
        protein: (data?['proteinGrams'] as num?)?.toInt(),
        carbs: (data?['carbsGrams'] as num?)?.toInt(),
        fats: (data?['fatsGrams'] as num?)?.toInt(),
      );
    } on UnauthorizedException {
      rethrow;
    } on ApiException {
      final cached = vault != null && userId != null
          ? vault.loadJsonMap('nutrition_targets_$userId')
          : null;
      return (
        calories: (cached?['dailyCalories'] as num?)?.toInt(),
        protein: (cached?['proteinGrams'] as num?)?.toInt(),
        carbs: (cached?['carbsGrams'] as num?)?.toInt(),
        fats: (cached?['fatsGrams'] as num?)?.toInt(),
      );
    }
  }

  List<DayVolume> _buildWeek(List<WorkoutSessionRecord> sessions) {
    final today = DateTime.now();
    final start = today.subtract(const Duration(days: 6));
    final byDay = <String, double>{};
    final countByDay = <String, int>{};
    for (final session in sessions) {
      final date = DateTime.tryParse(session.workoutDate);
      if (date == null) continue;
      final key = _isoDate(date);
      if (key.compareTo(_isoDate(start)) < 0) continue;
      byDay[key] = (byDay[key] ?? 0) + session.totalVolumeKg;
      countByDay[key] = (countByDay[key] ?? 0) + 1;
    }
    const labels = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
    return [
      for (var i = 0; i < 7; i++)
        DayVolume(
          label: labels[start.add(Duration(days: i)).weekday - 1],
          volumeKg: byDay[_isoDate(start.add(Duration(days: i)))] ?? 0,
          sessions: countByDay[_isoDate(start.add(Duration(days: i)))] ?? 0,
        ),
    ];
  }

  // -------------------- Measurement editing --------------------

  Future<void> _openMeasurementSheet({Map<String, dynamic>? initial}) async {
    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      backgroundColor: ForgeVisual.canvasRaised,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
      ),
      builder: (context) => _MeasurementSheet(
        initial: initial,
        units: _units,
        onSubmit: (payload) => _submitMeasurement(payload, initial),
      ),
    );
  }

  Future<void> _submitMeasurement(
    Map<String, dynamic> payload,
    Map<String, dynamic>? original,
  ) async {
    // Keep the server id when the date is unchanged so a later offline delete
    // can still reference the persisted reading.
    if (original != null &&
        original['measuredOn']?.toString() ==
            payload['measuredOn']?.toString()) {
      final existingId = original['id']?.toString();
      if (existingId != null && existingId.isNotEmpty) {
        payload['id'] = existingId;
      }
    }
    final userId = widget.session?.userId;
    final sync = widget.sync;
    Map<String, dynamic> saved;
    if (sync != null && userId != null) {
      saved = await sync.saveBodyMeasurementOfflineFirst(
        userId: userId,
        payload: payload,
      );
    } else {
      saved = await widget.api.upsertBodyMeasurement(
        _measurementApiPayload(payload),
      );
    }

    // Editing the date of an existing reading should move it, not leave a
    // duplicate on the old date. Failures here never invalidate the saved row.
    final oldDate = original?['measuredOn']?.toString();
    if (original != null &&
        oldDate != null &&
        oldDate != payload['measuredOn']) {
      try {
        if (sync != null && userId != null) {
          await sync.deleteBodyMeasurementOfflineFirst(userId, original);
        } else {
          final id = original['id']?.toString() ?? '';
          if (id.isNotEmpty && !id.startsWith('local-')) {
            await widget.api.deleteBodyMeasurement(id);
          }
        }
      } on ApiException {
        if (!mounted) return;
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text(
              'Saved, but the earlier entry could not be removed. Pull to refresh.',
            ),
          ),
        );
      }
    }

    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(
          saved['syncStatus'] == 'pending'
              ? 'Saved offline — will sync when online.'
              : 'Measurement saved.',
        ),
      ),
    );
    await _load(silent: true);
  }

  Future<void> _deleteMeasurement(Map<String, dynamic> row) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        backgroundColor: ForgeVisual.surfaceHigh,
        title: const Text('Delete measurement?'),
        content: Text(
          'The reading from ${_prettyDate(row['measuredOn']?.toString() ?? '')} '
          'will be removed from your progress history.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(context).pop(false),
            child: const Text('Keep'),
          ),
          TextButton(
            onPressed: () => Navigator.of(context).pop(true),
            style: TextButton.styleFrom(foregroundColor: ForgeVisual.rose),
            child: const Text('Delete'),
          ),
        ],
      ),
    );
    if (confirmed != true || !mounted) return;

    final userId = widget.session?.userId;
    final sync = widget.sync;
    try {
      if (sync != null && userId != null) {
        await sync.deleteBodyMeasurementOfflineFirst(userId, row);
      } else {
        await widget.api.deleteBodyMeasurement(row['id'].toString());
      }
      if (!mounted) return;
      ScaffoldMessenger.of(context)
          .showSnackBar(const SnackBar(content: Text('Measurement deleted.')));
      await _load(silent: true);
    } on ApiException catch (error) {
      if (!mounted) return;
      ScaffoldMessenger.of(context)
          .showSnackBar(SnackBar(content: Text(error.message)));
    }
  }

  // -------------------- Build --------------------

  @override
  Widget build(BuildContext context) {
    return ForgeScaffold(
      title: 'Progress',
      subtitle: _subtitle,
      showBack: true,
      glow: ForgeVisual.blue,
      body: RefreshIndicator(
        color: ForgeVisual.lime,
        backgroundColor: ForgeVisual.surface,
        onRefresh: () => _load(silent: true),
        child: ListView(
          physics: const AlwaysScrollableScrollPhysics(
            parent: BouncingScrollPhysics(),
          ),
          padding: const EdgeInsets.fromLTRB(
            ForgeVisual.pagePadding,
            8,
            ForgeVisual.pagePadding,
            32,
          ),
          children: [
            if (_loading)
              const _ProgressSkeleton()
            else ...[
              if (_error != null && (!_offline || !_hasAnyData))
                ForgeErrorNotice(message: _error!, onRetry: () => _load()),
              if (_offline) const _OfflineNotice(),
              _rangeSelector(),
              const SizedBox(height: 16),
              _weightTrendCard(),
              const SizedBox(height: 20),
              _measurementsSection(),
              const SizedBox(height: 20),
              _consistencySection(),
              const SizedBox(height: 20),
              _prSection(),
              const SizedBox(height: 20),
              _checkInsSection(),
              const SizedBox(height: 20),
              _nutritionSection(),
              if (_todayLogsAvailable) ...[
                const SizedBox(height: 24),
                ProgressView(
                  consumedCalories: _todayCalories,
                  calorieGoal: widget.calorieGoal ?? _targetCalories,
                  proteinGrams: _todayProtein,
                  carbsGrams: _todayCarbs,
                  fatsGrams: _todayFats,
                  week: _week,
                  totalVolumeKg: _week.fold<double>(
                    0,
                    (sum, d) => sum + d.volumeKg,
                  ),
                  totalSessions: _week.fold<int>(
                    0,
                    (sum, d) => sum + d.sessions,
                  ),
                ),
              ],
              const SizedBox(height: 16),
              Text(
                'Built from your saved sessions, measurements and food logs. '
                'Days without records are not counted as zero.',
                textAlign: TextAlign.center,
                style: ForgeVisual.overline.copyWith(
                  color: ForgeVisual.textTertiary,
                  height: 1.5,
                ),
              ),
            ],
          ],
        ),
      ),
    );
  }

  bool get _hasAnyData =>
      _measurements.isNotEmpty ||
      _sessions.isNotEmpty ||
      _prs.isNotEmpty ||
      _nutrition != null;

  Widget _rangeSelector() {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Wrap(
          spacing: 8,
          runSpacing: 8,
          children: [
            for (final days in _ranges)
              ForgeFilterChip(
                days == 365 ? '1 year' : '$days days',
                selected: _rangeDays == days,
                onTap: () {
                  if (_rangeDays == days) return;
                  setState(() {
                    _rangeDays = days;
                    _refreshing = true;
                  });
                  _load(silent: true);
                },
              ),
          ],
        ),
        if (_refreshing) ...[
          const SizedBox(height: 10),
          ClipRRect(
            borderRadius: BorderRadius.circular(2),
            child: const LinearProgressIndicator(
              minHeight: 2,
              backgroundColor: ForgeVisual.hairline,
              valueColor: AlwaysStoppedAnimation(ForgeVisual.lime),
            ),
          ),
        ],
      ],
    );
  }

  Widget _weightTrendCard() {
    final points = _weightPoints();
    final latest = points.isEmpty ? null : points.last;
    final earliest = points.isEmpty ? null : points.first;
    final delta = latest != null && earliest != null && points.length > 1
        ? latest.value - earliest.value
        : null;
    final bodyFat = _latestBodyFat();

    return ForgeCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Expanded(child: Text('Body trend', style: ForgeVisual.headline)),
              TextButton.icon(
                onPressed: () => _openMeasurementSheet(),
                icon: const Icon(Icons.add, size: 16, color: ForgeVisual.lime),
                label: const Text('Log'),
                style: TextButton.styleFrom(
                  foregroundColor: ForgeVisual.lime,
                  padding: const EdgeInsets.symmetric(horizontal: 8),
                  minimumSize: const Size(0, 36),
                ),
              ),
            ],
          ),
          if (!_measurementsAvailable) ...[
            const SizedBox(height: 6),
            Text(
              'Body measurements are unavailable offline. They will appear '
              'after the next successful sync.',
              style: ForgeVisual.bodyMuted.copyWith(fontSize: 13),
            ),
          ] else if (latest == null) ...[
            const SizedBox(height: 6),
            Text(
              'No weigh-ins in this period.',
              style: ForgeVisual.bodyMuted.copyWith(fontSize: 13),
            ),
            const SizedBox(height: 12),
            ForgePrimaryButton(
              label: 'Log first measurement',
              onPressed: () => _openMeasurementSheet(),
            ),
          ] else ...[
            const SizedBox(height: 6),
            Row(
              crossAxisAlignment: CrossAxisAlignment.end,
              children: [
                Flexible(
                  child: FittedBox(
                    fit: BoxFit.scaleDown,
                    alignment: Alignment.bottomLeft,
                    child: Text(
                      _formatWeight(latest.value),
                      maxLines: 1,
                      style: ForgeVisual.metric.copyWith(fontSize: 34),
                    ),
                  ),
                ),
                if (delta != null && delta.abs() >= 0.05) ...[
                  const SizedBox(width: 10),
                  Padding(
                    padding: const EdgeInsets.only(bottom: 5),
                    child: _DeltaBadge(delta: delta, units: _units),
                  ),
                ],
              ],
            ),
            const SizedBox(height: 2),
            Text(
              'Latest weigh-in · ${_prettyDate(latest.date)}',
              style: ForgeVisual.label.copyWith(
                color: ForgeVisual.textTertiary,
                fontSize: 11,
              ),
            ),
            if (bodyFat != null) ...[
              const SizedBox(height: 4),
              Text(
                'Body fat ${_trim(bodyFat)}% · ${_bodyFatDateLabel()}',
                style: ForgeVisual.label.copyWith(
                  color: ForgeVisual.textSecondary,
                  fontSize: 12,
                ),
              ),
            ],
            const SizedBox(height: 18),
            if (points.length < 2)
              Text(
                'Log at least two weigh-ins to see a trend line.',
                style: ForgeVisual.bodyMuted.copyWith(fontSize: 13),
              )
            else ...[
              Semantics(
                label:
                    'Weight trend from ${_formatWeight(earliest!.value)} on '
                    '${_prettyDate(earliest.date)} to '
                    '${_formatWeight(latest.value)} on '
                    '${_prettyDate(latest.date)}',
                child: SizedBox(
                  height: 132,
                  width: double.infinity,
                  child: CustomPaint(
                    painter: _WeightTrendPainter(
                      values: [
                        for (final p in points) _displayWeightValue(p.value),
                      ],
                      dates: [for (final p in points) DateTime.parse(p.date)],
                    ),
                  ),
                ),
              ),
              const SizedBox(height: 10),
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Text(
                    _prettyDate(earliest.date),
                    style: ForgeVisual.overline.copyWith(
                      color: ForgeVisual.textTertiary,
                    ),
                  ),
                  Text(
                    _prettyDate(latest.date),
                    style: ForgeVisual.overline.copyWith(
                      color: ForgeVisual.textTertiary,
                    ),
                  ),
                ],
              ),
            ],
          ],
        ],
      ),
    );
  }

  String _bodyFatDateLabel() {
    final row = _latestBodyFatRow();
    if (row == null) return '';
    return _prettyDate(row['measuredOn']?.toString() ?? '');
  }

  Widget _measurementsSection() {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        ForgeSectionHeader(
          'Body measurements',
          actionLabel: 'Log',
          onAction: () => _openMeasurementSheet(),
        ),
        if (_measurements.isEmpty)
          ForgeEmptyState(
            compact: true,
            icon: ForgeAssets.iWeight,
            title: 'No measurements yet',
            message: _measurementsAvailable
                ? 'Log your weight and girths to build a history you can '
                      'compare over time.'
                : 'Your saved measurements will appear here once the app can '
                      'reach the server.',
            action: _measurementsAvailable
                ? Padding(
                    padding: const EdgeInsets.only(top: 12),
                    child: ForgePrimaryButton(
                      label: 'Log measurement',
                      height: 46,
                      onPressed: () => _openMeasurementSheet(),
                    ),
                  )
                : null,
          )
        else
          ForgeCard(
            padding: EdgeInsets.zero,
            child: Column(
              children: [
                for (var i = 0; i < _measurements.length; i++) ...[
                  _measurementRow(_measurements[i]),
                  if (i != _measurements.length - 1)
                    Divider(
                      height: 1,
                      color: ForgeVisual.hairline.withValues(alpha: 0.5),
                    ),
                ],
              ],
            ),
          ),
      ],
    );
  }

  Widget _measurementRow(Map<String, dynamic> row) {
    final pending = row['syncStatus'] == 'pending';
    final summary = _metricSummary(row);
    return Material(
      key: ValueKey('measurement-${row['id'] ?? row['measuredOn']}'),
      color: Colors.transparent,
      child: InkWell(
        onTap: () => _openMeasurementSheet(initial: row),
        child: Padding(
          padding: const EdgeInsets.fromLTRB(16, 12, 6, 12),
          child: Row(
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        Flexible(
                          child: Text(
                            _prettyDate(row['measuredOn']?.toString() ?? ''),
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: ForgeVisual.body.copyWith(
                              fontWeight: FontWeight.w600,
                              fontSize: 14,
                            ),
                          ),
                        ),
                        if (pending) ...[
                          const SizedBox(width: 8),
                          ForgePill(
                            'Pending sync',
                            color: ForgeVisual.limeMuted,
                            textColor: ForgeVisual.lime,
                            padding: const EdgeInsets.symmetric(
                              horizontal: 8,
                              vertical: 2,
                            ),
                          ),
                        ],
                      ],
                    ),
                    if (summary.isNotEmpty) ...[
                      const SizedBox(height: 3),
                      Text(
                        summary,
                        style: ForgeVisual.bodyMuted.copyWith(fontSize: 12),
                      ),
                    ],
                  ],
                ),
              ),
              PopupMenuButton<String>(
                tooltip: 'Measurement actions',
                color: ForgeVisual.surfaceHigh,
                icon: const Icon(
                  Icons.more_vert,
                  size: 20,
                  color: ForgeVisual.textTertiary,
                ),
                onSelected: (value) {
                  if (value == 'edit') {
                    _openMeasurementSheet(initial: row);
                  } else if (value == 'delete') {
                    _deleteMeasurement(row);
                  }
                },
                itemBuilder: (context) => const [
                  PopupMenuItem(value: 'edit', child: Text('Edit')),
                  PopupMenuItem(value: 'delete', child: Text('Delete')),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _consistencySection() {
    final totalSessions = _sessions.length;
    final totalVolume = _sessions.fold<double>(
      0,
      (sum, s) => sum + s.totalVolumeKg,
    );
    final weeks = _rangeDays / 7;
    final perWeek = weeks > 0 ? totalSessions / weeks : 0.0;
    final activeWeeks = <String>{};
    for (final session in _sessions) {
      final date = DateTime.tryParse(session.workoutDate);
      if (date != null) activeWeeks.add(_weekKey(date));
    }
    final periodWeeks = math.max(1, (weeks).ceil());

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        const ForgeSectionHeader('Training consistency'),
        if (!_trainingAvailable)
          ForgeEmptyState(
            compact: true,
            icon: ForgeAssets.iDumbbell,
            title: 'Training history unavailable',
            message:
                'Completed sessions will appear after the next online '
                'refresh. Nothing is estimated.',
          )
        else ...[
          Row(
            children: [
              Expanded(
                child: ForgeStatTile(
                  label: 'Completed',
                  value: '$totalSessions',
                  unit: totalSessions == 1 ? 'session' : 'sessions',
                  icon: ForgeAssets.iDumbbell,
                ),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: ForgeStatTile(
                  label: 'Average',
                  value: _trim(perWeek),
                  unit: 'per week',
                  icon: ForgeAssets.iTimer,
                ),
              ),
            ],
          ),
          const SizedBox(height: 10),
          Row(
            children: [
              Expanded(
                child: ForgeStatTile(
                  label: 'Active weeks',
                  value: '${activeWeeks.length}',
                  unit: 'of $periodWeeks',
                  icon: ForgeAssets.iCalendar,
                  accent: ForgeVisual.mossAccent,
                ),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: ForgeStatTile(
                  label: 'Volume',
                  value: '${totalVolume.round()}',
                  unit: 'kg',
                  icon: ForgeAssets.iWeight,
                ),
              ),
            ],
          ),
          if (totalSessions == 0) ...[
            const SizedBox(height: 10),
            Text(
              'No completed sessions in this period.',
              style: ForgeVisual.bodyMuted.copyWith(fontSize: 13),
            ),
          ],
        ],
      ],
    );
  }

  Widget _prSection() {
    final sorted = [..._prs]
      ..sort((a, b) {
        final av = (a['bestEstimated1RmKg'] as num?)?.toDouble() ?? 0;
        final bv = (b['bestEstimated1RmKg'] as num?)?.toDouble() ?? 0;
        return bv.compareTo(av);
      });
    final top = sorted.take(5).toList(growable: false);

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        const ForgeSectionHeader('Personal records'),
        if (!_prsAvailable)
          ForgeEmptyState(
            compact: true,
            icon: ForgeAssets.iDumbbell,
            title: 'Records unavailable offline',
            message:
                'Personal records are calculated from your completed '
                'sessions and will appear once you are back online.',
          )
        else if (top.isEmpty)
          ForgeEmptyState(
            compact: true,
            icon: ForgeAssets.iDumbbell,
            title: 'No records yet',
            message:
                'Complete a workout with logged sets to establish your '
                'first personal records.',
          )
        else
          ForgeCard(
            padding: EdgeInsets.zero,
            child: Column(
              children: [
                for (var i = 0; i < top.length; i++) ...[
                  _prRow(top[i]),
                  if (i != top.length - 1)
                    Divider(
                      height: 1,
                      color: ForgeVisual.hairline.withValues(alpha: 0.5),
                    ),
                ],
              ],
            ),
          ),
      ],
    );
  }

  Widget _prRow(Map<String, dynamic> pr) {
    final name = (pr['exerciseName'] ?? 'Exercise').toString();
    final maxWeight = (pr['maxWeightKg'] as num?)?.toDouble() ?? 0;
    final e1rm = (pr['bestEstimated1RmKg'] as num?)?.toDouble() ?? 0;
    final sessions = (pr['sessionCount'] as num?)?.toInt() ?? 0;
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
      child: Row(
        children: [
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  name,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: ForgeVisual.body.copyWith(
                    fontWeight: FontWeight.w600,
                    fontSize: 14,
                  ),
                ),
                const SizedBox(height: 2),
                Text(
                  'Best set ${_formatWeight(maxWeight)} · $sessions '
                  '${sessions == 1 ? 'session' : 'sessions'}',
                  style: ForgeVisual.bodyMuted.copyWith(fontSize: 11.5),
                ),
              ],
            ),
          ),
          const SizedBox(width: 10),
          Column(
            crossAxisAlignment: CrossAxisAlignment.end,
            children: [
              Text(
                _formatWeight(e1rm),
                style: ForgeVisual.body.copyWith(
                  fontWeight: FontWeight.w700,
                  color: ForgeVisual.mossAccent,
                  fontSize: 14,
                ),
              ),
              Text(
                'est. 1RM',
                style: ForgeVisual.overline.copyWith(
                  color: ForgeVisual.textTertiary,
                  fontSize: 9,
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }

  Widget _checkInsSection() {
    final locale = MaterialLocalizations.of(context);
    final rows = _checkIns.take(10).toList(growable: false);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        const ForgeSectionHeader('Coach check-ins'),
        if (!_checkInsAvailable)
          ForgeEmptyState(
            compact: true,
            icon: ForgeAssets.iDumbbell,
            title: 'Check-ins unavailable offline',
            message:
                'Your coach check-ins will appear once you are back online.',
          )
        else if (rows.isEmpty)
          ForgeEmptyState(
            compact: true,
            icon: ForgeAssets.iDumbbell,
            title: 'No check-ins yet',
            message:
                'Submit a weekly check-in from your coach thread; your '
                "coach's review will appear here.",
          )
        else
          ForgeCard(
            padding: EdgeInsets.zero,
            child: Column(
              children: [
                for (var i = 0; i < rows.length; i++) ...[
                  _checkInRow(rows[i], locale),
                  if (i != rows.length - 1)
                    Divider(
                      height: 1,
                      color: ForgeVisual.hairline.withValues(alpha: 0.5),
                    ),
                ],
              ],
            ),
          ),
      ],
    );
  }

  Widget _checkInRow(Map<String, dynamic> checkIn, MaterialLocalizations locale) {
    final weekStart = DateTime.tryParse('${checkIn['weekStartDate']}');
    final status = '${checkIn['status'] ?? ''}';
    final statusLabel = switch (status) {
      'REVIEWED' => 'Reviewed',
      'PENDING' => 'Awaiting coach review',
      _ => status.isEmpty ? 'Status unavailable' : status,
    };
    String fmtNum(Object? value) {
      if (value is num) {
        return value == value.roundToDouble()
            ? '${value.toInt()}'
            : value.toString();
      }
      return value?.toString() ?? '';
    }

    final metrics = <String>[
      if (checkIn['weightKg'] != null)
        'Weight ${fmtNum(checkIn['weightKg'])} kg',
      if (checkIn['adherenceScore'] != null)
        'Adherence ${fmtNum(checkIn['adherenceScore'])}/10',
      if (checkIn['energyScore'] != null)
        'Energy ${fmtNum(checkIn['energyScore'])}/10',
      if (checkIn['sleepHours'] != null)
        'Sleep ${fmtNum(checkIn['sleepHours'])}h',
    ];
    final feedback = '${checkIn['trainerFeedback'] ?? ''}'.trim();
    return Padding(
      key: Key('progress-checkin-${checkIn['id']}'),
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Expanded(
                child: Text(
                  weekStart == null
                      ? 'Week of ${checkIn['weekStartDate'] ?? ''}'
                      : 'Week of ${locale.formatMediumDate(weekStart)}',
                  style: ForgeVisual.body.copyWith(
                    fontWeight: FontWeight.w600,
                    fontSize: 14,
                  ),
                ),
              ),
              Text(
                statusLabel,
                key: Key('progress-checkin-status-${checkIn['id']}'),
                style: ForgeVisual.bodyMuted.copyWith(
                  color: status == 'REVIEWED'
                      ? ForgeVisual.textPrimary
                      : ForgeVisual.textSecondary,
                  fontWeight: FontWeight.w600,
                ),
              ),
            ],
          ),
          if (metrics.isNotEmpty) ...[
            const SizedBox(height: 4),
            Text(
              metrics.join(' · '),
              style: ForgeVisual.bodyMuted.copyWith(
                color: ForgeVisual.textSecondary,
              ),
            ),
          ],
          if (feedback.isNotEmpty) ...[
            const SizedBox(height: 6),
            Text(
              'Coach: $feedback',
              style: ForgeVisual.bodyMuted,
            ),
          ],
        ],
      ),
    );
  }

  Widget _calorieTrendBars(List<Map<String, dynamic>> series) {
    var maxCalories = 0.0;
    for (final row in series) {
      final calories = (row['calories'] as num?)?.toDouble() ?? 0;
      if (calories > maxCalories) maxCalories = calories;
    }
    return SizedBox(
      key: const Key('progress-nutrition-trend'),
      height: 72,
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.end,
        children: [
          for (final row in series)
            Expanded(
              child: FractionallySizedBox(
                heightFactor: maxCalories > 0
                    ? (((row['calories'] as num?)?.toDouble() ?? 0) /
                            maxCalories)
                        .clamp(0.04, 1.0)
                    : 0.04,
                child: Container(
                  key: Key('progress-nutrition-bar-${row['date']}'),
                  margin: const EdgeInsets.symmetric(horizontal: 1),
                  decoration: BoxDecoration(
                    color: ForgeVisual.lime,
                    borderRadius: BorderRadius.circular(2),
                  ),
                ),
              ),
            ),
        ],
      ),
    );
  }

  String _macroSplitLabel(double proteinG, double carbsG, double fatsG) {
    final proteinKcal = proteinG * 4;
    final carbsKcal = carbsG * 4;
    final fatsKcal = fatsG * 9;
    final total = proteinKcal + carbsKcal + fatsKcal;
    if (total <= 0) return '';
    int pct(double kcal) => (kcal * 100 / total).round();
    return 'Macro split (average): Protein ${pct(proteinKcal)}% · '
        'Carbs ${pct(carbsKcal)}% · Fat ${pct(fatsKcal)}% of calories.';
  }

  Widget _nutritionSection() {
    final data = _nutrition;
    final loggedDays = (data?['totalLoggedDays'] as num?)?.toInt() ?? 0;
    final avgCalories = (data?['averageCalories'] as num?)?.toInt() ?? 0;
    final avgProtein = (data?['averageProteinGrams'] as num?)?.toInt() ?? 0;
    final series = (data?['loggedDays'] as List?)
            ?.whereType<Map>()
            .map((row) => Map<String, dynamic>.from(row))
            .toList() ??
        const <Map<String, dynamic>>[];
    double seriesAvg(String field) {
      if (series.isEmpty) return 0;
      final total = series.fold<double>(
        0,
        (sum, row) => sum + ((row[field] as num?)?.toDouble() ?? 0),
      );
      return total / series.length;
    }

    final avgCarbs = seriesAvg('carbs');
    final avgFats = seriesAvg('fats');

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        const ForgeSectionHeader('Nutrition adherence'),
        if (!_nutritionAvailable || data == null)
          ForgeEmptyState(
            compact: true,
            icon: ForgeAssets.iCalendar,
            title: 'Nutrition summary unavailable',
            message:
                'Daily averages appear once your food logs can be read '
                'from the server. Days without logs are never counted.',
          )
        else if (loggedDays == 0)
          ForgeEmptyState(
            compact: true,
            icon: ForgeAssets.iCalendar,
            title: 'No meals logged yet',
            message:
                'Log meals to compare your average intake with your '
                'targets over this period.',
          )
        else
          ForgeCard(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                _TargetBar(
                  label: 'Calories',
                  valueLabel: '$avgCalories kcal',
                  targetLabel: _targetCalories != null
                      ? '${_targetCalories!} kcal target'
                      : null,
                  fraction: _targetCalories != null && _targetCalories! > 0
                      ? avgCalories / _targetCalories!
                      : null,
                  color: ForgeVisual.lime,
                ),
                const SizedBox(height: 16),
                _TargetBar(
                  label: 'Protein',
                  valueLabel: '$avgProtein g',
                  targetLabel: _targetProtein != null
                      ? '${_targetProtein!} g target'
                      : null,
                  fraction: _targetProtein != null && _targetProtein! > 0
                      ? avgProtein / _targetProtein!
                      : null,
                  color: ForgeVisual.mossAccent,
                ),
                const SizedBox(height: 16),
                _TargetBar(
                  label: 'Carbs',
                  valueLabel: '${avgCarbs.round()} g',
                  targetLabel: _targetCarbs != null
                      ? '${_targetCarbs!} g target'
                      : null,
                  fraction: _targetCarbs != null && _targetCarbs! > 0
                      ? avgCarbs / _targetCarbs!
                      : null,
                  color: ForgeVisual.lime,
                ),
                const SizedBox(height: 16),
                _TargetBar(
                  label: 'Fat',
                  valueLabel: '${avgFats.round()} g',
                  targetLabel: _targetFats != null
                      ? '${_targetFats!} g target'
                      : null,
                  fraction: _targetFats != null && _targetFats! > 0
                      ? avgFats / _targetFats!
                      : null,
                  color: ForgeVisual.mossAccent,
                ),
                if (series.isNotEmpty) ...[
                  const SizedBox(height: 18),
                  Text(
                    'Daily calories',
                    style: ForgeVisual.label.copyWith(
                      color: ForgeVisual.textSecondary,
                      fontSize: 12,
                    ),
                  ),
                  const SizedBox(height: 8),
                  _calorieTrendBars(series),
                  const SizedBox(height: 6),
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Text(
                        '${series.first['date'] ?? ''}',
                        style: ForgeVisual.bodyMuted.copyWith(fontSize: 11),
                      ),
                      Text(
                        '${series.last['date'] ?? ''}',
                        style: ForgeVisual.bodyMuted.copyWith(fontSize: 11),
                      ),
                    ],
                  ),
                  const SizedBox(height: 10),
                  Text(
                    _macroSplitLabel(avgProtein.toDouble(), avgCarbs, avgFats),
                    style: ForgeVisual.bodyMuted.copyWith(fontSize: 11.5),
                  ),
                ],
                const SizedBox(height: 14),
                Text(
                  'Average across $loggedDays logged '
                  '${loggedDays == 1 ? 'day' : 'days'} in $_rangeLabel. '
                  'Days without food logs are excluded rather than counted '
                  'as zero.',
                  style: ForgeVisual.bodyMuted.copyWith(fontSize: 11.5),
                ),
              ],
            ),
          ),
      ],
    );
  }

  // -------------------- Derived values --------------------

  List<({String date, double value})> _weightPoints() {
    final points = <({String date, double value})>[];
    for (final row in _measurements) {
      final value = (row['weightKg'] as num?)?.toDouble();
      final date = row['measuredOn']?.toString();
      if (value == null || value <= 0 || date == null) continue;
      points.add((date: date, value: value));
    }
    points.sort((a, b) => a.date.compareTo(b.date));
    return points;
  }

  double? _latestBodyFat() {
    final row = _latestBodyFatRow();
    return (row?['bodyFatPct'] as num?)?.toDouble();
  }

  Map<String, dynamic>? _latestBodyFatRow() {
    for (final row in _measurements) {
      if ((row['bodyFatPct'] as num?) != null) return row;
    }
    return null;
  }

  String _metricSummary(Map<String, dynamic> row) {
    final parts = <String>[];
    final weight = (row['weightKg'] as num?)?.toDouble();
    if (weight != null) parts.add(_formatWeight(weight));
    final bodyFat = (row['bodyFatPct'] as num?)?.toDouble();
    if (bodyFat != null) parts.add('${_trim(bodyFat)}% body fat');
    final waist = (row['waistCm'] as num?)?.toDouble();
    if (waist != null) parts.add('Waist ${_formatLength(waist)}');
    final chest = (row['chestCm'] as num?)?.toDouble();
    if (chest != null) parts.add('Chest ${_formatLength(chest)}');
    final hips = (row['hipsCm'] as num?)?.toDouble();
    if (hips != null) parts.add('Hips ${_formatLength(hips)}');
    final arm = (row['armCm'] as num?)?.toDouble();
    if (arm != null) parts.add('Arm ${_formatLength(arm)}');
    final thigh = (row['thighCm'] as num?)?.toDouble();
    if (thigh != null) parts.add('Thigh ${_formatLength(thigh)}');
    final notes = row['notes']?.toString().trim();
    if (notes != null && notes.isNotEmpty) parts.add(notes);
    return parts.join(' · ');
  }

  Map<String, dynamic> _measurementApiPayload(Map<String, dynamic> payload) {
    const keys = [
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
    for (final key in keys) {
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

  String _formatWeight(double kg) => WorkoutAnalytics.formatWeight(kg, _units);

  double _displayWeightValue(double kg) =>
      WorkoutAnalytics.displayWeightValue(kg, _units);

  String _formatLength(double cm) {
    if (_units == 'IMPERIAL') {
      final inches = cm / 2.54;
      return '${_trim(inches)} in';
    }
    return '${_trim(cm)} cm';
  }

  String _trim(double value) {
    if ((value - value.roundToDouble()).abs() < 0.05) {
      return value.toStringAsFixed(0);
    }
    return value.toStringAsFixed(1);
  }

  String _prettyDate(String iso) {
    final date = DateTime.tryParse(iso);
    if (date == null) return iso;
    return '${date.day} ${_monthNames[date.month - 1]} ${date.year}';
  }
}

// -------------------- Result holders --------------------

class _LoadStatus {
  const _LoadStatus({required this.offline, this.error});

  final bool offline;
  final String? error;
}

class _MeasurementsResult {
  const _MeasurementsResult({
    required this.rows,
    required this.pending,
    required this.available,
    required this.offline,
    this.error,
  });

  final List<Map<String, dynamic>> rows;
  final int pending;
  final bool available;
  final bool offline;
  final String? error;
}

class _SessionsResult {
  const _SessionsResult({
    required this.rows,
    required this.available,
    required this.offline,
    this.error,
  });

  final List<WorkoutSessionRecord> rows;
  final bool available;
  final bool offline;
  final String? error;
}

class _LogsResult {
  const _LogsResult({
    required this.rows,
    required this.available,
    required this.offline,
    this.error,
  });

  final List<Map<String, dynamic>> rows;
  final bool available;
  final bool offline;
  final String? error;
}

class _NutritionResult {
  const _NutritionResult({
    required this.data,
    required this.available,
    required this.offline,
  });

  final Map<String, dynamic>? data;
  final bool available;
  final bool offline;
}

class _PrsResult {
  const _PrsResult({
    required this.rows,
    required this.available,
    required this.offline,
  });

  final List<Map<String, dynamic>> rows;
  final bool available;
  final bool offline;
}

class _CheckInsResult {
  const _CheckInsResult({
    required this.rows,
    required this.available,
    required this.offline,
    this.error,
  });

  final List<Map<String, dynamic>> rows;
  final bool available;
  final bool offline;
  final String? error;
}

// -------------------- Small widgets --------------------

class _ProgressSkeleton extends StatelessWidget {
  const _ProgressSkeleton();

  @override
  Widget build(BuildContext context) {
    return const Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Row(
          children: [
            SizedBox(
              width: 78,
              child: ForgeSkeleton(height: 34, radius: ForgeVisual.rPill),
            ),
            SizedBox(width: 8),
            SizedBox(
              width: 78,
              child: ForgeSkeleton(height: 34, radius: ForgeVisual.rPill),
            ),
            SizedBox(width: 8),
            SizedBox(
              width: 78,
              child: ForgeSkeleton(height: 34, radius: ForgeVisual.rPill),
            ),
          ],
        ),
        SizedBox(height: 16),
        ForgeSkeleton(height: 250, radius: ForgeVisual.rXl),
        SizedBox(height: 20),
        ForgeSkeleton(height: 120, radius: ForgeVisual.rLg),
        SizedBox(height: 20),
        ForgeSkeleton(height: 150, radius: ForgeVisual.rLg),
      ],
    );
  }
}

class _OfflineNotice extends StatelessWidget {
  const _OfflineNotice();

  @override
  Widget build(BuildContext context) {
    return Container(
      margin: const EdgeInsets.only(bottom: 14),
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
      decoration: BoxDecoration(
        color: ForgeVisual.limeMuted.withValues(alpha: 0.5),
        borderRadius: BorderRadius.circular(ForgeVisual.rMd),
        border: Border.all(color: ForgeVisual.limeDeep.withValues(alpha: 0.5)),
      ),
      child: Row(
        children: [
          const Icon(
            Icons.cloud_off_outlined,
            size: 16,
            color: ForgeVisual.lime,
          ),
          const SizedBox(width: 8),
          Expanded(
            child: Text(
              'Offline — showing saved records. New measurements are queued '
              'and sync automatically.',
              style: ForgeVisual.bodyMuted.copyWith(fontSize: 12),
            ),
          ),
        ],
      ),
    );
  }
}

class _DeltaBadge extends StatelessWidget {
  const _DeltaBadge({required this.delta, required this.units});

  final double delta;
  final String units;

  @override
  Widget build(BuildContext context) {
    final gain = delta > 0;
    final color = gain ? ForgeVisual.terracotta : ForgeVisual.mossAccent;
    final sign = gain ? '+' : '−';
    final text = '$sign${WorkoutAnalytics.formatWeight(delta.abs(), units)}';
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.14),
        borderRadius: BorderRadius.circular(ForgeVisual.rPill),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(
            gain ? Icons.trending_up : Icons.trending_down,
            size: 13,
            color: color,
          ),
          const SizedBox(width: 4),
          Text(
            text,
            style: ForgeVisual.label.copyWith(
              color: color,
              fontSize: 11,
              fontWeight: FontWeight.w600,
            ),
          ),
        ],
      ),
    );
  }
}

class _TargetBar extends StatelessWidget {
  const _TargetBar({
    required this.label,
    required this.valueLabel,
    required this.targetLabel,
    required this.fraction,
    required this.color,
  });

  final String label;
  final String valueLabel;
  final String? targetLabel;
  final double? fraction;
  final Color color;

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            Text(
              label,
              style: ForgeVisual.label.copyWith(
                color: ForgeVisual.textSecondary,
                fontSize: 12,
              ),
            ),
            const SizedBox(width: 10),
            Expanded(
              child: Text(
                targetLabel == null ? valueLabel : '$valueLabel · $targetLabel',
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                textAlign: TextAlign.right,
                style: ForgeVisual.label.copyWith(
                  color: ForgeVisual.textTertiary,
                  fontSize: 11,
                ),
              ),
            ),
          ],
        ),
        if (fraction != null) ...[
          const SizedBox(height: 7),
          ClipRRect(
            borderRadius: BorderRadius.circular(ForgeVisual.rPill),
            child: LinearProgressIndicator(
              minHeight: 7,
              value: fraction!.clamp(0, 1),
              backgroundColor: ForgeVisual.hairline.withValues(alpha: 0.6),
              valueColor: AlwaysStoppedAnimation(color),
            ),
          ),
        ],
      ],
    );
  }
}

class _WeightTrendPainter extends CustomPainter {
  _WeightTrendPainter({required this.values, required this.dates});

  final List<double> values;
  final List<DateTime> dates;

  @override
  void paint(Canvas canvas, Size size) {
    if (values.length < 2) return;

    final gridPaint = Paint()
      ..color = ForgeVisual.hairline.withValues(alpha: 0.45)
      ..strokeWidth = 1;
    for (var i = 0; i <= 2; i++) {
      final y = 8 + (size.height - 16) * (i / 2);
      canvas.drawLine(Offset(0, y), Offset(size.width, y), gridPaint);
    }

    final minV = values.reduce(math.min);
    final maxV = values.reduce(math.max);
    final span = math.max(maxV - minV, 0.5);
    final firstDay = dates.first;
    final totalDays = math.max(
      dates.last.difference(firstDay).inDays.toDouble(),
      1,
    );

    final points = <Offset>[];
    for (var i = 0; i < values.length; i++) {
      final day = dates[i].difference(firstDay).inDays / totalDays;
      final x = size.width * day.clamp(0, 1);
      final y = 8 + (size.height - 16) * (1 - (values[i] - minV) / span);
      points.add(Offset(x, y));
    }

    final line = Path()..moveTo(points.first.dx, points.first.dy);
    for (var i = 1; i < points.length; i++) {
      line.lineTo(points[i].dx, points[i].dy);
    }

    final fill = Path.from(line)
      ..lineTo(points.last.dx, size.height)
      ..lineTo(points.first.dx, size.height)
      ..close();
    canvas.drawPath(
      fill,
      Paint()
        ..shader = LinearGradient(
          begin: Alignment.topCenter,
          end: Alignment.bottomCenter,
          colors: [
            ForgeVisual.lime.withValues(alpha: 0.22),
            ForgeVisual.lime.withValues(alpha: 0),
          ],
        ).createShader(Rect.fromLTWH(0, 0, size.width, size.height)),
    );

    canvas.drawPath(
      line,
      Paint()
        ..color = ForgeVisual.lime
        ..strokeWidth = 2.2
        ..style = PaintingStyle.stroke
        ..strokeCap = StrokeCap.round
        ..strokeJoin = StrokeJoin.round,
    );

    final dotPaint = Paint()..color = ForgeVisual.lime;
    for (var i = 0; i < points.length; i++) {
      final isLast = i == points.length - 1;
      canvas.drawCircle(points[i], isLast ? 4.5 : 2.6, dotPaint);
      if (isLast) {
        canvas.drawCircle(
          points[i],
          7,
          Paint()
            ..color = ForgeVisual.lime.withValues(alpha: 0.25)
            ..style = PaintingStyle.stroke
            ..strokeWidth = 2,
        );
      }
    }
  }

  @override
  bool shouldRepaint(covariant _WeightTrendPainter oldDelegate) {
    return oldDelegate.values != values || oldDelegate.dates != dates;
  }
}

class _MeasurementSheet extends StatefulWidget {
  const _MeasurementSheet({
    required this.initial,
    required this.units,
    required this.onSubmit,
  });

  final Map<String, dynamic>? initial;
  final String units;
  final Future<void> Function(Map<String, dynamic> payload) onSubmit;

  @override
  State<_MeasurementSheet> createState() => _MeasurementSheetState();
}

class _MeasurementSheetState extends State<_MeasurementSheet> {
  late DateTime _date;
  late final Map<String, TextEditingController> _controllers;
  final _notes = TextEditingController();
  bool _busy = false;
  String? _error;

  bool get _imperial => widget.units == 'IMPERIAL';

  @override
  void initState() {
    super.initState();
    final initial = widget.initial;
    _date =
        DateTime.tryParse(initial?['measuredOn']?.toString() ?? '') ??
        DateTime.now();
    _controllers = {
      'weightKg': TextEditingController(
        text: _initialWeight(initial?['weightKg']),
      ),
      'bodyFatPct': TextEditingController(
        text: _initialPlain(initial?['bodyFatPct']),
      ),
      'chestCm': TextEditingController(
        text: _initialLength(initial?['chestCm']),
      ),
      'waistCm': TextEditingController(
        text: _initialLength(initial?['waistCm']),
      ),
      'hipsCm': TextEditingController(text: _initialLength(initial?['hipsCm'])),
      'armCm': TextEditingController(text: _initialLength(initial?['armCm'])),
      'thighCm': TextEditingController(
        text: _initialLength(initial?['thighCm']),
      ),
    };
    _notes.text = initial?['notes']?.toString() ?? '';
  }

  @override
  void dispose() {
    for (final controller in _controllers.values) {
      controller.dispose();
    }
    _notes.dispose();
    super.dispose();
  }

  String _initialWeight(dynamic value) {
    if (value is! num || value <= 0) return '';
    final display = _imperial
        ? (value.toDouble() * 2.20462 * 10).round() / 10
        : value.toDouble();
    return _trim(display);
  }

  String _initialPlain(dynamic value) {
    if (value is! num) return '';
    return _trim(value.toDouble());
  }

  String _initialLength(dynamic value) {
    if (value is! num || value <= 0) return '';
    final display = _imperial ? value.toDouble() / 2.54 : value.toDouble();
    return _trim(display);
  }

  String _trim(double value) {
    if ((value - value.roundToDouble()).abs() < 0.05) {
      return value.toStringAsFixed(0);
    }
    return value.toStringAsFixed(1);
  }

  Future<void> _pickDate() async {
    FocusScope.of(context).unfocus();
    final picked = await showDatePicker(
      context: context,
      initialDate: _date,
      firstDate: DateTime(2000),
      lastDate: DateTime.now(),
      helpText: 'Measurement date',
    );
    if (picked == null || !mounted) return;
    setState(() => _date = picked);
  }

  Future<void> _submit() async {
    final initial = widget.initial;
    final payload = <String, dynamic>{'measuredOn': _isoDate(_date)};

    final weightText = _controllers['weightKg']!.text.trim();
    if (weightText.isEmpty) {
      if (initial?['weightKg'] is num) payload['weightKg'] = null;
    } else {
      final parsed = double.tryParse(weightText);
      if (parsed == null || parsed <= 0) {
        setState(() => _error = 'Enter a valid weight.');
        return;
      }
      payload['weightKg'] = _imperial
          ? ((parsed / 2.20462) * 10).round() / 10
          : parsed;
    }

    final bodyFatText = _controllers['bodyFatPct']!.text.trim();
    if (bodyFatText.isEmpty) {
      if (initial?['bodyFatPct'] is num) payload['bodyFatPct'] = null;
    } else {
      final parsed = double.tryParse(bodyFatText);
      if (parsed == null || parsed <= 0) {
        setState(() => _error = 'Enter a valid body-fat percentage.');
        return;
      }
      payload['bodyFatPct'] = parsed;
    }

    const lengthFields = {
      'chestCm': 'chest',
      'waistCm': 'waist',
      'hipsCm': 'hips',
      'armCm': 'arm',
      'thighCm': 'thigh',
    };
    for (final entry in lengthFields.entries) {
      final text = _controllers[entry.key]!.text.trim();
      if (text.isEmpty) {
        if (initial?[entry.key] is num) payload[entry.key] = null;
        continue;
      }
      final parsed = double.tryParse(text);
      if (parsed == null || parsed <= 0) {
        setState(() => _error = 'Enter a valid ${entry.value} measurement.');
        return;
      }
      payload[entry.key] = _imperial
          ? (parsed * 2.54 * 10).round() / 10
          : parsed;
    }

    final notes = _notes.text.trim();
    if (notes.isNotEmpty) {
      payload['notes'] = notes;
    } else if (initial?['notes']?.toString().trim().isNotEmpty ?? false) {
      payload['notes'] = null;
    }

    final hasValue = payload.entries.any(
      (entry) => entry.key != 'measuredOn' && entry.value != null,
    );
    if (!hasValue) {
      setState(() {
        _error = initial == null
            ? 'Enter at least one measurement or a note.'
            : 'Enter at least one measurement, or delete this reading instead.';
      });
      return;
    }

    FocusScope.of(context).unfocus();
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await widget.onSubmit(payload);
      if (mounted) Navigator.of(context).pop();
    } on ApiException catch (error) {
      if (!mounted) return;
      setState(() {
        _busy = false;
        _error = error.message;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _busy = false;
        _error = 'Could not save this measurement. Try again.';
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final initial = widget.initial;
    return Padding(
      padding: EdgeInsets.only(bottom: MediaQuery.viewInsetsOf(context).bottom),
      child: SafeArea(
        top: false,
        child: SingleChildScrollView(
          padding: const EdgeInsets.fromLTRB(20, 10, 20, 20),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Center(
                child: Container(
                  width: 36,
                  height: 4,
                  decoration: BoxDecoration(
                    color: ForgeVisual.hairline,
                    borderRadius: BorderRadius.circular(2),
                  ),
                ),
              ),
              const SizedBox(height: 18),
              Text(
                initial == null ? 'Log body measurement' : 'Edit measurement',
                style: ForgeVisual.title,
              ),
              const SizedBox(height: 4),
              Text(
                'Stored against your account. Only what you enter is recorded.',
                style: ForgeVisual.bodyMuted.copyWith(fontSize: 12.5),
              ),
              const SizedBox(height: 16),
              Card(
                color: ForgeVisual.surface,
                margin: EdgeInsets.zero,
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(ForgeVisual.rMd),
                ),
                child: ListTile(
                  onTap: _pickDate,
                  contentPadding: const EdgeInsets.symmetric(horizontal: 14),
                  leading: const Icon(
                    Icons.calendar_today_outlined,
                    size: 18,
                    color: ForgeVisual.textSecondary,
                  ),
                  title: Text(
                    _prettyDate(_isoDate(_date)),
                    style: ForgeVisual.body.copyWith(fontSize: 14),
                  ),
                  trailing: const Icon(
                    Icons.chevron_right,
                    size: 18,
                    color: ForgeVisual.textTertiary,
                  ),
                ),
              ),
              const SizedBox(height: 16),
              Row(
                children: [
                  Expanded(
                    child: _MetricField(
                      controller: _controllers['weightKg']!,
                      label: 'Weight (${_imperial ? 'lb' : 'kg'})',
                    ),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: _MetricField(
                      controller: _controllers['bodyFatPct']!,
                      label: 'Body fat (%)',
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 10),
              Row(
                children: [
                  Expanded(
                    child: _MetricField(
                      controller: _controllers['chestCm']!,
                      label: 'Chest (${_imperial ? 'in' : 'cm'})',
                    ),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: _MetricField(
                      controller: _controllers['waistCm']!,
                      label: 'Waist (${_imperial ? 'in' : 'cm'})',
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 10),
              Row(
                children: [
                  Expanded(
                    child: _MetricField(
                      controller: _controllers['hipsCm']!,
                      label: 'Hips (${_imperial ? 'in' : 'cm'})',
                    ),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: _MetricField(
                      controller: _controllers['armCm']!,
                      label: 'Arm (${_imperial ? 'in' : 'cm'})',
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 10),
              _MetricField(
                controller: _controllers['thighCm']!,
                label: 'Thigh (${_imperial ? 'in' : 'cm'})',
              ),
              const SizedBox(height: 10),
              _MetricField(
                controller: _notes,
                label: 'Notes (optional)',
                numeric: false,
                maxLines: 3,
              ),
              if (_error != null) ...[
                const SizedBox(height: 12),
                Text(
                  _error!,
                  style: ForgeVisual.label.copyWith(color: ForgeVisual.rose),
                ),
              ],
              const SizedBox(height: 18),
              ForgePrimaryButton(
                label: initial == null
                    ? 'Save measurement'
                    : 'Update measurement',
                busy: _busy,
                onPressed: _busy ? null : _submit,
              ),
            ],
          ),
        ),
      ),
    );
  }

  String _prettyDate(String iso) {
    final date = DateTime.tryParse(iso) ?? DateTime.now();
    const months = [
      'Jan',
      'Feb',
      'Mar',
      'Apr',
      'May',
      'Jun',
      'Jul',
      'Aug',
      'Sep',
      'Oct',
      'Nov',
      'Dec',
    ];
    return '${date.day} ${months[date.month - 1]} ${date.year}';
  }
}

class _MetricField extends StatelessWidget {
  const _MetricField({
    required this.controller,
    required this.label,
    this.numeric = true,
    this.maxLines = 1,
  });

  final TextEditingController controller;
  final String label;
  final bool numeric;
  final int maxLines;

  @override
  Widget build(BuildContext context) {
    return TextField(
      controller: controller,
      maxLines: maxLines,
      keyboardType: numeric
          ? const TextInputType.numberWithOptions(decimal: true)
          : TextInputType.text,
      style: ForgeVisual.body,
      decoration: InputDecoration(
        labelText: label,
        labelStyle: ForgeVisual.label.copyWith(color: ForgeVisual.textTertiary),
        filled: true,
        fillColor: ForgeVisual.surface,
        contentPadding: const EdgeInsets.symmetric(
          horizontal: 14,
          vertical: 14,
        ),
        border: OutlineInputBorder(
          borderRadius: BorderRadius.circular(ForgeVisual.rMd),
          borderSide: BorderSide.none,
        ),
      ),
    );
  }
}

String _isoDate(DateTime date) =>
    '${date.year.toString().padLeft(4, '0')}-'
    '${date.month.toString().padLeft(2, '0')}-'
    '${date.day.toString().padLeft(2, '0')}';

String _weekKey(DateTime date) {
  final day = DateTime(date.year, date.month, date.day);
  final monday = day.subtract(Duration(days: day.weekday - 1));
  return _isoDate(monday);
}
