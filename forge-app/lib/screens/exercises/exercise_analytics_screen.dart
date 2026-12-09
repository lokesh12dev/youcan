import 'package:flutter/material.dart';
import 'package:fl_chart/fl_chart.dart';
import '../../core/storage/offline_vault.dart';
import '../../core/storage/sync_service.dart';
import '../../models/user_role.dart';
import '../../models/workout_models.dart';
import '../../services/api_client.dart';
import '../../theme/forge_theme.dart';
import '../../visual/tokens/forge_visual_tokens.dart';
import '../../visual/tokens/forge_assets.dart';
import '../../visual/widgets/forge_components.dart';
import '../../visual/widgets/forge_scaffold.dart';

/// Exercise-specific analytics screen showing history, volume trends, and progression.
class ExerciseAnalyticsScreen extends StatefulWidget {
  const ExerciseAnalyticsScreen({
    super.key,
    required this.exerciseName,
    required this.exerciseId,
    required this.api,
    required this.vault,
    required this.sync,
    required this.session,
  });

  final String exerciseName;
  final String exerciseId;
  final ForgeApiClient api;
  final OfflineVault vault;
  final SyncService sync;
  final ForgeSession session;

  @override
  State<ExerciseAnalyticsScreen> createState() => _ExerciseAnalyticsScreenState();
}

class _ExerciseAnalyticsScreenState extends State<ExerciseAnalyticsScreen> {
  List<WorkoutSessionRecord> _sessions = [];
  bool _loading = true;
  String? _error;

  @override
  void initState() {
    super.initState();
    _loadData();
  }

  Future<void> _loadData() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final workouts = await widget.sync.refreshWorkouts(widget.session.userId);
      if (!mounted) return;
      setState(() {
        _sessions = workouts.workouts
            .where((s) => s.status == WorkoutStatus.completed)
            .toList()
          ..sort((a, b) => a.workoutDate.compareTo(b.workoutDate));
        _loading = false;
      });
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() {
        _error = e.message;
        _loading = false;
      });
    }
  }

  List<_ExerciseSetPoint> _getExerciseHistory() {
    final points = <_ExerciseSetPoint>[];
    for (final session in _sessions) {
      for (final exercise in session.exercises) {
        if (exercise.exerciseName.trim().toLowerCase() ==
            widget.exerciseName.trim().toLowerCase()) {
          for (final set in exercise.sets) {
            if (set.completed && set.setType != SetType.warmup && set.reps > 0) {
              points.add(_ExerciseSetPoint(
                date: DateTime.tryParse(session.workoutDate) ?? session.startedAt,
                weightKg: set.weightKg,
                reps: set.reps,
                rpe: set.rpe,
                volumeKg: set.weightKg * set.reps,
                estimated1Rm: WorkoutAnalytics.estimate1Rm(set.weightKg, set.reps),
              ));
            }
          }
        }
      }
    }
    points.sort((a, b) => a.date.compareTo(b.date));
    return points;
  }

  List<_SessionSummary> _getSessionSummaries() {
    final summaries = <_SessionSummary>[];
    for (final session in _sessions) {
      for (final exercise in session.exercises) {
        if (exercise.exerciseName.trim().toLowerCase() ==
            widget.exerciseName.trim().toLowerCase()) {
          final workingSets = exercise.sets
              .where((s) => s.completed && s.setType != SetType.warmup && s.reps > 0)
              .toList();
          if (workingSets.isNotEmpty) {
            final totalVolume = workingSets.fold<double>(0, (sum, s) => sum + s.weightKg * s.reps);
            final maxWeight = workingSets.fold<double>(0, (sum, s) => s.weightKg > sum ? s.weightKg : sum);
            final maxReps = workingSets.fold<int>(0, (sum, s) => s.reps > sum ? s.reps : sum);
            final avgRpe = workingSets.where((s) => s.rpe != null).isNotEmpty
                ? workingSets.where((s) => s.rpe != null).fold<double>(0, (sum, s) => sum + s.rpe!) /
                    workingSets.where((s) => s.rpe != null).length
                : null;
            summaries.add(_SessionSummary(
              date: DateTime.tryParse(session.workoutDate) ?? session.startedAt,
              workoutTitle: session.title,
              sets: workingSets.length,
              totalVolumeKg: totalVolume,
              maxWeightKg: maxWeight,
              maxReps: maxReps,
              avgRpe: avgRpe,
            ));
          }
        }
      }
    }
    summaries.sort((a, b) => b.date.compareTo(a.date));
    return summaries;
  }

  ExercisePersonalRecord? _getPersonalRecord() {
    final prs = WorkoutAnalytics.computePersonalRecords(_sessions);
    try {
      return prs.firstWhere((pr) =>
          pr.exerciseName.trim().toLowerCase() == widget.exerciseName.trim().toLowerCase());
    } catch (_) {
      return null;
    }
  }

  @override
  Widget build(BuildContext context) {
    final history = _getExerciseHistory();
    final summaries = _getSessionSummaries();
    final pr = _getPersonalRecord();

    return ForgeScaffold(
      title: widget.exerciseName,
      subtitle: _loading ? 'Loading analytics…' : '${summaries.length} sessions recorded',
      showBack: true,
      body: RefreshIndicator(
        onRefresh: _loadData,
        child: ListView(
          physics: const AlwaysScrollableScrollPhysics(),
          padding: const EdgeInsets.fromLTRB(20, 4, 20, 24),
          children: [
            if (_error != null) ...[
              ForgeErrorNotice(message: _error!, onRetry: _loadData),
              const SizedBox(height: 14),
            ],
            if (_loading) ...[
              const ForgeSkeleton(height: 120, radius: 16),
              const SizedBox(height: 14),
              const ForgeSkeleton(height: 200, radius: 16),
            ] else if (history.isEmpty) ...[
              const ForgeEmptyState(
                title: 'No data yet',
                message: 'Complete a workout with this exercise to see analytics.',
                icon: ForgeAssets.iProgress,
              ),
            ] else ...[
              // PR Card
              if (pr != null) _buildPrCard(pr),
              if (pr != null) const SizedBox(height: 14),

              // Volume Trend Chart
              _buildVolumeChart(history),
              const SizedBox(height: 14),

              // Weight & Reps Chart
              _buildWeightRepsChart(history),
              const SizedBox(height: 14),

              // Session History
              ForgeSectionHeader('Session History', actionLabel: '${summaries.length}'),
              const SizedBox(height: 8),
              ...summaries.map((s) => Padding(
                padding: const EdgeInsets.only(bottom: 8),
                child: _SessionHistoryCard(summary: s, units: widget.session.preferredUnits),
              )),
            ],
          ],
        ),
      ),
    );
  }

  Widget _buildPrCard(ExercisePersonalRecord pr) {
    return ForgeCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Container(
                padding: const EdgeInsets.all(10),
                decoration: BoxDecoration(
                  color: ForgeColors.lime.withValues(alpha: 0.15),
                  borderRadius: BorderRadius.circular(12),
                ),
                child: const Icon(Icons.emoji_events, color: ForgeColors.lime, size: 24),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Text('Personal Records', style: TextStyle(fontWeight: FontWeight.w800, fontSize: 16)),
                    Text('${pr.sessionCount} sessions · ${pr.totalCompletedSets} working sets',
                        style: const TextStyle(fontSize: 12, color: ForgeColors.textSecondary)),
                  ],
                ),
              ),
            ],
          ),
          const SizedBox(height: 12),
          Row(
            children: [
              Expanded(child: _PrMetric('Max Weight', WorkoutAnalytics.formatWeight(pr.maxWeightKg, widget.session.preferredUnits))),
              Expanded(child: _PrMetric('Est. 1RM', WorkoutAnalytics.formatWeight(pr.bestEstimated1RmKg, widget.session.preferredUnits))),
              Expanded(child: _PrMetric('Best Set Vol', WorkoutAnalytics.formatWeight(pr.bestSetVolumeKg, widget.session.preferredUnits))),
            ],
          ),
          const SizedBox(height: 10),
          Container(
            width: double.infinity,
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(
              color: ForgeColors.lime.withValues(alpha: 0.1),
              borderRadius: BorderRadius.circular(10),
              border: Border.all(color: ForgeColors.lime.withValues(alpha: 0.3)),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text('Next Target', style: TextStyle(fontWeight: FontWeight.w800, fontSize: 12, color: ForgeColors.lime)),
                const SizedBox(height: 4),
                Text(
                  '${WorkoutAnalytics.formatWeight(pr.suggestedWeightKg, widget.session.preferredUnits)} × ${pr.suggestedReps}',
                  style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 18),
                ),
                Text(pr.progressionRationale, style: const TextStyle(fontSize: 12, color: ForgeColors.textSecondary)),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildVolumeChart(List<_ExerciseSetPoint> history) {
    final spots = <FlSpot>[];
    for (int i = 0; i < history.length; i++) {
      spots.add(FlSpot(i.toDouble(), history[i].volumeKg));
    }

    return ForgeCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Text('Set Volume Trend', style: TextStyle(fontWeight: FontWeight.w800, fontSize: 16)),
          const SizedBox(height: 4),
          const Text('Volume per working set (weight × reps)', style: TextStyle(fontSize: 12, color: ForgeColors.textSecondary)),
          const SizedBox(height: 12),
          SizedBox(
            height: 200,
            child: LineChart(
              LineChartData(
                gridData: FlGridData(
                  show: true,
                  drawVerticalLine: false,
                  horizontalInterval: spots.isNotEmpty
                      ? (spots.map((s) => s.y).reduce((a, b) => a > b ? a : b) / 4).ceilToDouble()
                      : 100,
                  getDrawingHorizontalLine: (value) => FlLine(
                    color: ForgeVisual.hairline,
                    strokeWidth: 0.5,
                  ),
                ),
                titlesData: FlTitlesData(
                  show: true,
                  rightTitles: const AxisTitles(sideTitles: SideTitles(showTitles: false)),
                  topTitles: const AxisTitles(sideTitles: SideTitles(showTitles: false)),
                  bottomTitles: AxisTitles(
                    sideTitles: SideTitles(
                      showTitles: true,
                      reservedSize: 28,
                      interval: (history.length / 4).ceilToDouble().clamp(1, 10),
                      getTitlesWidget: (value, meta) {
                        if (value.toInt() >= 0 && value.toInt() < history.length) {
                          final date = history[value.toInt()].date;
                          return Padding(
                            padding: const EdgeInsets.only(top: 4),
                            child: Text(
                              '${date.month}/${date.day}',
                              style: const TextStyle(fontSize: 10, color: ForgeColors.textSecondary),
                            ),
                          );
                        }
                        return const SizedBox.shrink();
                      },
                    ),
                  ),
                  leftTitles: AxisTitles(
                    sideTitles: SideTitles(
                      showTitles: true,
                      reservedSize: 40,
                      getTitlesWidget: (value, meta) {
                        return Text(
                          value.toStringAsFixed(0),
                          style: const TextStyle(fontSize: 10, color: ForgeColors.textSecondary),
                        );
                      },
                    ),
                  ),
                ),
                borderData: FlBorderData(show: false),
                lineTouchData: LineTouchData(
                  touchTooltipData: LineTouchTooltipData(
                    getTooltipItems: (touchedSpots) {
                      return touchedSpots.map((spot) {
                        final point = history[spot.x.toInt()];
                        return LineTooltipItem(
                          '${WorkoutAnalytics.formatWeight(point.volumeKg, widget.session.preferredUnits)}\n${point.date.month}/${point.date.day}/${dateOnly(point.date).year}',
                          const TextStyle(color: Colors.white, fontSize: 12),
                        );
                      }).toList();
                    },
                  ),
                ),
                lineBarsData: [
                  LineChartBarData(
                    spots: spots,
                    isCurved: true,
                    gradient: LinearGradient(colors: [ForgeColors.lime, ForgeColors.lime.withValues(alpha: 0.5)]),
                    barWidth: 3,
                    isStrokeCapRound: true,
                    dotData: FlDotData(
                      show: true,
                      getDotPainter: (spot, percent, barData, index) => FlDotCirclePainter(
                        radius: 4,
                        color: ForgeColors.lime,
                        strokeWidth: 2,
                        strokeColor: ForgeColors.charcoal,
                      ),
                    ),
                    belowBarData: BarAreaData(
                      show: true,
                      gradient: LinearGradient(
                        begin: Alignment.topCenter,
                        end: Alignment.bottomCenter,
                        colors: [ForgeColors.lime.withValues(alpha: 0.2), ForgeColors.lime.withValues(alpha: 0.02)],
                      ),
                    ),
                  ),
                ],
                minX: 0,
                maxX: (history.length - 1).toDouble(),
                minY: 0,
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildWeightRepsChart(List<_ExerciseSetPoint> history) {
    final weightSpots = <FlSpot>[];
    final repsSpots = <FlSpot>[];
    final e1rmSpots = <FlSpot>[];

    for (int i = 0; i < history.length; i++) {
      weightSpots.add(FlSpot(i.toDouble(), history[i].weightKg));
      repsSpots.add(FlSpot(i.toDouble(), history[i].reps.toDouble()));
      e1rmSpots.add(FlSpot(i.toDouble(), history[i].estimated1Rm));
    }

    return ForgeCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Text('Weight, Reps & Est. 1RM', style: TextStyle(fontWeight: FontWeight.w800, fontSize: 16)),
          const SizedBox(height: 4),
          const Text('Progression over sessions', style: TextStyle(fontSize: 12, color: ForgeColors.textSecondary)),
          const SizedBox(height: 12),
          SizedBox(
            height: 200,
            child: LineChart(
              LineChartData(
                gridData: FlGridData(
                  show: true,
                  drawVerticalLine: false,
                  getDrawingHorizontalLine: (value) => FlLine(
                    color: ForgeVisual.hairline,
                    strokeWidth: 0.5,
                  ),
                ),
                titlesData: FlTitlesData(
                  show: true,
                  rightTitles: const AxisTitles(sideTitles: SideTitles(showTitles: false)),
                  topTitles: const AxisTitles(sideTitles: SideTitles(showTitles: false)),
                  bottomTitles: AxisTitles(
                    sideTitles: SideTitles(
                      showTitles: true,
                      reservedSize: 28,
                      interval: (history.length / 4).ceilToDouble().clamp(1, 10),
                      getTitlesWidget: (value, meta) {
                        if (value.toInt() >= 0 && value.toInt() < history.length) {
                          final date = history[value.toInt()].date;
                          return Padding(
                            padding: const EdgeInsets.only(top: 4),
                            child: Text(
                              '${date.month}/${date.day}',
                              style: const TextStyle(fontSize: 10, color: ForgeColors.textSecondary),
                            ),
                          );
                        }
                        return const SizedBox.shrink();
                      },
                    ),
                  ),
                  leftTitles: AxisTitles(
                    sideTitles: SideTitles(
                      showTitles: true,
                      reservedSize: 40,
                      getTitlesWidget: (value, meta) {
                        return Text(
                          value.toStringAsFixed(0),
                          style: const TextStyle(fontSize: 10, color: ForgeColors.textSecondary),
                        );
                      },
                    ),
                  ),
                ),
                borderData: FlBorderData(show: false),
                lineTouchData: LineTouchData(
                  touchTooltipData: LineTouchTooltipData(
                    getTooltipItems: (touchedSpots) {
                      return touchedSpots.map((spot) {
                        final point = history[spot.x.toInt()];
                        String label = '';
                        if (spot.barIndex == 0) {
                          label = 'Weight: ${WorkoutAnalytics.formatWeight(point.weightKg, widget.session.preferredUnits)}';
                        } else if (spot.barIndex == 1) {
                          label = 'Reps: ${point.reps}';
                        } else {
                          label = 'Est. 1RM: ${WorkoutAnalytics.formatWeight(point.estimated1Rm, widget.session.preferredUnits)}';
                        }
                        return LineTooltipItem(
                          '$label\n${point.date.month}/${point.date.day}',
                          const TextStyle(color: Colors.white, fontSize: 12),
                        );
                      }).toList();
                    },
                  ),
                ),
                lineBarsData: [
                  LineChartBarData(
                    spots: weightSpots,
                    isCurved: true,
                    color: ForgeColors.crimson,
                    barWidth: 2.5,
                    isStrokeCapRound: true,
                    dotData: FlDotData(show: false),
                  ),
                  LineChartBarData(
                    spots: repsSpots,
                    isCurved: true,
                    color: ForgeColors.lime,
                    barWidth: 2.5,
                    isStrokeCapRound: true,
                    dotData: FlDotData(show: false),
                  ),
                  LineChartBarData(
                    spots: e1rmSpots,
                    isCurved: true,
                    color: Colors.amber,
                    barWidth: 2.5,
                    isStrokeCapRound: true,
                    dotData: FlDotData(show: false),
                    dashArray: [5, 5],
                  ),
                ],
                minX: 0,
                maxX: (history.length - 1).toDouble(),
                minY: 0,
              ),
            ),
          ),
          const SizedBox(height: 8),
          Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              _LegendDot(color: ForgeColors.crimson, label: 'Weight'),
              const SizedBox(width: 16),
              _LegendDot(color: ForgeColors.lime, label: 'Reps'),
              const SizedBox(width: 16),
              _LegendDot(color: Colors.amber, label: 'Est. 1RM', dashed: true),
            ],
          ),
        ],
      ),
    );
  }

  DateTime dateOnly(DateTime dt) => DateTime(dt.year, dt.month, dt.day);
}

class _PrMetric extends StatelessWidget {
  const _PrMetric(this.label, this.value);
  final String label;
  final String value;

  @override
  Widget build(BuildContext context) {
    return Column(
      children: [
        Text(value, style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 16)),
        const SizedBox(height: 2),
        Text(label, style: const TextStyle(fontSize: 10, color: ForgeColors.textSecondary)),
      ],
    );
  }
}

class _LegendDot extends StatelessWidget {
  const _LegendDot({required this.color, required this.label, this.dashed = false});
  final Color color;
  final String label;
  final bool dashed;

  @override
  Widget build(BuildContext context) {
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Container(
          width: 16,
          height: 3,
          decoration: BoxDecoration(
            color: color,
            borderRadius: BorderRadius.circular(1.5),
          ),
        ),
        const SizedBox(width: 6),
        Text(label, style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w600)),
      ],
    );
  }
}

class _SessionHistoryCard extends StatelessWidget {
  const _SessionHistoryCard({required this.summary, required this.units});
  final _SessionSummary summary;
  final String units;

  @override
  Widget build(BuildContext context) {
    return ForgeCard(
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Expanded(
                  child: Text(
                    summary.workoutTitle,
                    style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 15),
                  ),
                ),
                Text(
                  '${summary.date.day}/${summary.date.month}/${summary.date.year}',
                  style: const TextStyle(fontSize: 12, color: ForgeColors.textSecondary),
                ),
              ],
            ),
            const SizedBox(height: 8),
            Wrap(
              spacing: 16,
              runSpacing: 8,
              children: [
                _MetricChip('Sets', '${summary.sets}'),
                _MetricChip('Volume', WorkoutAnalytics.formatWeight(summary.totalVolumeKg, units)),
                _MetricChip('Max Weight', WorkoutAnalytics.formatWeight(summary.maxWeightKg, units)),
                _MetricChip('Max Reps', '${summary.maxReps}'),
                if (summary.avgRpe != null)
                  _MetricChip('Avg RPE', summary.avgRpe!.toStringAsFixed(1)),
              ],
            ),
          ],
        ),
      ),
    );
  }
}

class _MetricChip extends StatelessWidget {
  const _MetricChip(this.label, this.value);
  final String label;
  final String value;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
      decoration: BoxDecoration(
        color: ForgeVisual.surface,
        borderRadius: BorderRadius.circular(8),
      ),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Text(value, style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 13)),
          Text(label, style: const TextStyle(fontSize: 9, color: ForgeColors.textSecondary)),
        ],
      ),
    );
  }
}

class _ExerciseSetPoint {
  _ExerciseSetPoint({
    required this.date,
    required this.weightKg,
    required this.reps,
    required this.rpe,
    required this.volumeKg,
    required this.estimated1Rm,
  });

  final DateTime date;
  final double weightKg;
  final int reps;
  final double? rpe;
  final double volumeKg;
  final double estimated1Rm;
}

class _SessionSummary {
  _SessionSummary({
    required this.date,
    required this.workoutTitle,
    required this.sets,
    required this.totalVolumeKg,
    required this.maxWeightKg,
    required this.maxReps,
    this.avgRpe,
  });

  final DateTime date;
  final String workoutTitle;
  final int sets;
  final double totalVolumeKg;
  final double maxWeightKg;
  final int maxReps;
  final double? avgRpe;
}