import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:forge_app/core/storage/offline_vault.dart';
import 'package:forge_app/core/storage/secure_token_store.dart';
import 'package:forge_app/models/user_role.dart';
import 'package:forge_app/services/api_client.dart';
import 'package:forge_app/theme/forge_theme.dart';
import 'package:forge_app/visual/screens/progress_screen.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

String _iso(DateTime date) =>
    '${date.year.toString().padLeft(4, '0')}-'
    '${date.month.toString().padLeft(2, '0')}-'
    '${date.day.toString().padLeft(2, '0')}';

Future<void> _settle(WidgetTester tester) async {
  for (var i = 0; i < 30; i++) {
    await tester.pump(const Duration(milliseconds: 40));
  }
}

void main() {
  late Directory tempDir;
  late OfflineVault vault;

  setUp(() async {
    tempDir = Directory.systemTemp.createTempSync('forge-progress-iso');
    vault = OfflineVault(tokenStore: SecureTokenStore(InMemorySecretDriver()));
    await vault.initialize(storagePath: tempDir.path);
    await vault.saveBodyMeasurements('user-1', [
      {
        'id': 'local-measure-1',
        'measuredOn': _iso(DateTime.now()),
        'weightKg': 77.5,
        'syncStatus': 'pending',
      },
    ]);
  });

  tearDown(() async {
    await vault.close();
    try {
      if (tempDir.existsSync()) tempDir.deleteSync(recursive: true);
    } catch (_) {}
  });

  testWidgets('ProgressScreen renders measured, trained and logged history', (
    tester,
  ) async {
    final today = _iso(DateTime.now());
    final api = ForgeApiClient(
      baseUrl: 'https://forge.example/api/v1',
      tokenProvider: () async => 'tok',
      httpClient: MockClient((request) async {
        final path = request.url.path;
        if (path == '/api/v1/progress/measurements') {
          return http.Response(
            jsonEncode([
              {
                'id': 'm-1',
                'measuredOn': '2026-01-05',
                'weightKg': 82.2,
                'bodyFatPct': 18.4,
                'waistCm': 84,
                'notes': 'Morning, fasted',
              },
              {
                'id': 'm-2',
                'measuredOn': '2026-01-10',
                'weightKg': 80.9,
                'bodyFatPct': 18.1,
                'waistCm': 83,
              },
            ]),
            200,
          );
        }
        if (path == '/api/v1/workouts/sessions') {
          return http.Response('[]', 200);
        }
        if (path == '/api/v1/learn/food-logs') {
          return http.Response(
            jsonEncode([
              {
                'id': 'f-1',
                'mealType': 'BREAKFAST',
                'itemName': 'Oats',
                'calories': 2000,
                'proteinGrams': 100,
                'carbsGrams': 200,
                'fatsGrams': 60,
                'loggedDate': today,
              },
            ]),
            200,
          );
        }
        if (path == '/api/v1/progress/nutrition') {
          return http.Response(
            jsonEncode({
              'days': 30,
              'totalLoggedDays': 2,
              'averageCalories': 1500,
              'averageProteinGrams': 75,
            }),
            200,
          );
        }
        if (path == '/api/v1/workouts/prs') {
          return http.Response(
            jsonEncode([
              {
                'exerciseName': 'Back Squat',
                'maxWeightKg': 120,
                'bestEstimated1RmKg': 138.5,
                'sessionCount': 4,
              },
            ]),
            200,
          );
        }
        if (path == '/api/v1/learn/nutrition-targets') {
          return http.Response(
            jsonEncode({'dailyCalories': 2200, 'proteinGrams': 160}),
            200,
          );
        }
        return http.Response('{}', 200);
      }),
    );

    await tester.binding.setSurfaceSize(const Size(390, 844));
    addTearDown(() => tester.binding.setSurfaceSize(null));

    await tester.pumpWidget(
      MaterialApp(
        theme: buildForgeDarkTheme(),
        home: ProgressScreen(
          api: api,
          session: ForgeSession(
            userId: 'user-1',
            userName: 'Athlete',
            role: UserRole.client,
          ),
        ),
      ),
    );
    await _settle(tester);

    expect(find.text('Body trend'), findsOneWidget);
    expect(find.textContaining('80.9'), findsWidgets);
    expect(find.textContaining('10 Jan 2026'), findsWidgets);

    await tester.drag(find.byType(ListView), const Offset(0, -900));
    await _settle(tester);

    expect(find.text('Back Squat'), findsOneWidget);
    expect(find.textContaining('1500 kcal'), findsOneWidget);
    expect(find.textContaining('2 logged days'), findsOneWidget);

    await tester.drag(find.byType(ListView), const Offset(0, -700));
    await _settle(tester);

    expect(find.textContaining('of daily goal'), findsOneWidget);
  });

  testWidgets('ProgressScreen falls back to cached measurements offline', (
    tester,
  ) async {
    final api = ForgeApiClient(
      baseUrl: 'https://forge.example/api/v1',
      tokenProvider: () async => 'tok',
      httpClient: MockClient(
        (request) async => throw http.ClientException('offline'),
      ),
    );

    await tester.binding.setSurfaceSize(const Size(390, 844));
    addTearDown(() => tester.binding.setSurfaceSize(null));

    await tester.pumpWidget(
      MaterialApp(
        theme: buildForgeDarkTheme(),
        home: ProgressScreen(
          api: api,
          session: ForgeSession(
            userId: 'user-1',
            userName: 'Athlete',
            role: UserRole.client,
          ),
          vault: vault,
        ),
      ),
    );
    await _settle(tester);

    expect(find.textContaining('Offline'), findsWidgets);
    expect(find.textContaining('77.5'), findsWidgets);
    expect(find.text('Back Squat'), findsNothing);
  });

  testWidgets('clearing a metric on edit sends an explicit null', (
    tester,
  ) async {
    final today = _iso(DateTime.now());
    Map<String, dynamic>? posted;
    final api = ForgeApiClient(
      baseUrl: 'https://forge.example/api/v1',
      tokenProvider: () async => 'tok',
      httpClient: MockClient((request) async {
        final path = request.url.path;
        if (path == '/api/v1/progress/measurements' &&
            request.method == 'POST') {
          posted = jsonDecode(request.body) as Map<String, dynamic>;
          return http.Response(
            jsonEncode({'id': 'm-1', 'measuredOn': today, 'waistCm': 84}),
            201,
          );
        }
        if (path == '/api/v1/progress/measurements') {
          return http.Response(
            jsonEncode([
              {
                'id': 'm-1',
                'measuredOn': today,
                'weightKg': 77.5,
                'waistCm': 84,
              },
            ]),
            200,
          );
        }
        if (path == '/api/v1/workouts/sessions' ||
            path == '/api/v1/workouts/prs' ||
            path == '/api/v1/learn/food-logs') {
          return http.Response('[]', 200);
        }
        if (path == '/api/v1/progress/nutrition') {
          return http.Response(
            jsonEncode({'days': 30, 'totalLoggedDays': 0}),
            200,
          );
        }
        if (path == '/api/v1/learn/nutrition-targets') {
          return http.Response('{}', 200);
        }
        return http.Response('{}', 200);
      }),
    );

    await tester.binding.setSurfaceSize(const Size(390, 844));
    addTearDown(() => tester.binding.setSurfaceSize(null));

    await tester.pumpWidget(
      MaterialApp(
        theme: buildForgeDarkTheme(),
        home: ProgressScreen(
          api: api,
          session: ForgeSession(
            userId: 'user-1',
            userName: 'Athlete',
            role: UserRole.client,
          ),
        ),
      ),
    );
    await _settle(tester);

    final tile = find.byKey(const ValueKey('measurement-m-1'));
    await tester.scrollUntilVisible(
      tile,
      300,
      scrollable: find.byType(Scrollable).first,
    );
    await _settle(tester);
    await tester.tap(tile);
    await _settle(tester);

    expect(find.text('Edit measurement'), findsOneWidget);
    final weightField = find.widgetWithText(TextField, 'Weight (kg)');
    expect(weightField, findsOneWidget);
    await tester.enterText(weightField, '');
    await tester.tap(find.text('Update measurement'));
    await _settle(tester);

    expect(posted, isNotNull);
    expect(posted!.containsKey('weightKg'), isTrue);
    expect(posted!['weightKg'], isNull);
    expect(posted!['waistCm'], 84);
  });

  testWidgets('ProgressScreen lists coach check-ins with review status and feedback', (
    tester,
  ) async {
    final api = ForgeApiClient(
      baseUrl: 'https://forge.example/api/v1',
      tokenProvider: () async => 'tok',
      httpClient: MockClient((request) async {
        final path = request.url.path;
        if (path == '/api/v1/space/member/check-ins') {
          return http.Response(
            jsonEncode([
              {
                'id': 'ci-2',
                'weekStartDate': '2026-12-07',
                'status': 'REVIEWED',
                'weightKg': 80,
                'adherenceScore': 8,
                'energyScore': 7,
                'sleepHours': 7.5,
                'trainerFeedback': 'Keep protein consistent.',
                'reviewedAt': '2026-12-08T10:00:00.000Z',
              },
              {
                'id': 'ci-1',
                'weekStartDate': '2026-11-30',
                'status': 'PENDING',
                'weightKg': 81.2,
                'adherenceScore': 6,
                'trainerFeedback': null,
              },
            ]),
            200,
          );
        }
        if (path == '/api/v1/workouts/sessions' ||
            path == '/api/v1/progress/measurements') {
          return http.Response('[]', 200);
        }
        if (path == '/api/v1/learn/food-logs') {
          return http.Response('[]', 200);
        }
        if (path == '/api/v1/progress/nutrition') {
          return http.Response(jsonEncode({'days': 30}), 200);
        }
        if (path == '/api/v1/workouts/prs') {
          return http.Response('[]', 200);
        }
        if (path == '/api/v1/learn/nutrition-targets') {
          return http.Response(
            jsonEncode({'dailyCalories': 2200, 'proteinGrams': 160}),
            200,
          );
        }
        return http.Response('{}', 200);
      }),
    );

    await tester.binding.setSurfaceSize(const Size(390, 844));
    addTearDown(() => tester.binding.setSurfaceSize(null));

    await tester.pumpWidget(
      MaterialApp(
        theme: buildForgeDarkTheme(),
        home: ProgressScreen(
          api: api,
          session: ForgeSession(
            userId: 'user-1',
            userName: 'Tester',
            role: UserRole.client,
          ),
        ),
      ),
    );
    await _settle(tester);

    final reviewed = find.byKey(const ValueKey('progress-checkin-ci-2'));
    await tester.scrollUntilVisible(
      reviewed,
      300,
      scrollable: find.byType(Scrollable).first,
    );
    await _settle(tester);

    expect(find.text('Coach check-ins'), findsOneWidget);
    expect(find.text('Reviewed'), findsOneWidget);
    expect(
      find.text('Weight 80 kg · Adherence 8/10 · Energy 7/10 · Sleep 7.5h'),
      findsOneWidget,
    );
    expect(find.text('Coach: Keep protein consistent.'), findsOneWidget);

    final pending = find.byKey(const ValueKey('progress-checkin-ci-1'));
    await tester.scrollUntilVisible(
      pending,
      300,
      scrollable: find.byType(Scrollable).first,
    );
    await _settle(tester);
    expect(find.text('Awaiting coach review'), findsOneWidget);
    expect(find.textContaining('Weight 81.2 kg'), findsOneWidget);
  });

  testWidgets('ProgressScreen shows carbs/fat bars, daily trend and macro split', (
    tester,
  ) async {
    final api = ForgeApiClient(
      baseUrl: 'https://forge.example/api/v1',
      tokenProvider: () async => 'tok',
      httpClient: MockClient((request) async {
        final path = request.url.path;
        if (path == '/api/v1/progress/nutrition') {
          return http.Response(
            jsonEncode({
              'days': 30,
              'totalLoggedDays': 3,
              'averageCalories': 1900,
              'averageProteinGrams': 120,
              'loggedDays': [
                {
                  'date': '2026-12-07',
                  'calories': 1800,
                  'protein': 110,
                  'carbs': 180,
                  'fats': 50,
                },
                {
                  'date': '2026-12-08',
                  'calories': 2100,
                  'protein': 130,
                  'carbs': 200,
                  'fats': 60,
                },
                {
                  'date': '2026-12-09',
                  'calories': 1800,
                  'protein': 120,
                  'carbs': 160,
                  'fats': 55,
                },
              ],
            }),
            200,
          );
        }
        if (path == '/api/v1/learn/nutrition-targets') {
          return http.Response(
            jsonEncode({
              'dailyCalories': 2000,
              'proteinGrams': 120,
              'carbsGrams': 200,
              'fatsGrams': 60,
            }),
            200,
          );
        }
        if (path == '/api/v1/space/member/check-ins') {
          return http.Response('[]', 200);
        }
        return http.Response('[]', 200);
      }),
    );

    await tester.binding.setSurfaceSize(const Size(390, 844));
    addTearDown(() => tester.binding.setSurfaceSize(null));

    await tester.pumpWidget(
      MaterialApp(
        theme: buildForgeDarkTheme(),
        home: ProgressScreen(
          api: api,
          session: ForgeSession(
            userId: 'user-1',
            userName: 'Tester',
            role: UserRole.client,
          ),
        ),
      ),
    );
    await _settle(tester);

    await tester.scrollUntilVisible(
      find.byKey(const ValueKey('progress-nutrition-trend')),
      300,
      scrollable: find.byType(Scrollable).first,
    );
    await _settle(tester);

    expect(find.text('180 g · 200 g target'), findsOneWidget);
    expect(find.text('55 g · 60 g target'), findsOneWidget);
    expect(
      find.byKey(const ValueKey('progress-nutrition-bar-2026-12-08')),
      findsOneWidget,
    );
    expect(
      find.text(
        'Macro split (average): Protein 28% · Carbs 42% · Fat 29% of calories.',
      ),
      findsOneWidget,
    );
  });
}
