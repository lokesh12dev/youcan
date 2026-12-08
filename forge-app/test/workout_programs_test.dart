import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:forge_app/core/storage/offline_vault.dart';
import 'package:forge_app/core/storage/secure_token_store.dart';
import 'package:forge_app/core/storage/sync_service.dart';
import 'package:forge_app/models/user_role.dart';
import 'package:forge_app/screens/workouts/workout_programs_screen.dart';
import 'package:forge_app/services/api_client.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

http.Response _json(Object value, [int status = 200]) =>
    http.Response(jsonEncode(value), status);

class _MemoryVault extends OfflineVault {
  _MemoryVault() : super(tokenStore: SecureTokenStore(InMemorySecretDriver()));

  @override
  bool get isOpen => true;

  @override
  Map<String, dynamic>? loadWorkoutDraft(String userId) => null;
}

void main() {
  testWidgets('workout programs render their exercises and start action', (tester) async {
    await tester.binding.setSurfaceSize(const Size(390, 844));
    addTearDown(() => tester.binding.setSurfaceSize(null));

    final api = ForgeApiClient(
      baseUrl: 'https://forge.example/api/v1',
      tokenProvider: () async => 'jwt',
      httpClient: MockClient((req) async {
        if (req.url.path.endsWith('/learn/workouts')) {
          return _json([
            {
              'id': 'program-1',
              'title': 'Beginner Full-Body Foundation',
              'goal': 'Muscle Building',
              'level': 'Beginner',
              'location': 'Gym',
              'daysPerWeek': 3,
              'summary': '3-day compound foundation with form cues.',
              'exercisesJson': jsonEncode(['Incline Dumbbell Press', 'Goblet Squat']),
            },
          ]);
        }
        return _json([]);
      }),
    );
    final vault = _MemoryVault();
    final session = ForgeSession(
      userId: 'u-program',
      userName: 'Priya',
      role: UserRole.client,
    );

    await tester.pumpWidget(
      MaterialApp(
        home: WorkoutProgramsScreen(
          session: session,
          api: api,
          vault: vault,
          sync: SyncService(api: api, vault: vault),
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Beginner Full-Body Foundation'), findsOneWidget);
    expect(find.text('3-day compound foundation with form cues.'), findsOneWidget);
    expect(find.text('Incline Dumbbell Press · Goblet Squat'), findsOneWidget);
    expect(find.text('3 days/week'), findsOneWidget);
    expect(find.text('Start program workout'), findsOneWidget);
  });
}
