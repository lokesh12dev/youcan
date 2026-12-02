import 'dart:math' as math;

class _LowPassFilter {
  double? _y;

  double filter(double value, double alpha) {
    final prev = _y;
    final result = prev == null ? value : (alpha * value) + ((1.0 - alpha) * prev);
    _y = result;
    return result;
  }

  void reset() => _y = null;
}

/// Velocity-adaptive 1€ (One Euro) filter for smoothing noisy pose landmarks
/// without introducing lag during fast concentric repetitions.
class OneEuroFilter {
  OneEuroFilter({
    this.freq = 30.0,
    this.minCutoff = 1.0,
    this.beta = 0.05,
    this.dCutoff = 1.0,
  });

  final double freq;
  final double minCutoff;
  final double beta;
  final double dCutoff;

  double? _xPrev;
  final _xFilter = _LowPassFilter();
  final _dxFilter = _LowPassFilter();

  double _alpha(double cutoff) {
    final tau = 1.0 / (2.0 * math.pi * cutoff);
    final te = 1.0 / freq;
    return 1.0 / (1.0 + tau / te);
  }

  double filter(double x) {
    final dx = _xPrev == null ? 0.0 : (x - _xPrev!) * freq;
    final edx = _dxFilter.filter(dx, _alpha(dCutoff));
    final cutoff = minCutoff + beta * edx.abs();
    final filtered = _xFilter.filter(x, _alpha(cutoff));
    _xPrev = x;
    return filtered;
  }

  void reset() {
    _xPrev = null;
    _xFilter.reset();
    _dxFilter.reset();
  }
}
