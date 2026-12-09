import 'package:flutter/material.dart';

import '../../core/storage/offline_vault.dart';
import '../../core/storage/sync_service.dart';
import '../../models/user_role.dart';
import '../../models/workout_models.dart';
import '../../services/api_client.dart';
import '../../visual/widgets/forge_components.dart';
import '../../visual/widgets/forge_scaffold.dart';
import '../ai_coach/ai_form_coach_screen.dart';
import '../exercises/exercises_tab.dart';
import '../../visual/screens/muscle_explorer_screen.dart';
import 'workout_history_screen.dart';
import 'workout_plans_screen.dart';
import 'workout_programs_screen.dart';
import 'workout_preview_sheet.dart';
import 'workout_session_screen.dart';
import 'freestyle_workout_builder_screen.dart';

class TrainScreen extends StatefulWidget {
  const TrainScreen({
    super.key,
    required this.session,
    required this.api,
    required this.vault,
    required this.sync,
  });

  final ForgeSession session;
  final ForgeApiClient api;
  final OfflineVault vault;
  final SyncService sync;

  @override
  State<TrainScreen> createState() => _TrainScreenState();
}

class _TrainScreenState extends State<TrainScreen> {
  String? _refreshError;
  bool _opening = false;
  bool _refreshing = false;

  String get _userId => widget.session.userId;

  Future<void> _refresh() async {
    if (_refreshing) return;
    setState(() => _refreshing = true);
    try {
      final plans = await widget.sync.refreshPlans(_userId);
      final history = await widget.sync.refreshWorkouts(_userId);
      if (mounted) setState(() => _refreshError = plans.error ?? history.error);
    } on ApiException catch (error) {
      if (mounted) setState(() => _refreshError = error.message);
    } finally {
      if (mounted) setState(() => _refreshing = false);
    }
  }

  Future<void> _open(Widget page) async {
    if (_opening) return;
    setState(() => _opening = true);
    try {
      await Navigator.of(context).push(MaterialPageRoute(builder: (_) => page));
    } finally {
      if (mounted) setState(() => _opening = false);
    }
  }

  void _workout(List<WorkoutSessionRecord> workouts, {WorkoutPlanRecord? plan}) {
    final saved = widget.vault.loadWorkoutDraft(_userId);
    final draft = saved != null
        ? WorkoutSessionRecord.fromJson(saved)
        : plan?.startSession(
            clientId: widget.sync.generateClientId('workout'),
            date: WorkoutAnalytics.formatDateKey(DateTime.now()),
            history: workouts,
          );
    _open(WorkoutSessionScreen(
      session: widget.session,
      api: widget.api,
      vault: widget.vault,
      sync: widget.sync,
      historicalSessions: workouts,
      initialWorkout: draft,
    ));
  }

  Future<void> _previewPlan(WorkoutPlanRecord plan) async {
    if (_opening) return;
    final workouts = widget.sync.loadCachedWorkouts(_userId);
    final action = await showWorkoutPreview(
      context: context,
      plan: plan,
      history: workouts,
    );
    if (!mounted || action != WorkoutPreviewAction.start) return;
    _workout(workouts, plan: plan);
  }

  Future<void> _quickStart(WorkoutPlanRecord template) async {
    if (_opening) return;
    if (widget.vault.loadWorkoutDraft(_userId) != null) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Finish or discard the active workout before starting another.'),
        ),
      );
      return;
    }
    final workouts = widget.sync.loadCachedWorkouts(_userId);
    final action = await showWorkoutPreview(
      context: context,
      plan: template,
      history: workouts,
      allowSaveTemplate: true,
    );
    if (!mounted || action == null) return;
    final saved = await widget.sync.savePlanOfflineFirst(_userId, template);
    if (!mounted) return;
    if (action == WorkoutPreviewAction.saveTemplate) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('${saved.name} saved to your routines.')),
      );
      return;
    }
    await _refresh();
    if (!mounted) return;
    _workout(workouts, plan: saved);
  }

  void _exercises({
    String section = 'All',
    bool warmup = false,
    bool cooldown = false,
  }) {
    final title = warmup
        ? 'Warm-up'
        : cooldown
            ? 'Recovery'
            : section == 'All'
                ? 'Exercise library'
                : 'Mobility';
    _open(Scaffold(
      appBar: AppBar(title: Text(title)),
      body: ExercisesTab(
        api: widget.api,
        vault: widget.vault,
        sync: widget.sync,
        session: widget.session,
        initialSection: section,
        warmup: warmup,
        cooldown: cooldown,
      ),
    ));
  }

  @override
  Widget build(BuildContext context) {
    final now = DateTime.now();
    final today = WorkoutAnalytics.formatDateKey(now);
    final workouts = widget.sync.loadCachedWorkouts(_userId);
    final completed = workouts.where(
      (row) => row.workoutDate == today && row.status == WorkoutStatus.completed,
    ).toList();
    final plans = widget.sync.loadCachedPlans(_userId)
        .where((plan) => plan.scheduledWeekdays.contains(now.weekday)).toList();
    final rawDraft = widget.vault.loadWorkoutDraft(_userId);
    final draft = rawDraft == null ? null : WorkoutSessionRecord.fromJson(rawDraft);
    return ForgeScaffold(
      title: 'Train',
      subtitle: MaterialLocalizations.of(context).formatFullDate(now),
      body: RefreshIndicator(
        onRefresh: _refresh,
        child: ListView(
          physics: const AlwaysScrollableScrollPhysics(),
          padding: const EdgeInsets.fromLTRB(20, 4, 20, 24),
          children: [
            if (_refreshError != null) ForgeErrorNotice(message: _refreshError!, onRetry: _refresh),
            const ForgeSectionHeader('Today'),
            if (draft != null)
              ForgeCard(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(draft.title, style: Theme.of(context).textTheme.titleLarge),
                    const SizedBox(height: 4),
                    Text('${draft.exercises.length} exercises · ${draft.workoutDate}'),
                    const SizedBox(height: 12),
                    FilledButton.icon(
                      onPressed: _opening ? null : () => _workout(workouts),
                      icon: const Icon(Icons.play_arrow),
                      label: const Text('Continue active workout'),
                    ),
                  ],
                ),
              )
            else ...[
              if (plans.isEmpty && completed.isEmpty)
                const Padding(
                  padding: EdgeInsets.only(bottom: 8),
                  child: Text('No workout is scheduled for today. Start a freestyle session or choose a saved routine.'),
                ),
              for (final plan in plans)
                ListTile(
                  contentPadding: EdgeInsets.zero,
                  title: Text(plan.name),
                  subtitle: Text(completed.any((row) => row.planId == plan.id)
                      ? 'Completed today' : '${plan.exercises.length} exercises · scheduled'),
                  trailing: const Icon(Icons.play_circle_outline),
                  onTap: _opening ? null : () => _previewPlan(plan),
                ),
              for (final row in completed.where((row) => !plans.any((plan) => plan.id == row.planId)))
                ListTile(
                  contentPadding: EdgeInsets.zero,
                  leading: const Icon(Icons.check_circle_outline),
                  title: Text(row.title),
                  subtitle: const Text('Completed today'),
                ),
              Align(
                alignment: Alignment.centerLeft,
                child: FilledButton.icon(
                  onPressed: _opening
                      ? null
                      : () => _open(FreestyleWorkoutBuilderScreen(
                          session: widget.session,
                          api: widget.api,
                          vault: widget.vault,
                          sync: widget.sync,
                          historicalSessions: workouts,
                        )),
                  icon: const Icon(Icons.add),
                  label: const Text('Start freestyle workout'),
                ),
              ),
            ],
            const SizedBox(height: 20),
            const ForgeSectionHeader('Quick start'),
            SizedBox(
              height: 132,
              child: ListView.separated(
                scrollDirection: Axis.horizontal,
                itemCount: StarterWorkoutTemplates.buildOptInTemplates().length,
                separatorBuilder: (_, _) => const SizedBox(width: 10),
                itemBuilder: (context, index) {
                  final template = StarterWorkoutTemplates.buildOptInTemplates()[index];
                  final totalSets = template.exercises
                      .fold<int>(0, (sum, e) => sum + e.targetSets);
                  return SizedBox(
                    width: 220,
                    child: ForgeCard(
                      child: InkWell(
                        key: Key('quick-start-${template.id}'),
                        onTap: _opening ? null : () => _quickStart(template),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          mainAxisAlignment: MainAxisAlignment.center,
                          children: [
                            Text(
                              template.name,
                              maxLines: 2,
                              overflow: TextOverflow.ellipsis,
                              style: Theme.of(context).textTheme.titleSmall,
                            ),
                            const SizedBox(height: 4),
                            Text(
                              '${template.exercises.length} exercises · $totalSets sets',
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                            ),
                            const SizedBox(height: 4),
                            const Row(
                              children: [
                                Icon(Icons.play_circle_outline, size: 16),
                                SizedBox(width: 4),
                                Flexible(
                                  child: Text(
                                    'Preview & start',
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                  ),
                                ),
                              ],
                            ),
                          ],
                        ),
                      ),
                    ),
                  );
                },
              ),
            ),
            const SizedBox(height: 20),
            const ForgeSectionHeader('Workouts'),
            ListTile(
              leading: const Icon(Icons.playlist_add_check),
              title: const Text('Saved routines and programs'),
              subtitle: const Text('Create, edit or start a routine'),
              trailing: const Icon(Icons.chevron_right),
              onTap: _opening ? null : () => _open(WorkoutPlansScreen(
                session: widget.session,
                api: widget.api,
                vault: widget.vault,
                sync: widget.sync,
                historicalSessions: workouts,
              )),
            ),
            ListTile(
              leading: const Icon(Icons.auto_awesome_motion),
              title: const Text('Workout programs'),
              subtitle: const Text('Curated multi-day plans from the Learn library'),
              trailing: const Icon(Icons.chevron_right),
              onTap: _opening ? null : () => _open(WorkoutProgramsScreen(
                session: widget.session,
                api: widget.api,
                vault: widget.vault,
                sync: widget.sync,
                historicalSessions: workouts,
              )),
            ),
            ListTile(
              leading: const Icon(Icons.history),
              title: const Text('History and personal records'),
              subtitle: const Text('Review and repeat previous sessions'),
              trailing: const Icon(Icons.chevron_right),
              onTap: _opening ? null : () => _open(WorkoutHistoryScreen(
                session: widget.session,
                api: widget.api,
                vault: widget.vault,
                sync: widget.sync,
                initialSessions: workouts,
              )),
            ),
            const SizedBox(height: 16),
            const ForgeSectionHeader('Movement'),
            ListTile(
              leading: const Icon(Icons.fitness_center),
              title: const Text('Exercise library'),
              subtitle: const Text('Search exercises, muscles and equipment'),
              trailing: const Icon(Icons.chevron_right),
              onTap: _opening ? null : _exercises,
            ),
            ListTile(
              leading: const Icon(Icons.accessibility_new),
              title: const Text('Mobility'),
              subtitle: const Text('Browse mobility movements'),
              trailing: const Icon(Icons.chevron_right),
              onTap: _opening ? null : () => _exercises(section: '08 Mobility'),
            ),
            ListTile(
              leading: const Icon(Icons.science_outlined),
              title: const Text('Muscle Explorer'),
              subtitle: const Text('Interactive anatomy map — tap muscles to discover exercises'),
              trailing: const Icon(Icons.chevron_right),
              onTap: _opening
                  ? null
                  : () => _open(MuscleExplorerScreen(api: widget.api, vault: widget.vault)),
            ),
            ListTile(
              leading: const Icon(Icons.videocam_outlined),
              title: const Text('Form Coach'),
              subtitle: const Text('Record a set and review technique cues'),
              trailing: const Icon(Icons.chevron_right),
              onTap: _opening
                  ? null
                  : () => _open(AiFormCoachScreen(api: widget.api)),
            ),
            ListTile(
              leading: const Icon(Icons.self_improvement),
              title: const Text('Warm-up'),
              subtitle: const Text('Activation and mobility drills before training'),
              trailing: const Icon(Icons.chevron_right),
              onTap: _opening ? null : () => _exercises(warmup: true),
            ),
            ListTile(
              leading: const Icon(Icons.spa_outlined),
              title: const Text('Recovery'),
              subtitle: const Text('Cool-down, stretching and recovery movements'),
              trailing: const Icon(Icons.chevron_right),
              onTap: _opening ? null : () => _exercises(cooldown: true),
            ),
          ],
        ),
      ),
    );
  }
}
