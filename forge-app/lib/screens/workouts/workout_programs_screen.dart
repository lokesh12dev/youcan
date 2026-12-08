import 'dart:convert';

import 'package:flutter/material.dart';

import '../../core/storage/offline_vault.dart';
import '../../core/storage/sync_service.dart';
import '../../models/user_role.dart';
import '../../models/workout_models.dart';
import '../../services/api_client.dart';
import '../../theme/forge_theme.dart';
import 'workout_session_screen.dart';

/// Browses the curated workout programs and starts one as a real workout.
///
/// Programs live in the Learn backend (`/learn/workouts`) and carry an
/// exercises JSON list. Starting a program creates an ordinary workout draft,
/// so logging, history and personal records work exactly as they do for
/// saved routines.
class WorkoutProgramsScreen extends StatefulWidget {
  const WorkoutProgramsScreen({
    super.key,
    required this.session,
    required this.api,
    required this.vault,
    required this.sync,
    this.historicalSessions = const [],
  });

  final ForgeSession session;
  final ForgeApiClient api;
  final OfflineVault vault;
  final SyncService sync;
  final List<WorkoutSessionRecord> historicalSessions;

  @override
  State<WorkoutProgramsScreen> createState() => _WorkoutProgramsScreenState();
}

class _WorkoutProgramsScreenState extends State<WorkoutProgramsScreen> {
  List<Map<String, dynamic>> _programs = const [];
  bool _loading = true;
  String? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final rows = await widget.api.fetchLearnList('workouts');
      if (!mounted) return;
      setState(() {
        _programs = rows;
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

  List<String> _exerciseNames(Map<String, dynamic> program) {
    var raw = program['exercisesJson'];
    if (raw is String) {
      try {
        raw = jsonDecode(raw);
      } catch (_) {
        return const [];
      }
    }
    if (raw is! List) return const [];
    return raw
        .map((entry) => entry is Map
            ? (entry['exerciseName'] ?? entry['name'] ?? '').toString()
            : entry.toString())
        .map((name) => name.trim())
        .where((name) => name.isNotEmpty)
        .toList();
  }

  Future<void> _start(Map<String, dynamic> program) async {
    final existingDraft = widget.vault.loadWorkoutDraft(widget.session.userId);
    if (existingDraft != null) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Finish or discard your active workout before starting a program.'),
        ),
      );
      return;
    }
    final names = _exerciseNames(program);
    if (names.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('This program has no exercises to start.')),
      );
      return;
    }
    final plan = WorkoutPlanRecord(
      id: 'local-program-${program['id']}',
      name: (program['title'] ?? 'Program workout').toString(),
      splitType: 'FULL_BODY',
      scheduledWeekdays: const [],
      exercises: [
        for (final name in names) WorkoutPlanExerciseItem(exerciseName: name),
      ],
    );
    final draft = plan.startSession(
      clientId: widget.sync.generateClientId('workout'),
      date: WorkoutAnalytics.formatDateKey(DateTime.now()),
      history: widget.historicalSessions,
    );
    await Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => WorkoutSessionScreen(
          session: widget.session,
          api: widget.api,
          vault: widget.vault,
          sync: widget.sync,
          historicalSessions: widget.historicalSessions,
          initialWorkout: draft,
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    return Scaffold(
      appBar: AppBar(title: const Text('Workout programs')),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : _error != null && _programs.isEmpty
              ? Center(
                  child: Padding(
                    padding: const EdgeInsets.all(24),
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Text(_error!, textAlign: TextAlign.center),
                        const SizedBox(height: 12),
                        OutlinedButton(onPressed: _load, child: const Text('Retry')),
                      ],
                    ),
                  ),
                )
              : _programs.isEmpty
                  ? const Center(child: Text('No workout programs are available yet.'))
                  : ListView.separated(
                      padding: const EdgeInsets.all(20),
                      itemCount: _programs.length,
                      separatorBuilder: (_, _) => const SizedBox(height: 14),
                      itemBuilder: (context, index) {
                        final program = _programs[index];
                        final names = _exerciseNames(program);
                        final chips = [
                          program['level'],
                          program['goal'],
                          program['location'],
                          if ((program['daysPerWeek'] as num?) != null)
                            '${program['daysPerWeek']} days/week',
                        ]
                            .whereType<Object>()
                            .map((value) => value.toString())
                            .where((value) => value.trim().isNotEmpty)
                            .toList();
                        return Card(
                          child: Padding(
                            padding: const EdgeInsets.all(16),
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  (program['title'] ?? 'Program').toString(),
                                  style: TextStyle(
                                    fontSize: 17,
                                    fontWeight: FontWeight.w800,
                                    color: cs.onSurface,
                                  ),
                                ),
                                const SizedBox(height: 6),
                                Text(
                                  (program['summary'] ?? '').toString(),
                                  style: TextStyle(fontSize: 13, color: cs.onSurfaceVariant),
                                ),
                                if (chips.isNotEmpty) ...[
                                  const SizedBox(height: 10),
                                  Wrap(
                                    spacing: 6,
                                    runSpacing: 6,
                                    children: [
                                      for (final chip in chips)
                                        Chip(
                                          label: Text(chip, style: const TextStyle(fontSize: 11)),
                                          visualDensity: VisualDensity.compact,
                                        ),
                                    ],
                                  ),
                                ],
                                if (names.isNotEmpty) ...[
                                  const SizedBox(height: 10),
                                  Text(
                                    names.join(' · '),
                                    style: TextStyle(fontSize: 12, color: cs.onSurfaceVariant),
                                  ),
                                ],
                                const SizedBox(height: 12),
                                SizedBox(
                                  width: double.infinity,
                                  child: FilledButton.icon(
                                    style: FilledButton.styleFrom(
                                      backgroundColor: ForgeColors.crimsonDeep,
                                      foregroundColor: ForgeColors.onAccent,
                                    ),
                                    onPressed: () => _start(program),
                                    icon: const Icon(Icons.play_arrow),
                                    label: const Text('Start program workout'),
                                  ),
                                ),
                              ],
                            ),
                          ),
                        );
                      },
                    ),
    );
  }
}
