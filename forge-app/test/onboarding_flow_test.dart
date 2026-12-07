import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:forge_app/core/storage/offline_vault.dart';
import 'package:forge_app/core/storage/secure_token_store.dart';
import 'package:forge_app/core/storage/sync_service.dart';
import 'package:forge_app/main.dart';
import 'package:forge_app/models/user_role.dart';
import 'package:forge_app/screens/shell/main_shell.dart';
import 'package:forge_app/services/api_client.dart';
import 'package:forge_app/theme/forge_theme.dart';
import 'package:forge_app/visual/screens/onboarding/onboarding_flow.dart';
import 'package:hive_ce/hive.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

ForgeSession _session({String units = 'IMPERIAL'}) => ForgeSession(
  userId: 'member-onboarding-1',
  userName: 'Old Name',
  role: UserRole.client,
  email: 'member@forge.example',
  preferredUnits: units,
);

/// Tap and pump in real-async zone so timers/animations advance.
/// Use for taps that trigger dialogs, navigation, or vault I/O.
Future<void> _tapAsync(
  WidgetTester tester,
  Finder finder, {
  bool Function()? waitWhile,
}) async {
  await tester.ensureVisible(finder);
  await tester.runAsync(() async {
    await tester.tap(finder);
    await tester.pump();
    for (var i = 0; i < 150; i++) {
      await Future<void>.delayed(const Duration(milliseconds: 10));
      await tester.pump();
      if (waitWhile != null && !waitWhile() && i >= 3) break;
    }
  });
  await tester.pumpAndSettle();
}

/// Tap a key and wait in real-async zone.
Future<void> _tapKeyAsync(WidgetTester tester, String key, {bool Function()? waitWhile}) async {
  await _tapAsync(tester, find.byKey(Key(key)), waitWhile: waitWhile);
}

void main() {
  group('Onboarding flow', () {
    late Directory directory;
    late OfflineVault vault;
    late SecureTokenStore tokenStore;

    setUp(() async {
      directory = Directory.systemTemp.createTempSync('forge-onboarding');
      tokenStore = SecureTokenStore(InMemorySecretDriver());
      vault = OfflineVault(tokenStore: tokenStore);
      await vault.initialize(storagePath: directory.path);
    });

    tearDown(() async {
      await Hive.close();
      if (directory.existsSync()) directory.deleteSync(recursive: true);
    });

    testWidgets('full setup stores device-local answers and syncs name/units', (
      tester,
    ) async {
      await tester.binding.setSurfaceSize(const Size(390, 844));
      addTearDown(() => tester.binding.setSurfaceSize(null));

      Map<String, dynamic>? patchedBody;
      var patchRequests = 0;
      final api = ForgeApiClient(
        baseUrl: 'https://forge.example/api/v1',
        tokenProvider: () async => 'test-token',
        httpClient: MockClient((request) async {
          expect(request.method, 'PATCH');
          expect(request.url.path, '/api/v1/auth/me');
          patchRequests++;
          patchedBody = jsonDecode(request.body) as Map<String, dynamic>;
          return http.Response(jsonEncode({'id': 'member-onboarding-1'}), 200);
        }),
      );
      final sync = SyncService(api: api, vault: vault);
      final session = _session();

      await tester.pumpWidget(
        MaterialApp(
          theme: buildForgeDarkTheme(),
          home: OnboardingFlow(
            session: session,
            vault: vault,
            sync: sync,
            onCompleted: (_) async {},
          ),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.textContaining('What are you training for?'), findsOneWidget);
      await _tapKeyAsync(tester, 'onboarding-goal-MUSCLE_BUILDING');
      await _tapKeyAsync(tester, 'onboarding-experience-INTERMEDIATE');
      await _tapKeyAsync(tester, 'onboarding-continue-btn');

      await _tapKeyAsync(tester, 'onboarding-equipment-GYM');
      await _tapKeyAsync(tester, 'onboarding-equipment-DUMBBELLS');
      await _tapKeyAsync(tester, 'onboarding-days-4');
      await _tapKeyAsync(tester, 'onboarding-weekday-1');
      await _tapKeyAsync(tester, 'onboarding-weekday-3');
      await _tapKeyAsync(tester, 'onboarding-continue-btn');

      await _tapKeyAsync(tester, 'onboarding-units-METRIC');
      await tester.enterText(
        find.byKey(const Key('onboarding-height-cm')),
        '178',
      );
      await tester.enterText(find.byKey(const Key('onboarding-weight')), '74');
      await _tapKeyAsync(tester, 'onboarding-continue-btn');

      await _tapKeyAsync(tester, 'onboarding-avatar-avt_08_02');
      expect(find.text('Ready to build?'), findsOneWidget);
      await tester.enterText(
        find.byKey(const Key('onboarding-name-field')),
        'Arjun Rao',
      );

      // Finish button writes to vault and syncs full onboarding profile.
      await _tapKeyAsync(
        tester,
        'onboarding-finish-btn',
        waitWhile: () => vault.loadOnboarding(session.userId)?['completed'] != true,
      );

      expect(patchRequests, 1);
      expect(patchedBody, {
        'name': 'Arjun Rao',
        'preferredUnits': 'METRIC',
        'onboardingGoal': 'MUSCLE_BUILDING',
        'onboardingExperience': 'INTERMEDIATE',
        'onboardingEquipment': ['GYM', 'DUMBBELLS'],
        'onboardingDaysPerWeek': 4,
        'onboardingWeekdays': [1, 3],
        'heightCm': 178.0,
        'weightKg': 74.0,
        'artworkAvatarId': 'avt_08_02',
        'onboardingCompleted': true,
      });

      final saved = vault.loadOnboarding(session.userId);
      expect(saved, isNotNull);
      expect(saved!['goal'], 'MUSCLE_BUILDING');
      expect(saved['experience'], 'INTERMEDIATE');
      expect(saved['equipment'], ['GYM', 'DUMBBELLS']);
      expect(saved['daysPerWeek'], 4);
      expect(saved['preferredWeekdays'], [1, 3]);
      expect(saved['heightCm'], 178);
      expect(saved['weightKg'], 74);
      expect(saved['artworkAvatarId'], 'avt_08_02');
      expect(saved['completed'], isTrue);
      expect(saved['skipped'], isFalse);
      expect(saved['pending'], isFalse);
      expect(saved['completedAt'], isA<String>());
    });

    testWidgets('skip records completion without calling the API', (
      tester,
    ) async {
      await tester.binding.setSurfaceSize(const Size(390, 844));
      addTearDown(() => tester.binding.setSurfaceSize(null));

      var requests = 0;
      final api = ForgeApiClient(
        baseUrl: 'https://forge.example/api/v1',
        tokenProvider: () async => 'test-token',
        httpClient: MockClient((_) async {
          requests++;
          return http.Response('{}', 200);
        }),
      );
      final sync = SyncService(api: api, vault: vault);
      final session = _session();

      await tester.pumpWidget(
        MaterialApp(
          theme: buildForgeDarkTheme(),
          home: OnboardingFlow(
            session: session,
            vault: vault,
            sync: sync,
            onCompleted: (_) async {},
          ),
        ),
      );
      await tester.pumpAndSettle();

      // Skip button opens dialog - use _tapAsync to let animation complete.
      await _tapKeyAsync(tester, 'onboarding-skip-btn');
      expect(find.text('Skip setup for now?'), findsOneWidget);

      // Confirm skip writes to vault.
      await _tapKeyAsync(
        tester,
        'onboarding-skip-confirm',
        waitWhile: () => vault.loadOnboarding(session.userId)?['completed'] != true,
      );

      expect(requests, 0);
      final saved = vault.loadOnboarding(session.userId);
      expect(saved, isNotNull);
      expect(saved!['skipped'], isTrue);
      expect(saved['completed'], isTrue);
      expect(saved['pending'], isFalse);
    });

    testWidgets(
      'offline finish records name/units in the encrypted outbox for replay',
      (tester) async {
        await tester.binding.setSurfaceSize(const Size(390, 844));
        addTearDown(() => tester.binding.setSurfaceSize(null));

        var online = false;
        Map<String, dynamic>? replayed;
        final api = ForgeApiClient(
          baseUrl: 'https://forge.example/api/v1',
          tokenProvider: () async => 'test-token',
          httpClient: MockClient((request) async {
            if (!online) throw const SocketException('Offline');
            replayed = jsonDecode(request.body) as Map<String, dynamic>;
            return http.Response('{}', 200);
          }),
        );
        final sync = SyncService(api: api, vault: vault);
        final session = _session(units: 'METRIC');

        await tester.pumpWidget(
          MaterialApp(
            theme: buildForgeDarkTheme(),
            home: OnboardingFlow(
              session: session,
              vault: vault,
              sync: sync,
              onCompleted: (_) async {},
            ),
          ),
        );
        await tester.pumpAndSettle();

        await _tapKeyAsync(tester, 'onboarding-goal-FAT_LOSS');
        await _tapKeyAsync(tester, 'onboarding-experience-BEGINNER');
        await _tapKeyAsync(tester, 'onboarding-continue-btn');
        await _tapKeyAsync(tester, 'onboarding-equipment-BODYWEIGHT');
        await _tapKeyAsync(tester, 'onboarding-days-3');
        await _tapKeyAsync(tester, 'onboarding-continue-btn');
        await _tapKeyAsync(tester, 'onboarding-continue-btn');
        await tester.enterText(
          find.byKey(const Key('onboarding-name-field')),
          'Offline Member',
        );

        // Finish button writes to vault and queues prefs.
        await _tapKeyAsync(
          tester,
          'onboarding-finish-btn',
          waitWhile: () => vault.loadOnboarding(session.userId)?['completed'] != true,
        );

        final outbox = vault.loadOutbox(session.userId);
        expect(outbox, hasLength(1));
        expect(outbox.first['action'], 'UPDATE_PREFS');
        expect(outbox.first['payload'], {
          'name': 'Offline Member',
          'preferredUnits': 'METRIC',
          'onboardingGoal': 'FAT_LOSS',
          'onboardingExperience': 'BEGINNER',
          'onboardingEquipment': ['BODYWEIGHT'],
          'onboardingDaysPerWeek': 3,
          'onboardingCompleted': true,
        });
        expect(vault.loadOnboarding(session.userId)!['completed'], isTrue);

        online = true;
        late SyncResult result;
        await tester.runAsync(() async {
          result = await sync.syncPending(session.userId);
        });
        expect(result.syncedCount, greaterThan(0));
        expect(replayed, {
          'name': 'Offline Member',
          'preferredUnits': 'METRIC',
          'onboardingGoal': 'FAT_LOSS',
          'onboardingExperience': 'BEGINNER',
          'onboardingEquipment': ['BODYWEIGHT'],
          'onboardingDaysPerWeek': 3,
          'onboardingCompleted': true,
        });
        expect(vault.loadOutbox(session.userId), isEmpty);
      },
    );

    for (final width in <double>[360, 390, 430]) {
      testWidgets('fits $width px with increased text scaling', (tester) async {
        await tester.binding.setSurfaceSize(Size(width, 844));
        addTearDown(() => tester.binding.setSurfaceSize(null));

        final api = ForgeApiClient(
          baseUrl: 'https://forge.example/api/v1',
          tokenProvider: () async => 'test-token',
          httpClient: MockClient((_) async => http.Response('{}', 200)),
        );
        final sync = SyncService(api: api, vault: vault);
        await tester.pumpWidget(
          MaterialApp(
            theme: buildForgeDarkTheme(),
            home: MediaQuery(
              data: MediaQueryData(
                size: Size(width, 844),
                textScaler: const TextScaler.linear(1.25),
              ),
              child: OnboardingFlow(
                session: _session(units: 'METRIC'),
                vault: vault,
                sync: sync,
                onCompleted: (_) async {},
              ),
            ),
          ),
        );
        await tester.pumpAndSettle();
        expect(tester.takeException(), isNull);

        await _tapKeyAsync(tester, 'onboarding-goal-STRENGTH');
        await _tapKeyAsync(tester, 'onboarding-experience-ADVANCED');
        await _tapKeyAsync(tester, 'onboarding-continue-btn');
        await _tapKeyAsync(tester, 'onboarding-equipment-HOME');
        await _tapKeyAsync(tester, 'onboarding-days-5');
        await _tapKeyAsync(tester, 'onboarding-continue-btn');
        await _tapKeyAsync(tester, 'onboarding-continue-btn');
        await _tapKeyAsync(tester, 'onboarding-avatar-initials');

        expect(find.text('Ready to build?'), findsOneWidget);
        expect(tester.takeException(), isNull);
      });
    }
  });

  testWidgets('a new signup is routed to onboarding before the member shell', (
    tester,
  ) async {
    await tester.binding.setSurfaceSize(const Size(390, 844));
    addTearDown(() => tester.binding.setSurfaceSize(null));

    final directory = Directory.systemTemp.createTempSync('forge-signup-gate');
    final tokenStore = SecureTokenStore(InMemorySecretDriver());
    var registerCalls = 0;
    final client = MockClient((request) async {
      if (request.url.path.endsWith('/auth/register')) {
        registerCalls++;
        return http.Response(
          jsonEncode({
            'user': {
              'id': 'member-signup-1',
              'name': 'New Member',
              'role': 'CLIENT',
            },
            'accessToken': 'test-token',
          }),
          201,
        );
      }
      fail('Unexpected request: ${request.method} ${request.url}');
    });

    await tester.runAsync(() async {
      await tester.pumpWidget(
        ForgeFitnessApp(
          httpClient: client,
          apiBaseUrl: 'https://forge.example/api/v1',
          storagePath: directory.path,
          tokenStore: tokenStore,
        ),
      );
      for (
        var attempt = 0;
        attempt < 100 &&
            find.byType(CircularProgressIndicator).evaluate().isNotEmpty;
        attempt++
      ) {
        await Future<void>.delayed(const Duration(milliseconds: 10));
        await tester.pump();
      }
    });
    await tester.pumpAndSettle();

    await _tapAsync(tester, find.text('Sign Up'));
    await tester.enterText(
      find.byKey(const Key('auth-name-field')),
      'New Member',
    );
    await tester.enterText(
      find.byKey(const Key('auth-email-field')),
      'new@forge.example',
    );
    await tester.enterText(
      find.byKey(const Key('auth-password-field')),
      'A valid password',
    );
    await tester.runAsync(() async {
      await tester.tap(find.byKey(const Key('auth-submit-btn')));
      for (
        var attempt = 0;
        attempt < 200 &&
            find.textContaining('What are you training for?').evaluate().isEmpty;
        attempt++
      ) {
        await Future<void>.delayed(const Duration(milliseconds: 10));
        await tester.pump();
      }
    });

    expect(registerCalls, 1);
    expect(find.textContaining('What are you training for?'), findsOneWidget);
    expect(find.byType(MainShell), findsNothing);

    await tester.runAsync(() async {
      await tester.pumpWidget(const SizedBox.shrink());
      await Future<void>.delayed(const Duration(milliseconds: 20));
      await Hive.close();
    });
    if (directory.existsSync()) directory.deleteSync(recursive: true);
  });
}
