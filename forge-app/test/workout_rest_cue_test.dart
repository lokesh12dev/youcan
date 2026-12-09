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
  Future<void> pumpSession(WidgetTester tester) async {
    await tester.binding.setSurfaceSize(const Size(390, 844));
    addTearDown(() => tester.binding.setSurfaceSize(null));

    final vault = OfflineVault(tokenStore: SecureTokenStore(InMemorySecretDriver()));
    final api = ForgeApiClient(
      baseUrl: 'https://forge.example/api/v1',
      tokenProvider: () async => 'jwt',
      httpClient: MockClient((_) async => http.Response('[]', 200)),
    );
    final session = ForgeSession(
      userId: 'u1',
      userName: 'Tester',
      role: UserRole.client,
      preferredUnits: 'METRIC',
    );
    final initial = WorkoutSessionRecord(
      id: 'w-live',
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
          restSeconds: 120,
          sets: [WorkoutSetItem(setNumber: 1, weightKg: 60, reps: 8)],
        ),
        WorkoutExerciseItem(
          exerciseName: 'Cable Fly',
          restSeconds: 60,
          sets: [WorkoutSetItem(setNumber: 1, weightKg: 10, reps: 12)],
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
          sync: SyncService(api: api, vault: vault),
          historicalSessions: const [],
          initialWorkout: initial,
        ),
      ),
    );
    await tester.pump();
  }

  testWidgets('completing a set starts rest and cues the next exercise; Skip clears it', (tester) async {
    await pumpSession(tester);

    expect(find.byKey(const Key('workout-rest-timer-banner')), findsNothing);

    await tester.ensureVisible(find.byKey(const Key('set-done-0-0')));
    await tester.tap(find.byKey(const Key('set-done-0-0')));
    await tester.pump(const Duration(milliseconds: 300));

    expect(find.byKey(const Key('workout-rest-timer-banner')), findsOneWidget);
    expect(find.byKey(const Key('workout-rest-next-label')), findsOneWidget);
    expect(find.text('Up next: Cable Fly'), findsOneWidget);

    await tester.ensureVisible(find.text('Skip'));
    await tester.tap(find.text('Skip'));
    await tester.pump(const Duration(milliseconds: 300));
    expect(find.byKey(const Key('workout-rest-timer-banner')), findsNothing);
    expect(tester.takeException(), isNull);

    await tester.pumpWidget(const SizedBox.shrink());
    await tester.pump();
  });

  testWidgets('rest after the final exercise cues wrap-up', (tester) async {
    await pumpSession(tester);

    await tester.ensureVisible(find.byKey(const Key('set-done-1-0')));
    await tester.tap(find.byKey(const Key('set-done-1-0')));
    await tester.pump(const Duration(milliseconds: 300));

    expect(find.text('Wrap up — final exercise'), findsOneWidget);
    expect(tester.takeException(), isNull);

    await tester.pumpWidget(const SizedBox.shrink());
    await tester.pump();
  });
}
