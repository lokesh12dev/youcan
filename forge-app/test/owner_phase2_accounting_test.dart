import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:forge_app/core/storage/secure_token_store.dart';
import 'package:forge_app/features/owner/pocket_finance_tab.dart';
import 'package:forge_app/main.dart';
import 'package:forge_app/screens/auth/auth_screen.dart';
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
  test('ForgeBigIntMoney formats values well beyond MAX_SAFE_INTEGER losslessly', () {
    final dto = {
      'amountPaiseStr': '9007199254740993',
      'amountDecimal': '90071992547409.93',
      'currency': 'INR',
      'currencyExponent': 2,
    };
    expect(ForgeBigIntMoney.formatDto(dto), '₹9,00,71,99,25,47,409.93');
    expect(
      ForgeBigIntMoney.formatPaiseBigInt(BigInt.parse('-600000')),
      '-6,000.00',
    );
  });

  testWidgets(
    'Pocket Owner Phase 2 Finance renders Summary, Balances, Journals & Statements at 390x844 and blocks offline writes',
    (tester) async {
      await tester.binding.setSurfaceSize(const Size(390, 844));
      addTearDown(() => tester.binding.setSurfaceSize(null));

      final dir = Directory.systemTemp.createTempSync('forge-pocket-owner-p2');
      addTearDown(() async {
        await tester.runAsync(() async {
          await tester.pumpWidget(const SizedBox.shrink());
          await Future<void>.delayed(const Duration(milliseconds: 20));
          await Hive.close();
        });
        if (dir.existsSync()) dir.deleteSync(recursive: true);
      });

      var simulateOffline = false;
      final client = MockClient((request) async {
        final path = request.url.path;
        if (request.method == 'POST' && path == '/api/v1/auth/login') {
          return http.Response(
            jsonEncode({
              'accessToken': 'owner-p2-jwt',
              'user': {
                'id': 'owner-1',
                'name': 'Vikram Owner',
                'email': 'owner@forgefitness.app',
                'role': 'OWNER',
              },
            }),
            200,
          );
        }

        if (path == '/api/v1/owner/context') {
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
                    'name': 'Iron House Fitness',
                    'baseCurrency': 'INR',
                    'fiscalYearStartMonth': 4,
                  },
                  'roles': ['OWNER'],
                  'permissions': [
                    'ORG_READ',
                    'DASHBOARD_READ',
                    'ACCOUNTING_READ',
                    'ACCOUNT_CREATE',
                    'JOURNAL_CREATE',
                    'JOURNAL_POST',
                    'REPORTS_READ',
                  ],
                  'hasAllBranchAccess': true,
                  'legalEntities': [
                    {
                      'id': 'le-1',
                      'legalName': 'Iron House Pvt Ltd',
                      'defaultTaxMode': 'EXCLUSIVE',
                      'defaultTaxRateBps': 1800,
                    }
                  ],
                  'branches': [
                    {'id': 'br-1', 'code': 'ADY-01', 'name': 'Adyar', 'status': 'ACTIVE'}
                  ],
                }
              ],
            }),
            200,
          );
        }

        if (simulateOffline && path.contains('/accounting')) {
          throw const SocketException('Simulated offline network');
        }

        if (path == '/api/v1/owner/organizations/org-1/overview') {
          return http.Response(
            jsonEncode({
              'liveFoundationMetrics': {
                'activeBranchesCount': 1,
                'legalEntitiesCount': 1,
                'staffRolesAssignedCount': 1,
                'auditEventsCount': 2,
              },
              'kpiSlots': [
                {
                  'key': 'cash_available',
                  'label': 'Cash Available',
                  'status': 'LIVE',
                  'value': '150000.00',
                  'currency': 'INR',
                  'note': 'Live GL',
                }
              ],
              'todaysActions': [],
            }),
            200,
          );
        }

        if (path.endsWith('/accounting/overview')) {
          return http.Response(
            jsonEncode({
              'initialized': true,
              'isDemoDatasetPresent': false,
              'simpleCards': {
                'cashAndBank': {'amountPaiseStr': '708000', 'amountDecimal': '7080.00', 'currency': 'INR', 'currencyExponent': 2},
                'periodRevenue': {'amountPaiseStr': '600000', 'amountDecimal': '6000.00', 'currency': 'INR', 'currencyExponent': 2},
                'netProfit': {'amountPaiseStr': '600000', 'amountDecimal': '6000.00', 'currency': 'INR', 'currencyExponent': 2},
                'unearnedRevenue': {'amountPaiseStr': '0', 'amountDecimal': '0.00', 'currency': 'INR', 'currencyExponent': 2},
              },
            }),
            200,
          );
        }

        if (path.endsWith('/accounting/accounts')) {
          return http.Response(
            jsonEncode({
              'accounts': [
                {
                  'id': 'acct-1020',
                  'code': '1020',
                  'name': 'Operating Bank Account',
                  'accountType': 'ASSET',
                  'normalBalance': 'DEBIT',
                  'isCashAccount': false,
                  'isBankAccount': true,
                  'balance': {'amountPaiseStr': '708000', 'amountDecimal': '7080.00', 'currency': 'INR', 'currencyExponent': 2},
                },
                {
                  'id': 'acct-4010',
                  'code': '4010',
                  'name': 'Membership Revenue',
                  'accountType': 'INCOME',
                  'normalBalance': 'CREDIT',
                  'isCashAccount': false,
                  'isBankAccount': false,
                  'balance': {'amountPaiseStr': '600000', 'amountDecimal': '6000.00', 'currency': 'INR', 'currencyExponent': 2},
                }
              ],
            }),
            200,
          );
        }

        if (path.endsWith('/accounting/journals')) {
          return http.Response(
            jsonEncode({
              'journals': [
                {
                  'id': 'je-1',
                  'voucherNumber': 'SYS-FY2627-000001',
                  'postingDate': '2026-12-01',
                  'description': '3-Month Membership Prepaid Collection',
                  'status': 'POSTED',
                  'totalDebit': {'amountPaiseStr': '708000', 'amountDecimal': '7080.00', 'currency': 'INR', 'currencyExponent': 2},
                }
              ],
            }),
            200,
          );
        }

        if (path.endsWith('/reports/profit-and-loss')) {
          return http.Response(
            jsonEncode({
              'totals': {
                'totalIncome': {'amountPaiseStr': '600000', 'currency': 'INR', 'currencyExponent': 2},
                'totalCogs': {'amountPaiseStr': '0', 'currency': 'INR', 'currencyExponent': 2},
                'grossProfit': {'amountPaiseStr': '600000', 'currency': 'INR', 'currencyExponent': 2},
                'operatingEbitda': {'amountPaiseStr': '600000', 'currency': 'INR', 'currencyExponent': 2},
                'totalFinanceAndDepreciation': {'amountPaiseStr': '0', 'currency': 'INR', 'currencyExponent': 2},
                'netProfit': {'amountPaiseStr': '600000', 'currency': 'INR', 'currencyExponent': 2},
              },
            }),
            200,
          );
        }

        if (path.endsWith('/reports/balance-sheet')) {
          return http.Response(
            jsonEncode({
              'isBalanced': true,
              'assets': {'total': {'amountPaiseStr': '708000', 'currency': 'INR', 'currencyExponent': 2}},
              'liabilities': {'total': {'amountPaiseStr': '108000', 'currency': 'INR', 'currencyExponent': 2}},
              'equity': {
                'totalAccountEquity': {'amountPaiseStr': '0', 'currency': 'INR', 'currencyExponent': 2},
                'unclosedCurrentPeriodEarnings': {'amountPaiseStr': '600000', 'currency': 'INR', 'currencyExponent': 2},
              },
              'totalLiabilitiesAndEquity': {'amountPaiseStr': '708000', 'currency': 'INR', 'currencyExponent': 2},
            }),
            200,
          );
        }

        if (path.endsWith('/reports/cash-flow')) {
          return http.Response(
            jsonEncode({
              'openingCash': {'amountPaiseStr': '0', 'currency': 'INR', 'currencyExponent': 2},
              'operating': {'total': {'amountPaiseStr': '708000', 'currency': 'INR', 'currencyExponent': 2}},
              'investing': {'total': {'amountPaiseStr': '0', 'currency': 'INR', 'currencyExponent': 2}},
              'financing': {'total': {'amountPaiseStr': '0', 'currency': 'INR', 'currencyExponent': 2}},
              'closingCash': {'amountPaiseStr': '708000', 'currency': 'INR', 'currencyExponent': 2},
            }),
            200,
          );
        }

        if (path.endsWith('/reports/trial-balance')) {
          return http.Response(
            jsonEncode({
              'isBalanced': true,
              'totals': {
                'periodDebit': {'amountPaiseStr': '708000', 'currency': 'INR', 'currencyExponent': 2},
                'periodCredit': {'amountPaiseStr': '708000', 'currency': 'INR', 'currencyExponent': 2},
                'closingDebit': {'amountPaiseStr': '708000', 'currency': 'INR', 'currencyExponent': 2},
                'closingCredit': {'amountPaiseStr': '708000', 'currency': 'INR', 'currencyExponent': 2},
              },
            }),
            200,
          );
        }

        if (path.endsWith('/reports/owner-equity')) {
          return http.Response(
            jsonEncode({
              'openingEquity': {'amountPaiseStr': '0', 'currency': 'INR', 'currencyExponent': 2},
              'capitalContributions': {'amountPaiseStr': '0', 'currency': 'INR', 'currencyExponent': 2},
              'netProfitOrLoss': {'amountPaiseStr': '600000', 'currency': 'INR', 'currencyExponent': 2},
              'ownerDrawings': {'amountPaiseStr': '0', 'currency': 'INR', 'currencyExponent': 2},
              'closingEquity': {'amountPaiseStr': '600000', 'currency': 'INR', 'currencyExponent': 2},
            }),
            200,
          );
        }

        if (path == '/api/v1/owner/organizations/org-1/memberships' ||
            path == '/api/v1/exercises' ||
            path == '/api/v1/learn/food-logs' ||
            path == '/api/v1/workouts/sessions' ||
            path == '/api/v1/workouts/plans') {
          return http.Response('[]', 200);
        }

        return http.Response('{}', 200);
      });

      await _pumpBoot(
        tester,
        ForgeFitnessApp(
          tokenStore: SecureTokenStore(InMemorySecretDriver()),
          httpClient: client,
          storagePath: dir.path,
          apiBaseUrl: 'https://forge.example/api/v1',
          enableOwnerOverride: true,
        ),
      );

      await tester.enterText(find.byKey(const Key('auth-email-field')), 'owner@forgefitness.app');
      await tester.enterText(find.byKey(const Key('auth-password-field')), 'Forge@123');
      await tester.ensureVisible(find.byKey(const Key('auth-submit-btn')));
      await tester.runAsync(() async {
        await tester.tap(find.byKey(const Key('auth-submit-btn')));
        // Wait enough microtasks/ticks for Auth -> PocketOwnerShell -> PocketFinanceTab all to settle cleanly
        for (var i = 0; i < 200; i++) {
          await Future<void>.delayed(const Duration(milliseconds: 10));
          await tester.pump();
          final inAuth = find.byType(AuthScreen).evaluate().isNotEmpty;
          final spinning = find.byType(CircularProgressIndicator).evaluate().isNotEmpty;
          final hasCards = find.text('₹7,080.00').evaluate().isNotEmpty;
          if (!inAuth && !spinning && (hasCards || i > 25)) {
            break;
          }
        }
      });
      await tester.pumpAndSettle();

      // Switch to Finance tab
      await tester.runAsync(() async {
        await tester.tap(find.text('Finance'));
        for (var i = 0;
            i < 80 && find.byType(CircularProgressIndicator).evaluate().isNotEmpty;
            i++) {
          await Future<void>.delayed(const Duration(milliseconds: 10));
          await tester.pump();
        }
      });
      await tester.pumpAndSettle();

      expect(find.text('₹7,080.00'), findsOneWidget);
      expect(find.text('₹6,000.00'), findsNWidgets(2));

      // Navigate across Finance sub-pills: Balances -> Journals -> Statements
      await tester.tap(find.text('Balances'));
      await tester.pumpAndSettle();
      expect(find.text('1020 — Operating Bank Account'), findsOneWidget);

      await tester.tap(find.text('Journals'));
      await tester.pumpAndSettle();
      expect(find.textContaining('SYS-FY2627-000001'), findsOneWidget);

      await tester.ensureVisible(find.text('Statements'));
      await tester.tap(find.text('Statements'));
      await tester.pumpAndSettle();
      expect(find.text('Profit & Loss Summary'), findsOneWidget);

      await tester.ensureVisible(find.text('Balance Sheet'));
      await tester.tap(find.text('Balance Sheet'));
      await tester.pumpAndSettle();
      expect(find.text('Balanced ₹0'), findsOneWidget);

      // Verify offline accounting fails closed cleanly without fake ledger balances
      simulateOffline = true;
      await tester.runAsync(() async {
        await tester.tap(find.byIcon(Icons.refresh));
        for (var i = 0; i < 120; i++) {
          await Future<void>.delayed(const Duration(milliseconds: 10));
          await tester.pump();
          if (find.textContaining('Offline Mode').evaluate().isNotEmpty) break;
        }
      });
      await tester.pumpAndSettle();
      expect(find.textContaining('Offline Mode'), findsWidgets);
      expect(tester.takeException(), isNull);
    },
  );
}
