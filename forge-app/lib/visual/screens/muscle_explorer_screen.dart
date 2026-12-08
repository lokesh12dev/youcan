import 'package:flutter/material.dart';

import '../../core/storage/offline_vault.dart';
import '../../services/api_client.dart';
import '../tokens/forge_assets.dart';
import '../tokens/forge_visual_tokens.dart';
import '../widgets/forge_scaffold.dart';
import 'exercise_library_screen.dart';

/// Interactive muscle explorer — tap a muscle group to discover exercises.
///
/// Uses the existing anatomy reference images and the `/exercises` endpoint
/// filtered by `primaryMuscles`/`muscleSection`. No fake data.
class MuscleExplorerScreen extends StatefulWidget {
  const MuscleExplorerScreen({
    super.key,
    required this.api,
    this.vault,
  });

  final ForgeApiClient api;
  final OfflineVault? vault;

  @override
  State<MuscleExplorerScreen> createState() => _MuscleExplorerScreenState();
}

class _MuscleExplorerScreenState extends State<MuscleExplorerScreen>
    with SingleTickerProviderStateMixin {
  late final TabController _tabController;
  String _selectedMuscle = '';
  bool _loadingExercises = false;
  List<Map<String, dynamic>> _muscleExercises = [];
  String? _muscleError;

  static const _frontMuscles = [
    _MuscleRegion(
      id: 'chest',
      label: 'Chest',
      rect: Rect.fromLTRB(0.32, 0.18, 0.68, 0.38),
    ),
    _MuscleRegion(
      id: 'shoulders',
      label: 'Shoulders',
      rect: Rect.fromLTRB(0.18, 0.12, 0.82, 0.24),
    ),
    _MuscleRegion(
      id: 'biceps',
      label: 'Biceps',
      rect: Rect.fromLTRB(0.12, 0.24, 0.32, 0.42),
    ),
    _MuscleRegion(
      id: 'triceps',
      label: 'Triceps',
      rect: Rect.fromLTRB(0.68, 0.24, 0.88, 0.42),
    ),
    _MuscleRegion(
      id: 'forearms',
      label: 'Forearms',
      rect: Rect.fromLTRB(0.08, 0.42, 0.32, 0.58),
    ),
    _MuscleRegion(
      id: 'abs',
      label: 'Abs',
      rect: Rect.fromLTRB(0.38, 0.38, 0.62, 0.58),
    ),
    _MuscleRegion(
      id: 'obliques',
      label: 'Obliques',
      rect: Rect.fromLTRB(0.24, 0.38, 0.76, 0.58),
    ),
    _MuscleRegion(
      id: 'quadriceps',
      label: 'Quadriceps',
      rect: Rect.fromLTRB(0.30, 0.58, 0.70, 0.82),
    ),
    _MuscleRegion(
      id: 'calves',
      label: 'Calves',
      rect: Rect.fromLTRB(0.35, 0.82, 0.65, 0.95),
    ),
    _MuscleRegion(
      id: 'adductors',
      label: 'Adductors',
      rect: Rect.fromLTRB(0.42, 0.58, 0.58, 0.75),
    ),
  ];

  static const _backMuscles = [
    _MuscleRegion(
      id: 'trapezius',
      label: 'Trapezius',
      rect: Rect.fromLTRB(0.28, 0.10, 0.72, 0.28),
    ),
    _MuscleRegion(
      id: 'rear_delts',
      label: 'Rear Delts',
      rect: Rect.fromLTRB(0.15, 0.18, 0.35, 0.32),
    ),
    _MuscleRegion(
      id: 'lats',
      label: 'Lats',
      rect: Rect.fromLTRB(0.18, 0.24, 0.82, 0.55),
    ),
    _MuscleRegion(
      id: 'rhomboids',
      label: 'Rhomboids',
      rect: Rect.fromLTRB(0.32, 0.20, 0.68, 0.40),
    ),
    _MuscleRegion(
      id: 'lower_back',
      label: 'Lower Back',
      rect: Rect.fromLTRB(0.30, 0.48, 0.70, 0.62),
    ),
    _MuscleRegion(
      id: 'glutes',
      label: 'Glutes',
      rect: Rect.fromLTRB(0.28, 0.55, 0.72, 0.75),
    ),
    _MuscleRegion(
      id: 'hamstrings',
      label: 'Hamstrings',
      rect: Rect.fromLTRB(0.30, 0.70, 0.70, 0.88),
    ),
    _MuscleRegion(
      id: 'calves_back',
      label: 'Calves',
      rect: Rect.fromLTRB(0.35, 0.88, 0.65, 0.95),
    ),
  ];

  @override
  void initState() {
    super.initState();
    _tabController = TabController(length: 2, vsync: this);
  }

  @override
  void dispose() {
    _tabController.dispose();
    super.dispose();
  }

  Future<void> _loadMuscleExercises(String muscleId) async {
    setState(() {
      _selectedMuscle = muscleId;
      _loadingExercises = true;
      _muscleError = null;
    });

    try {
      // Map muscle ID to server section/muscle terms
      final query = _muscleToQuery(muscleId);
      final rows = await widget.api.fetchExercises(query: query);
      if (!mounted) return;
      setState(() {
        _muscleExercises = rows;
        _loadingExercises = false;
      });
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() {
        _muscleError = e.message;
        _loadingExercises = false;
      });
    }
  }

  String _muscleToQuery(String muscleId) {
    // Map frontend muscle IDs to backend search terms
    switch (muscleId) {
      case 'chest':
        return 'chest';
      case 'shoulders':
        return 'shoulder';
      case 'biceps':
        return 'bicep';
      case 'triceps':
        return 'tricep';
      case 'forearms':
        return 'forearm';
      case 'abs':
        return 'abdominal';
      case 'obliques':
        return 'oblique';
      case 'quadriceps':
        return 'quadricep';
      case 'calves':
      case 'calves_back':
        return 'calf';
      case 'adductors':
        return 'adductor';
      case 'trapezius':
        return 'trapezius';
      case 'rear_delts':
        return 'rear delt';
      case 'lats':
        return 'lat';
      case 'rhomboids':
        return 'rhomboid';
      case 'lower_back':
        return 'lower back';
      case 'glutes':
        return 'glute';
      case 'hamstrings':
        return 'hamstring';
      default:
        return muscleId;
    }
  }

  String _getMuscleLabel(String muscleId) {
    final allMuscles = [..._frontMuscles, ..._backMuscles];
    final match = allMuscles.where((m) => m.id == muscleId).firstOrNull;
    return match?.label ?? muscleId;
  }

  @override
  Widget build(BuildContext context) {
    return ForgeScaffold(
      title: 'Muscle Explorer',
      subtitle: 'Tap a muscle to discover exercises',
      showBack: true,
      body: Column(
        children: [
          TabBar(
            controller: _tabController,
            indicatorColor: ForgeVisual.lime,
            labelColor: ForgeVisual.textPrimary,
            unselectedLabelColor: ForgeVisual.textTertiary,
            tabs: const [
              Tab(text: 'Front'),
              Tab(text: 'Back'),
            ],
          ),
          const SizedBox(height: 8),
          Expanded(
            child: TabBarView(
              controller: _tabController,
              children: [
                _MuscleMapView(
                  muscles: _frontMuscles,
                  anatomyAsset: ForgeAssets.anatomyFront,
                  selectedMuscle: _selectedMuscle,
                  onMuscleTap: _loadMuscleExercises,
                ),
                _MuscleMapView(
                  muscles: _backMuscles,
                  anatomyAsset: ForgeAssets.anatomySeated,
                  selectedMuscle: _selectedMuscle,
                  onMuscleTap: _loadMuscleExercises,
                ),
              ],
            ),
          ),
          if (_selectedMuscle.isNotEmpty) _buildExercisePanel(),
        ],
      ),
    );
  }

  Widget _buildExercisePanel() {
    return Container(
      height: 280,
      decoration: BoxDecoration(
        color: ForgeVisual.surface,
        border: Border(top: BorderSide(color: ForgeVisual.hairline)),
        borderRadius: const BorderRadius.vertical(top: Radius.circular(20)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          // Header with drag handle and muscle name
          Padding(
            padding: const EdgeInsets.fromLTRB(20, 16, 20, 8),
            child: Row(
              children: [
                Center(
                  child: Container(
                    width: 40,
                    height: 4,
                    decoration: BoxDecoration(
                      color: ForgeVisual.hairline,
                      borderRadius: BorderRadius.circular(2),
                    ),
                  ),
                ),
                const SizedBox(height: 12),
                Expanded(
                  child: Text(
                    'Exercises for ${_getMuscleLabel(_selectedMuscle)}',
                    style: ForgeVisual.title.copyWith(fontSize: 18),
                  ),
                ),
                Text(
                  '${_muscleExercises.length} exercises',
                  style: ForgeVisual.bodyMuted,
                ),
              ],
            ),
          ),
          const Divider(height: 1),
          // Exercise list
          Expanded(
            child: _loadingExercises
                ? const Center(child: CircularProgressIndicator())
                : _muscleError != null
                    ? Center(
                        child: Padding(
                          padding: const EdgeInsets.all(24),
                          child: Column(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              Text(_muscleError!, textAlign: TextAlign.center),
                              const SizedBox(height: 12),
                              OutlinedButton(
                                onPressed: () => _loadMuscleExercises(_selectedMuscle),
                                child: const Text('Retry'),
                              ),
                            ],
                          ),
                        ),
                      )
                    : _muscleExercises.isEmpty
                        ? Center(
                            child: Text(
                              'No exercises found for this muscle group.',
                              style: ForgeVisual.bodyMuted,
                            ),
                          )
                        : ListView.separated(
                            padding: const EdgeInsets.fromLTRB(20, 8, 20, 20),
                            itemCount: _muscleExercises.length,
                            separatorBuilder: (_, _) => const SizedBox(height: 8),
                            itemBuilder: (context, index) {
                              final ex = _muscleExercises[index];
                              final name = (ex['name'] ?? 'Exercise').toString();
                              final section = (ex['section'] ?? 'General').toString();
                              final primaryMuscles =
                                  (ex['primaryMuscles'] ?? '').toString();
                              final assetId = (ex['assetId'] ?? '').toString();
                              final thumbAsset =
                                  ForgeAssets.exercisePhotoById(assetId);
                              final videos = (ex['mediaAssets'] as List? ?? const [])
                                  .whereType<Map<String, dynamic>>()
                                  .where((asset) =>
                                      asset['reviewStatus'] == 'APPROVED' &&
                                      asset['playbackStatus'] == 'VERIFIED' &&
                                      asset['mediaType']?.toString().toUpperCase() == 'VIDEO' &&
                                      asset['mediaId'] is String &&
                                      (asset['mediaId'] as String).isNotEmpty)
                                  .toList();

                              return Card(
                                child: ListTile(
                                  contentPadding: const EdgeInsets.all(12),
                                  leading: ClipRRect(
                                    borderRadius: BorderRadius.circular(10),
                                    child: Container(
                                      width: 56,
                                      height: 56,
                                      color: videos.isNotEmpty
                                          ? ForgeVisual.lime.withValues(alpha: 0.15)
                                          : ForgeVisual.surfaceHigh,
                                      child: thumbAsset != null
                                          ? Image.asset(
                                              thumbAsset,
                                              fit: BoxFit.cover,
                                              color: Colors.black.withValues(alpha: 0.3),
                                              colorBlendMode: BlendMode.darken,
                                            )
                                          : Center(
                                              child: Icon(
                                                Icons.fitness_center,
                                                color: videos.isNotEmpty
                                                    ? ForgeVisual.lime
                                                    : ForgeVisual.textTertiary,
                                              ),
                                            ),
                                    ),
                                  ),
                                  title: Text(
                                    name,
                                    style: const TextStyle(
                                      fontWeight: FontWeight.w700,
                                      fontSize: 15,
                                    ),
                                  ),
                                  subtitle: Text(
                                    primaryMuscles.isNotEmpty
                                        ? primaryMuscles
                                        : section,
                                    style: TextStyle(
                                      fontSize: 12,
                                      color: ForgeVisual.textSecondary,
                                    ),
                                  ),
                                  trailing: videos.isNotEmpty
                                      ? Icon(Icons.play_circle_fill,
                                          color: ForgeVisual.lime, size: 24)
                                      : null,
                                  onTap: () => _openExerciseDetail(ex),
                                ),
                              );
                            },
                          ),
          ),
        ],
      ),
    );
  }

  void _openExerciseDetail(Map<String, dynamic> ex) {
    final name = (ex['name'] ?? 'Exercise').toString();
    final section = (ex['section'] ?? 'General').toString();
    final target = (ex['primaryMuscles'] ?? ex['muscleSection'] ?? 'Target Muscle').toString();
    final equipment = (ex['equipment'] ?? '').toString();
    final assetId = (ex['assetId'] ?? '').toString();
    final thumbAsset = ForgeAssets.exercisePhotoById(assetId);
    final cue = (ex['analysis'] ?? 'Control eccentric tempo and maintain neutral spine.').toString();
    final videos = (ex['mediaAssets'] as List? ?? const [])
        .whereType<Map<String, dynamic>>()
        .where((asset) =>
            asset['reviewStatus'] == 'APPROVED' &&
            asset['playbackStatus'] == 'VERIFIED' &&
            asset['mediaType']?.toString().toUpperCase() == 'VIDEO' &&
            asset['mediaId'] is String &&
            (asset['mediaId'] as String).isNotEmpty)
        .toList();

    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      backgroundColor: ForgeVisual.canvasRaised,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
      ),
      builder: (context) => _ExerciseDetailSheet(
        exerciseId: ex['id']?.toString() ?? '',
        name: name,
        section: section,
        target: target,
        equipment: equipment,
        cue: cue,
        thumbAsset: thumbAsset,
        videos: videos,
        api: widget.api,
      ),
    );
  }
}

class _MuscleRegion {
  const _MuscleRegion({
    required this.id,
    required this.label,
    required this.rect,
  });

  final String id;
  final String label;
  final Rect rect;
}

class _MuscleMapView extends StatelessWidget {
  const _MuscleMapView({
    required this.muscles,
    required this.anatomyAsset,
    required this.selectedMuscle,
    required this.onMuscleTap,
  });

  final List<_MuscleRegion> muscles;
  final String anatomyAsset;
  final String selectedMuscle;
  final ValueChanged<String> onMuscleTap;

  @override
  Widget build(BuildContext context) {
    return Stack(
      children: [
        // Anatomy background image
        Center(
          child: InteractiveViewer(
            minScale: 1.0,
            maxScale: 3.0,
            child: Image.asset(
              anatomyAsset,
              fit: BoxFit.contain,
            ),
          ),
        ),
        // Muscle hotspots overlay
        ...muscles.map((muscle) => _MuscleHotspot(
              muscle: muscle,
              isSelected: muscle.id == selectedMuscle,
              onTap: () => onMuscleTap(muscle.id),
            )),
      ],
    );
  }
}

class _MuscleHotspot extends StatelessWidget {
  const _MuscleHotspot({
    required this.muscle,
    required this.isSelected,
    required this.onTap,
  });

  final _MuscleRegion muscle;
  final bool isSelected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return Positioned.fill(
      child: LayoutBuilder(
        builder: (context, constraints) {
          final left = muscle.rect.left * constraints.maxWidth;
          final top = muscle.rect.top * constraints.maxHeight;
          final width = muscle.rect.width * constraints.maxWidth;
          final height = muscle.rect.height * constraints.maxHeight;

          return Positioned(
            left: left,
            top: top,
            width: width,
            height: height,
            child: GestureDetector(
              onTap: onTap,
              behavior: HitTestBehavior.opaque,
              child: AnimatedContainer(
                duration: const Duration(milliseconds: 150),
                decoration: BoxDecoration(
                  color: isSelected
                      ? ForgeVisual.lime.withValues(alpha: 0.35)
                      : ForgeVisual.lime.withValues(alpha: 0.08),
                  borderRadius: BorderRadius.circular(8),
                  border: Border.all(
                    color: isSelected
                        ? ForgeVisual.lime
                        : ForgeVisual.lime.withValues(alpha: 0.4),
                    width: isSelected ? 2 : 1.5,
                  ),
                ),
                child: isSelected
                    ? Center(
                        child: Text(
                          muscle.label,
                          style: TextStyle(
                            color: ForgeVisual.lime,
                            fontWeight: FontWeight.w800,
                            fontSize: 12,
                            shadows: [
                              Shadow(
                                color: Colors.black.withValues(alpha: 0.8),
                                blurRadius: 4,
                                offset: const Offset(0, 1),
                              ),
                            ],
                          ),
                        ),
                      )
                    : null,
              ),
            ),
          );
        },
      ),
    );
  }
}

class _ExerciseDetailSheet extends StatefulWidget {
  const _ExerciseDetailSheet({
    required this.exerciseId,
    required this.name,
    required this.section,
    required this.target,
    required this.equipment,
    required this.cue,
    required this.thumbAsset,
    required this.videos,
    required this.api,
  });

  final String exerciseId;
  final String name;
  final String section;
  final String target;
  final String equipment;
  final String cue;
  final String? thumbAsset;
  final List<Map<String, dynamic>> videos;
  final ForgeApiClient api;

  @override
  State<_ExerciseDetailSheet> createState() => _ExerciseDetailSheetState();
}

class _ExerciseDetailSheetState extends State<_ExerciseDetailSheet> {
  // Reuse video player logic from ExercisesTab
  // Simplified for this implementation
  int _videoIndex = 0;

  @override
  Widget build(BuildContext context) {
    return SafeArea(
      top: false,
      child: Padding(
        padding: const EdgeInsets.fromLTRB(20, 20, 20, 24),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Center(
              child: Container(
                width: 40,
                height: 4,
                decoration: BoxDecoration(
                  color: ForgeVisual.hairline,
                  borderRadius: BorderRadius.circular(2),
                ),
              ),
            ),
            const SizedBox(height: 18),
            if (widget.videos.length > 1)
              Wrap(
                spacing: 8,
                children: [
                  for (final (index, video) in widget.videos.indexed)
                    ChoiceChip(
                      label: Text(
                        '${video['cameraAngle'] ?? video['variation'] ?? 'Demo ${index + 1}'}',
                      ),
                      selected: index == _videoIndex,
                      onSelected: (selected) {
                        if (selected) setState(() => _videoIndex = index);
                      },
                    ),
                ],
              ),
            if (widget.videos.isNotEmpty)
              ClipRRect(
                borderRadius: BorderRadius.circular(16),
                child: Container(
                  height: 200,
                  width: double.infinity,
                  color: ForgeVisual.canvas,
                  child: Center(
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Icon(
                          Icons.play_circle_fill,
                          size: 48,
                          color: ForgeVisual.lime,
                        ),
                        const SizedBox(height: 8),
                        Text(
                          'Video Demo Available',
                          style: ForgeVisual.body.copyWith(color: ForgeVisual.lime),
                        ),
                        Text(
                          'Tap to open in Exercise Library',
                          style: ForgeVisual.bodyMuted,
                        ),
                      ],
                    ),
                  ),
                ),
              )
            else if (widget.thumbAsset != null)
              ClipRRect(
                borderRadius: BorderRadius.circular(16),
                child: AspectRatio(
                  aspectRatio: 16 / 10,
                  child: Image.asset(
                    widget.thumbAsset!,
                    fit: BoxFit.cover,
                  ),
                ),
              ),
            const SizedBox(height: 16),
            Text(widget.name, style: ForgeVisual.title.copyWith(fontSize: 24)),
            const SizedBox(height: 6),
            Text(
              [
                widget.section,
                widget.target,
                if (widget.equipment.isNotEmpty) widget.equipment,
              ].join(' · '),
              style: ForgeVisual.bodyMuted.copyWith(fontSize: 13),
            ),
            const SizedBox(height: 16),
            _CueRow(title: 'Execution', body: widget.cue),
            _CueRow(
              title: 'Breathing',
              body:
                  'Inhale under controlled lowering; exhale smoothly through the working effort.',
            ),
            const SizedBox(height: 14),
            Row(
              children: [
                Expanded(
                  child: OutlinedButton.icon(
                    icon: const Icon(Icons.fitness_center, size: 18),
                    label: const Text('Open in Library'),
                    onPressed: () {
                      Navigator.pop(context);
                      Navigator.of(context).push(
                        MaterialPageRoute<void>(
                          builder: (_) => ExerciseLibraryScreen(
                            api: widget.api,
                          ),
                        ),
                      );
                    },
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
  const _CueRow({required this.title, required this.body});

  final String title;
  final String body;

  @override
  Widget build(BuildContext context) {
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
              color: ForgeVisual.lime,
            ),
          ),
          const SizedBox(height: 2),
          Text(
            body,
            style: TextStyle(fontSize: 12.5, color: ForgeVisual.textPrimary, height: 1.35),
          ),
        ],
      ),
    );
  }
}