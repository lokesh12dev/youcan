import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';

interface JsonResult<T = Record<string, unknown>> {
  status: number;
  body: T;
}

interface MeasurementBody {
  id: string;
  measuredOn: string;
  weightKg: number | null;
  waistCm: number | null;
  notes: string | null;
}

describe('Client progress & body measurements (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let baseUrl: string;
  let tokenA: string;
  let tokenB: string;
  let userAId: string;
  let metricId: string;

  const emailA = 'progress-a@forge.test';
  const emailB = 'progress-b@forge.test';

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

  function daysAgoKey(days: number): string {
    const d = new Date(Date.now() - days * 86_400_000);
    return d.toISOString().slice(0, 10);
  }

  beforeAll(async () => {
    if (
      !process.env.DATABASE_URL ||
      !process.env.DATABASE_URL.includes('forge_test')
    ) {
      throw new Error(
        `Refusing to run E2E suite without isolated forge_test database (got DATABASE_URL=${process.env.DATABASE_URL})`,
      );
    }

    process.env.JWT_SECRET =
      process.env.JWT_SECRET || 'progress-e2e-test-jwt-secret-minimum-32-bytes';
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
    await prisma.user.deleteMany({ where: { email: { in: [emailA, emailB] } } });

    const regA = await api<{ accessToken: string; user: { id: string } }>(
      'POST',
      '/auth/register',
      {
        body: {
          name: 'Progress Athlete',
          email: emailA,
          password: 'StrongPassword123!',
        },
      },
    );
    expect(regA.status).toBe(201);
    tokenA = regA.body.accessToken;
    userAId = regA.body.user.id;

    const regB = await api<{ accessToken: string }>('POST', '/auth/register', {
      body: {
        name: 'Isolation Athlete',
        email: emailB,
        password: 'StrongPassword123!',
      },
    });
    expect(regB.status).toBe(201);
    tokenB = regB.body.accessToken;
  });

  afterAll(async () => {
    if (prisma) {
      await prisma.user.deleteMany({
        where: { email: { in: [emailA, emailB] } },
      });
    }
    if (app) await app.close();
  });

  it('requires authentication on every progress route', async () => {
    for (const [method, path] of [
      ['GET', '/progress/measurements'],
      ['POST', '/progress/measurements'],
      ['DELETE', '/progress/measurements/anything'],
      ['GET', '/progress/nutrition'],
    ] as const) {
      const res = await api(method, path);
      expect(res.status).toBe(401);
    }
  });

  it('rejects invalid or empty readings', async () => {
    const badDate = await api('POST', '/progress/measurements', {
      token: tokenA,
      body: { measuredOn: '10-01-2026', weightKg: 80 },
    });
    expect(badDate.status).toBe(400);

    const empty = await api('POST', '/progress/measurements', {
      token: tokenA,
      body: { measuredOn: '2026-01-10' },
    });
    expect(empty.status).toBe(400);

    const impossibleWeight = await api('POST', '/progress/measurements', {
      token: tokenA,
      body: { measuredOn: '2026-01-10', weightKg: 5 },
    });
    expect(impossibleWeight.status).toBe(400);

    const unknownField = await api('POST', '/progress/measurements', {
      token: tokenA,
      body: {
        measuredOn: '2026-01-10',
        weightKg: 80,
        userId: 'someone-else',
      },
    });
    expect(unknownField.status).toBe(400);
  });

  it('upserts by date and mirrors only the newest weigh-in', async () => {
    const created = await api<MeasurementBody>(
      'POST',
      '/progress/measurements',
      {
        token: tokenA,
        body: {
          measuredOn: '2026-01-10',
          weightKg: 81.4,
          waistCm: 84,
          notes: 'Morning, fasted',
        },
      },
    );
    expect(created.status).toBe(201);
    expect(created.body.weightKg).toBe(81.4);
    metricId = created.body.id;

    const updated = await api<MeasurementBody>(
      'POST',
      '/progress/measurements',
      {
        token: tokenA,
        body: {
          measuredOn: '2026-01-10',
          weightKg: 80.9,
          chestCm: 101,
        },
      },
    );
    expect(updated.status).toBe(201);
    expect(updated.body.id).toBe(metricId);

    const list = await api<MeasurementBody[]>(
      'GET',
      '/progress/measurements?from=2026-01-01&to=2026-01-31',
      { token: tokenA },
    );
    expect(list.status).toBe(200);
    expect(list.body).toHaveLength(1);
    expect(list.body[0].weightKg).toBe(80.9);

    // Back-filling an older day must not replace the profile's current weight.
    const older = await api('POST', '/progress/measurements', {
      token: tokenA,
      body: { measuredOn: '2026-01-05', weightKg: 82.2 },
    });
    expect(older.status).toBe(201);
    const profile = await prisma.user.findUnique({
      where: { id: userAId },
      select: { weightKg: true },
    });
    expect(profile?.weightKg).toBe(80.9);
  });

  it('keeps measurements isolated between members', async () => {
    const otherList = await api<MeasurementBody[]>(
      'GET',
      '/progress/measurements',
      { token: tokenB },
    );
    expect(otherList.status).toBe(200);
    expect(otherList.body).toHaveLength(0);

    const foreignDelete = await api(
      'DELETE',
      `/progress/measurements/${metricId}`,
      { token: tokenB },
    );
    expect(foreignDelete.status).toBe(404);

    const ownerList = await api<MeasurementBody[]>(
      'GET',
      '/progress/measurements',
      { token: tokenA },
    );
    expect(ownerList.body.length).toBe(2);
  });

  it('filters by measured date range', async () => {
    const recent = await api<MeasurementBody[]>(
      'GET',
      '/progress/measurements?from=2026-01-09',
      { token: tokenA },
    );
    expect(recent.body.map((m) => m.measuredOn)).toEqual(['2026-01-10']);

    const older = await api<MeasurementBody[]>(
      'GET',
      '/progress/measurements?to=2026-01-06',
      { token: tokenA },
    );
    expect(older.body.map((m) => m.measuredOn)).toEqual(['2026-01-05']);
  });

  it('rebuilds the mirrored weight and enforces ownership on delete', async () => {
    const deleted = await api('DELETE', `/progress/measurements/${metricId}`, {
      token: tokenA,
    });
    expect(deleted.status).toBe(200);

    const profile = await prisma.user.findUnique({
      where: { id: userAId },
      select: { weightKg: true },
    });
    expect(profile?.weightKg).toBe(82.2);

    const secondDelete = await api(
      'DELETE',
      `/progress/measurements/${metricId}`,
      { token: tokenA },
    );
    expect(secondDelete.status).toBe(404);
  });

  it('clears a metric with an explicit null and keeps the profile weight in sync', async () => {
    const created = await api<MeasurementBody>(
      'POST',
      '/progress/measurements',
      {
        token: tokenA,
        body: { measuredOn: '2026-02-01', weightKg: 78, waistCm: 80 },
      },
    );
    expect(created.status).toBe(201);
    expect(created.body.weightKg).toBe(78);

    let profile = await prisma.user.findUnique({
      where: { id: userAId },
      select: { weightKg: true },
    });
    expect(profile?.weightKg).toBe(78);

    const cleared = await api<MeasurementBody>(
      'POST',
      '/progress/measurements',
      {
        token: tokenA,
        body: { measuredOn: '2026-02-01', weightKg: null },
      },
    );
    expect(cleared.status).toBe(201);
    expect(cleared.body.weightKg).toBeNull();
    // Metrics not included in the payload keep their stored value.
    expect(cleared.body.waistCm).toBe(80);

    profile = await prisma.user.findUnique({
      where: { id: userAId },
      select: { weightKg: true },
    });
    expect(profile?.weightKg).toBe(82.2);
  });

  it('aggregates nutrition only across days that have logs', async () => {
    await prisma.foodLog.createMany({
      data: [
        {
          userId: userAId,
          mealType: 'BREAKFAST',
          itemName: 'Oats',
          calories: 2000,
          proteinGrams: 100,
          carbsGrams: 200,
          fatsGrams: 60,
          loggedDate: daysAgoKey(0),
        },
        {
          userId: userAId,
          mealType: 'LUNCH',
          itemName: 'Dal and rice',
          calories: 1000,
          proteinGrams: 50,
          carbsGrams: 120,
          fatsGrams: 30,
          loggedDate: daysAgoKey(2),
        },
      ],
    });

    const summary = await api<{
      totalLoggedDays: number;
      averageCalories: number;
      averageProteinGrams: number;
      loggedDays: Array<{ date: string; calories: number }>;
    }>('GET', '/progress/nutrition?days=30', { token: tokenA });

    expect(summary.status).toBe(200);
    expect(summary.body.totalLoggedDays).toBe(2);
    expect(summary.body.averageCalories).toBe(1500);
    expect(summary.body.averageProteinGrams).toBe(75);
    expect(summary.body.loggedDays).toHaveLength(2);
  });
});
