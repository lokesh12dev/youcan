import 'dart:math' as math;

import 'package:flutter/material.dart';

import '../tokens/forge_visual_tokens.dart';

/// Single-value progress ring measured from ref_04 (600 kcal goal ring) and
/// ref_11 (today's calories). Sweeps clockwise from 12 o'clock with round caps.
class ForgeRing extends StatelessWidget {
  const ForgeRing({
    super.key,
    required this.value,
    this.size = 132,
    this.stroke = 10,
    this.trackColor = const Color(0xFF232327),
    this.gradient = const [ForgeVisual.blue, Color(0xFF5FA8FF)],
    this.child,
    this.startAngle = -math.pi / 2,
    this.cap = StrokeCap.round,
  });

  /// 0.0 – 1.0 (values above 1 clamp visually but the caller decides).
  final double value;
  final double size;
  final double stroke;
  final Color trackColor;
  final List<Color> gradient;
  final Widget? child;
  final double startAngle;
  final StrokeCap cap;

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      width: size,
      height: size,
      child: CustomPaint(
        painter: _RingPainter(
          value: value.clamp(0, 1),
          stroke: stroke,
          trackColor: trackColor,
          gradient: gradient,
          startAngle: startAngle,
          cap: cap,
        ),
        child: Center(child: child),
      ),
    );
  }
}

class _RingPainter extends CustomPainter {
  _RingPainter({
    required this.value,
    required this.stroke,
    required this.trackColor,
    required this.gradient,
    required this.startAngle,
    required this.cap,
  });

  final double value;
  final double stroke;
  final Color trackColor;
  final List<Color> gradient;
  final double startAngle;
  final StrokeCap cap;

  @override
  void paint(Canvas canvas, Size size) {
    final rect = Offset.zero & size;
    final inset = stroke / 2;
    final arcRect = rect.deflate(inset);
    final track = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = stroke
      ..strokeCap = cap
      ..color = trackColor;
    canvas.drawArc(arcRect, 0, math.pi * 2, false, track);

    if (value <= 0) return;
    final sweep = math.pi * 2 * value;
    final shader = SweepGradient(
      startAngle: startAngle,
      endAngle: startAngle + math.pi * 2,
      colors: gradient,
      transform: GradientRotation(startAngle),
    ).createShader(rect);
    final progress = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = stroke
      ..strokeCap = cap
      ..shader = shader;
    canvas.drawArc(arcRect, startAngle, sweep, false, progress);
  }

  @override
  bool shouldRepaint(covariant _RingPainter old) =>
      old.value != value ||
      old.stroke != stroke ||
      old.trackColor != trackColor ||
      old.gradient != gradient;
}

/// Multi-segment ring used by the ref_12 macro wheel (carbs / protein / fat).
class ForgeSegmentedRing extends StatelessWidget {
  const ForgeSegmentedRing({
    super.key,
    required this.segments,
    this.size = 180,
    this.stroke = 22,
    this.gap = 0.045,
    this.trackColor = const Color(0xFF232327),
    this.child,
  });

  /// Ordered segments; each value is 0–1 and colours are supplied per segment.
  final List<ForgeRingSegment> segments;
  final double size;
  final double stroke;
  final double gap;
  final Color trackColor;
  final Widget? child;

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      width: size,
      height: size,
      child: CustomPaint(
        painter: _SegmentPainter(
          segments: segments,
          stroke: stroke,
          gap: gap,
          trackColor: trackColor,
        ),
        child: Center(child: child),
      ),
    );
  }
}

class ForgeRingSegment {
  const ForgeRingSegment({required this.value, required this.color});
  final double value;
  final Color color;
}

class _SegmentPainter extends CustomPainter {
  _SegmentPainter({
    required this.segments,
    required this.stroke,
    required this.gap,
    required this.trackColor,
  });

  final List<ForgeRingSegment> segments;
  final double stroke;
  final double gap;
  final Color trackColor;

  @override
  void paint(Canvas canvas, Size size) {
    final arcRect = (Offset.zero & size).deflate(stroke / 2);
    final track = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = stroke
      ..color = trackColor;
    canvas.drawArc(arcRect, 0, math.pi * 2, false, track);

    final total = segments.fold<double>(0, (a, s) => a + s.value);
    if (total <= 0) return;
    var cursor = -math.pi / 2;
    for (final segment in segments) {
      final sweep = math.pi * 2 * (segment.value / total);
      final paint = Paint()
        ..style = PaintingStyle.stroke
        ..strokeWidth = stroke
        ..strokeCap = StrokeCap.butt
        ..color = segment.color;
      canvas.drawArc(arcRect, cursor + gap, math.max(0, sweep - gap * 2),
          false, paint);
      cursor += sweep;
    }
  }

  @override
  bool shouldRepaint(covariant _SegmentPainter old) =>
      old.segments != segments || old.stroke != stroke || old.gap != gap;
}

/// Thin horizontal meter used under macro rows (ref_11 protein/carbs/fat).
class ForgeMeter extends StatelessWidget {
  const ForgeMeter({
    super.key,
    required this.value,
    this.color = ForgeVisual.lime,
    this.track = const Color(0xFF2A2A2F),
    this.height = 6,
  });

  final double value;
  final Color color;
  final Color track;
  final double height;

  @override
  Widget build(BuildContext context) {
    return ClipRRect(
      borderRadius: BorderRadius.circular(height),
      child: SizedBox(
        height: height,
        child: Stack(
          fit: StackFit.expand,
          children: [
            ColoredBox(color: track),
            FractionallySizedBox(
              alignment: Alignment.centerLeft,
              widthFactor: value.clamp(0, 1),
              child: DecoratedBox(
                decoration: BoxDecoration(
                  color: color,
                  borderRadius: BorderRadius.circular(height),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
