import 'package:flutter/material.dart';
import '../../core/storage/offline_vault.dart';
import '../../core/storage/sync_service.dart';
import '../../models/user_role.dart';
import '../../services/api_client.dart';
import '../../theme/forge_theme.dart';
import '../../visual/screens/onboarding/onboarding_flow.dart';
import '../../visual/screens/profile_screen.dart';
import 'member_portal_screen.dart';

class SettingsTab extends StatefulWidget {
  const SettingsTab({
    super.key,
    required this.session,
    required this.api,
    required this.vault,
    required this.sync,
    required this.onSessionUpdated,
    required this.onLogout,
    this.onThemeChanged,
  });

  final ForgeSession session;
  final ForgeApiClient api;
  final OfflineVault vault;
  final SyncService sync;
  final Future<void> Function(ForgeSession updated) onSessionUpdated;
  final Future<void> Function({bool deleteAccount}) onLogout;
  final ValueChanged<String>? onThemeChanged;

  @override
  State<SettingsTab> createState() => _SettingsTabState();
}

class _SettingsTabState extends State<SettingsTab> {
  bool _busy = false;

  Future<void> _togglePrivacy(bool value) async {
    widget.session.hidePhoneNumber = value;
    await widget.onSessionUpdated(widget.session);
    try {
      await widget.sync.queuePreferenceUpdate(
        widget.session.userId,
        {'hidePhoneNumber': value},
      );
    } on ApiException catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(e.message)),
      );
    }
  }

  Future<void> _setUnits(String unit) async {
    widget.session.preferredUnits = unit;
    await widget.onSessionUpdated(widget.session);
    try {
      await widget.sync.queuePreferenceUpdate(
        widget.session.userId,
        {'preferredUnits': unit},
      );
    } on ApiException catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(e.message)),
      );
    }
  }

  Future<void> _openTrainingSetup() async {
    await Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (routeContext) => OnboardingFlow(
          session: widget.session,
          vault: widget.vault,
          sync: widget.sync,
          onCompleted: (updated) async {
            await widget.onSessionUpdated(updated);
            if (routeContext.mounted) Navigator.of(routeContext).pop();
          },
        ),
      ),
    );
  }

  Future<void> _confirmDeleteAccount() async {
    final confirm = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Delete Account?'),
        content: const Text(
          'This permanently deletes your YOUCAN account, food logs, and encrypted offline vault data on this device.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            style: FilledButton.styleFrom(backgroundColor: ForgeColors.danger),
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('Delete Forever'),
          ),
        ],
      ),
    );
    if (confirm != true) return;

    setState(() => _busy = true);
    try {
      await widget.onLogout(deleteAccount: true);
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() => _busy = false);
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Could not delete account: ${e.message}')),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    final activeTheme = widget.session.preferredTheme == 'LIGHT' ? 'LIGHT' : 'DARK';
    return Center(
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 560),
        child: ListView(
          padding: const EdgeInsets.fromLTRB(18, 12, 18, 24),
          children: [
            const Text(
              'Profile',
              style: TextStyle(fontSize: 26, fontWeight: FontWeight.w800),
            ),
            const SizedBox(height: 14),
            Card(
              child: ListTile(
                leading: const CircleAvatar(
                  backgroundColor: ForgeColors.crimsonDeep,
                  child: Icon(Icons.person, color: ForgeColors.onAccent),
                ),
                title: Text(
                  widget.session.userName,
                  style: const TextStyle(fontWeight: FontWeight.w800),
                ),
                subtitle: Text(
                  '${widget.session.email ?? widget.session.phone ?? widget.session.userId}\n${widget.session.role.label}',
                ),
                isThreeLine: true,
              ),
            ),
            const SizedBox(height: 10),
            Card(
              child: ListTile(
                key: const Key('settings-profile-btn'),
                leading: Icon(Icons.badge_outlined, color: cs.onSurfaceVariant),
                title: const Text(
                  'Training Profile',
                  style: TextStyle(fontWeight: FontWeight.w800),
                ),
                subtitle: const Text(
                  'Your stats, streak and volume from completed sessions',
                ),
                trailing: const Icon(Icons.chevron_right),
                onTap: () {
                  Navigator.of(context).push(
                    MaterialPageRoute<void>(
                      builder: (_) => ProfileScreen(
                        api: widget.api,
                        session: widget.session,
                        vault: widget.vault,
                        sync: widget.sync,
                        onSessionUpdated: widget.onSessionUpdated,
                      ),
                    ),
                  );
                },
              ),
            ),
            const SizedBox(height: 10),
            Card(
              child: ListTile(
                key: const Key('settings-member-portal-btn'),
                leading: Icon(Icons.qr_code_2, color: cs.onSurfaceVariant),
                title: const Text(
                  'Gym Membership Portal & Pass',
                  style: TextStyle(fontWeight: FontWeight.w800),
                ),
                subtitle: const Text(
                  'Digital QR entry pass, active plans, PT sessions & receipts',
                ),
                trailing: const Icon(Icons.chevron_right),
                onTap: () {
                  Navigator.of(context).push(
                    MaterialPageRoute<void>(
                      builder: (_) => MemberPortalScreen(
                        api: widget.sync.api,
                        vault: widget.vault,
                        userId: widget.session.userId,
                      ),
                    ),
                  );
                },
              ),
            ),
            const SizedBox(height: 10),
            if (widget.onThemeChanged != null) ...[
              Card(
                child: Padding(
                  padding: const EdgeInsets.all(16),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      const Text(
                        'Appearance',
                        style: TextStyle(fontWeight: FontWeight.w700, fontSize: 15),
                      ),
                      const SizedBox(height: 8),
                      SegmentedButton<String>(
                        segments: const [
                          ButtonSegment(value: 'DARK', label: Text('Obsidian Dark')),
                          ButtonSegment(value: 'LIGHT', label: Text('Light')),
                        ],
                        selected: {activeTheme},
                        onSelectionChanged: _busy
                            ? null
                            : (s) async {
                                final next = s.first;
                                widget.onThemeChanged!(next);
                                try {
                                  await widget.sync.queuePreferenceUpdate(
                                    widget.session.userId,
                                    {'preferredTheme': next},
                                  );
                                } on ApiException {
                                  // Theme switch stays applied locally until sync.
                                }
                              },
                      ),
                    ],
                  ),
                ),
              ),
              const SizedBox(height: 10),
            ],
            Card(
              child: SwitchListTile(
                key: const Key('settings-hide-phone-switch'),
                title: const Text(
                  'Keep Contact Private',
                  style: TextStyle(fontWeight: FontWeight.w700),
                ),
                subtitle: const Text(
                  'Synced to your account & encrypted local vault',
                ),
                value: widget.session.hidePhoneNumber,
                onChanged: _busy ? null : _togglePrivacy,
              ),
            ),
            const SizedBox(height: 10),
            Card(
              child: Padding(
                padding: const EdgeInsets.all(16),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Text(
                      'Workout Weight Units',
                      style: TextStyle(fontWeight: FontWeight.w700, fontSize: 15),
                    ),
                    const SizedBox(height: 8),
                    SegmentedButton<String>(
                      segments: const [
                        ButtonSegment(value: 'METRIC', label: Text('Metric (kg)')),
                        ButtonSegment(value: 'IMPERIAL', label: Text('Imperial (lb)')),
                      ],
                      selected: {widget.session.preferredUnits},
                      onSelectionChanged: _busy
                          ? null
                          : (s) => _setUnits(s.first),
                    ),
                  ],
                ),
              ),
            ),
            const SizedBox(height: 10),
            Card(
              child: ListTile(
                key: const Key('settings-training-setup-btn'),
                leading: Icon(
                  Icons.tune_rounded,
                  color: cs.onSurfaceVariant,
                ),
                title: const Text(
                  'Training Setup',
                  style: TextStyle(fontWeight: FontWeight.w800),
                ),
                subtitle: const Text(
                  'Fitness goal, equipment & weekly schedule',
                ),
                trailing: const Icon(Icons.chevron_right),
                onTap: _busy ? null : _openTrainingSetup,
              ),
            ),
            const SizedBox(height: 10),
            Card(
              child: Column(
                children: [
                  ListTile(
                    key: const Key('settings-signout-btn'),
                    leading: Icon(Icons.logout, color: cs.onSurfaceVariant),
                    title: const Text(
                      'Sign Out',
                      style: TextStyle(fontWeight: FontWeight.w700),
                    ),
                    subtitle: const Text('Revokes token and clears active session'),
                    onTap: _busy ? null : () => widget.onLogout(),
                  ),
                  const Divider(height: 1),
                  ListTile(
                    key: const Key('settings-delete-account-btn'),
                    leading: const Icon(Icons.delete_forever,
                        color: ForgeColors.danger),
                    title: const Text(
                      'Delete Account',
                      style: TextStyle(
                        color: ForgeColors.danger,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                    onTap: _busy ? null : _confirmDeleteAccount,
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}
