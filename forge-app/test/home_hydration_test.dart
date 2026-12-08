import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:forge_app/core/storage/offline_vault.dart';
import 'package:forge_app/core/storage/secure_token_store.dart';
import 'package:forge_app/core/storage/sync_service.dart';
import 'package:forge_app/models/user_role.dart';
import 'package:forge_app/models/workout_models.dart';
import 'package:forge_app/screens/home/home_tab.dart';
import 'package:forge_app/services/api_client.dart';
import 'package:forge_app/theme/forge_theme.dart';
import 'package:hive_ce/hive.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

// HomeTab defaults to today, so pin the fixtures to the current date key
// instead of a calendar date that silently expires.
final _date = WorkoutAnalytics.formatDateKey(DateTime.now());
const _userId = 'u-home-water';

http.Response _json(Object value, [int status = 200]) =>
    http.Response(jsonEncode(value), status);

void main() {
  test('refreshHydration merges pending local water with the server total',
      () async {
    final dir = Directory.systemTemp.createTempSync('forge-home-water');
    addTearDown(() async {
      await Hive.close();
      if (dir.existsSync()) dir.deleteSync(recursive: true);
    });

    final vault = OfflineVault(
      tokenStore: SecureTokenStore(InMemorySecretDriver()),
    );
    await vault.initialize(storagePath: dir.path);

    var offline = true;
    final serverItems = <Map<String, dynamic>>[
      {'id': 'w1', 'amountMl': 500, 'loggedDate': _date},
    ];
    final api = ForgeApiClient(
      baseUrl: 'https://forge.example/api/v1',
      tokenProvider: () async => 'jwt',
      httpClient: MockClient((req) async {
        if (offline) throw const SocketException('offline');
        if (req.method == 'GET' && req.url.path.endsWith('/nutrition/water')) {
          final total = serverItems.fold<int>(
            0,
            (acc, row) => acc + (row['amountMl'] as int),
          );
          return _json({
            'loggedDate': _date,
            'totalMl': total,
            'items': serverItems,
          });
        }
        if (req.method == 'POST' && req.url.path.endsWith('/nutrition/water')) {
          final body = jsonDecode(req.body) as Map<String, dynamic>;
          final item = <String, dynamic>{
            'id': 'w${serverItems.length + 1}',
            'clientId': body['clientId'],
            'amountMl': body['amountMl'],
            'loggedDate': body['loggedDate'],
          };
          serverItems.add(item);
          return _json(item, 201);
        }
        return _json([]);
      }),
    );
    final sync = SyncService(api: api, vault: vault);

    final total = await sync.addWaterOfflineFirst(
      userId: _userId,
      loggedDate: _date,
      amountMl: 250,
    );
    expect(total, 250);
    expect(sync.pendingWaterMl(_userId, _date), 250);
    expect(vault.loadOutbox(_userId), hasLength(1));

    final offlineRefresh = await sync.refreshHydration(
      userId: _userId,
      loggedDate: _date,
    );
    expect(offlineRefresh.totalMl, 250);
    expect(offlineRefresh.hasPending, isTrue);
    expect(offlineRefresh.error, isNotNull);
    expect(offlineRefresh.items, hasLength(1));

    offline = false;
    final onlineRefresh = await sync.refreshHydration(
      userId: _userId,
      loggedDate: _date,
    );
    expect(onlineRefresh.totalMl, 750);
    expect(onlineRefresh.hasPending, isTrue);
    expect(onlineRefresh.items, hasLength(2));
    expect(
      onlineRefresh.items.map((row) => row['id']),
      containsAll(<String>['w1']),
    );
    expect(vault.loadHydrationMl(_userId, _date), 750);

    final replay = await sync.syncPending(_userId);
    expect(replay.syncedCount, 1);
    expect(replay.pendingCount, 0);
    expect(vault.loadOutbox(_userId), isEmpty);
    expect(sync.pendingWaterMl(_userId, _date), 0);

    final settled = await sync.refreshHydration(
      userId: _userId,
      loggedDate: _date,
    );
    expect(settled.totalMl, 750);
    expect(settled.hasPending, isFalse);
    expect(settled.items, hasLength(2));
    expect(
      settled.items.where((row) => row['id'] == 'w2'),
      hasLength(1),
      reason: 'the replayed add must not be duplicated by the refresh',
    );
    expect(vault.loadHydrationMl(_userId, _date), 750);

    await vault.close();
  });

  testWidgets('Home shows server hydration and the next personal training appointment',
      (tester) async {
    await tester.binding.setSurfaceSize(const Size(390, 844));
    addTearDown(() => tester.binding.setSurfaceSize(null));

    final vault = _MemoryVault();

    Map<String, dynamic>? posted;
    final api = ForgeApiClient(
      baseUrl: 'https://forge.example/api/v1',
      tokenProvider: () async => 'jwt',
      httpClient: MockClient((req) async {
        final path = req.url.path;
        if (path.endsWith('/member/subscriptions/appointments/next')) {
          final start = DateTime.now().add(const Duration(days: 1));
          return _json({
            'linked': true,
            'appointment': {
              'id': 'appointment-1',
              'scheduledStartAt': start.toUtc().toIso8601String(),
              'scheduledEndAt':
                  start.add(const Duration(hours: 1)).toUtc().toIso8601String(),
              'trainerName': 'Coach Vikram',
              'branchName': 'Adyar',
            },
          });
        }
        if (req.method == 'GET' && path.endsWith('/learn/food-logs')) {
          return _json([]);
        }
        if (req.method == 'GET' && path.endsWith('/workouts/sessions')) {
          return _json([]);
        }
        if (req.method == 'GET' && path.endsWith('/workouts/plans')) {
          return _json([]);
        }
        if (req.method == 'GET' && path.endsWith('/nutrition/water')) {
          return _json({
            'loggedDate': _date,
            'totalMl': 750,
            'items': [
              {'id': 'w1', 'amountMl': 500, 'loggedDate': _date},
              {'id': 'w2', 'amountMl': 250, 'loggedDate': _date},
            ],
          });
        }
        if (req.method == 'POST' && path.endsWith('/nutrition/water')) {
          posted = jsonDecode(req.body) as Map<String, dynamic>;
          return _json({
            'id': 'w3',
            'clientId': posted?['clientId'],
            'amountMl': posted?['amountMl'],
            'loggedDate': _date,
          }, 201);
        }
        return _json([]);
      }),
    );
    final sync = SyncService(api: api, vault: vault);
    final session = ForgeSession(
      userId: _userId,
      userName: 'Priya',
      role: UserRole.client,
    );

    await tester.pumpWidget(
      MaterialApp(
        theme: buildForgeDarkTheme(),
        home: Scaffold(
          body: HomeTab(
            session: session,
            api: api,
            vault: vault,
            sync: sync,
            onOpenInbox: () {},
          ),
        ),
      ),
    );
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 120));

    expect(find.text('750 / 2500 ml'), findsOneWidget);
    expect(find.textContaining('Coach Vikram · Adyar'), findsOneWidget);
    expect(vault.loadHydrationMl(_userId, _date), 750);

    final add = find.byKey(const Key('home-water-add-250'));
    await tester.scrollUntilVisible(
      add,
      250,
      scrollable: find.byType(Scrollable).first,
    );
    await tester.pump();
    await tester.tap(add);
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 120));

    expect(posted?['amountMl'], 250);
    expect(posted?['loggedDate'], _date);
    expect(posted?['clientId'], isNotNull);
    expect(find.text('1000 / 2500 ml'), findsOneWidget);
    expect(vault.loadHydrationMl(_userId, _date), 1000);
    expect(find.byKey(const Key('home-water-undo')), findsOneWidget);
    expect(tester.takeException(), isNull);

    await tester.pumpWidget(const SizedBox.shrink());
    await tester.pump();
  });
}

/// In-memory vault so widget tests never touch Hive's real file I/O, which
/// cannot complete inside the fake async zone used by `testWidgets`.
class _MemoryVault extends OfflineVault {
  _MemoryVault()
    : super(tokenStore: SecureTokenStore(InMemorySecretDriver()));

  final Map<String, int> _water = {};
  final Map<String, List<Map<String, dynamic>>> _lists = {};

  @override
  int loadHydrationMl(String userId, String dateKey) =>
      _water['$userId|$dateKey'] ?? 0;

  @override
  Future<void> saveHydrationMl(
    String userId,
    String dateKey,
    int ml,
  ) async {
    _water['$userId|$dateKey'] = ml < 0 ? 0 : ml;
  }

  @override
  List<Map<String, dynamic>> loadJsonList(String key) =>
      List<Map<String, dynamic>>.from(_lists[key] ?? const []);

  @override
  Future<void> saveJsonList(
    String key,
    List<Map<String, dynamic>> items,
  ) async {
    _lists[key] = items
        .map((row) => Map<String, dynamic>.from(row))
        .toList(growable: false);
  }

  @override
  List<Map<String, dynamic>> loadFoodLogs(String userId, String loggedDate) =>
      const [];

  @override
  Future<void> saveFoodLogs(
    String userId,
    String loggedDate,
    List<Map<String, dynamic>> logs,
  ) async {}

  @override
  List<Map<String, dynamic>> loadWorkouts(String userId) => const [];

  @override
  Future<void> saveWorkouts(
    String userId,
    List<Map<String, dynamic>> workouts,
  ) async {}

  @override
  List<Map<String, dynamic>> loadWorkoutPlans(String userId) => const [];

  @override
  Future<void> saveWorkoutPlans(
    String userId,
    List<Map<String, dynamic>> plans,
  ) async {}

  @override
  List<Map<String, dynamic>> loadOutbox(String userId) => const [];
}
