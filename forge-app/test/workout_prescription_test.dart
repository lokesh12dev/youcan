import 'package:flutter_test/flutter_test.dart';
import 'package:forge_app/models/workout_models.dart';

void main() {
  test('plan exercise prescription fields round-trip through JSON', () {
    final item = WorkoutPlanExerciseItem(
      exerciseName: 'Barbell Bench Press',
      targetSets: 4,
      targetReps: 8,
      targetRepsMax: 12,
      tempo: '3-1-1-0',
      targetRpe: 8.5,
      targetRir: 1,
      restSeconds: 150,
    );

    final restored = WorkoutPlanExerciseItem.fromJson(item.toJson());

    expect(restored.targetSets, 4);
    expect(restored.targetReps, 8);
    expect(restored.targetRepsMax, 12);
    expect(restored.tempo, '3-1-1-0');
    expect(restored.targetRpe, 8.5);
    expect(restored.targetRir, 1);
    expect(restored.restSeconds, 150);
    expect(restored.repRangeLabel, '8–12');
  });

  test('rep range label falls back to the single target', () {
    expect(WorkoutPlanExerciseItem(exerciseName: 'Squat').repRangeLabel, '10');
    expect(
      WorkoutPlanExerciseItem(
        exerciseName: 'Squat',
        targetReps: 12,
        targetRepsMax: 8,
      ).repRangeLabel,
      '12',
    );
  });

  test('absent optional prescriptions stay null instead of defaulting', () {
    final restored = WorkoutPlanExerciseItem.fromJson({
      'exerciseName': 'Lat Pulldown',
      'targetSets': 3,
      'targetReps': 10,
      'restSeconds': 90,
    });

    expect(restored.targetRepsMax, isNull);
    expect(restored.tempo, isNull);
    expect(restored.targetRpe, isNull);
    expect(restored.targetRir, isNull);
    expect(restored.toJson().containsKey('tempo'), isFalse);
  });
}
