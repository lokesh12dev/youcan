import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:forge_app/core/storage/secure_token_store.dart';
import 'package:forge_app/main.dart';
import 'package:forge_app/screens/auth/auth_screen.dart';
import 'package:hive_ce/hive.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

Future<void> _pumpAppBoot(
  WidgetTester tester,
  Widget app,
) async {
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

Future<void> _signInOwner(WidgetTester tester) async {
  await tester.enterText(
    find.byKey(const Key('auth-email-field')),
    'owner@forgefitness.app',
  );
  await tester.enterText(
    find.byKey(const Key('auth-password-field')),
    'Forge@123',
  );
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
  await tester.pumpAndSettle();
}

void main() {
  testWidgets(
    'Pocket Owner keeps Member pilot intact when flag is false, and renders 5-tab Owner OS at 390x844 when enabled',
    (tester) async {
      await tester.binding.setSurfaceSize(const Size(390, 844));
      addTearDown(() => tester.binding.setSurfaceSize(null));

      final dir = Directory.systemTemp.createTempSync('forge-pocket-owner-p1');
      addTearDown(() async {
        await tester.runAsync(() async {
          await tester.pumpWidget(const SizedBox.shrink());
          await Future<void>.delayed(const Duration(milliseconds: 20));
          await Hive.close();
        });
        if (dir.existsSync()) dir.deleteSync(recursive: true);
      });

      var ownerContextHit = false;
      var branchesList = <Map<String, dynamic>>[
        {
          'id': 'br-1',
          'code': 'ADY-01',
          'name': 'Adyar Flagship',
          'city': 'Chennai',
          'locality': 'Adyar',
          'status': 'ACTIVE',
          'maxCapacity': 120,
        },
        {
          'id': 'br-2',
          'code': 'OMR-02',
          'name': 'OMR Studio',
          'city': 'Chennai',
          'locality': 'Perungudi',
          'status': 'SETUP',
          'maxCapacity': 80,
        },
      ];

      final client = MockClient((request) async {
        final path = request.url.path;
        if (request.method == 'POST' && path == '/api/v1/auth/login') {
          return http.Response(
            jsonEncode({
              'accessToken': 'owner-jwt-token',
              'user': {
                'id': 'owner-1',
                'name': 'Vikram Owner',
                'email': 'owner@forgefitness.app',
                'role': 'OWNER',
              },
            }),
            201,
          );
        }

        if (request.method == 'POST' && path == '/api/v1/auth/logout') {
          return http.Response(jsonEncode({'ok': true}), 201);
        }

        if (request.method == 'GET' && path == '/api/v1/owner/context') {
          ownerContextHit = true;
          expect(request.headers['Authorization'], 'Bearer owner-jwt-token');
          return http.Response(
            jsonEncode({
              'userId': 'owner-1',
              'userName': 'Vikram Owner',
              'userRole': 'OWNER',
              'hasOwnerAccess': true,
              'workspaces': [
                {
                  'organization': {
                    'id': 'org-1',
                    'name': 'Iron House Chennai',
                    'baseCurrency': 'INR',
                    'fiscalYearStartMonth': 4,
                  },
                  'roles': ['OWNER'],
                  'permissions': [
                    'ORG_READ',
                    'BRANCH_READ',
                    'BRANCH_CREATE',
                    'DASHBOARD_READ',
                    'AUDIT_READ',
                    'CHANNEL_CONFIG_READ',
                    'CHANNEL_CONFIG_WRITE',
                  ],
                  'hasAllBranchAccess': true,
                  'legalEntities': [
                    {
                      'legalName': 'Iron House Fitness Pvt Ltd',
                      'defaultTaxMode': 'NONE',
                      'defaultTaxRateBps': 0,
                    },
                  ],
                  'branches': branchesList,
                },
              ],
            }),
            200,
          );
        }

        if (request.method == 'GET' &&
            path == '/api/v1/owner/organizations/org-1/overview') {
          expect(request.headers['Authorization'], 'Bearer owner-jwt-token');
          return http.Response(
            jsonEncode({
              'liveFoundationMetrics': {
                'activeBranchesCount': 1,
                'legalEntitiesCount': 1,
                'staffRolesAssignedCount': 2,
                'auditEventsCount': 5,
              },
              'kpiSlots': [
                {
                  'key': 'cash_available',
                  'label': 'Cash Available',
                  'scheduledPhase': 2,
                  'note': 'Requires Phase 2 Accounting setup.',
                },
                {
                  'key': 'monthly_revenue',
                  'label': 'Monthly Revenue',
                  'scheduledPhase': 2,
                  'note': 'Requires Phase 2 Earned Revenue GL.',
                },
              ],
              'todaysActions': [
                {
                  'id': 'a1',
                  'title': 'Messaging Safe-Paused',
                  'detail': 'OpenWA outbound disabled in Phase 1.',
                },
              ],
            }),
            200,
          );
        }

        if (request.method == 'GET' &&
            path == '/api/v1/owner/organizations/org-1/memberships') {
          return http.Response(
            jsonEncode([
              {
                'id': 'mem-1',
                'role': 'OWNER',
                'scopeMode': 'ALL_BRANCHES',
                'user': {'name': 'Vikram Owner'},
              },
            ]),
            200,
          );
        }

        if (request.method == 'GET' &&
            path == '/api/v1/owner/organizations/org-1/messaging/channels') {
          return http.Response(
            jsonEncode({
              'channels': [
                {
                  'id': 'ch-1',
                  'branchId': 'br-1',
                  'channelType': 'WHATSAPP_OPENWA',
                  'engine': 'WWJS',
                  'messagingPaused': true,
                  'branch': {'code': 'ADY-01'},
                },
              ],
            }),
            200,
          );
        }

        if (request.method == 'POST' &&
            path == '/api/v1/owner/organizations/org-1/messaging/mock-probe') {
          return http.Response(
            jsonEncode({
              'provider': 'MockMessagingProvider',
              'liveDispatchActive': false,
              'result': {'accepted': false, 'deliveryState': 'BLOCKED_PAUSED'},
            }),
            201,
          );
        }

        if (request.method == 'POST' &&
            path == '/api/v1/owner/organizations/org-1/branches') {
          final body = jsonDecode(request.body) as Map<String, dynamic>;
          final created = {
            'id': 'br-3',
            'code': body['code'],
            'name': body['name'],
            'city': body['city'] ?? 'Chennai',
            'status': 'ACTIVE',
            'maxCapacity': body['maxCapacity'] ?? 100,
          };
          branchesList = [...branchesList, created];
          return http.Response(jsonEncode(created), 201);
        }

        if (request.method == 'GET' &&
            path == '/api/v1/owner/organizations/org-1/audit-logs') {
          return http.Response(
            jsonEncode({
              'items': [
                {
                  'action': 'BRANCH_CREATE',
                  'resourceType': 'Branch',
                  'outcome': 'ALLOWED',
                  'actor': {'name': 'Vikram Owner'},
                },
              ],
            }),
            200,
          );
        }

        if (path == '/api/v1/exercises/sections' ||
            path == '/api/v1/exercises' ||
            path == '/api/v1/learn/food-logs' ||
            path == '/api/v1/workouts/sessions' ||
            path == '/api/v1/workouts/plans') {
          return http.Response('[]', 200);
        }

        if (path == '/api/v1/nutrition/water') {
          return http.Response(
            jsonEncode({'loggedDate': '2026-12-09', 'totalMl': 0, 'items': []}),
            200,
          );
        }

        return http.Response('[]', 200);
      });

      // 1. Test Pilot Mode default (flag disabled): even OWNER sees Member MainShell, never calls /owner/context
      final pilotDir = Directory('${dir.path}/pilot')..createSync();
      await _pumpAppBoot(
        tester,
        ForgeFitnessApp(
          tokenStore: SecureTokenStore(InMemorySecretDriver()),
          httpClient: client,
          storagePath: pilotDir.path,
          apiBaseUrl: 'https://forge.example/api/v1',
          enableOwnerOverride: false,
        ),
      );
      await _signInOwner(tester);

      expect(find.text('Home'), findsOneWidget);
      expect(find.text('Train'), findsOneWidget);
      expect(ownerContextHit, isFalse);

      // 2. Test Pocket Owner enabled (enableOwnerOverride: true)
      final ownerDir = Directory('${dir.path}/owner')..createSync();
      await tester.runAsync(() async {
        await tester.pumpWidget(const SizedBox.shrink());
        await Future<void>.delayed(const Duration(milliseconds: 20));
        await Hive.close();
      });

      await _pumpAppBoot(
        tester,
        ForgeFitnessApp(
          tokenStore: SecureTokenStore(InMemorySecretDriver()),
          httpClient: client,
          storagePath: ownerDir.path,
          apiBaseUrl: 'https://forge.example/api/v1',
          enableOwnerOverride: true,
        ),
      );
      await _signInOwner(tester);

      expect(ownerContextHit, isTrue);
      expect(find.text('Pocket Owner • Finance OS'), findsOneWidget);
      expect(find.text('Overview'), findsOneWidget);
      expect(find.text('Finance'), findsOneWidget);
      expect(find.text('CRM'), findsOneWidget);
      expect(find.text('Operations'), findsOneWidget);
      expect(find.text('More'), findsOneWidget);
      expect(find.text('Not configured'), findsWidgets);

      // Navigate across all 5 Pocket Owner tabs cleanly at 390x844
      await tester.tap(find.text('Finance'));
      await tester.pumpAndSettle();
      expect(find.text('Fiscal & Currency Profile'), findsOneWidget);

      await tester.tap(find.text('CRM'));
      await tester.pumpAndSettle();
      expect(find.text('Messaging Boundary (OpenWA & IG)'), findsOneWidget);
      await tester.runAsync(() async {
        await tester.tap(find.text('Probe'));
        await Future<void>.delayed(const Duration(milliseconds: 30));
        await tester.pump();
      });
      await tester.pumpAndSettle();
      expect(find.textContaining('BLOCKED_PAUSED'), findsOneWidget);

      await tester.tap(find.text('Operations'));
      await tester.pumpAndSettle();
      expect(find.text('Branches (2)'), findsOneWidget);

      await tester.tap(find.text('More'));
      await tester.pumpAndSettle();
      expect(find.text('Recent Audit Logs (1)'), findsOneWidget);

      // Switch to Member Mode cleanly and verify Member shell mounts
      await tester.runAsync(() async {
        await tester.tap(find.text('Member Mode'));
        for (var i = 0; i < 30; i++) {
          await Future<void>.delayed(const Duration(milliseconds: 10));
          await tester.pump();
        }
      });
      await tester.pumpAndSettle();
      expect(find.text('Train'), findsOneWidget);
      expect(tester.takeException(), isNull);
    },
  );
}
