import 'dart:math' as math;
import 'package:flutter_test/flutter_test.dart';
import 'package:forge_app/ai_coach/biomechanics.dart';
import 'package:forge_app/ai_coach/form_analyzer.dart';
import 'package:forge_app/ai_coach/one_euro_filter.dart';

void main() {
  test('OneEuroFilter dampens jitter without collapsing signal', () {
    final filter = OneEuroFilter(freq: 30, minCutoff: 1.0, beta: 0.05);
    final outputs = <double>[];
    for (int i = 0; i < 10; i++) {
      final noisy = 0.5 + (i.isEven ? 0.02 : -0.02);
      outputs.add(filter.filter(noisy));
    }
    expect((outputs.last - 0.5).abs(), lessThan(0.02));
  });

  test('PoseBiomechanics computes 90-degree joint angle accurately', () {
    final angle = PoseBiomechanics.jointAngle(
      const JointPoint(0.5, 0.2),
      const JointPoint(0.5, 0.5),
      const JointPoint(0.8, 0.5),
    );
    expect(angle, closeTo(90.0, 0.5));
  });

  test('FormAnalyzer counts full Squat rep and scores quality', () {
    final analyzer = FormAnalyzer(SupportedFormExercise.squat);
    var t = DateTime(2026, 12, 2, 15, 0, 0);

    // Simulate 1 full squat cycle over ~2 seconds (standing ~170° -> parallel ~85° -> standing ~170°)
    for (double theta = 0; theta <= 2 * math.pi + 1.0; theta += 0.25) {
      final clamped = math.min(theta, 2 * math.pi);
      final depth = (1 - math.cos(clamped)) / 2;
      final hipY = 0.46 + depth * 0.23;
      final hipX = 0.48 - depth * 0.08;
      final kneeX = 0.50 + depth * 0.08;
      analyzer.processFrame({
        JointId.leftShoulder: JointPoint(0.48, 0.22 + depth * 0.18),
        JointId.leftHip: JointPoint(hipX, hipY),
        JointId.leftKnee: JointPoint(kneeX, 0.68),
        JointId.leftAnkle: const JointPoint(0.48, 0.88),
      }, now: t);
      t = t.add(const Duration(milliseconds: 80));
    }

    expect(analyzer.reps, equals(1));
    expect(analyzer.avgFormScore, greaterThanOrEqualTo(80));
  });

  test('FormAnalyzer detects hip sag fault in Push-Up', () {
    final analyzer = FormAnalyzer(SupportedFormExercise.pushUp);
    final snap = analyzer.processFrame({
      JointId.leftShoulder: const JointPoint(0.30, 0.45),
      JointId.leftElbow: const JointPoint(0.28, 0.60),
      JointId.leftWrist: const JointPoint(0.30, 0.78),
      JointId.leftHip: const JointPoint(0.54, 0.75), // sagging hip
      JointId.leftAnkle: const JointPoint(0.78, 0.78),
    });

    expect(snap.activeFaults, isNotEmpty);
    expect(snap.activeFaults.first, contains('Hips sagging'));
  });
}
