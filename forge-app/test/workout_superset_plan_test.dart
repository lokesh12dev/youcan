import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:forge_app/models/workout_models.dart';
import 'package:forge_app/screens/workouts/workout_preview_sheet.dart';

void main() {
  group('WorkoutPlanExerciseItem superset encoding', () {
    test('round-trips superset group through the notes prefix', () {
      final item = WorkoutPlanExerciseItem(
        exerciseName: 'Bench Press',
        targetSets: 3,
        targetReps: 8,
        restSeconds: 90,
        notes: 'pause at chest',
        supersetGroup: 'A',
      );

      final json = item.toJson();
      expect(json['notes'], '[SS:A] pause at chest');

      final restored = WorkoutPlanExerciseItem.fromJson(json);
      expect(restored.supersetGroup, 'A');
      expect(restored.notes, 'pause at chest');
      expect(restored.toJson(), json);
    });

    test('parses legacy notes-only superset prefix', () {
      final restored = WorkoutPlanExerciseItem.fromJson({
        'exerciseName': 'Row',
        'targetSets': 3,
        'targetReps': 10,
        'restSeconds': 60,
        'notes': '[SS:B] slow eccentric',
      });

      expect(restored.supersetGroup, 'B');
      expect(restored.notes, 'slow eccentric');
    });

    test('no group keeps notes untouched', () {
      final item = WorkoutPlanExerciseItem(
        exerciseName: 'Curl',
        notes: 'squeeze',
      );
      expect(item.toJson()['notes'], 'squeeze');
      expect(WorkoutPlanExerciseItem.fromJson(item.toJson()).supersetGroup, isNull);
    });

    test('plan.startSession propagates the superset tag into the live workout', () {
      final plan = WorkoutPlanRecord(
        id: 'plan-1',
        name: 'Push',
        splitType: 'PUSH',
        scheduledWeekdays: const [1],
        exercises: [
          WorkoutPlanExerciseItem(
            exerciseName: 'Bench Press',
            supersetGroup: 'A',
          ),
          WorkoutPlanExerciseItem(
            exerciseName: 'Incline Fly',
            supersetGroup: 'A',
          ),
          WorkoutPlanExerciseItem(exerciseName: 'Triceps Pushdown'),
        ],
      );

      final session = plan.startSession(clientId: 'c1', date: '2026-12-09');
      expect(session.exercises[0].supersetGroup, 'A');
      expect(session.exercises[1].supersetGroup, 'A');
      expect(session.exercises[2].supersetGroup, isNull);
      expect(session.exercises[0].toJson()['notes'], '[SS:A]');
    });
  });

  testWidgets('preview shows the superset tag', (tester) async {
    await tester.binding.setSurfaceSize(const Size(390, 844));
    addTearDown(() => tester.binding.setSurfaceSize(null));

    final plan = WorkoutPlanRecord(
      id: 'plan-1',
      name: 'Push',
      splitType: 'PUSH',
      scheduledWeekdays: const [1],
      exercises: [
        WorkoutPlanExerciseItem(exerciseName: 'Bench Press', supersetGroup: 'A'),
        WorkoutPlanExerciseItem(exerciseName: 'Incline Fly', supersetGroup: 'A'),
      ],
    );

    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: Builder(
            builder: (context) => Center(
              child: FilledButton(
                onPressed: () => showWorkoutPreview(
                  context: context,
                  plan: plan,
                  history: const [],
                ),
                child: const Text('Preview'),
              ),
            ),
          ),
        ),
      ),
    );
    await tester.tap(find.text('Preview'));
    await tester.pumpAndSettle();

    expect(find.textContaining('Superset A'), findsNWidgets(2));
    expect(tester.takeException(), isNull);
  });
}
