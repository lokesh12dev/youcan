import 'dart:convert';
import 'package:flutter/material.dart';
import '../../core/storage/offline_vault.dart';
import '../../core/storage/sync_service.dart';
import '../../models/user_role.dart';
import '../../services/api_client.dart';
import '../../theme/forge_theme.dart';
import '../space/space_tab.dart';
import 'trainer_clients_screen.dart';
import 'trainer_program_studio_screen.dart';
import 'trainer_today_screen.dart';

class TrainerMainShell extends StatefulWidget {
  const TrainerMainShell({
    super.key,
    required this.session,
    required this.api,
    required this.onLogout,
    this.onThemeChanged,
    this.vault,
    this.sync,
  });

  final ForgeSession session;
  final ForgeApiClient api;
  final Future<void> Function({bool deleteAccount}) onLogout;
  final ValueChanged<String>? onThemeChanged;
  final OfflineVault? vault;
  final SyncService? sync;

  @override
  State<TrainerMainShell> createState() => _TrainerMainShellState();
}

class _TrainerMainShellState extends State<TrainerMainShell> {
  int _index = 0;
  String? _inboxPeerId;
  String? _inboxGymId;

  void _openInbox({String? peerId, String? gymId}) {
    setState(() {
      if (peerId != null) _inboxPeerId = peerId;
      if (gymId != null) _inboxGymId = gymId;
      _index = 3;
    });
  }

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    final pages = <Widget>[
      TrainerTodayScreen(
        coachName: widget.session.userName,
        api: widget.api,
        onOpenClientsTab: () => setState(() => _index = 1),
        onOpenProgramsTab: () => setState(() => _index = 2),
        onOpenInbox: _openInbox,
      ),
      TrainerClientsScreen(
        api: widget.api,
        onOpenInbox: _openInbox,
      ),
      TrainerProgramStudioScreen(api: widget.api),
      SpaceTab(
        api: widget.api,
        session: widget.session,
        vault: widget.vault,
        sync: widget.sync,
        initialPeerId: _inboxPeerId,
        initialGymId: _inboxGymId,
      ),
      _TrainerMoreTab(
        session: widget.session,
        api: widget.api,
        sync: widget.sync,
        onThemeChanged: widget.onThemeChanged,
        onLogout: widget.onLogout,
      ),
    ];

    return Scaffold(
      body: SafeArea(
        child: IndexedStack(index: _index, children: pages),
      ),
      bottomNavigationBar: NavigationBar(
        selectedIndex: _index,
        backgroundColor: cs.surface,
        onDestinationSelected: (i) => setState(() => _index = i),
        destinations: const [
          NavigationDestination(
            icon: Icon(Icons.today_outlined),
            selectedIcon: Icon(Icons.today),
            label: 'Today',
          ),
          NavigationDestination(
            icon: Icon(Icons.groups_outlined),
            selectedIcon: Icon(Icons.groups),
            label: 'Clients',
          ),
          NavigationDestination(
            icon: Icon(Icons.fitness_center_outlined),
            selectedIcon: Icon(Icons.fitness_center),
            label: 'Programs',
          ),
          NavigationDestination(
            icon: Icon(Icons.chat_bubble_outline),
            selectedIcon: Icon(Icons.chat_bubble),
            label: 'Inbox',
          ),
          NavigationDestination(
            icon: Icon(Icons.more_horiz),
            selectedIcon: Icon(Icons.more_horiz),
            label: 'More',
          ),
        ],
      ),
    );
  }
}

class _TrainerMoreTab extends StatefulWidget {
  const _TrainerMoreTab({
    required this.session,
    required this.api,
    required this.onLogout,
    this.sync,
    this.onThemeChanged,
  });

  final ForgeSession session;
  final ForgeApiClient api;
  final SyncService? sync;
  final Future<void> Function({bool deleteAccount}) onLogout;
  final ValueChanged<String>? onThemeChanged;

  @override
  State<_TrainerMoreTab> createState() => _TrainerMoreTabState();
}

class _TrainerMoreTabState extends State<_TrainerMoreTab> {
  Map<String, dynamic>? _profile;
  String? _profileError;

  @override
  void initState() {
    super.initState();
    _loadProfile();
  }

  Future<void> _loadProfile() async {
    setState(() => _profileError = null);
    try {
      final p = await widget.api.fetchTrainerProfile();
      if (mounted) setState(() => _profile = p);
    } on ApiException catch (e) {
      if (mounted) setState(() => _profileError = e.message);
    } catch (e) {
      if (mounted) setState(() => _profileError = e.toString());
    }
  }

  Future<void> _openProfileEditor() async {
    final payload = await showDialog<Map<String, dynamic>>(
      context: context,
      builder: (_) => _CoachProfileEditorDialog(profile: _profile),
    );
    if (payload == null) return;
    try {
      final updated = await widget.api.updateTrainerProfile(
        bio: payload['bio'] as String,
        experienceYears: payload['experienceYears'] as int,
        qualifications: payload['qualifications'] as List<String>,
        specializations: payload['specializations'] as List<String>,
        languages: payload['languages'] as List<String>,
      );
      if (mounted) {
        setState(() => _profile = updated);
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Coach profile saved.')),
        );
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Save failed: $e')),
        );
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    final verStatus =
        _profile?['verificationStatus']?.toString() ?? 'PROFILE_INCOMPLETE';

    return ListView(
      padding: const EdgeInsets.fromLTRB(18, 16, 18, 24),
      children: [
        Text(
          'Coach Account',
          style: TextStyle(
              fontSize: 24, fontWeight: FontWeight.w800, color: cs.onSurface),
        ),
        const SizedBox(height: 12),
        if (_profileError != null) ...[
          Card(
            child: ListTile(
              leading: const Icon(Icons.cloud_off, color: ForgeColors.warning),
              title: const Text('Coach profile sync issue'),
              subtitle: Text(_profileError!,
                  maxLines: 2, overflow: TextOverflow.ellipsis),
              trailing: TextButton(
                onPressed: _loadProfile,
                child: const Text('Retry'),
              ),
            ),
          ),
          const SizedBox(height: 10),
        ],
        Card(
          child: Padding(
            padding: const EdgeInsets.all(14),
            child: Row(
              children: [
                const CircleAvatar(
                  backgroundColor: ForgeColors.crimsonDeep,
                  child: Icon(Icons.sports, color: ForgeColors.onAccent),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        widget.session.userName,
                        style: const TextStyle(
                            fontWeight: FontWeight.w700, fontSize: 15),
                      ),
                      Text(
                        widget.session.email ?? widget.session.phone ?? 'Coach',
                        style: TextStyle(
                            fontSize: 12.5, color: cs.onSurfaceVariant),
                      ),
                    ],
                  ),
                ),
                Container(
                  padding:
                      const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                  decoration: BoxDecoration(
                    color: ForgeColors.crimson.withValues(alpha: 0.14),
                    borderRadius: BorderRadius.circular(8),
                  ),
                  child: Text(
                    verStatus,
                    style: const TextStyle(
                      fontSize: 10.5,
                      fontWeight: FontWeight.w700,
                      color: ForgeColors.crimson,
                    ),
                  ),
                ),
              ],
            ),
          ),
        ),
        const SizedBox(height: 10),
        if (_profileError != null) ...[
          Card(
            child: ListTile(
              leading: const Icon(Icons.cloud_off, color: ForgeColors.warning),
              title: const Text('Coach profile sync issue'),
              subtitle: Text(_profileError!,
                  maxLines: 2, overflow: TextOverflow.ellipsis),
              trailing: TextButton(
                onPressed: _loadProfile,
                child: const Text('Retry'),
              ),
            ),
          ),
          const SizedBox(height: 10),
        ],
        Card(
          child: ListTile(
            key: const Key('trainer-edit-profile-btn'),
            leading: const Icon(Icons.badge_outlined),
            title: const Text('Edit Bio & Certifications',
                style: TextStyle(fontWeight: FontWeight.w700)),
            subtitle: Text(
              _profile?['bio']?.toString().isNotEmpty == true
                  ? _profile!['bio'].toString()
                  : 'Complete your coaching credentials for gym verification',
              maxLines: 2,
              overflow: TextOverflow.ellipsis,
            ),
            trailing: const Icon(Icons.chevron_right),
            onTap: _openProfileEditor,
          ),
        ),
        if (widget.onThemeChanged != null) ...[
          const SizedBox(height: 10),
          if (_profileError != null) ...[
          Card(
            child: ListTile(
              leading: const Icon(Icons.cloud_off, color: ForgeColors.warning),
              title: const Text('Coach profile sync issue'),
              subtitle: Text(_profileError!,
                  maxLines: 2, overflow: TextOverflow.ellipsis),
              trailing: TextButton(
                onPressed: _loadProfile,
                child: const Text('Retry'),
              ),
            ),
          ),
          const SizedBox(height: 10),
        ],
        Card(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: SegmentedButton<String>(
                segments: const [
                  ButtonSegment(value: 'DARK', label: Text('Obsidian Dark')),
                  ButtonSegment(value: 'LIGHT', label: Text('Light')),
                ],
                selected: {
                  widget.session.preferredTheme == 'LIGHT' ? 'LIGHT' : 'DARK'
                },
                onSelectionChanged: (s) async {
                  final next = s.first;
                  final messenger = ScaffoldMessenger.of(context);
                  widget.onThemeChanged!(next);
                  try {
                    if (widget.sync != null) {
                      await widget.sync!.queuePreferenceUpdate(
                        widget.session.userId,
                        {'preferredTheme': next},
                      );
                    } else {
                      await widget.api.updateMe(preferredTheme: next);
                    }
                  } on ApiException catch (e) {
                    if (mounted) {
                      messenger.showSnackBar(
                        SnackBar(content: Text('Theme sync pending: ${e.message}')),
                      );
                    }
                  }
                },
              ),
            ),
          ),
        ],
        const SizedBox(height: 10),
        if (_profileError != null) ...[
          Card(
            child: ListTile(
              leading: const Icon(Icons.cloud_off, color: ForgeColors.warning),
              title: const Text('Coach profile sync issue'),
              subtitle: Text(_profileError!,
                  maxLines: 2, overflow: TextOverflow.ellipsis),
              trailing: TextButton(
                onPressed: _loadProfile,
                child: const Text('Retry'),
              ),
            ),
          ),
          const SizedBox(height: 10),
        ],
        Card(
          child: ListTile(
            key: const Key('trainer-signout-btn'),
            leading: Icon(Icons.logout, color: cs.onSurfaceVariant),
            title: const Text('Sign Out',
                style: TextStyle(fontWeight: FontWeight.w700)),
            onTap: () => widget.onLogout(),
          ),
        ),
      ],
    );
  }
}

class _CoachProfileEditorDialog extends StatefulWidget {
  const _CoachProfileEditorDialog({this.profile});

  final Map<String, dynamic>? profile;

  @override
  State<_CoachProfileEditorDialog> createState() =>
      _CoachProfileEditorDialogState();
}

class _CoachProfileEditorDialogState extends State<_CoachProfileEditorDialog> {
  late final TextEditingController _bioCtrl;
  late final TextEditingController _expCtrl;
  late final TextEditingController _qualCtrl;
  late final TextEditingController _specCtrl;
  late final TextEditingController _langCtrl;

  String _decodeCsv(dynamic raw) {
    if (raw is! String || raw.isEmpty) return '';
    try {
      final l = jsonDecode(raw) as List;
      return l.map((e) => e.toString()).join(', ');
    } catch (_) {
      return '';
    }
  }

  List<String> _splitCsv(String s) => s
      .split(',')
      .map((e) => e.trim())
      .where((e) => e.isNotEmpty)
      .toList();

  @override
  void initState() {
    super.initState();
    final p = widget.profile;
    _bioCtrl = TextEditingController(text: p?['bio']?.toString() ?? '');
    _expCtrl = TextEditingController(text: '${p?['experienceYears'] ?? 0}');
    _qualCtrl = TextEditingController(text: _decodeCsv(p?['qualificationsJson']));
    _specCtrl = TextEditingController(text: _decodeCsv(p?['specializationsJson']));
    _langCtrl = TextEditingController(text: _decodeCsv(p?['languagesJson']));
  }

  @override
  void dispose() {
    _bioCtrl.dispose();
    _expCtrl.dispose();
    _qualCtrl.dispose();
    _specCtrl.dispose();
    _langCtrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      title: const Text('Coach Profile & Credentials'),
      content: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            TextField(
              controller: _bioCtrl,
              maxLines: 3,
              decoration: const InputDecoration(labelText: 'Coaching Bio'),
            ),
            const SizedBox(height: 8),
            TextField(
              controller: _expCtrl,
              keyboardType: TextInputType.number,
              decoration: const InputDecoration(labelText: 'Experience (years)'),
            ),
            const SizedBox(height: 8),
            TextField(
              controller: _qualCtrl,
              decoration: const InputDecoration(
                  labelText: 'Certifications (comma separated)'),
            ),
            const SizedBox(height: 8),
            TextField(
              controller: _specCtrl,
              decoration: const InputDecoration(
                  labelText: 'Specializations (comma separated)'),
            ),
            const SizedBox(height: 8),
            TextField(
              controller: _langCtrl,
              decoration: const InputDecoration(
                  labelText: 'Languages (comma separated)'),
            ),
          ],
        ),
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.of(context).pop(),
          child: const Text('Cancel'),
        ),
        FilledButton(
          onPressed: () => Navigator.of(context).pop({
            'bio': _bioCtrl.text.trim(),
            'experienceYears': int.tryParse(_expCtrl.text.trim()) ?? 0,
            'qualifications': _splitCsv(_qualCtrl.text),
            'specializations': _splitCsv(_specCtrl.text),
            'languages': _splitCsv(_langCtrl.text),
          }),
          child: const Text('Save Profile'),
        ),
      ],
    );
  }
}
