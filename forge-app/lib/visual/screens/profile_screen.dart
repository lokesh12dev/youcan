import 'package:flutter/material.dart';

import '../../core/storage/offline_vault.dart';
import '../../core/storage/sync_service.dart';
import '../../models/user_role.dart';
import '../../models/workout_models.dart';
import '../../services/api_client.dart';
import '../tokens/forge_assets.dart';
import '../tokens/forge_visual_tokens.dart';
import '../widgets/forge_components.dart';
import '../widgets/forge_icon.dart';
import '../widgets/forge_scaffold.dart';

/// Real aggregates derived from the user's own sessions. No placeholder values.
@immutable
class ProfileStats {
  const ProfileStats({
    required this.workouts,
    required this.totalMinutes,
    required this.streakDays,
    required this.volumeKg,
  });

  factory ProfileStats.fromSessions(Iterable<WorkoutSessionRecord> sessions) {
    var workouts = 0;
    var seconds = 0;
    var volume = 0.0;
    final days = <String>{};
    for (final session in sessions) {
      if (session.status == WorkoutStatus.completed) {
        workouts += 1;
        seconds += session.durationSeconds;
        volume += session.totalVolumeKg;
        if (session.workoutDate.isNotEmpty) days.add(session.workoutDate);
      }
    }
    return ProfileStats(
      workouts: workouts,
      totalMinutes: seconds ~/ 60,
      streakDays: _streak(days),
      volumeKg: volume,
    );
  }

  final int workouts;
  final int totalMinutes;
  final int streakDays;
  final double volumeKg;

  static int _streak(Set<String> days) {
    if (days.isEmpty) return 0;
    var cursor = DateTime.now();
    // A streak counts back from today; if today has no session, it may still
    // count from yesterday (the day is not over yet).
    String key(DateTime d) =>
        '${d.year.toString().padLeft(4, '0')}-'
        '${d.month.toString().padLeft(2, '0')}-'
        '${d.day.toString().padLeft(2, '0')}';
    if (!days.contains(key(cursor))) {
      cursor = cursor.subtract(const Duration(days: 1));
      if (!days.contains(key(cursor))) return 0;
    }
    var streak = 0;
    while (days.contains(key(cursor))) {
      streak += 1;
      cursor = cursor.subtract(const Duration(days: 1));
    }
    return streak;
  }
}

/// Reference 05 profile header: portrait, display name, handle and a 3-up stat
/// strip on the near-black canvas.
class ProfileView extends StatelessWidget {
  const ProfileView({
    super.key,
    required this.name,
    required this.subtitle,
    required this.stats,
    this.avatarAsset,
    this.avatarUrl,
    this.roleLabel,
  });

  final String name;
  final String subtitle;
  final ProfileStats stats;
  final String? avatarAsset;
  final String? avatarUrl;
  final String? roleLabel;

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          children: [
            _Avatar(asset: avatarAsset, url: avatarUrl),
            const SizedBox(width: 14),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                mainAxisSize: MainAxisSize.min,
                children: [
                  Text(
                    name,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: ForgeVisual.title.copyWith(fontSize: 24),
                  ),
                  const SizedBox(height: 3),
                  Text(
                    subtitle,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: ForgeVisual.bodyMuted.copyWith(fontSize: 13),
                  ),
                  if (roleLabel != null) ...[
                    const SizedBox(height: 8),
                    ForgePill(
                      roleLabel!,
                      color: ForgeVisual.blue.withValues(alpha: 0.16),
                      textColor: ForgeVisual.blue,
                    ),
                  ],
                ],
              ),
            ),
          ],
        ),
        const SizedBox(height: 22),
        Row(
          children: [
            Expanded(
              child: _Stat(
                label: 'Workouts',
                value: '${stats.workouts}',
                icon: ForgeAssets.iDumbbell,
              ),
            ),
            const SizedBox(width: 10),
            Expanded(
              child: _Stat(
                label: 'Minutes',
                value: '${stats.totalMinutes}',
                icon: ForgeAssets.iTimer,
              ),
            ),
            const SizedBox(width: 10),
            Expanded(
              child: _Stat(
                label: 'Streak',
                value: '${stats.streakDays}',
                unit: 'd',
                icon: ForgeAssets.iStreak,
              ),
            ),
          ],
        ),
      ],
    );
  }
}

class _Avatar extends StatelessWidget {
  const _Avatar({this.asset, this.url});

  final String? asset;
  final String? url;

  @override
  Widget build(BuildContext context) {
    Widget inner;
    if (url != null && url!.isNotEmpty) {
      inner = Image.network(
        url!,
        fit: BoxFit.cover,
        errorBuilder: (context, error, stack) => _fallback(),
      );
    } else if (asset != null) {
      inner = ForgePhoto(asset!);
    } else {
      inner = _fallback();
    }
    return Container(
      width: 72,
      height: 72,
      decoration: BoxDecoration(
        shape: BoxShape.circle,
        border: Border.all(color: ForgeVisual.blue, width: 2),
      ),
      clipBehavior: Clip.antiAlias,
      child: inner,
    );
  }

  Widget _fallback() => Container(
        color: ForgeVisual.surface,
        child: const Center(
          child: ForgeIcon(
            ForgeAssets.iProfile,
            size: 30,
            color: ForgeVisual.textTertiary,
          ),
        ),
      );
}

class _Stat extends StatelessWidget {
  const _Stat({
    required this.label,
    required this.value,
    required this.icon,
    this.unit,
  });

  final String label;
  final String value;
  final String icon;
  final String? unit;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 14),
      decoration: BoxDecoration(
        color: ForgeVisual.surface,
        borderRadius: BorderRadius.circular(ForgeVisual.rMd),
        border: Border.all(color: ForgeVisual.hairline.withValues(alpha: 0.6)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisSize: MainAxisSize.min,
        children: [
          ForgeIcon(icon, size: 15, color: ForgeVisual.textTertiary),
          const SizedBox(height: 10),
          RichText(
            text: TextSpan(
              children: [
                TextSpan(
                  text: value,
                  style: ForgeVisual.headline.copyWith(
                    fontSize: 22,
                    fontWeight: FontWeight.w700,
                  ),
                ),
                if (unit != null)
                  TextSpan(
                    text: unit,
                    style: ForgeVisual.label.copyWith(
                      color: ForgeVisual.textTertiary,
                    ),
                  ),
              ],
            ),
          ),
          const SizedBox(height: 2),
          Text(
            label,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: ForgeVisual.label.copyWith(
              color: ForgeVisual.textTertiary,
              fontSize: 11,
            ),
          ),
        ],
      ),
    );
  }
}

/// Reference 05 profile screen. Reads `GET /auth/me` plus the user's own
/// workout sessions; it never substitutes a stock portrait for a real user.
class ProfileScreen extends StatefulWidget {
  const ProfileScreen({
    super.key,
    required this.api,
    required this.session,
    this.vault,
    this.sync,
    this.onSessionUpdated,
  });

  final ForgeApiClient api;
  final ForgeSession session;
  final OfflineVault? vault;
  final SyncService? sync;
  final Future<void> Function(ForgeSession updated)? onSessionUpdated;

  @override
  State<ProfileScreen> createState() => _ProfileScreenState();
}

class _ProfileScreenState extends State<ProfileScreen> {
  bool _loading = true;
  String? _error;
  String _name = '';
  String? _email;
  String? _phone;
  String? _avatarUrl;
  ProfileStats _stats = const ProfileStats(
    workouts: 0,
    totalMinutes: 0,
    streakDays: 0,
    volumeKg: 0,
  );

  @override
  void initState() {
    super.initState();
    _name = widget.session.userName;
    _email = widget.session.email;
    _phone = widget.session.phone;
    _load();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    final vault = widget.vault ?? widget.sync?.vault;
    try {
      final me = await widget.api.getMe();
      final sessions = await widget.api.fetchWorkoutSessions();
      if (!mounted) return;
      setState(() {
        _name = '${me['name'] ?? widget.session.userName}';
        _email = me['email'] as String? ?? widget.session.email;
        _phone = me['phone'] as String? ?? widget.session.phone;
        _avatarUrl = me['avatarUrl'] as String?;
        _stats = ProfileStats.fromSessions(
          sessions.map(WorkoutSessionRecord.fromJson),
        );
        _loading = false;
      });
    } on ApiException catch (error) {
      if (!mounted) return;
      final cachedWorkouts = vault?.loadWorkouts(widget.session.userId) ?? const [];
      if (error.isNetworkError && cachedWorkouts.isNotEmpty) {
        setState(() {
          _stats = ProfileStats.fromSessions(
            cachedWorkouts.map(WorkoutSessionRecord.fromJson),
          );
          _error = null;
          _loading = false;
        });
      } else {
        setState(() {
          _error = error.message;
          _loading = false;
        });
      }
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _error = 'Could not load profile.';
        _loading = false;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final contact = _email ?? _phone ?? '';
    return ForgeScaffold(
      title: 'Profile',
      showBack: true,
      glow: ForgeVisual.blue,
      actions: [
        ForgeIconButton(
          asset: ForgeAssets.iEdit,
          tooltip: 'Edit profile',
          onTap: _editName,
        ),
      ],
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
            8,
            ForgeVisual.pagePadding,
            32,
          ),
          children: [
            if (_error != null) ...[
              ForgeErrorNotice(message: _error!, onRetry: _load),
              const SizedBox(height: 14),
            ],
            if (_loading)
              const ForgeSkeleton(height: 140, radius: ForgeVisual.rXl)
            else
              ProfileView(
                name: _name,
                subtitle: contact.isEmpty ? 'No contact on file' : contact,
                stats: _stats,
                avatarUrl: _avatarUrl,
                roleLabel: _roleLabel(widget.session.role),
              ),
            const SizedBox(height: 26),
            const ForgeSectionHeader('Training'),
            ForgeCard(
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 6),
              child: Column(
                children: [
                  ForgeListRow(
                    title: 'Total volume lifted',
                    subtitle: 'Across completed sessions',
                    leadingIcon: ForgeAssets.iWeight,
                    trailing: Text(
                      '${_stats.volumeKg.round()} kg',
                      style: ForgeVisual.body.copyWith(
                        fontWeight: FontWeight.w600,
                        fontSize: 13.5,
                      ),
                    ),
                  ),
                  const Divider(color: ForgeVisual.hairline, height: 1),
                  ForgeListRow(
                    title: 'Preferred units',
                    subtitle: widget.session.preferredUnits,
                    leadingIcon: ForgeAssets.iProgress,
                  ),
                  const Divider(color: ForgeVisual.hairline, height: 1),
                  ForgeListRow(
                    title: 'Theme',
                    subtitle: widget.session.preferredTheme,
                    leadingIcon: ForgeAssets.iSettings,
                  ),
                ],
              ),
            ),
            const SizedBox(height: 18),
            Text(
              'Statistics are computed from your own completed sessions. '
              'No sample history is shown.',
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

  static String _roleLabel(UserRole role) {
    switch (role) {
      case UserRole.owner:
        return 'OWNER';
      case UserRole.trainer:
        return 'TRAINER';
      case UserRole.client:
        return 'MEMBER';
    }
  }

  Future<void> _editName() async {
    final controller = TextEditingController(text: _name);
    String? value;
    try {
      value = await showDialog<String>(
        context: context,
        builder: (context) => AlertDialog(
          backgroundColor: ForgeVisual.canvasRaised,
          title: Text('Display name', style: ForgeVisual.headline),
          content: TextField(
            controller: controller,
            autofocus: true,
            maxLength: 80,
            style: ForgeVisual.body,
            decoration: const InputDecoration(
              hintText: 'Your name',
            ),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.of(context).pop(),
              child: const Text('Cancel'),
            ),
            TextButton(
              onPressed: () =>
                  Navigator.of(context).pop(controller.text.trim()),
              child: const Text('Save'),
            ),
          ],
        ),
      );
    } finally {
      controller.dispose();
    }
    if (value == null || value.isEmpty || value == _name) return;
    final vault = widget.vault ?? widget.sync?.vault;
    try {
      var savedName = value;
      if (widget.sync != null) {
        await widget.sync!.queuePreferenceUpdate(
          widget.session.userId,
          {'name': value},
        );
      } else {
        final updated = await widget.api.updateMe(name: value);
        savedName = '${updated['name'] ?? value}';
      }
      widget.session.userName = savedName;
      if (vault != null) {
        await vault.saveSession(widget.session);
      }
      if (widget.onSessionUpdated != null) {
        await widget.onSessionUpdated!(widget.session);
      }
      if (!mounted) return;
      setState(() => _name = savedName);
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Display name updated.')),
      );
    } on ApiException catch (error) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(error.message)),
      );
    }
  }
}
