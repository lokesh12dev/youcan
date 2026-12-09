import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:forge_app/core/storage/offline_vault.dart';
import 'package:forge_app/core/storage/secure_token_store.dart';
import 'package:forge_app/core/storage/sync_service.dart';
import 'package:forge_app/services/api_client.dart';
import 'package:forge_app/theme/forge_theme.dart';
import 'package:forge_app/visual/screens/nutrition_screen.dart';
import 'package:hive_ce/hive.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

Map<String, dynamic> _dayPayload({
  int waterMl = 0,
  List<Map<String, dynamic>> waterItems = const [],
  Map<String, dynamic>? target,
}) {
  return {
    'date': '2026-12-08',
    'target': {
      'id': 't1',
      'dailyCalories': 2000,
      'proteinGrams': 120,
      'carbsGrams': 220,
      'fatsGrams': 60,
      'fiberGrams': 30,
      'waterMl': 2000,
      'isDefaultFallback': false,
      ...?target,
    },
    'totals': {
      'calories': 0,
      'proteinGrams': 0,
      'carbsGrams': 0,
      'fatsGrams': 0,
      'fiberGrams': null,
    },
    'meals': <Map<String, dynamic>>[],
    'logs': <Map<String, dynamic>>[],
    'water': {'totalMl': waterMl, 'items': waterItems},
    'remaining': {
      'calories': 2000,
      'proteinGrams': 120,
      'carbsGrams': 220,
      'fatsGrams': 60,
      'fiberGrams': null,
      'waterMl': 2000 - waterMl,
    },
  };
}

Map<String, dynamic> _food() {
  return {
    'id': 'food-1',
    'name': 'Masala Oats',
    'category': 'Breakfast',
    'source': 'IFCT',
    'caloriesPer100': 120,
    'proteinPer100': 6,
    'carbsPer100': 20,
    'fatsPer100': 2,
    'fiberPer100': 3,
    'servings': [
      {
        'id': 's1',
        'label': '1 bowl',
        'unit': 'bowl',
        'quantity': 1,
        'gramsEquivalent': 150,
        'isDefault': true,
      },
    ],
    'defaultServing': {
      'id': 's1',
      'label': '1 bowl',
      'unit': 'bowl',
      'quantity': 1,
      'gramsEquivalent': 150,
      'isDefault': true,
    },
    'perDefaultServing': {
      'grams': 150,
      'calories': 180,
      'proteinGrams': 9,
      'carbsGrams': 30,
      'fatsGrams': 3,
      'fiberGrams': 4.5,
    },
    'isCustom': false,
  };
}

http.Response _json(Object value, [int status = 200]) =>
    http.Response(jsonEncode(value), status);

void main() {
  setUpAll(() {
    FlutterError.onError = (details) {
      print('=== FLUTTER RENDER ERROR ===');
      print(details.exceptionAsString());
      if (details.stack != null) {
        print('Stack: ${details.stack}');
      }
      if (details.context != null) {
        print('Context: ${details.context}');
      }
      print('=== END FLUTTER ERROR ===');
    };
  });

  testWidgets('catalogue search picks a serving and logs measured macros',
      (tester) async {
    await tester.binding.setSurfaceSize(const Size(390, 844));
    addTearDown(() => tester.binding.setSurfaceSize(null));

    Map<String, dynamic>? logged;
    final api = ForgeApiClient(
      baseUrl: 'https://forge.example/api/v1',
      tokenProvider: () async => 'jwt',
      httpClient: MockClient((req) async {
        final path = req.url.path;
        if (req.method == 'GET' && path.endsWith('/learn/food-logs')) {
          return _json([]);
        }
        if (req.method == 'GET' && path.endsWith('/nutrition/day')) {
          return _json(_dayPayload());
        }
        if (req.method == 'GET' && path.endsWith('/nutrition/foods')) {
          return _json({
            'items': [_food()],
            'total': 1,
            'limit': 24,
            'offset': 0,
          });
        }
        if (req.method == 'GET' && path.endsWith('/nutrition/favorites')) {
          return _json([]);
        }
        if (req.method == 'GET' && path.endsWith('/nutrition/categories')) {
          return _json([
            {'category': 'Breakfast', 'count': 1},
          ]);
        }
        if (req.method == 'GET' && path.endsWith('/nutrition/recipes')) {
          return _json([]);
        }
        if (req.method == 'GET' && path.endsWith('/nutrition/analytics')) {
          return _json({});
        }
        if (req.method == 'GET' && path.endsWith('/nutrition/diet-plans')) {
          return _json({'items': [], 'active': null});
        }
        if (req.method == 'POST' && path.endsWith('/nutrition/logs')) {
          logged = jsonDecode(req.body) as Map<String, dynamic>;
          return _json({
            'id': 'log-1',
            'foodItemId': 'food-1',
            'mealType': 'Breakfast',
            'itemName': 'Masala Oats',
            'calories': 225,
            'proteinGrams': 11,
            'carbsGrams': 38,
            'fatsGrams': 4,
            'quantity': 1.25,
          }, 201);
        }
        return _json([]);
      }),
    );

    await tester.pumpWidget(
      MaterialApp(
        theme: buildForgeDarkTheme(),
        home: NutritionScreen(api: api),
      ),
    );
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 80));

    await tester.tap(find.byType(FloatingActionButton));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 350));

    final row = find.byKey(const Key('nutrition-food-food-1'));
    expect(row, findsOneWidget);
    await tester.ensureVisible(row);
    await tester.pump();
    await tester.tap(row);
    await tester.pump();

    expect(find.textContaining('Source: IFCT India'), findsOneWidget);
    expect(find.textContaining('IFCT India · 150 g total'), findsOneWidget);
    expect(find.text('180 kcal'), findsOneWidget);

    await tester.ensureVisible(find.byKey(const Key('nutrition-qty-plus')));
    await tester.tap(find.byKey(const Key('nutrition-qty-plus')));
    await tester.pump();
    expect(find.text('225 kcal'), findsOneWidget);

    await tester.ensureVisible(find.text('Save entry'));
    await tester.tap(find.text('Save entry'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 120));

    expect(logged?['foodId'], 'food-1');
    expect(logged?['servingId'], 's1');
    expect(logged?['quantity'], 1.25);
    expect(logged?['mealType'], 'Breakfast');
    expect(logged?['itemName'], 'Masala Oats');
    expect(
      '${logged?['loggedDate']}',
      matches(RegExp(r'^\d{4}-\d{2}-\d{2}$')),
    );
    expect(tester.takeException(), isNull);
  });

  testWidgets('custom food never saves missing macros as zero', (tester) async {
    await tester.binding.setSurfaceSize(const Size(390, 844));
    addTearDown(() => tester.binding.setSurfaceSize(null));

    var created = 0;
    final api = ForgeApiClient(
      baseUrl: 'https://forge.example/api/v1',
      tokenProvider: () async => 'jwt',
      httpClient: MockClient((req) async {
        final path = req.url.path;
        if (req.method == 'GET' && path.endsWith('/learn/food-logs')) {
          return _json([]);
        }
        if (req.method == 'GET' && path.endsWith('/nutrition/day')) {
          return _json(_dayPayload());
        }
        if (req.method == 'GET' && path.endsWith('/nutrition/foods')) {
          return _json({
            'items': [_food()],
            'total': 1,
            'limit': 24,
            'offset': 0,
          });
        }
        if (req.method == 'GET' && path.endsWith('/nutrition/favorites')) {
          return _json([]);
        }
        if (req.method == 'GET' && path.endsWith('/nutrition/categories')) {
          return _json([]);
        }
        if (req.method == 'GET' && path.endsWith('/nutrition/recipes')) {
          return _json([]);
        }
        if (req.method == 'GET' && path.endsWith('/nutrition/analytics')) {
          return _json({});
        }
        if (req.method == 'GET' && path.endsWith('/nutrition/diet-plans')) {
          return _json({'items': [], 'active': null});
        }
        if (req.method == 'POST' && path.endsWith('/nutrition/foods')) {
          created++;
          return _json({'id': 'custom-1'}, 201);
        }
        return _json([]);
      }),
    );

    await tester.pumpWidget(
      MaterialApp(
        theme: buildForgeDarkTheme(),
        home: NutritionScreen(api: api),
      ),
    );
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 80));
    await tester.tap(find.byType(FloatingActionButton));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 350));

    final toggle = find.byKey(const Key('nutrition-custom-toggle'));
    await tester.ensureVisible(toggle);
    await tester.tap(toggle);
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 80));

    await tester.enterText(
      find.widgetWithText(TextField, 'Food name'),
      'Home Poha',
    );
    await tester.ensureVisible(find.text('Save custom food'));
    await tester.tap(find.text('Save custom food'));
    await tester.pump();

    expect(
      find.textContaining('Missing values are not assumed to be zero'),
      findsOneWidget,
    );
    expect(created, 0);
    expect(tester.takeException(), isNull);
  });

  testWidgets('hydration quick-add then undo talks to the server',
      (tester) async {
    await tester.binding.setSurfaceSize(const Size(390, 844));
    addTearDown(() => tester.binding.setSurfaceSize(null));

    var postedMl = 0;
    String? deletedId;
    final api = ForgeApiClient(
      baseUrl: 'https://forge.example/api/v1',
      tokenProvider: () async => 'jwt',
      httpClient: MockClient((req) async {
        final path = req.url.path;
        if (req.method == 'GET' && path.endsWith('/learn/food-logs')) {
          return _json([]);
        }
        if (req.method == 'GET' && path.endsWith('/nutrition/day')) {
          return _json(_dayPayload());
        }
        if (req.method == 'GET' && path.endsWith('/nutrition/recipes')) {
          return _json([]);
        }
        if (req.method == 'GET' && path.endsWith('/nutrition/analytics')) {
          return _json({});
        }
        if (req.method == 'GET' && path.endsWith('/nutrition/diet-plans')) {
          return _json({'items': [], 'active': null});
        }
        if (req.method == 'POST' && path.endsWith('/nutrition/water')) {
          postedMl = (jsonDecode(req.body) as Map)['amountMl'] as int;
          return _json({
            'id': 'water-1',
            'amountMl': postedMl,
            'loggedDate': '2026-12-08',
          }, 201);
        }
        if (req.method == 'DELETE' &&
            path.endsWith('/nutrition/water/water-1')) {
          deletedId = 'water-1';
          return _json({'deleted': true});
        }
        return _json([]);
      }),
    );

    await tester.pumpWidget(
      MaterialApp(
        theme: buildForgeDarkTheme(),
        home: NutritionScreen(api: api),
      ),
    );
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 80));

    final add = find.byKey(const Key('nutrition-water-Glass'));
    await tester.ensureVisible(add);
    await tester.tap(add);
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 80));

    expect(postedMl, 250);
    expect(find.textContaining('250 ml of 2 L'), findsOneWidget);

    // The hydration card grew with presets; scroll up slightly so the
    // Undo button in the card header is inside the viewport.
    await tester.drag(find.byType(ListView).first, const Offset(0, 200));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 80));
    await tester.ensureVisible(find.text('Undo'));
    await tester.pump();
    await tester.tap(find.text('Undo'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 80));

    expect(deletedId, 'water-1');
    expect(find.textContaining('0 ml of 2 L'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets('shows trainer-assigned targets with coach provenance',
      (tester) async {
    await tester.binding.setSurfaceSize(const Size(390, 844));
    addTearDown(() => tester.binding.setSurfaceSize(null));

    final api = ForgeApiClient(
      baseUrl: 'https://forge.example/api/v1',
      tokenProvider: () async => 'jwt',
      httpClient: MockClient((req) async {
        final path = req.url.path;
        if (req.method == 'GET' && path.endsWith('/learn/food-logs')) {
          return _json([]);
        }
        if (req.method == 'GET' && path.endsWith('/nutrition/day')) {
          return _json(
            _dayPayload(
              target: {
                'source': 'TRAINER',
                'assignedByName': 'Coach Meera',
                'latestNote': 'Keep dinner protein high.',
                'latestNoteAt': '2026-12-07T09:00:00.000Z',
              },
            ),
          );
        }
        if (req.method == 'GET' && path.endsWith('/nutrition/recipes')) {
          return _json([]);
        }
        if (req.method == 'GET' && path.endsWith('/nutrition/analytics')) {
          return _json({});
        }
        if (req.method == 'GET' && path.endsWith('/nutrition/diet-plans')) {
          return _json({'items': [], 'active': null});
        }
        return _json([]);
      }),
    );

    await tester.pumpWidget(
      MaterialApp(
        theme: buildForgeDarkTheme(),
        home: NutritionScreen(api: api),
      ),
    );
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 80));

    final notice = find.byKey(const Key('nutrition-coach-target'));
    await tester.ensureVisible(notice);
    expect(notice, findsOneWidget);
    expect(find.text('Coach target · Coach Meera'), findsOneWidget);
    expect(find.text('Keep dinner protein high.'), findsOneWidget);
    expect(tester.takeException(), isNull);

    await tester.ensureVisible(find.text('Edit targets'));
    await tester.tap(find.text('Edit targets'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 250));

    expect(
      find.byKey(const Key('nutrition-targets-coach-banner')),
      findsOneWidget,
    );
    expect(find.textContaining('These targets came from'), findsOneWidget);
    expect(
      find.textContaining('Saving replaces them with a manual target'),
      findsOneWidget,
    );
    expect(tester.takeException(), isNull);

    await tester.pumpWidget(const SizedBox.shrink());
  });

  test('offline hydration replays through the outbox exactly once', () async {
    final dir = Directory.systemTemp.createTempSync('forge-water-replay');
    addTearDown(() async {
      await Hive.close();
      if (dir.existsSync()) dir.deleteSync(recursive: true);
    });

    final vault = OfflineVault(
      tokenStore: SecureTokenStore(InMemorySecretDriver()),
    );
    await vault.initialize(storagePath: dir.path);

    var attempts = 0;
    String? replayedClientId;
    final api = ForgeApiClient(
      baseUrl: 'https://forge.example/api/v1',
      tokenProvider: () async => 'jwt',
      httpClient: MockClient((req) async {
        attempts++;
        if (attempts == 1) {
          throw const SocketException('offline');
        }
        final body = jsonDecode(req.body) as Map<String, dynamic>;
        replayedClientId = body['clientId']?.toString();
        return _json({
          'id': 'server-water-1',
          'clientId': body['clientId'],
          'amountMl': body['amountMl'],
          'loggedDate': body['loggedDate'],
        }, 201);
      }),
    );
    final sync = SyncService(api: api, vault: vault);

    final total = await sync.addWaterOfflineFirst(
      userId: 'u-water',
      loggedDate: '2026-12-08',
      amountMl: 750,
    );
    expect(total, 750);
    expect(sync.pendingWaterMl('u-water', '2026-12-08'), 750);
    expect(vault.loadOutbox('u-water'), hasLength(1));

    final result = await sync.syncPending('u-water');
    expect(result.syncedCount, 1);
    expect(result.pendingCount, 0);
    expect(sync.pendingWaterMl('u-water', '2026-12-08'), 0);
    expect(replayedClientId, isNotNull);

    final rows = vault.loadJsonList('water_u-water_2026-12-08');
    expect(rows, hasLength(1));
    expect(rows.single['syncStatus'], 'synced');
    expect(rows.single['id'], 'server-water-1');
    expect(rows.single['clientId'], replayedClientId);
    expect(vault.loadOutbox('u-water'), isEmpty);
    await vault.close();
  });

  testWidgets('nutrition workspace and add-food sheet fit 390x844',
      (tester) async {
    await tester.binding.setSurfaceSize(const Size(390, 844));
    addTearDown(() => tester.binding.setSurfaceSize(null));

    final api = ForgeApiClient(
      baseUrl: 'https://forge.example/api/v1',
      tokenProvider: () async => 'jwt',
      httpClient: MockClient((req) async {
        final path = req.url.path;
        if (req.method == 'GET' && path.endsWith('/learn/food-logs')) {
          return _json([]);
        }
        if (req.method == 'GET' && path.endsWith('/nutrition/day')) {
          return _json(_dayPayload());
        }
        if (req.method == 'GET' && path.endsWith('/nutrition/foods')) {
          return _json({
            'items': [_food()],
            'total': 1,
            'limit': 24,
            'offset': 0,
          });
        }
        if (req.method == 'GET' && path.endsWith('/nutrition/favorites')) {
          return _json([]);
        }
        if (req.method == 'GET' && path.endsWith('/nutrition/categories')) {
          return _json([
            {'category': 'Breakfast', 'count': 12},
            {'category': 'South Indian', 'count': 8},
          ]);
        }
        if (req.method == 'GET' && path.endsWith('/nutrition/recipes')) {
          return _json([
            {
              'id': 'r1',
              'title': 'Masala Oats & Eggs',
              'mealType': 'Breakfast',
              'prepMinutes': 10,
              'servings': 2,
              'perServing': {
                'calories': 320,
                'proteinGrams': 18,
                'carbsGrams': 30,
                'fatsGrams': 14,
              },
            },
          ]);
        }
        if (req.method == 'GET' && path.endsWith('/nutrition/analytics')) {
          return _json({
            'from': '2026-12-02',
            'to': '2026-12-08',
            'days': 7,
            'target': {'dailyCalories': 2000},
            'series': [
              for (var i = 0; i < 7; i++)
                {
                  'date': '2026-12-0${i + 2}',
                  'logged': i < 6,
                  'totals': i < 6
                      ? {
                          'calories': 1800 + i * 60,
                          'proteinGrams': 110,
                          'carbsGrams': 200,
                          'fatsGrams': 55,
                          'fiberGrams': 28,
                        }
                      : null,
                  'waterMl': i < 6 ? 1800 : 0,
                },
            ],
            'summary': {
              'loggedDays': 6,
              'totalDays': 7,
              'avgCalories': 1950,
              'avgProteinGrams': 110,
              'avgCarbsGrams': 200,
              'avgFatsGrams': 55,
              'avgFiberGrams': 28,
              'daysWithinTarget': 4,
              'calorieTarget': 2000,
              'averageWaterMl': 1800,
              'currentStreak': 6,
              'longestStreak': 6,
            },
            'topFoods': [],
          });
        }
        if (req.method == 'GET' && path.endsWith('/nutrition/diet-plans')) {
          return _json({
            'items': [
              {
                'id': 'p1',
                'title': 'South Indian Home Cut',
                'goal': 'Fat loss',
                'dietType': 'Vegetarian',
                'dailyCalories': 1800,
                'proteinGrams': 120,
                'carbsGrams': 210,
                'fatsGrams': 50,
                'summary': 'Idli, sambar and curd rice portioned for a deficit.',
                'meals': [],
                'tags': ['South Indian'],
              },
            ],
            'active': null,
          });
        }
        return _json([]);
      }),
    );

    await tester.pumpWidget(
      MaterialApp(
        theme: buildForgeDarkTheme(),
        home: NutritionScreen(api: api),
      ),
    );
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 80));

    final exception = tester.takeException();
    if (exception != null) {
      print('=== EXCEPTION CAPTURED ===');
      print('Type: ${exception.runtimeType}');
      if (exception is FlutterErrorDetails) {
        print('Exception: ${exception.exception}');
        print('Stack: ${exception.stack}');
        print('Library: ${exception.library}');
        print('Context: ${exception.context}');
        print('InformationCollector: ${exception.informationCollector}');
      } else {
        print(exception.toString());
      }
      print('=== END ===');
    }
    expect(exception, isNull);

    await tester.tap(find.byType(FloatingActionButton));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 350));
    expect(tester.takeException(), isNull);

    final row = find.byKey(const Key('nutrition-food-food-1'));
    await tester.ensureVisible(row);
    await tester.tap(row);
    await tester.pump();
    await tester.ensureVisible(find.text('Save entry'));
    await tester.pump();
    expect(tester.takeException(), isNull);

    await tester.ensureVisible(find.byKey(const Key('nutrition-custom-toggle')));
    await tester.tap(find.byKey(const Key('nutrition-custom-toggle')));
    await tester.pump();
    expect(tester.takeException(), isNull);
  });
}
