import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:forge_app/screens/trainer/trainer_clients_screen.dart';
import 'package:forge_app/services/api_client.dart';
import 'package:forge_app/theme/forge_theme.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

void main() {
  testWidgets('Client 360 Nutrition tab reviews diary and sends feedback',
      (tester) async {
    await tester.binding.setSurfaceSize(const Size(390, 844));
    addTearDown(() => tester.binding.setSurfaceSize(null));

    final sentBodies = <Map<String, dynamic>>[];
    final api = ForgeApiClient(
      baseUrl: 'https://forge.example/api/v1',
      tokenProvider: () async => 'jwt',
      httpClient: MockClient((req) async {
        final p = req.url.path;
        if (req.method == 'GET' && p.contains('/trainer/clients/') && p.endsWith('/overview')) {
          return http.Response(
            jsonEncode({
              'client': {
                'id': 'client-1',
                'name': 'Aarav Sharma',
                'gymId': 'gym-1',
                'gymName': 'Downtown',
                'membershipStatus': 'ACTIVE',
              },
              'profileMetrics': {},
              'recentWorkouts': [],
              'personalRecords': [],
              'assignedPlans': [],
              'nutritionTarget': null,
              'recentFoodLogs': [
                {
                  'id': 'log-1',
                  'loggedDate': '2026-12-09',
                  'mealType': 'BREAKFAST',
                  'itemName': 'Oats',
                  'calories': 450,
                  'proteinGrams': 30,
                  'carbsGrams': 40,
                  'fatsGrams': 10,
                  'quantity': 1,
                  'servingLabel': '1 bowl',
                },
              ],
              'activeDietPlan': null,
              'sharedDietCards': [],
              'checkIns': [],
              'ptSummary': null,
            }),
            200,
            headers: {'content-type': 'application/json'},
          );
        }
        if (req.method == 'POST' && p.endsWith('/space/messages')) {
          sentBodies.add(jsonDecode(req.body) as Map<String, dynamic>);
          return http.Response(jsonEncode({'id': 'msg-1'}), 200,
              headers: {'content-type': 'application/json'});
        }
        if (p.endsWith('/notes')) {
          return http.Response('[]', 200,
              headers: {'content-type': 'application/json'});
        }
        return http.Response('{}', 200,
            headers: {'content-type': 'application/json'});
      }),
    );

    await tester.pumpWidget(
      MaterialApp(
        theme: buildForgeDarkTheme(),
        home: TrainerClient360Screen(
          api: api,
          clientId: 'client-1',
          clientName: 'Aarav Sharma',
          gymId: 'gym-1',
        ),
      ),
    );
    await tester.pumpAndSettle();

    await tester.tap(find.text('Nutrition'));
    await tester.pumpAndSettle();

    await tester.scrollUntilVisible(
      find.byKey(const Key('client360-diary-card')),
      250,
      scrollable: find.byType(Scrollable).first,
    );
    await tester.pumpAndSettle();
    expect(find.text('Food diary — last 7 days'), findsOneWidget);
    expect(find.text('Oats'), findsOneWidget);
    expect(
      find.textContaining('450 kcal'),
      findsOneWidget,
    );

    await tester.tap(
      find.byKey(const Key('client360-diary-feedback-log-1')),
    );
    await tester.pumpAndSettle();
    await tester.enterText(
      find.byKey(const Key('client360-diary-feedback-field')),
      'Add a protein source to stay on target.',
    );
    await tester.tap(
      find.byKey(const Key('client360-diary-feedback-send-btn')),
    );
    await tester.pumpAndSettle();

    expect(sentBodies, hasLength(1));
    expect(sentBodies.single['receiverId'], 'client-1');
    expect(sentBodies.single['gymId'], 'gym-1');
    expect(sentBodies.single['type'], 'TEXT');
    expect(
      sentBodies.single['body'],
      'Nutrition feedback (2026-12-09 BREAKFAST, Oats): Add a protein source to stay on target.',
    );
    expect(find.text('Feedback sent to Aarav Sharma'), findsOneWidget);
  });
}
