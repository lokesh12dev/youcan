import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:forge_app/screens/trainer/trainer_form_review_screen.dart';
import 'package:forge_app/services/api_client.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

void main() {
  testWidgets('inbox lists client FORM_CLIP shares and feedback replies in-thread', (tester) async {
    await tester.binding.setSurfaceSize(const Size(390, 844));
    addTearDown(() => tester.binding.setSurfaceSize(null));

    final sent = <Map<String, dynamic>>[];
    final api = ForgeApiClient(
      baseUrl: 'https://forge.example/api/v1',
      tokenProvider: () async => 'jwt',
      httpClient: MockClient((req) async {
        http.Response json(Object value) => http.Response(
              jsonEncode(value),
              200,
              headers: {'content-type': 'application/json'},
            );
        if (req.url.path.endsWith('/space/trainer/roster')) {
          return json([
            {'clientId': 'c1', 'clientName': 'Priya', 'gymId': 'g1'},
            {'clientId': 'c2', 'clientName': 'Arun', 'gymId': 'g1'},
          ]);
        }
        if (req.url.path.endsWith('/space/messages') && req.method == 'GET') {
          final peer = req.url.queryParameters['peerId'];
          if (peer == 'c1') {
            return json([
              {
                'id': 'm1',
                'type': 'FORM_CLIP',
                'senderId': 'c1',
                'receiverId': 'trainer-1',
                'body': 'Form Analysis (Squat): 10 reps · Score 82/100',
                'metadataJson': jsonEncode({
                  'sessionId': 'fs-1',
                  'exercise': 'Squat',
                  'reps': 10,
                  'score': 82,
                }),
                'createdAt': '2026-12-09T10:00:00.000Z',
              },
              {
                'id': 'm2',
                'type': 'TEXT',
                'senderId': 'c1',
                'receiverId': 'trainer-1',
                'body': 'hello coach',
                'createdAt': '2026-12-09T09:00:00.000Z',
              },
              {
                'id': 'm3',
                'type': 'FORM_CLIP',
                'senderId': 'trainer-1',
                'receiverId': 'c1',
                'body': 'not a client share',
                'createdAt': '2026-12-09T11:00:00.000Z',
              },
            ]);
          }
          return json([]);
        }
        if (req.url.path.endsWith('/form/sessions/fs-1')) {
          return json({
            'id': 'fs-1',
            'userId': 'c1',
            'exerciseName': 'Squat',
            'totalReps': 10,
            'avgFormScore': 82,
            'faultsJson': jsonEncode({'Knees valgus': 3}),
            'videoUrl': null,
          });
        }
        if (req.url.path.endsWith('/space/messages') && req.method == 'POST') {
          sent.add(jsonDecode(req.body) as Map<String, dynamic>);
          return json({'id': 'm-new'});
        }
        return json([]);
      }),
    );

    await tester.pumpWidget(
      MaterialApp(home: TrainerFormReviewScreen(api: api)),
    );
    await tester.pumpAndSettle();

    expect(find.text('Form Review'), findsOneWidget);
    expect(find.byKey(const Key('form-review-tile-fs-1')), findsOneWidget);
    expect(find.text('Priya'), findsOneWidget);
    expect(find.textContaining('Squat'), findsWidgets);

    await tester.tap(find.byKey(const Key('form-review-tile-fs-1')));
    await tester.pumpAndSettle();

    expect(find.text('Reps: 10'), findsOneWidget);
    expect(find.text('Avg form score: 82/100'), findsOneWidget);
    expect(find.textContaining('Knees valgus × 3'), findsOneWidget);

    await tester.enterText(
      find.byKey(const Key('form-feedback-field')),
      'Brace harder at the top.',
    );
    await tester.tap(find.byKey(const Key('form-feedback-send-btn')));
    await tester.pumpAndSettle();

    expect(sent, hasLength(1));
    expect(sent.single['receiverId'], 'c1');
    expect(sent.single['gymId'], 'g1');
    expect(sent.single['body'], 'Form feedback (Squat): Brace harder at the top.');
    expect(find.textContaining('Feedback sent to Priya'), findsOneWidget);
    expect(tester.takeException(), isNull);

    await tester.pumpWidget(const SizedBox.shrink());
    await tester.pump();
  });

  testWidgets('empty inbox explains itself when nobody shared a clip', (tester) async {
    await tester.binding.setSurfaceSize(const Size(390, 844));
    addTearDown(() => tester.binding.setSurfaceSize(null));

    final api = ForgeApiClient(
      baseUrl: 'https://forge.example/api/v1',
      tokenProvider: () async => 'jwt',
      httpClient: MockClient((req) async {
        return http.Response(
          req.url.path.endsWith('/space/trainer/roster') ? '[]' : '[]',
          200,
          headers: {'content-type': 'application/json'},
        );
      }),
    );

    await tester.pumpWidget(
      MaterialApp(home: TrainerFormReviewScreen(api: api)),
    );
    await tester.pumpAndSettle();

    expect(find.text('No form clips shared yet'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });
}
