import { ValidationPipe } from '@nestjs/common';
import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';

interface JsonResult<T = Record<string, unknown>> {
  status: number;
  body: T;
}

describe('Forge Fitness Backend Stage 1 Security & Ownership (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let baseUrl: string;
  let seededExerciseId: string;
  let seededGymId: string;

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
      process.env.JWT_SECRET || 'stage1-e2e-test-jwt-secret-minimum-32-bytes';
    process.env.ENABLE_PHASE2_WORKSPACES = 'false';
    delete process.env.GOOGLE_CLIENT_ID;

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

    // Clean only Stage 1 E2E test users & records on forge_test without touching Phase 2/Phase 1 orgs
    const stage1Emails = [
      'trainer.blocked@forge.test',
      'owner.blocked@forge.test',
      'bad.invite@forge.test',
      'usera@forge.test',
      'userb@forge.test',
      'otp.client@forge.test',
      'rl5@forge.test',
      'rl-blocked@forge.test',
    ];
    const stage1Users = await prisma.user.findMany({
      where: { email: { in: stage1Emails } },
      select: { id: true },
    });
    const stage1UserIds = stage1Users.map((u) => u.id);
    if (stage1UserIds.length > 0) {
      await prisma.exerciseFeedback.deleteMany({
        where: { userId: { in: stage1UserIds } },
      });
      await prisma.formSession.deleteMany({
        where: { userId: { in: stage1UserIds } },
      });
      await prisma.foodLog.deleteMany({
        where: { userId: { in: stage1UserIds } },
      });
      await prisma.spaceMessage.deleteMany({
        where: {
          OR: [
            { senderId: { in: stage1UserIds } },
            { receiverId: { in: stage1UserIds } },
          ],
        },
      });
      await prisma.gymMembership.deleteMany({
        where: { userId: { in: stage1UserIds } },
      });
      await prisma.user.deleteMany({
        where: { id: { in: stage1UserIds } },
      });
    }
    await prisma.otpCode.deleteMany({
      where: { target: { in: stage1Emails } },
    });

    const ex = await prisma.exercise.upsert({
      where: { assetId: 'E2E-EX-001' },
      update: {},
      create: {
        assetId: 'E2E-EX-001',
        name: 'High-to-Low Cable Woodchop',
        section: '06 Core',
        muscleSection: 'Obliques',
        primaryMuscles: 'Obliques, Transverse Abdominis',
        targetZones: JSON.stringify(['Side abs / obliques']),
        warningZones: JSON.stringify(['Lower back']),
      },
    });
    seededExerciseId = ex.id;

    const gym = await prisma.gym.upsert({
      where: { inviteCode: 'FORGE-E2E-01' },
      update: {},
      create: {
        name: 'E2E Iron House Chennai',
        locality: 'Adyar',
        pinCode: '600020',
        zone: 'South Chennai',
        inviteCode: 'FORGE-E2E-01',
        monthlyFeeInr: null,
        activeOccupancy: 0,
      },
    });
    seededGymId = gym.id;
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  it('exposes public health status reflecting Phase 1 pilot mode', async () => {
    const res = await api('GET', '/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      status: 'ok',
      pilotPhase: 1,
      phase2WorkspacesEnabled: false,
    });
  });

  it('enforces default-deny JWT guard on all protected APIs', async () => {
    for (const path of [
      '/auth/me',
      '/exercises',
      '/gyms',
      '/learn/food-logs',
      '/form/sessions',
    ]) {
      const res = await api('GET', path);
      expect(res.status).toBe(401);
    }
  });

  it('registers CLIENT accounts only, validates invite codes, rejects bad login & unconfigured Google', async () => {
    const trainerAttempt = await api('POST', '/auth/register', {
      body: {
        name: 'Blocked Trainer',
        email: 'trainer.blocked@forge.test',
        password: 'StrongPassword123!',
        role: 'TRAINER',
      },
    });
    expect(trainerAttempt.status).toBe(403);

    const ownerAttempt = await api('POST', '/auth/register', {
      body: {
        name: 'Blocked Owner',
        email: 'owner.blocked@forge.test',
        password: 'StrongPassword123!',
        role: 'OWNER',
      },
    });
    expect(ownerAttempt.status).toBe(403);

    const badInvite = await api('POST', '/auth/register', {
      body: {
        name: 'Bad Invite',
        email: 'bad.invite@forge.test',
        password: 'StrongPassword123!',
        inviteCode: 'NO_SUCH_GYM',
      },
    });
    expect(badInvite.status).toBe(400);

    const userARes = await api<{
      accessToken: string;
      user: { id: string; role: string; passwordHash?: string };
    }>('POST', '/auth/register', {
      body: {
        name: 'Arjun UserA',
        email: 'usera@forge.test',
        password: 'StrongPassword123!',
        inviteCode: 'FORGE-E2E-01',
      },
    });
    expect(userARes.status).toBe(201);
    expect(userARes.body.accessToken).toBeTruthy();
    expect(userARes.body.user.role).toBe('CLIENT');
    expect(userARes.body.user.passwordHash).toBeUndefined();

    const duplicate = await api('POST', '/auth/register', {
      body: {
        name: 'Duplicate',
        email: 'usera@forge.test',
        password: 'StrongPassword123!',
      },
    });
    expect(duplicate.status).toBe(409);

    const wrongPass = await api('POST', '/auth/login', {
      body: {
        identifier: 'usera@forge.test',
        password: 'WrongPassword!',
      },
    });
    expect(wrongPass.status).toBe(401);

    const validLogin = await api<{ accessToken: string }>('POST', '/auth/login', {
      body: {
        identifier: 'usera@forge.test',
        password: 'StrongPassword123!',
      },
    });
    expect(validLogin.status).toBe(201);
    expect(validLogin.body.accessToken).toBeTruthy();

    const googleFailClosed = await api('POST', '/auth/google', {
      body: {
        idToken: 'fake-google-id-token',
      },
    });
    expect(googleFailClosed.status).toBe(401);

    // Check linked gym
    const me = await api<{ activeGymId: string }>('GET', '/auth/me', {
      token: validLogin.body.accessToken,
    });
    expect(me.status).toBe(200);
    expect(me.body.activeGymId).toBe(seededGymId);
  });

  it('rejects OpenWA/SMS OTP, hashes Email OTP codes, enforces 5-attempt lockout & rate limit', async () => {
    // Hit 1 of 5 on /auth/otp/request (@RateLimit(5, 60))
    const waAttempt = await api('POST', '/auth/otp/request', {
      body: {
        target: '+919999999999',
        channel: 'WHATSAPP',
      },
    });
    expect(waAttempt.status).toBe(400);

    // Hit 2 of 5
    const smsAttempt = await api('POST', '/auth/otp/request', {
      body: {
        target: '+919999999999',
        channel: 'SMS',
      },
    });
    expect(smsAttempt.status).toBe(400);

    // Hit 3 of 5
    const otpReq = await api<{ sent: boolean; devOtpPreview?: string }>(
      'POST',
      '/auth/otp/request',
      {
        body: {
          target: 'otp.client@forge.test',
          channel: 'EMAIL',
        },
      },
    );
    expect(otpReq.status).toBe(201);
    expect(otpReq.body.sent).toBe(true);
    const validCode = otpReq.body.devOtpPreview;
    expect(validCode).toMatch(/^\d{6}$/);

    // Verify stored OTP is hashed, not plaintext
    const otpRow = await prisma.otpCode.findFirst({
      where: { target: 'otp.client@forge.test' },
      orderBy: { createdAt: 'desc' },
    });
    expect(otpRow).toBeTruthy();
    expect(otpRow!.codeHash).not.toBe(validCode);
    expect(otpRow!.codeHash.length).toBe(64);

    // 5 failed verification attempts lock the OTP
    for (let i = 0; i < 5; i++) {
      const badVerify = await api('POST', '/auth/otp/verify', {
        body: {
          target: 'otp.client@forge.test',
          channel: 'EMAIL',
          code: '000000',
        },
      });
      expect(badVerify.status).toBe(401);
    }

    // Even the previously valid code must now fail because OTP was locked & consumed
    const lockedVerify = await api('POST', '/auth/otp/verify', {
      body: {
        target: 'otp.client@forge.test',
        channel: 'EMAIL',
        code: validCode!,
      },
    });
    expect(lockedVerify.status).toBe(401);

    // Hit 4 of 5: Request fresh OTP and succeed
    const freshReq = await api<{ devOtpPreview: string }>(
      'POST',
      '/auth/otp/request',
      {
        body: {
          target: 'otp.client@forge.test',
          channel: 'EMAIL',
        },
      },
    );
    expect(freshReq.status).toBe(201);
    const okVerify = await api<{ accessToken: string; user: { role: string } }>(
      'POST',
      '/auth/otp/verify',
      {
        body: {
          target: 'otp.client@forge.test',
          channel: 'EMAIL',
          code: freshReq.body.devOtpPreview,
          name: 'OTP Member',
        },
      },
    );
    expect(okVerify.status).toBe(201);
    expect(okVerify.body.user.role).toBe('CLIENT');

    // Password reset via Email OTP updates password & revokes old tokenVersion
    const resetOtpReq = await api<{ devOtpPreview: string }>('POST', '/auth/otp/request', {
      body: { target: 'otp.client@forge.test', channel: 'EMAIL', purpose: 'PASSWORD_RESET' },
    });
    expect(resetOtpReq.status).toBe(201);

    // Purpose isolation: SIGNIN verify endpoint cannot consume a PASSWORD_RESET OTP
    const crossPurposeVerify = await api('POST', '/auth/otp/verify', {
      body: {
        target: 'otp.client@forge.test',
        channel: 'EMAIL',
        code: resetOtpReq.body.devOtpPreview,
      },
    });
    expect(crossPurposeVerify.status).toBe(401);

    const badReset = await api('POST', '/auth/otp/reset-password', {
      body: {
        target: 'otp.client@forge.test',
        channel: 'EMAIL',
        code: '999999',
        newPassword: 'ResetPassword123!',
      },
    });
    expect(badReset.status).toBe(401);

    const okReset = await api<{ accessToken: string }>('POST', '/auth/otp/reset-password', {
      body: {
        target: 'otp.client@forge.test',
        channel: 'EMAIL',
        code: resetOtpReq.body.devOtpPreview,
        newPassword: 'ResetPassword123!',
      },
    });
    expect(okReset.status).toBe(201);
    expect(okReset.body.accessToken).toBeTruthy();

    // OTP cannot be replayed after successful password reset
    const replayReset = await api('POST', '/auth/otp/reset-password', {
      body: {
        target: 'otp.client@forge.test',
        channel: 'EMAIL',
        code: resetOtpReq.body.devOtpPreview,
        newPassword: 'AnotherPassword123!',
      },
    });
    expect(replayReset.status).toBe(401);

    // Old token revoked after password reset
    const oldTokenCheck = await api('GET', '/auth/me', { token: okVerify.body.accessToken });
    expect(oldTokenCheck.status).toBe(401);

    // Hit 5 rate-limit test
    const throttled = await api('POST', '/auth/otp/request', {
      body: {
        target: 'rl-blocked@forge.test',
        channel: 'EMAIL',
      },
    });
    expect(throttled.status).toBe(429);
  });

  it('enforces per-user ownership, idempotent sync, pilot gate 403, token revocation & cascade delete', async () => {
    const loginA = await api<{ accessToken: string; user: { id: string } }>(
      'POST',
      '/auth/login',
      {
        body: {
          identifier: 'usera@forge.test',
          password: 'StrongPassword123!',
        },
      },
    );
    const tokenA = loginA.body.accessToken;
    const userAId = loginA.body.user.id;

    const regB = await api<{ accessToken: string; user: { id: string } }>(
      'POST',
      '/auth/register',
      {
        body: {
          name: 'Bala UserB',
          email: 'userb@forge.test',
          password: 'StrongPassword123!',
        },
      },
    );
    const tokenB = regB.body.accessToken;
    const userBId = regB.body.user.id;

    // 1. FoodLog create + idempotent clientId upsert + cross-user 403 isolation
    const today = '2026-12-02';
    const createdFood = await api<{ id: string; calories: number }>(
      'POST',
      '/learn/food-logs',
      {
        token: tokenA,
        body: {
          clientId: 'client-sync-101',
          mealType: 'Breakfast',
          itemName: 'Idli & Sambar',
          calories: 320,
          proteinGrams: 12,
          loggedDate: today,
        },
      },
    );
    expect(createdFood.status).toBe(201);
    const foodId = createdFood.body.id;

    const idempotentUpsert = await api<{ id: string; calories: number }>(
      'POST',
      '/learn/food-logs',
      {
        token: tokenA,
        body: {
          clientId: 'client-sync-101',
          mealType: 'Breakfast',
          itemName: 'Idli & Sambar',
          calories: 360,
          proteinGrams: 14,
          loggedDate: today,
        },
      },
    );
    expect(idempotentUpsert.status).toBe(201);
    expect(idempotentUpsert.body.id).toBe(foodId);
    expect(idempotentUpsert.body.calories).toBe(360);

    // User B cannot collide on User A's clientId, nor read/patch/delete User A's FoodLog
    const hijackClientId = await api('POST', '/learn/food-logs', {
      token: tokenB,
      body: {
        clientId: 'client-sync-101',
        mealType: 'Lunch',
        itemName: 'Hijack',
        calories: 100,
        loggedDate: today,
      },
    });
    expect(hijackClientId.status).toBe(403);

    const listB = await api<Array<{ id: string }>>(
      'GET',
      `/learn/food-logs?date=${today}`,
      { token: tokenB },
    );
    expect(listB.status).toBe(200);
    expect(listB.body.some((r) => r.id === foodId)).toBe(false);

    const patchByB = await api('PATCH', `/learn/food-logs/${foodId}`, {
      token: tokenB,
      body: { calories: 999 },
    });
    expect(patchByB.status).toBe(403);

    const deleteByB = await api('DELETE', `/learn/food-logs/${foodId}`, {
      token: tokenB,
    });
    expect(deleteByB.status).toBe(403);

    const patchByA = await api<{ calories: number }>(
      'PATCH',
      `/learn/food-logs/${foodId}`,
      {
        token: tokenA,
        body: { calories: 380 },
      },
    );
    expect(patchByA.status).toBe(200);
    expect(patchByA.body.calories).toBe(380);

    // 2. FormSession & ExerciseFeedback strict ownership isolation
    const formA = await api<{ id: string; userId: string }>(
      'POST',
      '/form/sessions',
      {
        token: tokenA,
        body: {
          exerciseName: 'Squat',
          totalReps: 8,
          avgFormScore: 91,
        },
      },
    );
    expect(formA.status).toBe(201);
    expect(formA.body.userId).toBe(userAId);

    const formsB = await api<Array<{ id: string }>>('GET', '/form/sessions', {
      token: tokenB,
    });
    expect(formsB.status).toBe(200);
    expect(formsB.body).toEqual([]);

    const feedbackA = await api<{ id: string; userId: string }>(
      'POST',
      `/exercises/${seededExerciseId}/feedback`,
      {
        token: tokenA,
        body: { feltZone: 'Side abs / obliques', isWarningZone: false },
      },
    );
    expect(feedbackA.status).toBe(201);
    expect(feedbackA.body.userId).toBe(userAId);

    const feedbackListB = await api<Array<{ id: string }>>(
      'GET',
      '/exercises/feedback/mine',
      { token: tokenB },
    );
    expect(feedbackListB.status).toBe(200);
    expect(feedbackListB.body).toEqual([]);

    // 3. Pilot phase gates block Phase 2 Space & Owner endpoints even for OWNER DB role
    for (const [method, endpoint] of [
      ['GET', `/space/messages?peerId=${userBId}`],
      ['POST', '/space/messages'],
      ['GET', '/space/trainer/roster'],
      ['GET', '/owner/overview'],
    ] as const) {
      const blocked = await api(method, endpoint, {
        token: tokenA,
        body: method === 'POST' ? { receiverId: userBId, body: 'hi' } : undefined,
      });
      expect(blocked.status).toBe(403);
    }

    // Even if user B were escalated to OWNER in DB directly, PilotFeatureGuard still blocks
    await prisma.user.update({
      where: { id: userBId },
      data: { role: 'OWNER' },
    });
    const reloginB = await api<{ accessToken: string }>('POST', '/auth/login', {
      body: {
        identifier: 'userb@forge.test',
        password: 'StrongPassword123!',
      },
    });
    const blockedOwnerEvenDb = await api('GET', '/owner/overview', {
      token: reloginB.body.accessToken,
    });
    expect(blockedOwnerEvenDb.status).toBe(403);

    // 4. Logout increments tokenVersion -> revokes prior JWT immediately
    const logoutRes = await api('POST', '/auth/logout', { token: tokenA });
    expect(logoutRes.status).toBe(201);

    const revokedCheck = await api('GET', '/auth/me', { token: tokenA });
    expect(revokedCheck.status).toBe(401);

    // 5. Re-login, verify FoodLog delete, then DELETE /auth/me cascades user data
    const reloginA = await api<{ accessToken: string }>('POST', '/auth/login', {
      body: {
        identifier: 'usera@forge.test',
        password: 'StrongPassword123!',
      },
    });
    const tokenA2 = reloginA.body.accessToken;

    const delFoodA = await api('DELETE', `/learn/food-logs/${foodId}`, {
      token: tokenA2,
    });
    expect(delFoodA.status).toBe(200);

    const delMissingFood = await api('DELETE', `/learn/food-logs/${foodId}`, {
      token: tokenA2,
    });
    expect(delMissingFood.status).toBe(404);

    // Add one FoodLog back to confirm DELETE /auth/me cascades everything cleanly
    await api('POST', '/learn/food-logs', {
      token: tokenA2,
      body: {
        mealType: 'Dinner',
        itemName: 'Cascade Meal',
        calories: 400,
        loggedDate: today,
      },
    });

    const delAccount = await api('DELETE', '/auth/me', { token: tokenA2 });
    expect(delAccount.status).toBe(200);

    expect(await api('GET', '/auth/me', { token: tokenA2 })).toMatchObject({
      status: 401,
    });
    expect(
      await prisma.foodLog.count({ where: { userId: userAId } }),
    ).toBe(0);
    expect(
      await prisma.formSession.count({ where: { userId: userAId } }),
    ).toBe(0);
    expect(
      await prisma.exerciseFeedback.count({ where: { userId: userAId } }),
    ).toBe(0);
  });
});
