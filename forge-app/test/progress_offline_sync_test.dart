import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:forge_app/core/storage/offline_vault.dart';
import 'package:forge_app/core/storage/secure_token_store.dart';
import 'package:forge_app/core/storage/sync_service.dart';
import 'package:forge_app/services/api_client.dart';
import 'package:hive_ce/hive.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

void main() {
  const userId = 'user-progress';
  const metricKeys = [
    'weightKg',
    'bodyFatPct',
    'chestCm',
    'waistCm',
    'hipsCm',
    'armCm',
    'thighCm',
  ];

  late Directory tempDir;
  late OfflineVault vault;

  setUp(() async {
    tempDir = Directory.systemTemp.createTempSync('forge-progress-sync');
    vault = OfflineVault(tokenStore: SecureTokenStore(InMemorySecretDriver()));
    await vault.initialize(storagePath: tempDir.path);
  });

  tearDown(() async {
    await vault.close();
    await Hive.close();
    try {
      if (tempDir.existsSync()) tempDir.deleteSync(recursive: true);
    } catch (_) {}
  });

  test(
    'offline measurement write and metric clear replay exactly once',
    () async {
      var online = false;
      final server = <String, Map<String, dynamic>>{};
      final upsertBodies = <Map<String, dynamic>>[];

      final api = ForgeApiClient(
        baseUrl: 'https://forge.example/api/v1',
        tokenProvider: () async => 'tok',
        httpClient: MockClient((request) async {
          if (!online) throw const SocketException('Offline');
          final path = request.url.path;
          if (path == '/api/v1/progress/measurements' &&
              request.method == 'POST') {
            final body = jsonDecode(request.body) as Map<String, dynamic>;
            upsertBodies.add(body);
            Map<String, dynamic>? existing;
            for (final row in server.values) {
              if (row['measuredOn'] == body['measuredOn']) existing = row;
            }
            final row = Map<String, dynamic>.from(
              existing ??
                  {
                    'id': 'srv-${server.length + 1}',
                    'measuredOn': body['measuredOn'],
                  },
            );
            for (final key in metricKeys) {
              if (body.containsKey(key)) row[key] = body[key];
            }
            server[row['id'].toString()] = row;
            return http.Response(jsonEncode(row), 201);
          }
          if (path == '/api/v1/progress/measurements') {
            final rows = server.values.toList()
              ..sort(
                (a, b) => (b['measuredOn'] ?? '').toString().compareTo(
                  (a['measuredOn'] ?? '').toString(),
                ),
              );
            return http.Response(jsonEncode(rows), 200);
          }
          return http.Response('{}', 200);
        }),
      );
      final sync = SyncService(api: api, vault: vault);

      await sync.saveBodyMeasurementOfflineFirst(
        userId: userId,
        payload: {'measuredOn': '2026-12-01', 'weightKg': 77.5},
      );
      expect(vault.loadOutbox(userId).single['action'], 'UPSERT_MEASUREMENT');

      final offlineRefresh = await sync.refreshBodyMeasurements(userId);
      expect(offlineRefresh.error, isNotNull);
      expect(offlineRefresh.pendingCount, 1);
      expect(offlineRefresh.measurements.single['weightKg'], 77.5);

      online = true;
      final replayed = await sync.refreshBodyMeasurements(userId);
      expect(replayed.pendingCount, 0);
      expect(upsertBodies, hasLength(1));
      expect(upsertBodies.single['weightKg'], 77.5);
      expect(upsertBodies.single.containsKey('syncStatus'), isFalse);
      expect(replayed.measurements.single['id'], 'srv-1');

      // Clearing a metric offline must survive replay as an explicit null.
      online = false;
      await sync.saveBodyMeasurementOfflineFirst(
        userId: userId,
        payload: {'id': 'srv-1', 'measuredOn': '2026-12-01', 'weightKg': null},
      );
      expect(
        sync.loadCachedBodyMeasurements(userId).single['weightKg'],
        isNull,
      );
      expect(vault.loadOutbox(userId), hasLength(1));

      online = true;
      final cleared = await sync.refreshBodyMeasurements(userId);
      expect(cleared.pendingCount, 0);
      expect(upsertBodies, hasLength(2));
      expect(upsertBodies.last.containsKey('weightKg'), isTrue);
      expect(upsertBodies.last['weightKg'], isNull);
      expect(cleared.measurements.single['weightKg'], isNull);
      expect(cleared.measurements.single['syncStatus'], 'synced');

      // Nothing is replayed a second time.
      await sync.refreshBodyMeasurements(userId);
      expect(upsertBodies, hasLength(2));
    },
  );

  test(
    'offline delete replays and a missing server row settles as deleted',
    () async {
      var online = true;
      final server = <String, Map<String, dynamic>>{
        'srv-1': {'id': 'srv-1', 'measuredOn': '2026-12-01', 'weightKg': 77.5},
        'srv-2': {'id': 'srv-2', 'measuredOn': '2026-11-01', 'weightKg': 78.5},
      };
      final deletePaths = <String>[];

      final api = ForgeApiClient(
        baseUrl: 'https://forge.example/api/v1',
        tokenProvider: () async => 'tok',
        httpClient: MockClient((request) async {
          if (!online) throw const SocketException('Offline');
          final path = request.url.path;
          if (request.method == 'DELETE' &&
              path.startsWith('/api/v1/progress/measurements/')) {
            deletePaths.add(path);
            final id = path.split('/').last;
            if (server.remove(id) == null) {
              return http.Response('{"message":"Measurement not found."}', 404);
            }
            return http.Response('{"deleted":true}', 200);
          }
          if (path == '/api/v1/progress/measurements') {
            return http.Response(jsonEncode(server.values.toList()), 200);
          }
          return http.Response('{}', 200);
        }),
      );
      final sync = SyncService(api: api, vault: vault);
      await vault.saveBodyMeasurements(userId, [
        {...server['srv-1']!, 'syncStatus': 'synced'},
        {...server['srv-2']!, 'syncStatus': 'synced'},
      ]);

      online = false;
      await sync.deleteBodyMeasurementOfflineFirst(userId, server['srv-1']!);
      expect(sync.loadCachedBodyMeasurements(userId), hasLength(1));
      expect(vault.loadOutbox(userId).single['action'], 'DELETE_MEASUREMENT');

      online = true;
      final replayed = await sync.refreshBodyMeasurements(userId);
      expect(replayed.pendingCount, 0);
      expect(deletePaths, ['/api/v1/progress/measurements/srv-1']);
      expect(replayed.measurements.single['id'], 'srv-2');

      // A row already removed elsewhere: the 404 is treated as done, not stuck.
      online = false;
      await vault.saveBodyMeasurements(userId, [
        ...sync.loadCachedBodyMeasurements(userId),
        {
          'id': 'srv-gone',
          'measuredOn': '2026-10-01',
          'weightKg': 79,
          'syncStatus': 'synced',
        },
      ]);
      await sync.deleteBodyMeasurementOfflineFirst(userId, {
        'id': 'srv-gone',
        'measuredOn': '2026-10-01',
      });
      online = true;
      final settled = await sync.refreshBodyMeasurements(userId);
      expect(settled.pendingCount, 0);
      expect(settled.error, isNull);
      expect(deletePaths.last, '/api/v1/progress/measurements/srv-gone');
    },
  );

  test(
    'a rejected delete restores the cached reading and pending edit',
    () async {
      final api = ForgeApiClient(
        baseUrl: 'https://forge.example/api/v1',
        tokenProvider: () async => 'tok',
        httpClient: MockClient(
          (request) async => http.Response('{"message":"Server error"}', 500),
        ),
      );
      final sync = SyncService(api: api, vault: vault);
      await vault.saveBodyMeasurements(userId, [
        {'id': 'srv-busy', 'measuredOn': '2026-12-01', 'weightKg': 77.5},
      ]);

      await expectLater(
        sync.deleteBodyMeasurementOfflineFirst(userId, {
          'id': 'srv-busy',
          'measuredOn': '2026-12-01',
        }),
        throwsA(isA<ApiException>()),
      );

      expect(sync.loadCachedBodyMeasurements(userId), hasLength(1));
      expect(vault.loadOutbox(userId), isEmpty);
    },
  );
}
