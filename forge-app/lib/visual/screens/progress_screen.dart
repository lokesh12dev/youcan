import 'dart:math' as math;

import 'package:flutter/material.dart';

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
            style: ForgeVisual.label.copyWith(
              color: ForgeVisual.textTertiary,
            ),
          ),
        ),
        const SizedBox(height: 26),
        const ForgeSectionHeader('This week'),
        Container(
          padding: const EdgeInsets.fromLTRB(14, 16, 14, 12),
          decoration: BoxDecoration(
            color: ForgeVisual.surface,
            borderRadius: BorderRadius.circular(ForgeVisual.rLg),
            border: Border.all(color: ForgeVisual.hairline.withValues(alpha: 0.6)),
          ),
          child: SizedBox(
            height: 132,
            child: _WeekBars(week: week),
          ),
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
        Text(
          '$value',
          style: ForgeVisual.metric.copyWith(fontSize: 40),
        ),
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

/// Reference 04 progress screen, backed by real food logs and sessions.
class ProgressScreen extends StatefulWidget {
  const ProgressScreen({super.key, required this.api, this.calorieGoal});

  final ForgeApiClient api;
  final int? calorieGoal;

  @override
  State<ProgressScreen> createState() => _ProgressScreenState();
}

class _ProgressScreenState extends State<ProgressScreen> {
  bool _loading = true;
  String? _error;
  int _consumed = 0;
  int _protein = 0;
  int _carbs = 0;
  int _fats = 0;
  List<DayVolume> _week = const [];
  double _volume = 0;
  int _sessions = 0;
  int? _targetCalories;

  @override
  void initState() {
    super.initState();
    _load();
  }

  String _key(DateTime d) =>
      '${d.year.toString().padLeft(4, '0')}-'
      '${d.month.toString().padLeft(2, '0')}-'
      '${d.day.toString().padLeft(2, '0')}';

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final today = DateTime.now();
      final logs = await widget.api.fetchLearnList(
        'food-logs',
        queryParameters: {'date': _key(today)},
      );
      final from = today.subtract(const Duration(days: 6));
      final sessions = await widget.api.fetchWorkoutSessions(
        from: _key(from),
        to: _key(today),
      );
      int? targetCalories;
      if (widget.calorieGoal == null) {
        try {
          final t = await widget.api.fetchNutritionTargets();
          final v = (t?['dailyCalories'] as num?)?.toInt();
          if (v != null && v > 0) targetCalories = v;
        } on ApiException {
          // Optional
        }
      }
      if (!mounted) return;

      var consumed = 0;
      var protein = 0;
      var carbs = 0;
      var fat = 0;
      for (final log in logs) {
        consumed += (log['calories'] as num?)?.round() ?? 0;
        protein += (log['proteinGrams'] as num?)?.round() ?? 0;
        carbs += (log['carbsGrams'] as num?)?.round() ?? 0;
        fat += (log['fatsGrams'] as num?)?.round() ?? 0;
      }

      final byDay = <String, double>{};
      final countByDay = <String, int>{};
      var volume = 0.0;
      var completed = 0;
      for (final row in sessions) {
        final session = WorkoutSessionRecord.fromJson(row);
        if (session.status != WorkoutStatus.completed) continue;
        volume += session.totalVolumeKg;
        completed += 1;
        byDay[session.workoutDate] =
            (byDay[session.workoutDate] ?? 0) + session.totalVolumeKg;
        countByDay[session.workoutDate] =
            (countByDay[session.workoutDate] ?? 0) + 1;
      }

      const labels = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
      final week = <DayVolume>[];
      for (var i = 0; i < 7; i++) {
        final day = from.add(Duration(days: i));
        final key = _key(day);
        week.add(
          DayVolume(
            label: labels[day.weekday - 1],
            volumeKg: byDay[key] ?? 0,
            sessions: countByDay[key] ?? 0,
          ),
        );
      }

      setState(() {
        _consumed = consumed;
        _protein = protein;
        _carbs = carbs;
        _fats = fat;
        _week = week;
        _volume = volume;
        _sessions = completed;
        _targetCalories = targetCalories;
        _loading = false;
      });
    } on ApiException catch (error) {
      if (!mounted) return;
      setState(() {
        _error = error.message;
        _loading = false;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _error = 'Could not load progress.';
        _loading = false;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    return ForgeScaffold(
      title: 'Progress',
      subtitle: 'Last 7 days',
      showBack: true,
      glow: ForgeVisual.blue,
      body: RefreshIndicator(
        color: ForgeVisual.lime,
        backgroundColor: ForgeVisual.surface,
        onRefresh: _load,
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
            if (_error != null) ...[
              ForgeErrorNotice(message: _error!, onRetry: _load),
              const SizedBox(height: 14),
            ],
            if (_loading)
              const ForgeSkeleton(height: 320, radius: ForgeVisual.rXl)
            else
              ProgressView(
                consumedCalories: _consumed,
                calorieGoal: widget.calorieGoal ?? _targetCalories,
                proteinGrams: _protein,
                carbsGrams: _carbs,
                fatsGrams: _fats,
                week: _week,
                totalVolumeKg: _volume,
                totalSessions: _sessions,
              ),
          ],
        ),
      ),
    );
  }
}
