import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:forge_app/screens/ai_coach/ai_form_coach_screen.dart';
import 'package:forge_app/services/api_client.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

void main() {
  testWidgets('Form simulator finishes locally without writing a session',
      (tester) async {
    await tester.binding.setSurfaceSize(const Size(430, 932));
    addTearDown(() => tester.binding.setSurfaceSize(null));
    final requests = <http.Request>[];
    final client = MockClient((request) async {
      requests.add(request);
      return http.Response('{}', 201);
    });
    addTearDown(client.close);
    final api = ForgeApiClient(
      baseUrl: 'http://localhost:3045/api/v1',
      httpClient: client,
    );
    await tester.pumpWidget(MaterialApp(home: AiFormCoachScreen(api: api)));
    await tester.tap(find.text('Start Form Simulator'));
    await tester.pump(const Duration(milliseconds: 150));
    await tester.tap(find.text('Finish'));
    await tester.pumpAndSettle();
    expect(find.textContaining('Demo only.'), findsOneWidget);
    expect(requests, isEmpty);
    await tester.tap(find.text('Close'));
    await tester.pumpAndSettle();
    expect(tester.takeException(), isNull);
  });
}
