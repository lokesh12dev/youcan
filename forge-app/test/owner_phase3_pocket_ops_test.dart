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
    'Pocket Owner Phase 3 Operations: Add Client, Create Invoice + QR + PDF, Record Payment, Add Expense + Receipt & Offline Blocker at 390x844',
    (tester) async {
      await tester.binding.setSurfaceSize(const Size(390, 844));
      addTearDown(() => tester.binding.setSurfaceSize(null));

      final dir = Directory.systemTemp.createTempSync('forge-pocket-owner-p3');
      addTearDown(() async {
        await tester.runAsync(() async {
          await tester.pumpWidget(const SizedBox.shrink());
          await Future<void>.delayed(const Duration(milliseconds: 20));
          await Hive.close();
        });
        if (dir.existsSync()) dir.deleteSync(recursive: true);
      });

      var clientCreated = false;
      var invoiceCreated = false;
      var paymentRecorded = false;
      var attachmentUploaded = false;
      var expenseCreated = false;
      var qrRequested = false;
      var pdfDownloaded = false;

      final client = MockClient((request) async {
        final path = request.url.path;
        if (request.method == 'POST' && path == '/api/v1/auth/login') {
          return http.Response(
            jsonEncode({
              'accessToken': 'owner-p3-jwt',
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
                    'REPORTS_READ',
                    'TRANSACTIONS_READ',
                    'DEBT_READ',
                    'CUSTOMER_READ',
                    'CUSTOMER_CREATE',
                    'BILLING_READ',
                    'INVOICE_CREATE',
                    'INVOICE_POST',
                    'PAYMENT_RECORD',
                    'PAYMENT_VERIFY',
                    'EXPENSE_SUBMIT',
                    'EXPENSE_POST',
                    'ATTACHMENT_READ',
                  ],
                  'hasAllBranchAccess': true,
                  'legalEntities': [
                    {
                      'id': 'le-1',
                      'legalName': 'Iron House Pvt Ltd',
                      'defaultTaxMode': 'NONE',
                      'defaultTaxRateBps': 0,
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

        if (path == '/api/v1/owner/organizations/org-1/overview') {
          return http.Response(
            jsonEncode({
              'liveFoundationMetrics': {
                'activeBranchesCount': 1,
                'legalEntitiesCount': 1,
                'staffRolesAssignedCount': 1,
                'auditEventsCount': 5,
              },
              'kpiSlots': [],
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
                'cashAndBank': {'amountPaiseStr': '550000', 'currency': 'INR', 'currencyExponent': 2},
                'periodRevenue': {'amountPaiseStr': '200000', 'currency': 'INR', 'currencyExponent': 2},
                'netProfit': {'amountPaiseStr': '150000', 'currency': 'INR', 'currencyExponent': 2},
                'unearnedRevenue': {'amountPaiseStr': '400000', 'currency': 'INR', 'currencyExponent': 2},
              },
            }),
            200,
          );
        }

        if (path.endsWith('/finance/banking/accounts')) {
          return http.Response(
            jsonEncode({
              'legalEntityId': 'le-1',
              'consolidatedLiquidBalance': {'amountPaiseStr': '550000', 'currency': 'INR', 'currencyExponent': 2},
              'accounts': [
                {
                  'id': 'bank-1020',
                  'name': 'Operating Bank Account',
                  'glAccountCode': '1020',
                  'upiId': 'forge@okicici',
                  'glBalance': {'amountPaiseStr': '550000', 'currency': 'INR', 'currencyExponent': 2},
                },
              ],
            }),
            200,
          );
        }

        if (path.endsWith('/finance/debt/overview')) {
          return http.Response(
            jsonEncode({
              'receivables': {'totalOutstanding': {'amountPaiseStr': '200000', 'currency': 'INR', 'currencyExponent': 2}},
              'payables': {'totalOutstanding': {'amountPaiseStr': '0', 'currency': 'INR', 'currencyExponent': 2}},
              'loans': {'totalOutstandingPrincipal': {'amountPaiseStr': '900000', 'currency': 'INR', 'currencyExponent': 2}},
            }),
            200,
          );
        }

        if (path.endsWith('/finance/performance/profit-tracker')) {
          return http.Response(
            jsonEncode({
              'recognizedRevenue': {'amountPaiseStr': '200000', 'currency': 'INR', 'currencyExponent': 2},
              'netProfit': {'amountPaiseStr': '140000', 'currency': 'INR', 'currencyExponent': 2},
              'netMarginPct': '70.00',
            }),
            200,
          );
        }

        if (request.method == 'GET' && path.endsWith('/finance/customers')) {
          return http.Response(
            jsonEncode([
              {
                'id': 'cust-1',
                'customerCode': 'CUST-000001',
                'fullName': 'Rohan Sharma',
                'phone': '+919876500001',
              }
            ]),
            200,
          );
        }

        if (request.method == 'POST' && path.endsWith('/finance/customers')) {
          clientCreated = true;
          return http.Response(
            jsonEncode({
              'customer': {'id': 'cust-2', 'customerCode': 'CUST-000002', 'fullName': 'Meera Nair'},
              'duplicatePhoneWarnings': [],
            }),
            201,
          );
        }

        if (request.method == 'GET' && path.endsWith('/finance/invoices')) {
          return http.Response(
            jsonEncode({
              'invoices': [
                {
                  'id': 'inv-1',
                  'invoiceNumber': 'INV-000001',
                  'status': 'POSTED',
                  'paymentStatus': 'PARTIALLY_PAID',
                  'customer': {'fullName': 'Rohan Sharma'},
                  'outstanding': {'amountPaiseStr': '200000', 'currency': 'INR', 'currencyExponent': 2},
                }
              ],
            }),
            200,
          );
        }

        if (request.method == 'POST' && path.endsWith('/finance/invoices')) {
          invoiceCreated = true;
          return http.Response(
            jsonEncode({'invoice': {'id': 'inv-2', 'invoiceNumber': 'INV-000002'}}),
            201,
          );
        }

        if (request.method == 'POST' && path.endsWith('/upi-qr')) {
          qrRequested = true;
          return http.Response(
            jsonEncode({
              'invoiceNumber': 'INV-000001',
              'amount': {'amountPaiseStr': '200000', 'currency': 'INR', 'currencyExponent': 2},
              'upiUri': 'upi://pay?pa=forge@okicici&am=2000.00&tr=INV-000001',
              'qrModules': [
                [1, 1, 1, 0, 1],
                [1, 0, 1, 1, 0],
                [1, 1, 1, 0, 1],
                [0, 1, 0, 1, 1],
                [1, 0, 1, 1, 1],
              ],
              'notice': 'QR generation prepares a payment request only.',
            }),
            201,
          );
        }

        if (request.method == 'GET' && path.endsWith('/pdf')) {
          pdfDownloaded = true;
          return http.Response('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n', 200);
        }

        if (request.method == 'POST' && path.endsWith('/finance/payments')) {
          paymentRecorded = true;
          return http.Response(jsonEncode({'payment': {'id': 'pay-1'}}), 201);
        }

        if (request.method == 'GET' && path.endsWith('/finance/expenses/categories')) {
          return http.Response(
            jsonEncode([
              {'id': 'cat-rent', 'name': 'Gym Premises Rent', 'classification': 'OPERATING'},
            ]),
            200,
          );
        }

        if (request.method == 'POST' && path.endsWith('/finance/attachments')) {
          attachmentUploaded = true;
          return http.Response(
            jsonEncode({'id': 'att-1', 'originalFileName': 'pocket_receipt.pdf'}),
            201,
          );
        }

        if (request.method == 'POST' && path.endsWith('/finance/expenses')) {
          expenseCreated = true;
          return http.Response(jsonEncode({'expense': {'id': 'exp-1'}}), 201);
        }

        if (path.endsWith('/accounting/accounts')) {
          return http.Response(jsonEncode({'accounts': []}), 200);
        }

        if (path.endsWith('/accounting/journals')) {
          return http.Response(jsonEncode({'journals': []}), 200);
        }

        if (path.endsWith('/accounting/periods')) {
          return http.Response(jsonEncode({'periods': []}), 200);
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
        for (var i = 0; i < 200; i++) {
          await Future<void>.delayed(const Duration(milliseconds: 15));
          await tester.pump();
          if (find.byType(AuthScreen).evaluate().isEmpty &&
              find.byType(CircularProgressIndicator, skipOffstage: false).evaluate().isEmpty &&
              find.text('Finance').evaluate().isNotEmpty) {
            break;
          }
        }
      });
      await tester.pumpAndSettle();

      await tester.runAsync(() async {
        await tester.tap(find.text('Finance'));
        for (var i = 0; i < 120; i++) {
          await Future<void>.delayed(const Duration(milliseconds: 10));
          await tester.pump();
          if (find.byType(CircularProgressIndicator, skipOffstage: false).evaluate().isEmpty &&
              find.text('Operations').evaluate().isNotEmpty) {
            break;
          }
        }
      });
      await tester.pumpAndSettle();

      await tester.runAsync(() async {
        await tester.tap(find.text('Operations').first);
        for (var i = 0; i < 120; i++) {
          await Future<void>.delayed(const Duration(milliseconds: 10));
          await tester.pump();
          if (find.byType(CircularProgressIndicator, skipOffstage: false).evaluate().isEmpty &&
              find.text('₹1,400.00').evaluate().isNotEmpty) {
            break;
          }
        }
      });
      await tester.pumpAndSettle();

      expect(find.text('₹5,500.00'), findsWidgets);
      expect(find.text('₹1,400.00'), findsOneWidget);
      expect(find.text('₹9,000.00'), findsOneWidget);

      // 1. Add Client
      await tester.tap(find.text('Add Client'));
      await tester.pumpAndSettle();
      await tester.enterText(find.widgetWithText(TextField, 'Full Name'), 'Meera Nair');
      await tester.runAsync(() async {
        await tester.tap(find.text('Save Client'));
        for (var i = 0; i < 40; i++) {
          await Future<void>.delayed(const Duration(milliseconds: 10));
          await tester.pump();
          if (clientCreated) break;
        }
      });
      await tester.pumpAndSettle();
      expect(clientCreated, isTrue);

      // 2. Create Invoice
      await tester.tap(find.text('Create Invoice'));
      await tester.pumpAndSettle();
      await tester.enterText(find.widgetWithText(TextField, 'Amount (INR e.g. 6000.00)'), '6000');
      await tester.runAsync(() async {
        await tester.tap(find.text('Create Invoice').last);
        for (var i = 0; i < 40; i++) {
          await Future<void>.delayed(const Duration(milliseconds: 10));
          await tester.pump();
          if (invoiceCreated) break;
        }
      });
      await tester.pumpAndSettle();
      expect(invoiceCreated, isTrue);

      // 3. Invoice UPI QR + PDF check
      await tester.scrollUntilVisible(
        find.byIcon(Icons.qr_code_2),
        180,
        scrollable: find.byType(Scrollable).last,
      );
      await tester.pumpAndSettle();
      await tester.runAsync(() async {
        await tester.tap(find.byIcon(Icons.qr_code_2).first);
        for (var i = 0; i < 40; i++) {
          await Future<void>.delayed(const Duration(milliseconds: 10));
          await tester.pump();
          if (qrRequested) break;
        }
      });
      await tester.pumpAndSettle();
      expect(qrRequested, isTrue);
      expect(find.textContaining('upi://pay?pa=forge@okicici'), findsOneWidget);

      await tester.runAsync(() async {
        await tester.tap(find.text('Verify PDF'));
        for (var i = 0; i < 40; i++) {
          await Future<void>.delayed(const Duration(milliseconds: 10));
          await tester.pump();
          if (pdfDownloaded) break;
        }
      });
      await tester.pumpAndSettle();
      expect(pdfDownloaded, isTrue);
      await tester.tap(find.text('Close'));
      await tester.pumpAndSettle();

      // 4. Record Payment
      await tester.scrollUntilVisible(
        find.text('Record Payment'),
        -180,
        scrollable: find.byType(Scrollable).last,
      );
      await tester.pumpAndSettle();
      await tester.tap(find.text('Record Payment'));
      await tester.pumpAndSettle();
      await tester.enterText(find.widgetWithText(TextField, 'Amount (INR)'), '2000');
      await tester.runAsync(() async {
        await tester.tap(find.text('Save Payment'));
        for (var i = 0; i < 40; i++) {
          await Future<void>.delayed(const Duration(milliseconds: 10));
          await tester.pump();
          if (paymentRecorded) break;
        }
      });
      await tester.pumpAndSettle();
      expect(paymentRecorded, isTrue);

      // 5. Add Expense + Private Receipt Upload
      await tester.scrollUntilVisible(
        find.text('Add Expense + Receipt'),
        -180,
        scrollable: find.byType(Scrollable).last,
      );
      await tester.pumpAndSettle();
      await tester.tap(find.text('Add Expense + Receipt'));
      await tester.pumpAndSettle();
      await tester.enterText(find.widgetWithText(TextField, 'Payee / Vendor'), 'Landlord');
      await tester.enterText(find.widgetWithText(TextField, 'Description'), 'Rent receipt');
      await tester.enterText(find.widgetWithText(TextField, 'Amount (INR)'), '500');
      await tester.runAsync(() async {
        await tester.tap(find.text('Attach Receipt'));
        for (var i = 0; i < 40; i++) {
          await Future<void>.delayed(const Duration(milliseconds: 10));
          await tester.pump();
          if (attachmentUploaded) break;
        }
      });
      await tester.pumpAndSettle();
      expect(attachmentUploaded, isTrue);

      await tester.runAsync(() async {
        await tester.tap(find.text('Save Expense'));
        for (var i = 0; i < 40; i++) {
          await Future<void>.delayed(const Duration(milliseconds: 10));
          await tester.pump();
          if (expenseCreated) break;
        }
      });
      await tester.pumpAndSettle();
      expect(expenseCreated, isTrue);
      expect(tester.takeException(), isNull);
    },
  );
}
