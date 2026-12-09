import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:forge_app/core/storage/offline_vault.dart';
import 'package:forge_app/core/storage/secure_token_store.dart';
import 'package:forge_app/core/storage/sync_service.dart';
import 'package:forge_app/models/user_role.dart';
import 'package:forge_app/screens/space/space_tab.dart';
import 'package:forge_app/screens/workouts/workout_session_screen.dart';
import 'package:forge_app/services/api_client.dart';
import 'package:forge_app/theme/forge_theme.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

void main() {
  Future<void> pumpSpace(
    WidgetTester tester, {
    required List<Map<String, dynamic>> messages,
    bool withSync = true,
  }) async {
    await tester.binding.setSurfaceSize(const Size(390, 844));
    final vault =
        OfflineVault(tokenStore: SecureTokenStore(InMemorySecretDriver()));
    final api = ForgeApiClient(
      baseUrl: 'https://forge.example/api/v1',
      tokenProvider: () async => 'jwt',
      httpClient: MockClient((req) async {
        final p = req.url.path;
        if (p.endsWith('/space/unread-count')) {
          return http.Response(jsonEncode({'unreadCount': 0}), 200);
        }
        if (p.endsWith('/space/member/coaches')) {
          return http.Response(
            jsonEncode([
              {
                'membershipId': 'm-1',
                'gymId': 'gym-1',
                'gymName': 'FORGE Downtown',
                'trainerId': 'trainer-1',
                'trainerName': 'Coach Vikram',
              },
            ]),
            200,
          );
        }
        if (req.method == 'GET' && p.endsWith('/space/messages')) {
          return http.Response(jsonEncode(messages), 200);
        }
        if (req.method == 'POST' && p.endsWith('/read')) {
          return http.Response(jsonEncode(messages.last), 200);
        }
        if (p.endsWith('/workouts/plans')) {
          return http.Response(
            jsonEncode([
              {
                'id': 'plan-1',
                'name': 'Assigned Strength (v1234)',
                'splitType': 'FULL_BODY',
                'scheduledWeekdays': [1, 3],
                'exercises': [
                  {
                    'id': 'px-1',
                    'exerciseName': 'Barbell Squat',
                    'targetSets': 3,
                    'targetReps': 5,
                    'restSeconds': 180,
                  },
                  {
                    'id': 'px-2',
                    'exerciseName': 'Bench Press',
                    'targetSets': 3,
                    'targetReps': 8,
                    'restSeconds': 120,
                  },
                ],
              },
            ]),
            200,
          );
        }
        if (p.endsWith('/workouts/sessions')) {
          return http.Response('[]', 200);
        }
        return http.Response('{}', 200);
      }),
    );
    final sync = withSync ? SyncService(api: api, vault: vault) : null;
    final session = ForgeSession(
      userId: 'client-1',
      userName: 'Aarav Sharma',
      role: UserRole.client,
      onboardingCompleted: true,
    );
    await tester.pumpWidget(
      MaterialApp(
        theme: buildForgeDarkTheme(),
        home: Scaffold(
          body: SpaceTab(
            api: api,
            session: session,
            vault: vault,
            sync: sync,
            initialPeerId: 'trainer-1',
            initialGymId: 'gym-1',
            enableSocket: false,
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();
  }

  testWidgets(
      'assigned program card opens preview and starts the workout',
      (tester) async {
    addTearDown(() => tester.binding.setSurfaceSize(null));
    await pumpSpace(tester, messages: [
      {
        'id': 'msg-card-1',
        'gymId': 'gym-1',
        'senderId': 'trainer-1',
        'receiverId': 'client-1',
        'type': 'WORKOUT_CARD',
        'body':
            'New Program Assigned: Assigned Strength (v1234) (2 exercises · FULL_BODY). Ready in your Workout Plans tab.',
        'metadataJson': jsonEncode({
          'planId': 'plan-1',
          'splitType': 'FULL_BODY',
          'exerciseCount': 2,
        }),
        'createdAt': '2026-12-07T12:00:00.000Z',
      },
    ]);

    expect(find.text('FULL BODY · 2 exercises'), findsOneWidget);
    final viewBtn = find.byKey(const Key('space-workout-card-view-msg-card-1'));
    expect(viewBtn, findsOneWidget);

    await tester.tap(viewBtn);
    await tester.pumpAndSettle();
    expect(
      find.byKey(const Key('workout-preview-start-btn')),
      findsOneWidget,
    );
    expect(find.text('Assigned Strength (v1234)'), findsWidgets);

    await tester.tap(find.byKey(const Key('workout-preview-start-btn')));
    await tester.pumpAndSettle();
    expect(find.byType(WorkoutSessionScreen), findsOneWidget);
  });

  testWidgets('completed workout share lists exercises without a program button',
      (tester) async {
    addTearDown(() => tester.binding.setSurfaceSize(null));
    await pumpSpace(tester, messages: [
      {
        'id': 'msg-done-1',
        'gymId': 'gym-1',
        'senderId': 'client-1',
        'receiverId': 'trainer-1',
        'type': 'WORKOUT_CARD',
        'body': 'Completed workout: Push Day (2026-12-07) · 6 working sets',
        'metadataJson': jsonEncode({
          'sessionId': 'w-1',
          'exercises': ['Barbell Bench Press', 'Cable Fly'],
          'workingSets': 6,
        }),
        'createdAt': '2026-12-07T12:00:00.000Z',
      },
    ]);

    expect(
      find.text('Exercises: Barbell Bench Press, Cable Fly'),
      findsOneWidget,
    );
    expect(
      find.byKey(const Key('space-workout-card-view-msg-done-1')),
      findsNothing,
    );
  });

  testWidgets('assigned card without sync points back to the Train tab',
      (tester) async {
    addTearDown(() => tester.binding.setSurfaceSize(null));
    await pumpSpace(tester, withSync: false, messages: [
      {
        'id': 'msg-card-2',
        'gymId': 'gym-1',
        'senderId': 'trainer-1',
        'receiverId': 'client-1',
        'type': 'WORKOUT_CARD',
        'body': 'New Program Assigned: Assigned Strength (v1234)',
        'metadataJson': jsonEncode({'planId': 'plan-1', 'exerciseCount': 2}),
        'createdAt': '2026-12-07T12:00:00.000Z',
      },
    ]);

    await tester.tap(
      find.byKey(const Key('space-workout-card-view-msg-card-2')),
    );
    await tester.pumpAndSettle();
    expect(
      find.text('Open this program from the Train tab in your workout plans.'),
      findsOneWidget,
    );
    expect(find.byType(WorkoutSessionScreen), findsNothing);
  });
}
