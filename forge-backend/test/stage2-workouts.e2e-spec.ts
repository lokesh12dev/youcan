import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';

interface JsonResult<T = Record<string, unknown>> {
  status: number;
  body: T;
}

describe('Forge Fitness Backend Stage 2 Workout Engine (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let baseUrl: string;
  let tokenA: string;
  let tokenB: string;
  let userAId: string;

  async function api<T = Record<string, unknown>>(
    method: string,
    path: string,
    options: { token?: string; body?: Record<string, unknown> } = {},
  ): Promise<JsonResult<T>> {
    const res = await fetch(`${baseUrl}${path}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
      },
      body: options.body ? JSON.stringify(options.body) : undefined,
    });
    const text = await res.text();
    const parsed = (text ? JSON.parse(text) : {}) as T;
    return { status: res.status, body: parsed };
  }

  beforeAll(async () => {
    if (!process.env.DATABASE_URL || !process.env.DATABASE_URL.includes('forge_test')) {
      throw new Error(
        `Refusing to run E2E suite without isolated forge_test database (got DATABASE_URL=${process.env.DATABASE_URL})`,
      );
    }

    process.env.JWT_SECRET =
      process.env.JWT_SECRET || 'stage2-e2e-test-jwt-secret-minimum-32-bytes';
    process.env.ENABLE_PHASE2_WORKSPACES = 'false';

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );

    await app.init();
    await app.listen(0, '127.0.0.1');
    const url = (await app.getUrl()).replace('[::1]', '127.0.0.1');
    baseUrl = `${url}/api/v1`;

    prisma = app.get(PrismaService);
    await prisma.workoutSet.deleteMany();
    await prisma.workoutSessionExercise.deleteMany();
    await prisma.workoutSession.deleteMany();
    await prisma.workoutPlanExercise.deleteMany();
    await prisma.workoutPlan.deleteMany();
    await prisma.user.deleteMany({
      where: { email: { in: ['w2a@forge.test', 'w2b@forge.test'] } },
    });

    const regA = await api<{ accessToken: string; user: { id: string } }>(
      'POST',
      '/auth/register',
      {
        body: {
          name: 'Vikram Athlete',
          email: 'w2a@forge.test',
          password: 'StrongPassword123!',
        },
      },
    );
    expect(regA.status).toBe(201);
    tokenA = regA.body.accessToken;
    userAId = regA.body.user.id;

    const regB = await api<{ accessToken: string }>('POST', '/auth/register', {
      body: {
        name: 'Meera Athlete',
        email: 'w2b@forge.test',
        password: 'StrongPassword123!',
      },
    });
    expect(regB.status).toBe(201);
    tokenB = regB.body.accessToken;
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  it('rejects unauthenticated access on all workout routes', async () => {
    for (const [method, endpoint] of [
      ['GET', '/workouts/plans'],
      ['GET', '/workouts/sessions'],
      ['GET', '/workouts/prs'],
      ['POST', '/workouts/sessions'],
    ] as const) {
      const res = await api(method, endpoint);
      expect(res.status).toBe(401);
    }
  });

  it('supports WorkoutPlan idempotent clientId upsert, strict cross-user 403, and preserves linked historical sessions on plan delete', async () => {
    const planCreate = await api<{
      id: string;
      name: string;
      scheduledWeekdays: number[];
      exercises: Array<{
        exerciseName: string;
        targetRepsMax: number | null;
        tempo: string | null;
        targetRpe: number | null;
        targetRir: number | null;
      }>;
    }>('POST', '/workouts/plans', {
      token: tokenA,
      body: {
        clientId: 'plan-client-1',
        name: 'Push Hypertrophy A',
        splitType: 'PUSH',
        scheduledWeekdays: [4, 1, 1],
        exercises: [
          {
            exerciseName: 'Barbell Bench Press',
            targetSets: 3,
            targetReps: 8,
            targetRepsMax: 12,
            tempo: '3-1-1-0',
            targetRpe: 8,
            targetRir: 2,
            restSeconds: 120,
          },
        ],
      },
    });
    expect(planCreate.status).toBe(201);
    expect(planCreate.body.scheduledWeekdays).toEqual([1, 4]);
    expect(planCreate.body.exercises[0]).toMatchObject({
      targetRepsMax: 12,
      tempo: '3-1-1-0',
      targetRpe: 8,
      targetRir: 2,
    });
    const planId = planCreate.body.id;

    // Malformed tempo is rejected by the DTO instead of being stored.
    expect(
      (
        await api('POST', '/workouts/plans', {
          token: tokenA,
          body: {
            name: 'Bad tempo',
            splitType: 'PUSH',
            exercises: [
              {
                exerciseName: 'Barbell Bench Press',
                targetSets: 1,
                targetReps: 1,
                tempo: 'fast',
                restSeconds: 10,
              },
            ],
          },
        })
      ).status,
    ).toBe(400);

    // Idempotent upsert via same clientId updates in place
    const planIdempotent = await api<{ id: string; name: string }>(
      'POST',
      '/workouts/plans',
      {
        token: tokenA,
        body: {
          clientId: 'plan-client-1',
          name: 'Push Hypertrophy V2',
          splitType: 'PUSH',
          scheduledWeekdays: [1, 4],
          exercises: [
            {
              exerciseName: 'Barbell Bench Press',
              targetSets: 4,
              targetReps: 8,
              restSeconds: 120,
            },
          ],
        },
      },
    );
    expect(planIdempotent.status).toBe(201);
    expect(planIdempotent.body.id).toBe(planId);
    expect(planIdempotent.body.name).toBe('Push Hypertrophy V2');

    // Cross-user protections
    expect(
      (
        await api('POST', '/workouts/plans', {
          token: tokenB,
          body: {
            clientId: 'plan-client-1',
            name: 'Hijack',
            splitType: 'PUSH',
            exercises: [],
          },
        })
      ).status,
    ).toBe(403);

    expect(
      (
        await api('PATCH', `/workouts/plans/${planId}`, {
          token: tokenB,
          body: { name: 'Hacked' },
        })
      ).status,
    ).toBe(403);

    expect(
      (await api('DELETE', `/workouts/plans/${planId}`, { token: tokenB })).status,
    ).toBe(403);

    // User B cannot link User A's planId to a session
    expect(
      (
        await api('POST', '/workouts/sessions', {
          token: tokenB,
          body: {
            planId,
            title: 'Cross-user link attempt',
            category: 'PUSH',
            status: 'COMPLETED',
            workoutDate: '2026-12-01',
            durationSeconds: 1800,
            exercises: [],
          },
        })
      ).status,
    ).toBe(403);

    // User A creates a linked session, then deletes the plan -> session stays intact with planId=null
    const linkedSession = await api<{ id: string; planId: string }>(
      'POST',
      '/workouts/sessions',
      {
        token: tokenA,
        body: {
          planId,
          title: 'Tuesday Push',
          category: 'PUSH',
          status: 'COMPLETED',
          workoutDate: '2026-12-01',
          durationSeconds: 1800,
          exercises: [
            {
              exerciseName: 'Barbell Bench Press',
              sets: [
                {
                  setNumber: 1,
                  setType: 'WORKING',
                  weightKg: 60,
                  reps: 8,
                  completed: true,
                },
              ],
            },
          ],
        },
      },
    );
    expect(linkedSession.status).toBe(201);
    expect(linkedSession.body.planId).toBe(planId);

    expect(
      (await api('DELETE', `/workouts/plans/${planId}`, { token: tokenA })).status,
    ).toBe(200);

    const sessionAfterPlanDelete = await api<{ id: string; planId: string | null }>(
      'GET',
      `/workouts/sessions/${linkedSession.body.id}`,
      { token: tokenA },
    );
    expect(sessionAfterPlanDelete.status).toBe(200);
    expect(sessionAfterPlanDelete.body.planId).toBeNull();
  });

  it('computes working sets, volume, MET calories, enforces isolation, computes PRs & progressive overload, and cascades account deletion', async () => {
    const pullCreate = await api<{
      id: string;
      totalWorkingSets: number;
      totalVolumeKg: number;
      estimatedCaloriesBurned: number;
    }>('POST', '/workouts/sessions', {
      token: tokenA,
      body: {
        clientId: 'session-pull-1',
        title: 'Pull Day Heavy',
        category: 'PULL',
        status: 'COMPLETED',
        workoutDate: '2026-12-02',
        durationSeconds: 3600,
        bodyWeightKg: 70,
        exercises: [
          {
            exerciseName: 'Barbell Bench Press',
            sets: [
              // Warmup and incomplete sets must NOT count in working sets or volume
              {
                setNumber: 1,
                setType: 'WARMUP',
                weightKg: 40,
                reps: 10,
                completed: true,
              },
              {
                setNumber: 2,
                setType: 'WORKING',
                weightKg: 80,
                reps: 8,
                rpe: 8,
                completed: true,
              },
              {
                setNumber: 3,
                setType: 'WORKING',
                weightKg: 80,
                reps: 8,
                rpe: 8.5,
                completed: true,
              },
              {
                setNumber: 4,
                setType: 'WORKING',
                weightKg: 90,
                reps: 5,
                completed: false,
              },
            ],
          },
        ],
      },
    });
    expect(pullCreate.status).toBe(201);
    expect(pullCreate.body.totalWorkingSets).toBe(2);
    expect(pullCreate.body.totalVolumeKg).toBe(1280);
    expect(pullCreate.body.estimatedCaloriesBurned).toBe(Math.round(4.8 * 70 * 1));
    const pullId = pullCreate.body.id;

    // Rest day explicitly logs 0 kcal / 0 sets
    const restDay = await api<{ estimatedCaloriesBurned: number; totalWorkingSets: number }>(
      'POST',
      '/workouts/sessions',
      {
        token: tokenA,
        body: {
          title: 'Active Recovery Rest',
          category: 'REST',
          status: 'REST',
          workoutDate: '2026-12-03',
          durationSeconds: 0,
          exercises: [],
        },
      },
    );
    expect(restDay.status).toBe(201);
    expect(restDay.body.estimatedCaloriesBurned).toBe(0);
    expect(restDay.body.totalWorkingSets).toBe(0);

    // User B isolation + fake super-heavy set that must never leak into User A PRs
    expect(
      (await api('GET', `/workouts/sessions/${pullId}`, { token: tokenB })).status,
    ).toBe(403);
    expect(
      (
        await api('PATCH', `/workouts/sessions/${pullId}`, {
          token: tokenB,
          body: { title: 'Tampered' },
        })
      ).status,
    ).toBe(403);
    expect(
      (await api('DELETE', `/workouts/sessions/${pullId}`, { token: tokenB })).status,
    ).toBe(403);

    await api('POST', '/workouts/sessions', {
      token: tokenB,
      body: {
        title: 'User B Bench',
        category: 'PUSH',
        status: 'COMPLETED',
        workoutDate: '2026-12-02',
        durationSeconds: 1800,
        exercises: [
          {
            exerciseName: 'Barbell Bench Press',
            sets: [
              {
                setNumber: 1,
                setType: 'WORKING',
                weightKg: 220,
                reps: 10,
                completed: true,
              },
            ],
          },
        ],
      },
    });

    // PRs + Progressive Overload for User A (completely isolated from User B's 220kg)
    const prsA = await api<
      Array<{
        exerciseName: string;
        maxWeightKg: number;
        bestEstimated1RmKg: number;
        bestSetVolumeKg: number;
        suggestedNextTarget: { weightKg: number; reps: number };
      }>
    >('GET', '/workouts/prs?exercise=bench', { token: tokenA });
    expect(prsA.status).toBe(200);
    expect(prsA.body.length).toBe(1);
    expect(prsA.body[0].maxWeightKg).toBe(80);
    expect(prsA.body[0].bestEstimated1RmKg).toBe(101.3);
    expect(prsA.body[0].bestSetVolumeKg).toBe(640);
    expect(prsA.body[0].suggestedNextTarget.weightKg).toBe(82.5);

    // Edit session recalculates totals
    const patched = await api<{ totalWorkingSets: number; totalVolumeKg: number }>(
      'PATCH',
      `/workouts/sessions/${pullId}`,
      {
        token: tokenA,
        body: {
          durationSeconds: 5400,
          exercises: [
            {
              exerciseName: 'Barbell Bench Press',
              sets: [
                {
                  setNumber: 1,
                  setType: 'WORKING',
                  weightKg: 82.5,
                  reps: 8,
                  completed: true,
                },
              ],
            },
          ],
        },
      },
    );
    expect(patched.status).toBe(200);
    expect(patched.body.totalWorkingSets).toBe(1);
    expect(patched.body.totalVolumeKg).toBe(660);

    // Delete account cascades all plans and workout sessions
    expect((await api('DELETE', '/auth/me', { token: tokenA })).status).toBe(200);
    expect(
      await prisma.workoutSession.count({ where: { userId: userAId } }),
    ).toBe(0);
    expect(
      await prisma.workoutPlan.count({ where: { userId: userAId } }),
    ).toBe(0);
  });
});
