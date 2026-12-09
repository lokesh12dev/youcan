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

Future<void> _tapSettled(WidgetTester tester, Finder finder) async {
  await tester.ensureVisible(finder);
  await tester.tap(finder);
  await tester.pumpAndSettle();
}

void _assertNoError(WidgetTester tester, String step) {
  final err = tester.takeException();
  expect(err, isNull, reason: 'Unexpected error at [$step]: $err');
}

Future<void> _tapAsync(
  WidgetTester tester,
  Finder finder, {
  bool Function()? waitWhile,
}) async {
  await tester.ensureVisible(finder);
  await tester.runAsync(() async {
    await tester.tap(finder);
    await tester.pump();
    for (var i = 0; i < 150; i++) {
      await Future<void>.delayed(const Duration(milliseconds: 10));
      await tester.pump();
      if (waitWhile != null && !waitWhile() && i >= 3) break;
    }
  });
  await tester.pumpAndSettle();
}

void main() {
  testWidgets(
    'Stage 1 member walkthrough: auth fail-closed, 5 tabs, IndexedStack state preservation, offline food sync, inbox deferral, settings sign-out & phone layout',
    (tester) async {
      await tester.binding.setSurfaceSize(const Size(390, 844));
      addTearDown(() => tester.binding.setSurfaceSize(null));

      final dir = Directory.systemTemp.createTempSync('forge-walkthrough-s1');
      addTearDown(() async {
        await tester.runAsync(() async {
          await tester.pumpWidget(const SizedBox.shrink());
          await Future<void>.delayed(const Duration(milliseconds: 20));
          await Hive.close();
        });
        if (dir.existsSync()) dir.deleteSync(recursive: true);
      });

      final tokenStore = SecureTokenStore(InMemorySecretDriver());
      var serverOnline = true;
      var hidePhoneNumber = true;
      var preferredUnits = 'METRIC';
      final serverFoodLogs = <Map<String, dynamic>>[];
      final serverWorkouts = <Map<String, dynamic>>[];
      final serverPlans = <Map<String, dynamic>>[];

      final client = MockClient((request) async {
        final path = request.url.path;

        if (request.method == 'POST' && path == '/api/v1/auth/login') {
          final body = jsonDecode(request.body) as Map<String, dynamic>;
          if (body['password'] != 'StrongPassword123!') {
            return http.Response('{"message":"Invalid credentials."}', 401);
          }
          return http.Response(
            jsonEncode({
              'accessToken': 'stage1-jwt-token',
              'user': {
                'id': 'client-1',
                'name': 'Arjun Kumar',
                'email': 'arjun@forge.fit',
                'role': 'CLIENT',
                'hidePhoneNumber': hidePhoneNumber,
                'preferredUnits': preferredUnits,
                'preferredTheme': 'SYSTEM',
              },
            }),
            201,
          );
        }

        // Protected routes below require valid bearer token
        if (request.headers['Authorization'] != 'Bearer stage1-jwt-token') {
          return http.Response('{"message":"Unauthorized"}', 401);
        }

        if (!serverOnline &&
            (path.startsWith('/api/v1/learn/food-logs') ||
                path.startsWith('/api/v1/workouts') ||
                path.startsWith('/api/v1/nutrition/water'))) {
          throw const SocketException('Simulated offline state');
        }

        if (request.method == 'GET' &&
            path == '/api/v1/nutrition/water') {
          return http.Response(
            jsonEncode({'loggedDate': '2026-12-08', 'totalMl': 0, 'items': []}),
            200,
          );
        }

        if (request.method == 'PATCH' && path == '/api/v1/auth/me') {
          final body = jsonDecode(request.body) as Map<String, dynamic>;
          if (body.containsKey('hidePhoneNumber')) {
            hidePhoneNumber = body['hidePhoneNumber'] as bool;
          }
          if (body.containsKey('preferredUnits')) {
            preferredUnits = body['preferredUnits'].toString();
          }
          return http.Response(
            jsonEncode({
              'id': 'client-1',
              'name': 'Arjun Kumar',
              'email': 'arjun@forge.fit',
              'role': 'CLIENT',
              'hidePhoneNumber': hidePhoneNumber,
              'preferredUnits': preferredUnits,
            }),
            200,
          );
        }

        if (request.method == 'POST' && path == '/api/v1/auth/logout') {
          return http.Response(jsonEncode({'ok': true}), 201);
        }

        if (request.method == 'GET' && path == '/api/v1/exercises/sections') {
          return http.Response('[]', 200);
        }

        if (request.method == 'GET' && path == '/api/v1/exercises') {
          return http.Response(
            jsonEncode([
              {
                'id': 'ex-1',
                'name': 'High-to-Low Cable Woodchop',
                'section': '06 Core',
                'muscleSection': 'Obliques',
                'primaryMuscles': 'Obliques, Core',
                'analysis': 'Rotate through thoracic spine without lumbar twist.',
                'videoPath': '',
              },
            ]),
            200,
          );
        }

        if (request.method == 'POST' &&
            path == '/api/v1/exercises/ex-1/feedback') {
          return http.Response(
            jsonEncode({
              'cueReturned':
                  'Target muscle (Obliques) activated cleanly! Maintain controlled tempo.',
            }),
            201,
          );
        }

        if (request.method == 'GET' && path == '/api/v1/learn/food-logs') {
          return http.Response(jsonEncode(serverFoodLogs), 200);
        }

        if (request.method == 'POST' && path == '/api/v1/learn/food-logs') {
          final body = jsonDecode(request.body) as Map<String, dynamic>;
          final clientId = body['clientId']?.toString();
          final existingIdx = serverFoodLogs.indexWhere(
            (r) => clientId != null && r['clientId'] == clientId,
          );
          final row = <String, dynamic>{
            'id': 'srv-${clientId ?? serverFoodLogs.length + 1}',
            'clientId': clientId,
            'mealType': body['mealType'],
            'itemName': body['itemName'],
            'calories': body['calories'],
            'proteinGrams': body['proteinGrams'] ?? 0,
            'carbsGrams': body['carbsGrams'] ?? 0,
            'fatsGrams': body['fatsGrams'] ?? 0,
            'loggedDate': body['loggedDate'],
          };
          if (existingIdx >= 0) {
            serverFoodLogs[existingIdx] = row;
          } else {
            serverFoodLogs.insert(0, row);
          }
          return http.Response(jsonEncode(row), 201);
        }

        if (request.method == 'DELETE' &&
            path.startsWith('/api/v1/learn/food-logs/')) {
          final id = request.url.pathSegments.last;
          serverFoodLogs.removeWhere((r) => r['id'] == id);
          return http.Response(jsonEncode({'deleted': true, 'id': id}), 200);
        }

        if (path == '/api/v1/gyms') {
          return http.Response(
            jsonEncode([
              {
                'id': 'gym-1',
                'name': 'Iron Temple Chennai',
                'locality': 'Adyar',
                'pinCode': '600020',
                'monthlyFeeInr': null,
              },
            ]),
            200,
          );
        }

        if (request.method == 'POST' && path == '/api/v1/form/sessions') {
          return http.Response(jsonEncode({'id': 'form-1'}), 201);
        }

        if (request.method == 'GET' && path == '/api/v1/workouts/plans') {
          return http.Response(jsonEncode(serverPlans), 200);
        }

        if (request.method == 'POST' && path == '/api/v1/workouts/plans') {
          final body = jsonDecode(request.body) as Map<String, dynamic>;
          final cid = body['clientId']?.toString();
          final existingIdx = serverPlans.indexWhere(
            (r) => cid != null && r['clientId'] == cid,
          );
          final saved = {
            ...body,
            'id': existingIdx >= 0
                ? serverPlans[existingIdx]['id']
                : 'srv-plan-${serverPlans.length + 1}',
          };
          if (existingIdx >= 0) {
            serverPlans[existingIdx] = saved;
          } else {
            serverPlans.insert(0, saved);
          }
          return http.Response(jsonEncode(saved), 201);
        }

        if (request.method == 'GET' && path == '/api/v1/workouts/sessions') {
          return http.Response(jsonEncode(serverWorkouts), 200);
        }

        if (request.method == 'POST' && path == '/api/v1/workouts/sessions') {
          final body = jsonDecode(request.body) as Map<String, dynamic>;
          final cid = body['clientId']?.toString();
          final existingIdx = serverWorkouts.indexWhere(
            (r) => cid != null && r['clientId'] == cid,
          );
          final exercises = body['exercises'] as List<dynamic>? ?? [];
          var setsCount = 0;
          var vol = 0.0;
          for (final ex in exercises) {
            for (final s in (ex['sets'] as List<dynamic>? ?? [])) {
              if (s['completed'] == true && s['setType'] != 'WARMUP') {
                setsCount += 1;
                vol += ((s['weightKg'] as num?)?.toDouble() ?? 0) *
                    ((s['reps'] as num?)?.toInt() ?? 0);
              }
            }
          }
          final dur = (body['durationSeconds'] as num?)?.toInt() ?? 0;
          final saved = {
            ...body,
            'id': existingIdx >= 0
                ? serverWorkouts[existingIdx]['id']
                : 'srv-w-${serverWorkouts.length + 1}',
            'totalWorkingSets': setsCount,
            'totalVolumeKg': vol,
            'estimatedCaloriesBurned':
                body['status'] == 'REST' ? 0 : (4.8 * 70 * (dur / 3600)).round(),
          };
          if (existingIdx >= 0) {
            serverWorkouts[existingIdx] = saved;
          } else {
            serverWorkouts.insert(0, saved);
          }
          return http.Response(jsonEncode(saved), 201);
        }

        return http.Response('[]', 200);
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
        for (
          var i = 0;
          i < 100 && find.byType(CircularProgressIndicator).evaluate().isNotEmpty;
          i++
        ) {
          await Future<void>.delayed(const Duration(milliseconds: 10));
          await tester.pump();
        }
      });
      await tester.pumpAndSettle();

      // 1. Wrong password must fail closed on AuthScreen
      await tester.enterText(
        find.byKey(const Key('auth-email-field')),
        'arjun@forge.fit',
      );
      await tester.enterText(
        find.byKey(const Key('auth-password-field')),
        'WrongPass123',
      );
      await _tapSettled(tester, find.byKey(const Key('auth-submit-btn')));
      expect(find.byType(AuthScreen), findsOneWidget);
      expect(
        find.text('The email, phone number, or password is incorrect.'),
        findsOneWidget,
      );

      // 2. Valid sign-in enters 5-tab MainShell (Keep me signed in defaults checked)
      await tester.enterText(
        find.byKey(const Key('auth-password-field')),
        'StrongPassword123!',
      );
      await tester.ensureVisible(find.byKey(const Key('auth-submit-btn')));
      await tester.runAsync(() async {
        await tester.tap(find.byKey(const Key('auth-submit-btn')));
        for (
          var i = 0;
          i < 100 &&
              (find.byType(AuthScreen).evaluate().isNotEmpty ||
                  find.byType(CircularProgressIndicator).evaluate().isNotEmpty);
          i++
        ) {
          await Future<void>.delayed(const Duration(milliseconds: 10));
          await tester.pump();
        }
      });
      await tester.pumpAndSettle();

      expect(find.byType(AuthScreen), findsNothing);
      expect(find.textContaining('Hi, Arjun.'), findsOneWidget);
      expect(find.text('Your week'), findsOneWidget);
      expect(find.text('Weekly insight'), findsOneWidget);
      expect(find.text('No workouts logged this week'), findsOneWidget);
      expect(find.byKey(const Key('home-log-workout-btn')), findsOneWidget);

      // Verify exact 5 navigation tabs & zero role-switcher controls
      for (final label in ['Home', 'Train', 'Learn', 'Inbox', 'Profile']) {
        expect(find.text(label), findsOneWidget);
      }
      expect(find.text('Space'), findsNothing);
      expect(find.text('Personal Trainer'), findsNothing);
      expect(find.text('Gym Owner'), findsNothing);

      // Week historical navigation switches week & taps Week badge back
      final initialWeekText = tester
          .widget<Text>(find.byKey(const Key('home-week-badge')))
          .data!;
      await _tapAsync(tester, find.byKey(const Key('home-prev-week-btn')));
      expect(
        tester.widget<Text>(find.byKey(const Key('home-week-badge'))).data,
        isNot(initialWeekText),
      );
      await _tapAsync(tester, find.byKey(const Key('home-week-badge')));
      expect(
        tester.widget<Text>(find.byKey(const Key('home-week-badge'))).data,
        initialWeekText,
      );

      // Stage 2: Log Workout -> Freestyle -> Add Exercise -> Check Set (Rest Timer) -> Draft Recovery -> Finish -> PR & Home Stats!
      await _tapSettled(tester, find.byKey(const Key('home-log-workout-btn')));
      await _tapAsync(
        tester,
        find.byKey(const Key('home-start-freestyle-btn')),
        waitWhile: () =>
            find.byKey(const Key('workout-add-exercise-btn')).evaluate().isEmpty,
      );
      await _tapAsync(
        tester,
        find.byKey(const Key('workout-add-exercise-btn')),
        waitWhile: () => find
            .byKey(const Key('workout-add-exercise-search'))
            .evaluate()
            .isEmpty,
      );
      await tester.enterText(
        find.byKey(const Key('workout-add-exercise-search')),
        'Incline Dumbbell Press',
      );
      await tester.pumpAndSettle();
      await _tapAsync(
        tester,
        find.byKey(const Key('workout-add-custom-exercise-btn')),
        waitWhile: () =>
            find.byKey(const Key('set-weight-0-0')).evaluate().isEmpty,
      );
      await tester.ensureVisible(find.byKey(const Key('set-weight-0-0')));
      await tester.enterText(find.byKey(const Key('set-weight-0-0')), '30');
      await tester.ensureVisible(find.byKey(const Key('set-reps-0-0')));
      await tester.enterText(find.byKey(const Key('set-reps-0-0')), '10');
      await _tapAsync(tester, find.byKey(const Key('set-done-0-0')));
      expect(find.byKey(const Key('workout-rest-timer-banner')), findsOneWidget);
      _assertNoError(tester, 'WorkoutSessionScreen');

      // Test crash/close draft persistence: Save Draft -> Resume from Home banner
      await _tapSettled(tester, find.byTooltip('Close workout runner'));
      await _tapAsync(tester, find.text('Save Draft'));
      expect(find.byKey(const Key('home-resume-draft-banner')), findsOneWidget);
      await _tapAsync(tester, find.byKey(const Key('home-resume-draft-btn')));
      expect(find.text('Incline Dumbbell Press'), findsOneWidget);

      // Finish workout -> summary + PR dialog -> Home reflects real Sets, Duration, and Weekly Insight
      await _tapAsync(
        tester,
        find.byKey(const Key('workout-finish-btn')),
        waitWhile: () => find.text('Workout Saved!').evaluate().isEmpty,
      );
      expect(find.text('Workout Saved!'), findsOneWidget);
      expect(find.text('New Personal Records!'), findsOneWidget);
      await _tapAsync(
        tester,
        find.text('Done'),
        waitWhile: () =>
            find.byKey(const Key('home-selected-day-status')).evaluate().isEmpty ||
            find.byType(CircularProgressIndicator).evaluate().isNotEmpty,
      );

      expect(
        tester
            .widget<Text>(find.byKey(const Key('home-selected-day-status')))
            .data,
        'Workout complete',
      );
      expect(
        tester.widget<Text>(find.byKey(const Key('home-kpi-sets'))).data,
        '1',
      );
      expect(find.text('1 workout(s) completed'), findsOneWidget);
      _assertNoError(tester, 'HomeTabAfterWorkout');

      // Check History & PRs screen
      await _tapAsync(
        tester,
        find.byKey(const Key('home-open-history-btn')),
        waitWhile: () => find.text('Freestyle workout').evaluate().isEmpty,
      );
      expect(find.text('History & Personal Records'), findsOneWidget);
      expect(find.text('Freestyle workout'), findsOneWidget);
      await _tapSettled(tester, find.text('Personal Records'));
      expect(find.text('Incline Dumbbell Press'), findsOneWidget);
      expect(find.textContaining('32.5 kg'), findsOneWidget);
      await tester.pageBack();
      await tester.pumpAndSettle();
      _assertNoError(tester, 'WorkoutHistoryScreen');

      // Check Workout Plans screen -> add starter plan cleanly
      await _tapAsync(
        tester,
        find.byKey(const Key('home-open-plans-btn')),
        waitWhile: () =>
            find.text('Workout Plans').evaluate().isEmpty ||
            find.byType(CircularProgressIndicator).evaluate().isNotEmpty,
      );
      expect(find.text('Workout Plans'), findsOneWidget);
      await _tapAsync(
        tester,
        find.text('Add').first,
        waitWhile: () => find.text('Start Workout').evaluate().isEmpty,
      );
      expect(find.text('Start Workout'), findsOneWidget);
      await tester.pageBack();
      await tester.pumpAndSettle();
      _assertNoError(tester, 'WorkoutPlansScreen');

      // 3. Offline FoodLog write + outbox indicator + online Sync replay + delete
      serverOnline = false;
      await _tapSettled(tester, find.byKey(const Key('home-add-food-btn')));
      await tester.enterText(
        find.byKey(const Key('home-food-name-field')),
        'Offline Idli',
      );
      await tester.enterText(
        find.byKey(const Key('home-food-kcal-field')),
        '280',
      );
      await _tapAsync(
        tester,
        find.byKey(const Key('home-food-save-btn')),
        waitWhile: () => find.text('Breakfast · Offline Idli').evaluate().isEmpty,
      );

      expect(find.text('Breakfast · Offline Idli'), findsOneWidget);
      expect(find.text('280 kcal · Pending sync'), findsOneWidget);
      expect(
        find.text('Offline vault active: 1 change(s) queued for sync.'),
        findsOneWidget,
      );

      // Come back online and sync
      serverOnline = true;
      await _tapAsync(
        tester,
        find.text('Sync'),
        waitWhile: () => find.text('280 kcal · Synced').evaluate().isEmpty,
      );

      expect(find.text('280 kcal · Synced'), findsOneWidget);
      expect(serverFoodLogs.length, 1);

      // Delete synced food log
      await _tapAsync(
        tester,
        find.byTooltip('Delete food log'),
        waitWhile: () =>
            find.text('Breakfast · Offline Idli').evaluate().isNotEmpty,
      );
      expect(find.text('Breakfast · Offline Idli'), findsNothing);
      _assertNoError(tester, 'HomeTab');

      // 4. Tab 2: Train -> type search (to verify IndexedStack preservation) & feedback
      await _tapSettled(tester, find.text('Train'));
      await tester.dragUntilVisible(
        find.text('Exercise library'),
        find.byType(ListView).first,
        const Offset(0, -300),
      );
      await tester.pumpAndSettle();
      await _tapAsync(
        tester,
        find.text('Exercise library'),
        waitWhile: () => find.textContaining('Train ·').evaluate().isEmpty,
      );
      expect(find.textContaining(RegExp(r'^Train · \d+ exercises$')), findsOneWidget);
      expect(find.text('High-to-Low Cable Woodchop'), findsOneWidget);

      await tester.enterText(find.byType(TextField).first, 'Cable');
      await tester.pumpAndSettle();

      await _tapSettled(tester, find.text('Where did you feel it?'));
      expect(
        find.text('Where did you feel High-to-Low Cable Woodchop?'),
        findsOneWidget,
      );
      expect(find.text('INTERACTIVE MUSCLE CHECK'), findsOneWidget);
      await _tapAsync(
        tester,
        find.text('Save Feedback'),
        waitWhile: () =>
            find.text('Saved — Tap to Resend').evaluate().isEmpty,
      );
      await tester.tapAt(const Offset(20, 40));
      await tester.pumpAndSettle();
      _assertNoError(tester, 'ExercisesTab');
      // The exercise library is a pushed route now; return to the shell and
      // let the push future complete before reusing the Train hub.
      await tester.pageBack();
      await tester.pumpAndSettle();
      await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 20)));
      await tester.pumpAndSettle();

      // 5. Tab 3: Learn segments
      await _tapSettled(tester, find.text('Learn'));
      expect(find.text('Beginner Full-Body Foundation'), findsOneWidget);
      await _tapSettled(tester, find.text('Articles'));
      expect(find.textContaining('Good Soreness'), findsOneWidget);
      await _tapSettled(tester, find.text('Diets'));
      expect(find.textContaining('Budget Indian'), findsOneWidget);
      await _tapSettled(tester, find.text('Recipes'));
      expect(find.textContaining('Masala Oats'), findsOneWidget);
      await _tapSettled(tester, find.text('Tools'));
      expect(find.textContaining('Body & Calorie Calculators'), findsOneWidget);
      _assertNoError(tester, 'LearnTab');

      // 6. Switch back to Train: the IndexedStack keeps the Train hub alive.
      await _tapSettled(tester, find.text('Train'));
      // Scroll position from before the exercise-library push is preserved.
      expect(find.text('Exercise library'), findsOneWidget);

      // Open honest Form Simulator screen & finish the demo run
      await tester.dragUntilVisible(
        find.text('Form Coach'),
        find.byType(ListView).first,
        const Offset(0, -300),
      );
      // Nudge the tile clear of the bottom navigation bar before tapping.
      await tester.drag(find.byType(ListView).first, const Offset(0, -120));
      await tester.pumpAndSettle();
      await _tapSettled(tester, find.widgetWithText(ListTile, 'Form Coach'));
      expect(find.text('Form Simulator'), findsOneWidget);
      await tester.tap(find.text('Start Form Simulator'));
      await tester.pump(const Duration(milliseconds: 250));
      await _tapAsync(
        tester,
        find.text('Finish Sim'),
        waitWhile: () => find.textContaining('Simulator Run').evaluate().isEmpty,
      );
      expect(find.textContaining('Simulator Run'), findsOneWidget);
      await _tapSettled(tester, find.text('Close'));
      await tester.pageBack();
      await tester.pumpAndSettle();
      _assertNoError(tester, 'AiFormCoachScreen');

      // 7. Tab 4: FORGE Connect Inbox (unassigned honest state + Browse Gym Directory)
      await _tapSettled(tester, find.text('Inbox'));
      expect(find.text('No Active Coaching Thread Yet'), findsOneWidget);
      _assertNoError(tester, 'InboxTab');
      await _tapAsync(
        tester,
        find.text('Browse Gym Directory'),
        waitWhile: () => find.text('Iron Temple Chennai').evaluate().isEmpty,
      );
      expect(find.text('Gym Directory'), findsOneWidget);
      expect(find.text('Iron Temple Chennai'), findsOneWidget);
      expect(find.text('Adyar · PIN 600020'), findsOneWidget);
      await tester.pageBack();
      await tester.pumpAndSettle();
      _assertNoError(tester, 'FindGymScreen');

      // 8. Tab 5: Profile -> privacy toggle, units switcher + Sign Out revokes token & wipes session
      await _tapSettled(tester, find.text('Profile'));
      expect(find.textContaining('Member / Client'), findsOneWidget);
      final hidePhoneSwitch = find.byKey(const Key('settings-hide-phone-switch'));
      await tester.ensureVisible(hidePhoneSwitch);
      await tester.pumpAndSettle();
      await _tapAsync(tester, hidePhoneSwitch);
      expect(hidePhoneNumber, isFalse);

      final imperialChip = find.text('Imperial (lb)');
      await tester.ensureVisible(imperialChip);
      await tester.pumpAndSettle();
      await _tapAsync(tester, imperialChip);
      expect(preferredUnits, 'IMPERIAL');

      final signoutBtn = find.byKey(const Key('settings-signout-btn'));
      await tester.ensureVisible(signoutBtn);
      await tester.pumpAndSettle();
      await _tapAsync(
        tester,
        signoutBtn,
        waitWhile: () => find.byType(AuthScreen).evaluate().isEmpty,
      );

      expect(find.byType(AuthScreen), findsOneWidget);
      expect(await tokenStore.readAccessToken(), isNull);
      _assertNoError(tester, 'SettingsAndSignOut');
    },
  );
}
