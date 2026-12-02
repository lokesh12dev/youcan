import 'dart:math' as math;
import 'biomechanics.dart';

enum SupportedFormExercise {
  squat('Squat', 'Side-on (Sagittal)', 'Keep chest proud, knees tracking toes, hit parallel.'),
  pushUp('Push-Up', 'Side-on (Sagittal)', 'Keep straight body line, tuck elbows 45°.'),
  deadlift('Deadlift', 'Side-on (Sagittal)', 'Hinge at hips, keep spine neutral and bar close.'),
  overheadPress('Overhead Press', 'Front-on / Side-on', 'Brace core, press straight overhead to full lockout.');

  const SupportedFormExercise(this.label, this.cameraView, this.setupTip);
  final String label;
  final String cameraView;
  final String setupTip;
}

enum RepPhase { ready, descending, bottomHold, ascending }

class FormAnalysisSnapshot {
  const FormAnalysisSnapshot({
    required this.reps,
    required this.phase,
    required this.primaryAngle,
    required this.secondaryAngle,
    required this.activeFaults,
    required this.liveCue,
    required this.lastRepScore,
    required this.avgFormScore,
    required this.framing,
  });

  final int reps;
  final RepPhase phase;
  final double primaryAngle;
  final double secondaryAngle;
  final List<String> activeFaults;
  final String liveCue;
  final int lastRepScore;
  final int avgFormScore;
  final FramingResult framing;
}

class FormAnalyzer {
  FormAnalyzer(this.exercise);

  final SupportedFormExercise exercise;
  final _biomechanics = PoseBiomechanics();

  RepPhase _phase = RepPhase.ready;
  int _reps = 0;
  double _minAngleInRep = 180.0;
  double _maxAngleInRep = 0.0;
  DateTime? _repStartTime;
  final List<String> _faultsInRep = [];
  final List<int> _repScores = [];
  final Map<String, int> faultCounts = {};
  int _lastRepScore = 100;

  int get reps => _reps;
  int get avgFormScore => _repScores.isEmpty
      ? 100
      : (_repScores.reduce((a, b) => a + b) / _repScores.length).round();

  void reset() {
    _phase = RepPhase.ready;
    _reps = 0;
    _minAngleInRep = 180.0;
    _maxAngleInRep = 0.0;
    _repStartTime = null;
    _faultsInRep.clear();
    _repScores.clear();
    faultCounts.clear();
    _lastRepScore = 100;
    _biomechanics.resetFilters();
  }

  FormAnalysisSnapshot processFrame(Map<JointId, JointPoint> rawFrame, {DateTime? now}) {
    final timestamp = now ?? DateTime.now();
    final frame = _biomechanics.smoothFrame(rawFrame);

    final required = switch (exercise) {
      SupportedFormExercise.squat => [JointId.leftShoulder, JointId.leftHip, JointId.leftKnee, JointId.leftAnkle],
      SupportedFormExercise.pushUp => [JointId.leftShoulder, JointId.leftElbow, JointId.leftWrist, JointId.leftHip, JointId.leftAnkle],
      SupportedFormExercise.deadlift => [JointId.leftShoulder, JointId.leftHip, JointId.leftKnee, JointId.leftAnkle],
      SupportedFormExercise.overheadPress => [JointId.leftShoulder, JointId.leftElbow, JointId.leftWrist, JointId.leftHip],
    };

    final framing = PoseBiomechanics.checkFraming(frame, required);
    if (!framing.isReady) {
      return FormAnalysisSnapshot(
        reps: _reps,
        phase: _phase,
        primaryAngle: 180,
        secondaryAngle: 0,
        activeFaults: const [],
        liveCue: framing.guidance,
        lastRepScore: _lastRepScore,
        avgFormScore: avgFormScore,
        framing: framing,
      );
    }

    final (primary, secondary, faults) = _evaluateBiomechanics(frame);
    _updateStateMachine(primary, faults, timestamp);

    final cue = faults.isNotEmpty
        ? faults.first
        : _phase == RepPhase.bottomHold
            ? 'Good depth! Drive up strong.'
            : 'Clean form · Keep controlled tempo.';

    return FormAnalysisSnapshot(
      reps: _reps,
      phase: _phase,
      primaryAngle: primary,
      secondaryAngle: secondary,
      activeFaults: faults,
      liveCue: cue,
      lastRepScore: _lastRepScore,
      avgFormScore: avgFormScore,
      framing: framing,
    );
  }

  (double, double, List<String>) _evaluateBiomechanics(Map<JointId, JointPoint> f) {
    final faults = <String>[];
    switch (exercise) {
      case SupportedFormExercise.squat:
        final knee = PoseBiomechanics.jointAngle(f[JointId.leftHip]!, f[JointId.leftKnee]!, f[JointId.leftAnkle]!);
        final torso = PoseBiomechanics.torsoLeanFromVertical(f[JointId.leftShoulder]!, f[JointId.leftHip]!);
        if (torso > 50) faults.add('Chest collapsing forward (>50° lean)');
        return (knee, torso, faults);

      case SupportedFormExercise.pushUp:
        final elbow = PoseBiomechanics.jointAngle(f[JointId.leftShoulder]!, f[JointId.leftElbow]!, f[JointId.leftWrist]!);
        final bodyLine = PoseBiomechanics.jointAngle(f[JointId.leftShoulder]!, f[JointId.leftHip]!, f[JointId.leftAnkle]!);
        if (bodyLine < 155) faults.add('Hips sagging/piking — brace core');
        return (elbow, bodyLine, faults);

      case SupportedFormExercise.deadlift:
        final hip = PoseBiomechanics.jointAngle(f[JointId.leftShoulder]!, f[JointId.leftHip]!, f[JointId.leftKnee]!);
        final knee = PoseBiomechanics.jointAngle(f[JointId.leftHip]!, f[JointId.leftKnee]!, f[JointId.leftAnkle]!);
        if (knee < 115 && hip < 120) faults.add('Squatting the deadlift — raise hips slightly');
        return (hip, knee, faults);

      case SupportedFormExercise.overheadPress:
        final elbow = PoseBiomechanics.jointAngle(f[JointId.leftShoulder]!, f[JointId.leftElbow]!, f[JointId.leftWrist]!);
        final torso = PoseBiomechanics.torsoLeanFromVertical(f[JointId.leftShoulder]!, f[JointId.leftHip]!);
        if (torso > 20) faults.add('Excessive lower-back arch — squeeze glutes');
        return (elbow, torso, faults);
    }
  }

  void _updateStateMachine(double angle, List<String> faults, DateTime now) {
    for (final f in faults) {
      if (!_faultsInRep.contains(f)) _faultsInRep.add(f);
      faultCounts[f] = (faultCounts[f] ?? 0) + 1;
    }

    final isPress = exercise == SupportedFormExercise.overheadPress;
    if (!isPress) {
      // Eccentric-first movements (Squat, Push-Up, Deadlift): High angle -> Low angle -> High angle
      final startThresh = switch (exercise) {
        SupportedFormExercise.squat => 145.0,
        SupportedFormExercise.deadlift => 155.0,
        _ => 150.0,
      };
      final bottomThresh = switch (exercise) {
        SupportedFormExercise.squat => 108.0,
        SupportedFormExercise.pushUp => 95.0,
        SupportedFormExercise.deadlift => 105.0,
        SupportedFormExercise.overheadPress => 75.0,
      };

      if (_phase == RepPhase.ready && angle < startThresh - 10) {
        _phase = RepPhase.descending;
        _repStartTime = now;
        _minAngleInRep = angle;
        _faultsInRep.clear();
      } else if (_phase == RepPhase.descending) {
        _minAngleInRep = math.min(_minAngleInRep, angle);
        if (angle <= bottomThresh) {
          _phase = RepPhase.bottomHold;
        } else if (angle >= startThresh) {
          // Aborted partial rep
          _phase = RepPhase.ready;
        }
      } else if (_phase == RepPhase.bottomHold) {
        _minAngleInRep = math.min(_minAngleInRep, angle);
        if (angle > bottomThresh + 8) {
          _phase = RepPhase.ascending;
        }
      } else if (_phase == RepPhase.ascending && angle >= startThresh) {
        _completeRep(now, achievedFullRom: _minAngleInRep <= bottomThresh);
      }
    } else {
      // Concentric-first movement (Overhead Press): Low angle (~60) -> High lockout (>165) -> Low
      if (_phase == RepPhase.ready && angle > 85) {
        _phase = RepPhase.ascending;
        _repStartTime = now;
        _maxAngleInRep = angle;
        _faultsInRep.clear();
      } else if (_phase == RepPhase.ascending) {
        _maxAngleInRep = math.max(_maxAngleInRep, angle);
        if (angle >= 165) _phase = RepPhase.bottomHold;
      } else if (_phase == RepPhase.bottomHold && angle < 150) {
        _phase = RepPhase.descending;
      } else if (_phase == RepPhase.descending && angle <= 75) {
        _completeRep(now, achievedFullRom: _maxAngleInRep >= 165);
      }
    }
  }

  void _completeRep(DateTime now, {required bool achievedFullRom}) {
    final durationMs = _repStartTime == null ? 1500 : now.difference(_repStartTime!).inMilliseconds;
    if (durationMs < 500) {
      _phase = RepPhase.ready;
      return;
    }
    _reps++;
    final romPts = achievedFullRom ? 40 : 25;
    final stabilityPts = math.max(0, 40 - (_faultsInRep.length * 15));
    final tempoPts = durationMs >= 1200 ? 20 : 10;
    _lastRepScore = (romPts + stabilityPts + tempoPts).clamp(0, 100);
    _repScores.add(_lastRepScore);
    _phase = RepPhase.ready;
    _faultsInRep.clear();
  }
}
