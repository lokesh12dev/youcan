import 'dart:math' as math;
import 'one_euro_filter.dart';

enum JointId {
  nose,
  leftShoulder,
  rightShoulder,
  leftElbow,
  rightElbow,
  leftWrist,
  rightWrist,
  leftHip,
  rightHip,
  leftKnee,
  rightKnee,
  leftAnkle,
  rightAnkle,
}

class JointPoint {
  const JointPoint(this.x, this.y, {this.confidence = 1.0});

  final double x; // Normalized 0.0..1.0
  final double y; // Normalized 0.0..1.0
  final double confidence;
}

class FramingResult {
  const FramingResult({required this.isReady, required this.guidance});
  final bool isReady;
  final String guidance;
}

class PoseBiomechanics {
  final Map<JointId, (OneEuroFilter, OneEuroFilter)> _filters = {};

  Map<JointId, JointPoint> smoothFrame(Map<JointId, JointPoint> raw) {
    final out = <JointId, JointPoint>{};
    for (final entry in raw.entries) {
      final pair = _filters.putIfAbsent(
        entry.key,
        () => (OneEuroFilter(), OneEuroFilter()),
      );
      out[entry.key] = JointPoint(
        pair.$1.filter(entry.value.x),
        pair.$2.filter(entry.value.y),
        confidence: entry.value.confidence,
      );
    }
    return out;
  }

  void resetFilters() {
    for (final pair in _filters.values) {
      pair.$1.reset();
      pair.$2.reset();
    }
  }

  /// Calculates inner angle (0..180 deg) at [mid] formed by [first]-[mid]-[last].
  static double jointAngle(JointPoint first, JointPoint mid, JointPoint last) {
    final radians = math.atan2(last.y - mid.y, last.x - mid.x) -
        math.atan2(first.y - mid.y, first.x - mid.x);
    var angle = (radians * 180.0 / math.pi).abs();
    if (angle > 180.0) angle = 360.0 - angle;
    return angle;
  }

  /// Calculates torso lean angle from vertical (0 deg = upright, 90 deg = horizontal).
  static double torsoLeanFromVertical(JointPoint shoulder, JointPoint hip) {
    final dx = (shoulder.x - hip.x).abs();
    final dy = (hip.y - shoulder.y).abs().clamp(0.0001, 1.0);
    return math.atan2(dx, dy) * 180.0 / math.pi;
  }

  /// Verifies key landmarks are visible and body fills 30%–90% of frame height.
  static FramingResult checkFraming(
    Map<JointId, JointPoint> frame,
    List<JointId> requiredJoints,
  ) {
    for (final j in requiredJoints) {
      final pt = frame[j];
      if (pt == null || pt.confidence < 0.6) {
        return const FramingResult(
          isReady: false,
          guidance: 'Step back so your full body is visible in frame.',
        );
      }
    }
    final ys = requiredJoints.map((j) => frame[j]!.y);
    final span = ys.reduce(math.max) - ys.reduce(math.min);
    if (span < 0.25) {
      return const FramingResult(
        isReady: false,
        guidance: 'Move closer to the camera for accurate joint tracking.',
      );
    }
    if (span > 0.92) {
      return const FramingResult(
        isReady: false,
        guidance: 'Step back 1 step—body is too close to frame edges.',
      );
    }
    return const FramingResult(isReady: true, guidance: 'Framing locked · Ready');
  }
}
