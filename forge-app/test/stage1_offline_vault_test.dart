import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:forge_app/core/storage/offline_vault.dart';
import 'package:forge_app/core/storage/secure_token_store.dart';
import 'package:forge_app/core/storage/sync_service.dart';
import 'package:forge_app/models/user_role.dart';
import 'package:forge_app/services/api_client.dart';
import 'package:hive_ce/hive.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

void main() {
  group('Stage 1 SecureTokenStore & encrypted OfflineVault', () {
    test('persists session, food logs & AES key across vault close and reopen', () async {
      final dir = Directory.systemTemp.createTempSync('forge-vault-persist');
      addTearDown(() async {
        await Hive.close();
        if (dir.existsSync()) dir.deleteSync(recursive: true);
      });

      final driver = InMemorySecretDriver();
      final tokenStore = SecureTokenStore(driver);
      await tokenStore.saveAccessToken('jwt-token-alpha');
      final keyFirst = await tokenStore.getOrCreateVaultKey();
      expect(keyFirst.length, 32);

      final vault1 = OfflineVault(tokenStore: tokenStore);
      await vault1.initialize(storagePath: dir.path);
      final sessionA = ForgeSession(
        userId: 'user-a',
        userName: 'Arjun',
        role: UserRole.client,
        email: 'arjun@forge.fit',
        hidePhoneNumber: false,
      );
      await vault1.saveSession(sessionA);
      await vault1.saveFoodLogs('user-a', '2026-12-02', [
        {
          'id': 'local-1',
          'clientId': 'local-1',
          'mealType': 'Breakfast',
          'itemName': 'Masala Oats',
          'calories': 320,
          'syncStatus': 'pending',
        },
      ]);
      await vault1.close();

      // Reopen in fresh vault instance using same persisted driver/key
      final tokenStoreReopened = SecureTokenStore(driver);
      expect(await tokenStoreReopened.readAccessToken(), 'jwt-token-alpha');
      expect(await tokenStoreReopened.getOrCreateVaultKey(), keyFirst);

      final vault2 = OfflineVault(tokenStore: tokenStoreReopened);
      await vault2.initialize(storagePath: dir.path);
      final loadedSession = vault2.loadSession();
      expect(loadedSession, isNotNull);
      expect(loadedSession!.userId, 'user-a');
      expect(loadedSession.userName, 'Arjun');
      expect(loadedSession.hidePhoneNumber, isFalse);

      final logsA = vault2.loadFoodLogs('user-a', '2026-12-02');
      expect(logsA.length, 1);
      expect(logsA.first['itemName'], 'Masala Oats');

      // Cross-user isolation: user-b sees zero food logs
      expect(vault2.loadFoodLogs('user-b', '2026-12-02'), isEmpty);

      // Wipe user-a clears user-a logs/session/outbox
      await vault2.saveFoodLogs('user-b', '2026-12-02', [
        {'id': 'b-1', 'itemName': 'Idli', 'calories': 200},
      ]);
      await vault2.wipeUserData('user-a');
      expect(vault2.loadSession(), isNull);
      expect(vault2.loadFoodLogs('user-a', '2026-12-02'), isEmpty);
      expect(vault2.loadFoodLogs('user-b', '2026-12-02').length, 1);

      await vault2.close();
    });

    test('SyncService logs offline, replays idempotently online, and cancels deleted drafts', () async {
      final dir = Directory.systemTemp.createTempSync('forge-sync-test');
      addTearDown(() async {
        await Hive.close();
        if (dir.existsSync()) dir.deleteSync(recursive: true);
      });

      final tokenStore = SecureTokenStore(InMemorySecretDriver());
      final vault = OfflineVault(tokenStore: tokenStore);
      await vault.initialize(storagePath: dir.path);

      var online = false;
      final serverRows = <Map<String, dynamic>>[];

      final api = ForgeApiClient(
        baseUrl: 'https://forge.example/api/v1',
        tokenProvider: () async => 'jwt-token-a',
        httpClient: MockClient((request) async {
          if (!online) {
            throw const SocketException('Offline');
          }
          expect(request.headers['Authorization'], 'Bearer jwt-token-a');
          if (request.method == 'POST' && request.url.path == '/api/v1/learn/food-logs') {
            final body = jsonDecode(request.body) as Map<String, dynamic>;
            final clientId = body['clientId'] as String?;
            final idx = serverRows.indexWhere((r) => r['clientId'] == clientId);
            final saved = <String, dynamic>{
              'id': 'srv-${clientId ?? 'new'}',
              'clientId': clientId,
              'mealType': body['mealType'],
              'itemName': body['itemName'],
              'calories': body['calories'],
              'proteinGrams': body['proteinGrams'],
              'carbsGrams': body['carbsGrams'],
              'fatsGrams': body['fatsGrams'],
              'loggedDate': body['loggedDate'],
            };
            if (idx >= 0) {
              serverRows[idx] = saved;
            } else {
              serverRows.add(saved);
            }
            return http.Response(jsonEncode(saved), 201);
          }
          if (request.method == 'GET' && request.url.path == '/api/v1/learn/food-logs') {
            return http.Response(jsonEncode(serverRows), 200);
          }
          if (request.method == 'DELETE' &&
              request.url.path.startsWith('/api/v1/learn/food-logs/')) {
            final id = request.url.pathSegments.last;
            serverRows.removeWhere((r) => r['id'] == id);
            return http.Response(jsonEncode({'deleted': true, 'id': id}), 200);
          }
          return http.Response('{}', 404);
        }),
      );

      final sync = SyncService(api: api, vault: vault);
      const userId = 'user-a';
      const today = '2026-12-02';

      // 1. Add two items while offline
      final offlineDraft = await sync.logFoodOfflineFirst(
        userId: userId,
        loggedDate: today,
        mealType: 'Breakfast',
        itemName: 'Offline Oats',
        calories: 310,
      );
      final offlineDraftToKeep = await sync.logFoodOfflineFirst(
        userId: userId,
        loggedDate: today,
        mealType: 'Lunch',
        itemName: 'Offline Paneer Bowl',
        calories: 540,
      );
      expect(offlineDraft['syncStatus'], 'pending');
      expect(vault.loadOutbox(userId).length, 2);

      // 2. Delete the first unsynced draft locally -> cancels its ADD_FOOD outbox item
      await sync.deleteFoodOfflineFirst(
        userId: userId,
        loggedDate: today,
        entry: offlineDraft,
      );
      expect(vault.loadOutbox(userId).length, 1);
      expect(vault.loadFoodLogs(userId, today).length, 1);

      // 3. Come back online and refresh -> replays outbox cleanly and syncs
      online = true;
      final refreshed = await sync.refreshFoodLogs(userId, today);
      expect(refreshed.error, isNull);
      expect(refreshed.pendingCount, 0);
      expect(refreshed.logs.length, 1);
      expect(refreshed.logs.first['itemName'], offlineDraftToKeep['itemName']);
      expect(refreshed.logs.first['syncStatus'], 'synced');
      expect(vault.loadOutbox(userId), isEmpty);

      // 4. Go offline again, delete synced server row, then come online & sync
      online = false;
      await sync.deleteFoodOfflineFirst(
        userId: userId,
        loggedDate: today,
        entry: refreshed.logs.first,
      );
      expect(vault.loadOutbox(userId).length, 1);
      expect(vault.loadOutbox(userId).first['action'], 'DELETE_FOOD');

      online = true;
      final afterDeleteSync = await sync.refreshFoodLogs(userId, today);
      expect(afterDeleteSync.pendingCount, 0);
      expect(afterDeleteSync.logs, isEmpty);
      expect(serverRows, isEmpty);

      await vault.close();
    });

    test('refreshFoodLogs surfaces UnauthorizedException on HTTP 401', () async {
      final dir = Directory.systemTemp.createTempSync('forge-401-test');
      addTearDown(() async {
        await Hive.close();
        if (dir.existsSync()) dir.deleteSync(recursive: true);
      });

      final tokenStore = SecureTokenStore(InMemorySecretDriver());
      final vault = OfflineVault(tokenStore: tokenStore);
      await vault.initialize(storagePath: dir.path);

      var unauthorizedCallbackCount = 0;
      final api = ForgeApiClient(
        baseUrl: 'https://forge.example/api/v1',
        tokenProvider: () async => 'expired-jwt',
        onUnauthorized: () async => unauthorizedCallbackCount++,
        httpClient: MockClient(
          (_) async => http.Response('{"message":"Invalid token"}', 401),
        ),
      );
      final sync = SyncService(api: api, vault: vault);

      await expectLater(
        sync.refreshFoodLogs('user-a', '2026-12-02'),
        throwsA(isA<UnauthorizedException>()),
      );
      expect(unauthorizedCallbackCount, 1);
      await vault.close();
    });
  });
}
