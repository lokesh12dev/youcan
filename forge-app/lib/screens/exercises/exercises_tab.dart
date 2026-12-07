import 'package:flutter/material.dart';
import 'package:video_player/video_player.dart';
import '../../services/api_client.dart';
import '../../theme/forge_theme.dart';
import '../../visual/screens/exercise_library_screen.dart';
import '../../visual/tokens/forge_assets.dart';
import '../ai_coach/ai_form_coach_screen.dart';

class ExercisesTab extends StatefulWidget {
  const ExercisesTab({super.key, required this.api});

  final ForgeApiClient api;

  @override
  State<ExercisesTab> createState() => _ExercisesTabState();
}

class _ExercisesTabState extends State<ExercisesTab> {
  final _searchController = TextEditingController();
  String _selectedSection = 'All';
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
    if (_selectedEquipment == 'All') return _exercises;
    final key = _selectedEquipment.toLowerCase();
    return _exercises.where((ex) {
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
    _loadSections();
    _loadExercises();
  }

  @override
  void dispose() {
    _searchController.dispose();
    super.dispose();
  }

  Future<void> _loadSections() async {
    try {
      final rows = await widget.api.fetchExerciseSections();
      if (rows.isNotEmpty && mounted) {
        setState(() {
          _sections = ['All', ...rows.map((r) => r['section'].toString())];
        });
      }
    } on ApiException {
      // Keep default section list offline; surface error in _loadExercises.
    }
  }

  Future<void> _loadExercises() async {
    setState(() {
      _loading = true;
      _errorText = null;
    });
    try {
      final rows = await widget.api.fetchExercises(
        section: _selectedSection,
        query: _searchController.text.trim(),
      );
      if (!mounted) return;
      setState(() {
        _exercises = rows;
        _loading = false;
      });
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() {
        _errorText = e.message;
        _loading = false;
      });
    }
  }

  String _cleanSectionLabel(String raw) => raw.replaceFirst(RegExp(r'^\d+\s+'), '');

  String? _buildVideoUrl(String videoPath) {
    if (videoPath.isEmpty || !videoPath.toLowerCase().endsWith('.mp4')) return null;
    final stripped = videoPath.startsWith('Exercise Library/')
        ? videoPath.substring('Exercise Library/'.length)
        : videoPath;
    final encoded = stripped.split('/').map(Uri.encodeComponent).join('/');
    final origin = widget.api.baseUrl.replaceFirst(RegExp(r'/api/v\d+/?$'), '');
    return '$origin/media/exercises/$encoded';
  }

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
                          label: Text('Target: $target'),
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
                          label: Text('Pain/Strain: $warning'),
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
                                ? 'Joint strain flagged: reduce load by 20%, slow the eccentric tempo, or consult a trainer/clinician if discomfort persists.'
                                : 'Target muscle activation looks solid. Keep steady control and apply progressive overload when reps feel smooth.'),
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
                            Future.delayed(const Duration(milliseconds: 900), () {
                              if (ctx.mounted) Navigator.pop(ctx);
                            });
                          } on ApiException catch (e) {
                            if (!ctx.mounted) return;
                            setSheetState(() => serverCue = 'Could not save feedback: ${e.message}');
                          }
                        },
                        child: const Text('Save Feedback & Customize'),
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
        Padding(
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
                            builder: (_) =>
                                ExerciseLibraryScreen(api: widget.api),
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
            itemCount: _equipmentFilters.length,
            separatorBuilder: (_, _) => const SizedBox(width: 6),
            itemBuilder: (_, i) {
              final eq = _equipmentFilters[i];
              final selected = _selectedEquipment == eq;
              final cs = Theme.of(context).colorScheme;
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
                  : ListView.builder(
                  padding: const EdgeInsets.fromLTRB(18, 4, 18, 24),
                  itemCount: _visibleExercises.length,
                  itemBuilder: (context, index) {
                    final cs = Theme.of(context).colorScheme;
                    final ex = _visibleExercises[index];
                    final id = (ex['id'] ?? 'ex-$index').toString();
                    final assetId = (ex['assetId'] ?? '').toString();
                    final thumbAsset = ForgeAssets.exercisePhotoById(assetId);
                    final name = (ex['name'] ?? 'Exercise').toString();
                    final section = _cleanSectionLabel((ex['section'] ?? 'General').toString());
                    final target = (ex['muscleSection'] ?? ex['primaryMuscles'] ?? 'Target Muscle').toString();
                    final equipmentLabel = (ex['equipment'] ?? '').toString().trim();
                    final metaLine = target.toLowerCase() == section.toLowerCase()
                        ? (equipmentLabel.isNotEmpty ? '$section · $equipmentLabel' : section)
                        : '$section · $target';
                    final warning = 'Lower Back / Joints';
                    final cue = (ex['analysis'] ?? 'Control eccentric tempo and maintain neutral spine.').toString();
                    final videoUrl = _buildVideoUrl((ex['videoPath'] ?? '').toString());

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
                              name: name,
                              section: section,
                              target: target,
                              equipment: equipmentLabel,
                              warning: warning,
                              cue: cue,
                              videoUrl: videoUrl,
                              api: widget.api,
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
                                        color: videoUrl != null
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
                                              color: videoUrl != null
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
                            'Strain Zone: $warningLabel',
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
    required this.name,
    required this.section,
    required this.target,
    required this.equipment,
    required this.warning,
    required this.cue,
    required this.videoUrl,
    required this.api,
    required this.onOpenFeelFeedback,
  });

  final String exerciseId;
  final String name;
  final String section;
  final String target;
  final String equipment;
  final String warning;
  final String cue;
  final String? videoUrl;
  final ForgeApiClient api;
  final VoidCallback onOpenFeelFeedback;

  @override
  State<_ExerciseDetailSheet> createState() => _ExerciseDetailSheetState();
}

class _ExerciseDetailSheetState extends State<_ExerciseDetailSheet> {
  VideoPlayerController? _controller;
  bool _ready = false;
  bool _failed = false;

  @override
  void initState() {
    super.initState();
    if (widget.videoUrl != null) {
      _controller = VideoPlayerController.networkUrl(Uri.parse(widget.videoUrl!))
        ..setLooping(true)
        ..initialize().then((_) {
          if (!mounted) return;
          setState(() => _ready = true);
          _controller?.play();
        }).catchError((_) {
          if (!mounted) return;
          setState(() => _failed = true);
        });
    } else {
      _failed = true;
    }
  }

  @override
  void dispose() {
    _controller?.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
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
              widget.equipment.isNotEmpty
                  ? '${widget.section} · ${widget.target} · ${widget.equipment}'
                  : '${widget.section} · Target: ${widget.target}',
              style: TextStyle(color: cs.onSurfaceVariant, fontSize: 12),
            ),
            const SizedBox(height: 12),
            ClipRRect(
              borderRadius: BorderRadius.circular(16),
              child: Container(
                height: 200,
                width: double.infinity,
                color: ForgeColors.darkBackground,
                child: _ready && _controller != null
                    ? Stack(
                        alignment: Alignment.center,
                        children: [
                          AspectRatio(
                            aspectRatio: _controller!.value.aspectRatio,
                            child: VideoPlayer(_controller!),
                          ),
                          Positioned(
                            bottom: 8,
                            right: 8,
                            child: IconButton.filled(
                              style: IconButton.styleFrom(backgroundColor: Colors.black54),
                              icon: Icon(
                                _controller!.value.isPlaying ? Icons.pause : Icons.play_arrow,
                                color: ForgeColors.crimson,
                              ),
                              onPressed: () {
                                setState(() {
                                  _controller!.value.isPlaying
                                      ? _controller!.pause()
                                      : _controller!.play();
                                });
                              },
                            ),
                          ),
                        ],
                      )
                    : Center(
                        child: _failed
                            ? const Column(
                                mainAxisAlignment: MainAxisAlignment.center,
                                children: [
                                  Icon(Icons.play_circle_filled, color: ForgeColors.crimson, size: 42),
                                  SizedBox(height: 6),
                                  Text(
                                    'Demo video preview unavailable offline',
                                    style: TextStyle(color: Colors.white70, fontSize: 11),
                                  ),
                                ],
                              )
                            : const CircularProgressIndicator(color: ForgeColors.crimson),
                      ),
              ),
            ),
            const SizedBox(height: 14),
            _CueRow(title: 'Setup & Alignment', body: 'Set stable stance and brace core before initiating ${widget.target}.'),
            _CueRow(title: 'Execution Cue', body: widget.cue),
            _CueRow(title: 'Breathing', body: 'Inhale under controlled lowering; exhale through the primary press/pull.'),
            _CueRow(title: 'Common Mistakes', body: 'Using momentum or letting ${widget.warning} compensate instead of ${widget.target}.', isWarning: true),
            _CueRow(title: 'Progression / Regression', body: 'Regress with lighter load or slower 3-1-1 tempo; progress load only when all reps stay crisp.'),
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
                const SizedBox(width: 10),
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
                    label: const Text('Form Sim', style: TextStyle(fontWeight: FontWeight.w800)),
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
