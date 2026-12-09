import 'dart:async';
import 'dart:convert';
import 'dart:math' as math;

import 'package:flutter/material.dart';
import '../../core/storage/offline_vault.dart';
import '../../core/storage/sync_service.dart';
import '../../models/user_role.dart';
import '../../models/workout_models.dart';
import '../../services/api_client.dart';
import '../../ai_coach/form_analyzer.dart';
import '../../theme/forge_theme.dart';
import '../ai_coach/ai_form_coach_screen.dart';
import '../exercises/exercise_analytics_screen.dart';
import '../exercises/exercises_tab.dart';

class WorkoutSessionScreen extends StatefulWidget {
  const WorkoutSessionScreen({
    super.key,
    required this.session,
    required this.api,
    required this.vault,
    required this.sync,
    required this.historicalSessions,
    this.initialWorkout,
    this.isEditingPast = false,
  });

  final ForgeSession session;
  final ForgeApiClient api;
  final OfflineVault vault;
  final SyncService sync;
  final List<WorkoutSessionRecord> historicalSessions;
  final WorkoutSessionRecord? initialWorkout;
  final bool isEditingPast;

  @override
  State<WorkoutSessionScreen> createState() => _WorkoutSessionScreenState();
}

class _WorkoutSessionScreenState extends State<WorkoutSessionScreen> {
  late WorkoutSessionRecord _workout;
  late Map<String, ExercisePersonalRecord> _prMap;
  late TextEditingController _titleCtrl;
  late TextEditingController _notesCtrl;
  late TextEditingController _manualMinutesCtrl;

  Timer? _ticker;
  int _elapsedSeconds = 0;
  int _restRemainingSeconds = 0;
  String? _restNextLabel;
  bool _saving = false;

  String get _unitSuffix =>
      widget.session.preferredUnits == 'IMPERIAL' ? 'lb' : 'kg';

  @override
  void initState() {
    super.initState();
    _prMap = {
      for (final pr in WorkoutAnalytics.computePersonalRecords(
        widget.historicalSessions,
      ))
        pr.exerciseKey: pr,
    };

    if (widget.initialWorkout != null) {
      _workout = widget.initialWorkout!.copy();
    } else {
      final cid = widget.sync.generateClientId('workout');
      _workout = WorkoutSessionRecord(
        id: cid,
        clientId: cid,
        title: 'Freestyle workout',
        category: WorkoutCategory.fullBody,
        status: WorkoutStatus.inProgress,
        workoutDate: WorkoutAnalytics.formatDateKey(DateTime.now()),
        startedAt: DateTime.now(),
        durationSeconds: 0,
        estimatedCaloriesBurned: 0,
        totalWorkingSets: 0,
        totalVolumeKg: 0,
        exercises: [],
        syncStatus: 'pending',
      );
    }

    if (!widget.isEditingPast && _workout.status == WorkoutStatus.planned) {
      _workout.status = WorkoutStatus.inProgress;
      _workout.startedAt = DateTime.now();
    }

    _titleCtrl = TextEditingController(text: _workout.title);
    _notesCtrl = TextEditingController(text: _workout.notes ?? '');
    final initialMins = _workout.durationSeconds > 0
        ? math.max(1, (_workout.durationSeconds / 60).round())
        : 45;
    _manualMinutesCtrl = TextEditingController(text: '$initialMins');

    _syncTimers();
    if (!widget.isEditingPast) {
      _ticker = Timer.periodic(const Duration(seconds: 1), (_) {
        if (!mounted || _saving) return;
        setState(() {
          _syncTimers();
        });
      });
      _persistDraft();
    }
  }

  void _syncTimers() {
    if (widget.isEditingPast) {
      _elapsedSeconds = _workout.durationSeconds;
      _restRemainingSeconds = 0;
      return;
    }
    _elapsedSeconds = _workout.elapsedSecondsAt(DateTime.now());
    _workout.durationSeconds = _elapsedSeconds;

    if (_workout.restTimerEndsAtMs != null) {
      final diffMs =
          _workout.restTimerEndsAtMs! - DateTime.now().millisecondsSinceEpoch;
      if (diffMs <= 0) {
        _restRemainingSeconds = 0;
        _restNextLabel = null;
        _workout.restTimerEndsAtMs = null;
      } else {
        _restRemainingSeconds = (diffMs / 1000).ceil();
      }
    } else {
      _restRemainingSeconds = 0;
    }
    _workout.recomputeMetrics();
  }

  Future<void> _persistDraft() async {
    if (widget.isEditingPast || _saving) return;
    _workout.title = _titleCtrl.text.trim().isEmpty
        ? _workout.category.label
        : _titleCtrl.text.trim();
    _workout.notes =
        _notesCtrl.text.trim().isEmpty ? null : _notesCtrl.text.trim();
    _workout.recomputeMetrics();
    await widget.vault.saveWorkoutDraft(
      widget.session.userId,
      _workout.toJson(),
    );
  }

  Future<void> _togglePause() async {
    final now = DateTime.now();
    setState(() {
      final pausedAt = _workout.pausedAt;
      if (pausedAt == null) {
        _workout.pausedAt = now;
      } else {
        _workout.pausedDurationMs += math.max(0, now.difference(pausedAt).inMilliseconds);
        _workout.pausedAt = null;
      }
      _syncTimers();
    });
    await _persistDraft();
  }

  @override
  void dispose() {
    _ticker?.cancel();
    _titleCtrl.dispose();
    _notesCtrl.dispose();
    _manualMinutesCtrl.dispose();
    super.dispose();
  }

  void _startRestTimer(int seconds, {int? exerciseIndex}) {
    if (widget.isEditingPast || seconds <= 0) return;
    setState(() {
      _workout.restTimerEndsAtMs =
          DateTime.now().millisecondsSinceEpoch + seconds * 1000;
      _restRemainingSeconds = seconds;
      if (exerciseIndex != null) {
        final nextIndex = exerciseIndex + 1;
        _restNextLabel = nextIndex < _workout.exercises.length
            ? _workout.exercises[nextIndex].exerciseName
            : 'Wrap up';
      }
    });
    _persistDraft();
  }

  void _adjustRestTimer(int deltaSeconds) {
    if (_workout.restTimerEndsAtMs == null) return;
    setState(() {
      final nextMs = _workout.restTimerEndsAtMs! + deltaSeconds * 1000;
      if (nextMs <= DateTime.now().millisecondsSinceEpoch) {
        _workout.restTimerEndsAtMs = null;
        _restRemainingSeconds = 0;
        _restNextLabel = null;
      } else {
        _workout.restTimerEndsAtMs = nextMs;
        _restRemainingSeconds =
            ((nextMs - DateTime.now().millisecondsSinceEpoch) / 1000).ceil();
      }
    });
    _persistDraft();
  }

  String _formatDurationClock(int totalSec) {
    final h = totalSec ~/ 3600;
    final m = (totalSec % 3600) ~/ 60;
    final s = totalSec % 60;
    if (h > 0) {
      return '$h:${m.toString().padLeft(2, '0')}:${s.toString().padLeft(2, '0')}';
    }
    return '${m.toString().padLeft(2, '0')}:${s.toString().padLeft(2, '0')}';
  }

  Future<void> _pickDate() async {
    final initial = DateTime.tryParse(_workout.workoutDate) ?? DateTime.now();
    final picked = await showDatePicker(
      context: context,
      initialDate: initial,
      firstDate: DateTime(2020),
      lastDate: DateTime.now().add(const Duration(days: 30)),
    );
    if (picked == null) return;
    setState(() {
      _workout.workoutDate = WorkoutAnalytics.formatDateKey(picked);
    });
    await _persistDraft();
  }

  Future<({String name, String? id})?> _pickExerciseFromCatalog({
    String sheetTitle = 'Add Exercise',
  }) async {
    final cs = Theme.of(context).colorScheme;
    final customCtrl = TextEditingController();
    var catalog = <Map<String, dynamic>>[];
    try {
      catalog = await widget.api.fetchExercises();
    } on ApiException {
      // Offline: continue with recent/custom exercises cleanly
    }

    if (!mounted) return null;
    final recentNames = <String>{
      ..._prMap.values.map((e) => e.exerciseName),
      'Barbell Bench Press',
      'Barbell Back Squat',
      'Romanian Deadlift',
      'Lat Pulldown',
      'Overhead Shoulder Press',
      'Seated Cable Row',
      'Dumbbell Bicep Curl',
      'Push-Up',
      'Plank',
    }.toList();

    return showModalBottomSheet<({String name, String? id})>(
      context: context,
      isScrollControlled: true,
      backgroundColor: cs.surface,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
      ),
      builder: (ctx) {
        var filter = '';
        return StatefulBuilder(
          builder: (ctx, setSheetState) {
            final filteredCatalog = catalog.where((c) {
              if (filter.isEmpty) return true;
              final n = (c['name'] ?? '').toString().toLowerCase();
              final m = (c['primaryMuscles'] ?? '').toString().toLowerCase();
              return n.contains(filter) || m.contains(filter);
            }).take(30).toList();

            final filteredRecent = recentNames
                .where((n) => filter.isEmpty || n.toLowerCase().contains(filter))
                .toList();

            return DraggableScrollableSheet(
              expand: false,
              initialChildSize: 0.78,
              maxChildSize: 0.92,
              builder: (_, scrollCtrl) => Padding(
                padding: EdgeInsets.fromLTRB(
                  18,
                  16,
                  18,
                  MediaQuery.of(ctx).viewInsets.bottom + 16,
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      sheetTitle,
                      style: TextStyle(
                        fontSize: 20,
                        fontWeight: FontWeight.w800,
                        color: cs.onSurface,
                      ),
                    ),
                    const SizedBox(height: 10),
                    TextField(
                      key: const Key('workout-add-exercise-search'),
                      controller: customCtrl,
                      decoration: const InputDecoration(
                        hintText: 'Search or enter custom exercise name...',
                        prefixIcon: Icon(Icons.search),
                        border: OutlineInputBorder(
                          borderRadius: BorderRadius.all(Radius.circular(14)),
                        ),
                      ),
                      onChanged: (v) =>
                          setSheetState(() => filter = v.trim().toLowerCase()),
                    ),
                    if (customCtrl.text.trim().isNotEmpty) ...[
                      const SizedBox(height: 8),
                      SizedBox(
                        width: double.infinity,
                        child: FilledButton.icon(
                          key: const Key('workout-add-custom-exercise-btn'),
                          style: FilledButton.styleFrom(
                            backgroundColor: ForgeColors.crimsonDeep,
                            foregroundColor: ForgeColors.onAccent,
                          ),
                          onPressed: () => Navigator.pop(ctx, (
                            name: customCtrl.text.trim(),
                            id: null,
                          )),
                          icon: const Icon(Icons.add),
                          label: Text('Use "${customCtrl.text.trim()}"'),
                        ),
                      ),
                    ],
                    const SizedBox(height: 10),
                    Expanded(
                      child: ListView(
                        controller: scrollCtrl,
                        children: [
                          if (filteredRecent.isNotEmpty) ...[
                            Padding(
                              padding: const EdgeInsets.symmetric(vertical: 4),
                              child: Text(
                                'QUICK & RECENT',
                                style: TextStyle(
                                  fontSize: 11,
                                  fontWeight: FontWeight.w800,
                                  color: cs.onSurfaceVariant,
                                ),
                              ),
                            ),
                            ...filteredRecent.map(
                              (name) => ListTile(
                                dense: true,
                                contentPadding: EdgeInsets.zero,
                                leading: CircleAvatar(
                                  radius: 16,
                                  backgroundColor: ForgeColors.crimsonDeep.withValues(alpha: 0.16),
                                  child: const Icon(Icons.fitness_center,
                                      size: 16, color: ForgeColors.crimson),
                                ),
                                title: Text(
                                  name,
                                  style: const TextStyle(
                                      fontWeight: FontWeight.w700),
                                ),
                                trailing: const Icon(Icons.add_circle_outline),
                                onTap: () =>
                                    Navigator.pop(ctx, (name: name, id: null)),
                              ),
                            ),
                          ],
                          if (filteredCatalog.isNotEmpty) ...[
                            Padding(
                              padding: const EdgeInsets.only(top: 10, bottom: 4),
                              child: Text(
                                'CATALOG LIBRARY',
                                style: TextStyle(
                                  fontSize: 11,
                                  fontWeight: FontWeight.w800,
                                  color: cs.onSurfaceVariant,
                                ),
                              ),
                            ),
                            ...filteredCatalog.map(
                              (c) => ListTile(
                                dense: true,
                                contentPadding: EdgeInsets.zero,
                                title: Text(
                                  (c['name'] ?? 'Exercise').toString(),
                                  style: const TextStyle(
                                      fontWeight: FontWeight.w700),
                                ),
                                subtitle: Text(
                                  (c['primaryMuscles'] ?? c['section'] ?? '')
                                      .toString(),
                                  style: const TextStyle(fontSize: 11),
                                ),
                                trailing: const Icon(Icons.add_circle_outline),
                                onTap: () => Navigator.pop(ctx, (
                                  name: (c['name'] ?? 'Exercise').toString(),
                                  id: c['id']?.toString(),
                                )),
                              ),
                            ),
                          ],
                        ],
                      ),
                    ),
                  ],
                ),
              ),
            );
          },
        );
      },
    );
  }

  Future<void> _openAddExerciseSheet() async {
    final picked = await _pickExerciseFromCatalog(sheetTitle: 'Add Exercise');
    if (picked == null) return;
    final pr = _prMap[picked.name.trim().toLowerCase()];
    final defaultWeight = pr != null && pr.lastSets.isNotEmpty
        ? pr.lastSets.last.weightKg
        : 0.0;
    final defaultReps = pr != null && pr.lastSets.isNotEmpty
        ? pr.lastSets.last.reps
        : 10;

    setState(() {
      _workout.exercises.add(
        WorkoutExerciseItem(
          exerciseId: picked.id,
          exerciseName: picked.name,
          restSeconds: 90,
          sets: [
            WorkoutSetItem(
              setNumber: 1,
              setType: SetType.working,
              weightKg: defaultWeight,
              reps: defaultReps,
              completed: false,
            ),
          ],
        ),
      );
      _workout.recomputeMetrics();
    });
    await _persistDraft();
  }

  SupportedFormExercise? _supportedFormExerciseFor(String name) {
    final n = name.trim().toLowerCase();
    if (n.contains('squat')) return SupportedFormExercise.squat;
    if (n.contains('push-up') || n.contains('push up') || n.contains('pushup')) {
      return SupportedFormExercise.pushUp;
    }
    if (n.contains('deadlift')) return SupportedFormExercise.deadlift;
    if (n.contains('overhead press') || n.contains('shoulder press')) {
      return SupportedFormExercise.overheadPress;
    }
    return null;
  }

  void _openExerciseDemo(WorkoutExerciseItem ex) {
    Navigator.of(context).push(
      MaterialPageRoute(
        builder: (_) => Scaffold(
          appBar: AppBar(title: Text(ex.exerciseName)),
          body: ExercisesTab(
            api: widget.api,
            vault: widget.vault,
            sync: widget.sync,
            session: widget.session,
            initialQuery: ex.exerciseName,
          ),
        ),
      ),
    );
  }

  void _openFormCheck(WorkoutExerciseItem ex) {
    final supported = _supportedFormExerciseFor(ex.exerciseName);
    Navigator.of(context).push(
      MaterialPageRoute(
        builder: (_) => AiFormCoachScreen(
          api: widget.api,
          initialExercise: supported ?? SupportedFormExercise.squat,
        ),
      ),
    );
  }

  void _openExerciseAnalytics(WorkoutExerciseItem ex) {
    Navigator.of(context).push(
      MaterialPageRoute(
        builder: (_) => ExerciseAnalyticsScreen(
          exerciseName: ex.exerciseName,
          exerciseId: ex.exerciseId ?? '',
          api: widget.api,
          vault: widget.vault,
          sync: widget.sync,
          session: widget.session,
        ),
      ),
    );
  }

  String _lastSessionSummary(ExercisePersonalRecord pr) {
    final sets = pr.lastSets
        .map((set) => set.weightKg > 0
            ? '${WorkoutAnalytics.formatWeight(set.weightKg, widget.session.preferredUnits)} × ${set.reps}'
            : '${set.reps} reps')
        .join(', ');
    return 'Last session ${pr.lastPerformedDate}: $sets';
  }

  Future<void> _swapExercise(int exIdx) async {
    final picked = await _pickExerciseFromCatalog(sheetTitle: 'Swap Exercise');
    if (picked == null || !mounted) return;
    setState(() {
      _workout.exercises[exIdx].exerciseId = picked.id;
      _workout.exercises[exIdx].exerciseName = picked.name;
      _workout.recomputeMetrics();
    });
    await _persistDraft();
  }

  void _cycleSupersetGroup(int exIdx) {
    const groups = <String?>[null, 'A', 'B', 'C'];
    final current = _workout.exercises[exIdx].supersetGroup;
    final next = groups[(groups.indexOf(current) + 1) % groups.length];
    setState(() => _workout.exercises[exIdx].supersetGroup = next);
    _persistDraft();
  }

  void _moveExercise(int exIdx, int delta) {
    final targetIdx = exIdx + delta;
    if (targetIdx < 0 || targetIdx >= _workout.exercises.length) return;
    setState(() {
      final item = _workout.exercises.removeAt(exIdx);
      _workout.exercises.insert(targetIdx, item);
    });
    _persistDraft();
  }

  void _duplicateLastSet(WorkoutExerciseItem ex) {
    if (ex.sets.isEmpty) {
      _addSet(ex);
      return;
    }
    setState(() {
      final last = ex.sets.last;
      ex.sets.add(
        WorkoutSetItem(
          setNumber: ex.sets.length + 1,
          setType: last.setType,
          weightKg: last.weightKg,
          reps: last.reps,
          completed: false,
        ),
      );
      _workout.recomputeMetrics();
    });
    _persistDraft();
  }

  Future<void> _showPlateCalculatorSheet() async {
    final isImperial = widget.session.preferredUnits == 'IMPERIAL';
    final unit = isImperial ? 'lb' : 'kg';
    final barWeight = isImperial ? 45.0 : 20.0;
    final ctrl = TextEditingController(text: isImperial ? '135' : '60');
    final availablePlates = isImperial
        ? const <double>[45, 25, 10, 5, 2.5]
        : const <double>[20, 15, 10, 5, 2.5, 1.25];

    List<(double plate, int count)> computePerSide(double total) {
      var remain = math.max(0.0, (total - barWeight) / 2.0);
      final out = <(double, int)>[];
      for (final p in availablePlates) {
        final count = (remain + 1e-6) ~/ p;
        if (count > 0) {
          out.add((p, count));
          remain -= count * p;
        }
      }
      return out;
    }

    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      backgroundColor: Theme.of(context).colorScheme.surface,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
      ),
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setS) {
          final target = double.tryParse(ctrl.text.trim()) ?? barWeight;
          final plates = computePerSide(target);
          return SafeArea(
            child: Padding(
              padding: EdgeInsets.fromLTRB(
                20,
                18,
                20,
                MediaQuery.of(ctx).viewInsets.bottom + 20,
              ),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    'Barbell Plate Calculator',
                    style: TextStyle(
                      fontSize: 18,
                      fontWeight: FontWeight.w800,
                      color: Theme.of(ctx).colorScheme.onSurface,
                    ),
                  ),
                  const SizedBox(height: 6),
                  Text(
                    'Assumes standard $barWeight $unit Olympic barbell.',
                    style: TextStyle(
                      fontSize: 12,
                      color: Theme.of(ctx).colorScheme.onSurfaceVariant,
                    ),
                  ),
                  const SizedBox(height: 12),
                  TextField(
                    key: const Key('plate-calc-target-field'),
                    controller: ctrl,
                    keyboardType: const TextInputType.numberWithOptions(decimal: true),
                    decoration: InputDecoration(
                      labelText: 'Target total weight ($unit)',
                      border: const OutlineInputBorder(),
                    ),
                    onChanged: (_) => setS(() {}),
                  ),
                  const SizedBox(height: 14),
                  if (target <= barWeight)
                    const Text('Empty bar only (0 plates per side).')
                  else if (plates.isEmpty)
                    Text('Add fractional change plates above $barWeight $unit.')
                  else
                    Wrap(
                      spacing: 8,
                      runSpacing: 8,
                      children: plates
                          .map(
                            (e) => Chip(
                              backgroundColor: ForgeColors.crimsonDeep.withValues(alpha: 0.16),
                              label: Text(
                                '${e.$2}× ${e.$1} $unit / side',
                                style: const TextStyle(fontWeight: FontWeight.w800),
                              ),
                            ),
                          )
                          .toList(),
                    ),
                ],
              ),
            ),
          );
        },
      ),
    );
    ctrl.dispose();
  }

  void _addSet(WorkoutExerciseItem ex) {
    setState(() {
      final prev = ex.sets.isNotEmpty ? ex.sets.last : null;
      ex.sets.add(
        WorkoutSetItem(
          setNumber: ex.sets.length + 1,
          setType: SetType.working,
          weightKg: prev?.weightKg ?? 0,
          reps: prev?.reps ?? 10,
          completed: false,
        ),
      );
      _workout.recomputeMetrics();
    });
    _persistDraft();
  }

  void _renumberSets(WorkoutExerciseItem ex) {
    for (var i = 0; i < ex.sets.length; i++) {
      ex.sets[i].setNumber = i + 1;
    }
  }

  Future<void> _finishWorkout() async {
    if (_saving) return;
    final cleanTitle = _titleCtrl.text.trim();
    if (cleanTitle.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Please enter a workout title.')),
      );
      return;
    }

    if (_workout.category != WorkoutCategory.rest && _workout.exercises.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text(
            'Add at least one exercise (or switch category to Rest Day).',
          ),
        ),
      );
      return;
    }

    setState(() => _saving = true);
    final completed = _workout.copy();
    completed.title = cleanTitle;
    completed.notes =
        _notesCtrl.text.trim().isEmpty ? null : _notesCtrl.text.trim();

    if (_workout.category == WorkoutCategory.rest) {
      completed.status = WorkoutStatus.rest;
      completed.durationSeconds = 0;
    } else {
      completed.status = WorkoutStatus.completed;
      if (widget.isEditingPast) {
        final mins = int.tryParse(_manualMinutesCtrl.text.trim()) ?? 0;
        completed.durationSeconds = math.max(0, mins * 60);
      } else {
        completed.durationSeconds = _workout.elapsedSecondsAt(DateTime.now());
      }
      completed.completedAt ??= DateTime.now();
    }

    completed.restTimerEndsAtMs = null;
    completed.pausedAt = null;
    completed.pausedDurationMs = 0;
    completed.recomputeMetrics();

    final prHits = WorkoutAnalytics.detectSessionPrs(
      completed,
      widget.historicalSessions,
    );

    try {
      final saved = await widget.sync.saveWorkoutOfflineFirst(
        widget.session.userId,
        completed,
      );
      if (!widget.isEditingPast) {
        await widget.vault.clearWorkoutDraft(widget.session.userId);
      }
      if (!mounted) return;
      _ticker?.cancel();
      setState(() => _saving = false);
      await _showCompletionSummary(saved, prHits);
      if (mounted) {
        Navigator.pop(context, saved);
      }
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() => _saving = false);
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Could not save workout: ${e.message}')),
      );
    } catch (_) {
      if (!mounted) return;
      setState(() => _saving = false);
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Could not save workout. Your draft is still available.')),
      );
    }
  }

  Future<void> _shareWorkoutWithCoach(WorkoutSessionRecord saved) async {
    try {
      final coaches = await widget.api.fetchMemberCoaches();
      if (!mounted) return;
      if (coaches.isEmpty) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('No assigned coach yet')),
        );
        return;
      }
      final coach = coaches.first;
      final peerId = coach['trainerId']?.toString() ?? '';
      if (peerId.isEmpty) return;
      final completedExercises = saved.exercises
          .where((e) => e.sets.any(
                (set) => set.completed && set.setType != SetType.warmup,
              ))
          .map((e) => e.exerciseName)
          .toList();
      final mins = saved.durationSeconds > 0
          ? math.max(1, (saved.durationSeconds / 60).round())
          : 0;
      await widget.api.sendSpaceMessage(
        receiverId: peerId,
        gymId: coach['gymId']?.toString(),
        type: 'WORKOUT_CARD',
        body: 'Completed workout: ${saved.title} (${saved.workoutDate}) · '
            '${saved.totalWorkingSets} working sets · '
            '${WorkoutAnalytics.formatWeight(saved.totalVolumeKg, widget.session.preferredUnits)} · '
            '$mins min'
            '${completedExercises.isNotEmpty ? ' · ${completedExercises.join(', ')}' : ''}',
        metadataJson: jsonEncode({
          'sessionId': saved.clientId ?? saved.id,
          'title': saved.title,
          'date': saved.workoutDate,
          'workingSets': saved.totalWorkingSets,
          'volumeKg': saved.totalVolumeKg,
          'durationSeconds': saved.durationSeconds,
          'exercises': completedExercises,
        }),
      );
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Shared with ${coach['trainerName'] ?? 'your coach'}')),
      );
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Share failed: $e')),
      );
    }
  }

  Future<void> _showCompletionSummary(
    WorkoutSessionRecord saved,
    List<SessionPrHit> prHits,
  ) async {
    final mins = saved.durationSeconds > 0
        ? math.max(1, (saved.durationSeconds / 60).round())
        : 0;
    final breakdown = <String>[];
    final rpes = <double>[];
    for (final exercise in saved.exercises) {
      final working = exercise.sets
          .where((set) => set.completed && set.setType != SetType.warmup)
          .toList();
      if (working.isEmpty) continue;
      final volume = working.fold<double>(
        0,
        (sum, set) => sum + set.weightKg * set.reps,
      );
      breakdown.add(
        '${exercise.exerciseName} — ${working.length} sets · '
        '${WorkoutAnalytics.formatWeight(volume, widget.session.preferredUnits)}',
      );
      rpes.addAll(working.map((set) => set.rpe).whereType<double>());
    }
    final avgRpe =
        rpes.isEmpty ? null : rpes.reduce((a, b) => a + b) / rpes.length;
    await showDialog<void>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(
          saved.status == WorkoutStatus.rest
              ? 'Rest Day Saved'
              : 'Workout Saved!',
          style: const TextStyle(fontWeight: FontWeight.w800),
        ),
        content: SingleChildScrollView(
          child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              '${saved.title} · ${saved.workoutDate}',
              style: const TextStyle(fontWeight: FontWeight.w700),
            ),
            const SizedBox(height: 10),
            Text(
              'Working Sets: ${saved.totalWorkingSets}\n'
              'Duration: $mins min\n'
              'Total Volume: ${WorkoutAnalytics.formatWeight(saved.totalVolumeKg, widget.session.preferredUnits)}\n'
              'Est. Calories: ${saved.estimatedCaloriesBurned} kcal (MET estimate)\n'
              'Sync Status: ${saved.syncStatus == 'synced' ? 'Synced to cloud' : 'Saved offline (queued for sync)'}'
              '${avgRpe != null ? '\nAvg RPE: ${avgRpe.toStringAsFixed(1)}' : ''}',
              style: const TextStyle(fontSize: 13, height: 1.45),
            ),
            if (breakdown.isNotEmpty) ...[
              const SizedBox(height: 12),
              const Text(
                'Exercises',
                style: TextStyle(fontWeight: FontWeight.w800),
              ),
              const SizedBox(height: 4),
              ...breakdown.map(
                (line) => Text('• $line', style: const TextStyle(fontSize: 13)),
              ),
            ],
            if (prHits.isNotEmpty) ...[
              const SizedBox(height: 12),
              Container(
                padding: const EdgeInsets.all(10),
                decoration: BoxDecoration(
                  color: ForgeColors.limeSoft,
                  borderRadius: BorderRadius.circular(12),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Text(
                      'New Personal Records!',
                      style: TextStyle(fontWeight: FontWeight.w800),
                    ),
                    const SizedBox(height: 4),
                    ...prHits.map(
                      (hit) => Text(
                        '• ${hit.exerciseName}: '
                        '${hit.isWeightPr ? "Max ${WorkoutAnalytics.formatWeight(hit.newMaxWeightKg, widget.session.preferredUnits)} " : ""}'
                        '${hit.is1RmPr ? "(Est. 1RM ${WorkoutAnalytics.formatWeight(hit.newBest1RmKg, widget.session.preferredUnits)})" : ""}',
                        style: const TextStyle(
                          fontSize: 12,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ],
          ),
        ),
        actions: [
          if (saved.status == WorkoutStatus.completed)
            OutlinedButton.icon(
              key: const Key('workout-share-coach-btn'),
              onPressed: () => _shareWorkoutWithCoach(saved),
              icon: const Icon(Icons.share_outlined, size: 18),
              label: const Text('Share with coach'),
            ),
          FilledButton(
            style: FilledButton.styleFrom(
              backgroundColor: ForgeColors.charcoal,
              foregroundColor: Colors.white,
            ),
            onPressed: () => Navigator.pop(ctx),
            child: const Text('Done'),
          ),
        ],
      ),
    );
  }

  Future<void> _confirmDiscardOrKeepDraft() async {
    if (widget.isEditingPast) {
      Navigator.pop(context);
      return;
    }
    final choice = await showDialog<String>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Leave Active Workout?'),
        content: const Text(
          'Your timer and completed sets are stored safely in your encrypted draft so you can resume anytime.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, 'discard'),
            child: const Text('Discard',
                style: TextStyle(color: ForgeColors.danger)),
          ),
          TextButton(
            onPressed: () => Navigator.pop(ctx, 'stay'),
            child: const Text('Keep Lifting'),
          ),
          FilledButton(
            style: FilledButton.styleFrom(
              backgroundColor: ForgeColors.charcoal,
              foregroundColor: Colors.white,
            ),
            onPressed: () => Navigator.pop(ctx, 'save_draft'),
            child: const Text('Save Draft'),
          ),
        ],
      ),
    );
    if (!mounted) return;
    if (choice == 'save_draft') {
      await _persistDraft();
      if (mounted) Navigator.pop(context);
    } else if (choice == 'discard') {
      await widget.vault.clearWorkoutDraft(widget.session.userId);
      if (mounted) Navigator.pop(context);
    }
  }

  @override
  Widget build(BuildContext context) {
    final durationMins = widget.isEditingPast
        ? (int.tryParse(_manualMinutesCtrl.text.trim()) ?? 0)
        : math.max(0, (_elapsedSeconds / 60).floor());

    return PopScope(
      canPop: widget.isEditingPast,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop && !widget.isEditingPast && !_saving) {
          _confirmDiscardOrKeepDraft();
        }
      },
      child: Scaffold(
        appBar: AppBar(
          leading: IconButton(
            icon: const Icon(Icons.close),
            tooltip: 'Close workout runner',
            onPressed: _saving ? null : _confirmDiscardOrKeepDraft,
          ),
          title: Text(
            widget.isEditingPast
                ? 'Edit Workout'
                : _formatDurationClock(_elapsedSeconds),
            style: const TextStyle(fontWeight: FontWeight.w800),
          ),
          actions: [
            if (!widget.isEditingPast)
              IconButton(
                tooltip: _workout.pausedAt == null ? 'Pause workout timer' : 'Resume workout timer',
                onPressed: _saving ? null : _togglePause,
                icon: Icon(_workout.pausedAt == null ? Icons.pause : Icons.play_arrow),
              ),
            IconButton(
              key: const Key('workout-plate-calc-btn'),
              tooltip: 'Plate calculator',
              onPressed: _showPlateCalculatorSheet,
              icon: const Icon(Icons.calculate_outlined),
            ),
            Padding(
              padding: const EdgeInsets.only(right: 12),
              child: FilledButton(
                key: const Key('workout-finish-btn'),
                style: FilledButton.styleFrom(
                  backgroundColor: ForgeColors.crimsonDeep,
                  foregroundColor: ForgeColors.onAccent,
                ),
                onPressed: _saving ? null : _finishWorkout,
                child: _saving
                    ? const SizedBox(
                        width: 16,
                        height: 16,
                        child: CircularProgressIndicator(strokeWidth: 2),
                      )
                    : Text(
                        widget.isEditingPast ? 'Save' : 'Finish',
                        style: const TextStyle(fontWeight: FontWeight.w800),
                      ),
              ),
            ),
          ],
        ),
        body: SingleChildScrollView(
          padding: const EdgeInsets.fromLTRB(16, 8, 16, 28),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
            if (_workout.pausedAt != null && !widget.isEditingPast)
              const Padding(
                padding: EdgeInsets.only(bottom: 8),
                child: Text('Workout timer paused. Rest timer continues.'),
              ),
            if (_restRemainingSeconds > 0 && !widget.isEditingPast)
              Container(
                key: const Key('workout-rest-timer-banner'),
                margin: const EdgeInsets.only(bottom: 12),
                padding:
                    const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
                decoration: BoxDecoration(
                  color: ForgeColors.charcoal,
                  borderRadius: BorderRadius.circular(16),
                ),
                child: Wrap(
                  alignment: WrapAlignment.spaceBetween,
                  crossAxisAlignment: WrapCrossAlignment.center,
                  spacing: 8,
                  runSpacing: 6,
                  children: [
                    Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        const Icon(Icons.timer_outlined,
                            color: ForgeColors.crimsonGlow, size: 20),
                        const SizedBox(width: 8),
                        Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Text(
                              'Rest: ${_formatDurationClock(_restRemainingSeconds)}',
                              style: const TextStyle(
                                color: Colors.white,
                                fontWeight: FontWeight.w800,
                                fontSize: 15,
                              ),
                            ),
                            if (_restNextLabel != null)
                              Text(
                                _restNextLabel == 'Wrap up'
                                    ? 'Wrap up — final exercise'
                                    : 'Up next: $_restNextLabel',
                                key: const Key('workout-rest-next-label'),
                                style: const TextStyle(
                                  color: Colors.white70,
                                  fontSize: 12,
                                  fontWeight: FontWeight.w600,
                                ),
                              ),
                          ],
                        ),
                      ],
                    ),
                    Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        TextButton(
                          onPressed: () => _adjustRestTimer(-15),
                          child: const Text('-15s',
                              style: TextStyle(color: Colors.white70)),
                        ),
                        TextButton(
                          onPressed: () => _adjustRestTimer(15),
                          child: const Text('+15s',
                              style: TextStyle(color: ForgeColors.crimsonGlow)),
                        ),
                        TextButton(
                          onPressed: () => _adjustRestTimer(-9999),
                          child: const Text('Skip',
                              style: TextStyle(color: Colors.white)),
                        ),
                      ],
                    ),
                  ],
                ),
              ),

            Card(
              child: Padding(
                padding: const EdgeInsets.all(14),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    TextField(
                      key: const Key('workout-title-field'),
                      controller: _titleCtrl,
                      style: const TextStyle(
                        fontSize: 18,
                        fontWeight: FontWeight.w800,
                      ),
                      decoration: const InputDecoration(
                        labelText: 'Workout Title',
                        border: OutlineInputBorder(),
                        isDense: true,
                      ),
                      onChanged: (_) => _persistDraft(),
                    ),
                    const SizedBox(height: 10),
                    SizedBox(
                      height: 36,
                      child: ListView.separated(
                        scrollDirection: Axis.horizontal,
                        itemCount: WorkoutCategory.values.length,
                        separatorBuilder: (_, _) => const SizedBox(width: 6),
                        itemBuilder: (_, idx) {
                          final cat = WorkoutCategory.values[idx];
                          final selected = _workout.category == cat;
                          return ChoiceChip(
                            label: Text(cat.label),
                            selected: selected,
                            selectedColor: ForgeColors.crimsonDeep,
                            labelStyle: TextStyle(
                              fontSize: 12,
                              fontWeight: FontWeight.w700,
                              color: selected
                                  ? ForgeColors.onAccent
                                  : Theme.of(context).colorScheme.onSurface,
                            ),
                            onSelected: (_) {
                              setState(() => _workout.category = cat);
                              _persistDraft();
                            },
                          );
                        },
                      ),
                    ),
                    const SizedBox(height: 10),
                    Wrap(
                      spacing: 10,
                      runSpacing: 8,
                      crossAxisAlignment: WrapCrossAlignment.center,
                      children: [
                        ActionChip(
                          avatar: const Icon(Icons.calendar_today, size: 15),
                          label: Text(_workout.workoutDate),
                          onPressed: _pickDate,
                        ),
                        if (widget.isEditingPast)
                          SizedBox(
                            width: 130,
                            child: TextField(
                              controller: _manualMinutesCtrl,
                              keyboardType: TextInputType.number,
                              decoration: const InputDecoration(
                                labelText: 'Duration (min)',
                                isDense: true,
                                border: OutlineInputBorder(),
                              ),
                              onChanged: (_) => setState(() {}),
                            ),
                          ),
                      ],
                    ),
                    const Divider(height: 20),
                    Wrap(
                      spacing: 16,
                      runSpacing: 8,
                      children: [
                        _MiniStat(
                            label: 'Sets',
                            value: '${_workout.totalWorkingSets}'),
                        _MiniStat(
                          label: 'Volume',
                          value: WorkoutAnalytics.formatWeight(
                            _workout.totalVolumeKg,
                            widget.session.preferredUnits,
                          ),
                        ),
                        _MiniStat(
                          label: 'Est. Burn',
                          value: '${_workout.estimatedCaloriesBurned} kcal',
                        ),
                        _MiniStat(label: 'Duration', value: '$durationMins min'),
                      ],
                    ),
                  ],
                ),
              ),
            ),

            const SizedBox(height: 12),

            if (_workout.category != WorkoutCategory.rest) ...[
              if (_workout.exercises.isEmpty)
                Card(
                  child: Padding(
                    padding: const EdgeInsets.all(20),
                    child: Column(
                      children: [
                        const Icon(Icons.fitness_center,
                            size: 36, color: ForgeColors.textSecondary),
                        const SizedBox(height: 8),
                        const Text(
                          'No exercises added yet.',
                          style: TextStyle(fontWeight: FontWeight.w800),
                        ),
                        const SizedBox(height: 4),
                        const Text(
                          'Add an exercise below to log sets, weights, reps, and progressive overload.',
                          textAlign: TextAlign.center,
                          style: TextStyle(
                            fontSize: 12,
                            color: ForgeColors.textSecondary,
                          ),
                        ),
                      ],
                    ),
                  ),
                ),

              ..._workout.exercises.asMap().entries.map((entry) {
                final exIdx = entry.key;
                final ex = entry.value;
                final pr = _prMap[ex.exerciseName.trim().toLowerCase()];

                return Card(
                  margin: const EdgeInsets.only(bottom: 12),
                  child: Padding(
                    padding: const EdgeInsets.all(14),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          children: [
                            if (ex.supersetGroup != null)
                              Container(
                                margin: const EdgeInsets.only(right: 8),
                                padding: const EdgeInsets.symmetric(
                                  horizontal: 7,
                                  vertical: 3,
                                ),
                                decoration: BoxDecoration(
                                  color: ForgeColors.crimsonDeep,
                                  borderRadius: BorderRadius.circular(8),
                                ),
                                child: Text(
                                  'SS ${ex.supersetGroup}',
                                  style: const TextStyle(
                                    fontSize: 10,
                                    fontWeight: FontWeight.w800,
                                    color: ForgeColors.onAccent,
                                  ),
                                ),
                              ),
                            Expanded(
                              child: Text(
                                ex.exerciseName,
                                style: const TextStyle(
                                  fontSize: 16,
                                  fontWeight: FontWeight.w800,
                                ),
                              ),
                            ),
                            if (!widget.isEditingPast)
                              TextButton.icon(
                                onPressed: () =>
                                    _startRestTimer(ex.restSeconds, exerciseIndex: exIdx),
                                icon: const Icon(Icons.timer, size: 16),
                                label: Text('${ex.restSeconds}s'),
                              ),
                            PopupMenuButton<String>(
                              key: Key('workout-ex-menu-$exIdx'),
                              tooltip: 'Exercise options',
                              icon: const Icon(Icons.more_vert, size: 20),
                              onSelected: (value) {
                                switch (value) {
                                  case 'demo':
                                    _openExerciseDemo(ex);
                                    break;
                                  case 'formCheck':
                                    _openFormCheck(ex);
                                    break;
                                  case 'analytics':
                                    _openExerciseAnalytics(ex);
                                    break;
                                  case 'swap':
                                    _swapExercise(exIdx);
                                    break;
                                  case 'superset':
                                    _cycleSupersetGroup(exIdx);
                                    break;
                                  case 'up':
                                    _moveExercise(exIdx, -1);
                                    break;
                                  case 'down':
                                    _moveExercise(exIdx, 1);
                                    break;
                                  case 'delete':
                                    setState(() {
                                      _workout.exercises.removeAt(exIdx);
                                      _workout.recomputeMetrics();
                                    });
                                    _persistDraft();
                                    break;
                                }
                              },
                              itemBuilder: (_) => [
                                const PopupMenuItem(
                                  value: 'demo',
                                  child: Text('Demo & form cues'),
                                ),
                                if (_supportedFormExerciseFor(ex.exerciseName) != null)
                                  const PopupMenuItem(
                                    value: 'formCheck',
                                    child: Text('Form check'),
                                  ),
                                const PopupMenuItem(
                                  value: 'analytics',
                                  child: Text('Exercise analytics'),
                                ),
                                const PopupMenuItem(
                                  value: 'swap',
                                  child: Text('Swap exercise'),
                                ),
                                PopupMenuItem(
                                  value: 'superset',
                                  child: Text(
                                    ex.supersetGroup == null
                                        ? 'Tag superset (A/B/C)'
                                        : 'Cycle superset (SS ${ex.supersetGroup})',
                                  ),
                                ),
                                if (exIdx > 0)
                                  const PopupMenuItem(
                                    value: 'up',
                                    child: Text('Move up'),
                                  ),
                                if (exIdx < _workout.exercises.length - 1)
                                  const PopupMenuItem(
                                    value: 'down',
                                    child: Text('Move down'),
                                  ),
                                const PopupMenuItem(
                                  value: 'delete',
                                  child: Text(
                                    'Remove exercise',
                                    style: TextStyle(color: ForgeColors.danger),
                                  ),
                                ),
                              ],
                            ),
                          ],
                        ),
                        if (pr != null)
                          Container(
                            margin: const EdgeInsets.only(bottom: 10),
                            padding: const EdgeInsets.symmetric(
                              horizontal: 10,
                              vertical: 8,
                            ),
                            decoration: BoxDecoration(
                              color: ForgeColors.crimsonDeep.withValues(alpha: 0.14),
                              borderRadius: BorderRadius.circular(12),
                            ),
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Row(
                              children: [
                                Expanded(
                                  child: Text(
                                    'PR: ${WorkoutAnalytics.formatWeight(pr.maxWeightKg, widget.session.preferredUnits)} · '
                                    'Next: ${WorkoutAnalytics.formatWeight(pr.suggestedWeightKg, widget.session.preferredUnits)} × ${pr.suggestedReps}',
                                    style: const TextStyle(
                                      fontSize: 11,
                                      fontWeight: FontWeight.w700,
                                    ),
                                  ),
                                ),
                                TextButton(
                                  onPressed: () {
                                    setState(() {
                                      for (final s in ex.sets) {
                                        if (!s.completed) {
                                          s.weightKg = pr.suggestedWeightKg;
                                          s.reps = pr.suggestedReps;
                                        }
                                      }
                                    });
                                    _persistDraft();
                                  },
                                  child: const Text('Apply'),
                                ),
                              ],
                                ),
                                if (pr.lastSets.isNotEmpty) ...[
                                  const SizedBox(height: 4),
                                  Text(
                                    _lastSessionSummary(pr),
                                    key: Key('workout-last-session-$exIdx'),
                                    style: TextStyle(
                                      fontSize: 11,
                                      color: Theme.of(context).colorScheme.onSurfaceVariant,
                                    ),
                                  ),
                                ],
                              ],
                            ),
                          ),
                        ...ex.sets.asMap().entries.map((setEntry) {
                          final setIdx = setEntry.key;
                          final s = setEntry.value;
                          final displayW = WorkoutAnalytics.displayWeightValue(
                            s.weightKg,
                            widget.session.preferredUnits,
                          );

                          return Padding(
                            padding: const EdgeInsets.only(bottom: 8),
                            child: Row(
                              children: [
                                InkWell(
                                  onTap: () {
                                    setState(() {
                                      final next = (s.setType.index + 1) %
                                          SetType.values.length;
                                      s.setType = SetType.values[next];
                                      _workout.recomputeMetrics();
                                    });
                                    _persistDraft();
                                  },
                                  child: Container(
                                    width: 30,
                                    height: 30,
                                    alignment: Alignment.center,
                                    decoration: BoxDecoration(
                                      color: s.setType == SetType.warmup
                                          ? const Color(0xFF3F3014)
                                          : s.setType == SetType.failure
                                              ? ForgeColors.crimsonDeep
                                              : Theme.of(context)
                                                  .colorScheme
                                                  .surfaceContainerHighest,
                                      borderRadius: BorderRadius.circular(8),
                                    ),
                                    child: Text(
                                      s.setType.badge.isEmpty
                                          ? '${s.setNumber}'
                                          : s.setType.badge,
                                      style: TextStyle(
                                        fontWeight: FontWeight.w800,
                                        fontSize: 12,
                                        color: s.setType == SetType.warmup
                                            ? const Color(0xFFFDE68A)
                                            : s.setType == SetType.failure
                                                ? ForgeColors.onAccent
                                                : Theme.of(context)
                                                    .colorScheme
                                                    .onSurface,
                                      ),
                                    ),
                                  ),
                                ),
                                const SizedBox(width: 8),
                                Expanded(
                                  child: TextFormField(
                                    key: Key('set-weight-$exIdx-$setIdx'),
                                    initialValue: displayW == 0
                                        ? ''
                                        : displayW.toStringAsFixed(
                                            displayW % 1 == 0 ? 0 : 1,
                                          ),
                                    keyboardType:
                                        const TextInputType.numberWithOptions(
                                      decimal: true,
                                    ),
                                    decoration: InputDecoration(
                                      labelText: _unitSuffix,
                                      hintText: '0',
                                      isDense: true,
                                      border: const OutlineInputBorder(),
                                    ),
                                    onChanged: (v) {
                                      final parsed =
                                          double.tryParse(v.trim()) ?? 0;
                                      s.weightKg =
                                          WorkoutAnalytics.toCanonicalKg(
                                        math.max(0, parsed),
                                        widget.session.preferredUnits,
                                      );
                                      setState(() => _workout.recomputeMetrics());
                                      _persistDraft();
                                    },
                                  ),
                                ),
                                const SizedBox(width: 8),
                                Expanded(
                                  child: TextFormField(
                                    key: Key('set-reps-$exIdx-$setIdx'),
                                    initialValue:
                                        s.reps == 0 ? '' : '${s.reps}',
                                    keyboardType: TextInputType.number,
                                    decoration: const InputDecoration(
                                      labelText: 'Reps',
                                      hintText: '0',
                                      isDense: true,
                                      border: OutlineInputBorder(),
                                    ),
                                    onChanged: (v) {
                                      s.reps = math.max(
                                        0,
                                        int.tryParse(v.trim()) ?? 0,
                                      );
                                      setState(() => _workout.recomputeMetrics());
                                      _persistDraft();
                                    },
                                  ),
                                ),
                                const SizedBox(width: 6),
                                IconButton(
                                  key: Key('set-done-$exIdx-$setIdx'),
                                  tooltip: s.completed
                                      ? 'Set completed'
                                      : 'Mark set complete',
                                  icon: Icon(
                                    s.completed
                                        ? Icons.check_circle
                                        : Icons.radio_button_unchecked,
                                    color: s.completed
                                        ? ForgeColors.success
                                        : ForgeColors.textSecondary,
                                  ),
                                  onPressed: () {
                                    setState(() {
                                      s.completed = !s.completed;
                                      s.completedAt =
                                          s.completed ? DateTime.now() : null;
                                      _workout.recomputeMetrics();
                                    });
                                    if (s.completed &&
                                        s.setType != SetType.warmup) {
                                      _startRestTimer(ex.restSeconds, exerciseIndex: exIdx);
                                    } else {
                                      _persistDraft();
                                    }
                                  },
                                ),
                                if (ex.sets.length > 1)
                                  IconButton(
                                    tooltip: 'Remove set',
                                    icon: const Icon(Icons.close, size: 18),
                                    onPressed: () {
                                      setState(() {
                                        ex.sets.removeAt(setIdx);
                                        _renumberSets(ex);
                                        _workout.recomputeMetrics();
                                      });
                                      _persistDraft();
                                    },
                                  ),
                              ],
                            ),
                          );
                        }),
                        Wrap(
                          spacing: 8,
                          children: [
                            TextButton.icon(
                              onPressed: () => _addSet(ex),
                              icon: const Icon(Icons.add, size: 18),
                              label: const Text('Add Set'),
                            ),
                            TextButton.icon(
                              key: Key('workout-dup-set-$exIdx'),
                              onPressed: () => _duplicateLastSet(ex),
                              icon: const Icon(Icons.copy_all_outlined, size: 17),
                              label: const Text('Duplicate Last'),
                            ),
                          ],
                        ),
                      ],
                    ),
                  ),
                );
              }),

              SizedBox(
                width: double.infinity,
                child: OutlinedButton.icon(
                  key: const Key('workout-add-exercise-btn'),
                  onPressed: _openAddExerciseSheet,
                  icon: const Icon(Icons.add),
                  label: const Text('Add Exercise'),
                ),
              ),
              const SizedBox(height: 12),
            ],

            TextField(
              controller: _notesCtrl,
              maxLines: 2,
              decoration: const InputDecoration(
                labelText: 'Workout Notes (optional)',
                border: OutlineInputBorder(),
              ),
              onChanged: (_) => _persistDraft(),
            ),
            ],
          ),
        ),
      ),
    );
  }
}

class _MiniStat extends StatelessWidget {
  const _MiniStat({required this.label, required this.value});
  final String label;
  final String value;

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          value,
          style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 15),
        ),
        Text(
          label,
          style: const TextStyle(
            fontSize: 11,
            color: ForgeColors.textSecondary,
          ),
        ),
      ],
    );
  }
}
