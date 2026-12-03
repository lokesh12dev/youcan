import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:forge_app/features/owner/pocket_crm_tab.dart';
import 'package:forge_app/services/api_client.dart';
import 'package:forge_app/theme/forge_theme.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

void main() {
  testWidgets(
    'Phase 5 PocketCrmTab renders CRM KPIs, leads, stage move, tasks, trials, quotes & WA simulator cleanly at 390x844',
    (tester) async {
      await tester.binding.setSurfaceSize(const Size(390, 844));
      addTearDown(() => tester.binding.setSurfaceSize(null));

      var movedStage = false;
      var simulatedWa = false;
      var taskDone = false;

      final mockHttp = MockClient((req) async {
        final path = req.url.path;
        if (path.endsWith('/crm/board')) {
          return http.Response(
            jsonEncode({
              'pipeline': {
                'id': 'pipe-1',
                'stages': [
                  {'id': 'st-1', 'code': 'NEW_LEAD', 'name': 'New Lead', 'displayOrder': 1, 'category': 'OPEN'},
                  {'id': 'st-2', 'code': 'CONTACTED', 'name': 'Contacted', 'displayOrder': 2, 'category': 'OPEN'},
                ],
              },
              'columns': [],
            }),
            200,
          );
        }
        if (path.endsWith('/crm/leads')) {
          return http.Response(
            jsonEncode({
              'leads': [
                {
                  'id': 'ld-1',
                  'leadNumber': 'LD-000001',
                  'fullName': 'Karthik Rajan',
                  'displayPhone': '+919840011122',
                  'branchId': 'br-1',
                  'status': 'OPEN',
                  'originalSource': 'WHATSAPP',
                  'version': movedStage ? 2 : 1,
                  'currentStage': movedStage
                      ? {'id': 'st-2', 'code': 'CONTACTED', 'name': 'Contacted', 'displayOrder': 2, 'category': 'OPEN'}
                      : {'id': 'st-1', 'code': 'NEW_LEAD', 'name': 'New Lead', 'displayOrder': 1, 'category': 'OPEN'},
                  'estimatedValue': {'amountDecimal': '6000.00', 'amountPaiseStr': '600000'},
                },
              ],
            }),
            200,
          );
        }
        if (path.endsWith('/crm/leads/ld-1/move-stage')) {
          movedStage = true;
          return http.Response(jsonEncode({'idempotentReplay': false, 'lead': {'id': 'ld-1'}}), 201);
        }
        if (path.endsWith('/crm/tasks')) {
          return http.Response(
            jsonEncode({
              'tasks': [
                {
                  'id': 'tsk-1',
                  'title': 'Call Karthik Rajan (3-Month Plan)',
                  'dueAt': '2026-12-03T12:00:00Z',
                  'status': taskDone ? 'COMPLETED' : 'OPEN',
                  'isOverdue': !taskDone,
                },
              ],
            }),
            200,
          );
        }
        if (path.endsWith('/crm/tasks/tsk-1')) {
          taskDone = true;
          return http.Response(jsonEncode({'id': 'tsk-1', 'status': 'COMPLETED'}), 200);
        }
        if (path.endsWith('/crm/trials')) {
          return http.Response(
            jsonEncode({
              'trials': [
                {
                  'id': 'tr-1',
                  'trialType': 'FREE_TRIAL',
                  'status': 'CONFIRMED',
                  'scheduledStartAt': '2026-12-04T10:00:00Z',
                  'temporaryPassCode': 'TRIAL-AA11BB',
                  'lead': {'fullName': 'Karthik Rajan', 'leadNumber': 'LD-000001'},
                },
              ],
            }),
            200,
          );
        }
        if (path.endsWith('/crm/quotations')) {
          return http.Response(
            jsonEncode({
              'quotations': [
                {
                  'id': 'qt-1',
                  'quotationNumber': 'QT-000001',
                  'status': 'ACCEPTED',
                  'expiryDate': '2026-12-10',
                  'contact': {'fullName': 'Karthik Rajan'},
                  'grandTotal': {'amountDecimal': '6000.00'},
                },
              ],
            }),
            200,
          );
        }
        if (path.endsWith('/crm/reports/summary')) {
          return http.Response(
            jsonEncode({
              'forecastVsActual': {
                'weightedForecast': {'amountDecimal': '1200.00'},
              },
            }),
            200,
          );
        }
        if (path.endsWith('/finance/membership-plans')) {
          return http.Response(
            jsonEncode([
              {'id': 'pl-1', 'name': '3-Month Gold Membership'},
            ]),
            200,
          );
        }
        if (path.endsWith('/crm/comms/simulate-inbound')) {
          simulatedWa = true;
          return http.Response(
            jsonEncode({
              'leadNumber': 'LD-000002',
              'classification': {'detectedIntent': 'MEMBERSHIP_PRICING'},
            }),
            201,
          );
        }
        return http.Response(jsonEncode({}), 200);
      });

      final api = ForgeApiClient(baseUrl: 'http://127.0.0.1:3045/api/v1', httpClient: mockHttp);

      await tester.pumpWidget(
        MaterialApp(
          theme: buildForgeTheme(),
          home: Scaffold(
            body: PocketCrmTab(
              api: api,
              orgId: 'org-1',
              workspace: {
                'legalEntities': [
                  {'id': 'le-1', 'code': 'LE1'},
                ],
                'branches': [
                  {'id': 'br-1', 'code': 'M1', 'name': 'Chennai'},
                ],
              },
              branchId: 'br-1',
              hasPermission: (_) => true,
              refreshTick: 0,
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.text('Karthik Rajan'), findsOneWidget);
      expect(find.textContaining('Est. Forecast'), findsOneWidget);
      expect(find.textContaining('₹1200.00'), findsOneWidget);

      // Tap lead -> advance stage
      await tester.tap(find.text('Karthik Rajan'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Advance to Contacted'));
      await tester.pumpAndSettle();
      expect(movedStage, isTrue);

      // Switch to Tasks tab and mark Done
      await tester.tap(find.textContaining('Tasks ('));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Done'));
      await tester.pumpAndSettle();
      expect(taskDone, isTrue);

      // Switch to Trials & Quotes tabs cleanly
      await tester.tap(find.textContaining('Trials ('));
      await tester.pumpAndSettle();
      expect(find.textContaining('TRIAL-AA11BB'), findsOneWidget);

      await tester.tap(find.textContaining('Quotes ('));
      await tester.pumpAndSettle();
      expect(find.textContaining('QT-000001'), findsOneWidget);

      // Trigger Simulated WA modal & verify boundary label
      await tester.tap(find.text('Simulate WA'));
      await tester.pumpAndSettle();
      expect(find.text('Simulated Sandbox'), findsOneWidget);
      await tester.tap(find.text('Run Inbound Simulator'));
      await tester.pumpAndSettle();
      expect(simulatedWa, isTrue);

      expect(tester.takeException(), isNull);
    },
  );
}
