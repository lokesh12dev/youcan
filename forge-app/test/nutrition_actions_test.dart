// Focused coverage for the V5.4 nutrition actions: recipe serving math and
// consolidated diary writes, offline recipe replay/rollback, and the grocery
// list's merge/consolidation/persistence rules.
import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:forge_app/core/storage/offline_vault.dart';
import 'package:forge_app/core/storage/secure_token_store.dart';
import 'package:forge_app/core/storage/sync_service.dart';
import 'package:forge_app/models/grocery_models.dart';
import 'package:forge_app/models/user_role.dart';
import 'package:forge_app/services/api_client.dart';
import 'package:forge_app/services/grocery_list_store.dart';
import 'package:forge_app/theme/forge_theme.dart';
import 'package:forge_app/visual/screens/nutrition_screen.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

const _userId = 'u-nutrition-actions';
const _dateKey = '2026-12-08';

http.Response _json(Object value, [int status = 200]) =>
    http.Response(jsonEncode(value), status);

/// Scrolls the main nutrition list until [finder] is built and visible.
/// The screen uses a lazy ListView, so widgets far below the fold do not
/// exist in the tree until scrolled into range.
Future<void> _scrollTo(WidgetTester tester, Finder finder) async {
  await tester.dragUntilVisible(
    finder,
    find.byType(ListView).first,
    const Offset(0, -280),
  );
  await tester.pumpAndSettle(const Duration(milliseconds: 50));
}

Map<String, dynamic> _dayPayload() => {
  'date': _dateKey,
  'target': {
    'id': 't1',
    'dailyCalories': 2000,
    'proteinGrams': 120,
    'carbsGrams': 220,
    'fatsGrams': 60,
    'fiberGrams': 30,
    'waterMl': 2000,
    'isDefaultFallback': false,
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
  'water': {'totalMl': 0, 'items': <Map<String, dynamic>>[]},
  'remaining': {
    'calories': 2000,
    'proteinGrams': 120,
    'carbsGrams': 220,
    'fatsGrams': 60,
    'fiberGrams': null,
    'waterMl': 2000,
  },
};

Map<String, dynamic> _recipeSummary() => {
  'id': 'recipe-1',
  'title': 'Paneer Power Bowl',
  'mealType': 'Lunch',
  'prepMinutes': 15,
  'servings': 4,
  'calories': 800,
  'proteinGrams': 40,
  'carbsGrams': 80,
  'fatsGrams': 30,
  'fiberGrams': 10,
  'perServing': {
    'calories': 200,
    'proteinGrams': 10,
    'carbsGrams': 20,
    'fatsGrams': 7.5,
    'fiberGrams': 2.5,
  },
};

Map<String, dynamic> _recipeDetail() => {
  ..._recipeSummary(),
  'description': 'Paneer, rice and vegetables.',
  'instructions': 'Cook the rice, sear the paneer, combine.',
  'computedTotals': {
    'calories': 800,
    'proteinGrams': 40,
    'carbsGrams': 80,
    'fatsGrams': 30,
    'fiberGrams': 10,
  },
  'ingredients': [
    {
      'foodName': 'Paneer',
      'label': 'Paneer',
      'quantityGrams': 200,
      'calories': 530,
      'proteinGrams': 36,
      'carbsGrams': 6,
      'fatsGrams': 40,
      'fiberGrams': 0,
    },
    {
      'foodName': 'Rice',
      'label': 'Rice',
      'quantityGrams': 150,
      'calories': 270,
      'proteinGrams': 4,
      'carbsGrams': 74,
      'fatsGrams': 1,
      'fiberGrams': 10,
    },
  ],
};

GroceryItem _grocery(
  String name,
  double quantity,
  String unit, {
  String? recipeId,
  String? recipeTitle,
}) => GroceryItem(
  id: '$name-$unit-$quantity-$recipeId',
  name: name,
  quantity: quantity,
  unit: unit,
  category: GroceryCategory.fromName(name),
  recipeSourceId: recipeId,
  recipeSourceTitle: recipeTitle,
);

void main() {
  testWidgets('recipe actions scale 2 of 4 servings to half the calories', (
    tester,
  ) async {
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
        if (req.method == 'GET' && path.endsWith('/nutrition/recipes/recipe-1')) {
          return _json(_recipeDetail());
        }
        if (req.method == 'GET' && path.endsWith('/nutrition/recipes')) {
          return _json([_recipeSummary()]);
        }
        if (req.method == 'GET' && path.endsWith('/nutrition/foods')) {
          return _json({
            'items': <Map<String, dynamic>>[],
            'total': 0,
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
        if (req.method == 'GET' && path.endsWith('/nutrition/analytics')) {
          return _json({});
        }
        if (req.method == 'GET' && path.endsWith('/nutrition/diet-plans')) {
          return _json({'items': [], 'active': null});
        }
        if (req.method == 'POST' && path.endsWith('/recipe-1/log')) {
          logged = jsonDecode(req.body) as Map<String, dynamic>;
          return _json({
            'id': 'server-recipe-log',
            'clientId': logged?['clientId'],
            'mealType': logged?['mealType'],
            'itemName': 'Paneer Power Bowl',
            'calories': 400,
            'proteinGrams': 20,
            'carbsGrams': 40,
            'fatsGrams': 15,
            'fiberGrams': 5,
            'quantity': 2,
            'servingLabel': '2 of 4 servings',
            'source': 'CALCULATED_RECIPE',
            'loggedDate': logged?['loggedDate'],
          }, 201);
        }
        return _json([]);
      }),
    );

    await tester.pumpWidget(
      MaterialApp(
        theme: buildForgeDarkTheme(),
        home: NutritionScreen(
          api: api,
          session: ForgeSession(
            userId: _userId,
            userName: 'Test Member',
            role: UserRole.client,
          ),
        ),
      ),
    );
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 80));
    await tester.pumpAndSettle(const Duration(milliseconds: 50));

    final tile = find.text('Paneer Power Bowl');
    await tester.scrollUntilVisible(
      tile,
      250,
      scrollable: find.byType(Scrollable).first,
    );
    await tester.pump();
    await tester.tap(tile);
    await tester.pump();
    await tester.pumpAndSettle(const Duration(milliseconds: 50));

    expect(find.text('200'), findsOneWidget);
    expect(find.text('kcal per serving'), findsOneWidget);

    final plus = find.byTooltip('Add half a serving');
    await tester.ensureVisible(plus);
    await tester.tap(plus);
    await tester.pump();
    await tester.ensureVisible(plus);
    await tester.tap(plus);
    await tester.pump();

    expect(find.textContaining('2 of 4 servings'), findsOneWidget);
    expect(find.textContaining('400 kcal · P20 C40 F15'), findsOneWidget);

    final log = find.text('Add to food diary');
    await tester.ensureVisible(log);
    await tester.tap(log);
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 250));

    expect(logged?['servings'], 2);
    expect(logged?['mealType'], 'Lunch');
    expect('${logged?['loggedDate']}', matches(RegExp(r'^\d{4}-\d{2}-\d{2}$')));
    expect(tester.takeException(), isNull);
  });

  testWidgets('plan meals log once and refuse a duplicate day', (tester) async {
    await tester.binding.setSurfaceSize(const Size(390, 844));
    addTearDown(() => tester.binding.setSurfaceSize(null));

    final posted = <Map<String, dynamic>>[];
    final api = ForgeApiClient(
      baseUrl: 'https://forge.example/api/v1',
      tokenProvider: () async => 'jwt',
      httpClient: MockClient((req) async {
        final path = req.url.path;
        if (req.method == 'GET' && path.endsWith('/learn/food-logs')) {
          return _json([
            for (final (index, row) in posted.indexed)
              {...row, 'id': 'server-${index + 1}'},
          ]);
        }
        if (req.method == 'POST' && path.endsWith('/learn/food-logs')) {
          final body = jsonDecode(req.body) as Map<String, dynamic>;
          posted.add(body);
          return _json({
            'id': 'server-${posted.length}',
            'clientId': body['clientId'],
            'mealType': body['mealType'],
            'itemName': body['itemName'],
            'calories': body['calories'],
            'proteinGrams': body['proteinGrams'],
            'carbsGrams': body['carbsGrams'],
            'fatsGrams': body['fatsGrams'],
            'loggedDate': body['loggedDate'],
          }, 201);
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
        if (req.method == 'GET' && path.endsWith('/nutrition/foods')) {
          return _json({'items': [
            {
              'id': 'idli',
              'name': 'Idli',
              'caloriesPer100': 128,
              'proteinPer100': 4,
              'carbsPer100': 25,
              'fatsPer100': 1,
            },
          ]});
        }
        if (req.method == 'GET' && path.endsWith('/nutrition/diet-plans')) {
          return _json({
            'items': [
              {
                'id': 'plan-1',
                'title': 'Tamil Home Deficit',
                'goal': 'Fat loss',
                'dietType': 'Vegetarian',
                'dailyCalories': 1800,
                'proteinGrams': 110,
                'carbsGrams': 210,
                'fatsGrams': 50,
                'summary': 'Idli and sambar portions.',
                'meals': [
                  {
                    'meal': 'Breakfast',
                    'calories': 380,
                    'proteinGrams': 16,
                    'carbsGrams': 60,
                    'fatsGrams': 8,
                    'items': ['Idli', 'Sambar'],
                  },
                  {
                    'meal': 'Lunch',
                    'calories': 520,
                    'proteinGrams': 22,
                    'carbsGrams': 70,
                    'fatsGrams': 14,
                    'items': ['Rice', 'Kootu'],
                  },
                ],
                'tags': ['South Indian'],
              },
            ],
            'active': null,
          });
        }
        return _json([]);
      }),
    );
    final vault = _MemoryVault();
    final sync = SyncService(api: api, vault: vault);

    await tester.pumpWidget(
      MaterialApp(
        theme: buildForgeDarkTheme(),
        home: NutritionScreen(
          api: api,
          sync: sync,
          vault: vault,
          session: ForgeSession(
            userId: _userId,
            userName: 'Test Member',
            role: UserRole.client,
          ),
        ),
      ),
    );
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 80));
    await tester.pumpAndSettle(const Duration(milliseconds: 50));

    Future<void> openPlan() async {
      final plansButton = find.text('Diet plans');
      await tester.scrollUntilVisible(
        plansButton,
        250,
        scrollable: find.byType(Scrollable).first,
      );
      await tester.tap(plansButton);
      await tester.pump();
      await tester.pumpAndSettle(const Duration(milliseconds: 50));

      final plan = find.text('Tamil Home Deficit').last;
      await tester.ensureVisible(plan);
      await tester.tap(plan);
      await tester.pump();
      await tester.pumpAndSettle(const Duration(milliseconds: 50));

      final review = find.text('Review Breakfast');
      await tester.ensureVisible(review);
      await tester.tap(review);
      await tester.pumpAndSettle();
    }

    await openPlan();
    expect(posted, isEmpty);
    await tester.enterText(find.byType(TextField).last, 'Idli');
    await tester.pump(const Duration(milliseconds: 350));
    await tester.pumpAndSettle();
    await tester.tap(find.widgetWithText(ListTile, 'Idli'));
    await tester.pumpAndSettle();
    await tester.enterText(find.widgetWithText(TextFormField, 'Weight (g)'), '150');
    final confirm = find.text('Confirm and log as eaten');
    await tester.ensureVisible(confirm);
    await tester.tap(confirm);
    await tester.pumpAndSettle();
    expect(posted, hasLength(1));
    expect(posted.single['mealType'], 'Breakfast');
    expect(posted.single['calories'], 192);
    expect(posted.single['source'], 'DIET_PLAN');
    expect(posted.single['clientId'], startsWith('plan-meal-'));

    await openPlan();
    expect(posted, hasLength(1));
    expect(find.textContaining('already in your diary'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets('recent foods come from real history and survive a deleted catalogue entry', (
    tester,
  ) async {
    await tester.binding.setSurfaceSize(const Size(390, 844));
    addTearDown(() => tester.binding.setSurfaceSize(null));

    String? fromParam;
    String? toParam;
    final api = ForgeApiClient(
      baseUrl: 'https://forge.example/api/v1',
      tokenProvider: () async => 'jwt',
      httpClient: MockClient((req) async {
        final path = req.url.path;
        if (req.method == 'GET' && path.endsWith('/learn/food-logs')) {
          final query = req.url.queryParameters;
          if (query.containsKey('from')) {
            fromParam = query['from'];
            toParam = query['to'];
            return _json([
              {
                'id': 'old-log-1',
                'mealType': 'Breakfast',
                'itemName': 'Yesterday Pongal',
                'calories': 320,
                'proteinGrams': 8,
                'carbsGrams': 52,
                'fatsGrams': 9,
                'foodItemId': 'gone-food',
                'quantity': 1,
                'loggedDate': query['from'],
                'syncStatus': 'synced',
              },
            ]);
          }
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
        if (req.method == 'GET' && path.endsWith('/nutrition/foods')) {
          return _json({
            'items': <Map<String, dynamic>>[],
            'total': 0,
            'limit': 24,
            'offset': 0,
          });
        }
        return _json([]);
      }),
    );
    final vault = _MemoryVault();

    await tester.pumpWidget(
      MaterialApp(
        theme: buildForgeDarkTheme(),
        home: NutritionScreen(
          api: api,
          vault: vault,
          session: ForgeSession(
            userId: _userId,
            userName: 'Test Member',
            role: UserRole.client,
          ),
        ),
      ),
    );
    await tester.pump();
    await tester.pumpAndSettle(const Duration(milliseconds: 50));

    final today = DateTime.now();
    final expectedTo = '${today.year.toString().padLeft(4, '0')}-'
        '${today.month.toString().padLeft(2, '0')}-'
        '${today.day.toString().padLeft(2, '0')}';
    expect(toParam, expectedTo);
    expect(fromParam, isNotNull);
    expect(fromParam, isNot(expectedTo));

    await tester.tap(find.byType(FloatingActionButton));
    await tester.pump();
    await tester.pumpAndSettle(const Duration(milliseconds: 50));

    expect(find.text('Recent'), findsOneWidget);
    final chip = find.text('Yesterday Pongal').last;
    await tester.ensureVisible(chip);
    await tester.tap(chip);
    await tester.pump();
    await tester.pumpAndSettle(const Duration(milliseconds: 50));

    expect(
      find.textContaining('no longer in the catalogue'),
      findsOneWidget,
    );
    expect(tester.takeException(), isNull);
  });

  testWidgets('repeat yesterday copies prior-day entries into the chosen date', (
    tester,
  ) async {
    await tester.binding.setSurfaceSize(const Size(390, 844));
    addTearDown(() => tester.binding.setSurfaceSize(null));

    final posted = <Map<String, dynamic>>[];
    final api = ForgeApiClient(
      baseUrl: 'https://forge.example/api/v1',
      tokenProvider: () async => 'jwt',
      httpClient: MockClient((req) async {
        final path = req.url.path;
        if (req.method == 'GET' && path.endsWith('/learn/food-logs')) {
          final query = req.url.queryParameters;
          if (query.containsKey('from')) {
            return _json([
              {
                'id': 'prev-1',
                'mealType': 'Breakfast',
                'itemName': 'Idli',
                'calories': 140,
                'proteinGrams': 4,
                'carbsGrams': 28,
                'fatsGrams': 1,
                'fiberGrams': 2,
                'quantity': 2,
                'servingLabel': '2 × 2 idli',
                'loggedDate': '2026-12-07',
                'syncStatus': 'synced',
              },
              {
                'id': 'prev-2',
                'mealType': 'Breakfast',
                'itemName': 'Sambar',
                'calories': 90,
                'proteinGrams': 5,
                'carbsGrams': 12,
                'fatsGrams': 2,
                'loggedDate': '2026-12-07',
                'syncStatus': 'synced',
              },
            ]);
          }
          return _json([]);
        }
        if (req.method == 'POST' && path.endsWith('/learn/food-logs')) {
          final body = jsonDecode(req.body) as Map<String, dynamic>;
          posted.add(body);
          return _json({
            'id': 'server-${posted.length}',
            'clientId': body['clientId'],
            'mealType': body['mealType'],
            'itemName': body['itemName'],
            'calories': body['calories'],
            'proteinGrams': body['proteinGrams'],
            'carbsGrams': body['carbsGrams'],
            'fatsGrams': body['fatsGrams'],
            'loggedDate': body['loggedDate'],
          }, 201);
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
        return _json([]);
      }),
    );
    final vault = _MemoryVault();
    final sync = SyncService(api: api, vault: vault);

    await tester.pumpWidget(
      MaterialApp(
        theme: buildForgeDarkTheme(),
        home: NutritionScreen(
          api: api,
          sync: sync,
          vault: vault,
          initialDate: DateTime(2026, 12, 8),
          session: ForgeSession(
            userId: _userId,
            userName: 'Test Member',
            role: UserRole.client,
          ),
        ),
      ),
    );
    await tester.pump();
    await tester.pumpAndSettle(const Duration(milliseconds: 50));

    final repeat = find.byKey(const Key('nutrition-repeat-previous'));
    await _scrollTo(tester, repeat);
    await tester.tap(repeat);
    await tester.pump();
    await tester.pumpAndSettle(const Duration(milliseconds: 50));

    // The dialog names the relative day, which depends on today's date.
    expect(find.byType(AlertDialog), findsOneWidget);
    expect(
      find.descendant(
        of: find.byType(AlertDialog),
        matching: find.textContaining('Repeat '),
      ),
      findsOneWidget,
    );
    await tester.tap(find.text('Add to diary'));
    await tester.pump();
    await tester.pumpAndSettle(const Duration(milliseconds: 50));

    expect(posted, hasLength(2));
    expect(
      posted.map((row) => row['itemName']),
      containsAll(<String>['Idli', 'Sambar']),
    );
    expect(posted.every((row) => row['loggedDate'] == _dateKey), isTrue);
    expect(posted.firstWhere((row) => row['itemName'] == 'Idli')['calories'], 140);
    expect(
      posted.firstWhere((row) => row['itemName'] == 'Idli')['quantity'],
      2,
    );
    expect(tester.takeException(), isNull);
  });

  testWidgets('saves a real meal preset and re-logs it as new diary rows', (
    tester,
  ) async {
    await tester.binding.setSurfaceSize(const Size(390, 844));
    addTearDown(() => tester.binding.setSurfaceSize(null));

    final presetBodies = <Map<String, dynamic>>[];
    final foodPosts = <Map<String, dynamic>>[];
    final api = ForgeApiClient(
      baseUrl: 'https://forge.example/api/v1',
      tokenProvider: () async => 'jwt',
      httpClient: MockClient((req) async {
        final path = req.url.path;
        if (req.method == 'GET' && path.endsWith('/learn/food-logs')) {
          if (req.url.queryParameters.containsKey('from')) return _json([]);
          return _json([
            {
              'id': 'breakfast-1',
              'mealType': 'Breakfast',
              'itemName': 'Poha',
              'calories': 250,
              'proteinGrams': 6,
              'carbsGrams': 42,
              'fatsGrams': 7,
              'fiberGrams': 3,
              'quantity': 1,
              'servingLabel': '1 bowl',
              'loggedDate': _dateKey,
              'syncStatus': 'synced',
            },
          ]);
        }
        if (req.method == 'POST' && path.endsWith('/nutrition/meal-presets')) {
          final body = jsonDecode(req.body) as Map<String, dynamic>;
          presetBodies.add(body);
          return _json({
            'id': 'preset-1',
            'name': body['name'],
            'mealType': body['mealType'],
            'items': body['items'],
            'createdAt': '2026-12-08T08:00:00.000Z',
            'updatedAt': '2026-12-08T08:00:00.000Z',
          }, 201);
        }
        if (req.method == 'GET' && path.endsWith('/nutrition/meal-presets')) {
          return _json([]);
        }
        if (req.method == 'POST' && path.endsWith('/learn/food-logs')) {
          final body = jsonDecode(req.body) as Map<String, dynamic>;
          foodPosts.add(body);
          return _json({
            'id': 'server-${foodPosts.length}',
            'clientId': body['clientId'],
            'mealType': body['mealType'],
            'itemName': body['itemName'],
            'calories': body['calories'],
            'loggedDate': body['loggedDate'],
          }, 201);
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
        return _json([]);
      }),
    );
    final vault = _MemoryVault();
    final sync = SyncService(api: api, vault: vault);

    await tester.pumpWidget(
      MaterialApp(
        theme: buildForgeDarkTheme(),
        home: NutritionScreen(
          api: api,
          sync: sync,
          vault: vault,
          initialDate: DateTime(2026, 12, 8),
          session: ForgeSession(
            userId: _userId,
            userName: 'Test Member',
            role: UserRole.client,
          ),
        ),
      ),
    );
    await tester.pump();
    await tester.pumpAndSettle(const Duration(milliseconds: 50));

    final saveMeal = find.byKey(const Key('nutrition-save-meal-Breakfast'));
    await _scrollTo(tester, saveMeal);
    await tester.tap(saveMeal);
    await tester.pump();
    await tester.pumpAndSettle(const Duration(milliseconds: 50));

    final nameField = find.descendant(
      of: find.byType(AlertDialog),
      matching: find.byType(TextField),
    );
    expect(nameField, findsOneWidget);
    await tester.enterText(nameField, 'Office breakfast');
    await tester.tap(find.text('Save meal'));
    await tester.pump();
    await tester.pumpAndSettle(const Duration(milliseconds: 50));

    expect(presetBodies, hasLength(1));
    expect(presetBodies.single['name'], 'Office breakfast');
    expect(presetBodies.single['mealType'], 'Breakfast');
    final items = presetBodies.single['items'] as List<dynamic>;
    expect(items, hasLength(1));
    expect((items.single as Map<String, dynamic>)['itemName'], 'Poha');
    expect((items.single as Map<String, dynamic>)['calories'], 250);

    final presetRow = find.byKey(const Key('nutrition-preset-preset-1'));
    await _scrollTo(tester, presetRow);
    await tester.tap(presetRow);
    await tester.pump();
    await tester.pumpAndSettle(const Duration(milliseconds: 50));

    expect(find.text('Add "Office breakfast"?'), findsOneWidget);
    await tester.tap(find.text('Add to diary'));
    await tester.pump();
    await tester.pumpAndSettle(const Duration(milliseconds: 50));

    expect(foodPosts, hasLength(1));
    expect(foodPosts.single['itemName'], 'Poha');
    expect(foodPosts.single['mealType'], 'Breakfast');
    expect(foodPosts.single['calories'], 250);
    expect(foodPosts.single['loggedDate'], _dateKey);
    expect(tester.takeException(), isNull);
  });

  testWidgets('plan adds its meals to the grocery list, consolidated', (
    tester,
  ) async {
    await tester.binding.setSurfaceSize(const Size(390, 844));
    addTearDown(() => tester.binding.setSurfaceSize(null));

    final api = ForgeApiClient(
      baseUrl: 'https://forge.example/api/v1',
      tokenProvider: () async => 'jwt',
      httpClient: MockClient((req) async {
        final path = req.url.path;
        if (req.method == 'GET' && path.endsWith('/nutrition/foods')) {
          final q = (req.url.queryParameters['q'] ?? '').toLowerCase();
          if (q == 'idli') {
            return _json({
              'items': [
                {
                  'id': 'idli',
                  'name': 'Idli',
                  'caloriesPer100': 128,
                  'proteinPer100': 4,
                  'carbsPer100': 25,
                  'fatsPer100': 1,
                  'servings': [
                    {
                      'id': 'srv-idli',
                      'label': '1 idli',
                      'gramsEquivalent': 150,
                      'isDefault': true,
                    },
                  ],
                },
              ],
              'total': 1,
              'limit': 1,
              'offset': 0,
            });
          }
          return _json({'items': [], 'total': 0, 'limit': 1, 'offset': 0});
        }
        if (req.method == 'GET' && path.endsWith('/nutrition/diet-plans')) {
          return _json({
            'items': [
              {
                'id': 'plan-1',
                'title': 'Tamil Home Deficit',
                'goal': 'Fat loss',
                'dietType': 'Vegetarian',
                'dailyCalories': 1800,
                'proteinGrams': 110,
                'carbsGrams': 210,
                'fatsGrams': 50,
                'summary': 'Idli and sambar portions.',
                'meals': [
                  {
                    'meal': 'Breakfast',
                    'items': ['Idli', 'Sambar'],
                  },
                  {
                    'meal': 'Lunch',
                    'items': ['Idli', 'Kootu'],
                  },
                ],
              },
            ],
            'active': null,
          });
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
        return _json([]);
      }),
    );
    final vault = _MemoryVault();
    final sync = SyncService(api: api, vault: vault);

    await tester.pumpWidget(
      MaterialApp(
        theme: buildForgeDarkTheme(),
        home: NutritionScreen(
          api: api,
          sync: sync,
          vault: vault,
          session: ForgeSession(
            userId: _userId,
            userName: 'Test Member',
            role: UserRole.client,
          ),
        ),
      ),
    );
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 80));
    await tester.pumpAndSettle(const Duration(milliseconds: 50));

    final plansButton = find.text('Diet plans');
    await tester.scrollUntilVisible(
      plansButton,
      250,
      scrollable: find.byType(Scrollable).first,
    );
    await tester.tap(plansButton);
    await tester.pump();
    await tester.pumpAndSettle(const Duration(milliseconds: 50));

    final plan = find.text('Tamil Home Deficit').last;
    await tester.ensureVisible(plan);
    await tester.tap(plan);
    await tester.pump();
    await tester.pumpAndSettle(const Duration(milliseconds: 50));

    final shop = find.text('Add plan to grocery list');
    expect(shop, findsOneWidget);
    await tester.ensureVisible(shop);
    await tester.tap(shop);
    await tester.pumpAndSettle();

    // Idli appears in Breakfast and Lunch at 150 g each: the store must
    // consolidate the two lines into one 300 g line carrying plan provenance.
    final list = GroceryListStore(vault, _userId).load();
    expect(list.items, hasLength(1));
    expect(list.items.single.name, 'Idli');
    expect(list.items.single.quantity, 300);
    expect(list.items.single.unit, 'g');
    expect(list.items.single.planSourceId, 'plan-1');
    expect(list.items.single.planSourceTitle, 'Tamil Home Deficit');

    // The tap lands on the real grocery list screen showing the item.
    expect(find.text('Grocery List'), findsOneWidget);
    expect(find.textContaining('2 could not be matched'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  test('grocery list merges compatible units across recipes and persists',
      () async {
    final vault = _MemoryVault();
    final store = GroceryListStore(vault, _userId);

    await store.addItems([
      _grocery('Rice', 500, 'g', recipeId: 'r1', recipeTitle: 'Lemon Rice'),
    ]);
    await store.addItems([
      _grocery('rice', 0.5, 'kg', recipeId: 'r2', recipeTitle: 'Curd Rice'),
      _grocery('Eggs', 2, 'pcs', recipeId: 'r2', recipeTitle: 'Curd Rice'),
    ]);
    await store.addItems([_grocery('egg', 3, 'pcs', recipeId: 'r3')]);
    await store.addItems([_grocery('Rice', 1, 'pcs', recipeId: 'r4')]);

    final reloaded = GroceryListStore(vault, _userId).load();
    final riceMass = reloaded.items.where(
      (item) => item.name.toLowerCase() == 'rice' && item.unit == 'kg',
    );
    expect(riceMass, hasLength(1));
    expect(riceMass.single.quantity, 1.0);
    expect(riceMass.single.recipeSourceTitle, contains('Lemon Rice'));
    expect(riceMass.single.recipeSourceTitle, contains('Curd Rice'));

    final eggs = reloaded.items.where(
      (item) => item.name.toLowerCase().startsWith('egg'),
    );
    expect(eggs, hasLength(1));
    expect(eggs.single.quantity, 5);
    expect(eggs.single.unit, 'pcs');

    final riceCount = reloaded.items.where(
      (item) => item.name.toLowerCase() == 'rice' && item.unit == 'pcs',
    );
    expect(riceCount, hasLength(1));
    expect(reloaded.items, hasLength(3));
    expect(GroceryListStore(vault, 'another-account').load().items, isEmpty);
    await store.save(reloaded.copyWith(items: [
      for (final item in reloaded.items) item.copyWith(checked: true),
    ]));
    final next = await store.addItems([_grocery('Eggs', 2, 'pcs')]);
    expect(next.items.where((item) => !item.checked).single.quantity, 2);
  });

  test('offline recipe log replays once with the same client id and servings',
      () async {
    final vault = _MemoryVault();
    var attempts = 0;
    String? replayedClientId;
    double? replayedServings;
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
        replayedServings = (body['servings'] as num?)?.toDouble();
        return _json({
          'id': 'server-recipe-log',
          'clientId': body['clientId'],
          'mealType': body['mealType'],
          'itemName': 'Paneer Power Bowl',
          'calories': 400,
          'proteinGrams': 20,
          'carbsGrams': 40,
          'fatsGrams': 15,
          'fiberGrams': 5,
          'quantity': body['servings'],
          'servingLabel': '2 of 4 servings',
          'source': 'CALCULATED_RECIPE',
          'loggedDate': body['loggedDate'],
        }, 201);
      }),
    );
    final sync = SyncService(api: api, vault: vault);

    final optimistic = await sync.logRecipeOfflineFirst(
      userId: _userId,
      loggedDate: _dateKey,
      recipeId: 'recipe-1',
      recipeTitle: 'Paneer Power Bowl',
      servings: 2,
      recipeServings: 4,
      mealType: 'Lunch',
      calories: 400,
      proteinGrams: 20,
      carbsGrams: 40,
      fatsGrams: 15,
      fiberGrams: 5,
      notes: 'Recipe: Paneer Power Bowl - 2 of 4 servings',
    );

    expect(optimistic['syncStatus'], 'pending');
    expect(vault.loadFoodLogs(_userId, _dateKey), hasLength(1));
    final outbox = vault.loadOutbox(_userId);
    expect(outbox, hasLength(1));
    expect(outbox.single['action'], 'LOG_RECIPE');
    expect((outbox.single['payload'] as Map)['recipeId'], 'recipe-1');
    expect((outbox.single['payload'] as Map)['servings'], 2.0);

    final result = await sync.syncPending(_userId);
    expect(result.syncedCount, 1);
    expect(result.pendingCount, 0);
    expect(attempts, 2);
    expect(replayedClientId, optimistic['clientId']);
    expect(replayedServings, 2.0);

    final rows = vault.loadFoodLogs(_userId, _dateKey);
    expect(rows, hasLength(1));
    expect(rows.single['syncStatus'], 'synced');
    expect(rows.single['id'], 'server-recipe-log');
    expect(vault.loadOutbox(_userId), isEmpty);
  });

  test('rejected recipe log rolls the optimistic diary row back', () async {
    final vault = _MemoryVault();
    final api = ForgeApiClient(
      baseUrl: 'https://forge.example/api/v1',
      tokenProvider: () async => 'jwt',
      httpClient: MockClient((req) async {
        return _json({'message': 'Recipe is not available'}, 400);
      }),
    );
    final sync = SyncService(api: api, vault: vault);

    await expectLater(
      sync.logRecipeOfflineFirst(
        userId: _userId,
        loggedDate: _dateKey,
        recipeId: 'recipe-404',
        recipeTitle: 'Missing Bowl',
        servings: 1,
        recipeServings: 2,
        mealType: 'Lunch',
        calories: 300,
        proteinGrams: 10,
        carbsGrams: 30,
        fatsGrams: 8,
      ),
      throwsA(isA<ApiException>()),
    );

    expect(vault.loadFoodLogs(_userId, _dateKey), isEmpty);
    expect(vault.loadOutbox(_userId), isEmpty);
  });
}

/// In-memory vault so widget/unit tests never touch Hive's real file I/O.
class _MemoryVault extends OfflineVault {
  _MemoryVault() : super(tokenStore: SecureTokenStore(InMemorySecretDriver()));

  final Map<String, List<Map<String, dynamic>>> _food = {};
  final Map<String, List<Map<String, dynamic>>> _outbox = {};
  final Map<String, Map<String, dynamic>> _json = {};

  String _foodKey(String userId, String date) => '$userId|$date';

  @override
  bool get isOpen => true;

  @override
  List<Map<String, dynamic>> loadFoodLogs(String userId, String loggedDate) {
    return (_food[_foodKey(userId, loggedDate)] ?? const [])
        .map((row) => Map<String, dynamic>.from(row))
        .toList(growable: true);
  }

  @override
  Future<void> saveFoodLogs(
    String userId,
    String loggedDate,
    List<Map<String, dynamic>> logs,
  ) async {
    _food[_foodKey(userId, loggedDate)] = logs
        .map((row) => Map<String, dynamic>.from(row))
        .toList(growable: false);
  }

  @override
  List<Map<String, dynamic>> loadOutbox(String userId) {
    return (_outbox[userId] ?? const [])
        .map((row) => Map<String, dynamic>.from(row))
        .toList(growable: true);
  }

  @override
  Future<void> saveOutbox(
    String userId,
    List<Map<String, dynamic>> items,
  ) async {
    _outbox[userId] = items
        .map((row) => Map<String, dynamic>.from(row))
        .toList(growable: false);
  }

  @override
  Map<String, dynamic>? loadJsonMap(String key) {
    final value = _json[key];
    return value == null ? null : Map<String, dynamic>.from(value);
  }

  @override
  Future<void> saveJsonMap(String key, Map<String, dynamic> value) async {
    _json[key] = Map<String, dynamic>.from(value);
  }
}
