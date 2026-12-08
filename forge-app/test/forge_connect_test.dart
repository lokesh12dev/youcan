import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:forge_app/core/storage/offline_vault.dart';
import 'package:forge_app/core/storage/secure_token_store.dart';
import 'package:forge_app/models/user_role.dart';
import 'package:forge_app/screens/space/space_tab.dart';
import 'package:forge_app/services/api_client.dart';
import 'package:forge_app/theme/forge_theme.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

void main() {
  testWidgets(
      'FORGE Connect Client <-> Trainer chat supports check-in, reactions, quote-reply, offline retry & cursor pagination at 390x844',
      (tester) async {
    await tester.binding.setSurfaceSize(const Size(390, 844));
    addTearDown(() => tester.binding.setSurfaceSize(null));

    var serverOffline = false;
    var readCalled = false;
    String? reactedEmoji;
    String? replyTargetId;
    Map<String, dynamic>? submittedCheckIn;
    var paginationRequestedBefore = false;

    final threadMessages = List.generate(40, (idx) {
      return <String, dynamic>{
        'id': 'msg-$idx',
        'gymId': 'gym-1',
        'senderId': (idx.isEven || idx == 39) ? 'trainer-1' : 'client-1',
        'receiverId': (idx.isEven || idx == 39) ? 'client-1' : 'trainer-1',
        'type': idx == 39 ? 'WORKOUT_CARD' : 'TEXT',
        'body': idx == 39 ? 'Upper Power Plan ready' : 'Message #$idx',
        'createdAt': '2026-12-07T0${idx ~/ 10}:${(idx % 10).toString().padLeft(2, '0')}:00.000Z',
        'readAt': idx < 39 ? '2026-12-07T10:00:00.000Z' : null,
        'reactionsJson': null,
      };
    });

    final api = ForgeApiClient(
      baseUrl: 'https://forge.example/api/v1',
      tokenProvider: () async => 'client-jwt',
      httpClient: MockClient((req) async {
        final p = req.url.path;
        if (p.endsWith('/space/unread-count')) {
          return http.Response(jsonEncode({'unreadCount': 1, 'bySender': {'trainer-1': 1}}), 200);
        }
        if (p.endsWith('/space/member/coaches')) {
          return http.Response(
            jsonEncode([
              {
                'membershipId': 'm-1',
                'gymId': 'gym-1',
                'gymName': 'FORGE Downtown',
                'trainerId': 'trainer-1',
                'trainerName': 'Coach Vikram',
              }
            ]),
            200,
          );
        }
        if (req.method == 'GET' && p.endsWith('/space/messages')) {
          if (req.url.queryParameters['before'] != null) {
            paginationRequestedBefore = true;
            return http.Response(
              jsonEncode([
                {
                  'id': 'msg-older-1',
                  'gymId': 'gym-1',
                  'senderId': 'trainer-1',
                  'receiverId': 'client-1',
                  'type': 'TEXT',
                  'body': 'Older archive greeting',
                  'createdAt': '2026-12-06T08:00:00.000Z',
                  'readAt': '2026-12-06T09:00:00.000Z',
                }
              ]),
              200,
            );
          }
          return http.Response(jsonEncode(threadMessages), 200);
        }
        if (req.method == 'POST' && p.contains('/space/messages/') && p.endsWith('/read')) {
          readCalled = true;
          return http.Response(
            jsonEncode({...threadMessages.last, 'readAt': '2026-12-07T12:00:00.000Z'}),
            200,
          );
        }
        if (req.method == 'POST' && p.contains('/space/messages/') && p.endsWith('/react')) {
          final body = jsonDecode(req.body) as Map<String, dynamic>;
          reactedEmoji = body['emoji']?.toString();
          return http.Response(
            jsonEncode({
              ...threadMessages.last,
              'reactionsJson': jsonEncode([
                {'userId': 'client-1', 'emoji': reactedEmoji}
              ]),
            }),
            201,
            headers: {'content-type': 'application/json; charset=utf-8'},
          );
        }
        if (req.method == 'POST' && p.endsWith('/space/messages')) {
          if (serverOffline) {
            throw const SocketException('Simulated offline');
          }
          final body = jsonDecode(req.body) as Map<String, dynamic>;
          replyTargetId = body['replyToMessageId']?.toString();
          final created = {
            'id': 'msg-new-${threadMessages.length}',
            'gymId': 'gym-1',
            'senderId': 'client-1',
            'receiverId': 'trainer-1',
            'type': body['type'] ?? 'TEXT',
            'body': body['body'],
            'replyToMessageId': replyTargetId,
            'createdAt': '2026-12-07T12:30:00.000Z',
          };
          threadMessages.add(created);
          return http.Response(jsonEncode(created), 201);
        }
        if (req.method == 'POST' && p.endsWith('/space/member/check-ins')) {
          submittedCheckIn = jsonDecode(req.body) as Map<String, dynamic>;
          final created = {
            'id': 'msg-ci-1',
            'gymId': 'gym-1',
            'senderId': 'client-1',
            'receiverId': 'trainer-1',
            'type': 'CHECKIN',
            'body': 'Weekly Check-In · Adherence ${submittedCheckIn!['adherenceScore']}/10',
            'createdAt': '2026-12-07T12:31:00.000Z',
          };
          threadMessages.add(created);
          return http.Response(jsonEncode({'checkIn': {'id': 'ci-1'}}), 201);
        }
        return http.Response(jsonEncode({}), 200);
      }),
    );

    final vault = OfflineVault(tokenStore: SecureTokenStore(InMemorySecretDriver()));
    final session = ForgeSession(
      userId: 'client-1',
      userName: 'Aarav Sharma',
      role: UserRole.client,
      onboardingCompleted: true,
    );

    await tester.pumpWidget(
      MaterialApp(
        theme: buildForgeDarkTheme(),
        home: Scaffold(
          body: SpaceTab(
            api: api,
            session: session,
            vault: vault,
            enableSocket: false,
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('YOUCAN Connect'), findsOneWidget);
    expect(find.textContaining('Coach Vikram'), findsOneWidget);
    expect(readCalled, isTrue);

    // 1. Cursor pagination ("Load earlier messages")
    await tester.scrollUntilVisible(
      find.byKey(const Key('space-load-earlier-btn')),
      400,
      scrollable: find.byType(Scrollable).first,
    );
    await tester.tap(find.byKey(const Key('space-load-earlier-btn')));
    await tester.pumpAndSettle();
    expect(paginationRequestedBefore, isTrue);
    expect(find.text('Older archive greeting'), findsOneWidget);

    // Scroll back down to latest message
    await tester.scrollUntilVisible(
      find.text('Upper Power Plan ready'),
      500,
      scrollable: find.byType(Scrollable).first,
    );

    // 2. Long-press contextual reaction (no permanent clutter row) + quote reply
    await tester.longPress(find.text('Upper Power Plan ready'));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('space-react-🔥-msg-39')));
    await tester.pumpAndSettle();
    expect(reactedEmoji, '🔥');

    await tester.longPress(find.text('Upper Power Plan ready'));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('space-reply-action-msg-39')));
    await tester.pumpAndSettle();

    // 3. Offline send queues replyToMessageId + retries cleanly when back online
    serverOffline = true;
    await tester.enterText(
      find.byKey(const Key('space-composer-input')),
      'Queued offline note',
    );
    await tester.tap(find.byKey(const Key('space-send-btn')));
    await tester.pumpAndSettle();
    expect(find.text('Queued offline'), findsOneWidget);

    serverOffline = false;
    await tester.scrollUntilVisible(
      find.text('Retry'),
      400,
      scrollable: find.byType(Scrollable).first,
    );
    await tester.drag(find.byType(ListView), const Offset(0, -300));
    await tester.pumpAndSettle();
    await tester.ensureVisible(find.text('Retry'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Retry'));
    await tester.pumpAndSettle();
    expect(replyTargetId, 'msg-39');
    expect(find.text('Queued offline note'), findsOneWidget);

    // 4. Submit Weekly Check-In
    await tester.tap(find.byKey(const Key('space-checkin-btn')));
    await tester.pumpAndSettle();
    await tester.enterText(find.byKey(const Key('checkin-weight-input')), '73.8');
    await tester.enterText(find.byKey(const Key('checkin-notes-input')), 'Great pumps!');
    await tester.tap(find.byKey(const Key('checkin-submit-btn')));
    await tester.pumpAndSettle();
    expect(submittedCheckIn?['weightKg'], 73.8);
    expect(submittedCheckIn?['notes'], 'Great pumps!');
  });
}
