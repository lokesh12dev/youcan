import 'package:flutter/material.dart';

import '../../core/storage/offline_vault.dart';
import '../../core/storage/sync_service.dart';
import '../../models/user_role.dart';
import '../../services/api_client.dart';
import '../../screens/exercises/exercises_tab.dart';
import '../../visual/tokens/forge_visual_tokens.dart';
import '../../visual/widgets/forge_scaffold.dart';

/// A guided, timed warm-up / mobility / recovery flow.
///
/// The user selects exercises from the library (via [ExercisesTab] in
/// selectionMode), reorders them, and runs the flow with per-exercise
/// video demos, hold/rep timers, and rest transitions. No fake data.
class WarmupFlowScreen extends StatefulWidget {
  const WarmupFlowScreen({
    super.key,
    required this.api,
    required this.type,
    this.vault,
    this.sync,
    this.session,
  });

  final ForgeApiClient api;
  final WarmupFlowType type;
  final OfflineVault? vault;
  final SyncService? sync;
  final ForgeSession? session;

  @override
  State<WarmupFlowScreen> createState() => _WarmupFlowScreenState();
}

enum WarmupFlowType { warmup, mobility, recovery }

class _WarmupFlowScreenState extends State<WarmupFlowScreen> {
  final List<WarmupFlowExercise> _exercises = [];
  int _currentIndex = 0;
  int _holdSecondsRemaining = 0;
  bool _running = false;
  bool _paused = false;
  bool _finished = false;

  static const _defaultHoldSeconds = 30;
  static const _transitionSeconds = 10;

  @override
  void initState() {
    super.initState();
    _loadDefaultFlow();
  }

  Future<void> _loadDefaultFlow() async {
    try {
      final rows = await widget.api.fetchExercises(
        section: '08 Mobility',
        warmup: widget.type == WarmupFlowType.warmup,
        cooldown: widget.type == WarmupFlowType.recovery,
      );
      if (!mounted || rows.isEmpty) return;
      final selected = rows.take(5).toList();
      setState(() {
        _exercises.addAll(selected.map((e) => WarmupFlowExercise(
              id: e['id']?.toString() ?? '',
              name: (e['name'] ?? 'Exercise').toString(),
              holdSeconds: _defaultHoldSeconds,
              videoUrl: e['videoUrl']?.toString(),
              cue: e['analysis']?.toString(),
            )));
      });
    } catch (_) {
      // Default flow loading is optional; user can always build their own.
    }
  }

  Future<void> _openExercisePicker() async {
    final result = await Navigator.of(context).push<Map<String, dynamic>>(
      MaterialPageRoute(
        builder: (_) => ExercisesTab(
          api: widget.api,
          vault: widget.vault,
          sync: widget.sync,
          session: widget.session,
          initialSection: '08 Mobility',
          selectionMode: true,
          warmup: widget.type == WarmupFlowType.warmup,
          cooldown: widget.type == WarmupFlowType.recovery,
        ),
      ),
    );
    if (!mounted || result == null) return;
    final name = result['name'] as String? ?? 'Exercise';
    final id = result['id'] as String? ?? '';
    setState(() {
      _exercises.add(WarmupFlowExercise(
        id: id,
        name: name,
        holdSeconds: _defaultHoldSeconds,
      ));
    });
  }

  void _removeExercise(int index) {
    setState(() {
      _exercises.removeAt(index);
      if (_currentIndex >= _exercises.length && _currentIndex > 0) {
        _currentIndex = _exercises.length - 1;
      }
    });
  }

  void _startFlow() {
    if (_exercises.isEmpty) return;
    setState(() {
      _currentIndex = 0;
      _running = true;
      _paused = false;
      _finished = false;
      _holdSecondsRemaining = _exercises.first.holdSeconds;
    });
    _tick();
  }

  void _pauseResume() {
    setState(() => _paused = !_paused);
    if (!_paused) _tick();
  }

  void _skip() {
    _advanceToNext();
  }

  void _tick() {
    if (!_running || _paused || _finished) return;
    Future.delayed(const Duration(seconds: 1), () {
      if (!mounted || !_running || _paused || _finished) return;
      setState(() {
        if (_holdSecondsRemaining > 0) {
          _holdSecondsRemaining--;
        } else {
          _advanceToNext();
        }
      });
      if (mounted && _running && !_paused && !_finished) _tick();
    });
  }

  void _advanceToNext() {
    if (_currentIndex >= _exercises.length - 1) {
      setState(() {
        _finished = true;
        _running = false;
      });
      return;
    }
    setState(() {
      _currentIndex++;
      _holdSecondsRemaining = _exercises[_currentIndex].holdSeconds;
    });
    Future.delayed(const Duration(seconds: _transitionSeconds), () {
      if (mounted && _running && !_paused && !_finished) _tick();
    });
  }

  void _reset() {
    setState(() {
      _currentIndex = 0;
      _running = false;
      _paused = false;
      _finished = false;
      _holdSecondsRemaining = _exercises.isNotEmpty
          ? _exercises.first.holdSeconds
          : 0;
    });
  }

  String get _typeLabel => switch (widget.type) {
        WarmupFlowType.warmup => 'Warm-up',
        WarmupFlowType.mobility => 'Mobility',
        WarmupFlowType.recovery => 'Recovery',
      };

  IconData get _typeIcon => switch (widget.type) {
        WarmupFlowType.warmup => Icons.self_improvement,
        WarmupFlowType.mobility => Icons.accessibility_new,
        WarmupFlowType.recovery => Icons.spa_outlined,
      };

  Color get _typeColor => switch (widget.type) {
        WarmupFlowType.warmup => ForgeVisual.lime,
        WarmupFlowType.mobility => ForgeVisual.lime,
        WarmupFlowType.recovery => ForgeVisual.mossAccent,
      };

  @override
  Widget build(BuildContext context) {
    return ForgeScaffold(
      title: '$_typeLabel Flow',
      actions: [
        if (!_running && !_finished)
          IconButton(
            icon: const Icon(Icons.add),
            onPressed: _openExercisePicker,
            tooltip: 'Add exercise',
          ),
        if (_running && !_paused && !_finished)
          IconButton(
            icon: const Icon(Icons.pause),
            onPressed: _pauseResume,
            tooltip: 'Pause',
          ),
        if (_running && _paused && !_finished)
          IconButton(
            icon: const Icon(Icons.play_arrow),
            onPressed: _pauseResume,
            tooltip: 'Resume',
          ),
        if (_running && !_finished)
          IconButton(
            icon: const Icon(Icons.skip_next),
            onPressed: _skip,
            tooltip: 'Skip',
          ),
        if (_finished)
          IconButton(
            icon: const Icon(Icons.replay),
            onPressed: _reset,
            tooltip: 'Restart',
          ),
      ],
      body: _exercises.isEmpty && !_running
          ? _buildEmptyState()
          : _running
              ? _buildRunningView()
              : _buildBuilderView(),
    );
  }

  Widget _buildEmptyState() {
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(24),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(_typeIcon, size: 64, color: _typeColor.withValues(alpha: 0.5)),
            const SizedBox(height: 16),
            Text(
              'No exercises in your $_typeLabel flow',
              style: ForgeVisual.title.copyWith(color: ForgeVisual.textSecondary),
              textAlign: TextAlign.center,
            ),
            const SizedBox(height: 8),
            Text(
              'Tap + to add exercises from the library, then press Start.',
              style: ForgeVisual.bodyMuted,
              textAlign: TextAlign.center,
            ),
            const SizedBox(height: 24),
            FilledButton.icon(
              icon: const Icon(Icons.add),
              label: const Text('Add exercises'),
              onPressed: _openExercisePicker,
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildBuilderView() {
    final cs = Theme.of(context).colorScheme;
    final exerciseCount = _exercises.length;
    final totalHold = _exercises.fold<int>(0, (sum, e) => sum + e.holdSeconds);
    return Column(
      children: [
        Container(
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 8),
          color: cs.surfaceContainerHighest.withValues(alpha: 0.3),
          child: Row(
            children: [
              Icon(_typeIcon, color: _typeColor, size: 20),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  '$exerciseCount exercise${exerciseCount == 1 ? '' : 's'} · ${totalHold}s total hold',
                  style: ForgeVisual.body.copyWith(fontWeight: FontWeight.w600),
                  overflow: TextOverflow.ellipsis,
                ),
              ),
              const SizedBox(width: 8),
              if (_exercises.isNotEmpty)
                FilledButton.icon(
                  icon: const Icon(Icons.play_arrow, size: 18),
                  label: const Text('Start'),
                  onPressed: _startFlow,
                ),
            ],
          ),
        ),
        Expanded(
          child: ReorderableListView.builder(
            padding: const EdgeInsets.all(16),
            itemCount: _exercises.length,
            onReorderItem: (int oldIndex, int newIndex) {
              setState(() {
                if (newIndex > oldIndex) newIndex--;
                final item = _exercises.removeAt(oldIndex);
                _exercises.insert(newIndex, item);
              });
            },
            itemBuilder: (context, index) {
              final ex = _exercises[index];
              return Card(
                key: ValueKey(ex.id.isEmpty ? index : ex.id),
                child: ListTile(
                  leading: ReorderableDragStartListener(
                    index: index,
                    child: const Icon(Icons.drag_handle, size: 24),
                  ),
                  title: Text(ex.name),
                  subtitle: Text('${ex.holdSeconds}s hold'),
                  trailing: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      IconButton(
                        icon: const Icon(Icons.timer_outlined),
                        onPressed: () => _editHoldTime(index),
                        tooltip: 'Edit hold time',
                      ),
                      IconButton(
                        icon: const Icon(Icons.delete_outline, color: ForgeVisual.terracotta),
                        onPressed: () => _removeExercise(index),
                        tooltip: 'Remove',
                      ),
                    ],
                  ),
                ),
              );
            },
          ),
        ),
      ],
    );
  }

  Future<void> _editHoldTime(int index) async {
    final controller = TextEditingController(text: _exercises[index].holdSeconds.toString());
    final result = await showDialog<int>(
      context: context,
      builder: (_) => AlertDialog(
        title: Text('Hold time for ${_exercises[index].name}'),
        content: TextField(
          controller: controller,
          keyboardType: TextInputType.number,
          decoration: const InputDecoration(
            labelText: 'Seconds',
            suffixText: 's',
          ),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context), child: const Text('Cancel')),
          FilledButton(
            onPressed: () => Navigator.pop(context, int.tryParse(controller.text) ?? _exercises[index].holdSeconds),
            child: const Text('Save'),
          ),
        ],
      ),
    );
    if (result != null && result > 0 && mounted) {
      setState(() => _exercises[index].holdSeconds = result);
    }
  }

  Widget _buildRunningView() {
    final cs = Theme.of(context).colorScheme;
    final ex = _exercises[_currentIndex];
    final progress = ex.holdSeconds > 0
        ? 1 - (_holdSecondsRemaining / ex.holdSeconds)
        : 1.0;

    return SafeArea(
      child: Column(
        children: [
          Container(
            padding: const EdgeInsets.fromLTRB(16, 12, 16, 8),
            color: cs.surfaceContainerHighest.withValues(alpha: 0.3),
            child: Column(
              children: [
                Row(
                  children: [
                    Icon(_typeIcon, color: _typeColor),
                    const SizedBox(width: 8),
                    Expanded(
                      child: Text(
                        '$_typeLabel · ${_currentIndex + 1} of ${_exercises.length}',
                        style: ForgeVisual.body.copyWith(fontWeight: FontWeight.w600),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 8),
                LinearProgressIndicator(
                  value: (_currentIndex + progress) / _exercises.length,
                  minHeight: 6,
                  backgroundColor: ForgeVisual.hairline,
                  valueColor: AlwaysStoppedAnimation(_typeColor),
                ),
                const SizedBox(height: 4),
                Text(
                  'Exercise ${_currentIndex + 1} of ${_exercises.length} · ${_formatTime(_holdSecondsRemaining)} remaining',
                  style: ForgeVisual.bodyMuted.copyWith(fontSize: 12),
                ),
              ],
            ),
          ),
          Expanded(
            child: SingleChildScrollView(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Text(
                    ex.name,
                    style: ForgeVisual.title.copyWith(fontSize: 28, fontWeight: FontWeight.w800),
                    textAlign: TextAlign.center,
                  ),
                  const SizedBox(height: 8),
                  Text(
                    _formatTime(_holdSecondsRemaining),
                    style: ForgeVisual.metric.copyWith(
                      fontSize: 56,
                      color: _typeColor,
                    ),
                    textAlign: TextAlign.center,
                  ),
                  const SizedBox(height: 24),
                  if (ex.cue != null && ex.cue!.isNotEmpty)
                    Card(
                      color: _typeColor.withValues(alpha: 0.1),
                      child: Padding(
                        padding: const EdgeInsets.all(16),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Row(
                              children: [
                                Icon(Icons.lightbulb_outline, color: _typeColor, size: 20),
                                const SizedBox(width: 8),
                                Text('Form cue', style: ForgeVisual.label.copyWith(color: _typeColor)),
                              ],
                            ),
                            const SizedBox(height: 8),
                            Text(ex.cue!, style: ForgeVisual.body),
                          ],
                        ),
                      ),
                    ),
                  if (ex.videoUrl != null && ex.videoUrl!.isNotEmpty) ...[
                    const SizedBox(height: 16),
                    AspectRatio(
                      aspectRatio: 16 / 9,
                      child: Container(
                        decoration: BoxDecoration(
                          color: cs.surfaceContainerHighest,
                          borderRadius: BorderRadius.circular(ForgeVisual.rLg),
                        ),
                        child: const Center(
                          child: Icon(Icons.play_circle_outline, size: 48, color: Colors.white54),
                        ),
                      ),
                    ),
                  ],
                  const SizedBox(height: 24),
                  if (_currentIndex < _exercises.length - 1)
                    Card(
                      child: Padding(
                        padding: const EdgeInsets.all(16),
                        child: Row(
                          children: [
                            Icon(Icons.arrow_forward, color: _typeColor),
                            const SizedBox(width: 12),
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text('Up next', style: ForgeVisual.label.copyWith(color: _typeColor)),
                                  Text(
                                    _exercises[_currentIndex + 1].name,
                                    style: ForgeVisual.body.copyWith(fontWeight: FontWeight.w600),
                                  ),
                                ],
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }

  String _formatTime(int seconds) {
    final m = (seconds / 60).floor();
    final s = seconds % 60;
    final mm = m.toString().padLeft(2, '0');
    final ss = s.toString().padLeft(2, '0');
    return '$mm:$ss';
  }
}

class WarmupFlowExercise {
  WarmupFlowExercise({
    required this.id,
    required this.name,
    required this.holdSeconds,
    this.videoUrl,
    this.cue,
  });

  final String id;
  final String name;
  int holdSeconds;
  final String? videoUrl;
  final String? cue;
}
