// Step-by-step cook mode for written recipe methods.
//
// The catalogue's method text is the only source of steps: they are split into
// sentences/lines and numbered, never invented. Durations mentioned in a step
// ("simmer 10 minutes") become an optional countdown. Progress is persisted per
// user + recipe so leaving the screen and coming back resumes where the cook
// stopped.
import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../core/storage/offline_vault.dart';
import '../../visual/tokens/forge_visual_tokens.dart';

class CookStep {
  const CookStep({required this.body, this.duration});

  final String body;
  final Duration? duration;
}

/// Splits a written method into ordered steps. Numbered lines and multiple
/// sentences are respected; a single short sentence stays one step.
List<CookStep> parseCookSteps(String instructions) {
  final normalized = instructions.replaceAll('\r\n', '\n').trim();
  if (normalized.isEmpty) return const [];

  final lines = normalized
      .split(RegExp(r'\n+'))
      .map((line) => line.trim())
      .where((line) => line.isNotEmpty)
      .toList(growable: false);

  final raw = <String>[];
  if (lines.length > 1) {
    raw.addAll(lines);
  } else {
    final sentences = normalized
        .split(RegExp(r'(?<=[.!?])\s+'))
        .map((sentence) => sentence.trim())
        .where((sentence) => sentence.isNotEmpty)
        .toList(growable: false);
    raw.addAll(sentences.length > 1 ? sentences : [normalized]);
  }

  final cleaned = <String>[];
  for (final line in raw) {
    final numbered = RegExp(
      r'^(?:step\s*)?\d+\s*[\).:\-]\s*',
      caseSensitive: false,
    ).firstMatch(line);
    final body = (numbered == null ? line : line.substring(numbered.end)).trim();
    if (body.isNotEmpty) cleaned.add(body);
  }

  return [
    for (final body in cleaned)
      CookStep(body: body, duration: parseStepDuration(body)),
  ];
}

/// Reads "10 minutes", "5-7 mins", "90 seconds" or "1 hour" from a step.
/// Ranges use the upper bound so the timer does not undercook the food.
Duration? parseStepDuration(String text) {
  final match = RegExp(
    r'(\d+)(?:\s*(?:-|–|to)\s*(\d+))?\s*(hours?|hrs?|minutes?|mins?|seconds?|secs?)',
    caseSensitive: false,
  ).firstMatch(text);
  if (match == null) return null;
  final value = int.tryParse(match.group(2) ?? match.group(1)!);
  if (value == null || value <= 0) return null;
  final unit = match.group(3)!.toLowerCase();
  final seconds = unit.startsWith('h')
      ? value * 3600
      : unit.startsWith('m')
          ? value * 60
          : value;
  if (seconds > 6 * 3600) return null;
  return Duration(seconds: seconds);
}

class CookModeScreen extends StatefulWidget {
  const CookModeScreen({
    super.key,
    required this.recipeId,
    required this.recipeTitle,
    required this.instructions,
    this.vault,
    this.userId,
  });

  final String recipeId;
  final String recipeTitle;
  final String instructions;
  final OfflineVault? vault;
  final String? userId;

  @override
  State<CookModeScreen> createState() => _CookModeScreenState();
}

class _CookModeScreenState extends State<CookModeScreen> {
  late final List<CookStep> _steps = parseCookSteps(widget.instructions);
  int _index = 0;
  final Set<int> _done = <int>{};
  Timer? _timer;
  int _remainingSeconds = 0;
  bool _running = false;

  String get _progressKey =>
      'cook_progress_${widget.userId ?? 'local'}_${widget.recipeId}';

  CookStep? get _step =>
      _steps.isEmpty ? null : _steps[_index.clamp(0, _steps.length - 1)];

  @override
  void initState() {
    super.initState();
    final saved = widget.vault?.loadJsonMap(_progressKey);
    if (saved != null) {
      final step = (saved['step'] as num?)?.toInt() ?? 0;
      _index = step.clamp(0, _steps.isEmpty ? 0 : _steps.length - 1);
      final done = saved['done'];
      if (done is List) {
        _done.addAll(done.whereType<num>().map((value) => value.toInt()));
      }
    }
    _resetTimerForStep();
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  void _resetTimerForStep() {
    _timer?.cancel();
    _timer = null;
    _running = false;
    _remainingSeconds = _step?.duration?.inSeconds ?? 0;
  }

  Future<void> _persist() async {
    final vault = widget.vault;
    if (vault == null) return;
    await vault.saveJsonMap(_progressKey, {
      'step': _index,
      'done': _done.toList(growable: false),
      'updatedAt': DateTime.now().toIso8601String(),
    });
  }

  void _goTo(int index) {
    if (_steps.isEmpty) return;
    if (index < 0 || index >= _steps.length) return;
    setState(() {
      _index = index;
      _resetTimerForStep();
    });
    _persist();
  }

  void _toggleDone() {
    if (_step == null) return;
    setState(() {
      if (!_done.add(_index)) _done.remove(_index);
    });
    _persist();
    _maybeOfferFinish();
  }

  void _maybeOfferFinish() {
    if (_steps.isEmpty || _done.length < _steps.length) return;
    unawaited(_finish());
  }

  Future<void> _finish() async {
    _timer?.cancel();
    await widget.vault?.saveJsonMap(_progressKey, {
      'step': _steps.length - 1,
      'done': _done.toList(growable: false),
      'completedAt': DateTime.now().toIso8601String(),
    });
    if (!mounted) return;
    await showDialog<void>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Cooking complete'),
        content: Text(
          'All ${_steps.length} steps are marked done. Progress for '
          '"${widget.recipeTitle}" is saved, so reopening cook mode resumes '
          'at the last step.',
        ),
        actions: [
          FilledButton(
            onPressed: () => Navigator.pop(ctx),
            child: const Text('Done'),
          ),
        ],
      ),
    );
  }

  void _startOrPauseTimer() {
    final step = _step;
    if (step?.duration == null) return;
    if (_running) {
      _timer?.cancel();
      setState(() => _running = false);
      return;
    }
    if (_remainingSeconds <= 0) _remainingSeconds = step!.duration!.inSeconds;
    setState(() => _running = true);
    _timer = Timer.periodic(const Duration(seconds: 1), (timer) {
      if (!mounted) {
        timer.cancel();
        return;
      }
      if (_remainingSeconds <= 1) {
        timer.cancel();
        setState(() {
          _remainingSeconds = 0;
          _running = false;
        });
        HapticFeedback.mediumImpact();
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Timer finished. Check your dish.')),
        );
        return;
      }
      setState(() => _remainingSeconds -= 1);
    });
  }

  void _resetTimer() {
    final duration = _step?.duration;
    if (duration == null) return;
    _timer?.cancel();
    setState(() {
      _running = false;
      _remainingSeconds = duration.inSeconds;
    });
  }

  String _clock(int seconds) {
    final minutes = seconds ~/ 60;
    final rest = seconds % 60;
    return '$minutes:${rest.toString().padLeft(2, '0')}';
  }

  @override
  Widget build(BuildContext context) {
    final step = _step;
    final progress = _steps.isEmpty ? 0.0 : _done.length / _steps.length;
    return Scaffold(
      backgroundColor: ForgeVisual.canvas,
      appBar: AppBar(
        backgroundColor: ForgeVisual.canvas,
        foregroundColor: ForgeVisual.textPrimary,
        title: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text('Cook mode', style: TextStyle(fontSize: 16)),
            Text(
              widget.recipeTitle,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: ForgeVisual.label.copyWith(
                color: ForgeVisual.textTertiary,
                fontSize: 11,
              ),
            ),
          ],
        ),
      ),
      body: SafeArea(
        child: step == null
            ? Center(
                child: Padding(
                  padding: const EdgeInsets.all(28),
                  child: Text(
                    'This recipe has no written method, so there are no cook '
                    'steps to walk through.',
                    textAlign: TextAlign.center,
                    style: ForgeVisual.bodyMuted,
                  ),
                ),
              )
            : Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  LinearProgressIndicator(
                    value: progress,
                    minHeight: 4,
                    backgroundColor: ForgeVisual.surfaceHigh,
                    color: ForgeVisual.lime,
                  ),
                  Padding(
                    padding: const EdgeInsets.fromLTRB(20, 14, 20, 0),
                    child: Row(
                      children: [
                        Text(
                          'Step ${_index + 1} of ${_steps.length}',
                          style: ForgeVisual.label.copyWith(
                            color: ForgeVisual.textSecondary,
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                        const Spacer(),
                        Text(
                          '${_done.length} done',
                          style: ForgeVisual.label.copyWith(
                            color: ForgeVisual.textTertiary,
                            fontSize: 11,
                          ),
                        ),
                      ],
                    ),
                  ),
                  Expanded(
                    child: SingleChildScrollView(
                      padding: const EdgeInsets.fromLTRB(20, 18, 20, 24),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          Container(
                            padding: const EdgeInsets.all(18),
                            decoration: BoxDecoration(
                              color: ForgeVisual.canvasRaised,
                              borderRadius: BorderRadius.circular(18),
                              border: Border.all(color: ForgeVisual.hairline),
                            ),
                            child: Text(
                              step.body,
                              style: ForgeVisual.body.copyWith(
                                fontSize: 17,
                                height: 1.5,
                              ),
                            ),
                          ),
                          if (step.duration != null) ...[
                            const SizedBox(height: 18),
                            Container(
                              padding: const EdgeInsets.all(16),
                              decoration: BoxDecoration(
                                color: ForgeVisual.surface,
                                borderRadius: BorderRadius.circular(18),
                              ),
                              child: Column(
                                children: [
                                  Text(
                                    _clock(_remainingSeconds),
                                    style: ForgeVisual.headline.copyWith(
                                      fontSize: 40,
                                      color: _remainingSeconds == 0 &&
                                              !_running
                                          ? ForgeVisual.lime
                                          : ForgeVisual.textPrimary,
                                      fontFeatures: const [
                                        FontFeature.tabularFigures(),
                                      ],
                                    ),
                                  ),
                                  Text(
                                    _remainingSeconds == 0 && !_running
                                        ? 'Timer finished'
                                        : 'Timer from this step',
                                    style: ForgeVisual.label.copyWith(
                                      color: ForgeVisual.textTertiary,
                                      fontSize: 11,
                                    ),
                                  ),
                                  const SizedBox(height: 12),
                                  Row(
                                    mainAxisAlignment: MainAxisAlignment.center,
                                    children: [
                                      FilledButton.icon(
                                        key: const Key('cook-timer-toggle'),
                                        onPressed: _startOrPauseTimer,
                                        icon: Icon(
                                          _running
                                              ? Icons.pause
                                              : Icons.play_arrow,
                                          size: 18,
                                        ),
                                        label: Text(
                                          _running ? 'Pause' : 'Start timer',
                                        ),
                                      ),
                                      const SizedBox(width: 10),
                                      IconButton(
                                        key: const Key('cook-timer-reset'),
                                        tooltip: 'Reset timer',
                                        onPressed: _resetTimer,
                                        icon: const Icon(Icons.refresh),
                                      ),
                                    ],
                                  ),
                                ],
                              ),
                            ),
                          ],
                        ],
                      ),
                    ),
                  ),
                  Padding(
                    padding: const EdgeInsets.fromLTRB(20, 8, 20, 18),
                    child: Column(
                      children: [
                        SizedBox(
                          width: double.infinity,
                          child: FilledButton.icon(
                            key: const Key('cook-toggle-done'),
                            onPressed: _toggleDone,
                            icon: Icon(
                              _done.contains(_index)
                                  ? Icons.check_circle
                                  : Icons.check_circle_outline,
                              size: 19,
                            ),
                            label: Text(
                              _done.contains(_index)
                                  ? 'Marked done — undo'
                                  : 'Mark step done',
                            ),
                          ),
                        ),
                        const SizedBox(height: 8),
                        Row(
                          children: [
                            Expanded(
                              child: OutlinedButton(
                                key: const Key('cook-previous'),
                                onPressed: _index == 0
                                    ? null
                                    : () => _goTo(_index - 1),
                                child: const Text('Previous'),
                              ),
                            ),
                            const SizedBox(width: 10),
                            Expanded(
                              child: OutlinedButton(
                                key: const Key('cook-next'),
                                onPressed: _index >= _steps.length - 1
                                    ? null
                                    : () => _goTo(_index + 1),
                                child: const Text('Next'),
                              ),
                            ),
                          ],
                        ),
                        if (_done.length == _steps.length) ...[
                          const SizedBox(height: 8),
                          SizedBox(
                            width: double.infinity,
                            child: TextButton(
                              onPressed: _finish,
                              child: const Text('Finish cooking'),
                            ),
                          ),
                        ],
                      ],
                    ),
                  ),
                ],
              ),
      ),
    );
  }
}
