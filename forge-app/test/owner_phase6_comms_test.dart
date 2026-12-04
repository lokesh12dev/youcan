import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:forge_app/features/owner/pocket_inbox_panel.dart';
import 'package:forge_app/services/api_client.dart';
import 'package:forge_app/theme/forge_theme.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

void main() {
  testWidgets(
    'Phase 6 PocketInboxPanel renders @lid & phone conversations, opens thread, sends reply & internal note, and triggers e-bill PDF send at 390x844',
    (tester) async {
      await tester.binding.setSurfaceSize(const Size(390, 844));
      addTearDown(() => tester.binding.setSurfaceSize(null));

      var replySent = false;
      var noteSaved = false;
      var docSent = false;
      var pauseToggled = false;

      final mockHttp = MockClient((req) async {
        final path = req.url.path;
        if (path.endsWith('/communication/channels')) {
          return http.Response(
            jsonEncode({
              'policy': {'globalPauseActive': pauseToggled},
              'runtimeFlags': {'openWaLiveEnabled': false, 'instagramLiveEnabled': false},
              'accounts': [
                {
                  'id': 'ch-1',
                  'displayName': 'Branch 1 Mock WA',
                  'providerMode': 'MOCK',
                  'isDefaultForOrg': true,
                },
              ],
            }),
            200,
          );
        }
        if (path.endsWith('/communication/emergency-pause')) {
          pauseToggled = true;
          return http.Response(jsonEncode({'globalPauseActive': true}), 201);
        }
        if (path.endsWith('/communication/templates')) {
          return http.Response(
            jsonEncode({
              'templates': [
                {
                  'id': 'tpl-1',
                  'code': 'INVOICE_NOTICE_EN',
                  'status': 'APPROVED',
                  'versions': [
                    {'id': 'v1', 'bodyText': 'Hi {{MemberName}}, welcome to {{GymName}}!'},
                  ],
                },
              ],
            }),
            200,
          );
        }
        if (path.endsWith('/communication/conversations')) {
          return http.Response(
            jsonEncode({
              'conversations': [
                {
                  'id': 'conv-1',
                  'title': 'Priya Menon',
                  'externalThreadId': '919840077701@c.us',
                  'status': 'OPEN',
                  'unreadCount': 2,
                  'isSimulated': true,
                  'lastMessagePreview': 'Hi, what is the fee for three months?',
                  'contact': {
                    'fullName': 'Priya Menon',
                    'displayPhone': '+91 98400 77701',
                    'senderLid': null,
                  },
                },
                {
                  'id': 'conv-2',
                  'title': 'Privacy User',
                  'externalThreadId': '77889911@lid',
                  'status': 'OPEN',
                  'unreadCount': 0,
                  'isSimulated': false,
                  'lastMessagePreview': 'PT slots at OMR?',
                  'contact': {
                    'fullName': 'Privacy User',
                    'displayPhone': null,
                    'senderLid': '77889911@lid',
                  },
                },
              ],
            }),
            200,
          );
        }
        if (path.endsWith('/communication/conversations/conv-1')) {
          return http.Response(
            jsonEncode({
              'conversation': {
                'id': 'conv-1',
                'title': 'Priya Menon',
                'externalThreadId': '919840077701@c.us',
                'status': 'OPEN',
              },
              'messages': [
                {
                  'id': 'm-1',
                  'direction': 'INBOUND',
                  'isInternalNote': false,
                  'senderDisplay': 'Priya Menon',
                  'bodyText': 'Hi, what is the fee for three months?',
                  'state': 'DELIVERED',
                },
                if (replySent)
                  {
                    'id': 'm-2',
                    'direction': 'OUTBOUND',
                    'isInternalNote': false,
                    'bodyText': 'Our 3-Month plan is Rs. 6,000.',
                    'state': 'PROVIDER_ACCEPTED',
                  },
                if (noteSaved)
                  {
                    'id': 'm-3',
                    'direction': 'OUTBOUND',
                    'isInternalNote': true,
                    'bodyText': 'Internal note: evening batch.',
                    'state': 'DELIVERED',
                  },
              ],
              'customerContext': {
                'invoices': [
                  {'id': 'inv-1', 'invoiceNumber': 'INV-2026-0001'},
                ],
              },
            }),
            200,
          );
        }
        if (path.endsWith('/communication/conversations/conv-1/messages')) {
          final body = jsonDecode(req.body) as Map<String, dynamic>;
          if (body['isInternalNote'] == true) {
            noteSaved = true;
          } else {
            replySent = true;
          }
          return http.Response(jsonEncode({'message': {'id': 'm-x'}}), 201);
        }
        if (path.endsWith('/communication/queue/process')) {
          return http.Response(jsonEncode({'processedCount': 1}), 201);
        }
        if (path.endsWith('/communication/documents/send')) {
          final body = jsonDecode(req.body) as Map<String, dynamic>;
          if (body['previewOnly'] == true) {
            return http.Response(
              jsonEncode({
                'previewOnly': true,
                'pdfFileName': 'INV-2026-0001.pdf',
                'recipientName': 'Priya Menon',
                'recipientMasked': '91****7701',
                'renderedMessage': 'Dear Priya Menon, invoice INV-2026-0001 is INR 6000.00.',
                'eligibility': {'eligible': true},
                'householdConflict': null,
              }),
              201,
            );
          }
          docSent = true;
          return http.Response(jsonEncode({'zeroGlMutationVerified': true}), 201);
        }
        return http.Response(jsonEncode({}), 200);
      });

      final api = ForgeApiClient(baseUrl: 'http://127.0.0.1:3045/api/v1', httpClient: mockHttp);

      await tester.pumpWidget(
        MaterialApp(
          theme: buildForgeTheme(),
          home: Scaffold(
            body: SingleChildScrollView(
              padding: const EdgeInsets.all(12),
              child: PocketInboxPanel(
                api: api,
                orgId: 'org-1',
                branchId: 'br-1',
                hasPermission: (_) => true,
              ),
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();

      // Verify both regular E.164 and @lid conversations render cleanly
      expect(find.text('Priya Menon'), findsOneWidget);
      expect(find.textContaining('2 unread'), findsOneWidget);
      expect(find.textContaining('LID: 77889911@lid'), findsOneWidget);

      // Pause All emergency toggle works cleanly
      await tester.tap(find.text('Pause All'));
      await tester.pumpAndSettle();
      expect(pauseToggled, isTrue);
      expect(find.text('GLOBAL PAUSE ACTIVE'), findsOneWidget);

      // Open Priya Menon conversation thread
      await tester.tap(find.text('Priya Menon'));
      await tester.pumpAndSettle();
      expect(find.text('Send INV-2026-0001 PDF'), findsOneWidget);

      // Send external WhatsApp reply
      await tester.enterText(
        find.widgetWithText(TextField, 'Reply via Business Inbox...'),
        'Our 3-Month plan is Rs. 6,000.',
      );
      await tester.tap(find.byIcon(Icons.send));
      await tester.pumpAndSettle();
      expect(replySent, isTrue);
      expect(find.text('PROVIDER_ACCEPTED'), findsOneWidget);

      // Toggle Internal Note & save
      await tester.tap(find.text('Internal Note'));
      await tester.pumpAndSettle();
      await tester.enterText(
        find.widgetWithText(TextField, 'Internal staff note...'),
        'Internal note: evening batch.',
      );
      await tester.tap(find.byIcon(Icons.send));
      await tester.pumpAndSettle();
      expect(noteSaved, isTrue);
      expect(find.text('INTERNAL NOTE'), findsOneWidget);

      // Open Send Invoice PDF to WhatsApp sheet
      await tester.tap(find.text('Send INV-2026-0001 PDF'));
      await tester.pumpAndSettle();
      expect(find.textContaining('Zero GL Impact'), findsOneWidget);
      await tester.tap(find.text('Queue & Send PDF to WhatsApp'));
      await tester.pumpAndSettle();
      expect(docSent, isTrue);

      expect(tester.takeException(), isNull);
    },
  );
}
