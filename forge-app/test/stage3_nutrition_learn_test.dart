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

  testWidgets('NutritionScreen supports Indian IFCT presets and barcode lookup', (tester) async {
    await tester.binding.setSurfaceSize(const Size(390, 844));
    addTearDown(() => tester.binding.setSurfaceSize(null));

    Map<String, dynamic>? logged;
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
              'itemName': 'Masala Oats',
              'calories': 280,
              'proteinGrams': 9,
              'carbsGrams': 44,
              'fatsGrams': 6,
            }),
            200,
          );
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

    await tester.tap(find.byKey(const Key('nutrition-preset-0')));
    await tester.pump();
    expect(find.textContaining('Source: IFCT India'), findsOneWidget);

    await tester.tap(find.text('Save entry'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 100));

    expect(logged?['itemName'], '3 Idli + Sambar');
    expect(logged?['calories'], 260);
    expect(tester.takeException(), isNull);
  });
}
