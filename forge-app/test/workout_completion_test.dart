import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:forge_app/core/storage/offline_vault.dart';
import 'package:forge_app/core/storage/secure_token_store.dart';
import 'package:forge_app/core/storage/sync_service.dart';
import 'package:forge_app/models/user_role.dart';
import 'package:forge_app/models/workout_models.dart';
import 'package:forge_app/screens/workouts/workout_session_screen.dart';
import 'package:forge_app/services/api_client.dart';
import 'package:forge_app/theme/forge_theme.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

void main() {
  testWidgets('finish shows breakdown and avg RPE; share sends WORKOUT_CARD to coach', (tester) async {
    await tester.binding.setSurfaceSize(const Size(390, 844));
    addTearDown(() => tester.binding.setSurfaceSize(null));

    final sentBodies = <Map<String, dynamic>>[];
    final vault = OfflineVault(tokenStore: SecureTokenStore(InMemorySecretDriver()));
    final api = ForgeApiClient(
      baseUrl: 'https://forge.example/api/v1',
      tokenProvider: () async => 'jwt',
      httpClient: MockClient((req) async {
        if (req.url.path.endsWith('/space/member/coaches')) {
          return http.Response(
            jsonEncode([
              {'trainerId': 'coach-1', 'trainerName': 'Alex', 'gymId': 'g1'},
            ]),
            200,
            headers: {'content-type': 'application/json'},
          );
        }
        if (req.url.path.endsWith('/workouts/sessions') && req.method == 'POST') {
          // Echo like the real backend, which returns computed totals.
          final payload = jsonDecode(req.body) as Map<String, dynamic>;
          payload['totalWorkingSets'] = 2;
          payload['syncStatus'] = 'synced';
          return http.Response(jsonEncode(payload), 200,
              headers: {'content-type': 'application/json'});
        }
        if (req.url.path.endsWith('/space/messages') && req.method == 'POST') {
          sentBodies.add(jsonDecode(req.body) as Map<String, dynamic>);
          return http.Response(jsonEncode({'id': 'msg-1'}), 200,
              headers: {'content-type': 'application/json'});
        }
        return http.Response('[]', 200, headers: {'content-type': 'application/json'});
      }),
    );
    final sync = SyncService(api: api, vault: vault);
    final session = ForgeSession(
      userId: 'u1',
      userName: 'Tester',
      role: UserRole.client,
      preferredUnits: 'METRIC',
    );
    final initial = WorkoutSessionRecord(
      id: 'w-live',
      clientId: 'w-live',
      title: 'Push Day',
      category: WorkoutCategory.push,
      status: WorkoutStatus.inProgress,
      workoutDate: '2026-12-09',
      startedAt: DateTime.now(),
      durationSeconds: 0,
      estimatedCaloriesBurned: 0,
      totalWorkingSets: 0,
      totalVolumeKg: 0,
      exercises: [
        WorkoutExerciseItem(
          exerciseName: 'Barbell Bench Press',
          sets: [
            WorkoutSetItem(
                setNumber: 1, weightKg: 60, reps: 8, rpe: 8, completed: true),
            WorkoutSetItem(
                setNumber: 2, weightKg: 60, reps: 8, rpe: 9, completed: true),
          ],
        ),
      ],
    );

    await tester.pumpWidget(
      MaterialApp(
        theme: buildForgeDarkTheme(),
        home: WorkoutSessionScreen(
          session: session,
          api: api,
          vault: vault,
          sync: sync,
          historicalSessions: const [],
          initialWorkout: initial,
        ),
      ),
    );
    await tester.pump();

    await tester.tap(find.byKey(const Key('workout-finish-btn')));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 500));
    await tester.pump(const Duration(milliseconds: 500));

    expect(find.text('Workout Saved!'), findsOneWidget);
    expect(find.textContaining('Avg RPE: 8.5'), findsOneWidget);
    expect(find.textContaining('Barbell Bench Press — 2 sets · 960 kg'), findsOneWidget);
    expect(find.byKey(const Key('workout-share-coach-btn')), findsOneWidget);

    await tester.tap(find.byKey(const Key('workout-share-coach-btn')));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 500));

    expect(sentBodies, hasLength(1));
    expect(sentBodies.single['receiverId'], 'coach-1');
    expect(sentBodies.single['type'], 'WORKOUT_CARD');
    expect(sentBodies.single['body'], contains('Completed workout: Push Day'));
    final metadata = jsonDecode(sentBodies.single['metadataJson'] as String) as Map<String, dynamic>;
    expect(metadata['exercises'], ['Barbell Bench Press']);
    expect(metadata['workingSets'], 2);

    expect(find.textContaining('Shared with Alex'), findsOneWidget);
    expect(tester.takeException(), isNull);

    await tester.pumpWidget(const SizedBox.shrink());
    await tester.pump();
  });
}
