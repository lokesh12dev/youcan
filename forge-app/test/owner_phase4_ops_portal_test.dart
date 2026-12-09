import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:forge_app/core/storage/secure_token_store.dart';
import 'package:forge_app/features/owner/pocket_finance_ops.dart' show QrMatrixPainter;
import 'package:forge_app/features/owner/pocket_phase4_ops.dart';
import 'package:forge_app/main.dart';
import 'package:forge_app/screens/auth/auth_screen.dart';
import 'package:forge_app/screens/settings/member_portal_screen.dart';
import 'package:forge_app/services/api_client.dart';
import 'package:hive_ce/hive.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

Future<void> _pumpBoot(WidgetTester tester, Widget app) async {
  await tester.runAsync(() async {
    await tester.pumpWidget(app);
    for (var i = 0;
        i < 120 && find.byType(CircularProgressIndicator).evaluate().isNotEmpty;
        i++) {
      await Future<void>.delayed(const Duration(milliseconds: 10));
      await tester.pump();
    }
  });
  await tester.pumpAndSettle();
}

void main() {
  testWidgets(
    'Phase 4.4 MemberPortalScreen: loading, error/retry, empty state, invite linking, QR card, session credits & invoices at 390x844',
    (tester) async {
      await tester.binding.setSurfaceSize(const Size(390, 844));
      addTearDown(() => tester.binding.setSurfaceSize(null));

      final completer = Completer<http.Response>();
      var stage = 0; // 0=loading completer, 1=error, 2=unlinked empty, 3=linked

      final client = MockClient((request) async {
        final path = request.url.path;
        if (path == '/api/v1/member/subscriptions/overview') {
          if (stage == 0) return completer.future;
          if (stage == 1) {
            return http.Response(
              jsonEncode({'message': 'Portal temporarily unavailable'}),
              503,
            );
          }
          if (stage == 2) {
            return http.Response(jsonEncode({'linked': false}), 200);
          }
          return http.Response(
            jsonEncode({
              'linked': true,
              'activeMemberships': [
                {
                  'id': 'ctr-1',
                  'contractNumber': 'MEM-000001',
                  'planName': 'Quarterly Transformation',
                  'status': 'ACTIVE',
                  'startDate': '2026-12-01',
                  'endDate': '2027-02-28',
                  'freezeAllowed': true,
                },
              ],
              'ptPackages': [
                {
                  'id': 'pt-ctr-1',
                  'contractNumber': 'PT-000001',
                  'packageName': '10-Session Elite PT',
                  'remainingSessions': 7,
                  'totalSessions': 10,
                  'expiryDate': '2027-03-01',
                },
              ],
              'invoices': [
                {
                  'id': 'inv-1',
                  'number': 'INV-000001',
                  'paymentStatus': 'PAID',
                  'dueDate': '2026-12-05',
                  'grandTotal': {'amountDecimal': '6000.00'},
                },
              ],
              'payments': [],
              'attendanceHistory': [
                {
                  'branchName': 'Adyar Flagship',
                  'accessDecision': 'ALLOWED',
                  'checkinAt': '2026-12-03T06:30:00Z',
                  'status': 'CHECKED_OUT',
                },
              ],
            }),
            200,
          );
        }

        if (path == '/api/v1/member/subscriptions/card') {
          final qrModules = List.generate(
            21,
            (r) => List.generate(21, (c) => (r + c) % 2),
          );
          return http.Response(
            jsonEncode({
              'organizationName': 'Iron House Chennai',
              'memberName': 'Arjun Mehta',
              'customerCode': 'CUST-000001',
              'contractNumber': 'MEM-000001',
              'shortCode': 'P4CODE99',
              'qrModules': qrModules,
            }),
            200,
          );
        }

        if (request.method == 'POST' &&
            path == '/api/v1/member/subscriptions/accept-invite') {
          stage = 3;
          return http.Response(
            jsonEncode({
              'linked': true,
              'organizationName': 'Iron House Chennai',
              'customerCode': 'CUST-000001',
            }),
            201,
          );
        }

        return http.Response('{}', 200);
      });

      final api = ForgeApiClient(
        baseUrl: 'https://forge.example/api/v1',
        httpClient: client,
        tokenProvider: () async => 'member-jwt',
      );

      await tester.pumpWidget(MaterialApp(home: MemberPortalScreen(api: api)));
      await tester.pump();
      // 1) Loading state spinner
      expect(find.byType(CircularProgressIndicator), findsOneWidget);

      // Complete initial call with 503 error -> Error + Retry button
      stage = 1;
      completer.complete(
        http.Response(jsonEncode({'message': 'Portal temporarily unavailable'}), 503),
      );
      await tester.pumpAndSettle();
      expect(find.text('Portal temporarily unavailable'), findsOneWidget);
      expect(find.text('Retry'), findsOneWidget);

      // 2) Retry into Empty Unlinked state
      stage = 2;
      await tester.tap(find.text('Retry'));
      await tester.pumpAndSettle();
      expect(find.text('No Gym Membership Linked Yet'), findsOneWidget);
      expect(find.byKey(const Key('member-invite-token-input')), findsOneWidget);

      // 3) Accept invite -> Linked QR Card + Membership + PT Credits (7/10) + Invoice
      await tester.enterText(
        find.byKey(const Key('member-invite-token-input')),
        'fgm_test_invite_token',
      );
      await tester.ensureVisible(find.text('Accept Gym Invite'));
      await tester.tap(find.text('Accept Gym Invite'));
      await tester.pumpAndSettle();

      expect(find.text('Iron House Chennai'), findsOneWidget);
      expect(find.text('Entry Code: P4CODE99 • Plan MEM-000001'), findsOneWidget);
      expect(
        find.byWidgetPredicate(
          (w) => w is CustomPaint && w.painter is QrMatrixPainter,
        ),
        findsOneWidget,
      );
      expect(find.text('Quarterly Transformation (ACTIVE)'), findsOneWidget);

      await tester.scrollUntilVisible(
        find.textContaining('Remaining: 7 / 10'),
        200,
        scrollable: find.byType(Scrollable).first,
      );
      expect(find.textContaining('10-Session Elite PT'), findsOneWidget);
      expect(find.textContaining('Remaining: 7 / 10'), findsOneWidget);
      await tester.scrollUntilVisible(
        find.text('INV-000001 (PAID)'),
        200,
        scrollable: find.byType(Scrollable).first,
      );
      expect(find.text('INV-000001 (PAID)'), findsOneWidget);
    },
  );

  testWidgets(
    'Phase 4.4 PocketPhase4OpsView enforces permissions & error states cleanly at 390x844',
    (tester) async {
      await tester.binding.setSurfaceSize(const Size(390, 844));
      addTearDown(() => tester.binding.setSurfaceSize(null));

      final client = MockClient((request) async {
        final p = request.url.path;
        if (p == '/api/v1/owner/organizations/org-1/attendance') {
          return http.Response(
            jsonEncode({
              'summary': {
                'estimatedCurrentOccupancy': 2,
                'staleOpenSessions': 0,
                'allowedToday': 5,
                'overridesToday': 0,
                'deniedToday': 1,
              },
              'recentCheckins': [
                {
                  'id': 'chk-1',
                  'accessDecision': 'ALLOWED',
                  'checkinMethod': 'QR_SCAN',
                  'status': 'ACTIVE_SESSION',
                  'customer': {'fullName': 'Arjun Mehta'},
                },
              ],
            }),
            200,
          );
        }
        if (p == '/api/v1/owner/organizations/org-1/finance/customers') {
          return http.Response(
            jsonEncode([
              {
                'id': 'cust-1',
                'customerCode': 'CUST-000001',
                'fullName': 'Arjun Mehta',
              },
            ]),
            200,
          );
        }
        if (p == '/api/v1/owner/organizations/org-1/finance/membership-contracts') {
          return http.Response(
            jsonEncode([
              {
                'id': 'ctr-1',
                'contractNumber': 'MEM-000001',
                'planName': 'Quarterly Transformation',
                'status': 'ACTIVE',
                'startDate': '2026-12-01',
                'endDate': '2027-02-28',
                'customer': {'id': 'cust-1', 'fullName': 'Arjun Mehta'},
              },
            ]),
            200,
          );
        }
        if (p == '/api/v1/owner/organizations/org-1/pt/schedule') {
          return http.Response(
            jsonEncode({
              'appointments': [
                {
                  'id': 'appt-1',
                  'status': 'SCHEDULED',
                  'scheduledStartAt': '2026-12-04T08:00:00Z',
                  'customer': {'fullName': 'Arjun Mehta'},
                  'trainer': {'name': 'Coach Dev'},
                },
              ],
            }),
            200,
          );
        }
        if (p == '/api/v1/owner/organizations/org-1/pt/trainers') {
          return http.Response(jsonEncode({'trainers': [], 'assignments': []}), 200);
        }
        return http.Response('{}', 200);
      });

      final api = ForgeApiClient(
        baseUrl: 'https://forge.example/api/v1',
        httpClient: client,
        tokenProvider: () async => 'owner-jwt',
      );

      final workspace = {
        'legalEntities': [
          {'id': 'le-1', 'legalName': 'Iron House Fitness'}
        ],
        'branches': [
          {'id': 'br-1', 'code': 'ADY1', 'name': 'Adyar Flagship'}
        ],
      };

      // 1) Restricted Auditor/Viewer (READ ONLY — zero write permissions!)
      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: SingleChildScrollView(
              padding: const EdgeInsets.all(16),
              child: PocketPhase4OpsView(
                api: api,
                orgId: 'org-1',
                workspace: workspace,
                branchId: 'br-1',
                refreshTick: 0,
                hasPermission: (perm) => const {
                  'ATTENDANCE_READ',
                  'CUSTOMER_READ',
                  'MEMBERSHIP_LIFECYCLE_READ',
                  'PT_SCHEDULE_READ',
                }.contains(perm),
              ),
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.text('On Floor Now'), findsOneWidget);
      expect(find.text('Today Check-Ins'), findsOneWidget);
      // Write actions MUST NOT appear when write permissions are denied
      expect(find.text('QR Check-In'), findsNothing);
      expect(find.text('Manual / Override Check-In'), findsNothing);
      expect(find.text('Book PT'), findsNothing);
      expect(find.text('Done'), findsNothing);

      // 2) Full Owner permissions expose operational write controls
      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: SingleChildScrollView(
              padding: const EdgeInsets.all(16),
              child: PocketPhase4OpsView(
                api: api,
                orgId: 'org-1',
                workspace: workspace,
                branchId: 'br-1',
                refreshTick: 1,
                hasPermission: (_) => true,
              ),
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();
      expect(find.text('QR Check-In'), findsOneWidget);
      expect(find.text('Manual / Override Check-In'), findsOneWidget);
      expect(find.text('Book PT'), findsOneWidget);
      expect(find.text('Done'), findsOneWidget);
    },
  );

  testWidgets(
    'Phase 4.4 Feature-Flag Isolation keeps Owner workspace disabled cleanly when flag is false',
    (tester) async {
      await tester.binding.setSurfaceSize(const Size(390, 844));
      addTearDown(() => tester.binding.setSurfaceSize(null));

      final dir = Directory.systemTemp.createTempSync('forge-p4-flag-test');
      addTearDown(() async {
        await tester.runAsync(() async {
          await tester.pumpWidget(const SizedBox.shrink());
          await Future<void>.delayed(const Duration(milliseconds: 20));
          await Hive.close();
        });
        if (dir.existsSync()) dir.deleteSync(recursive: true);
      });

      var ownerContextCalled = false;
      final client = MockClient((req) async {
        if (req.url.path == '/api/v1/auth/login') {
          return http.Response(
            jsonEncode({
              'accessToken': 'owner-jwt',
              'user': {
                'id': 'o1',
                'name': 'Vikram Owner',
                'email': 'owner@forge.test',
                'role': 'OWNER',
              },
            }),
            201,
          );
        }
        if (req.url.path == '/api/v1/owner/context') {
          ownerContextCalled = true;
          return http.Response(jsonEncode({'hasOwnerAccess': true, 'workspaces': []}), 200);
        }
        if (req.url.path == '/api/v1/nutrition/water') {
          return http.Response(
            jsonEncode({'loggedDate': '2026-12-09', 'totalMl': 0, 'items': []}),
            200,
          );
        }
        return http.Response('[]', 200);
      });

      await _pumpBoot(
        tester,
        ForgeFitnessApp(
          tokenStore: SecureTokenStore(InMemorySecretDriver()),
          httpClient: client,
          storagePath: dir.path,
          apiBaseUrl: 'https://forge.example/api/v1',
          enableOwnerOverride: false,
        ),
      );
      await tester.enterText(find.byKey(const Key('auth-email-field')), 'owner@forge.test');
      await tester.enterText(find.byKey(const Key('auth-password-field')), 'ForgeStrong#123');
      await tester.ensureVisible(find.byKey(const Key('auth-submit-btn')));
      await tester.runAsync(() async {
        await tester.tap(find.byKey(const Key('auth-submit-btn')));
        for (var i = 0;
            i < 120 &&
                (find.byType(AuthScreen).evaluate().isNotEmpty ||
                    find.byType(CircularProgressIndicator).evaluate().isNotEmpty);
            i++) {
          await Future<void>.delayed(const Duration(milliseconds: 10));
          await tester.pump();
        }
      });
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 250));

      expect(find.text('Home'), findsOneWidget);
      expect(find.text('Pocket Owner • Finance OS'), findsNothing);
      expect(ownerContextCalled, isFalse);
    },
  );
}
