import 'package:flutter/material.dart';
import '../../models/user_role.dart';
import '../../services/api_client.dart';
import '../../theme/forge_theme.dart';
import '../exercises/exercises_tab.dart';
import '../space/space_tab.dart';

class TrainerMainShell extends StatefulWidget {
  const TrainerMainShell({
    super.key,
    required this.session,
    required this.api,
    required this.onLogout,
    this.onThemeChanged,
  });

  final ForgeSession session;
  final ForgeApiClient api;
  final Future<void> Function({bool deleteAccount}) onLogout;
  final ValueChanged<String>? onThemeChanged;

  @override
  State<TrainerMainShell> createState() => _TrainerMainShellState();
}

class _TrainerMainShellState extends State<TrainerMainShell> {
  int _index = 0;

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    final pages = <Widget>[
      _TrainerTodayOverview(session: widget.session, api: widget.api, onOpenTab: (i) => setState(() => _index = i)),
      _TrainerRosterTab(api: widget.api),
      ExercisesTab(api: widget.api),
      SpaceTab(api: widget.api),
      _TrainerMoreTab(
        session: widget.session,
        api: widget.api,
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
          NavigationDestination(icon: Icon(Icons.today_outlined), selectedIcon: Icon(Icons.today), label: 'Today'),
          NavigationDestination(icon: Icon(Icons.groups_outlined), selectedIcon: Icon(Icons.groups), label: 'Clients'),
          NavigationDestination(icon: Icon(Icons.fitness_center_outlined), selectedIcon: Icon(Icons.fitness_center), label: 'Programs'),
          NavigationDestination(icon: Icon(Icons.chat_bubble_outline), selectedIcon: Icon(Icons.chat_bubble), label: 'Inbox'),
          NavigationDestination(icon: Icon(Icons.more_horiz), selectedIcon: Icon(Icons.more_horiz), label: 'More'),
        ],
      ),
    );
  }
}

class _TrainerTodayOverview extends StatelessWidget {
  const _TrainerTodayOverview({
    required this.session,
    required this.api,
    required this.onOpenTab,
  });

  final ForgeSession session;
  final ForgeApiClient api;
  final ValueChanged<int> onOpenTab;

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    return ListView(
      padding: const EdgeInsets.fromLTRB(18, 16, 18, 24),
      children: [
        Text(
          'Coach Command',
          style: TextStyle(fontSize: 26, fontWeight: FontWeight.w800, color: cs.onSurface),
        ),
        const SizedBox(height: 4),
        Text(
          session.userName,
          style: TextStyle(fontSize: 14, color: cs.onSurfaceVariant),
        ),
        const SizedBox(height: 16),
        Card(
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'Quick Coaching Actions',
                  style: TextStyle(fontSize: 16, fontWeight: FontWeight.w800, color: cs.onSurface),
                ),
                const SizedBox(height: 12),
                Wrap(
                  spacing: 10,
                  runSpacing: 10,
                  children: [
                    FilledButton.icon(
                      onPressed: () => onOpenTab(1),
                      icon: const Icon(Icons.groups),
                      label: const Text('Client Roster'),
                    ),
                    OutlinedButton.icon(
                      onPressed: () => onOpenTab(2),
                      icon: const Icon(Icons.fitness_center),
                      label: const Text('Programs & Library'),
                    ),
                    OutlinedButton.icon(
                      onPressed: () => onOpenTab(3),
                      icon: const Icon(Icons.chat_bubble_outline),
                      label: const Text('Open Inbox'),
                    ),
                  ],
                ),
              ],
            ),
          ),
        ),
      ],
    );
  }
}

class _TrainerRosterTab extends StatelessWidget {
  const _TrainerRosterTab({required this.api});

  final ForgeApiClient api;

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(24),
        child: Text(
          'Trainer Client Roster & Client 360 connect in Stage B.',
          textAlign: TextAlign.center,
          style: TextStyle(color: cs.onSurfaceVariant, fontSize: 14),
        ),
      ),
    );
  }
}

class _TrainerMoreTab extends StatelessWidget {
  const _TrainerMoreTab({
    required this.session,
    required this.api,
    required this.onLogout,
    this.onThemeChanged,
  });

  final ForgeSession session;
  final ForgeApiClient api;
  final Future<void> Function({bool deleteAccount}) onLogout;
  final ValueChanged<String>? onThemeChanged;

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    return ListView(
      padding: const EdgeInsets.fromLTRB(18, 16, 18, 24),
      children: [
        Text(
          'Coach Account',
          style: TextStyle(fontSize: 24, fontWeight: FontWeight.w800, color: cs.onSurface),
        ),
        const SizedBox(height: 12),
        Card(
          child: ListTile(
            leading: const CircleAvatar(
              backgroundColor: ForgeColors.crimsonDeep,
              child: Icon(Icons.sports, color: ForgeColors.onAccent),
            ),
            title: Text(session.userName, style: const TextStyle(fontWeight: FontWeight.w700)),
            subtitle: Text(session.email ?? session.phone ?? 'Coach'),
          ),
        ),
        if (onThemeChanged != null) ...[
          const SizedBox(height: 10),
          Card(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: SegmentedButton<String>(
                segments: const [
                  ButtonSegment(value: 'DARK', label: Text('Obsidian Dark')),
                  ButtonSegment(value: 'LIGHT', label: Text('Light')),
                ],
                selected: {session.preferredTheme == 'LIGHT' ? 'LIGHT' : 'DARK'},
                onSelectionChanged: (s) => onThemeChanged!(s.first),
              ),
            ),
          ),
        ],
        const SizedBox(height: 10),
        Card(
          child: ListTile(
            key: const Key('trainer-signout-btn'),
            leading: Icon(Icons.logout, color: cs.onSurfaceVariant),
            title: const Text('Sign Out', style: TextStyle(fontWeight: FontWeight.w700)),
            onTap: () => onLogout(),
          ),
        ),
      ],
    );
  }
}
