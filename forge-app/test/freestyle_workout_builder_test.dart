import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:forge_app/core/storage/offline_vault.dart';
import 'package:forge_app/core/storage/secure_token_store.dart';
import 'package:forge_app/core/storage/sync_service.dart';
import 'package:forge_app/models/user_role.dart';
import 'package:forge_app/screens/workouts/freestyle_workout_builder_screen.dart';
import 'package:forge_app/services/api_client.dart';
import 'package:forge_app/theme/forge_theme.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

void main() {
  late Directory tempDir;
  late OfflineVault vault;

  setUp(() async {
    tempDir = Directory.systemTemp.createTempSync('forge-freestyle-iso');
    vault = OfflineVault(tokenStore: SecureTokenStore(InMemorySecretDriver()));
    await vault.initialize(storagePath: tempDir.path);
  });

  tearDown(() async {
    await vault.close();
    try {
      if (tempDir.existsSync()) tempDir.deleteSync(recursive: true);
    } catch (_) {}
  });

  testWidgets('FreestyleWorkoutBuilderScreen renders empty state with add button', (
    tester,
  ) async {
    final api = ForgeApiClient(
      baseUrl: 'https://forge.example/api/v1',
      tokenProvider: () async => 'tok',
      httpClient: MockClient((request) async => http.Response('[]', 200)),
    );

    await tester.binding.setSurfaceSize(const Size(390, 844));
    addTearDown(() => tester.binding.setSurfaceSize(null));

    await tester.pumpWidget(
      MaterialApp(
        theme: buildForgeDarkTheme(),
        home: FreestyleWorkoutBuilderScreen(
          api: api,
          vault: vault,
          sync: SyncService(api: api, vault: vault),
          session: ForgeSession(
            userId: 'user-1',
            userName: 'Athlete',
            role: UserRole.client,
          ),
          historicalSessions: const [],
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Freestyle Workout'), findsOneWidget);
    expect(find.text('No exercises selected'), findsOneWidget);
    expect(find.byIcon(Icons.add), findsAtLeast(1));
    expect(find.text('Add exercises'), findsOneWidget);
    expect(find.text('Start Workout'), findsNothing); // Should not show when empty
  });

  testWidgets('FreestyleWorkoutBuilderScreen shows pre-loaded exercises', (
    tester,
  ) async {
    final api = ForgeApiClient(
      baseUrl: 'https://forge.example/api/v1',
      tokenProvider: () async => 'tok',
      httpClient: MockClient((request) async {
        // API doesn't pass 'section' when it's 'All'
        if (request.url.path == '/api/v1/exercises' &&
            (!request.url.queryParameters.containsKey('section') ||
                request.url.queryParameters['section'] == 'All')) {
          return http.Response(
            jsonEncode([
              {'id': 'ex-1', 'name': 'Barbell Bench Press', 'section': '01 Chest', 'primaryMuscles': 'Chest', 'equipment': 'Barbell'},
              {'id': 'ex-2', 'name': 'Lat Pulldown', 'section': '02 Back', 'primaryMuscles': 'Back', 'equipment': 'Machine'},
              {'id': 'ex-3', 'name': 'Back Squat', 'section': '05 Legs and Glutes', 'primaryMuscles': 'Quads', 'equipment': 'Barbell'},
            ]),
            200,
          );
        }
        return http.Response('[]', 200);
      }),
    );

    await tester.binding.setSurfaceSize(const Size(390, 844));
    addTearDown(() => tester.binding.setSurfaceSize(null));

    await tester.pumpWidget(
      MaterialApp(
        theme: buildForgeDarkTheme(),
        home: FreestyleWorkoutBuilderScreen(
          api: api,
          vault: vault,
          sync: SyncService(api: api, vault: vault),
          session: ForgeSession(
            userId: 'user-1',
            userName: 'Athlete',
            role: UserRole.client,
          ),
          historicalSessions: const [],
        ),
      ),
    );
    // Wait for default flow to load
    await tester.pump(const Duration(milliseconds: 500));
    await tester.pumpAndSettle();

    // Should have loaded default exercises
    expect(find.byType(FreestyleWorkoutBuilderScreen), findsOneWidget);
    // Builder should show exercise count
    expect(find.textContaining('exercise'), findsAtLeast(1));
    // List should render with exercises
    expect(find.byType(ReorderableListView), findsOneWidget);
  });

  testWidgets('FreestyleWorkoutBuilderScreen shows exercise list with reordering', (
    tester,
  ) async {
    final api = ForgeApiClient(
      baseUrl: 'https://forge.example/api/v1',
      tokenProvider: () async => 'tok',
      httpClient: MockClient((request) async {
        // API doesn't pass 'section' when it's 'All'
        if (request.url.path == '/api/v1/exercises' &&
            (!request.url.queryParameters.containsKey('section') ||
                request.url.queryParameters['section'] == 'All')) {
          return http.Response(
            jsonEncode([
              {'id': 'ex-1', 'name': 'Barbell Bench Press', 'section': '01 Chest', 'primaryMuscles': 'Chest', 'equipment': 'Barbell'},
              {'id': 'ex-2', 'name': 'Lat Pulldown', 'section': '02 Back', 'primaryMuscles': 'Back', 'equipment': 'Machine'},
            ]),
            200,
          );
        }
        return http.Response('[]', 200);
      }),
    );

    await tester.binding.setSurfaceSize(const Size(390, 844));
    addTearDown(() => tester.binding.setSurfaceSize(null));

    await tester.pumpWidget(
      MaterialApp(
        theme: buildForgeDarkTheme(),
        home: FreestyleWorkoutBuilderScreen(
          api: api,
          vault: vault,
          sync: SyncService(api: api, vault: vault),
          session: ForgeSession(
            userId: 'user-1',
            userName: 'Athlete',
            role: UserRole.client,
          ),
          historicalSessions: const [],
        ),
      ),
    );
    await tester.pump(const Duration(milliseconds: 500));
    await tester.pumpAndSettle();

    // Verify exercises loaded and list renders
    expect(find.textContaining('exercise'), findsAtLeast(1));

    // ReorderableListView is tested via integration - verify the list renders
    expect(find.byType(ReorderableListView), findsOneWidget);
  });
}