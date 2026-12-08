import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:forge_app/core/storage/offline_vault.dart';
import 'package:forge_app/core/storage/secure_token_store.dart';
import 'package:forge_app/core/storage/sync_service.dart';
import 'package:forge_app/models/user_role.dart';
import 'package:forge_app/models/workout_models.dart';
import 'package:forge_app/screens/learn/learn_tab.dart';
import 'package:forge_app/screens/settings/member_portal_screen.dart';
import 'package:forge_app/screens/space/space_tab.dart';
import 'package:forge_app/screens/trainer/trainer_clients_screen.dart';
import 'package:forge_app/screens/trainer/trainer_program_studio_screen.dart';
import 'package:forge_app/services/api_client.dart';
import 'package:forge_app/theme/forge_theme.dart';
import 'package:forge_app/visual/screens/nutrition_screen.dart';
import 'package:forge_app/visual/screens/profile_screen.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

Future<void> _pumpUntil(
  WidgetTester tester,
  bool Function() done, {
  int maxTicks = 200,
}) async {
  await tester.pump();
  for (var i = 0; i < maxTicks && !done(); i++) {
    await tester.runAsync(() async {
      await Future<void>.delayed(const Duration(milliseconds: 25));
    });
    await tester.pump();
  }
}

Future<void> _pumpRealAsync(WidgetTester tester, {int ticks = 12}) async {
  await tester.pump();
  for (var i = 0; i < ticks; i++) {
    await tester.runAsync(() async {
      await Future<void>.delayed(const Duration(milliseconds: 20));
    });
    await tester.pump();
  }
}

void main() {
  late Directory tempDir;
  late OfflineVault vault;

  setUp(() async {
    tempDir = Directory.systemTemp.createTempSync('forge-v43-iso');
    vault = OfflineVault(tokenStore: SecureTokenStore(InMemorySecretDriver()));
    await vault.initialize(storagePath: tempDir.path);
  });

  tearDown(() async {
    await vault.close();
    try {
      if (tempDir.existsSync()) tempDir.deleteSync(recursive: true);
    } catch (_) {}
  });
  test('WorkoutPlanRecord normalizes legacy labels and ISO weekdays', () {
    final plan = WorkoutPlanRecord.fromJson({
      'id': 'plan-1',
      'name': 'Trainer Upper Lower',
      'splitType': 'Push Day',
      'scheduledWeekdays': ['THU', 'MON', '7'],
      'exercises': [],
    });

    expect(plan.scheduledWeekdays, [1, 4, 7]);
    expect(plan.category, WorkoutCategory.push);
  });

  testWidgets('NutritionScreen logs offline, queues outbox, and replays without duplication', (
    tester,
  ) async {
    var online = false;
    var postCalls = 0;
    final serverLogs = <Map<String, dynamic>>[];

    final api = ForgeApiClient(
      baseUrl: 'https://forge.example/api/v1',
      tokenProvider: () async => 'tok',
      httpClient: MockClient((request) async {
        if (!online) throw const SocketException('Offline');
        if (request.url.path == '/api/v1/learn/food-logs' &&
            request.method == 'POST') {
          postCalls++;
          final body = jsonDecode(request.body) as Map<String, dynamic>;
          final created = {'id': 'srv-food-$postCalls', ...body};
          serverLogs.add(created);
          return http.Response(jsonEncode(created), 201);
        }
        if (request.url.path == '/api/v1/learn/food-logs' &&
            request.method == 'GET') {
          return http.Response(jsonEncode(serverLogs), 200);
        }
        return http.Response('[]', 200);
      }),
    );

    final sync = SyncService(api: api, vault: vault);
    final session = ForgeSession(
      userId: 'user-nut-1',
      userName: 'Lokesh',
      role: UserRole.client,
    );

    await tester.binding.setSurfaceSize(const Size(390, 844));
    addTearDown(() => tester.binding.setSurfaceSize(null));

    await tester.pumpWidget(
      MaterialApp(
        theme: buildForgeDarkTheme(),
        home: NutritionScreen(
          api: api,
          session: session,
          sync: sync,
          vault: vault,
          initialDate: DateTime(2026, 12, 7),
        ),
      ),
    );
    await _pumpRealAsync(tester);

    await tester.runAsync(() async {
      await sync.logFoodOfflineFirst(
        userId: session.userId,
        loggedDate: '2026-12-07',
        mealType: 'Breakfast',
        itemName: 'Oats & Whey',
        calories: 480,
        proteinGrams: 35,
      );
      expect(sync.pendingCount(session.userId), 1);

      online = true;
      final replay = await sync.refreshFoodLogs(session.userId, '2026-12-07');
      expect(replay.pendingCount, 0);
      expect(postCalls, 1);
      expect(replay.logs.length, 1);
      expect(replay.logs.first['itemName'], 'Oats & Whey');
    });
    await tester.pumpWidget(const SizedBox.shrink());
    await tester.pump();
  });

  testWidgets('LearnTab female body-fat shows hip slider & offline targets replay', (
    tester,
  ) async {
    var online = false;
    Map<String, dynamic>? savedTargetsBody;

    final api = ForgeApiClient(
      baseUrl: 'https://forge.example/api/v1',
      tokenProvider: () async => 'tok',
      httpClient: MockClient((request) async {
        if (!online) throw const SocketException('Offline');
        if (request.url.path == '/api/v1/learn/nutrition-targets') {
          savedTargetsBody = jsonDecode(request.body) as Map<String, dynamic>;
          return http.Response(jsonEncode(savedTargetsBody), 201);
        }
        return http.Response('{}', 200);
      }),
    );
    final sync = SyncService(api: api, vault: vault);
    final session = ForgeSession(
      userId: 'user-learn-1',
      userName: 'Maya',
      role: UserRole.client,
    );

    await tester.binding.setSurfaceSize(const Size(390, 844));
    addTearDown(() => tester.binding.setSurfaceSize(null));

    await tester.pumpWidget(
      MaterialApp(
        theme: buildForgeDarkTheme(),
        home: Scaffold(
          body: LearnTab(api: api, sync: sync, session: session),
        ),
      ),
    );
    await _pumpRealAsync(tester);

    await tester.scrollUntilVisible(
      find.text('Tools'),
      120,
      scrollable: find.byType(Scrollable).first,
    );
    await tester.tap(find.text('Tools'));
    await _pumpRealAsync(tester, ticks: 5);
    expect(find.byKey(const Key('learn-hip-slider')), findsNothing);

    await tester.tap(find.text('Female formula'));
    await _pumpRealAsync(tester, ticks: 5);
    expect(find.byKey(const Key('learn-hip-slider')), findsOneWidget);

    await tester.ensureVisible(find.byKey(const Key('learn-apply-targets-btn')));
    await tester.pump();
    await tester.runAsync(() async {
      await tester.tap(find.byKey(const Key('learn-apply-targets-btn')));
      await tester.pump();
      for (var i = 0; i < 60 && sync.pendingCount(session.userId) < 2; i++) {
        await Future<void>.delayed(const Duration(milliseconds: 10));
        await tester.pump();
      }
    });
    await tester.pump(const Duration(seconds: 4));

    expect(
      sync.pendingCount(session.userId),
      2,
      reason:
          'Outbox=${vault.loadOutbox(session.userId)} cached=${sync.loadCachedNutritionTargets(session.userId)}',
    );
    online = true;
    await tester.runAsync(() async {
      final res = await sync.syncPending(session.userId);
      expect(res.pendingCount, 0);
    });
    expect(savedTargetsBody?['source'], 'CALCULATOR');

    await tester.drag(find.byType(ListView).first, const Offset(0, -450));
    await tester.pump();
    expect(find.byKey(const Key('learn-plate-target-slider')), findsOneWidget);
    await tester.pumpWidget(const SizedBox.shrink());
    await tester.pump();
  });

  test('Offline preference edits merge instead of overwriting prior profile edits', () async {
    var online = false;
    Map<String, dynamic>? replayedPatch;
    Map<String, dynamic>? replayedTargets;
    final api = ForgeApiClient(
      baseUrl: 'https://forge.example/api/v1',
      tokenProvider: () async => 'tok',
      httpClient: MockClient((request) async {
        if (!online) throw const SocketException('Offline');
        if (request.url.path == '/api/v1/auth/me' && request.method == 'PATCH') {
          replayedPatch = jsonDecode(request.body) as Map<String, dynamic>;
          return http.Response(jsonEncode({'id': 'u-merge', ...replayedPatch!}), 200);
        }
        if (request.url.path == '/api/v1/learn/nutrition-targets') {
          replayedTargets = jsonDecode(request.body) as Map<String, dynamic>;
          return http.Response(jsonEncode(replayedTargets), 201);
        }
        return http.Response('{}', 200);
      }),
    );
    final sync = SyncService(api: api, vault: vault);

    await sync.queuePreferenceUpdate('u-merge', {'name': 'Updated Offline Name'});
    await sync.queuePreferenceUpdate('u-merge', {'weightKg': 74.5, 'heightCm': 176.0});
    await sync.saveNutritionTargetsOfflineFirst(
      userId: 'u-merge',
      dailyCalories: 2350,
      proteinGrams: 150,
      carbsGrams: 240,
      fatsGrams: 70,
    );

    expect(sync.pendingCount('u-merge'), 2);
    online = true;
    final synced = await sync.syncPending('u-merge');
    expect(synced.pendingCount, 0);
    expect(replayedPatch?['name'], 'Updated Offline Name');
    expect(replayedPatch?['weightKg'], 74.5);
    expect(replayedPatch?['heightCm'], 176.0);
    expect(replayedTargets?['dailyCalories'], 2350);
  });

  testWidgets('ProfileScreen edit name persists to ForgeSession & Vault', (
    tester,
  ) async {
    ForgeSession? updatedCallback;
    final session = ForgeSession(
      userId: 'user-prof-1',
      userName: 'Before Name',
      role: UserRole.client,
    );
    final api = ForgeApiClient(
      baseUrl: 'https://forge.example/api/v1',
      tokenProvider: () async => 'tok',
      httpClient: MockClient((request) async {
        if (request.url.path == '/api/v1/auth/me' && request.method == 'GET') {
          return http.Response(jsonEncode(session.toJson()), 200);
        }
        if (request.url.path == '/api/v1/auth/me' && request.method == 'PATCH') {
          final body = jsonDecode(request.body) as Map<String, dynamic>;
          return http.Response(jsonEncode({'id': session.userId, ...body}), 200);
        }
        return http.Response('[]', 200);
      }),
    );
    final sync = SyncService(api: api, vault: vault);

    await tester.runAsync(() async {
      await tester.pumpWidget(
        MaterialApp(
          theme: buildForgeDarkTheme(),
          home: ProfileScreen(
            api: api,
            session: session,
            vault: vault,
            sync: sync,
            onSessionUpdated: (u) async => updatedCallback = u,
          ),
        ),
      );
      await tester.pump();
    });
    await _pumpUntil(
      tester,
      () => find.byTooltip('Edit profile').evaluate().isNotEmpty,
    );

    await tester.tap(find.byTooltip('Edit profile'));
    await _pumpUntil(
      tester,
      () => find.byType(AlertDialog).evaluate().isNotEmpty,
    );
    await tester.enterText(find.byType(TextField).last, 'After Name');
    await tester.runAsync(() async {
      await tester.tap(find.text('Save'));
      await tester.pump();
      for (var i = 0;
          i < 100 &&
              (updatedCallback?.userName != 'After Name' ||
                  vault.loadSession()?.userName != 'After Name');
          i++) {
        await Future<void>.delayed(const Duration(milliseconds: 10));
        await tester.pump();
      }
    });
    await tester.pump(const Duration(seconds: 4));

    expect(session.userName, 'After Name');
    expect(updatedCallback?.userName, 'After Name');
    expect(vault.loadSession()?.userName, 'After Name');
    await tester.pumpWidget(const SizedBox.shrink());
    await tester.pump();
  });

  testWidgets('MemberPortalScreen opens interactive freeze modal before POST', (
    tester,
  ) async {
    Map<String, dynamic>? freezeBody;
    final api = ForgeApiClient(
      baseUrl: 'https://forge.example/api/v1',
      tokenProvider: () async => 'tok',
      httpClient: MockClient((request) async {
        if (request.url.path == '/api/v1/member/subscriptions/overview') {
          return http.Response(
            jsonEncode({
              'linked': true,
              'activeMemberships': [
                {
                  'id': 'contract-1',
                  'planName': 'Annual Pro',
                  'status': 'ACTIVE',
                  'contractNumber': 'C-101',
                  'startDate': '2026-01-01',
                  'endDate': '2026-12-31',
                  'freezeAllowed': true,
                },
              ],
            }),
            200,
          );
        }
        if (request.url.path == '/api/v1/member/subscriptions/card') {
          return http.Response('{"message":"No card"}', 404);
        }
        if (request.url.path.endsWith('/request-freeze')) {
          freezeBody = jsonDecode(request.body) as Map<String, dynamic>;
          return http.Response(jsonEncode({'ok': true}), 201);
        }
        return http.Response('{}', 200);
      }),
    );

    await tester.binding.setSurfaceSize(const Size(390, 844));
    addTearDown(() => tester.binding.setSurfaceSize(null));

    await tester.runAsync(() async {
      await tester.pumpWidget(
        MaterialApp(
          theme: buildForgeDarkTheme(),
          home: MemberPortalScreen(api: api, vault: vault, userId: 'm-1'),
        ),
      );
      await tester.pump();
    });
    await _pumpUntil(
      tester,
      () => find.text('Request Freeze').evaluate().isNotEmpty,
    );

    expect(find.text('Request Freeze'), findsOneWidget);
    await tester.tap(find.text('Request Freeze'));
    await _pumpUntil(
      tester,
      () => find.byKey(const Key('freeze-reason-field')).evaluate().isNotEmpty,
    );
    expect(freezeBody, isNull);
    expect(find.byKey(const Key('freeze-reason-field')), findsOneWidget);

    await tester.enterText(
      find.byKey(const Key('freeze-reason-field')),
      'Travelling for 10 days',
    );
    await tester.tap(find.byKey(const Key('freeze-submit-btn')));
    await _pumpUntil(
      tester,
      () => freezeBody != null,
    );

    expect(freezeBody?['reason'], 'Travelling for 10 days');
    expect(freezeBody?['startDate'], isA<String>());
    expect(freezeBody?['plannedEndDate'], isA<String>());
  });

  testWidgets('TrainerProgramStudio sends ISO weekdays + canonical split + exercise note & Client360 shows PRs', (
    tester,
  ) async {
    Map<String, dynamic>? programBody;
    final api = ForgeApiClient(
      baseUrl: 'https://forge.example/api/v1',
      tokenProvider: () async => 'tok',
      httpClient: MockClient((request) async {
        if (request.url.path == '/api/v1/space/trainer/roster') {
          return http.Response(
            jsonEncode([
              {'clientId': 'cli-1', 'clientName': 'Aarav', 'gymId': 'gym-1'},
            ]),
            200,
          );
        }
        if (request.url.path == '/api/v1/exercises') {
          return http.Response(
            jsonEncode([
              {'id': 'ex-1', 'name': 'Bench Press', 'primaryMuscle': 'Chest'},
            ]),
            200,
          );
        }
        if (request.url.path == '/api/v1/space/trainer/programs') {
          programBody = jsonDecode(request.body) as Map<String, dynamic>;
          return http.Response(jsonEncode({'plan': {'id': 'pl-1'}}), 201);
        }
        if (request.url.path == '/api/v1/space/trainer/clients/cli-1/overview') {
          return http.Response(
            jsonEncode({
              'client': {'id': 'cli-1', 'name': 'Aarav', 'gymName': 'Forge Flagship'},
              'recentWorkouts': [],
              'assignedPlans': [],
              'personalRecords': [
                {
                  'exerciseName': 'Bench Press',
                  'maxWeightKg': 92.5,
                  'bestEstimated1RmKg': 110.0,
                  'bestSetVolumeKg': 740,
                  'lastPerformedDate': '2026-12-07',
                },
              ],
            }),
            200,
          );
        }
        if (request.url.path == '/api/v1/intelligence/trainer/clients/cli-1/insights') {
          return http.Response('{"message":"Insights unavailable"}', 503);
        }
        return http.Response('[]', 200);
      }),
    );

    await tester.pumpWidget(
      MaterialApp(
        theme: buildForgeDarkTheme(),
        home: Scaffold(body: TrainerProgramStudioScreen(api: api)),
      ),
    );
    await tester.pumpAndSettle();

    await tester.enterText(
      find.byKey(const Key('studio-program-name')),
      'Hypertrophy Block',
    );
    await tester.tap(find.text('Upper / Lower'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Push Day').last);
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('studio-add-exercise-btn')));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Add').first);
    await tester.pumpAndSettle();

    await tester.enterText(
      find.byKey(const ValueKey('studio-ex-note-0-Bench Press')),
      'Pause 1s on chest',
    );
    await tester.drag(find.byType(ListView).first, const Offset(0, -550));
    await tester.pump();
    await tester.ensureVisible(
      find.byKey(const Key('studio-assign-program-btn')),
    );
    await tester.pump();
    await tester.tap(find.byKey(const Key('studio-assign-program-btn')));
    await tester.pumpAndSettle();

    expect(programBody?['splitType'], 'PUSH');
    expect(programBody?['scheduledWeekdays'], ['1', '4']);
    final exs = programBody?['exercises'] as List;
    expect(exs.first['notes'], 'Pause 1s on chest');

    await tester.pumpWidget(
      MaterialApp(
        theme: buildForgeDarkTheme(),
        home: TrainerClient360Screen(
          api: api,
          clientId: 'cli-1',
          clientName: 'Aarav',
        ),
      ),
    );
    await tester.pumpAndSettle();

    await tester.tap(find.text('Progress'));
    await tester.pumpAndSettle();
    expect(find.text('Personal Records (Completed Sets)'), findsOneWidget);
    expect(find.text('Bench Press'), findsOneWidget);
    expect(find.textContaining('Max: 92.5 kg'), findsOneWidget);
    expect(find.text('Insights partially unavailable'), findsOneWidget);
  });

  testWidgets('SpaceTab renders document attachment chip with download metadata', (
    tester,
  ) async {
    final session = ForgeSession(
      userId: 'cli-1',
      userName: 'Aarav',
      role: UserRole.client,
    );
    final api = ForgeApiClient(
      baseUrl: 'https://forge.example/api/v1',
      tokenProvider: () async => 'tok',
      httpClient: MockClient((request) async {
        if (request.url.path == '/api/v1/space/member/coaches') {
          return http.Response(
            jsonEncode([
              {
                'membershipId': 'm-1',
                'trainerId': 'tr-1',
                'trainerName': 'Coach Vikram',
                'gymId': 'gym-1',
                'gymName': 'Forge Flagship',
              },
            ]),
            200,
          );
        }
        if (request.url.path == '/api/v1/space/unread-count') {
          return http.Response(jsonEncode({'unreadCount': 0, 'bySender': {}}), 200);
        }
        if (request.url.path == '/api/v1/space/messages') {
          return http.Response(
            jsonEncode([
              {
                'id': 'msg-doc-1',
                'senderId': 'tr-1',
                'receiverId': 'cli-1',
                'type': 'DOCUMENT',
                'body': 'Shared Document: macros-week4.pdf',
                'metadataJson': jsonEncode({
                  'filename': 'macros-week4.pdf',
                  'bytes': 4096,
                  'downloadPath': '/api/v1/space/attachments/att-1',
                }),
                'createdAt': '2026-12-07T09:00:00.000Z',
              },
            ]),
            200,
          );
        }
        if (request.url.path == '/api/v1/space/messages/msg-doc-1/read') {
          return http.Response(
            jsonEncode({'id': 'msg-doc-1', 'readAt': '2026-12-07T09:05:00.000Z'}),
            200,
          );
        }
        return http.Response('{}', 200);
      }),
    );

    await tester.pumpWidget(
      MaterialApp(
        theme: buildForgeDarkTheme(),
        home: Scaffold(
          body: SpaceTab(
            api: api,
            session: session,
            enableSocket: false,
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.textContaining('macros-week4.pdf'), findsWidgets);
    expect(find.text('Open'), findsOneWidget);
  });

  test('OfflineVault skips disk persistence across boxes when ephemeral (keepSignedIn=false)', () async {
    vault.setEphemeralSession(true);
    await vault.saveSession(
      ForgeSession(
        userId: 'eph-1',
        userName: 'Ephemeral User',
        role: UserRole.client,
        email: 'eph@youcan.test',
      ),
    );
    await vault.saveFoodLogs('eph-1', '2026-12-07', [
      {'id': 'tmp-1', 'itemName': 'Banana', 'calories': 95},
    ]);
    await vault.saveOnboarding('eph-1', {'pending': false, 'goal': 'Fat Loss'});
    expect(vault.loadSession(), isNull);
    expect(vault.loadFoodLogs('eph-1', '2026-12-07'), hasLength(1));

    vault.setEphemeralSession(false);
    expect(vault.loadSession(), isNull);
    expect(vault.loadFoodLogs('eph-1', '2026-12-07'), isEmpty);
    expect(vault.loadOnboarding('eph-1'), isNull);
  });

  test('SyncService food edit/delete coalesces UPDATE_FOOD before DELETE_FOOD', () async {
    var online = false;
    final calls = <String>[];
    final api = ForgeApiClient(
      baseUrl: 'https://forge.example/api/v1',
      tokenProvider: () async => 'tok',
      httpClient: MockClient((request) async {
        if (!online) throw const SocketException('Offline');
        calls.add('${request.method} ${request.url.path}');
        if (request.method == 'DELETE') return http.Response('', 200);
        return http.Response('[]', 200);
      }),
    );
    final sync = SyncService(api: api, vault: vault);
    final entry = {
      'id': 'srv-22',
      'mealType': 'Dinner',
      'itemName': 'Temp Item',
      'calories': 300,
      'proteinGrams': 20,
      'carbsGrams': 20,
      'fatsGrams': 10,
      'loggedDate': '2026-12-07',
      'syncStatus': 'synced',
    };
    await vault.saveFoodLogs('user-del-1', '2026-12-07', [entry]);
    await sync.updateFoodOfflineFirst(
      userId: 'user-del-1',
      loggedDate: '2026-12-07',
      existingEntry: entry,
      mealType: 'Dinner',
      itemName: 'Edited Item',
      calories: 350,
    );
    expect(sync.pendingCount('user-del-1'), 1);

    await sync.deleteFoodOfflineFirst(
      userId: 'user-del-1',
      loggedDate: '2026-12-07',
      entry: {...entry, 'itemName': 'Edited Item', 'calories': 350},
    );
    expect(sync.pendingCount('user-del-1'), 1);
    expect(vault.loadOutbox('user-del-1').single['action'], 'DELETE_FOOD');

    online = true;
    await sync.syncPending('user-del-1');
    expect(calls, ['DELETE /api/v1/learn/food-logs/srv-22']);
  });

  test('SyncService.updateFoodOfflineFirst queues UPDATE_FOOD and replays PATCH', () async {
    var online = false;
    Map<String, dynamic>? patchedBody;
    String? patchedPath;
    final api = ForgeApiClient(
      baseUrl: 'https://forge.example/api/v1',
      tokenProvider: () async => 'tok',
      httpClient: MockClient((request) async {
        if (!online) {
          throw const SocketException('Offline');
        }
        if (request.method == 'PATCH' &&
            request.url.path.startsWith('/api/v1/learn/food-logs/')) {
          patchedPath = request.url.path;
          patchedBody = jsonDecode(request.body) as Map<String, dynamic>;
          return http.Response(
            jsonEncode({'id': 'srv-food-9', 'loggedDate': '2026-12-07', ...patchedBody!}),
            200,
          );
        }
        return http.Response('[]', 200);
      }),
    );
    final sync = SyncService(api: api, vault: vault);
    await vault.saveFoodLogs('user-edit-1', '2026-12-07', [
      {
        'id': 'srv-food-9',
        'mealType': 'Lunch',
        'itemName': 'Old Meal',
        'calories': 400,
        'proteinGrams': 20,
        'carbsGrams': 40,
        'fatsGrams': 15,
        'loggedDate': '2026-12-07',
        'syncStatus': 'synced',
      },
    ]);

    final updated = await sync.updateFoodOfflineFirst(
      userId: 'user-edit-1',
      loggedDate: '2026-12-07',
      existingEntry: vault.loadFoodLogs('user-edit-1', '2026-12-07').first,
      mealType: 'Dinner',
      itemName: 'Paneer Bowl',
      calories: 520,
      proteinGrams: 34,
      carbsGrams: 44,
      fatsGrams: 22,
    );
    expect(updated['itemName'], 'Paneer Bowl');
    expect(sync.pendingCount('user-edit-1'), 1);

    online = true;
    final res = await sync.syncPending('user-edit-1');
    expect(res.pendingCount, 0);
    expect(patchedPath, '/api/v1/learn/food-logs/srv-food-9');
    expect(patchedBody?['calories'], 520);
    expect(patchedBody?['mealType'], 'Dinner');
  });
}
