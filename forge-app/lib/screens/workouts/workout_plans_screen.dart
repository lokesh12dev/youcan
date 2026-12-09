import 'package:flutter/material.dart';
import '../../core/storage/offline_vault.dart';
import '../../core/storage/sync_service.dart';
import '../../models/user_role.dart';
import '../../models/workout_models.dart';
import '../../services/api_client.dart';
import '../../theme/forge_theme.dart';
import '../exercises/exercises_tab.dart';
import 'workout_preview_sheet.dart';
import 'workout_session_screen.dart';

class WorkoutPlansScreen extends StatefulWidget {
  const WorkoutPlansScreen({
    super.key,
    required this.session,
    required this.api,
    required this.vault,
    required this.sync,
    required this.historicalSessions,
  });

  final ForgeSession session;
  final ForgeApiClient api;
  final OfflineVault vault;
  final SyncService sync;
  final List<WorkoutSessionRecord> historicalSessions;

  @override
  State<WorkoutPlansScreen> createState() => _WorkoutPlansScreenState();
}

class _WorkoutPlansScreenState extends State<WorkoutPlansScreen> {
  List<WorkoutPlanRecord> _plans = [];
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _loadPlans();
  }

  Future<void> _loadPlans() async {
    setState(() => _loading = true);
    try {
      final res = await widget.sync.refreshPlans(widget.session.userId);
      if (!mounted) return;
      setState(() {
        _plans = res.plans;
        _loading = false;
      });
    } on UnauthorizedException {
      // Handled globally
    }
  }

  Future<({String name, String id})?> _chooseExercise() =>
      Navigator.of(context).push<({String name, String id})>(MaterialPageRoute(
        builder: (_) => Scaffold(
          appBar: AppBar(title: const Text('Select exercise')),
          body: ExercisesTab(api: widget.api, vault: widget.vault, selectionMode: true),
        ),
      ));

  Future<void> _openPlanEditor({WorkoutPlanRecord? existing, WorkoutPlanRecord? duplicate}) async {
    final source = existing ?? duplicate;
    final nameCtrl = TextEditingController(text: existing?.name ??
        (duplicate == null ? '' : '${duplicate.name} (copy)'));
    final notesCtrl = TextEditingController(text: source?.notes ?? '');
    var split = source?.splitType ?? 'CUSTOM';
    final selectedDays = Set<int>.from(source?.scheduledWeekdays ?? const []);
    final exercises = source?.exercises.map((e) => e.copy()).toList() ?? <WorkoutPlanExerciseItem>[];
    final clientId = existing?.clientId ?? widget.sync.generateClientId('plan');
    var saving = false;
    String? error;

    final exInputCtrl = TextEditingController();
    final saved = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      backgroundColor: ForgeColors.surface,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
      ),
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setSheetState) => DraggableScrollableSheet(
          expand: false,
          initialChildSize: 0.85,
          maxChildSize: 0.94,
          builder: (_, scrollCtrl) => Padding(
            padding: EdgeInsets.fromLTRB(
              18,
              16,
              18,
              MediaQuery.of(ctx).viewInsets.bottom + 16,
            ),
            child: ListView(
              controller: scrollCtrl,
              children: [
                Text(
                  existing == null ? 'Create Workout Plan' : 'Edit Workout Plan',
                  style: const TextStyle(
                    fontSize: 20,
                    fontWeight: FontWeight.w800,
                  ),
                ),
                const SizedBox(height: 12),
                TextField(
                  key: const Key('plan-name-field'),
                  controller: nameCtrl,
                  maxLength: 120,
                  decoration: const InputDecoration(
                    labelText: 'Plan Name (e.g. Upper Push)',
                    border: OutlineInputBorder(),
                  ),
                ),
                TextField(
                  controller: notesCtrl,
                  maxLength: 1000,
                  decoration: const InputDecoration(labelText: 'Routine notes'),
                ),
                const SizedBox(height: 10),
                Wrap(
                  spacing: 6,
                  runSpacing: 6,
                  children: ['PUSH', 'PULL', 'LEGS', 'FULL_BODY', 'CARDIO', 'CUSTOM']
                      .map(
                        (s) => ChoiceChip(
                          label: Text(
                            s.replaceAll('_', ' '),
                            style: TextStyle(
                              fontWeight: FontWeight.w700,
                              color: split == s
                                  ? ForgeColors.onAccent
                                  : ForgeColors.charcoal,
                            ),
                          ),
                          selected: split == s,
                          selectedColor: ForgeColors.lime,
                          onSelected: (_) => setSheetState(() => split = s),
                        ),
                      )
                      .toList(),
                ),
                const SizedBox(height: 10),
                const Text(
                  'Scheduled Days',
                  style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700),
                ),
                const SizedBox(height: 6),
                Wrap(
                  spacing: 6,
                  children: [
                    for (final entry in const [
                      (1, 'Mon'),
                      (2, 'Tue'),
                      (3, 'Wed'),
                      (4, 'Thu'),
                      (5, 'Fri'),
                      (6, 'Sat'),
                      (7, 'Sun'),
                    ])
                      FilterChip(
                        label: Text(entry.$2),
                        selected: selectedDays.contains(entry.$1),
                        selectedColor: ForgeColors.limeSoft,
                        onSelected: (v) {
                          setSheetState(() {
                            if (v) {
                              selectedDays.add(entry.$1);
                            } else {
                              selectedDays.remove(entry.$1);
                            }
                          });
                        },
                      ),
                  ],
                ),
                const Divider(height: 22),
                const Text(
                  'Plan Exercises',
                  style: TextStyle(fontWeight: FontWeight.w800, fontSize: 15),
                ),
                const SizedBox(height: 8),
                ReorderableListView.builder(
                  shrinkWrap: true,
                  physics: const NeverScrollableScrollPhysics(),
                  buildDefaultDragHandles: false,
                  itemCount: exercises.length,
                  onReorderItem: (oldIndex, newIndex) {
                    setSheetState(
                      () => reorderPlanExercises(exercises, oldIndex, newIndex),
                    );
                  },
                  itemBuilder: (ctx, i) {
                    final ex = exercises[i];
                    return ListTile(
                      key: ObjectKey(ex),
                      leading: ReorderableDragStartListener(
                        index: i,
                        child: const Icon(Icons.drag_handle, size: 20),
                      ),
                    dense: true,
                    contentPadding: EdgeInsets.zero,
                    title: Text(
                      ex.exerciseName,
                      style: const TextStyle(fontWeight: FontWeight.w700),
                    ),
                    subtitle: Text(
                      '${ex.targetSets} sets × ${ex.repRangeLabel} reps · ${ex.restSeconds}s rest'
                      '${ex.tempo == null ? '' : ' · tempo ${ex.tempo}'}'
                      '${ex.targetRpe == null ? '' : ' · RPE ${ex.targetRpe}'}'
                      '${ex.targetRir == null ? '' : ' · RIR ${ex.targetRir}'}'
                      '${ex.supersetGroup != null ? ' · SS ${ex.supersetGroup}' : ''}',
                    ),
                    onTap: saving ? null : () async {
                      final updated = await showDialog<WorkoutPlanExerciseItem>(
                        context: ctx,
                        builder: (_) => _ExercisePrescriptionDialog(exercise: ex),
                      );
                      if (ctx.mounted && updated != null) setSheetState(() => exercises[i] = updated);
                    },
                    trailing: PopupMenuButton<String>(
                      tooltip: 'Options for ${ex.exerciseName}',
                      enabled: !saving,
                      onSelected: (action) async {
                        if (action == 'replace') {
                          final pick = await _chooseExercise();
                          if (pick != null && ctx.mounted) {
                            setSheetState(() {
                              ex.exerciseName = pick.name;
                              ex.exerciseId = pick.id;
                            });
                          }
                          return;
                        }
                        if (action == 'superset') {
                          setSheetState(() {
                            ex.supersetGroup = switch (ex.supersetGroup) {
                              null => 'A',
                              'A' => 'B',
                              'B' => 'C',
                              _ => null,
                            };
                          });
                          return;
                        }
                        setSheetState(() {
                          exercises.removeAt(i);
                          if (action == 'up') exercises.insert(i - 1, ex);
                          if (action == 'down') exercises.insert(i + 1, ex);
                        });
                      },
                      itemBuilder: (_) => [
                        const PopupMenuItem(value: 'replace', child: Text('Replace exercise')),
                        PopupMenuItem(
                          value: 'superset',
                          child: Text(
                            ex.supersetGroup == null
                                ? 'Tag superset (A/B/C)'
                                : 'Superset SS ${ex.supersetGroup} — tap to cycle',
                          ),
                        ),
                        if (i > 0) const PopupMenuItem(value: 'up', child: Text('Move up')),
                        if (i < exercises.length - 1) const PopupMenuItem(value: 'down', child: Text('Move down')),
                        const PopupMenuItem(value: 'remove', child: Text('Remove')),
                      ],
                    ),
                    );
                  },
                ),
                OutlinedButton.icon(
                  onPressed: saving || exercises.length >= 40 ? null : () async {
                    final pick = await _chooseExercise();
                    if (pick != null && ctx.mounted) {
                      setSheetState(() {
                        exercises.add(WorkoutPlanExerciseItem(exerciseId: pick.id, exerciseName: pick.name));
                      });
                    }
                  },
                  icon: const Icon(Icons.search),
                  label: const Text('Browse exercise library'),
                ),
                Row(
                  children: [
                    Expanded(
                      child: TextField(
                        controller: exInputCtrl,
                        maxLength: 160,
                        decoration: const InputDecoration(
                          hintText: 'Custom exercise name',
                          counterText: '',
                          isDense: true,
                          border: OutlineInputBorder(),
                        ),
                      ),
                    ),
                    const SizedBox(width: 8),
                    FilledButton(
                      style: FilledButton.styleFrom(
                        backgroundColor: ForgeColors.surfaceMuted,
                        foregroundColor: ForgeColors.charcoal,
                      ),
                       onPressed: saving || exercises.length >= 40 ? null : () {
                        final txt = exInputCtrl.text.trim();
                        if (txt.isEmpty) return;
                        setSheetState(() {
                          exercises.add(
                            WorkoutPlanExerciseItem(
                              exerciseName: txt,
                              targetSets: 3,
                              targetReps: 10,
                              restSeconds: 90,
                            ),
                          );
                          exInputCtrl.clear();
                        });
                      },
                      child: const Text('Add'),
                    ),
                  ],
                ),
                const SizedBox(height: 16),
                if (error != null) Text(error!, style: TextStyle(color: Theme.of(ctx).colorScheme.error)),
                SizedBox(
                  width: double.infinity,
                  child: FilledButton(
                    key: const Key('plan-save-btn'),
                    style: FilledButton.styleFrom(
                      backgroundColor: ForgeColors.charcoal,
                      foregroundColor: Colors.white,
                    ),
                     onPressed: saving ? null : () async {
                       if (nameCtrl.text.trim().isEmpty || exercises.isEmpty) {
                         setSheetState(() => error = 'Name the routine and add at least one exercise.');
                         return;
                       }
                       final plan = WorkoutPlanRecord(
                         id: existing?.id ?? clientId,
                         clientId: clientId,
                         name: nameCtrl.text.trim(),
                         splitType: split,
                         scheduledWeekdays: selectedDays.toList()..sort(),
                         exercises: exercises,
                         notes: notesCtrl.text.trim(),
                         syncStatus: 'pending',
                       );
                       setSheetState(() {
                         saving = true;
                         error = null;
                       });
                       try {
                         await widget.sync.savePlanOfflineFirst(widget.session.userId, plan);
                         if (ctx.mounted) {
                           Navigator.pop(ctx, true);
                         }
                       } on ApiException catch (failure) {
                         if (ctx.mounted) {
                           setSheetState(() {
                             saving = false;
                             error = failure.message;
                           });
                         }
                       } catch (_) {
                         if (ctx.mounted) {
                           setSheetState(() {
                             saving = false;
                             error = 'Could not save this routine. Try again.';
                           });
                         }
                       }
                     },
                     child: Text(saving ? 'Saving…' : 'Save Plan'),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );

    if (saved == true && mounted) await _loadPlans();
  }

  Future<void> _previewThenStart(WorkoutPlanRecord plan) async {
    final action = await showWorkoutPreview(
      context: context,
      plan: plan,
      history: widget.historicalSessions,
    );
    if (!mounted || action != WorkoutPreviewAction.start) return;
    await _startWorkoutFromPlan(plan);
  }

  Future<void> _previewTemplate(WorkoutPlanRecord template) async {
    final action = await showWorkoutPreview(
      context: context,
      plan: template,
      history: widget.historicalSessions,
      allowSaveTemplate: true,
    );
    if (!mounted || action == null) return;
    final saved = await _saveTemplate(template);
    if (!mounted || action != WorkoutPreviewAction.start) return;
    await _startWorkoutFromPlan(saved);
  }

  Future<void> _startWorkoutFromPlan(WorkoutPlanRecord plan) async {
    if (widget.vault.loadWorkoutDraft(widget.session.userId) != null) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Finish or discard the active workout before starting another.')),
      );
      return;
    }
    final draft = plan.startSession(
      clientId: widget.sync.generateClientId('workout'),
      date: WorkoutAnalytics.formatDateKey(DateTime.now()),
      history: widget.historicalSessions,
    );

    final result = await Navigator.push<WorkoutSessionRecord?>(
      context,
      MaterialPageRoute(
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
    if (result != null && mounted) {
      Navigator.pop(context, result);
    }
  }

  Future<WorkoutPlanRecord> _saveTemplate(WorkoutPlanRecord template) async {
    final saved =
        await widget.sync.savePlanOfflineFirst(widget.session.userId, template);
    await _loadPlans();
    return saved;
  }

  @override
  Widget build(BuildContext context) {
    final templates = StarterWorkoutTemplates.buildOptInTemplates();
    const weekdayLabels = ['', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

    return Scaffold(
      appBar: AppBar(
        title: const Text('Workout Plans'),
        actions: [
          Padding(
            padding: const EdgeInsets.only(right: 12),
            child: FilledButton.icon(
              key: const Key('plans-create-btn'),
              style: FilledButton.styleFrom(
                backgroundColor: ForgeColors.lime,
                foregroundColor: ForgeColors.onAccent,
              ),
              onPressed: () => _openPlanEditor(),
              icon: const Icon(Icons.add, size: 18),
              label: const Text('New Plan'),
            ),
          ),
        ],
      ),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : ListView(
              padding: const EdgeInsets.fromLTRB(16, 8, 16, 28),
              children: [
                if (_plans.isEmpty)
                  Card(
                    child: Padding(
                      padding: const EdgeInsets.all(16),
                      child: const Text(
                        'No custom workout plans yet. Create your own plan or adopt a starter template below.',
                        style: TextStyle(color: ForgeColors.textSecondary),
                      ),
                    ),
                  )
                else
                  ..._plans.map((p) {
                    final daysLabel = p.scheduledWeekdays
                        .map((d) => weekdayLabels[d])
                        .join(' · ');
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
                              crossAxisAlignment: WrapCrossAlignment.center,
                              children: [
                                Text(
                                  p.name,
                                  style: const TextStyle(
                                    fontSize: 16,
                                    fontWeight: FontWeight.w800,
                                  ),
                                ),
                                Chip(
                                  label: Text(
                                    p.splitType.replaceAll('_', ' '),
                                    style: const TextStyle(fontSize: 11),
                                  ),
                                  backgroundColor: ForgeColors.limeSoft,
                                  visualDensity: VisualDensity.compact,
                                ),
                              ],
                            ),
                            if (daysLabel.isNotEmpty)
                              Text(
                                'Schedule: $daysLabel',
                                style: const TextStyle(
                                  fontSize: 12,
                                  color: ForgeColors.textSecondary,
                                ),
                              ),
                            const SizedBox(height: 6),
                            ...p.exercises.map(
                              (e) => Text(
                                '• ${e.exerciseName} — ${e.targetSets}×${e.targetReps}',
                                style: const TextStyle(fontSize: 13),
                              ),
                            ),
                            const SizedBox(height: 10),
                            Wrap(
                              spacing: 8,
                              runSpacing: 6,
                              children: [
                                FilledButton.icon(
                                  style: FilledButton.styleFrom(
                                    backgroundColor: ForgeColors.charcoal,
                                    foregroundColor: Colors.white,
                                  ),
                                  onPressed: () => _previewThenStart(p),
                                  icon: const Icon(Icons.play_arrow, size: 18),
                                  label: const Text('Start Workout'),
                                ),
                                 OutlinedButton(
                                  onPressed: () => _openPlanEditor(existing: p),
                                   child: const Text('Edit'),
                                 ),
                                 OutlinedButton(
                                   onPressed: () => _openPlanEditor(duplicate: p),
                                   child: const Text('Duplicate'),
                                 ),
                                IconButton(
                                  tooltip: 'Delete plan',
                                  icon: const Icon(Icons.delete_outline),
                                  onPressed: () async {
                                    await widget.sync.deletePlanOfflineFirst(
                                      widget.session.userId,
                                      p,
                                    );
                                    await _loadPlans();
                                  },
                                ),
                              ],
                            ),
                          ],
                        ),
                      ),
                    );
                  }),

                const SizedBox(height: 16),
                const Text(
                  'Starter Split Templates (Tap to Add)',
                  style: TextStyle(fontSize: 15, fontWeight: FontWeight.w800),
                ),
                const SizedBox(height: 8),
                ...templates.map(
                  (tpl) => Card(
                    margin: const EdgeInsets.only(bottom: 10),
                    child: ListTile(
                      onTap: () => _previewTemplate(tpl),
                      title: Text(
                        tpl.name,
                        style: const TextStyle(fontWeight: FontWeight.w700),
                      ),
                      subtitle: Text(
                        tpl.exercises.map((e) => e.exerciseName).join(', '),
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(fontSize: 12),
                      ),
                      trailing: OutlinedButton(
                        onPressed: () => _saveTemplate(tpl),
                        child: const Text('Add'),
                      ),
                    ),
                  ),
                ),
              ],
            ),
    );
  }
}

class _ExercisePrescriptionDialog extends StatefulWidget {
  const _ExercisePrescriptionDialog({required this.exercise});

  final WorkoutPlanExerciseItem exercise;

  @override
  State<_ExercisePrescriptionDialog> createState() => _ExercisePrescriptionDialogState();
}

class _ExercisePrescriptionDialogState extends State<_ExercisePrescriptionDialog> {
  final _form = GlobalKey<FormState>();
  late final _sets = TextEditingController(text: '${widget.exercise.targetSets}');
  late final _reps = TextEditingController(text: '${widget.exercise.targetReps}');
  late final _repsMax = TextEditingController(
    text: widget.exercise.targetRepsMax == null ? '' : '${widget.exercise.targetRepsMax}',
  );
  late final _tempo = TextEditingController(text: widget.exercise.tempo ?? '');
  late final _rpe = TextEditingController(
    text: widget.exercise.targetRpe == null ? '' : '${widget.exercise.targetRpe}',
  );
  late final _rir = TextEditingController(
    text: widget.exercise.targetRir == null ? '' : '${widget.exercise.targetRir}',
  );
  late final _rest = TextEditingController(text: '${widget.exercise.restSeconds}');
  late final _notes = TextEditingController(text: widget.exercise.notes);

  @override
  void dispose() {
    _sets.dispose();
    _reps.dispose();
    _repsMax.dispose();
    _tempo.dispose();
    _rpe.dispose();
    _rir.dispose();
    _rest.dispose();
    _notes.dispose();
    super.dispose();
  }

  Widget _number(String label, TextEditingController controller, int min, int max) =>
      TextFormField(
        controller: controller,
        decoration: InputDecoration(labelText: label),
        keyboardType: TextInputType.number,
        validator: (value) {
          final number = int.tryParse(value?.trim() ?? '');
          return number == null || number < min || number > max ? 'Enter $min–$max' : null;
        },
      );

  Widget _optionalNumber(
    String label,
    TextEditingController controller,
    num min,
    num max, {
    bool decimal = false,
  }) =>
      TextFormField(
        controller: controller,
        decoration: InputDecoration(labelText: label),
        keyboardType: TextInputType.numberWithOptions(decimal: decimal),
        validator: (value) {
          final text = value?.trim() ?? '';
          if (text.isEmpty) return null;
          final number = decimal ? double.tryParse(text) : int.tryParse(text);
          return number == null || number < min || number > max
              ? 'Leave empty or enter $min–$max'
              : null;
        },
      );

  @override
  Widget build(BuildContext context) => AlertDialog(
    title: Text(widget.exercise.exerciseName),
    scrollable: true,
    content: Form(
      key: _form,
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          _number('Sets', _sets, 1, 20),
          Row(
            children: [
              Expanded(child: _number('Reps min', _reps, 1, 200)),
              const SizedBox(width: 8),
              Expanded(child: _optionalNumber('Reps max', _repsMax, 1, 200)),
            ],
          ),
          Row(
            children: [
              Expanded(child: _optionalNumber('RPE (1–10)', _rpe, 1, 10, decimal: true)),
              const SizedBox(width: 8),
              Expanded(child: _optionalNumber('RIR (0–10)', _rir, 0, 10)),
            ],
          ),
          TextFormField(
            controller: _tempo,
            maxLength: 20,
            decoration: const InputDecoration(
              labelText: 'Tempo (e.g. 3-1-1-0)',
              counterText: '',
            ),
            validator: (value) {
              final text = value?.trim() ?? '';
              if (text.isEmpty) return null;
              return RegExp(r'^\d{1,2}(-\d{1,2}){0,3}$').hasMatch(text)
                  ? null
                  : 'Use seconds like 3-1-1-0';
            },
          ),
          _number('Rest (seconds)', _rest, 0, 600),
          Align(
            alignment: Alignment.centerLeft,
            child: Wrap(
              spacing: 6,
              runSpacing: 6,
              children: [
                for (final preset in const [30, 60, 90, 120, 180])
                  ChoiceChip(
                    key: Key('rest-preset-$preset'),
                    label: Text('${preset}s'),
                    selected: int.tryParse(_rest.text.trim()) == preset,
                    onSelected: (_) => setState(() => _rest.text = '$preset'),
                  ),
              ],
            ),
          ),
          const SizedBox(height: 8),
          TextFormField(
            controller: _notes,
            maxLength: 400,
            decoration: const InputDecoration(labelText: 'Exercise notes'),
          ),
        ],
      ),
    ),
    actions: [
      TextButton(onPressed: () => Navigator.pop(context), child: const Text('Cancel')),
      FilledButton(
        onPressed: () {
          if (!_form.currentState!.validate()) return;
          final repsMaxText = _repsMax.text.trim();
          final tempoText = _tempo.text.trim();
          final rpeText = _rpe.text.trim();
          final rirText = _rir.text.trim();
          final edited = widget.exercise.copy()
            ..targetSets = int.parse(_sets.text.trim())
            ..targetReps = int.parse(_reps.text.trim())
            ..targetRepsMax = repsMaxText.isEmpty ? null : int.parse(repsMaxText)
            ..tempo = tempoText.isEmpty ? null : tempoText
            ..targetRpe = rpeText.isEmpty ? null : double.parse(rpeText)
            ..targetRir = rirText.isEmpty ? null : int.parse(rirText)
            ..restSeconds = int.parse(_rest.text.trim())
            ..notes = _notes.text.trim();
          Navigator.pop(context, edited);
        },
        child: const Text('Apply'),
      ),
    ],
  );
}


/// Moves the item at [oldIndex] to [newIndex] (already adjusted for the
/// removal, matching `ReorderableListView.onReorderItem` semantics).
void reorderPlanExercises(
  List<WorkoutPlanExerciseItem> exercises,
  int oldIndex,
  int newIndex,
) {
  if (oldIndex < 0 || oldIndex >= exercises.length) return;
  final target = newIndex.clamp(0, exercises.length - 1);
  final moved = exercises.removeAt(oldIndex);
  exercises.insert(target, moved);
}
