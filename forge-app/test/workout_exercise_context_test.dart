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
  testWidgets('session card shows last-session sets and context menu actions', (tester) async {
    await tester.binding.setSurfaceSize(const Size(390, 844));
    addTearDown(() => tester.binding.setSurfaceSize(null));

    final vault = OfflineVault(tokenStore: SecureTokenStore(InMemorySecretDriver()));
    final api = ForgeApiClient(
      baseUrl: 'https://forge.example/api/v1',
      tokenProvider: () async => 'jwt',
      httpClient: MockClient((_) async => http.Response('[]', 200)),
    );
    final sync = SyncService(api: api, vault: vault);
    final session = ForgeSession(
      userId: 'u1',
      userName: 'Tester',
      role: UserRole.client,
      preferredUnits: 'METRIC',
    );

    final history = [
      WorkoutSessionRecord(
        id: 'w-hist',
        title: 'Legs',
        category: WorkoutCategory.legs,
        status: WorkoutStatus.completed,
        workoutDate: '2026-12-05',
        startedAt: DateTime(2026, 12, 5, 18),
        durationSeconds: 3600,
        estimatedCaloriesBurned: 0,
        totalWorkingSets: 0,
        totalVolumeKg: 0,
        exercises: [
          WorkoutExerciseItem(
            exerciseName: 'Barbell Squat',
            sets: [
              WorkoutSetItem(setNumber: 1, weightKg: 80, reps: 5, completed: true),
              WorkoutSetItem(setNumber: 2, weightKg: 80, reps: 5, completed: true),
            ],
          ),
        ],
      ),
    ];

    final initial = WorkoutSessionRecord(
      id: 'w-live',
      title: 'Legs',
      category: WorkoutCategory.legs,
      status: WorkoutStatus.inProgress,
      workoutDate: '2026-12-09',
      startedAt: DateTime.now(),
      durationSeconds: 0,
      estimatedCaloriesBurned: 0,
      totalWorkingSets: 0,
      totalVolumeKg: 0,
      exercises: [
        WorkoutExerciseItem(
          exerciseName: 'Barbell Squat',
          sets: [WorkoutSetItem(setNumber: 1, weightKg: 80, reps: 5)],
        ),
        WorkoutExerciseItem(
          exerciseName: 'Cable Fly',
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
          sync: sync,
          historicalSessions: history,
          initialWorkout: initial,
        ),
      ),
    );
    await tester.pump();

    // Squat has completed history -> last-session summary from real sets.
    await tester.ensureVisible(find.byKey(const Key('workout-last-session-0')));
    expect(find.byKey(const Key('workout-last-session-0')), findsOneWidget);
    expect(find.textContaining('Last session 2026-12-05'), findsOneWidget);
    expect(find.textContaining('80 kg × 5'), findsOneWidget);

    // Cable Fly has no history -> no fabricated last-session line.
    expect(find.byKey(const Key('workout-last-session-1')), findsNothing);

    // Exercise menu exposes demo/cues, form check (squat is supported), analytics.
    await tester.ensureVisible(find.byKey(const Key('workout-ex-menu-0')));
    await tester.tap(find.byKey(const Key('workout-ex-menu-0')));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 350));
    expect(find.text('Demo & form cues'), findsOneWidget);
    expect(find.text('Form check'), findsOneWidget);
    expect(find.text('Exercise analytics'), findsOneWidget);

    await tester.tapAt(const Offset(10, 10));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 350));
    expect(tester.takeException(), isNull);
    await tester.pumpWidget(const SizedBox.shrink());
    await tester.pump();
  });
}
