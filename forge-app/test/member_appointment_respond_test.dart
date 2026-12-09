import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:forge_app/screens/settings/member_portal_screen.dart';
import 'package:forge_app/services/api_client.dart';
import 'package:forge_app/theme/forge_theme.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

void main() {
  late String appointmentStatus;
  late List<Map<String, dynamic>> patchBodies;
  late List<String> patchPaths;

  (ForgeApiClient, Future<void> Function(WidgetTester)) harness() {
    appointmentStatus = 'SCHEDULED';
    patchBodies = [];
    patchPaths = [];

    Map<String, dynamic> overview() {
      final start = DateTime.now().add(const Duration(days: 1));
      final end = start.add(const Duration(hours: 1));
      return {
        'linked': false,
        'ptAppointments': [
          {
            'id': 'appt-1',
            'status': appointmentStatus,
            'scheduledStartAt': start.toUtc().toIso8601String(),
            'scheduledEndAt': end.toUtc().toIso8601String(),
            'trainerName': 'Alex Coach',
            'branchName': 'Downtown',
            'packageName': 'PT 10',
          },
        ],
      };
    }

    final api = ForgeApiClient(
      baseUrl: 'https://forge.example/api/v1',
      tokenProvider: () async => 'jwt',
      httpClient: MockClient((req) async {
        if (req.url.path.endsWith('/member/subscriptions/overview')) {
          return http.Response(jsonEncode(overview()), 200,
              headers: {'content-type': 'application/json'});
        }
        if (req.url.path.contains('/appointments/appt-1/respond') &&
            req.method == 'PATCH') {
          patchPaths.add(req.url.path);
          final body = jsonDecode(req.body) as Map<String, dynamic>;
          patchBodies.add(body);
          appointmentStatus =
              body['action'] == 'CONFIRM' ? 'CONFIRMED' : 'CANCELLED_BY_MEMBER';
          return http.Response(
            jsonEncode({
              'id': 'appt-1',
              'status': appointmentStatus,
              'scheduledStartAt': DateTime.now()
                  .add(const Duration(days: 1))
                  .toUtc()
                  .toIso8601String(),
              'scheduledEndAt': DateTime.now()
                  .add(const Duration(days: 1, hours: 1))
                  .toUtc()
                  .toIso8601String(),
              'trainerName': 'Alex Coach',
              'branchName': 'Downtown',
            }),
            200,
            headers: {'content-type': 'application/json'},
          );
        }
        return http.Response('{}', 404,
            headers: {'content-type': 'application/json'});
      }),
    );

    Future<void> pump(WidgetTester tester) async {
      await tester.binding.setSurfaceSize(const Size(390, 844));
      await tester.pumpWidget(
        MaterialApp(
          theme: buildForgeDarkTheme(),
          home: MemberPortalScreen(api: api),
        ),
      );
      await tester.pumpAndSettle();
      await tester.scrollUntilVisible(
        find.byKey(const Key('portal-appointment-confirm-appt-1')),
        200,
        scrollable: find
            .descendant(
              of: find.byType(ListView).first,
              matching: find.byType(Scrollable),
            )
            .first,
      );
      await tester.pumpAndSettle();
    }

    return (api, pump);
  }

  testWidgets('member confirms a scheduled PT appointment', (tester) async {
    await harness().$2(tester);
    addTearDown(() => tester.binding.setSurfaceSize(null));

    expect(find.textContaining('Scheduled'), findsOneWidget);
    expect(find.byKey(const Key('portal-appointment-confirm-appt-1')),
        findsOneWidget);
    expect(find.byKey(const Key('portal-appointment-cancel-appt-1')),
        findsOneWidget);

    await tester.tap(find.byKey(const Key('portal-appointment-confirm-appt-1')));
    await tester.pumpAndSettle();

    expect(patchPaths, [
      '/api/v1/member/subscriptions/appointments/appt-1/respond',
    ]);
    expect(patchBodies.single['action'], 'CONFIRM');
    expect(find.text('Appointment confirmed.'), findsOneWidget);
    expect(find.textContaining('Confirmed'), findsOneWidget);
    // Confirm no longer offered once CONFIRMED; cancel still available.
    expect(find.byKey(const Key('portal-appointment-confirm-appt-1')),
        findsNothing);
    expect(find.byKey(const Key('portal-appointment-cancel-appt-1')),
        findsOneWidget);
  });

  testWidgets('member cancels with a reason from the portal', (tester) async {
    await harness().$2(tester);
    addTearDown(() => tester.binding.setSurfaceSize(null));

    await tester.ensureVisible(
      find.byKey(const Key('portal-appointment-cancel-appt-1')),
    );
    await tester.tap(find.byKey(const Key('portal-appointment-cancel-appt-1')));
    await tester.pumpAndSettle();
    expect(find.text('Cancel this appointment?'), findsOneWidget);

    await tester.enterText(
      find.byKey(const Key('member-appointment-cancel-reason')),
      'Work conflict',
    );
    await tester.tap(
      find.byKey(const Key('member-appointment-cancel-confirm')),
    );
    await tester.pumpAndSettle();

    expect(patchBodies.single['action'], 'CANCEL');
    expect(patchBodies.single['reason'], 'Work conflict');
    expect(find.text('Appointment cancelled.'), findsOneWidget);
    expect(find.textContaining('Cancelled by member'), findsOneWidget);
    expect(find.byKey(const Key('portal-appointment-cancel-appt-1')),
        findsNothing);
  });

  testWidgets('backing out of the cancel dialog sends nothing', (tester) async {
    await harness().$2(tester);
    addTearDown(() => tester.binding.setSurfaceSize(null));

    await tester.ensureVisible(
      find.byKey(const Key('portal-appointment-cancel-appt-1')),
    );
    await tester.tap(find.byKey(const Key('portal-appointment-cancel-appt-1')));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Keep appointment'));
    await tester.pumpAndSettle();

    expect(patchBodies, isEmpty);
    expect(find.textContaining('Scheduled'), findsOneWidget);
  });
}
