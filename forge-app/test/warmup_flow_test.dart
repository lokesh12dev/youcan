import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:forge_app/core/storage/offline_vault.dart';
import 'package:forge_app/core/storage/secure_token_store.dart';
import 'package:forge_app/models/user_role.dart';
import 'package:forge_app/screens/workouts/warmup_flow_screen.dart';
import 'package:forge_app/services/api_client.dart';
import 'package:forge_app/theme/forge_theme.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

void main() {
  late Directory tempDir;
  late OfflineVault vault;

  setUp(() async {
    tempDir = Directory.systemTemp.createTempSync('forge-warmup-iso');
    vault = OfflineVault(tokenStore: SecureTokenStore(InMemorySecretDriver()));
    await vault.initialize(storagePath: tempDir.path);
  });

  tearDown(() async {
    await vault.close();
    try {
      if (tempDir.existsSync()) tempDir.deleteSync(recursive: true);
    } catch (_) {}
  });

  testWidgets('WarmupFlowScreen renders builder with empty state for all types', (tester) async {
    for (final type in WarmupFlowType.values) {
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
          home: WarmupFlowScreen(
            api: api,
            type: type,
            session: ForgeSession(
              userId: 'user-1',
              userName: 'Athlete',
              role: UserRole.client,
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();

      final label = switch (type) {
        WarmupFlowType.warmup => 'Warm-up',
        WarmupFlowType.mobility => 'Mobility',
        WarmupFlowType.recovery => 'Recovery',
      };
      expect(find.text('$label Flow'), findsOneWidget);
      expect(find.text('No exercises in your $label flow'), findsOneWidget);
      expect(find.byIcon(Icons.add), findsAtLeast(1));
    }
  });

  testWidgets('WarmupFlowScreen shows pre-loaded exercises in builder', (tester) async {
    final api = ForgeApiClient(
      baseUrl: 'https://forge.example/api/v1',
      tokenProvider: () async => 'tok',
      httpClient: MockClient((request) async {
        if (request.url.path == '/api/v1/exercises' && request.url.queryParameters['section'] == '08 Mobility') {
          return http.Response(
            jsonEncode([
              {'id': 'ex-1', 'name': 'Cat Cow', 'videoUrl': '', 'analysis': 'Neutral spine'},
              {'id': 'ex-2', 'name': 'Bird Dog', 'videoUrl': '', 'analysis': 'Stable core'},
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
        home: WarmupFlowScreen(
          api: api,
          type: WarmupFlowType.warmup,
          session: ForgeSession(
            userId: 'user-1',
            userName: 'Athlete',
            role: UserRole.client,
          ),
        ),
      ),
    );
    // Wait for default flow to load
    await tester.pump(const Duration(milliseconds: 500));
    await tester.pumpAndSettle();

    // Should have loaded default exercises
    expect(find.byType(WarmupFlowScreen), findsOneWidget);
    // Builder should show exercise count
    expect(find.textContaining('exercise'), findsAtLeast(1));
    expect(find.textContaining('total hold'), findsAtLeast(1));
  });
}
