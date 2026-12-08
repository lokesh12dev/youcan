import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:forge_app/models/user_role.dart';
import 'package:forge_app/screens/trainer/trainer_clients_screen.dart';
import 'package:forge_app/screens/trainer/trainer_main_shell.dart';
import 'package:forge_app/services/api_client.dart';
import 'package:forge_app/theme/forge_theme.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

void main() {
  testWidgets(
      'TrainerMainShell renders Today, Check-in review, Client 360 + Private Notes, and Program Studio without overflow at 390x844',
      (tester) async {
    await tester.binding.setSurfaceSize(const Size(390, 844));
    addTearDown(() => tester.binding.setSurfaceSize(null));

    String? reviewedCheckInId;
    String? reviewedFeedback;
    Map<String, dynamic>? savedNote;
    Map<String, dynamic>? assignedNutrition;
    Map<String, dynamic>? assignedDietPlan;
    Map<String, dynamic>? assignedProgram;
    final notesStore = <Map<String, dynamic>>[
      {
        'id': 'note-1',
        'title': 'Shoulder mobility',
        'body': 'Warm up external rotators before pressing.',
        'category': 'INJURY',
      },
    ];

    final api = ForgeApiClient(
      baseUrl: 'https://forge.example/api/v1',
      tokenProvider: () async => 'trainer-jwt',
      httpClient: MockClient((req) async {
        final p = req.url.path;
        if (p.endsWith('/space/trainer/dashboard')) {
          return http.Response(
            jsonEncode({
              'assignedClientsCount': 1,
              'activeClientsThisWeek': 1,
              'unreadCoachingMessages': 2,
              'todaysAppointmentsCount': 1,
              'totalActivePtCreditsRemaining': 8,
              'pendingCheckInsCount': reviewedCheckInId == null ? 1 : 0,
              'pendingCheckIns': reviewedCheckInId == null
                  ? [
                      {
                        'id': 'ci-1',
                        'clientId': 'client-1',
                        'clientName': 'Aarav Sharma',
                        'weekStartDate': '2026-12-07',
                        'weightKg': 74.2,
                        'adherenceScore': 9,
                        'notes': 'Hit all sessions.',
                      }
                    ]
                  : [],
              'clientsNeedingAttention': [],
            }),
            200,
          );
        }
        if (p.endsWith('/space/trainer/appointments')) {
          return http.Response(
            jsonEncode([
              {
                'id': 'appt-1',
                'status': 'SCHEDULED',
                'scheduledStartAt': '2026-12-08T10:00:00.000Z',
                'customer': {'id': 'cust-1', 'fullName': 'Aarav Sharma'},
              }
            ]),
            200,
          );
        }
        if (req.method == 'PATCH' && p.endsWith('/space/trainer/check-ins/ci-1/review')) {
          final body = jsonDecode(req.body) as Map<String, dynamic>;
          reviewedCheckInId = 'ci-1';
          reviewedFeedback = body['feedback']?.toString();
          return http.Response(
            jsonEncode({'checkIn': {'id': 'ci-1', 'status': 'REVIEWED'}}),
            200,
          );
        }
        if (p.endsWith('/space/trainer/roster')) {
          return http.Response(
            jsonEncode([
              {
                'membershipId': 'm-1',
                'clientId': 'client-1',
                'clientName': 'Aarav Sharma',
                'gymId': 'gym-1',
                'gymName': 'FORGE Downtown',
                'status': 'ACTIVE',
                'planName': '1-on-1 Coaching',
              }
            ]),
            200,
          );
        }
        if (p.endsWith('/space/trainer/clients/client-1/overview')) {
          return http.Response(
            jsonEncode({
              'client': {
                'id': 'client-1',
                'name': 'Aarav Sharma',
                'gymId': 'gym-1',
                'gymName': 'FORGE Downtown',
                'membershipStatus': 'ACTIVE',
              },
              'profileMetrics': {
                'onboardingGoal': 'MUSCLE_GAIN',
                'onboardingExperience': 'INTERMEDIATE',
                'weightKg': 74.2,
                'heightCm': 176,
              },
              'recentWorkouts': [
                {
                  'id': 'w-1',
                  'title': 'Upper Power',
                  'workoutDate': '2026-12-06',
                  'durationSeconds': 3200,
                  'totalVolumeKg': 8420,
                }
              ],
              'assignedPlans': [],
              'nutritionTarget': assignedNutrition ??
                  {
                    'dailyCalories': 2500,
                    'proteinGrams': 160,
                    'carbsGrams': 280,
                    'fatsGrams': 75,
                    'waterMl': 3200,
                  },
              'activeDietPlan': assignedDietPlan == null
                  ? null
                  : {
                      'assignmentId': 'diet-assignment-1',
                      'assignedByUserId': 'trainer-1',
                      'assignedByCurrentTrainer': true,
                      'plan': assignedDietPlan,
                    },
              'recentFoodSummary': {
                'daysLogged7d': 5,
                'avgDailyCalories': 2410,
                'avgDailyProteinGrams': 152,
              },
              'sharedDietCards': [],
              'checkIns': [],
              'ptSummary': null,
            }),
            200,
          );
        }
        if (p.endsWith('/intelligence/trainer/clients/client-1/insights')) {
          return http.Response(
            jsonEncode({
              'workoutsLast30Days': 14,
              'weeklyAverage': 3.3,
              'engagementFlag': 'ON_TRACK',
            }),
            200,
          );
        }
        if (p.endsWith('/space/trainer/clients/client-1/notes')) {
          if (req.method == 'POST') {
            final body = jsonDecode(req.body) as Map<String, dynamic>;
            savedNote = {
              'id': 'note-2',
              'title': body['title'],
              'body': body['body'],
              'category': body['category'] ?? 'COACHING',
            };
            notesStore.insert(0, savedNote!);
            return http.Response(jsonEncode(savedNote), 201);
          }
          return http.Response(jsonEncode(notesStore), 200);
        }
        if (req.method == 'POST' && p.endsWith('/space/trainer/nutrition-targets')) {
          assignedNutrition = jsonDecode(req.body) as Map<String, dynamic>;
          return http.Response(jsonEncode({'target': assignedNutrition}), 201);
        }
        if (p.endsWith('/nutrition/diet-plans')) {
          return http.Response(
            jsonEncode({
              'items': [
                {
                  'id': 'plan-cut',
                  'title': 'Trainer Cut',
                  'goal': 'FAT_LOSS',
                  'dietType': 'HIGH_PROTEIN',
                  'dailyCalories': 1900,
                  'proteinGrams': 150,
                  'carbsGrams': 180,
                  'fatsGrams': 55,
                },
                {
                  'id': 'plan-bulk',
                  'title': 'Trainer Bulk',
                  'goal': 'MUSCLE_GAIN',
                  'dietType': 'VEGETARIAN',
                  'dailyCalories': 2800,
                  'proteinGrams': 160,
                  'carbsGrams': 340,
                  'fatsGrams': 80,
                },
              ],
              'active': null,
            }),
            200,
          );
        }
        if (req.method == 'POST' && p.endsWith('/space/trainer/diet-plans')) {
          final body = jsonDecode(req.body) as Map<String, dynamic>;
          assignedDietPlan = {
            'id': body['dietPlanId'],
            'title': 'Trainer Cut',
            'goal': 'FAT_LOSS',
            'dietType': 'HIGH_PROTEIN',
            'dailyCalories': 1900,
            'proteinGrams': 150,
            'carbsGrams': 180,
            'fatsGrams': 55,
            'coachingNote': body['coachingNote'],
          };
          return http.Response(
            jsonEncode({
              'assignedPlanId': body['dietPlanId'],
              'assignedPlanTitle': 'Trainer Cut',
              'target': {'dailyCalories': 1900, 'source': 'TRAINER'},
            }),
            201,
          );
        }
        if (p.endsWith('/space/trainer/program-templates')) {
          return http.Response(jsonEncode([]), 200);
        }
        if (p.endsWith('/exercises')) {
          return http.Response(
            jsonEncode([
              {
                'id': 'ex-1',
                'name': 'Barbell Bench Press',
                'primaryMuscle': 'Chest',
                'equipment': 'Barbell',
              }
            ]),
            200,
          );
        }
        if (req.method == 'POST' && p.endsWith('/space/trainer/programs')) {
          assignedProgram = jsonDecode(req.body) as Map<String, dynamic>;
          return http.Response(
            jsonEncode({'plan': {'id': 'plan-1', ...assignedProgram!}}),
            201,
          );
        }
        if (p.endsWith('/space/trainer/profile')) {
          return http.Response(
            jsonEncode({
              'bio': 'CSCS Strength Coach',
              'experienceYears': 7,
              'verificationStatus': 'APPROVED',
            }),
            200,
          );
        }
        return http.Response(jsonEncode({}), 200);
      }),
    );

    final session = ForgeSession(
      userId: 'trainer-1',
      userName: 'Coach Vikram',
      role: UserRole.trainer,
      email: 'vikram@forge.local',
      onboardingCompleted: true,
    );

    await tester.pumpWidget(
      MaterialApp(
        theme: buildForgeDarkTheme(),
        home: TrainerMainShell(
          session: session,
          api: api,
          onLogout: ({bool deleteAccount = false}) async {},
        ),
      ),
    );
    await tester.pumpAndSettle();

    // 1. Today KPI & check-in review
    expect(find.text('Coach Command'), findsOneWidget);
    expect(find.text('Aarav Sharma'), findsWidgets);

    await tester.tap(find.byKey(const Key('review-checkin-ci-1')));
    await tester.pumpAndSettle();
    await tester.enterText(
      find.byKey(const Key('checkin-review-feedback-input')),
      'Great consistency this week!',
    );
    await tester.tap(find.byKey(const Key('checkin-review-submit-btn')));
    await tester.pumpAndSettle();
    expect(reviewedCheckInId, 'ci-1');
    expect(reviewedFeedback, 'Great consistency this week!');

    // 2. Clients tab -> Client 360 -> Private Notes & Nutrition edit
    await tester.tap(find.text('Clients'));
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('roster-client-client-1')), findsOneWidget);

    await tester.tap(find.byKey(const Key('roster-client-client-1')));
    await tester.pumpAndSettle();
    expect(find.byType(TrainerClient360Screen), findsOneWidget);

    await tester.ensureVisible(find.text('Private Notes'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Private Notes'));
    await tester.pumpAndSettle();
    expect(find.textContaining('Warm up external rotators'), findsOneWidget);

    await tester.tap(find.byKey(const Key('trainer-add-note-btn')));
    await tester.pumpAndSettle();
    await tester.enterText(
      find.byKey(const Key('trainer-note-body-input')),
      'Increase pause bench weight +2.5kg next session.',
    );
    await tester.tap(find.byKey(const Key('trainer-note-save-btn')));
    await tester.pumpAndSettle();
    expect(savedNote?['body'], contains('+2.5kg'));

    await tester.ensureVisible(find.text('Nutrition'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Nutrition'));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('client360-edit-nutrition-btn')));
    await tester.pumpAndSettle();
    await tester.enterText(find.byKey(const Key('trainer-nutrition-kcal')), '2650');
    await tester.tap(find.byKey(const Key('trainer-nutrition-save-btn')));
    await tester.pumpAndSettle();
    expect(assignedNutrition?['dailyCalories'], 2650);

    // Assign a curated diet plan from the coach console.
    await tester.tap(find.byKey(const Key('client360-assign-diet-plan-btn')));
    await tester.pumpAndSettle();
    expect(find.text('Assign a curated diet plan'), findsOneWidget);
    await tester.tap(find.byKey(const Key('assign-diet-plan-plan-cut')));
    await tester.pumpAndSettle();
    await tester.enterText(
      find.byKey(const Key('assign-diet-plan-note')),
      'Start Monday',
    );
    await tester.tap(find.byKey(const Key('assign-diet-plan-confirm')));
    await tester.pumpAndSettle();
    expect(assignedDietPlan?['id'], 'plan-cut');
    expect(assignedDietPlan?['coachingNote'], 'Start Monday');
    expect(find.text('Trainer Cut'), findsWidgets);
    expect(find.textContaining('Assigned by you'), findsOneWidget);

    // Drain queued assignment snackbars so they cannot cover later taps.
    tester
        .state<ScaffoldMessengerState>(find.byType(ScaffoldMessenger).first)
        .clearSnackBars();
    await tester.pumpAndSettle();
    expect(find.byType(SnackBar), findsNothing);

    // Pop Client 360 back to shell
    await tester.pageBack();
    await tester.pumpAndSettle();

    // 3. Programs tab -> Program Studio assignment
    await tester.tap(find.text('Programs'));
    await tester.pumpAndSettle();
    await tester.enterText(
      find.byKey(const Key('studio-program-name')),
      'Upper Strength Block',
    );
    await tester.tap(find.byKey(const Key('studio-add-exercise-btn')));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Add').first);
    await tester.pumpAndSettle();

    // Let any active SnackBar finish dismissing cleanly
    await tester.pump(const Duration(seconds: 4));
    await tester.pumpAndSettle();
    await tester.drag(
      find.byKey(const Key('studio-program-name')),
      const Offset(0, -550),
    );
    await tester.pump();
    await tester.ensureVisible(
      find.byKey(const Key('studio-assign-program-btn')),
    );
    await tester.pump();
    await tester.tap(find.byKey(const Key('studio-assign-program-btn')));
    await tester.pumpAndSettle();
    expect(assignedProgram?['name'], 'Upper Strength Block');
    expect((assignedProgram?['exercises'] as List).length, 1);

    // 4. More tab check
    await tester.tap(find.text('More'));
    await tester.pumpAndSettle();
    expect(find.text('APPROVED'), findsOneWidget);
  });
}
