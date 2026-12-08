import 'dart:async';

import 'package:flutter/material.dart';

import '../../core/storage/offline_vault.dart';
import '../../services/api_client.dart';
import '../tokens/forge_assets.dart';
import '../tokens/forge_visual_tokens.dart';
import '../widgets/forge_components.dart';
import '../widgets/forge_icon.dart';
import '../widgets/forge_scaffold.dart';

/// One row of `GET /exercises` (Prisma `Exercise`).
@immutable
class ExerciseEntry {
  const ExerciseEntry({
    required this.id,
    required this.assetId,
    required this.name,
    required this.section,
    required this.muscleSection,
    required this.primaryMuscles,
    required this.mediaType,
    this.durationSeconds,
  });

  factory ExerciseEntry.fromJson(Map<String, dynamic> json) {
    return ExerciseEntry(
      id: '${json['id'] ?? ''}',
      assetId: '${json['assetId'] ?? ''}',
      name: '${json['name'] ?? 'Exercise'}',
      section: '${json['section'] ?? 'All'}',
      muscleSection: '${json['muscleSection'] ?? ''}',
      primaryMuscles: '${json['primaryMuscles'] ?? ''}',
      mediaType: '${json['mediaType'] ?? 'Video'}',
      durationSeconds: (json['durationSeconds'] as num?)?.toDouble(),
    );
  }

  final String id;
  final String assetId;
  final String name;
  final String section;
  final String muscleSection;
  final String primaryMuscles;
  final String mediaType;
  final double? durationSeconds;

  String? get photo => ForgeAssets.exercisePhotoById(assetId);
}

/// Reference 06: full-bleed editorial card with an overline, display title and
/// a measured 26 px corner radius.
class ExerciseEditorialCard extends StatelessWidget {
  const ExerciseEditorialCard({
    super.key,
    required this.overline,
    required this.title,
    required this.subtitle,
    this.asset,
    this.icon,
    this.onTap,
    this.height = 200,
  });

  final String overline;
  final String title;
  final String subtitle;
  final String? asset;
  final String? icon;
  final VoidCallback? onTap;
  final double height;

  @override
  Widget build(BuildContext context) {
    final content = ClipRRect(
      borderRadius: BorderRadius.circular(26),
      child: SizedBox(
        height: height,
        width: double.infinity,
        child: Stack(
          fit: StackFit.expand,
          children: [
            if (asset != null)
              ForgePhoto(asset!)
            else
              const DecoratedBox(
                decoration: BoxDecoration(
                  gradient: LinearGradient(
                    begin: Alignment.topLeft,
                    end: Alignment.bottomRight,
                    colors: [Color(0xFF23262B), Color(0xFF121316)],
                  ),
                ),
              ),
            const DecoratedBox(
              decoration: BoxDecoration(gradient: ForgeVisual.photoScrim),
            ),
            if (asset == null && icon != null)
              Center(
                child: ForgeIcon(
                  icon!,
                  size: 56,
                  color: ForgeVisual.textTertiary,
                ),
              ),
            Padding(
              padding: const EdgeInsets.all(18),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  ForgePill(
                    overline.toUpperCase(),
                    color: ForgeVisual.lime.withValues(alpha: 0.16),
                    textColor: ForgeVisual.lime,
                  ),
                  Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Text(
                        title,
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                        style: ForgeVisual.title.copyWith(fontSize: 24),
                      ),
                      const SizedBox(height: 4),
                      Text(
                        subtitle,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: ForgeVisual.bodyMuted.copyWith(fontSize: 13),
                      ),
                    ],
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
    if (onTap == null) return content;
    return GestureDetector(
      onTap: onTap,
      behavior: HitTestBehavior.opaque,
      child: content,
    );
  }
}

/// Reference 07: square photographic exercise tile.
class ExerciseGridTile extends StatelessWidget {
  const ExerciseGridTile({
    super.key,
    required this.exercise,
    this.onTap,
  });

  final ExerciseEntry exercise;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTap: onTap,
      behavior: HitTestBehavior.opaque,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          AspectRatio(
            aspectRatio: 1,
            child: ClipRRect(
              borderRadius: BorderRadius.circular(ForgeVisual.rMd),
              child: Stack(
                fit: StackFit.expand,
                children: [
                  if (exercise.photo != null)
                    ForgePhoto(exercise.photo!)
                  else
                    const DecoratedBox(
                      decoration: BoxDecoration(
                        gradient: LinearGradient(
                          begin: Alignment.topLeft,
                          end: Alignment.bottomRight,
                          colors: [Color(0xFF202329), Color(0xFF141518)],
                        ),
                      ),
                    ),
                  if (exercise.photo == null)
                    Center(
                      child: ForgeIcon(
                        ForgeAssets.iDumbbell,
                        size: 28,
                        color: ForgeVisual.textTertiary,
                      ),
                    ),
                  Positioned(
                    left: 8,
                    top: 8,
                    child: Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 7,
                        vertical: 3,
                      ),
                      decoration: BoxDecoration(
                        color: Colors.black.withValues(alpha: 0.55),
                        borderRadius: BorderRadius.circular(ForgeVisual.rPill),
                      ),
                      child: Text(
                        exercise.mediaType.toUpperCase(),
                        style: ForgeVisual.overline.copyWith(
                          fontSize: 9,
                          color: Colors.white,
                        ),
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ),
          const SizedBox(height: 8),
          Text(
            exercise.name,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: ForgeVisual.body.copyWith(
              fontWeight: FontWeight.w600,
              fontSize: 13.5,
            ),
          ),
          const SizedBox(height: 2),
          Text(
            exercise.primaryMuscles.isEmpty
                ? exercise.section
                : exercise.primaryMuscles,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: ForgeVisual.label.copyWith(
              color: ForgeVisual.textTertiary,
              fontWeight: FontWeight.w400,
            ),
          ),
        ],
      ),
    );
  }
}

/// Reference 06/07 exercise library, backed by `GET /exercises`.
class ExerciseLibraryScreen extends StatefulWidget {
  const ExerciseLibraryScreen({super.key, required this.api, this.vault});

  final ForgeApiClient api;
  final OfflineVault? vault;

  @override
  State<ExerciseLibraryScreen> createState() => _ExerciseLibraryScreenState();
}

class _ExerciseLibraryScreenState extends State<ExerciseLibraryScreen> {
  final _search = TextEditingController();
  Timer? _debounce;
  bool _loading = true;
  String? _error;
  String _section = 'All';
  List<String> _sections = const ['All'];
  List<ExerciseEntry> _exercises = const [];

  @override
  void initState() {
    super.initState();
    _load();
    _loadSections();
  }

  @override
  void dispose() {
    _debounce?.cancel();
    _search.dispose();
    super.dispose();
  }

  Future<void> _loadSections() async {
    try {
      final sections = await widget.api.fetchExerciseSections();
      if (!mounted) return;
      final names = sections
          .map((section) => '${section['name'] ?? section['section'] ?? ''}')
          .where((name) => name.isNotEmpty)
          .toList(growable: false);
      if (names.isNotEmpty) {
        setState(() => _sections = ['All', ...names]);
      }
    } catch (_) {
      // Sections are optional chrome; the library still loads without them.
    }
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final rows = await widget.api.fetchExercises(
        section: _section == 'All' ? null : _section,
        query: _search.text.trim().isEmpty ? null : _search.text.trim(),
      );
      if (_section == 'All' && _search.text.trim().isEmpty) {
        await widget.vault?.saveJsonList('exercises_all_cache', rows);
      }
      if (!mounted) return;
      setState(() {
        _exercises = rows.map(ExerciseEntry.fromJson).toList(growable: false);
        _loading = false;
      });
    } on ApiException catch (error) {
      if (!mounted) return;
      if (error.isNetworkError && widget.vault != null) {
        var cached = widget.vault!.loadJsonList('exercises_all_cache');
        if (_section != 'All') {
          cached = cached
              .where((r) => (r['section'] ?? '').toString() == _section)
              .toList();
        }
        final q = _search.text.trim().toLowerCase();
        if (q.isNotEmpty) {
          cached = cached
              .where((r) => '${r['name']} ${r['muscleSection']}'
                  .toLowerCase()
                  .contains(q))
              .toList();
        }
        if (cached.isNotEmpty) {
          setState(() {
            _exercises =
                cached.map(ExerciseEntry.fromJson).toList(growable: false);
            _error = null;
            _loading = false;
          });
          return;
        }
      }
      setState(() {
        _error = error.message;
        _loading = false;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _error = 'Could not load exercises.';
        _loading = false;
      });
    }
  }

  void _onSearchChanged(String _) {
    _debounce?.cancel();
    _debounce = Timer(const Duration(milliseconds: 350), _load);
  }

  @override
  Widget build(BuildContext context) {
    final featured = _exercises.where((e) => e.photo != null).toList();
    return ForgeScaffold(
      title: 'Exercises',
      subtitle: _loading ? 'Loading…' : '${_exercises.length} results found',
      showBack: true,
      glow: ForgeVisual.lime,
      body: RefreshIndicator(
        color: ForgeVisual.lime,
        backgroundColor: ForgeVisual.surface,
        onRefresh: _load,
        child: ListView(
          physics: const AlwaysScrollableScrollPhysics(
            parent: BouncingScrollPhysics(),
          ),
          padding: const EdgeInsets.fromLTRB(
            ForgeVisual.pagePadding,
            4,
            ForgeVisual.pagePadding,
            32,
          ),
          children: [
            TextField(
              controller: _search,
              onChanged: _onSearchChanged,
              onSubmitted: (_) => _load(),
              style: ForgeVisual.body,
              textInputAction: TextInputAction.search,
              decoration: InputDecoration(
                hintText: 'Search exercises',
                hintStyle: ForgeVisual.bodyMuted,
                prefixIcon: const Padding(
                  padding: EdgeInsets.all(12),
                  child: ForgeIcon(
                    ForgeAssets.iSearch,
                    size: 18,
                    color: ForgeVisual.textTertiary,
                  ),
                ),
                filled: true,
                fillColor: ForgeVisual.surface,
                contentPadding: const EdgeInsets.symmetric(vertical: 14),
                border: OutlineInputBorder(
                  borderRadius: BorderRadius.circular(ForgeVisual.rPill),
                  borderSide: BorderSide.none,
                ),
              ),
            ),
            const SizedBox(height: 14),
            SizedBox(
              height: 36,
              child: ListView.separated(
                scrollDirection: Axis.horizontal,
                physics: const BouncingScrollPhysics(),
                itemCount: _sections.length,
                separatorBuilder: (_, _) => const SizedBox(width: 8),
                itemBuilder: (context, index) {
                  final section = _sections[index];
                  return ForgeFilterChip(
                    section,
                    selected: section == _section,
                    onTap: () {
                      setState(() => _section = section);
                      _load();
                    },
                  );
                },
              ),
            ),
            const SizedBox(height: 18),
            if (_error != null) ...[
              ForgeErrorNotice(message: _error!, onRetry: _load),
              const SizedBox(height: 14),
            ],
            if (_loading) ...[
              const ForgeSkeleton(height: 200, radius: 26),
              const SizedBox(height: 14),
              const ForgeSkeleton(height: 200, radius: 26),
            ] else if (_exercises.isEmpty) ...[
              const ForgeEmptyState(
                title: 'No exercises match',
                message:
                    'Try a different section or search term. The library only '
                    'shows exercises returned by the server.',
                icon: ForgeAssets.iDumbbell,
              ),
            ] else ...[
              if (featured.isNotEmpty) ...[
                ExerciseEditorialCard(
                  overline: featured.first.section,
                  title: featured.first.name,
                  subtitle: featured.first.primaryMuscles.isEmpty
                      ? featured.first.muscleSection
                      : featured.first.primaryMuscles,
                  asset: featured.first.photo,
                  onTap: () => _openDetail(featured.first),
                ),
                const SizedBox(height: 14),
              ],
              ForgeSectionHeader(
                'Library',
                actionLabel: '${_exercises.length}',
              ),
              GridView.builder(
                shrinkWrap: true,
                physics: const NeverScrollableScrollPhysics(),
                padding: EdgeInsets.zero,
                gridDelegate:
                    const SliverGridDelegateWithFixedCrossAxisCount(
                  crossAxisCount: 2,
                  mainAxisSpacing: 14,
                  crossAxisSpacing: 14,
                  childAspectRatio: 0.78,
                ),
                itemCount: _exercises.length,
                itemBuilder: (context, index) {
                  final exercise = _exercises[index];
                  return ExerciseGridTile(
                    exercise: exercise,
                    onTap: () => _openDetail(exercise),
                  );
                },
              ),
            ],
          ],
        ),
      ),
    );
  }

  void _openDetail(ExerciseEntry exercise) {
    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      backgroundColor: ForgeVisual.canvasRaised,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
      ),
      builder: (context) => _ExerciseDetailSheet(exercise: exercise),
    );
  }
}

class _ExerciseDetailSheet extends StatelessWidget {
  const _ExerciseDetailSheet({required this.exercise});

  final ExerciseEntry exercise;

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
            if (exercise.photo != null)
              ClipRRect(
                borderRadius: BorderRadius.circular(ForgeVisual.rLg),
                child: AspectRatio(
                  aspectRatio: 16 / 10,
                  child: ForgePhoto(exercise.photo!),
                ),
              ),
            const SizedBox(height: 16),
            Text(exercise.name, style: ForgeVisual.title.copyWith(fontSize: 24)),
            const SizedBox(height: 6),
            Text(
              [
                exercise.section,
                if (exercise.muscleSection.isNotEmpty) exercise.muscleSection,
                if (exercise.primaryMuscles.isNotEmpty) exercise.primaryMuscles,
              ].join(' · '),
              style: ForgeVisual.bodyMuted.copyWith(fontSize: 13),
            ),
            const SizedBox(height: 16),
            Row(
              children: [
                ForgeStatTile(
                  label: 'Media',
                  value: exercise.mediaType,
                  icon: ForgeAssets.iPlay,
                  width: 120,
                ),
                const SizedBox(width: 10),
                ForgeStatTile(
                  label: 'Duration',
                  value: exercise.durationSeconds == null
                      ? '—'
                      : '${exercise.durationSeconds!.round()}',
                  unit: exercise.durationSeconds == null ? null : 's',
                  icon: ForgeAssets.iTimer,
                  width: 120,
                ),
              ],
            ),
            const SizedBox(height: 18),
            Text(
              'Exercise media and coaching cues are provided by the server. '
              'Nothing is generated locally.',
              style: ForgeVisual.label.copyWith(
                color: ForgeVisual.textTertiary,
                fontWeight: FontWeight.w400,
              ),
            ),
          ],
        ),
      ),
    );
  }
}
