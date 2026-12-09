import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:forge_app/core/storage/secure_token_store.dart';
import 'package:forge_app/main.dart';
import 'package:forge_app/screens/auth/auth_screen.dart';
import 'package:forge_app/services/api_client.dart';
import 'package:hive_ce/hive.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

final _identifier = find.byKey(const Key('auth-email-field'));
final _password = find.byKey(const Key('auth-password-field'));
final _submit = find.byKey(const Key('auth-submit-btn'));

const _user = {'id': 'member-1', 'name': 'Test Member', 'role': 'CLIENT'};

http.Response _authResponse() => http.Response(
  jsonEncode({'user': _user, 'accessToken': 'test-token'}),
  201,
);

http.Response _fallbackResponse(http.Request request) {
  if (request.url.path.endsWith('/nutrition/water')) {
    return http.Response(
      jsonEncode({'loggedDate': '2026-12-09', 'totalMl': 0, 'items': []}),
      200,
    );
  }
  return http.Response('[]', 200);
}

Future<void> _tap(WidgetTester tester, Finder finder) async {
  await tester.ensureVisible(finder);
  await tester.tap(finder);
  await tester.pumpAndSettle();
}

void main() {
  testWidgets('login fits compact phone, hides unconfigured OAuth, and runs Email OTP recovery', (
    tester,
  ) async {
    await tester.binding.setSurfaceSize(const Size(375, 812));
    addTearDown(() => tester.binding.setSurfaceSize(null));

    var otpRequested = false;
    var passwordResetCalled = false;
    var authed = false;
    final api = ForgeApiClient(
      baseUrl: 'https://forge.example/api/v1',
      httpClient: MockClient((request) async {
        if (request.url.path == '/api/v1/auth/otp/request') {
          otpRequested = true;
          return http.Response(
            jsonEncode({'sent': true, 'channel': 'EMAIL', 'devOtpPreview': '123456'}),
            201,
          );
        }
        if (request.url.path == '/api/v1/auth/otp/reset-password') {
          passwordResetCalled = true;
          return _authResponse();
        }
        fail('Unexpected call to ${request.url.path}');
      }),
    );

    await tester.pumpWidget(
      MaterialApp(
        home: AuthScreen(
          api: api,
          onAuthenticated: (_, _, _) async {
            authed = true;
          },
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('YOUCAN'), findsOneWidget);
    expect(find.text('Welcome back'), findsOneWidget);
    expect(_submit.hitTestable(), findsOneWidget);
    // Unconfigured Apple/Google OAuth buttons must remain hidden from normal users
    expect(find.text('Continue with Apple'), findsNothing);
    expect(find.text('Continue with Google'), findsNothing);

    expect(tester.widget<TextField>(_password).obscureText, isTrue);
    await _tap(tester, find.byTooltip('Show password'));
    expect(tester.widget<TextField>(_password).obscureText, isFalse);

    await _tap(tester, find.text('Forgot password or Email OTP?'));
    await tester.enterText(find.byKey(const Key('otp-email-field')), 'member@forge.example');
    await _tap(tester, find.byKey(const Key('otp-request-btn')));
    expect(otpRequested, isTrue);

    await tester.enterText(find.byKey(const Key('otp-code-field')), '123456');
    await tester.enterText(find.byKey(const Key('otp-new-password-field')), 'NewStrongPass123!');
    await _tap(tester, find.byKey(const Key('otp-reset-submit-btn')));
    expect(passwordResetCalled, isTrue);
    expect(authed, isTrue);

    expect(tester.takeException(), isNull);
  });

  test('credential requests reject remote HTTP and refuse redirects', () async {
    final insecure = ForgeApiClient(
      baseUrl: 'http://forge.example/api/v1',
      httpClient: MockClient((_) async => fail('Credentials must stay local')),
    );
    await expectLater(
      insecure.login(identifier: 'member@example.com', password: 'test'),
      throwsA(isA<ApiException>()),
    );

    final secure = ForgeApiClient(
      baseUrl: 'https://forge.example/api/v1',
      httpClient: MockClient((request) async {
        expect(request.followRedirects, isFalse);
        return http.Response(
          '',
          307,
          headers: {'location': 'http://example.com'},
        );
      }),
    );
    await expectLater(
      secure.login(identifier: 'member@example.com', password: 'test'),
      throwsA(isA<ApiException>().having((e) => e.statusCode, 'status', 307)),
    );
  });

  testWidgets(
    'password login fails closed on bad credentials and network failure',
    (tester) async {
      var requests = 0;
      var sessions = 0;
      final api = ForgeApiClient(
        baseUrl: 'https://forge.example/api/v1',
        httpClient: MockClient((request) async {
          expect(request.url.path, '/api/v1/auth/login');
          expect(jsonDecode(request.body), {
            'identifier': '+919123456789',
            'password': 'incorrect',
          });
          requests++;
          if (requests == 2) throw http.ClientException('sensitive internals');
          return http.Response('{"message":"sensitive internals"}', 401);
        }),
      );
      await tester.pumpWidget(
        MaterialApp(
          home: AuthScreen(
            api: api,
            onAuthenticated: (_, _, _) async => sessions++,
          ),
        ),
      );
      await tester.enterText(_identifier, ' +919123456789 ');
      await tester.enterText(_password, 'incorrect');
      await _tap(tester, _submit);
      expect(
        find.text('The email, phone number, or password is incorrect.'),
        findsOneWidget,
      );

      await _tap(tester, _submit);
      expect(find.textContaining('Couldn’t reach YOUCAN'), findsOneWidget);
      expect(find.textContaining('sensitive internals'), findsNothing);
      expect(requests, 2);
      expect(sessions, 0);
    },
  );

  testWidgets(
    'sign-up validates bcrypt length and handles duplicate accounts',
    (tester) async {
      var requests = 0;
      bool? keepSignedIn;
      final api = ForgeApiClient(
        baseUrl: 'https://forge.example/api/v1',
        httpClient: MockClient((request) async {
          expect(request.url.path, '/api/v1/auth/register');
          expect(jsonDecode(request.body), {
            'name': 'Test Member',
            'phone': '+919123456789',
            'password': 'A valid password',
            'inviteCode': 'GYM1',
          });
          requests++;
          return requests == 1 ? http.Response('{}', 409) : _authResponse();
        }),
      );
      await tester.pumpWidget(
        MaterialApp(
          home: AuthScreen(
            api: api,
            onAuthenticated: (session, token, keep) async {
              expect(session.userId, 'member-1');
              expect(token, 'test-token');
              keepSignedIn = keep;
            },
          ),
        ),
      );
      await tester.enterText(_password, 'previous password');
      await _tap(tester, find.text('Sign Up'));
      expect(tester.widget<TextField>(_password).controller!.text, isEmpty);
      await tester.enterText(
        find.byKey(const Key('auth-name-field')),
        'Test Member',
      );
      await tester.enterText(_identifier, '+919123456789');
      await tester.enterText(
        find.byKey(const Key('auth-invite-field')),
        'GYM1',
      );
      await tester.enterText(_password, 'é' * 37);
      await _tap(tester, _submit);
      expect(requests, 0);
      expect(find.textContaining('72 UTF-8 bytes'), findsOneWidget);

      await tester.enterText(_password, 'A valid password');
      await _tap(tester, _submit);
      expect(find.textContaining('An account already exists'), findsOneWidget);
      expect(keepSignedIn, isNull);
      await _tap(tester, _submit);
      expect(keepSignedIn, isTrue);
    },
  );

  for (final keep in [false, true]) {
    testWidgets('app session survives restart only when opted in ($keep)', (
      tester,
    ) async {
      final directory = Directory.systemTemp.createTempSync('forge-auth-test');
      addTearDown(() async {
        await Hive.close();
        directory.deleteSync(recursive: true);
      });
      final tokenStore = SecureTokenStore(InMemorySecretDriver());
      final client = MockClient((request) async {
        if (request.url.path.endsWith('/auth/login')) return _authResponse();
        expect(request.headers['Authorization'], 'Bearer test-token');
        if (request.url.path.endsWith('/auth/me')) {
          return http.Response(jsonEncode(_user), 200);
        }
        return _fallbackResponse(request);
      });
      Widget app() => ForgeFitnessApp(
        httpClient: client,
        apiBaseUrl: 'https://forge.example/api/v1',
        storagePath: directory.path,
        tokenStore: tokenStore,
      );

      Future<void> launch() async {
        await tester.runAsync(() async {
          await tester.pumpWidget(app());
          for (
            var attempt = 0;
            attempt < 100 &&
                find.byType(CircularProgressIndicator).evaluate().isNotEmpty;
            attempt++
          ) {
            await Future<void>.delayed(const Duration(milliseconds: 10));
            await tester.pump();
          }
        });
        await tester.pumpAndSettle();
      }

      await launch();
      await tester.enterText(_identifier, 'member@forge.example');
      await tester.enterText(_password, 'A valid password');
      if (!keep) await _tap(tester, find.text('Keep me signed in'));
      await tester.ensureVisible(_submit);
      await tester.runAsync(() async {
        await tester.tap(_submit);
        for (
          var attempt = 0;
          attempt < 100 && find.byType(AuthScreen).evaluate().isNotEmpty;
          attempt++
        ) {
          await Future<void>.delayed(const Duration(milliseconds: 10));
          await tester.pump();
        }
      });
      expect(find.byType(AuthScreen), findsNothing);
      expect(await tokenStore.readAccessToken(), keep ? 'test-token' : null);

      await tester.runAsync(() async {
        await tester.pumpWidget(const SizedBox.shrink());
        await Future<void>.delayed(const Duration(milliseconds: 20));
        await Hive.close();
      });
      await launch();
      expect(find.byType(AuthScreen), keep ? findsNothing : findsOneWidget);
      await tester.runAsync(() async {
        await tester.pumpWidget(const SizedBox.shrink());
        await Future<void>.delayed(const Duration(milliseconds: 20));
        await Hive.close();
      });
    });
  }

  testWidgets('trainer login routes directly to TrainerMainShell, never client MainShell', (
    tester,
  ) async {
    await tester.binding.setSurfaceSize(const Size(390, 844));
    addTearDown(() => tester.binding.setSurfaceSize(null));

    final dir = Directory.systemTemp.createTempSync('forge-trainer-route-test');
    addTearDown(() async {
      await Hive.close();
      if (dir.existsSync()) dir.deleteSync(recursive: true);
    });
    final tokenStore = SecureTokenStore(InMemorySecretDriver());
    final client = MockClient((request) async {
      if (request.url.path.endsWith('/auth/login')) {
        return http.Response(
          jsonEncode({
            'user': {'id': 'trainer-1', 'name': 'Coach Arun', 'role': 'TRAINER'},
            'accessToken': 'trainer-jwt',
          }),
          201,
        );
      }
      return _fallbackResponse(request);
    });

    await tester.runAsync(() async {
      await tester.pumpWidget(
        ForgeFitnessApp(
          httpClient: client,
          apiBaseUrl: 'https://forge.example/api/v1',
          storagePath: dir.path,
          tokenStore: tokenStore,
          enableOwnerOverride: true,
        ),
      );
      for (var i = 0; i < 60 && find.byType(CircularProgressIndicator).evaluate().isNotEmpty; i++) {
        await Future<void>.delayed(const Duration(milliseconds: 10));
        await tester.pump();
      }
    });
    await tester.pumpAndSettle();

    await tester.enterText(_identifier, 'trainer@forge.example');
    await tester.enterText(_password, 'TrainerPass123!');
    await tester.ensureVisible(_submit);
    await tester.runAsync(() async {
      await tester.tap(_submit);
      for (var i = 0; i < 60 && find.byType(AuthScreen).evaluate().isNotEmpty; i++) {
        await Future<void>.delayed(const Duration(milliseconds: 10));
        await tester.pump();
      }
    });
    for (var i = 0; i < 5; i++) {
      await tester.pump(const Duration(milliseconds: 50));
    }

    expect(find.text('Coach Command'), findsOneWidget);
    expect(find.text('Today'), findsOneWidget);
    expect(find.text('Clients'), findsOneWidget);
    expect(find.text('Programs'), findsOneWidget);
    expect(find.text('Home'), findsNothing);
    expect(tester.takeException(), isNull);
  });

  testWidgets('forgot password flow sends PASSWORD_RESET OTP and updates password', (
    tester,
  ) async {
    await tester.binding.setSurfaceSize(const Size(390, 844));
    addTearDown(() => tester.binding.setSurfaceSize(null));

    final dir = Directory.systemTemp.createTempSync('forge-otp-reset-test');
    addTearDown(() async {
      await Hive.close();
      if (dir.existsSync()) dir.deleteSync(recursive: true);
    });
    String? seenPurpose;
    final tokenStore = SecureTokenStore(InMemorySecretDriver());
    final client = MockClient((request) async {
      if (request.url.path.endsWith('/auth/otp/request')) {
        final body = jsonDecode(request.body) as Map<String, dynamic>;
        seenPurpose = body['purpose'] as String?;
        return http.Response(jsonEncode({'sent': true, 'devOtpPreview': '123456'}), 201);
      }
      if (request.url.path.endsWith('/auth/otp/reset-password')) {
        return _authResponse();
      }
      if (request.url.path.endsWith('/auth/me')) {
        return http.Response(jsonEncode(_user), 200);
      }
      return _fallbackResponse(request);
    });

    await tester.runAsync(() async {
      await tester.pumpWidget(
        ForgeFitnessApp(
          httpClient: client,
          apiBaseUrl: 'https://forge.example/api/v1',
          storagePath: dir.path,
          tokenStore: tokenStore,
        ),
      );
      for (var i = 0; i < 60 && find.byType(CircularProgressIndicator).evaluate().isNotEmpty; i++) {
        await Future<void>.delayed(const Duration(milliseconds: 10));
        await tester.pump();
      }
    });
    await tester.pumpAndSettle();

    await _tap(tester, find.text('Forgot password or Email OTP?'));
    await tester.enterText(find.byKey(const Key('otp-email-field')), 'member@forge.example');
    await tester.runAsync(() async {
      await tester.tap(find.byKey(const Key('otp-request-btn')));
      for (var i = 0; i < 40 && find.byKey(const Key('otp-code-field')).evaluate().isEmpty; i++) {
        await Future<void>.delayed(const Duration(milliseconds: 10));
        await tester.pump();
      }
    });
    await tester.pumpAndSettle();
    expect(seenPurpose, 'PASSWORD_RESET');

    await tester.enterText(find.byKey(const Key('otp-code-field')), '123456');
    await tester.enterText(find.byKey(const Key('otp-new-password-field')), 'NewSecurePass123!');
    await tester.ensureVisible(find.byKey(const Key('otp-reset-submit-btn')));
    await tester.runAsync(() async {
      await tester.tap(find.byKey(const Key('otp-reset-submit-btn')));
      for (var i = 0; i < 60 && find.byType(AuthScreen).evaluate().isNotEmpty; i++) {
        await Future<void>.delayed(const Duration(milliseconds: 10));
        await tester.pump();
      }
    });
    for (var i = 0; i < 5; i++) {
      await tester.pump(const Duration(milliseconds: 50));
    }
    expect(find.byType(AuthScreen), findsNothing);
    expect(tester.takeException(), isNull);
  });
}
