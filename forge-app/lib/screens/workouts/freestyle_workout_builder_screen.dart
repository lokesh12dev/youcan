import 'package:flutter/material.dart';

import '../../core/storage/offline_vault.dart';
import '../../core/storage/sync_service.dart';
import '../../models/user_role.dart';
import '../../models/workout_models.dart';
import '../../services/api_client.dart';
import '../../visual/tokens/forge_visual_tokens.dart';
import '../../visual/widgets/forge_scaffold.dart';
import 'workout_session_screen.dart';

/// A screen for building a freestyle workout by selecting multiple exercises
/// from the library, then starting the session with them pre-loaded.
class FreestyleWorkoutBuilderScreen extends StatefulWidget {
  const FreestyleWorkoutBuilderScreen({
    super.key,
    required this.api,
    required this.vault,
    required this.sync,
    required this.session,
    required this.historicalSessions,
  });

  final ForgeApiClient api;
  final OfflineVault vault;
  final SyncService sync;
  final ForgeSession session;
  final List<WorkoutSessionRecord> historicalSessions;

  @override
  State<FreestyleWorkoutBuilderScreen> createState() =>
      _FreestyleWorkoutBuilderScreenState();
}

class _FreestyleWorkoutBuilderScreenState
    extends State<FreestyleWorkoutBuilderScreen> {
  final List<FreestyleExercise> _exercises = [];
  bool _loadingDefaults = false;

  static const int _defaultSets = 3;
  static const int _defaultReps = 10;
  static const int _defaultRestSeconds = 90;

  @override
  void initState() {
    super.initState();
    _loadDefaultExercises();
  }

  Future<void> _loadDefaultExercises() async {
    setState(() => _loadingDefaults = true);
    try {
      // Load a few recent/popular exercises as suggestions
      final rows = await widget.api.fetchExercises(section: 'All');
      if (!mounted || rows.isEmpty) return;
      final prMap = {
        for (final pr in WorkoutAnalytics.computePersonalRecords(
              widget.historicalSessions,
            ))
          pr.exerciseKey: pr,
      };
      // Prioritize exercises the user has done before
      final sorted = rows.toList()
        ..sort((a, b) {
          final aKey = (a['name'] ?? '').toString().trim().toLowerCase();
          final bKey = (b['name'] ?? '').toString().trim().toLowerCase();
          final aHasPr = prMap.containsKey(aKey);
          final bHasPr = prMap.containsKey(bKey);
          if (aHasPr && !bHasPr) return -1;
          if (!aHasPr && bHasPr) return 1;
          return 0;
        });
      final suggested = sorted.take(6).toList();
      if (!mounted) return;
      setState(() {
        _exercises.addAll(suggested.map((e) => FreestyleExercise(
              id: e['id']?.toString() ?? '',
              name: (e['name'] ?? 'Exercise').toString(),
              targetSets: _defaultSets,
              targetReps: _defaultReps,
              restSeconds: _defaultRestSeconds,
            )));
      });
    } catch (_) {
      // Default loading is optional; user can always build their own.
    } finally {
      if (mounted) setState(() => _loadingDefaults = false);
    }
  }

  Future<void> _openExercisePicker() async {
    final results = await Navigator.of(context).push<List<Map<String, dynamic>>>(
      MaterialPageRoute(
        builder: (_) => _FreestyleExercisePicker(
          api: widget.api,
          vault: widget.vault,
          sync: widget.sync,
          session: widget.session,
          initialSelection: _exercises.map((e) => e.id).where((id) => id.isNotEmpty).toSet(),
        ),
      ),
    );
    if (!mounted || results == null || results.isEmpty) return;
    final prMap = {
      for (final pr in WorkoutAnalytics.computePersonalRecords(
            widget.historicalSessions,
          ))
        pr.exerciseKey: pr,
    };
    setState(() {
      for (final result in results) {
        final name = result['name'] as String? ?? 'Exercise';
        final id = result['id'] as String? ?? '';
        // Check if already added
        if (_exercises.any((e) => e.id == id && id.isNotEmpty)) continue;
        final key = name.trim().toLowerCase();
        final pr = prMap[key];
        _exercises.add(FreestyleExercise(
          id: id,
          name: name,
          targetSets: _defaultSets,
          targetReps: pr?.suggestedReps ?? _defaultReps,
          restSeconds: _defaultRestSeconds,
        ));
      }
    });
  }

  void _removeExercise(int index) {
    setState(() => _exercises.removeAt(index));
  }

  void _reorderExercises(int oldIndex, int newIndex) {
    setState(() {
      if (newIndex > oldIndex) newIndex--;
      final item = _exercises.removeAt(oldIndex);
      _exercises.insert(newIndex, item);
    });
  }

  Future<void> _editExerciseDetails(int index) async {
    final ex = _exercises[index];
    final setsCtrl = TextEditingController(text: ex.targetSets.toString());
    final repsCtrl = TextEditingController(text: ex.targetReps.toString());
    final restCtrl = TextEditingController(text: ex.restSeconds.toString());

    final result = await showDialog<({int sets, int reps, int rest})>(
      context: context,
      builder: (_) => AlertDialog(
        title: Text('Set details for ${ex.name}'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            TextField(
              controller: setsCtrl,
              keyboardType: TextInputType.number,
              decoration: const InputDecoration(labelText: 'Sets', suffixText: '×'),
            ),
            TextField(
              controller: repsCtrl,
              keyboardType: TextInputType.number,
              decoration: const InputDecoration(labelText: 'Reps per set', suffixText: 'reps'),
            ),
            TextField(
              controller: restCtrl,
              keyboardType: TextInputType.number,
              decoration: const InputDecoration(labelText: 'Rest', suffixText: 'seconds'),
            ),
          ],
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context), child: const Text('Cancel')),
          FilledButton(
            onPressed: () {
              final sets = int.tryParse(setsCtrl.text) ?? ex.targetSets;
              final reps = int.tryParse(repsCtrl.text) ?? ex.targetReps;
              final rest = int.tryParse(restCtrl.text) ?? ex.restSeconds;
              Navigator.pop(context, (sets: sets, reps: reps, rest: rest));
            },
            child: const Text('Save'),
          ),
        ],
      ),
    );
    if (result != null && mounted) {
      setState(() {
        _exercises[index] = FreestyleExercise(
          id: ex.id,
          name: ex.name,
          targetSets: result.sets.clamp(1, 20),
          targetReps: result.reps.clamp(1, 50),
          restSeconds: result.rest.clamp(15, 300),
        );
      });
    }
  }

  void _startWorkout() {
    if (_exercises.isEmpty) return;

    final prMap = {
      for (final pr in WorkoutAnalytics.computePersonalRecords(
            widget.historicalSessions,
          ))
        pr.exerciseKey: pr,
    };

    final sessionRecord = WorkoutSessionRecord(
      id: widget.sync.generateClientId('workout'),
      clientId: widget.sync.generateClientId('workout'),
      title: 'Freestyle Workout',
      category: WorkoutCategory.fullBody,
      status: WorkoutStatus.inProgress,
      workoutDate: WorkoutAnalytics.formatDateKey(DateTime.now()),
      startedAt: DateTime.now(),
      durationSeconds: 0,
      estimatedCaloriesBurned: 0,
      totalWorkingSets: 0,
      totalVolumeKg: 0,
      exercises: _exercises.map((e) {
        final key = e.name.trim().toLowerCase();
        final pr = prMap[key];
        final suggestedWeight = pr?.suggestedWeightKg ?? 0.0;
        return WorkoutExerciseItem(
          exerciseId: e.id.isEmpty ? null : e.id,
          exerciseName: e.name,
          restSeconds: e.restSeconds,
          sets: List.generate(e.targetSets, (i) => WorkoutSetItem(
            setNumber: i + 1,
            weightKg: suggestedWeight,
            reps: e.targetReps,
          )),
        );
      }).toList(),
      syncStatus: 'pending',
    );

    Navigator.of(context).pushReplacement(
      MaterialPageRoute(
        builder: (_) => WorkoutSessionScreen(
          session: widget.session,
          api: widget.api,
          vault: widget.vault,
          sync: widget.sync,
          historicalSessions: widget.historicalSessions,
          initialWorkout: sessionRecord,
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final totalSets = _exercises.fold<int>(0, (sum, e) => sum + e.targetSets);

    return ForgeScaffold(
      title: 'Freestyle Workout',
      subtitle: _exercises.isEmpty
          ? 'Pick exercises to build your session'
          : '$_exercises.length exercises · $totalSets sets',
      actions: [
        if (_exercises.isNotEmpty)
          FilledButton.icon(
            icon: const Icon(Icons.play_arrow),
            label: const Text('Start Workout'),
            onPressed: _startWorkout,
          ),
      ],
      body: _exercises.isEmpty && !_loadingDefaults
          ? _buildEmptyState()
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
            Icon(Icons.fitness_center, size: 64, color: ForgeVisual.lime.withValues(alpha: 0.5)),
            const SizedBox(height: 16),
            Text(
              'No exercises selected',
              style: ForgeVisual.title.copyWith(color: ForgeVisual.textSecondary),
              textAlign: TextAlign.center,
            ),
            const SizedBox(height: 8),
            Text(
              'Tap + to add exercises from the library, then press Start Workout.',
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
    final totalSets = _exercises.fold<int>(0, (sum, e) => sum + e.targetSets);

    return Column(
      children: [
        if (_loadingDefaults)
          const LinearProgressIndicator(minHeight: 2),
        Container(
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 8),
          color: cs.surfaceContainerHighest.withValues(alpha: 0.3),
          child: Row(
            children: [
              Icon(Icons.fitness_center, color: ForgeVisual.lime, size: 20),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  '${_exercises.length} exercise${_exercises.length == 1 ? '' : 's'} · $totalSets total sets',
                  style: ForgeVisual.body.copyWith(fontWeight: FontWeight.w600),
                  overflow: TextOverflow.ellipsis,
                ),
              ),
            ],
          ),
        ),
        Expanded(
          child: ReorderableListView.builder(
            padding: const EdgeInsets.all(16),
            itemCount: _exercises.length,
            onReorderItem: (int oldIndex, int newIndex) {
              _reorderExercises(oldIndex, newIndex);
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
                  subtitle: Text(
                    '${ex.targetSets} × ${ex.targetReps} reps · ${ex.restSeconds}s rest',
                  ),
                  trailing: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      IconButton(
                        icon: const Icon(Icons.edit_outlined),
                        onPressed: () => _editExerciseDetails(index),
                        tooltip: 'Edit sets/reps/rest',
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
        SafeArea(
          top: false,
          child: Padding(
            padding: const EdgeInsets.fromLTRB(16, 8, 16, 16),
            child: Row(
              children: [
                Expanded(
                  child: OutlinedButton.icon(
                    icon: const Icon(Icons.add),
                    label: const Text('Add more exercises'),
                    onPressed: _openExercisePicker,
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: FilledButton.icon(
                    icon: const Icon(Icons.play_arrow),
                    label: const Text('Start Workout'),
                    onPressed: _exercises.isEmpty ? null : _startWorkout,
                    style: FilledButton.styleFrom(
                      backgroundColor: ForgeVisual.lime,
                      foregroundColor: ForgeVisual.onLime,
                    ),
                  ),
                ),
              ],
            ),
          ),
        ),
      ],
    );
  }
}

class FreestyleExercise {
  FreestyleExercise({
    required this.id,
    required this.name,
    required this.targetSets,
    required this.targetReps,
    required this.restSeconds,
  });

  final String id;
  final String name;
  final int targetSets;
  final int targetReps;
  final int restSeconds;
}

/// Internal picker screen that wraps ExercisesTab in multi-select mode.
class _FreestyleExercisePicker extends StatefulWidget {
  const _FreestyleExercisePicker({
    required this.api,
    required this.vault,
    required this.sync,
    required this.session,
    required this.initialSelection,
  });

  final ForgeApiClient api;
  final OfflineVault? vault;
  final SyncService? sync;
  final ForgeSession? session;
  final Set<String> initialSelection;

  @override
  State<_FreestyleExercisePicker> createState() => _FreestyleExercisePickerState();
}

class _FreestyleExercisePickerState extends State<_FreestyleExercisePicker> {
  final Set<String> _selectedIds = <String>{};
  final List<Map<String, dynamic>> _selectedExercises = [];

  // Exercise fetching state (mirrors ExercisesTab)
  final _searchController = TextEditingController();
  late String _selectedSection = 'All';
  bool _loading = false;
  String? _errorText;
  List<Map<String, dynamic>> _exercises = [];
  String _selectedEquipment = 'All';
  int _loadGeneration = 0;
  bool _favoritesOnly = false;
  final Set<String> _favoriteIds = <String>{};
  bool _favoriteBusy = false;

  static const _equipmentFilters = <String>[
    'All',
    'Dumbbell',
    'Barbell',
    'Machine',
    'Bodyweight',
    'Kettlebell',
    'Bands',
  ];

  static const _sections = <String>[
    'All',
    '01 Chest',
    '02 Back',
    '03 Shoulders',
    '04 Arms',
    '05 Legs and Glutes',
    '06 Core',
    '07 Conditioning and Swimming',
    '08 Mobility',
    '09 Compound and Combined Workouts',
    '10 Reference Graphics',
  ];

  String _cleanSectionLabel(String raw) => raw.replaceFirst(RegExp(r'^\d+\s+'), '');

  List<Map<String, dynamic>> get _visibleExercises {
    final rows = _favoritesOnly
        ? _exercises.where((ex) => _favoriteIds.contains(ex['id']?.toString())).toList()
        : _exercises;
    if (_selectedEquipment == 'All') return rows;
    final key = _selectedEquipment.toLowerCase();
    return rows.where((ex) {
      final hay = [
        ex['equipment'],
        ex['name'],
        ex['analysis'],
      ].whereType<Object>().map((e) => e.toString().toLowerCase()).join(' ');
      if (key == 'bands') return hay.contains('band');
      if (key == 'machine') {
        return hay.contains('machine') ||
            hay.contains('cable') ||
            hay.contains('smith') ||
            hay.contains('pulldown');
      }
      if (key == 'bodyweight') {
        return hay.contains('bodyweight') ||
            hay.contains('push-up') ||
            hay.contains('pull-up') ||
            hay.contains('plank') ||
            hay.contains('dip');
      }
      return hay.contains(key);
    }).toList();
  }

  @override
  void initState() {
    super.initState();
    _selectedIds.addAll(widget.initialSelection);
    _loadFavorites();
    _loadExercises();
  }

  Future<void> _loadFavorites() async {
    try {
      final rows = await widget.api.fetchExerciseFavorites();
      if (!mounted) return;
      setState(() {
        _favoriteIds
          ..clear()
          ..addAll(
            rows
                .map((row) => row['exerciseId']?.toString() ?? '')
                .where((id) => id.isNotEmpty),
          );
      });
    } on ApiException {
      // Favorites are additive; the library stays fully usable without them.
    }
  }

  Future<void> _toggleFavorite(String exerciseId) async {
    if (exerciseId.isEmpty || _favoriteBusy) return;
    final wasFavorite = _favoriteIds.contains(exerciseId);
    setState(() {
      _favoriteBusy = true;
      if (wasFavorite) {
        _favoriteIds.remove(exerciseId);
      } else {
        _favoriteIds.add(exerciseId);
      }
    });
    try {
      await widget.api.setExerciseFavorite(exerciseId, !wasFavorite);
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() {
        if (wasFavorite) {
          _favoriteIds.add(exerciseId);
        } else {
          _favoriteIds.remove(exerciseId);
        }
      });
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.message)));
    } finally {
      if (mounted) setState(() => _favoriteBusy = false);
    }
  }

  Future<void> _loadExercises() async {
    final generation = ++_loadGeneration;
    setState(() {
      _loading = true;
      _errorText = null;
    });
    final section = _favoritesOnly ? 'All' : _selectedSection;
    final query = _searchController.text.trim();
    try {
      final rows = await widget.api.fetchExercises(
        section: section,
        query: query,
      );
      if (!mounted || generation != _loadGeneration) return;
      setState(() {
        _exercises = rows;
        _loading = false;
      });
    } on ApiException catch (e) {
      if (!mounted || generation != _loadGeneration) return;
      if (e.isNetworkError && widget.vault != null) {
        var cached = widget.vault!.loadJsonList(
          section == 'All' ? 'exercises_all_cache' : 'exercises_sec_$section',
        );
        if (cached.isEmpty && section != 'All') {
          cached = widget.vault!.loadJsonList('exercises_all_cache').where((row) {
            return (row['section'] ?? '').toString() == section;
          }).toList();
        }
        if (query.isNotEmpty) {
          final q = query.toLowerCase();
          cached = cached.where((row) {
            final hay = [row['name'], row['muscleSection'], row['analysis']]
                .whereType<Object>()
                .map((x) => x.toString().toLowerCase())
                .join(' ');
            return hay.contains(q);
          }).toList();
        }
        if (cached.isNotEmpty) {
          setState(() {
            _exercises = cached;
            _errorText = 'Offline mode — showing cached exercises.';
            _loading = false;
          });
          return;
        }
      }
      setState(() {
        _errorText = e.message;
        _loading = false;
      });
    }
  }

  void _toggleSelection(Map<String, dynamic> exercise) {
    final id = exercise['id']?.toString() ?? '';
    final name = (exercise['name'] ?? 'Exercise').toString();
    if (id.isEmpty) return;

    setState(() {
      if (_selectedIds.contains(id)) {
        _selectedIds.remove(id);
        _selectedExercises.removeWhere((e) => e['id'] == id);
      } else {
        _selectedIds.add(id);
        _selectedExercises.add({'id': id, 'name': name});
      }
    });
  }

  void _confirmSelection() {
    Navigator.of(context).pop(_selectedExercises);
  }

  @override
  void dispose() {
    _searchController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    final hasSelection = _selectedExercises.isNotEmpty;

    return ForgeScaffold(
      title: 'Pick Exercises',
      subtitle: hasSelection ? '${_selectedExercises.length} selected' : 'Tap exercises to add',
      actions: [
        if (hasSelection)
          TextButton(
            onPressed: _confirmSelection,
            child: Text('Done (${_selectedExercises.length})',
                style: TextStyle(fontWeight: FontWeight.w700, color: ForgeVisual.lime)),
          ),
      ],
      body: Column(
        children: [
          if (hasSelection)
            Container(
              height: 72,
              padding: const EdgeInsets.symmetric(horizontal: 16),
              color: cs.surfaceContainerHighest.withValues(alpha: 0.3),
              child: ListView.separated(
                scrollDirection: Axis.horizontal,
                itemCount: _selectedExercises.length,
                separatorBuilder: (_, _) => const SizedBox(width: 8),
                itemBuilder: (_, i) {
                  final ex = _selectedExercises[i];
                  return Chip(
                    label: Text(ex['name'] as String),
                    deleteIcon: const Icon(Icons.close, size: 16),
                    onDeleted: () => _toggleSelection(ex),
                    backgroundColor: ForgeVisual.lime.withValues(alpha: 0.15),
                    labelStyle: TextStyle(color: ForgeVisual.lime, fontWeight: FontWeight.w600),
                  );
                },
              ),
            ),
          // Search field
          Padding(
            padding: const EdgeInsets.fromLTRB(18, 0, 18, 8),
            child: TextField(
              controller: _searchController,
              decoration: InputDecoration(
                hintText: 'Search exercises, muscles, or equipment...',
                prefixIcon: const Icon(Icons.search),
                isDense: true,
                border: const OutlineInputBorder(
                  borderRadius: BorderRadius.all(Radius.circular(14)),
                ),
                suffixIcon: IconButton(
                  icon: const Icon(Icons.arrow_forward),
                  onPressed: _loadExercises,
                ),
              ),
              onSubmitted: (_) => _loadExercises(),
            ),
          ),
          // Section tabs
          SizedBox(
            height: 44,
            child: ListView.separated(
              padding: const EdgeInsets.symmetric(horizontal: 18),
              scrollDirection: Axis.horizontal,
              itemCount: _sections.length,
              separatorBuilder: (_, _) => const SizedBox(width: 8),
              itemBuilder: (_, i) {
                final sec = _sections[i];
                final selected = _selectedSection == sec;
                return ChoiceChip(
                  label: Text(_cleanSectionLabel(sec)),
                  selected: selected,
                  selectedColor: ForgeVisual.lime,
                  labelStyle: TextStyle(
                    color: selected ? ForgeVisual.onLime : cs.onSurface,
                    fontWeight: FontWeight.w600,
                  ),
                  onSelected: (_) {
                    setState(() => _selectedSection = sec);
                    _loadExercises();
                  },
                );
              },
            ),
          ),
          // Equipment filters
          SizedBox(
            height: 38,
            child: ListView.separated(
              padding: const EdgeInsets.symmetric(horizontal: 18),
              scrollDirection: Axis.horizontal,
              itemCount: _equipmentFilters.length + 1,
              separatorBuilder: (_, _) => const SizedBox(width: 6),
              itemBuilder: (_, i) {
                if (i == 0) {
                  return FilterChip(
                    avatar: Icon(
                      _favoritesOnly ? Icons.favorite : Icons.favorite_border,
                      size: 16,
                      color: _favoritesOnly ? ForgeVisual.lime : cs.onSurfaceVariant,
                    ),
                    label: const Text('Favorites', style: TextStyle(fontSize: 12)),
                    selected: _favoritesOnly,
                    selectedColor: ForgeVisual.lime.withValues(alpha: 0.25),
                    labelStyle: TextStyle(
                      color: _favoritesOnly ? ForgeVisual.lime : cs.onSurfaceVariant,
                      fontWeight: FontWeight.w700,
                    ),
                    onSelected: (_) {
                      setState(() => _favoritesOnly = !_favoritesOnly);
                      _loadExercises();
                    },
                  );
                }
                final eq = _equipmentFilters[i - 1];
                final selected = _selectedEquipment == eq;
                return FilterChip(
                  label: Text(eq, style: const TextStyle(fontSize: 12)),
                  selected: selected,
                  selectedColor: ForgeVisual.lime.withValues(alpha: 0.25),
                  labelStyle: TextStyle(
                    color: selected ? ForgeVisual.lime : cs.onSurfaceVariant,
                    fontWeight: FontWeight.w700,
                  ),
                  onSelected: (_) => setState(() => _selectedEquipment = eq),
                );
              },
            ),
          ),
          const SizedBox(height: 8),
          // Exercise list
          Expanded(
            child: _loading
                ? const Center(child: CircularProgressIndicator())
                : _errorText != null && _exercises.isEmpty
                    ? Center(
                        child: Padding(
                          padding: const EdgeInsets.all(24),
                          child: Column(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              Icon(
                                Icons.cloud_off,
                                size: 36,
                                color: cs.onSurfaceVariant,
                              ),
                              const SizedBox(height: 8),
                              Text(
                                _errorText!,
                                textAlign: TextAlign.center,
                                style: TextStyle(color: cs.onSurfaceVariant),
                              ),
                              const SizedBox(height: 12),
                              OutlinedButton(onPressed: _loadExercises, child: const Text('Retry')),
                            ],
                          ),
                        ),
                      )
                    : _visibleExercises.isEmpty
                        ? const Center(child: Text('No exercises match these filters.'))
                        : ListView.builder(
                            padding: const EdgeInsets.fromLTRB(18, 4, 18, 24),
                            itemCount: _visibleExercises.length,
                            itemBuilder: (context, index) {
                              final ex = _visibleExercises[index];
                              final id = ex['id']?.toString() ?? '';
                              final name = (ex['name'] ?? 'Exercise').toString();
                              final section = _cleanSectionLabel((ex['section'] ?? 'General').toString());
                              final target = (ex['muscleSection'] ?? ex['primaryMuscles'] ?? 'Target Muscle').toString();
                              final equipmentLabel = (ex['equipment'] ?? '').toString().trim();
                              final metaLine = target.toLowerCase() == section.toLowerCase()
                                  ? (equipmentLabel.isNotEmpty ? '$section · $equipmentLabel' : section)
                                  : '$section · $target';
                              final isSelected = _selectedIds.contains(id);

                              return Card(
                                margin: const EdgeInsets.only(bottom: 12),
                                color: isSelected ? ForgeVisual.lime.withValues(alpha: 0.1) : null,
                                child: CheckboxListTile(
                                  value: isSelected,
                                  onChanged: (_) => _toggleSelection(ex),
                                  title: Text(name, style: TextStyle(fontWeight: FontWeight.w700)),
                                  subtitle: Text(metaLine),
                                  secondary: id.isNotEmpty
                                      ? IconButton(
                                          tooltip: _favoriteIds.contains(id)
                                              ? 'Remove from favorites'
                                              : 'Save to favorites',
                                          onPressed: _favoriteBusy ? null : () => _toggleFavorite(id),
                                          icon: Icon(
                                            _favoriteIds.contains(id)
                                                ? Icons.favorite
                                                : Icons.favorite_border,
                                            color: _favoriteIds.contains(id)
                                                ? ForgeVisual.lime
                                                : cs.onSurfaceVariant,
                                          ),
                                        )
                                      : null,
                                  controlAffinity: ListTileControlAffinity.leading,
                                ),
                              );
                            },
                          ),
          ),
        ],
      ),
    );
  }
}