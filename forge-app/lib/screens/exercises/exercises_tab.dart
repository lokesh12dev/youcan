import 'package:flutter/material.dart';
import 'package:video_player/video_player.dart';
import '../../core/config/app_config.dart';
import '../../services/api_client.dart';
import '../../theme/forge_theme.dart';
import '../../visual/screens/exercise_library_screen.dart';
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
    return '${AppConfig.apiOrigin}/media/exercises/$encoded';
  }

  void _openFeelFeedbackSheet(
    BuildContext context,
    String exerciseId,
    String exerciseName,
    String target,
    String warning,
  ) {
    String selectedZone = target;
    String? serverCue;

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: ForgeColors.surface,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
      ),
      builder: (ctx) {
        return StatefulBuilder(
          builder: (ctx, setSheetState) {
            final isWarning = selectedZone == warning;
            return Padding(
              padding: const EdgeInsets.all(20),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    'Where did you feel $exerciseName?',
                    style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w800),
                  ),
                  const SizedBox(height: 6),
                  const Text(
                    'Tap the muscle or joint area you felt most during this set. We customize your cues & next workout.',
                    style: TextStyle(fontSize: 13, color: ForgeColors.textSecondary),
                  ),
                  const SizedBox(height: 16),
                  Wrap(
                    spacing: 8,
                    runSpacing: 8,
                    children: [
                      ChoiceChip(
                        label: Text('Target: $target'),
                        selected: selectedZone == target,
                        selectedColor: ForgeColors.lime,
                        labelStyle: TextStyle(
                          fontWeight: FontWeight.w700,
                          color: selectedZone == target
                              ? ForgeColors.onAccent
                              : ForgeColors.charcoal,
                        ),
                        onSelected: (_) => setSheetState(() => selectedZone = target),
                      ),
                      ChoiceChip(
                        label: Text('Pain/Strain: $warning'),
                        selected: selectedZone == warning,
                        selectedColor: const Color(0xFFFEE2E2),
                        onSelected: (_) => setSheetState(() => selectedZone = warning),
                      ),
                    ],
                  ),
                  const SizedBox(height: 14),
                  Container(
                    padding: const EdgeInsets.all(12),
                    decoration: BoxDecoration(
                      color: isWarning ? const Color(0xFFFEF2F2) : ForgeColors.limeSoft,
                      borderRadius: BorderRadius.circular(12),
                    ),
                    child: Text(
                      serverCue ??
                          (isWarning
                              ? 'Warning Zone Detected: Reduce weight by 20%, check form with AI Camera, or notify your trainer in Space.'
                              : 'Great! You are hitting the target muscle cleanly. Ready for progressive overload.'),
                      style: TextStyle(
                        fontSize: 13,
                        fontWeight: FontWeight.w600,
                        color: isWarning ? ForgeColors.danger : ForgeColors.charcoal,
                      ),
                    ),
                  ),
                  const SizedBox(height: 16),
                  SizedBox(
                    width: double.infinity,
                    child: FilledButton(
                      style: FilledButton.styleFrom(
                        backgroundColor: ForgeColors.charcoal,
                        foregroundColor: Colors.white,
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
                  'Exercises (${_exercises.length})',
                  style: const TextStyle(fontSize: 24, fontWeight: FontWeight.w800),
                ),
                Wrap(
                  spacing: 8,
                  children: [
                    OutlinedButton.icon(
                      key: const Key('exercises-library-btn'),
                      style: OutlinedButton.styleFrom(
                        foregroundColor: ForgeColors.charcoal,
                      ),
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
                        backgroundColor: ForgeColors.lime,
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
              hintText: 'Search 467 exercises or muscles...',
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
              return ChoiceChip(
                label: Text(_cleanSectionLabel(sec)),
                selected: selected,
                selectedColor: ForgeColors.charcoal,
                labelStyle: TextStyle(
                  color: selected ? Colors.white : ForgeColors.charcoal,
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
                            const Icon(Icons.cloud_off, size: 36, color: ForgeColors.textSecondary),
                            const SizedBox(height: 8),
                            Text(
                              _errorText!,
                              textAlign: TextAlign.center,
                              style: const TextStyle(color: ForgeColors.textSecondary),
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
                  itemCount: _exercises.length,
                  itemBuilder: (context, index) {
                    final ex = _exercises[index];
                    final id = (ex['id'] ?? 'ex-$index').toString();
                    final name = (ex['name'] ?? 'Exercise').toString();
                    final section = _cleanSectionLabel((ex['section'] ?? 'General').toString());
                    final target = (ex['muscleSection'] ?? ex['primaryMuscles'] ?? 'Target Muscle').toString();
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
                            backgroundColor: ForgeColors.surface,
                            shape: const RoundedRectangleBorder(
                              borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
                            ),
                            builder: (_) => _ExerciseDetailSheet(
                              name: name,
                              section: section,
                              target: target,
                              warning: warning,
                              cue: cue,
                              videoUrl: videoUrl,
                              api: widget.api,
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
                                  Container(
                                    width: 48,
                                    height: 48,
                                    decoration: BoxDecoration(
                                      color: videoUrl != null ? ForgeColors.limeSoft : ForgeColors.surfaceMuted,
                                      borderRadius: BorderRadius.circular(12),
                                    ),
                                    child: const Icon(Icons.play_circle_fill, size: 28),
                                  ),
                                  const SizedBox(width: 12),
                                  Expanded(
                                    child: Column(
                                      crossAxisAlignment: CrossAxisAlignment.start,
                                      children: [
                                        Text(name, style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 16)),
                                        Text('$section · $target', style: const TextStyle(color: ForgeColors.textSecondary, fontSize: 12)),
                                      ],
                                    ),
                                  ),
                                ],
                              ),
                              const SizedBox(height: 10),
                              Text(cue, style: const TextStyle(fontSize: 13)),
                              const SizedBox(height: 10),
                              Row(
                                children: [
                                  Expanded(
                                    child: Container(
                                      padding: const EdgeInsets.all(8),
                                      decoration: BoxDecoration(
                                        color: ForgeColors.limeSoft,
                                        borderRadius: BorderRadius.circular(10),
                                      ),
                                      child: Text('Target: $target', style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w700)),
                                    ),
                                  ),
                                  const SizedBox(width: 8),
                                  Expanded(
                                    child: Container(
                                      padding: const EdgeInsets.all(8),
                                      decoration: BoxDecoration(
                                        color: const Color(0xFFFEF2F2),
                                        borderRadius: BorderRadius.circular(10),
                                      ),
                                      child: Text('Watch Pain: $warning', style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w700, color: ForgeColors.danger)),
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

class _ExerciseDetailSheet extends StatefulWidget {
  const _ExerciseDetailSheet({
    required this.name,
    required this.section,
    required this.target,
    required this.warning,
    required this.cue,
    required this.videoUrl,
    required this.api,
  });

  final String name;
  final String section;
  final String target;
  final String warning;
  final String cue;
  final String? videoUrl;
  final ForgeApiClient api;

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
    return Padding(
      padding: const EdgeInsets.all(20),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(widget.name, style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w800)),
          Text('${widget.section} · Target: ${widget.target}',
              style: const TextStyle(color: ForgeColors.textSecondary, fontSize: 12)),
          const SizedBox(height: 12),
          ClipRRect(
            borderRadius: BorderRadius.circular(16),
            child: Container(
              height: 200,
              width: double.infinity,
              color: ForgeColors.charcoal,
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
                              color: ForgeColors.lime,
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
                                Icon(Icons.play_circle_filled, color: ForgeColors.lime, size: 42),
                                SizedBox(height: 6),
                                Text('Demo video available on local server (port 3030)',
                                    style: TextStyle(color: Colors.white70, fontSize: 11)),
                              ],
                            )
                          : const CircularProgressIndicator(color: ForgeColors.lime),
                    ),
            ),
          ),
          const SizedBox(height: 12),
          Text('Form Cue: ${widget.cue}', style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600)),
          const SizedBox(height: 6),
          Text('Common Mistake: Letting ${widget.warning} take over instead of ${widget.target}.',
              style: const TextStyle(fontSize: 12, color: ForgeColors.danger)),
          const SizedBox(height: 14),
          SizedBox(
            width: double.infinity,
            child: FilledButton.icon(
              style: FilledButton.styleFrom(backgroundColor: ForgeColors.lime, foregroundColor: ForgeColors.onAccent),
              onPressed: () {
                Navigator.pop(context);
                Navigator.of(context).push(MaterialPageRoute(
                    builder: (_) => AiFormCoachScreen(api: widget.api)));
              },
              icon: const Icon(Icons.videocam),
              label: const Text('Open Form Simulator', style: TextStyle(fontWeight: FontWeight.w800)),
            ),
          ),
        ],
      ),
    );
  }
}
