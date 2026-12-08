import 'dart:math' as math;

import 'package:flutter/material.dart';
import '../../core/storage/offline_vault.dart';
import '../../core/storage/sync_service.dart';
import '../../models/user_role.dart';
import '../../models/workout_models.dart';
import '../../services/api_client.dart';
import '../../theme/forge_theme.dart';
import 'workout_session_screen.dart';

class WorkoutHistoryScreen extends StatefulWidget {
  const WorkoutHistoryScreen({
    super.key,
    required this.session,
    required this.api,
    required this.vault,
    required this.sync,
    required this.initialSessions,
  });

  final ForgeSession session;
  final ForgeApiClient api;
  final OfflineVault vault;
  final SyncService sync;
  final List<WorkoutSessionRecord> initialSessions;

  @override
  State<WorkoutHistoryScreen> createState() => _WorkoutHistoryScreenState();
}

class _WorkoutHistoryScreenState extends State<WorkoutHistoryScreen> {
  int _tab = 0; // 0: History, 1: Personal Records
  WorkoutCategory? _filterCategory;
  String _search = '';
  late List<WorkoutSessionRecord> _sessions;

  @override
  void initState() {
    super.initState();
    _sessions = List.of(widget.initialSessions);
    _reload();
  }

  Future<void> _reload() async {
    try {
      final res = await widget.sync.refreshWorkouts(widget.session.userId);
      if (!mounted) return;
      setState(() => _sessions = res.workouts);
    } on UnauthorizedException {
      // Handled globally
    }
  }

  Future<void> _editWorkout(WorkoutSessionRecord session) async {
    final saved = await Navigator.push<WorkoutSessionRecord?>(
      context,
      MaterialPageRoute(
        builder: (_) => WorkoutSessionScreen(
          session: widget.session,
          api: widget.api,
          vault: widget.vault,
          sync: widget.sync,
          historicalSessions: _sessions,
          initialWorkout: session,
          isEditingPast: true,
        ),
      ),
    );
    if (saved != null) {
      await _reload();
    }
  }

  Future<void> _repeatWorkout(WorkoutSessionRecord template) async {
    if (widget.vault.loadWorkoutDraft(widget.session.userId) != null) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Finish or discard the active workout before repeating another.')),
      );
      return;
    }
    final cid = widget.sync.generateClientId('workout');
    final clone = WorkoutSessionRecord(
      id: cid,
      clientId: cid,
      planId: template.planId,
      title: template.title,
      category: template.category == WorkoutCategory.rest
          ? WorkoutCategory.fullBody
          : template.category,
      status: WorkoutStatus.inProgress,
      workoutDate: WorkoutAnalytics.formatDateKey(DateTime.now()),
      startedAt: DateTime.now(),
      durationSeconds: 0,
      estimatedCaloriesBurned: 0,
      totalWorkingSets: 0,
      totalVolumeKg: 0,
      notes: template.notes,
      exercises: template.exercises
          .map((e) => WorkoutExerciseItem(
                exerciseId: e.exerciseId,
                exerciseName: e.exerciseName,
                 restSeconds: e.restSeconds,
                 notes: e.notes,
                 supersetGroup: e.supersetGroup,
                sets: e.sets
                    .map((s) => WorkoutSetItem(
                          setNumber: s.setNumber,
                          setType: s.setType,
                          weightKg: s.weightKg,
                           reps: s.reps,
                           rpe: s.rpe,
                          completed: false,
                        ))
                    .toList(),
              ))
          .toList(),
      syncStatus: 'pending',
    );

    final saved = await Navigator.push<WorkoutSessionRecord?>(
      context,
      MaterialPageRoute(
        builder: (_) => WorkoutSessionScreen(
          session: widget.session,
          api: widget.api,
          vault: widget.vault,
          sync: widget.sync,
          historicalSessions: _sessions,
          initialWorkout: clone,
        ),
      ),
    );
    if (saved != null) {
      await _reload();
    }
  }

  @override
  Widget build(BuildContext context) {
    final prs = WorkoutAnalytics.computePersonalRecords(_sessions);
    final filteredPrs = prs.where((pr) {
      if (_search.isEmpty) return true;
      return pr.exerciseName.toLowerCase().contains(_search);
    }).toList();

    final filteredSessions = _sessions.where((s) {
      if (_filterCategory != null && s.category != _filterCategory) {
        return false;
      }
      if (_search.isEmpty) return true;
      return s.title.toLowerCase().contains(_search) ||
          s.exercises.any((e) => e.exerciseName.toLowerCase().contains(_search));
    }).toList();

    return Scaffold(
      appBar: AppBar(title: const Text('History & Personal Records')),
      body: Column(
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 4, 16, 8),
            child: SegmentedButton<int>(
              segments: const [
                ButtonSegment(value: 0, label: Text('Workout History')),
                ButtonSegment(value: 1, label: Text('Personal Records')),
              ],
              selected: {_tab},
              onSelectionChanged: (s) => setState(() => _tab = s.first),
            ),
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 0, 16, 8),
            child: TextField(
              decoration: const InputDecoration(
                hintText: 'Filter by workout title or exercise...',
                prefixIcon: Icon(Icons.search),
                isDense: true,
                border: OutlineInputBorder(
                  borderRadius: BorderRadius.all(Radius.circular(14)),
                ),
              ),
              onChanged: (v) =>
                  setState(() => _search = v.trim().toLowerCase()),
            ),
          ),
          if (_tab == 0)
            SizedBox(
              height: 38,
              child: ListView(
                padding: const EdgeInsets.symmetric(horizontal: 16),
                scrollDirection: Axis.horizontal,
                children: [
                  ChoiceChip(
                    label: Text(
                      'All',
                      style: TextStyle(
                        fontWeight: FontWeight.w700,
                        color: _filterCategory == null
                            ? ForgeColors.onAccent
                            : ForgeColors.charcoal,
                      ),
                    ),
                    selected: _filterCategory == null,
                    selectedColor: ForgeColors.lime,
                    onSelected: (_) => setState(() => _filterCategory = null),
                  ),
                  const SizedBox(width: 6),
                  ...WorkoutCategory.values.map(
                    (cat) => Padding(
                      padding: const EdgeInsets.only(right: 6),
                      child: ChoiceChip(
                        label: Text(
                          cat.label,
                          style: TextStyle(
                            fontWeight: FontWeight.w700,
                            color: _filterCategory == cat
                                ? ForgeColors.onAccent
                                : ForgeColors.charcoal,
                          ),
                        ),
                        selected: _filterCategory == cat,
                        selectedColor: ForgeColors.lime,
                        onSelected: (_) =>
                            setState(() => _filterCategory = cat),
                      ),
                    ),
                  ),
                ],
              ),
            ),
          const SizedBox(height: 6),
          Expanded(
            child: _tab == 0
                ? (filteredSessions.isEmpty
                    ? const Center(
                        child: Text(
                          'No workout sessions recorded yet.',
                          style: TextStyle(color: ForgeColors.textSecondary),
                        ),
                      )
                    : ListView.builder(
                        padding: const EdgeInsets.fromLTRB(16, 4, 16, 24),
                        itemCount: filteredSessions.length,
                        itemBuilder: (_, i) {
                          final s = filteredSessions[i];
                          final mins = s.durationSeconds > 0
                              ? math.max(1, (s.durationSeconds / 60).round())
                              : 0;
                          return Card(
                            margin: const EdgeInsets.only(bottom: 10),
                            child: Padding(
                              padding: const EdgeInsets.all(14),
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Wrap(
                                    alignment: WrapAlignment.spaceBetween,
                                    spacing: 8,
                                    crossAxisAlignment:
                                        WrapCrossAlignment.center,
                                    children: [
                                      Text(
                                        s.title,
                                        style: const TextStyle(
                                          fontWeight: FontWeight.w800,
                                          fontSize: 16,
                                        ),
                                      ),
                                      Container(
                                        padding: const EdgeInsets.symmetric(
                                          horizontal: 8,
                                          vertical: 3,
                                        ),
                                        decoration: BoxDecoration(
                                          color: s.status ==
                                                  WorkoutStatus.completed
                                              ? ForgeColors.limeSoft
                                              : ForgeColors.surfaceMuted,
                                          borderRadius:
                                              BorderRadius.circular(10),
                                        ),
                                        child: Text(
                                          s.category.label,
                                          style: const TextStyle(
                                            fontSize: 11,
                                            fontWeight: FontWeight.w700,
                                          ),
                                        ),
                                      ),
                                    ],
                                  ),
                                  const SizedBox(height: 4),
                                  Text(
                                    '${s.workoutDate} · ${s.totalWorkingSets} sets · '
                                    '${WorkoutAnalytics.formatWeight(s.totalVolumeKg, widget.session.preferredUnits)} · '
                                    '$mins min · ${s.estimatedCaloriesBurned} kcal · '
                                    '${s.syncStatus == 'pending' ? 'Pending sync' : 'Synced'}',
                                    style: const TextStyle(
                                      fontSize: 12,
                                      color: ForgeColors.textSecondary,
                                    ),
                                  ),
                                  if (s.exercises.isNotEmpty) ...[
                                    const SizedBox(height: 8),
                                    ...s.exercises.map((ex) {
                                      final doneSets = ex.sets
                                          .where((st) => st.completed)
                                          .length;
                                      return Text(
                                        '• ${ex.exerciseName} ($doneSets/${ex.sets.length} sets)',
                                        style: const TextStyle(fontSize: 13),
                                      );
                                    }),
                                  ],
                                  const SizedBox(height: 8),
                                  Wrap(
                                    spacing: 8,
                                    children: [
                                      OutlinedButton.icon(
                                        onPressed: () => _editWorkout(s),
                                        icon: const Icon(Icons.edit, size: 15),
                                        label: const Text('Edit'),
                                      ),
                                      OutlinedButton.icon(
                                        onPressed: () => _repeatWorkout(s),
                                        icon:
                                            const Icon(Icons.replay, size: 15),
                                        label: const Text('Repeat'),
                                      ),
                                      IconButton(
                                        tooltip: 'Delete workout',
                                        icon: const Icon(Icons.delete_outline),
                                        onPressed: () async {
                                          await widget.sync
                                              .deleteWorkoutOfflineFirst(
                                            widget.session.userId,
                                            s,
                                          );
                                          await _reload();
                                        },
                                      ),
                                    ],
                                  ),
                                ],
                              ),
                            ),
                          );
                        },
                      ))
                : (filteredPrs.isEmpty
                    ? const Center(
                        child: Text(
                          'Complete a workout with working sets to unlock Personal Records.',
                          textAlign: TextAlign.center,
                          style: TextStyle(color: ForgeColors.textSecondary),
                        ),
                      )
                    : ListView.builder(
                        padding: const EdgeInsets.fromLTRB(16, 4, 16, 24),
                        itemCount: filteredPrs.length,
                        itemBuilder: (_, i) {
                          final pr = filteredPrs[i];
                          return Card(
                            margin: const EdgeInsets.only(bottom: 10),
                            child: Padding(
                              padding: const EdgeInsets.all(14),
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(
                                    pr.exerciseName,
                                    style: const TextStyle(
                                      fontSize: 16,
                                      fontWeight: FontWeight.w800,
                                    ),
                                  ),
                                  const SizedBox(height: 4),
                                  Text(
                                    'Max Weight: ${WorkoutAnalytics.formatWeight(pr.maxWeightKg, widget.session.preferredUnits)} · '
                                    'Est. 1RM: ${WorkoutAnalytics.formatWeight(pr.bestEstimated1RmKg, widget.session.preferredUnits)} · '
                                    'Best Set Vol: ${WorkoutAnalytics.formatWeight(pr.bestSetVolumeKg, widget.session.preferredUnits)}',
                                    style: const TextStyle(
                                      fontSize: 12,
                                      fontWeight: FontWeight.w600,
                                    ),
                                  ),
                                  const SizedBox(height: 4),
                                  Text(
                                    'Last performed: ${pr.lastPerformedDate} (${pr.sessionCount} session(s))',
                                    style: const TextStyle(
                                      fontSize: 11,
                                      color: ForgeColors.textSecondary,
                                    ),
                                  ),
                                  const SizedBox(height: 6),
                                  Container(
                                    width: double.infinity,
                                    padding: const EdgeInsets.all(8),
                                    decoration: BoxDecoration(
                                      color: ForgeColors.limeSoft,
                                      borderRadius: BorderRadius.circular(10),
                                    ),
                                    child: Text(
                                      'Next Target: ${WorkoutAnalytics.formatWeight(pr.suggestedWeightKg, widget.session.preferredUnits)} × ${pr.suggestedReps} — ${pr.progressionRationale}',
                                      style: const TextStyle(
                                        fontSize: 12,
                                        fontWeight: FontWeight.w700,
                                      ),
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          );
                        },
                      )),
          ),
        ],
      ),
    );
  }
}
