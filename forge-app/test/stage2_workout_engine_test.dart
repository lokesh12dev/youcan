import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:forge_app/core/storage/offline_vault.dart';
import 'package:forge_app/core/storage/secure_token_store.dart';
import 'package:forge_app/core/storage/sync_service.dart';
import 'package:forge_app/models/user_role.dart';
import 'package:forge_app/models/workout_models.dart';
import 'package:forge_app/screens/workouts/workout_session_screen.dart';
import 'package:forge_app/services/api_client.dart';
import 'package:forge_app/theme/forge_theme.dart';
import 'package:hive_ce/hive.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

void main() {
  group('Stage 2 WorkoutAnalytics pure math & formulas', () {
    test('computes ISO week number, Epley 1RM, MET calories, and excludes warmups/incomplete sets', () {
      // Reference PNG date: Tue Dec 1, 2026 -> Week 49
      expect(WorkoutAnalytics.isoWeekNumber(DateTime(2026, 12, 1)), 49);
      expect(WorkoutAnalytics.estimate1Rm(80, 8), 101.3);
      expect(WorkoutAnalytics.estimate1Rm(100, 1), 100.0);

      final session = WorkoutSessionRecord(
        id: 'w-1',
        title: 'Pull Day',
        category: WorkoutCategory.pull,
        status: WorkoutStatus.completed,
        workoutDate: '2026-12-01',
        startedAt: DateTime(2026, 12, 1, 18),
        durationSeconds: 3600,
        estimatedCaloriesBurned: 0,
        totalWorkingSets: 0,
        totalVolumeKg: 0,
        exercises: [
          WorkoutExerciseItem(
            exerciseName: 'Barbell Row',
            sets: [
              WorkoutSetItem(
                setNumber: 1,
                setType: SetType.warmup,
                weightKg: 40,
                reps: 10,
                completed: true,
              ),
              WorkoutSetItem(
                setNumber: 2,
                setType: SetType.working,
                weightKg: 80,
                reps: 8,
                rpe: 8,
                completed: true,
              ),
              WorkoutSetItem(
                setNumber: 3,
                setType: SetType.working,
                weightKg: 90,
                reps: 5,
                completed: false,
              ),
            ],
          ),
        ],
      )..recomputeMetrics(bodyWeightKg: 70);

      expect(session.totalWorkingSets, 1);
      expect(session.totalVolumeKg, 640);
      expect(session.estimatedCaloriesBurned, (4.8 * 70 * 1).round());

      final rest = WorkoutSessionRecord(
        id: 'w-rest',
        title: 'Rest',
        category: WorkoutCategory.rest,
        status: WorkoutStatus.rest,
        workoutDate: '2026-12-02',
        startedAt: DateTime(2026, 12, 2),
        durationSeconds: 0,
        estimatedCaloriesBurned: 99,
        totalWorkingSets: 0,
        totalVolumeKg: 0,
        exercises: const [],
      )..recomputeMetrics();
      expect(rest.estimatedCaloriesBurned, 0);
    });

    test('distinguishes completed, rest, planned, incomplete, and future calendar days & weekly comparison math', () {
      final today = DateTime(2026, 12, 2); // Wednesday
      final monday = DateTime(2026, 11, 30);

      final plan = WorkoutPlanRecord(
        id: 'p-1',
        name: 'Legs Split',
        splitType: 'LEGS',
        scheduledWeekdays: [5], // Friday
        exercises: const [],
      );

      final sessions = [
        // Previous week workout (Mon Nov 23, 2026): 1000kg volume, 40m
        WorkoutSessionRecord(
          id: 'prev-1',
          title: 'Prev Push',
          category: WorkoutCategory.push,
          status: WorkoutStatus.completed,
          workoutDate: '2026-11-23',
          startedAt: DateTime(2026, 11, 23, 18),
          durationSeconds: 2400,
          estimatedCaloriesBurned: 200,
          totalWorkingSets: 4,
          totalVolumeKg: 1000,
          exercises: const [],
        ),
        // Current week Mon Nov 30: completed, 1200kg volume, 60m -> +20% volume vs prev week!
        WorkoutSessionRecord(
          id: 'curr-mon',
          title: 'Monday Push',
          category: WorkoutCategory.push,
          status: WorkoutStatus.completed,
          workoutDate: '2026-11-30',
          startedAt: DateTime(2026, 11, 30, 18),
          durationSeconds: 3600,
          estimatedCaloriesBurned: 336,
          totalWorkingSets: 6,
          totalVolumeKg: 1200,
          exercises: const [],
        ),
        // Current week Tue Dec 1: rest day
        WorkoutSessionRecord(
          id: 'curr-tue',
          title: 'Rest',
          category: WorkoutCategory.rest,
          status: WorkoutStatus.rest,
          workoutDate: '2026-12-01',
          startedAt: DateTime(2026, 12, 1, 8),
          durationSeconds: 0,
          estimatedCaloriesBurned: 0,
          totalWorkingSets: 0,
          totalVolumeKg: 0,
          exercises: const [],
        ),
      ];

      final monSummary = WorkoutAnalytics.computeDaySummary(
        day: DateTime(2026, 11, 30),
        today: today,
        allSessions: sessions,
        plans: [plan],
        dayFoodLogs: const [
          {'calories': 520},
          {'calories': 700},
        ],
      );
      expect(monSummary.visualState, DayVisualState.completed);
      expect(monSummary.totalSets, 6);
      expect(monSummary.durationMinutes, 60);
      expect(monSummary.caloriesEaten, 1220);

      final tueSummary = WorkoutAnalytics.computeDaySummary(
        day: DateTime(2026, 12, 1),
        today: today,
        allSessions: sessions,
        plans: [plan],
        dayFoodLogs: const [],
      );
      expect(tueSummary.visualState, DayVisualState.rest);
      expect(tueSummary.statusLabel, 'Rest day');

      final wedTodayEmpty = WorkoutAnalytics.computeDaySummary(
        day: today,
        today: today,
        allSessions: sessions,
        plans: [plan],
        dayFoodLogs: const [],
      );
      expect(wedTodayEmpty.visualState, DayVisualState.incomplete);

      final friFuturePlanned = WorkoutAnalytics.computeDaySummary(
        day: DateTime(2026, 12, 4), // Friday
        today: today,
        allSessions: sessions,
        plans: [plan],
        dayFoodLogs: const [],
      );
      expect(friFuturePlanned.visualState, DayVisualState.planned);

      final satFutureEmpty = WorkoutAnalytics.computeDaySummary(
        day: DateTime(2026, 12, 5),
        today: today,
        allSessions: sessions,
        plans: [plan],
        dayFoodLogs: const [],
      );
      expect(satFutureEmpty.visualState, DayVisualState.future);

      final insight = WorkoutAnalytics.computeWeeklyInsight(
        weekStartMonday: monday,
        today: today,
        allSessions: sessions,
      );
      expect(insight.weekNumber, 49);
      expect(insight.completedWorkouts, 1);
      expect(insight.avgDurationMinutes, 60);
      expect(insight.dailyMinutes, [60, 0, 0, 0, 0, 0, 0]);
      expect(insight.comparisonSummary, contains('+20% volume vs last week'));

      // Empty week check (must not divide by zero or fake % deltas)
      final emptyInsight = WorkoutAnalytics.computeWeeklyInsight(
        weekStartMonday: DateTime(2026, 10, 5),
        today: today,
        allSessions: sessions,
      );
      expect(emptyInsight.completedWorkouts, 0);
      expect(emptyInsight.avgDurationMinutes, 0);
      expect(emptyInsight.headline, 'No workouts logged this week');
    });

    test('computes PRs, detects new session PR hits, and suggests progressive overload', () {
      final oldSession = WorkoutSessionRecord(
        id: 's-old',
        title: 'Push 1',
        category: WorkoutCategory.push,
        status: WorkoutStatus.completed,
        workoutDate: '2026-11-25',
        startedAt: DateTime(2026, 11, 25, 18),
        durationSeconds: 2400,
        estimatedCaloriesBurned: 220,
        totalWorkingSets: 2,
        totalVolumeKg: 1200,
        exercises: [
          WorkoutExerciseItem(
            exerciseName: 'Bench Press',
            sets: [
              WorkoutSetItem(
                setNumber: 1,
                weightKg: 75,
                reps: 8,
                rpe: 8,
                completed: true,
              ),
            ],
          ),
        ],
      );

      final newSession = WorkoutSessionRecord(
        id: 's-new',
        title: 'Push 2',
        category: WorkoutCategory.push,
        status: WorkoutStatus.completed,
        workoutDate: '2026-12-01',
        startedAt: DateTime(2026, 12, 1, 18),
        durationSeconds: 2400,
        estimatedCaloriesBurned: 220,
        totalWorkingSets: 2,
        totalVolumeKg: 1280,
        exercises: [
          WorkoutExerciseItem(
            exerciseName: 'Bench Press',
            sets: [
              WorkoutSetItem(
                setNumber: 1,
                weightKg: 80,
                reps: 8,
                rpe: 8,
                completed: true,
              ),
            ],
          ),
        ],
      );

      final hits = WorkoutAnalytics.detectSessionPrs(
        newSession,
        [oldSession, newSession],
      );
      expect(hits.length, 1);
      expect(hits.first.isWeightPr, isTrue);
      expect(hits.first.newMaxWeightKg, 80);

      final prs = WorkoutAnalytics.computePersonalRecords([oldSession, newSession]);
      expect(prs.length, 1);
      expect(prs.first.suggestedWeightKg, 82.5);
      expect(WorkoutAnalytics.formatWeight(80, 'METRIC'), '80 kg');
      expect(WorkoutAnalytics.formatWeight(80, 'IMPERIAL'), contains('176.4 lb'));
    });
  });

  group('Stage 2 Encrypted Draft Recovery & Offline Workout Sync', () {
    test('persists active workout draft across vault close and reopen and replays offline workouts/plans', () async {
      final dir = Directory.systemTemp.createTempSync('forge-s2-sync');
      addTearDown(() async {
        await Hive.close();
        if (dir.existsSync()) dir.deleteSync(recursive: true);
      });

      final driver = InMemorySecretDriver();
      final tokenStore = SecureTokenStore(driver);
      final vault1 = OfflineVault(tokenStore: tokenStore);
      await vault1.initialize(storagePath: dir.path);

      // 1. Save active workout draft with rest timer and close vault (simulated app kill/restart)
      final draft = WorkoutSessionRecord(
        id: 'workout-draft-1',
        clientId: 'workout-draft-1',
        title: 'Unfinished Leg Day',
        category: WorkoutCategory.legs,
        status: WorkoutStatus.inProgress,
        workoutDate: '2026-12-02',
        startedAt: DateTime(2026, 12, 2, 19),
        durationSeconds: 300,
        estimatedCaloriesBurned: 20,
        totalWorkingSets: 1,
        totalVolumeKg: 1000,
        restTimerEndsAtMs: DateTime.now().millisecondsSinceEpoch + 60000,
        exercises: [
          WorkoutExerciseItem(
            exerciseName: 'Back Squat',
            sets: [
              WorkoutSetItem(
                setNumber: 1,
                weightKg: 100,
                reps: 10,
                completed: true,
              ),
            ],
          ),
        ],
      );
      await vault1.saveWorkoutDraft('user-a', draft.toJson());
      await vault1.close();

      // Reopen vault and confirm draft & isolation
      final vault2 = OfflineVault(tokenStore: SecureTokenStore(driver));
      await vault2.initialize(storagePath: dir.path);
      final restoredRaw = vault2.loadWorkoutDraft('user-a');
      expect(restoredRaw, isNotNull);
      final restored = WorkoutSessionRecord.fromJson(restoredRaw!);
      expect(restored.title, 'Unfinished Leg Day');
      expect(restored.restTimerEndsAtMs, isNotNull);
      expect(vault2.loadWorkoutDraft('user-b'), isNull);

      // 2. Offline workout & plan save -> online idempotent sync replay -> offline delete
      var online = false;
      final serverWorkouts = <Map<String, dynamic>>[];
      final serverPlans = <Map<String, dynamic>>[];

      final api = ForgeApiClient(
        baseUrl: 'https://forge.example/api/v1',
        tokenProvider: () async => 'jwt-a',
        httpClient: MockClient((req) async {
          if (!online) throw const SocketException('Offline');
          if (req.method == 'POST' && req.url.path == '/api/v1/workouts/plans') {
            final body = jsonDecode(req.body) as Map<String, dynamic>;
            final cid = body['clientId'];
            final idx = serverPlans.indexWhere((p) => p['clientId'] == cid);
            final saved = {
              ...body,
              'id': idx >= 0 ? serverPlans[idx]['id'] : 'srv-plan-1',
            };
            if (idx >= 0) {
              serverPlans[idx] = saved;
            } else {
              serverPlans.add(saved);
            }
            return http.Response(jsonEncode(saved), 201);
          }
          if (req.method == 'GET' && req.url.path == '/api/v1/workouts/plans') {
            return http.Response(jsonEncode(serverPlans), 200);
          }
          if (req.method == 'POST' &&
              req.url.path == '/api/v1/workouts/sessions') {
            final body = jsonDecode(req.body) as Map<String, dynamic>;
            final cid = body['clientId'];
            final idx = serverWorkouts.indexWhere((w) => w['clientId'] == cid);
            final saved = {
              ...body,
              'id': idx >= 0 ? serverWorkouts[idx]['id'] : 'srv-w-1',
              'totalWorkingSets': 1,
              'totalVolumeKg': 1000.0,
              'estimatedCaloriesBurned': 30,
            };
            if (idx >= 0) {
              serverWorkouts[idx] = saved;
            } else {
              serverWorkouts.add(saved);
            }
            return http.Response(jsonEncode(saved), 201);
          }
          if (req.method == 'GET' &&
              req.url.path == '/api/v1/workouts/sessions') {
            return http.Response(jsonEncode(serverWorkouts), 200);
          }
          if (req.method == 'DELETE' &&
              req.url.path.startsWith('/api/v1/workouts/sessions/')) {
            final id = req.url.pathSegments.last;
            serverWorkouts.removeWhere((w) => w['id'] == id);
            return http.Response(jsonEncode({'deleted': true, 'id': id}), 200);
          }
          return http.Response('[]', 200);
        }),
      );

      final sync = SyncService(api: api, vault: vault2);

      // Save plan & finished workout while offline
      final savedPlan = await sync.savePlanOfflineFirst(
        'user-a',
        WorkoutPlanRecord(
          id: 'plan-local-1',
          clientId: 'plan-local-1',
          name: 'Leg Split',
          splitType: 'LEGS',
          scheduledWeekdays: [3],
          exercises: [
            WorkoutPlanExerciseItem(exerciseName: 'Back Squat'),
          ],
        ),
      );
      expect(savedPlan.syncStatus, 'pending');

      draft.status = WorkoutStatus.completed;
      final savedWorkout = await sync.saveWorkoutOfflineFirst('user-a', draft);
      expect(savedWorkout.syncStatus, 'pending');
      expect(sync.pendingCount('user-a'), 2);

      // Come back online -> refresh reconciles outbox idempotently
      online = true;
      final refreshedPlans = await sync.refreshPlans('user-a');
      final refreshedWorkouts = await sync.refreshWorkouts('user-a');
      expect(refreshedPlans.plans.length, 1);
      expect(refreshedPlans.plans.first.id, 'srv-plan-1');
      expect(refreshedWorkouts.workouts.length, 1);
      expect(refreshedWorkouts.workouts.first.id, 'srv-w-1');
      expect(refreshedWorkouts.workouts.first.syncStatus, 'synced');
      expect(sync.pendingCount('user-a'), 0);

      // Delete synced workout using either synced record OR old client object while offline
      online = false;
      await sync.deleteWorkoutOfflineFirst('user-a', savedWorkout);
      expect(sync.pendingCount('user-a'), 1);

      online = true;
      final afterDelete = await sync.refreshWorkouts('user-a');
      expect(afterDelete.workouts, isEmpty);
      expect(serverWorkouts, isEmpty);
      expect(sync.pendingCount('user-a'), 0);

      // Hydration persistence & isolation across vault restart
      await vault2.saveHydrationMl('user-a', '2026-12-07', 750);
      await vault2.close();
      final vault3 = OfflineVault(tokenStore: SecureTokenStore(driver));
      await vault3.initialize(storagePath: dir.path);
      expect(vault3.loadHydrationMl('user-a', '2026-12-07'), 750);
      expect(vault3.loadHydrationMl('user-b', '2026-12-07'), 0);
      await vault3.close();
    });

    test('encodes and decodes SetType.failure and supersetGroup cleanly', () {
      final ex = WorkoutExerciseItem(
        exerciseName: 'Incline Bench Press',
        supersetGroup: 'B',
        notes: 'Pause 1s on chest',
        sets: [
          WorkoutSetItem(setNumber: 1, setType: SetType.failure, weightKg: 60, reps: 10, completed: true),
        ],
      );
      final encoded = ex.toJson();
      expect(encoded['notes'], '[SS:B] Pause 1s on chest');
      final decoded = WorkoutExerciseItem.fromJson(encoded);
      expect(decoded.supersetGroup, 'B');
      expect(decoded.notes, 'Pause 1s on chest');
      expect(decoded.sets.first.setType, SetType.failure);
      expect(decoded.sets.first.setType.badge, 'F');
    });

    testWidgets('Pro WorkoutSessionScreen supports duplicate set, superset tag, swap & plate calculator at 390x844', (tester) async {
      await tester.binding.setSurfaceSize(const Size(390, 844));
      addTearDown(() => tester.binding.setSurfaceSize(null));

      final vault = OfflineVault(tokenStore: SecureTokenStore(InMemorySecretDriver()));
      final api = ForgeApiClient(
        baseUrl: 'https://forge.example/api/v1',
        tokenProvider: () async => 'jwt',
        httpClient: MockClient((_) async => http.Response('[]', 200)),
      );
      final sync = SyncService(api: api, vault: vault);
      final session = ForgeSession(
        userId: 'u1',
        userName: 'Tester',
        role: UserRole.client,
        preferredUnits: 'METRIC',
      );
      final initial = WorkoutSessionRecord(
        id: 'w-pro',
        title: 'Upper Power',
        category: WorkoutCategory.push,
        status: WorkoutStatus.inProgress,
        workoutDate: '2026-12-07',
        startedAt: DateTime.now(),
        durationSeconds: 0,
        estimatedCaloriesBurned: 0,
        totalWorkingSets: 0,
        totalVolumeKg: 0,
        exercises: [
          WorkoutExerciseItem(
            exerciseName: 'Barbell Bench Press',
            sets: [WorkoutSetItem(setNumber: 1, weightKg: 60, reps: 8)],
          ),
        ],
      );

      await tester.pumpWidget(
        MaterialApp(
          theme: buildForgeDarkTheme(),
          home: WorkoutSessionScreen(
            session: session,
            api: api,
            vault: vault,
            sync: sync,
            historicalSessions: const [],
            initialWorkout: initial,
          ),
        ),
      );
      await tester.pump();

      // Duplicate set
      await tester.ensureVisible(find.byKey(const Key('workout-dup-set-0')));
      await tester.tap(find.byKey(const Key('workout-dup-set-0')));
      await tester.pump();
      expect(find.byKey(const Key('set-weight-0-1')), findsOneWidget);

      // Cycle superset badge -> SS A
      await tester.ensureVisible(find.byKey(const Key('workout-ex-menu-0')));
      await tester.tap(find.byKey(const Key('workout-ex-menu-0')));
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 350));
      await tester.tap(find.text('Tag superset (A/B/C)'));
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 350));
      expect(find.text('SS A'), findsOneWidget);

      // Open Plate Calculator for 60 kg -> 1x 20 kg / side
      await tester.tap(find.byKey(const Key('workout-plate-calc-btn')));
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 350));
      expect(find.text('Barbell Plate Calculator'), findsOneWidget);
      expect(find.text('1× 20.0 kg / side'), findsOneWidget);
      await tester.tapAt(const Offset(10, 10));
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 350));
      expect(tester.takeException(), isNull);
      await tester.pumpWidget(const SizedBox.shrink());
      await tester.pump();
    });
  });
}
