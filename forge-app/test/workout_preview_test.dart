import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:forge_app/models/workout_models.dart';
import 'package:forge_app/screens/workouts/workout_preview_sheet.dart';

void main() {
  WorkoutPlanRecord buildPlan() => WorkoutPlanRecord(
        id: 'plan-push',
        name: 'Push Day',
        splitType: 'PUSH',
        scheduledWeekdays: const [1, 4],
        notes: 'Press heavy first.',
        exercises: [
          WorkoutPlanExerciseItem(
            exerciseName: 'Barbell Bench Press',
            targetSets: 3,
            targetReps: 8,
            restSeconds: 120,
          ),
          WorkoutPlanExerciseItem(
            exerciseName: 'Cable Fly',
            targetSets: 3,
            targetReps: 12,
            restSeconds: 60,
          ),
        ],
      );

  List<WorkoutSessionRecord> buildHistory() => [
        WorkoutSessionRecord(
          id: 'w-1',
          title: 'Push Day',
          category: WorkoutCategory.push,
          status: WorkoutStatus.completed,
          workoutDate: '2026-12-05',
          startedAt: DateTime(2026, 12, 5, 18),
          durationSeconds: 3600,
          estimatedCaloriesBurned: 0,
          totalWorkingSets: 0,
          totalVolumeKg: 0,
          exercises: [
            WorkoutExerciseItem(
              exerciseName: 'Barbell Bench Press',
              sets: [
                WorkoutSetItem(
                  setNumber: 1,
                  weightKg: 60,
                  reps: 8,
                  rpe: 8,
                  completed: true,
                ),
              ],
            ),
          ],
        ),
      ];

  Future<Completer<WorkoutPreviewAction?>> pumpPreview(
    WidgetTester tester, {
    bool allowSaveTemplate = false,
  }) async {
    await tester.binding.setSurfaceSize(const Size(390, 844));
    addTearDown(() => tester.binding.setSurfaceSize(null));
    final completer = Completer<WorkoutPreviewAction?>();
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: Builder(
            builder: (context) => Center(
              child: FilledButton(
                key: const Key('open-preview'),
                onPressed: () async {
                  completer.complete(await showWorkoutPreview(
                    context: context,
                    plan: buildPlan(),
                    history: buildHistory(),
                    allowSaveTemplate: allowSaveTemplate,
                  ));
                },
                child: const Text('Preview'),
              ),
            ),
          ),
        ),
      ),
    );
    await tester.tap(find.byKey(const Key('open-preview')));
    await tester.pumpAndSettle();
    return completer;
  }

  testWidgets('preview lists set targets and history-based suggestion, start returns start action', (tester) async {
    final result = await pumpPreview(tester);

    expect(find.byKey(const Key('workout-preview-title')), findsOneWidget);
    expect(find.text('Push Day'), findsOneWidget);
    expect(find.textContaining('Scheduled Mon · Thu'), findsOneWidget);
    expect(find.textContaining('2 exercises · 6 sets'), findsOneWidget);

    // Bench Press has completed history: 60kg x8 @RPE8 -> suggest 62.5 kg.
    expect(find.text('Barbell Bench Press'), findsOneWidget);
    expect(find.textContaining('3 × 8 reps'), findsOneWidget);
    expect(find.textContaining('Rest 120s'), findsOneWidget);
    expect(find.textContaining('suggested 62.5 kg × 8'), findsOneWidget);

    // Cable Fly has no history: targets only, no fabricated suggestion.
    expect(find.text('Cable Fly'), findsOneWidget);
    expect(find.textContaining('3 × 12 reps'), findsOneWidget);

    await tester.tap(find.byKey(const Key('workout-preview-start-btn')));
    await tester.pumpAndSettle();
    expect(await result.future, WorkoutPreviewAction.start);
    expect(find.byKey(const Key('workout-preview-title')), findsNothing);
  });

  testWidgets('template preview offers save action and returns it', (tester) async {
    final result = await pumpPreview(tester, allowSaveTemplate: true);

    expect(find.byKey(const Key('workout-preview-save-btn')), findsOneWidget);
    await tester.tap(find.byKey(const Key('workout-preview-save-btn')));
    await tester.pumpAndSettle();
    expect(await result.future, WorkoutPreviewAction.saveTemplate);
    expect(find.byKey(const Key('workout-preview-title')), findsNothing);
  });

  testWidgets('owned plan preview hides save action', (tester) async {
    await pumpPreview(tester);

    expect(find.byKey(const Key('workout-preview-save-btn')), findsNothing);
    expect(find.text('Not now'), findsOneWidget);
  });
}
