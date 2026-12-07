import 'dart:async';
import 'dart:math' as math;
import 'package:flutter/material.dart';
import '../../ai_coach/biomechanics.dart';
import '../../ai_coach/form_analyzer.dart';
import '../../services/api_client.dart';
import '../../theme/forge_theme.dart';

class AiFormCoachScreen extends StatefulWidget {
  const AiFormCoachScreen({
    super.key,
    required this.api,
    this.initialExercise = SupportedFormExercise.squat,
  });

  final ForgeApiClient api;
  final SupportedFormExercise initialExercise;

  @override
  State<AiFormCoachScreen> createState() => _AiFormCoachScreenState();
}

class _AiFormCoachScreenState extends State<AiFormCoachScreen> {
  late SupportedFormExercise _exercise;
  late FormAnalyzer _analyzer;
  FormAnalysisSnapshot? _snapshot;
  Map<JointId, JointPoint> _currentPose = {};

  Timer? _streamTimer;
  bool _isRunning = false;
  bool _injectFaultDemo = false;
  double _phaseT = 0;

  @override
  void initState() {
    super.initState();
    _exercise = widget.initialExercise;
    _analyzer = FormAnalyzer(_exercise);
    _currentPose = _generatePoseFrame(0);
    _snapshot = _analyzer.processFrame(_currentPose);
  }

  @override
  void dispose() {
    _streamTimer?.cancel();
    super.dispose();
  }

  void _switchExercise(SupportedFormExercise ex) {
    _streamTimer?.cancel();
    setState(() {
      _isRunning = false;
      _exercise = ex;
      _analyzer = FormAnalyzer(ex);
      _phaseT = 0;
      _currentPose = _generatePoseFrame(0);
      _snapshot = _analyzer.processFrame(_currentPose);
    });
  }

  void _toggleStream() {
    if (_isRunning) {
      _streamTimer?.cancel();
      setState(() => _isRunning = false);
      return;
    }
    setState(() => _isRunning = true);
    _streamTimer = Timer.periodic(const Duration(milliseconds: 50), (_) {
      _phaseT += 0.09;
      final pose = _generatePoseFrame(_phaseT);
      final snap = _analyzer.processFrame(pose);
      if (!mounted) return;
      setState(() {
        _currentPose = pose;
        _snapshot = snap;
      });
    });
  }

  Map<JointId, JointPoint> _generatePoseFrame(double t) {
    // Smooth sinusoidal rep cycle (0..1..0) to drive real-time biomechanics & skeleton painter
    final depth = (1 - math.cos(t)) / 2; // 0 = top, 1 = bottom

    switch (_exercise) {
      case SupportedFormExercise.squat:
        final hipY = 0.46 + depth * 0.23;
        final hipX = 0.48 - depth * 0.08;
        final kneeX = 0.50 + depth * 0.08;
        final shoulderX = _injectFaultDemo ? 0.56 + depth * 0.16 : 0.48 + depth * 0.05;
        return {
          JointId.leftShoulder: JointPoint(shoulderX, 0.22 + depth * 0.16),
          JointId.leftHip: JointPoint(hipX, hipY),
          JointId.leftKnee: JointPoint(kneeX, 0.68),
          JointId.leftAnkle: const JointPoint(0.48, 0.88),
        };
      case SupportedFormExercise.pushUp:
        final chestY = 0.52 + depth * 0.18;
        final hipY = _injectFaultDemo ? chestY + 0.14 : chestY + 0.02;
        return {
          JointId.leftShoulder: JointPoint(0.32, chestY),
          JointId.leftElbow: JointPoint(0.28, chestY + 0.10 - depth * 0.08),
          JointId.leftWrist: const JointPoint(0.32, 0.78),
          JointId.leftHip: JointPoint(0.54, hipY),
          JointId.leftAnkle: const JointPoint(0.78, 0.78),
        };
      case SupportedFormExercise.deadlift:
        final torsoDrop = depth * 0.22;
        return {
          JointId.leftShoulder: JointPoint(0.48 + depth * 0.12, 0.24 + torsoDrop),
          JointId.leftHip: JointPoint(0.42, 0.48 + depth * 0.06),
          JointId.leftKnee: JointPoint(_injectFaultDemo ? 0.58 : 0.50, 0.68),
          JointId.leftAnkle: const JointPoint(0.48, 0.88),
        };
      case SupportedFormExercise.overheadPress:
        final pressUp = depth;
        final shoulderX = _injectFaultDemo ? 0.42 - pressUp * 0.14 : 0.48;
        return {
          JointId.leftShoulder: JointPoint(shoulderX, 0.34),
          JointId.leftElbow: JointPoint(0.52, 0.46 - pressUp * 0.22),
          JointId.leftWrist: JointPoint(0.50, 0.32 - pressUp * 0.22),
          JointId.leftHip: const JointPoint(0.48, 0.60),
        };
    }
  }

  Future<void> _shareFormSummary(int reps, int score) async {
    try {
      final coaches = await widget.api.fetchMemberCoaches();
      if (!mounted) return;
      if (coaches.isEmpty) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text('No assigned coach yet — summary stays saved in your progress.'),
          ),
        );
        return;
      }
      final coach = coaches.first;
      final peerId = coach['trainerId']?.toString() ?? '';
      final gymId = coach['gymId']?.toString();
      if (peerId.isEmpty) return;

      await widget.api.sendSpaceMessage(
        receiverId: peerId,
        gymId: gymId,
        type: 'FORM_CLIP',
        body: 'AI Form Check (${_exercise.label}): $reps reps · Score $score/100'
            '${_analyzer.faultCounts.isNotEmpty ? ' · Faults: ${_analyzer.faultCounts.keys.join(', ')}' : ''}',
      );
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text('Shared form summary with ${coach['trainerName'] ?? 'your coach'}.'),
        ),
      );
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Share failed: $e')),
      );
    }
  }

  Future<void> _finishAndSaveSet() async {
    _streamTimer?.cancel();
    setState(() => _isRunning = false);
    final reps = _analyzer.reps;
    final score = _analyzer.avgFormScore;

    String? saveError;
    try {
      await widget.api.saveFormSession(
        exerciseName: _exercise.label,
        totalReps: reps,
        avgFormScore: score,
        faults: _analyzer.faultCounts,
      );
    } on ApiException catch (e) {
      saveError = e.message;
    }

    if (!mounted) return;
    final cs = Theme.of(context).colorScheme;
    showModalBottomSheet(
      context: context,
      backgroundColor: cs.surface,
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(24))),
      builder: (ctx) => Padding(
        padding: const EdgeInsets.all(20),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text('Simulator Run · ${_exercise.label}', style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w800)),
            const SizedBox(height: 10),
            SizedBox(
              width: double.infinity,
              child: Wrap(
                alignment: WrapAlignment.spaceAround,
                spacing: 12,
                runSpacing: 12,
                children: [
                  _SummaryStat(label: 'Simulated Reps', value: '$reps'),
                  _SummaryStat(label: 'Form Score', value: '$score/100'),
                  _SummaryStat(label: 'Faults', value: '${_analyzer.faultCounts.length}'),
                ],
              ),
            ),
            const SizedBox(height: 12),
            Text(
              saveError != null
                  ? 'Note: Not synced to server ($saveError).'
                  : 'Synthetic demo session saved to your account.',
              style: TextStyle(
                fontSize: 12,
                color: saveError != null ? ForgeColors.danger : cs.onSurfaceVariant,
              ),
            ),
            const SizedBox(height: 14),
            Wrap(
              spacing: 10,
              runSpacing: 10,
              children: [
                OutlinedButton.icon(
                  onPressed: () {
                    Navigator.pop(ctx);
                    _shareFormSummary(reps, score);
                  },
                  icon: const Icon(Icons.send_outlined),
                  label: const Text('Share to Coach'),
                ),
                FilledButton(
                  style: FilledButton.styleFrom(backgroundColor: ForgeColors.crimson, foregroundColor: Colors.white),
                  onPressed: () => Navigator.pop(ctx),
                  child: const Text('Close', style: TextStyle(fontWeight: FontWeight.w800)),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final snap = _snapshot!;
    final hasFault = snap.activeFaults.isNotEmpty;

    return Scaffold(
      backgroundColor: ForgeColors.charcoal,
      appBar: AppBar(
        backgroundColor: ForgeColors.charcoal,
        foregroundColor: Colors.white,
        title: const Text('Form Simulator (Stage 8 Pending)', style: TextStyle(fontWeight: FontWeight.w800, fontSize: 17)),
        actions: [
          TextButton(
            onPressed: _finishAndSaveSet,
            child: const Text('Finish', style: TextStyle(color: ForgeColors.crimsonGlow, fontWeight: FontWeight.w800)),
          ),
        ],
      ),
      body: Column(
        children: [
          SizedBox(
            height: 44,
            child: ListView.separated(
              padding: const EdgeInsets.symmetric(horizontal: 14),
              scrollDirection: Axis.horizontal,
              itemCount: SupportedFormExercise.values.length,
              separatorBuilder: (_, _) => const SizedBox(width: 8),
              itemBuilder: (_, i) {
                final ex = SupportedFormExercise.values[i];
                final selected = ex == _exercise;
                return ChoiceChip(
                  label: Text(ex.label),
                  selected: selected,
                  selectedColor: ForgeColors.lime,
                  labelStyle: TextStyle(
                    fontWeight: FontWeight.w700,
                    color: selected ? ForgeColors.onAccent : Colors.white,
                  ),
                  backgroundColor: Colors.white12,
                  onSelected: (_) => _switchExercise(ex),
                );
              },
            ),
          ),
          const SizedBox(height: 8),
          Expanded(
            child: Container(
              margin: const EdgeInsets.symmetric(horizontal: 14),
              decoration: BoxDecoration(
                color: const Color(0xFF1F2022),
                borderRadius: BorderRadius.circular(24),
                border: Border.all(
                  color: hasFault ? ForgeColors.danger : ForgeColors.lime,
                  width: 2,
                ),
              ),
              child: Stack(
                children: [
                  Positioned.fill(
                    child: CustomPaint(
                      painter: _SkeletonPainter(
                        pose: _currentPose,
                        lineColor: hasFault ? ForgeColors.danger : ForgeColors.lime,
                      ),
                    ),
                  ),
                  Positioned(
                    top: 14,
                    left: 14,
                    right: 14,
                    child: Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        _HudBadge(label: 'REPS', value: '${snap.reps}'),
                        _HudBadge(label: 'ANGLE', value: '${snap.primaryAngle.round()}°'),
                        _HudBadge(label: 'SCORE', value: '${snap.avgFormScore}'),
                      ],
                    ),
                  ),
                  Positioned(
                    bottom: 14,
                    left: 14,
                    right: 14,
                    child: Container(
                      padding: const EdgeInsets.all(12),
                      decoration: BoxDecoration(
                        color: hasFault ? const Color(0xCC991B1B) : const Color(0xCC161616),
                        borderRadius: BorderRadius.circular(14),
                      ),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            '${_exercise.cameraView} · ${snap.framing.guidance}',
                            style: const TextStyle(color: Colors.white70, fontSize: 11),
                          ),
                          const SizedBox(height: 4),
                          Text(
                            snap.liveCue,
                            style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w800, fontSize: 14),
                          ),
                        ],
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ),
          Padding(
            padding: const EdgeInsets.all(14),
            child: Row(
              children: [
                Expanded(
                  child: FilledButton(
                    style: FilledButton.styleFrom(
                      backgroundColor: _isRunning ? ForgeColors.danger : ForgeColors.crimson,
                      foregroundColor: Colors.white,
                      padding: const EdgeInsets.symmetric(vertical: 14, horizontal: 12),
                    ),
                    onPressed: _toggleStream,
                    child: Row(
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        Icon(_isRunning ? Icons.pause : Icons.play_arrow, size: 18),
                        const SizedBox(width: 6),
                        Flexible(
                          child: Text(
                            _isRunning ? 'Pause Simulator' : 'Start Form Simulator',
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: const TextStyle(fontWeight: FontWeight.w800),
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
                const SizedBox(width: 10),
                OutlinedButton(
                  style: OutlinedButton.styleFrom(foregroundColor: Colors.white, side: const BorderSide(color: Colors.white24)),
                  onPressed: () => setState(() => _injectFaultDemo = !_injectFaultDemo),
                  child: Text(_injectFaultDemo ? 'Fault: ON' : 'Test Fault'),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _SkeletonPainter extends CustomPainter {
  _SkeletonPainter({required this.pose, required this.lineColor});
  final Map<JointId, JointPoint> pose;
  final Color lineColor;

  @override
  void paint(Canvas canvas, Size size) {
    final bonePaint = Paint()
      ..color = lineColor
      ..strokeWidth = 4
      ..strokeCap = StrokeCap.round;
    final jointPaint = Paint()..color = Colors.white;

    const pairs = [
      (JointId.leftShoulder, JointId.leftElbow),
      (JointId.leftElbow, JointId.leftWrist),
      (JointId.leftShoulder, JointId.leftHip),
      (JointId.leftHip, JointId.leftKnee),
      (JointId.leftKnee, JointId.leftAnkle),
    ];

    for (final (a, b) in pairs) {
      final p1 = pose[a];
      final p2 = pose[b];
      if (p1 != null && p2 != null) {
        canvas.drawLine(
          Offset(p1.x * size.width, p1.y * size.height),
          Offset(p2.x * size.width, p2.y * size.height),
          bonePaint,
        );
      }
    }

    for (final pt in pose.values) {
      canvas.drawCircle(Offset(pt.x * size.width, pt.y * size.height), 6, jointPaint);
    }
  }

  @override
  bool shouldRepaint(covariant _SkeletonPainter oldDelegate) => true;
}

class _HudBadge extends StatelessWidget {
  const _HudBadge({required this.label, required this.value});
  final String label;
  final String value;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
      decoration: BoxDecoration(color: Colors.black54, borderRadius: BorderRadius.circular(12)),
      child: Column(
        children: [
          Text(label, style: const TextStyle(color: Colors.white60, fontSize: 10, fontWeight: FontWeight.w700)),
          Text(value, style: const TextStyle(color: ForgeColors.crimsonGlow, fontSize: 18, fontWeight: FontWeight.w800)),
        ],
      ),
    );
  }
}

class _SummaryStat extends StatelessWidget {
  const _SummaryStat({required this.label, required this.value});
  final String label;
  final String value;

  @override
  Widget build(BuildContext context) {
    return Column(
      children: [
        Text(value, style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w800)),
        Text(label, style: const TextStyle(fontSize: 12, color: ForgeColors.textSecondary)),
      ],
    );
  }
}
