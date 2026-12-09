import 'package:flutter/material.dart';

import '../../models/workout_models.dart';
import '../../visual/widgets/forge_components.dart';

/// Outcome chosen from [showWorkoutPreview].
enum WorkoutPreviewAction { start, saveTemplate }

/// Shows a pre-workout preview of [plan]: every prescribed exercise with its
/// set/rep/rest targets, plus the progression suggestion derived from the
/// athlete's real completed history when one exists for that exercise.
///
/// Returns [WorkoutPreviewAction.start] when the athlete confirms,
/// [WorkoutPreviewAction.saveTemplate] when they ask to save a starter
/// template as one of their own routines, and null when dismissed.
Future<WorkoutPreviewAction?> showWorkoutPreview({
  required BuildContext context,
  required WorkoutPlanRecord plan,
  required List<WorkoutSessionRecord> history,
  String preferredUnits = 'METRIC',
  bool allowSaveTemplate = false,
}) {
  final prByKey = {
    for (final record in WorkoutAnalytics.computePersonalRecords(history))
      record.exerciseKey: record,
  };
  const weekdayLabels = ['', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  final daysLabel = plan.scheduledWeekdays
      .where((d) => d >= 1 && d <= 7)
      .map((d) => weekdayLabels[d])
      .join(' · ');
  final totalSets =
      plan.exercises.fold<int>(0, (sum, e) => sum + e.targetSets);

  return showModalBottomSheet<WorkoutPreviewAction>(
    context: context,
    isScrollControlled: true,
    showDragHandle: true,
    builder: (sheetContext) => ConstrainedBox(
      constraints: BoxConstraints(
        maxHeight: MediaQuery.sizeOf(sheetContext).height * 0.88,
      ),
      child: SafeArea(
        top: false,
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(20, 4, 20, 0),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    plan.name,
                    key: const Key('workout-preview-title'),
                    style: Theme.of(sheetContext).textTheme.titleLarge,
                  ),
                  const SizedBox(height: 4),
                  Text(
                    [
                      if (plan.splitType.trim().isNotEmpty)
                        plan.splitType.replaceAll('_', ' '),
                      if (daysLabel.isNotEmpty) 'Scheduled $daysLabel',
                      '${plan.exercises.length} exercises · $totalSets sets',
                    ].join(' · '),
                    style: Theme.of(sheetContext).textTheme.bodySmall,
                  ),
                  if (plan.notes != null && plan.notes!.trim().isNotEmpty) ...[
                    const SizedBox(height: 8),
                    Text(plan.notes!.trim()),
                  ],
                ],
              ),
            ),
            const SizedBox(height: 12),
            Flexible(
              child: ListView.separated(
                shrinkWrap: true,
                padding: const EdgeInsets.symmetric(horizontal: 20),
                itemCount: plan.exercises.length,
                separatorBuilder: (_, _) => const Divider(height: 1),
                itemBuilder: (context, index) {
                  final exercise = plan.exercises[index];
                  final record =
                      prByKey[exercise.exerciseName.trim().toLowerCase()];
                  final notesText = (exercise.notes ?? '').trim();
                  final suggestion = record == null
                      ? null
                      : record.suggestedWeightKg > 0
                          ? 'Last time ${WorkoutAnalytics.formatWeight(record.lastSets.isEmpty ? record.maxWeightKg : record.lastSets.last.weightKg, preferredUnits)} · suggested ${WorkoutAnalytics.formatWeight(record.suggestedWeightKg, preferredUnits)} × ${record.suggestedReps}'
                          : 'Bodyweight · aim ${record.suggestedReps} reps';
                  return ListTile(
                    contentPadding: EdgeInsets.zero,
                    title: Text(exercise.exerciseName),
                    subtitle: Text(
                      [
                        '${exercise.targetSets} × ${exercise.targetReps} reps',
                        'Rest ${exercise.restSeconds}s',
                        ?exercise.supersetGroup == null ? null : 'Superset ${exercise.supersetGroup}',
                        ?notesText.isEmpty ? null : notesText,
                        ?suggestion,
                      ].join(' · '),
                    ),
                    trailing: record == null
                        ? null
                        : Chip(
                            label: Text(
                              record.suggestedWeightKg > 0
                                  ? WorkoutAnalytics.formatWeight(
                                      record.suggestedWeightKg,
                                      preferredUnits,
                                    )
                                  : 'BW',
                              style: const TextStyle(fontSize: 12),
                            ),
                            visualDensity: VisualDensity.compact,
                          ),
                  );
                },
              ),
            ),
            if (plan.exercises.isEmpty)
              const Padding(
                padding: EdgeInsets.fromLTRB(20, 8, 20, 16),
                child: ForgeEmptyState(
                  title: 'No exercises yet',
                  message: 'This routine has no exercises prescribed.',
                ),
              ),
            Padding(
              padding: const EdgeInsets.fromLTRB(20, 12, 20, 16),
              child: Row(
                children: [
                  Expanded(
                    child: OutlinedButton(
                      onPressed: () => Navigator.pop(sheetContext),
                      child: const Text('Not now'),
                    ),
                  ),
                  if (allowSaveTemplate) ...[
                    const SizedBox(width: 8),
                    Expanded(
                      child: OutlinedButton.icon(
                        key: const Key('workout-preview-save-btn'),
                        onPressed: () => Navigator.pop(
                          sheetContext,
                          WorkoutPreviewAction.saveTemplate,
                        ),
                        icon: const Icon(Icons.bookmark_add_outlined, size: 18),
                        label: const Text('Save routine'),
                      ),
                    ),
                  ],
                  const SizedBox(width: 8),
                  Expanded(
                    child: FilledButton.icon(
                      key: const Key('workout-preview-start-btn'),
                      onPressed: plan.exercises.isEmpty
                          ? null
                          : () => Navigator.pop(
                              sheetContext,
                              WorkoutPreviewAction.start,
                            ),
                      icon: const Icon(Icons.play_arrow, size: 18),
                      label: const Text('Start workout'),
                    ),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    ),
  );
}
