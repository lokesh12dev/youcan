import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:forge_app/core/storage/offline_vault.dart';
import 'package:forge_app/core/storage/secure_token_store.dart';
import 'package:forge_app/core/storage/sync_service.dart';
import 'package:forge_app/models/user_role.dart';
import 'package:forge_app/screens/learn/learn_tab.dart';
import 'package:forge_app/theme/forge_theme.dart';
import 'package:forge_app/visual/screens/nutrition_screen.dart';
import 'package:forge_app/services/api_client.dart';
import 'package:hive_ce/hive.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

void main() {
  test('OfflineVault persists article bookmarks per user across cold restart', () async {
    final dir = Directory.systemTemp.createTempSync('forge-learn-bookmarks');
    addTearDown(() async {
      await Hive.close();
      if (dir.existsSync()) dir.deleteSync(recursive: true);
    });

    final driver = InMemorySecretDriver();
    final v1 = OfflineVault(tokenStore: SecureTokenStore(driver));
    await v1.initialize(storagePath: dir.path);
    await v1.saveArticleBookmarks('user-1', {'protein-timing', 'progressive-overload'});
    await v1.close();

    final v2 = OfflineVault(tokenStore: SecureTokenStore(driver));
    await v2.initialize(storagePath: dir.path);
    expect(v2.loadArticleBookmarks('user-1'), {'protein-timing', 'progressive-overload'});
    expect(v2.loadArticleBookmarks('user-2'), isEmpty);
    await v2.close();
  });

  testWidgets('LearnTab hydrates calculator from session and saves nutrition targets', (tester) async {
    await tester.binding.setSurfaceSize(const Size(390, 844));
    addTearDown(() => tester.binding.setSurfaceSize(null));

    final vault = OfflineVault(tokenStore: SecureTokenStore(InMemorySecretDriver()));
    Map<String, dynamic>? savedTargets;
    Map<String, dynamic>? updatedProfile;

    final api = ForgeApiClient(
      baseUrl: 'https://forge.example/api/v1',
      tokenProvider: () async => 'jwt',
      httpClient: MockClient((req) async {
        if (req.method == 'PATCH' && req.url.path.endsWith('/auth/me')) {
          updatedProfile = jsonDecode(req.body) as Map<String, dynamic>;
          return http.Response('{}', 200);
        }
        if (req.method == 'PUT' && req.url.path.endsWith('/learn/nutrition-targets')) {
          savedTargets = jsonDecode(req.body) as Map<String, dynamic>;
          return http.Response(jsonEncode(savedTargets), 200);
        }
        if (req.url.path.endsWith('/learn/articles')) {
          return http.Response(
            jsonEncode([
              {
                'id': 'a1',
                'slug': 'hypertrophy-basics',
                'title': 'Hypertrophy Volume Basics',
                'category': 'Training',
                'readMinutes': 4,
                'summary': 'How weekly hard sets drive growth.',
              },
            ]),
            200,
          );
        }
        return http.Response('[]', 200);
      }),
    );
    final sync = SyncService(api: api, vault: vault);
    final session = ForgeSession(
      userId: 'u-calc',
      userName: 'Priya',
      role: UserRole.client,
      heightCm: 168,
      weightKg: 62,
      onboardingGoal: 'FAT_LOSS',
    );

    await tester.pumpWidget(
      MaterialApp(
        theme: buildForgeDarkTheme(),
        home: Scaffold(
          body: LearnTab(api: api, sync: sync, session: session),
        ),
      ),
    );
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 50));

    // Articles search
    await tester.tap(find.text('Articles'));
    await tester.pump();
    expect(find.text('Hypertrophy Volume Basics'), findsOneWidget);
    await tester.enterText(find.byKey(const Key('learn-article-search')), 'Volume');
    await tester.pump();
    expect(find.text('Hypertrophy Volume Basics'), findsOneWidget);

    // Calculators Tools tab uses real profile 62kg / 168cm
    await tester.scrollUntilVisible(
      find.text('Tools'),
      120,
      scrollable: find.byType(Scrollable).first,
    );
    await tester.tap(find.text('Tools'));
    await tester.pump();
    expect(find.textContaining('Weight: 62 kg · Height: 168 cm'), findsOneWidget);

    await tester.drag(
      find.textContaining('Body & Calorie'),
      const Offset(0, -500),
    );
    await tester.pump();
    await tester.ensureVisible(find.byKey(const Key('learn-apply-targets-btn')));
    await tester.pump();
    await tester.tap(find.byKey(const Key('learn-apply-targets-btn')));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 50));

    expect(updatedProfile?['weightKg'], 62.0);
    expect(updatedProfile?['heightCm'], 168.0);
    expect(savedTargets?['source'], 'CALCULATOR');
    expect(tester.takeException(), isNull);
  });

  testWidgets('Nutrition capture keeps missing macros blank and saves a reviewed estimate', (tester) async {
    await tester.binding.setSurfaceSize(const Size(390, 844));
    addTearDown(() => tester.binding.setSurfaceSize(null));

    Map<String, dynamic>? logged;
    Map<String, dynamic>? estimateRequest;
    final api = ForgeApiClient(
      baseUrl: 'https://forge.example/api/v1',
      tokenProvider: () async => 'jwt',
      httpClient: MockClient((req) async {
        if (req.url.path.endsWith('/learn/nutrition-targets')) {
          return http.Response(jsonEncode({'dailyCalories': 2100}), 200);
        }
        if (req.url.path.endsWith('/learn/scan/barcode/89012345')) {
          return http.Response(
            jsonEncode({
              'found': true,
              'itemName': 'Masala Oats',
              'servingDescription': '100 g',
              'calories': 370,
              'carbsGrams': 62,
            }),
            200,
          );
        }
        if (req.url.path.endsWith('/learn/scan/text')) {
          estimateRequest = jsonDecode(req.body) as Map<String, dynamic>;
          return http.Response(jsonEncode({
            'itemName': 'Idli and sambar',
            'servingDescription': '2 idlis and 1 cup sambar',
            'calories': 270,
            'proteinGrams': 10,
            'carbsGrams': 45,
            'fatsGrams': 5,
            'confidence': 'MEDIUM',
            'requiresUserConfirmation': true,
          }), 201);
        }
        if (req.method == 'POST' && req.url.path.endsWith('/learn/food-logs')) {
          logged = jsonDecode(req.body) as Map<String, dynamic>;
          return http.Response(jsonEncode({...?logged, 'id': 'f-1'}), 201);
        }
        return http.Response('[]', 200);
      }),
    );

    await tester.pumpWidget(
      MaterialApp(
        theme: buildForgeDarkTheme(),
        home: NutritionScreen(api: api),
      ),
    );
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 50));

    await tester.tap(find.byType(FloatingActionButton));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 350));

    Future<void> tapVisible(Finder finder) async {
      await tester.ensureVisible(finder);
      await tester.pumpAndSettle();
      await tester.tap(finder);
      await tester.pumpAndSettle();
    }

    Finder field(String label) => find.byWidgetPredicate(
      (widget) => widget is TextField && widget.decoration?.labelText == label,
    );

    await tapVisible(find.text('Manual entry'));
    await tester.ensureVisible(field('Barcode (optional)'));
    await tester.enterText(field('Barcode (optional)'), '89012345');
    await tapVisible(find.text('Lookup'));
    expect(find.text('Source: Open Food Facts'), findsOneWidget);
    expect(tester.widget<TextField>(field('Protein g')).controller?.text, '');
    await tapVisible(find.text('Save entry'));
    expect(find.textContaining('missing values are zero'), findsOneWidget);
    expect(logged, isNull);

    await tapVisible(find.text('Describe meal'));
    await tester.enterText(
      find.byKey(const Key('nutrition-meal-description')),
      '2 idli and 1 cup sambar',
    );
    await tapVisible(find.text('Get estimate'));
    expect(estimateRequest?['description'], '2 idli and 1 cup sambar');
    expect(find.text('Source: AI estimate — verify'), findsOneWidget);
    expect(logged, isNull);

    await tester.ensureVisible(field('Calories'));
    await tester.enterText(field('Calories'), '290');
    await tapVisible(find.text('Save entry'));
    expect(logged?['itemName'], 'Idli and sambar');
    expect(logged?['calories'], 290);
    expect(logged?['source'], 'AI_ESTIMATED');
    expect(logged?['servingLabel'], '2 idlis and 1 cup sambar');
    expect(tester.takeException(), isNull);
  });
}
