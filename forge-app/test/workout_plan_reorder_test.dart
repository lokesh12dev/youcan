import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:forge_app/core/storage/offline_vault.dart';
import 'package:forge_app/core/storage/secure_token_store.dart';
import 'package:forge_app/core/storage/sync_service.dart';
import 'package:forge_app/models/user_role.dart';
import 'package:forge_app/models/workout_models.dart';
import 'package:forge_app/screens/workouts/workout_plans_screen.dart';
import 'package:forge_app/services/api_client.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

void main() {
  List<String> names(List<WorkoutPlanExerciseItem> items) =>
      items.map((e) => e.exerciseName).toList();

  group('reorderPlanExercises', () {
    List<WorkoutPlanExerciseItem> fixture() => [
          WorkoutPlanExerciseItem(exerciseName: 'A'),
          WorkoutPlanExerciseItem(exerciseName: 'B'),
          WorkoutPlanExerciseItem(exerciseName: 'C'),
        ];

    test('moves first to last and last to first', () {
      final items = fixture();
      reorderPlanExercises(items, 0, 2);
      expect(names(items), ['B', 'C', 'A']);

      reorderPlanExercises(items, 2, 0);
      expect(names(items), ['A', 'B', 'C']);
    });

    test('same index is a no-op and out-of-range old index is ignored', () {
      final items = fixture();
      reorderPlanExercises(items, 1, 1);
      expect(names(items), ['A', 'B', 'C']);
      reorderPlanExercises(items, 9, 0);
      expect(names(items), ['A', 'B', 'C']);
    });
  });

  testWidgets('plan editor shows drag handles for each exercise', (tester) async {
    await tester.binding.setSurfaceSize(const Size(390, 844));
    addTearDown(() => tester.binding.setSurfaceSize(null));

    final planJson = {
      'id': 'plan-1',
      'clientId': 'plan-1',
      'name': 'Push Day',
      'splitType': 'PUSH',
      'scheduledWeekdays': [1],
      'notes': '',
      'syncStatus': 'synced',
      'exercises': [
        {'exerciseName': 'Bench Press', 'targetSets': 3, 'targetReps': 8, 'restSeconds': 120},
        {'exerciseName': 'Incline Fly', 'targetSets': 3, 'targetReps': 12, 'restSeconds': 60},
        {'exerciseName': 'Triceps Pushdown', 'targetSets': 3, 'targetReps': 12, 'restSeconds': 60},
      ],
    };
    final api = ForgeApiClient(
      baseUrl: 'https://forge.example/api/v1',
      tokenProvider: () async => 'jwt',
      httpClient: MockClient((req) async {
        return http.Response(jsonEncode([planJson]), 200,
            headers: {'content-type': 'application/json'});
      }),
    );
    final vault = OfflineVault(tokenStore: SecureTokenStore(InMemorySecretDriver()));
    final session = ForgeSession(
      userId: 'u1',
      userName: 'Tester',
      role: UserRole.client,
    );

    await tester.pumpWidget(
      MaterialApp(
        home: WorkoutPlansScreen(
          session: session,
          api: api,
          vault: vault,
          sync: SyncService(api: api, vault: vault),
          historicalSessions: const [],
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Push Day'), findsOneWidget);
    await tester.tap(find.text('Edit'));
    await tester.pumpAndSettle();

    expect(find.text('Edit Workout Plan'), findsOneWidget);
    expect(find.byIcon(Icons.drag_handle), findsNWidgets(3));

    // Drag the first exercise below the second, then verify visual order.
    final benchBefore = tester.getTopLeft(find.text('Bench Press')).dy;
    final flyBefore = tester.getTopLeft(find.text('Incline Fly')).dy;
    expect(benchBefore, lessThan(flyBefore));

    await tester.drag(find.byIcon(Icons.drag_handle).first, const Offset(0, 140));
    await tester.pumpAndSettle();

    final benchAfter = tester.getTopLeft(find.text('Bench Press')).dy;
    final flyAfter = tester.getTopLeft(find.text('Incline Fly')).dy;
    expect(flyAfter, lessThan(benchAfter));
    expect(tester.takeException(), isNull);

    // Tapping the exercise opens the prescription dialog with rest presets.
    await tester.tap(find.text('Bench Press'));
    await tester.pumpAndSettle();

    expect(find.byKey(const Key('rest-preset-180')), findsOneWidget);
    expect(find.byKey(const Key('rest-preset-30')), findsOneWidget);

    await tester.tap(find.byKey(const Key('rest-preset-180')));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Apply'));
    await tester.pumpAndSettle();

    expect(find.textContaining('180s rest'), findsOneWidget);
    expect(tester.takeException(), isNull);

    await tester.pumpWidget(const SizedBox.shrink());
    await tester.pump();
  });
}
