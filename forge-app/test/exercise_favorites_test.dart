import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:forge_app/screens/exercises/exercises_tab.dart';
import 'package:forge_app/services/api_client.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

http.Response _json(Object value, [int status = 200]) =>
    http.Response(jsonEncode(value), status);

Map<String, dynamic> _exercise(String id, String name) => {
  'id': id,
  'assetId': id,
  'name': name,
  'section': '01 Chest',
  'muscleSection': 'Chest',
  'equipment': 'Bodyweight',
  'analysis': 'Control the lowering phase.',
  'mediaAssets': const [],
};

void main() {
  testWidgets('favorites load, toggle and filter the exercise library', (tester) async {
    await tester.binding.setSurfaceSize(const Size(390, 844));
    addTearDown(() => tester.binding.setSurfaceSize(null));

    final favoriteCalls = <String>[];
    final api = ForgeApiClient(
      baseUrl: 'https://forge.example/api/v1',
      tokenProvider: () async => 'jwt',
      httpClient: MockClient((req) async {
        final path = req.url.path;
        if (path.endsWith('/exercises/sections')) {
          return _json([
            {'section': '01 Chest', 'muscleSection': 'Chest', 'count': 2},
          ]);
        }
        if (path.endsWith('/exercises/favorites/mine')) {
          return _json([
            {'id': 'fav-1', 'exerciseId': 'ex-1'},
          ]);
        }
        if (path.endsWith('/exercises/ex-2/favorite') && req.method == 'PUT') {
          favoriteCalls.add('PUT ex-2');
          return _json({'id': 'fav-2', 'exerciseId': 'ex-2'});
        }
        if (path.endsWith('/exercises/ex-1/favorite') && req.method == 'DELETE') {
          favoriteCalls.add('DELETE ex-1');
          return _json({'ok': true});
        }
        if (path.endsWith('/exercises')) {
          return _json([
            _exercise('ex-1', 'Bench Press'),
            _exercise('ex-2', 'Push-up'),
          ]);
        }
        return _json([]);
      }),
    );

    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(body: ExercisesTab(api: api)),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.byTooltip('Remove from favorites'), findsOneWidget);
    expect(find.byTooltip('Save to favorites'), findsOneWidget);

    await tester.tap(find.widgetWithText(FilterChip, 'Favorites'));
    await tester.pumpAndSettle();

    expect(find.text('Bench Press'), findsOneWidget);
    expect(find.text('Push-up'), findsNothing);

    await tester.tap(find.widgetWithText(FilterChip, 'Favorites'));
    await tester.pumpAndSettle();

    await tester.tap(find.byTooltip('Save to favorites'));
    await tester.pumpAndSettle();

    expect(favoriteCalls, ['PUT ex-2']);
    expect(find.byTooltip('Remove from favorites'), findsNWidgets(2));
  });
}
