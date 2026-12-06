import 'package:flutter/material.dart';
import '../../core/storage/offline_vault.dart';
import '../../core/storage/sync_service.dart';
import '../../models/user_role.dart';
import '../../services/api_client.dart';
import '../../theme/forge_theme.dart';
import '../exercises/exercises_tab.dart';
import '../home/home_tab.dart';
import '../learn/learn_tab.dart';
import '../settings/settings_tab.dart';
import '../space/space_tab.dart';

class MainShell extends StatefulWidget {
  const MainShell({
    super.key,
    required this.session,
    required this.api,
    required this.vault,
    required this.sync,
    required this.onSessionUpdated,
    required this.onLogout,
  });

  final ForgeSession session;
  final ForgeApiClient api;
  final OfflineVault vault;
  final SyncService sync;
  final Future<void> Function(ForgeSession updated) onSessionUpdated;
  final Future<void> Function({bool deleteAccount}) onLogout;

  @override
  State<MainShell> createState() => _MainShellState();
}

class _MainShellState extends State<MainShell> {
  int _index = 0;

  @override
  Widget build(BuildContext context) {
    final pages = [
      HomeTab(
        session: widget.session,
        api: widget.api,
        vault: widget.vault,
        sync: widget.sync,
        onOpenInbox: () => setState(() => _index = 3),
      ),
      ExercisesTab(api: widget.api),
      LearnTab(
        api: widget.api,
        sync: widget.sync,
        session: widget.session,
      ),
      SpaceTab(api: widget.api),
      SettingsTab(
        session: widget.session,
        api: widget.api,
        vault: widget.vault,
        sync: widget.sync,
        onSessionUpdated: widget.onSessionUpdated,
        onLogout: widget.onLogout,
      ),
    ];

    return Scaffold(
      body: SafeArea(
        child: IndexedStack(
          index: _index,
          children: pages,
        ),
      ),
      bottomNavigationBar: NavigationBar(
        selectedIndex: _index,
        backgroundColor: ForgeColors.surface,
        indicatorColor: ForgeColors.lime,
        onDestinationSelected: (i) => setState(() => _index = i),
        destinations: const [
          NavigationDestination(
            icon: Icon(Icons.home_outlined),
            selectedIcon: Icon(Icons.home),
            label: 'Home',
          ),
          NavigationDestination(
            icon: Icon(Icons.fitness_center),
            label: 'Exercises',
          ),
          NavigationDestination(
            icon: Icon(Icons.play_lesson_outlined),
            selectedIcon: Icon(Icons.play_lesson),
            label: 'Learn',
          ),
          NavigationDestination(
            icon: Icon(Icons.inbox_outlined),
            selectedIcon: Icon(Icons.inbox),
            label: 'Inbox',
          ),
          NavigationDestination(
            icon: Icon(Icons.settings_outlined),
            selectedIcon: Icon(Icons.settings),
            label: 'Settings',
          ),
        ],
      ),
    );
  }
}
