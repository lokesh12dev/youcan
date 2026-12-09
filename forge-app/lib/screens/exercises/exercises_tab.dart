import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:video_player/video_player.dart';
import '../../core/storage/offline_vault.dart';
import '../../core/storage/sync_service.dart';
import '../../models/user_role.dart';
import '../../services/api_client.dart';
import '../../theme/forge_theme.dart';
import '../../visual/screens/exercise_library_screen.dart';
import '../../visual/tokens/forge_assets.dart';
import '../ai_coach/ai_form_coach_screen.dart';
import 'exercise_analytics_screen.dart';

List<String> _parseListValues(dynamic raw) {
  if (raw == null) return const [];
  if (raw is List) {
    return raw
        .map((e) => e is Map ? (e['label'] ?? e['text'] ?? e['name'] ?? e).toString().trim() : e.toString().trim())
        .where((s) => s.isNotEmpty && s != 'null')
        .toList();
  }
  final text = raw.toString().trim();
  if (text.isEmpty || text == 'null') return const [];
  if (text.startsWith('[')) {
    try {
      final decoded = jsonDecode(text);
      if (decoded is List) return _parseListValues(decoded);
    } catch (_) {}
  }
  return text
      .split(RegExp(r'\r?\n|;\s*|,\s*'))
      .map((s) => s.trim())
      .where((s) => s.isNotEmpty)
      .toList();
}

class ExercisesTab extends StatefulWidget {
  const ExercisesTab({
    super.key,
    required this.api,
    this.vault,
    this.sync,
    this.session,
    this.initialSection = 'All',
    this.selectionMode = false,
    this.warmup = false,
    this.cooldown = false,
    this.initialQuery = '',
  });

  final ForgeApiClient api;
  final OfflineVault? vault;
  final SyncService? sync;
  final ForgeSession? session;
  final String initialSection;
  final bool selectionMode;
  final bool warmup;
  final bool cooldown;
  final String initialQuery;

  @override
  State<ExercisesTab> createState() => _ExercisesTabState();
}

class _ExercisesTabState extends State<ExercisesTab> {
  final _searchController = TextEditingController();
  late String _selectedSection = widget.initialSection;
  bool _loading = false;
  String? _errorText;

  List<String> _sections = const [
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

  List<Map<String, dynamic>> _exercises = [];
  String _selectedEquipment = 'All';
  int _loadGeneration = 0;
  final Set<String> _favoriteIds = <String>{};
  bool _favoritesOnly = false;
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

  List<Map<String, dynamic>> get _visibleExercises {
    final rows = _favoritesOnly
        ? _exercises
            .where((ex) => _favoriteIds.contains(ex['id']?.toString()))
            .toList()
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
    if (widget.initialQuery.isNotEmpty) {
      _searchController.text = widget.initialQuery;
    }
    _loadSections();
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

  @override
  void dispose() {
    _searchController.dispose();
    super.dispose();
  }

  Future<void> _loadSections() async {
    try {
      final rows = await widget.api.fetchExerciseSections();
      if (rows.isNotEmpty) {
        await widget.vault?.saveJsonList('exercise_sections_cache', rows);
        if (mounted) {
          setState(() {
            _sections = ['All', ...rows.map((r) => r['section'].toString())];
          });
        }
      }
    } on ApiException {
      final cached = widget.vault?.loadJsonList('exercise_sections_cache') ?? const [];
      if (cached.isNotEmpty && mounted) {
        setState(() {
          _sections = ['All', ...cached.map((r) => r['section'].toString())];
        });
      }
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
        warmup: widget.warmup,
        cooldown: widget.cooldown,
      );
      if (!widget.warmup && !widget.cooldown && query.isEmpty) {
        await widget.vault?.saveJsonList(
          section == 'All' ? 'exercises_all_cache' : 'exercises_sec_$section',
          rows,
        );
      }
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
        if (widget.warmup) cached = cached.where((row) => row['isWarmup'] == true).toList();
        if (widget.cooldown) cached = cached.where((row) => row['isCooldown'] == true).toList();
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

  String _deriveJointWarning(String section, String target, Map<String, dynamic> ex) {
    final customJson = _parseListValues(ex['commonMistakesJson']);
    if (customJson.isNotEmpty) return customJson.first;
    final custom = ex['commonMistakes']?.toString().trim();
    if (custom != null && custom.isNotEmpty) return custom;
    final hay = '$section $target'.toLowerCase();
    if (hay.contains('chest') || hay.contains('shoulder')) {
      return 'anterior shoulder & flared elbows';
    }
    if (hay.contains('back') || hay.contains('deadlift')) {
      return 'lumbar rounding or shrugging upper traps';
    }
    if (hay.contains('leg') || hay.contains('glute') || hay.contains('squat')) {
      return 'knee valgus & heel lift at depth';
    }
    if (hay.contains('arm')) {
      return 'elbow drift & torso swing';
    }
    return 'momentum & core brace loss';
  }

  String _cleanSectionLabel(String raw) => raw.replaceFirst(RegExp(r'^\d+\s+'), '');

  void _openFeelFeedbackSheet(
    BuildContext context,
    String exerciseId,
    String exerciseName,
    String target,
    String warning,
  ) {
    final cs = Theme.of(context).colorScheme;
    String selectedZone = target;
    String? serverCue;

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: cs.surface,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
      ),
      builder: (ctx) {
        return StatefulBuilder(
          builder: (ctx, setSheetState) {
            final isWarning = selectedZone == warning;
            return SafeArea(
              child: SingleChildScrollView(
                padding: const EdgeInsets.all(20),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'Where did you feel $exerciseName?',
                      style: TextStyle(
                        fontSize: 18,
                        fontWeight: FontWeight.w800,
                        color: cs.onSurface,
                      ),
                    ),
                    const SizedBox(height: 6),
                    Text(
                      'Tap your working muscle on the body map or flag joint strain for safer cues.',
                      style: TextStyle(fontSize: 13, color: cs.onSurfaceVariant),
                    ),
                    const SizedBox(height: 14),
                    _BodyMapFeedbackSelector(
                      targetLabel: target,
                      warningLabel: warning,
                      selectedZone: selectedZone,
                      onSelectZone: (zone) => setSheetState(() => selectedZone = zone),
                    ),
                    const SizedBox(height: 12),
                    Wrap(
                      spacing: 8,
                      runSpacing: 8,
                      children: [
                        ChoiceChip(
                          label: ConstrainedBox(
                            constraints: const BoxConstraints(maxWidth: 280),
                            child: Text(
                              'Target: $target',
                              overflow: TextOverflow.ellipsis,
                            ),
                          ),
                          selected: selectedZone == target,
                          selectedColor: ForgeColors.crimsonDeep,
                          labelStyle: TextStyle(
                            fontWeight: FontWeight.w700,
                            color: selectedZone == target
                                ? ForgeColors.onAccent
                                : cs.onSurface,
                          ),
                          onSelected: (_) => setSheetState(() => selectedZone = target),
                        ),
                        ChoiceChip(
                          label: ConstrainedBox(
                            constraints: const BoxConstraints(maxWidth: 280),
                            child: Text(
                              'Pain / Red-Flag: $warning',
                              overflow: TextOverflow.ellipsis,
                            ),
                          ),
                          selected: selectedZone == warning,
                          selectedColor: ForgeColors.danger.withValues(alpha: 0.25),
                          labelStyle: TextStyle(
                            fontWeight: FontWeight.w700,
                            color: isWarning ? ForgeColors.danger : cs.onSurface,
                          ),
                          onSelected: (_) => setSheetState(() => selectedZone = warning),
                        ),
                      ],
                    ),
                    const SizedBox(height: 14),
                    Container(
                      padding: const EdgeInsets.all(12),
                      decoration: BoxDecoration(
                        color: isWarning
                            ? ForgeColors.danger.withValues(alpha: 0.14)
                            : ForgeColors.crimsonDeep.withValues(alpha: 0.16),
                        borderRadius: BorderRadius.circular(12),
                        border: Border.all(
                          color: (isWarning ? ForgeColors.danger : ForgeColors.crimson)
                              .withValues(alpha: 0.35),
                        ),
                      ),
                      child: Text(
                        serverCue ??
                            (isWarning
                                ? 'Stop this exercise if you feel sharp pain, numbness, or dizziness. Do not push through joint strain — seek trainer or medical assessment if pain persists.'
                                : 'Target muscle effort noted. Feeling the muscle work or general fatigue does not confirm ideal technique or readiness to add weight.'),
                        style: TextStyle(
                          fontSize: 13,
                          fontWeight: FontWeight.w600,
                          color: isWarning ? ForgeColors.danger : cs.onSurface,
                        ),
                      ),
                    ),
                    const SizedBox(height: 16),
                    SizedBox(
                      width: double.infinity,
                      child: FilledButton(
                        style: FilledButton.styleFrom(
                          backgroundColor: ForgeColors.crimsonDeep,
                          foregroundColor: ForgeColors.onAccent,
                        ),
                        onPressed: () async {
                          try {
                            final cue = await widget.api.submitFeelFeedback(
                              exerciseId: exerciseId,
                              feltZone: selectedZone,
                              isWarningZone: isWarning,
                            );
                            if (!ctx.mounted) return;
                            setSheetState(() => serverCue = cue);
                          } on ApiException catch (e) {
                            if (!ctx.mounted) return;
                            setSheetState(() => serverCue = 'Could not save feedback: ${e.message}');
                          }
                        },
                        child: Text(serverCue != null ? 'Saved — Tap to Resend' : 'Save Feedback'),
                      ),
                    ),
                  ],
                ),
              ),
            );
          },
        );
      },
    );
  }

  @override
  Widget build(BuildContext context) {
    return Column(
      children: [
        if (!widget.selectionMode) Padding(
          padding: const EdgeInsets.fromLTRB(18, 12, 18, 8),
          child: SizedBox(
            width: double.infinity,
            child: Wrap(
              alignment: WrapAlignment.spaceBetween,
              crossAxisAlignment: WrapCrossAlignment.center,
              spacing: 8,
              runSpacing: 6,
              children: [
                Text(
                  'Train · ${_visibleExercises.length} exercises',
                  style: TextStyle(
                    fontSize: 22,
                    fontWeight: FontWeight.w800,
                    color: Theme.of(context).colorScheme.onSurface,
                  ),
                ),
                Wrap(
                  spacing: 8,
                  children: [
                    OutlinedButton.icon(
                      key: const Key('exercises-library-btn'),
                      onPressed: () {
                        Navigator.of(context).push(
                          MaterialPageRoute<void>(
                            builder: (_) => ExerciseLibraryScreen(
                              api: widget.api,
                              vault: widget.vault,
                            ),
                          ),
                        );
                      },
                      icon: const Icon(Icons.grid_view_rounded, size: 18),
                      label: const Text('Library'),
                    ),
                    FilledButton.icon(
                      style: FilledButton.styleFrom(
                        backgroundColor: ForgeColors.crimsonDeep,
                        foregroundColor: ForgeColors.onAccent,
                      ),
                      onPressed: () {
                        Navigator.of(context).push(
                          MaterialPageRoute(
                            builder: (_) => AiFormCoachScreen(api: widget.api),
                          ),
                        );
                      },
                      icon: const Icon(Icons.videocam_outlined, size: 18),
                      label: const Text('Form Sim'),
                    ),
                  ],
                ),
              ],
            ),
          ),
        ),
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
              final cs = Theme.of(context).colorScheme;
              return ChoiceChip(
                label: Text(_cleanSectionLabel(sec)),
                selected: selected,
                selectedColor: ForgeColors.crimsonDeep,
                labelStyle: TextStyle(
                  color: selected ? ForgeColors.onAccent : cs.onSurface,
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
        const SizedBox(height: 6),
        SizedBox(
          height: 38,
          child: ListView.separated(
            padding: const EdgeInsets.symmetric(horizontal: 18),
            scrollDirection: Axis.horizontal,
            itemCount: _equipmentFilters.length + 1,
            separatorBuilder: (_, _) => const SizedBox(width: 6),
            itemBuilder: (_, i) {
              final cs = Theme.of(context).colorScheme;
              if (i == 0) {
                return FilterChip(
                  avatar: Icon(
                    _favoritesOnly ? Icons.favorite : Icons.favorite_border,
                    size: 16,
                    color: _favoritesOnly ? ForgeColors.crimson : cs.onSurfaceVariant,
                  ),
                  label: const Text('Favorites', style: TextStyle(fontSize: 12)),
                  selected: _favoritesOnly,
                  selectedColor: ForgeColors.crimsonDeep.withValues(alpha: 0.25),
                  labelStyle: TextStyle(
                    color: _favoritesOnly ? ForgeColors.crimson : cs.onSurfaceVariant,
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
                selectedColor: ForgeColors.crimsonDeep.withValues(alpha: 0.25),
                labelStyle: TextStyle(
                  color: selected ? ForgeColors.crimson : cs.onSurfaceVariant,
                  fontWeight: FontWeight.w700,
                ),
                onSelected: (_) => setState(() => _selectedEquipment = eq),
              );
            },
          ),
        ),
        const SizedBox(height: 8),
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
                              color: Theme.of(context).colorScheme.onSurfaceVariant,
                            ),
                            const SizedBox(height: 8),
                            Text(
                              _errorText!,
                              textAlign: TextAlign.center,
                              style: TextStyle(
                                color: Theme.of(context).colorScheme.onSurfaceVariant,
                              ),
                            ),
                            const SizedBox(height: 12),
                            OutlinedButton(
                              onPressed: _loadExercises,
                              child: const Text('Retry'),
                            ),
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
                    final cs = Theme.of(context).colorScheme;
                    final ex = _visibleExercises[index];
                     final id = ex['id']?.toString() ?? '';
                    final assetId = (ex['assetId'] ?? '').toString();
                    final thumbAsset = ForgeAssets.exercisePhotoById(assetId);
                    final name = (ex['name'] ?? 'Exercise').toString();
                    final section = _cleanSectionLabel((ex['section'] ?? 'General').toString());
                    final target = (ex['muscleSection'] ?? ex['primaryMuscles'] ?? 'Target Muscle').toString();
                    final equipmentLabel = (ex['equipment'] ?? '').toString().trim();
                    final metaLine = target.toLowerCase() == section.toLowerCase()
                        ? (equipmentLabel.isNotEmpty ? '$section · $equipmentLabel' : section)
                        : '$section · $target';
                    final warning = _deriveJointWarning(section, target, ex);
                    final cue = (ex['analysis'] ?? 'Control eccentric tempo and maintain neutral spine.').toString();
                     final videos = (ex['mediaAssets'] as List? ?? const [])
                         .whereType<Map<String, dynamic>>()
                         .where((asset) =>
                           asset['reviewStatus'] == 'APPROVED' &&
                           asset['playbackStatus'] == 'VERIFIED' &&
                           asset['mediaType']?.toString().toUpperCase() == 'VIDEO' &&
                           asset['mediaId'] is String &&
                           (asset['mediaId'] as String).isNotEmpty,
                         ).toList();

                     if (widget.selectionMode) {
                       return ListTile(
                         title: Text(name),
                         subtitle: Text(metaLine),
                         trailing: const Icon(Icons.add_circle_outline),
                         enabled: id.isNotEmpty,
                         onTap: () => Navigator.of(context).pop((name: name, id: id)),
                       );
                     }
                     return Card(
                      margin: const EdgeInsets.only(bottom: 12),
                      child: InkWell(
                        borderRadius: BorderRadius.circular(20),
                        onTap: () {
                          showModalBottomSheet(
                            context: context,
                            isScrollControlled: true,
                            backgroundColor: cs.surface,
                            shape: const RoundedRectangleBorder(
                              borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
                            ),
                            builder: (_) => _ExerciseDetailSheet(
                              exerciseId: id,
                              exerciseData: ex,
                              name: name,
                              section: section,
                              target: target,
                              equipment: equipmentLabel,
                              warning: warning,
                              cue: cue,
                               videos: videos,
                              api: widget.api,
                              vault: widget.vault!,
                              sync: widget.sync!,
                              session: widget.session!,
                               onOpenFeelFeedback: () => _openFeelFeedbackSheet(
                                context,
                                id,
                                name,
                                target,
                                warning,
                              ),
                            ),
                          );
                        },
                        child: Padding(
                          padding: const EdgeInsets.all(16),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Row(
                                children: [
                                  ClipRRect(
                                    borderRadius: BorderRadius.circular(12),
                                    child: Container(
                                      width: 52,
                                      height: 52,
                                      decoration: BoxDecoration(
                                         color: videos.isNotEmpty
                                            ? ForgeColors.crimsonDeep.withValues(alpha: 0.22)
                                            : cs.surfaceContainerHighest,
                                      ),
                                      child: Stack(
                                        fit: StackFit.expand,
                                        children: [
                                          if (thumbAsset != null)
                                            Image.asset(
                                              thumbAsset,
                                              fit: BoxFit.cover,
                                              color: Colors.black.withValues(alpha: 0.28),
                                              colorBlendMode: BlendMode.darken,
                                            ),
                                          Center(
                                            child: Icon(
                                              Icons.play_circle_fill,
                                              size: 26,
                                              color: videos.isNotEmpty
                                                  ? ForgeColors.crimson
                                                  : cs.onSurfaceVariant,
                                            ),
                                          ),
                                        ],
                                      ),
                                    ),
                                  ),
                                  const SizedBox(width: 12),
                                  Expanded(
                                    child: Column(
                                      crossAxisAlignment: CrossAxisAlignment.start,
                                      children: [
                                        Text(
                                          name,
                                          style: TextStyle(
                                            fontWeight: FontWeight.w800,
                                            fontSize: 16,
                                            color: cs.onSurface,
                                          ),
                                        ),
                                        Text(
                                          metaLine,
                                          style: TextStyle(
                                            color: cs.onSurfaceVariant,
                                            fontSize: 12,
                                          ),
                                        ),
                                      ],
                                    ),
                                  ),
                                  IconButton(
                                    tooltip: _favoriteIds.contains(id)
                                        ? 'Remove from favorites'
                                        : 'Save to favorites',
                                    onPressed: id.isEmpty ? null : () => _toggleFavorite(id),
                                    icon: Icon(
                                      _favoriteIds.contains(id)
                                          ? Icons.favorite
                                          : Icons.favorite_border,
                                      color: _favoriteIds.contains(id)
                                          ? ForgeColors.crimson
                                          : cs.onSurfaceVariant,
                                    ),
                                  ),
                                ],
                              ),
                              const SizedBox(height: 10),
                              Text(
                                cue,
                                style: TextStyle(fontSize: 13, color: cs.onSurface),
                              ),
                              const SizedBox(height: 10),
                              Row(
                                children: [
                                  Expanded(
                                    child: Container(
                                      padding: const EdgeInsets.all(8),
                                      decoration: BoxDecoration(
                                        color: ForgeColors.crimsonDeep.withValues(alpha: 0.14),
                                        borderRadius: BorderRadius.circular(10),
                                      ),
                                      child: Text(
                                        'Target: $target',
                                        style: TextStyle(
                                          fontSize: 11,
                                          fontWeight: FontWeight.w700,
                                          color: cs.onSurface,
                                        ),
                                      ),
                                    ),
                                  ),
                                  const SizedBox(width: 8),
                                  Expanded(
                                    child: Container(
                                      padding: const EdgeInsets.all(8),
                                      decoration: BoxDecoration(
                                        color: ForgeColors.danger.withValues(alpha: 0.14),
                                        borderRadius: BorderRadius.circular(10),
                                      ),
                                      child: Text(
                                        'Watch Pain: $warning',
                                        style: const TextStyle(
                                          fontSize: 11,
                                          fontWeight: FontWeight.w700,
                                          color: ForgeColors.danger,
                                        ),
                                      ),
                                    ),
                                  ),
                                ],
                              ),
                              const SizedBox(height: 10),
                              SizedBox(
                                width: double.infinity,
                                child: OutlinedButton(
                                  onPressed: () => _openFeelFeedbackSheet(context, id, name, target, warning),
                                  child: const Text('Where did you feel it?'),
                                ),
                              ),
                            ],
                          ),
                        ),
                      ),
                    );
                  },
                ),
        ),
      ],
    );
  }
}

class _BodyMapFeedbackSelector extends StatelessWidget {
  const _BodyMapFeedbackSelector({
    required this.targetLabel,
    required this.warningLabel,
    required this.selectedZone,
    required this.onSelectZone,
  });

  final String targetLabel;
  final String warningLabel;
  final String selectedZone;
  final ValueChanged<String> onSelectZone;

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    final isWarning = selectedZone == warningLabel;
    return Container(
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: ForgeColors.darkSurfaceMuted,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: cs.outline.withValues(alpha: 0.35)),
      ),
      child: Row(
        children: [
          CustomPaint(
            size: const Size(64, 96),
            painter: _AnatomyDiagramPainter(highlightWarning: isWarning),
          ),
          const SizedBox(width: 14),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'INTERACTIVE MUSCLE CHECK',
                  style: TextStyle(
                    fontSize: 10,
                    fontWeight: FontWeight.w800,
                    letterSpacing: 1.0,
                    color: cs.onSurfaceVariant,
                  ),
                ),
                const SizedBox(height: 6),
                InkWell(
                  onTap: () => onSelectZone(targetLabel),
                  borderRadius: BorderRadius.circular(10),
                  child: Padding(
                    padding: const EdgeInsets.symmetric(vertical: 4),
                    child: Row(
                      children: [
                        Icon(
                          Icons.circle,
                          size: 10,
                          color: !isWarning ? ForgeColors.crimson : cs.onSurfaceVariant,
                        ),
                        const SizedBox(width: 8),
                        Expanded(
                          child: Text(
                            'Primary: $targetLabel',
                            style: TextStyle(
                              fontSize: 13,
                              fontWeight: FontWeight.w700,
                              color: !isWarning ? cs.onSurface : cs.onSurfaceVariant,
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
                InkWell(
                  onTap: () => onSelectZone(warningLabel),
                  borderRadius: BorderRadius.circular(10),
                  child: Padding(
                    padding: const EdgeInsets.symmetric(vertical: 4),
                    child: Row(
                      children: [
                        Icon(
                          Icons.warning_amber_rounded,
                          size: 13,
                          color: isWarning ? ForgeColors.danger : cs.onSurfaceVariant,
                        ),
                        const SizedBox(width: 6),
                        Expanded(
                          child: Text(
                            'Pain / Red-Flag: $warningLabel',
                            style: TextStyle(
                              fontSize: 13,
                              fontWeight: FontWeight.w700,
                              color: isWarning ? ForgeColors.danger : cs.onSurfaceVariant,
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
                const SizedBox(height: 6),
                Text(
                  'Muscle effort/fatigue is normal. Sharp pain, numbness, or dizziness is a red flag — stop immediately.',
                  style: TextStyle(fontSize: 11, color: cs.onSurfaceVariant),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _AnatomyDiagramPainter extends CustomPainter {
  const _AnatomyDiagramPainter({required this.highlightWarning});
  final bool highlightWarning;

  @override
  void paint(Canvas canvas, Size size) {
    final basePaint = Paint()
      ..color = const Color(0xFF34353E)
      ..style = PaintingStyle.fill;
    final activePaint = Paint()
      ..color = highlightWarning ? ForgeColors.danger : ForgeColors.crimson
      ..style = PaintingStyle.fill;

    final cx = size.width / 2;
    canvas.drawCircle(Offset(cx, 12), 7, basePaint);
    canvas.drawRRect(
      RRect.fromRectAndRadius(Rect.fromLTWH(cx - 14, 22, 28, 34), const Radius.circular(6)),
      basePaint,
    );
    if (highlightWarning) {
      canvas.drawRRect(
        RRect.fromRectAndRadius(Rect.fromLTWH(cx - 11, 43, 22, 12), const Radius.circular(4)),
        activePaint,
      );
    } else {
      canvas.drawRRect(
        RRect.fromRectAndRadius(Rect.fromLTWH(cx - 12, 24, 24, 15), const Radius.circular(4)),
        activePaint,
      );
    }
    canvas.drawRRect(
      RRect.fromRectAndRadius(Rect.fromLTWH(cx - 22, 24, 6, 26), const Radius.circular(3)),
      basePaint,
    );
    canvas.drawRRect(
      RRect.fromRectAndRadius(Rect.fromLTWH(cx + 16, 24, 6, 26), const Radius.circular(3)),
      basePaint,
    );
    canvas.drawRRect(
      RRect.fromRectAndRadius(Rect.fromLTWH(cx - 11, 59, 9, 32), const Radius.circular(4)),
      basePaint,
    );
    canvas.drawRRect(
      RRect.fromRectAndRadius(Rect.fromLTWH(cx + 2, 59, 9, 32), const Radius.circular(4)),
      basePaint,
    );
  }

  @override
  bool shouldRepaint(covariant _AnatomyDiagramPainter oldDelegate) =>
      oldDelegate.highlightWarning != highlightWarning;
}

class _ExerciseDetailSheet extends StatefulWidget {
  const _ExerciseDetailSheet({
    required this.exerciseId,
    required this.exerciseData,
    required this.name,
    required this.section,
    required this.target,
    required this.equipment,
    required this.warning,
    required this.cue,
    required this.videos,
    required this.api,
    required this.vault,
    required this.sync,
    required this.session,
    required this.onOpenFeelFeedback,
  });

  final String exerciseId;
  final Map<String, dynamic> exerciseData;
  final String name;
  final String section;
  final String target;
  final String equipment;
  final String warning;
  final String cue;
  final List<Map<String, dynamic>> videos;
  final ForgeApiClient api;
  final OfflineVault vault;
  final SyncService sync;
  final ForgeSession session;
  final VoidCallback onOpenFeelFeedback;

  @override
  State<_ExerciseDetailSheet> createState() => _ExerciseDetailSheetState();
}

class _ExerciseDetailSheetState extends State<_ExerciseDetailSheet> {
  VideoPlayerController? _controller;
  bool _ready = false;
  bool _failed = false;
  int _videoIndex = 0;
  int _loadId = 0;
  double _speed = 1;
  Map<String, String>? _mediaHeaders;

  @override
  void initState() {
    super.initState();
    if (widget.videos.isNotEmpty) _loadVideo(0);
  }

  Future<void> _loadVideo(int index) async {
    final loadId = ++_loadId;
    final previous = _controller;
    setState(() {
      _controller = null;
      _videoIndex = index;
      _ready = false;
      _failed = false;
    });
    try {
      await previous?.dispose();
      final headers = await widget.api.exerciseMediaHeaders();
      if (!mounted || loadId != _loadId) return;
      final asset = widget.videos[index];
      final player = VideoPlayerController.networkUrl(
        widget.api.exerciseMediaUri(asset['mediaId'] as String),
        httpHeaders: headers,
      );
      setState(() {
        _mediaHeaders = headers;
        _controller = player;
      });
      await player.initialize();
      if (!mounted || loadId != _loadId) return;
      await player.setLooping(true);
      if (mounted && loadId == _loadId) {
        player.addListener(() {
          if (mounted && loadId == _loadId && player.value.hasError && !_failed) {
            setState(() => _failed = true);
          }
        });
        setState(() {
          _ready = true;
          _speed = 1;
        });
      }
    } catch (_) {
      if (mounted && loadId == _loadId) setState(() => _failed = true);
    }
  }

  @override
  void dispose() {
    _controller?.dispose();
    super.dispose();
  }

  void _fullScreen(VideoPlayerController controller) {
    Navigator.of(context).push(MaterialPageRoute<void>(
      fullscreenDialog: true,
      builder: (_) => Scaffold(
        backgroundColor: Colors.black,
        appBar: AppBar(title: Text(widget.name)),
        body: Center(child: AspectRatio(
          aspectRatio: controller.value.aspectRatio,
          child: VideoPlayer(controller),
        )),
      ),
    ));
  }

  List<String> _parseListField(dynamic raw) => _parseListValues(raw);

  String _beginnerDetailSummary() {
    final primary = (widget.exerciseData['primaryMuscles'] ?? widget.target).toString().trim();
    final secondary = _parseListField(widget.exerciseData['secondaryMusclesJson']);
    final stabilizing = _parseListField(widget.exerciseData['stabilizingMusclesJson']);
    final parts = <String>[
      if (primary.isNotEmpty) 'Primary: $primary',
      if (secondary.isNotEmpty) 'Secondary: ${secondary.join(', ')}',
      if (stabilizing.isNotEmpty) 'Stabilizers: ${stabilizing.join(', ')}',
    ];
    return parts.isEmpty ? widget.target : parts.join(' · ');
  }

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    final ex = widget.exerciseData;
    final difficulty = (ex['difficulty'] ?? '').toString().trim();
    final pattern = (ex['movementPattern'] ?? '').toString().trim();
    final instructions = _parseListField(ex['instructionsJson']);
    final mistakes = _parseListField(ex['commonMistakesJson']);
    final corrective = _parseListField(ex['correctiveCuesJson']);

    final setupText = instructions.isNotEmpty
        ? instructions.first
        : 'Set a stable stance, align joints evenly, and brace your core before starting ${widget.target}.';
    final executionSteps = instructions.length > 1 ? instructions.skip(1).toList() : const <String>[];
    final executionText = executionSteps.isNotEmpty
        ? executionSteps.asMap().entries.map((e) => '${e.key + 1}. ${e.value}').join('\n')
        : widget.cue;
    final mistakesText = mistakes.isNotEmpty
        ? mistakes.join(' · ')
        : 'Using momentum or letting ${widget.warning} compensate instead of ${widget.target}.';
    final beginnerModText = corrective.isNotEmpty
        ? corrective.join(' · ')
        : 'Start with a lighter load or bodyweight variation, slow 3-1-1 tempo, and shorter range of motion while keeping form crisp.';

    return SafeArea(
      child: SingleChildScrollView(
        padding: const EdgeInsets.all(20),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              widget.name,
              style: TextStyle(fontSize: 20, fontWeight: FontWeight.w800, color: cs.onSurface),
            ),
            Text(
              [
                widget.section,
                widget.target,
                if (widget.equipment.isNotEmpty) widget.equipment,
                if (difficulty.isNotEmpty) difficulty,
                if (pattern.isNotEmpty) pattern,
              ].join(' · '),
              style: TextStyle(color: cs.onSurfaceVariant, fontSize: 12),
            ),
            const SizedBox(height: 12),
             if (widget.videos.length > 1)
               Wrap(
                 spacing: 8,
                 children: [
                   for (final (index, video) in widget.videos.indexed)
                     ChoiceChip(
                       label: Text('${video['cameraAngle'] ?? video['variation'] ?? 'Demo ${index + 1}'}'),
                       selected: index == _videoIndex,
                       onSelected: (selected) { if (selected) _loadVideo(index); },
                     ),
                 ],
               ),
             if (widget.videos.isNotEmpty) ClipRRect(
              borderRadius: BorderRadius.circular(16),
              child: Container(
                height: 200,
                width: double.infinity,
                color: ForgeColors.darkBackground,
                 child: _ready && !_failed && _controller != null
                    ? Stack(
                        alignment: Alignment.center,
                        children: [
                          AspectRatio(
                            aspectRatio: _controller!.value.aspectRatio,
                            child: VideoPlayer(_controller!),
                          ),
                        ],
                      )
                     : Stack(
                         fit: StackFit.expand,
                         children: [
                           if (_mediaHeaders != null && widget.videos[_videoIndex]['thumbnailKey'] is String)
                             Image.network(
                               widget.api.exerciseMediaUri(
                                 widget.videos[_videoIndex]['mediaId'] as String,
                                 thumbnail: true,
                               ).toString(),
                               headers: _mediaHeaders,
                               fit: BoxFit.contain,
                               errorBuilder: (_, _, _) => const SizedBox.shrink(),
                             ),
                           Center(child: _failed
                               ? FilledButton.tonal(
                                   onPressed: () => _loadVideo(_videoIndex),
                                   child: const Text('Demo unavailable · Retry'),
                                 )
                               : const CircularProgressIndicator()),
                         ],
                       ),
                   ),
                 ),
             if (_ready && !_failed && _controller != null)
               ValueListenableBuilder(
                 valueListenable: _controller!,
                 builder: (context, value, _) {
                   final controller = _controller!;
                   return Wrap(
                     spacing: 8,
                     children: [
                       IconButton(
                         tooltip: value.isPlaying ? 'Pause demo' : 'Play demo',
                         icon: Icon(value.isPlaying ? Icons.pause : Icons.play_arrow),
                         onPressed: () => value.isPlaying ? controller.pause() : controller.play(),
                       ),
                       TextButton(
                         onPressed: () async {
                           final speed = _speed == 1 ? 0.5 : 1.0;
                           await controller.setPlaybackSpeed(speed);
                           if (mounted && identical(controller, _controller)) setState(() => _speed = speed);
                         },
                         child: Text(_speed == 1 ? 'Slow motion' : 'Normal speed'),
                       ),
                       IconButton(
                         tooltip: 'Full screen',
                         icon: const Icon(Icons.fullscreen),
                         onPressed: () => _fullScreen(controller),
                       ),
                     ],
                   );
                 },
               ),
             const SizedBox(height: 14),
            _CueRow(title: 'Primary & Secondary Muscles', body: _beginnerDetailSummary()),
            _CueRow(title: 'Setup & Starting Position', body: setupText),
            _CueRow(title: 'Execution', body: executionText),
            _CueRow(title: 'Breathing', body: 'Inhale under controlled lowering; exhale smoothly through the working effort without breath-holding if lightheaded.'),
            _CueRow(title: 'Common Mistakes', body: mistakesText, isWarning: true),
            _CueRow(title: 'Beginner Modification', body: beginnerModText),
            _CueRow(title: 'Alternative & Precautions', body: 'Use a machine, cable, or lighter regression if stability limits form. Stop immediately on sharp pain, numbness, or dizziness and seek qualified guidance.', isWarning: true),
            const SizedBox(height: 14),
            Row(
              children: [
                Expanded(
                  child: OutlinedButton(
                    onPressed: () {
                      Navigator.pop(context);
                      widget.onOpenFeelFeedback();
                    },
                    child: const Text('Where did you feel it?'),
                  ),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: OutlinedButton.icon(
                    onPressed: () {
                      Navigator.pop(context);
                      Navigator.of(context).push(
                        MaterialPageRoute(
                          builder: (_) => ExerciseAnalyticsScreen(
                            exerciseName: widget.name,
                            exerciseId: widget.exerciseId,
                            api: widget.api,
                            vault: widget.vault,
                            sync: widget.sync,
                            session: widget.session,
                          ),
                        ),
                      );
                    },
                    icon: const Icon(Icons.analytics_outlined, size: 18),
                    label: const Text('Analytics'),
                  ),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: FilledButton.icon(
                    style: FilledButton.styleFrom(
                      backgroundColor: ForgeColors.crimsonDeep,
                      foregroundColor: ForgeColors.onAccent,
                    ),
                    onPressed: () {
                      Navigator.pop(context);
                      Navigator.of(context).push(
                        MaterialPageRoute(
                          builder: (_) => AiFormCoachScreen(api: widget.api),
                        ),
                      );
                    },
                    icon: const Icon(Icons.videocam, size: 18),
                    label: const Text('Form Coach', style: TextStyle(fontWeight: FontWeight.w800)),
                  ),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}

class _CueRow extends StatelessWidget {
  const _CueRow({required this.title, required this.body, this.isWarning = false});
  final String title;
  final String body;
  final bool isWarning;

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    return Padding(
      padding: const EdgeInsets.only(bottom: 8),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            title,
            style: TextStyle(
              fontSize: 11,
              fontWeight: FontWeight.w800,
              letterSpacing: 0.4,
              color: isWarning ? ForgeColors.danger : ForgeColors.crimson,
            ),
          ),
          const SizedBox(height: 2),
          Text(
            body,
            style: TextStyle(fontSize: 12.5, color: cs.onSurface, height: 1.35),
          ),
        ],
      ),
    );
  }
}
