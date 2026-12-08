import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { FOOD_SEED } from '../prisma/nutrition-catalog';
import { importCatalogueFoods } from '../prisma/nutrition-catalog-import';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';

interface JsonResult<T = Record<string, unknown>> {
  status: number;
  body: T;
}

interface FoodBody {
  id: string;
  name: string;
  caloriesPer100: number;
  source: string;
  verification: string;
  defaultServing: { id: string; gramsEquivalent: number } | null;
  servings: { id: string; label: string; gramsEquivalent: number }[];
  isCustom: boolean;
  sourceRecordId: string | null;
  preparation: string | null;
}

interface LogBody {
  id: string;
  calories: number;
  proteinGrams: number;
  servingLabel: string | null;
  source: string | null;
  foodItemId: string | null;
}

describe('Client nutrition workspace (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let baseUrl: string;
  let tokenA: string;
  let tokenB: string;
  let userAId: string;
  let food: FoodBody;
  let lunchServingId: string;
  let recipeId: string;
  let planId: string;
  const planTitle = `E2E Nutrition Plan ${Date.now()}`;

  const emailA = 'nutrition-e2e-a@forge.test';
  const emailB = 'nutrition-e2e-b@forge.test';
  const emailTrainer = 'nutrition-e2e-coach@forge.test';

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

  async function cleanupUsers() {
    const users = await prisma.user.findMany({
      where: { email: { in: [emailA, emailB, emailTrainer] } },
      select: { id: true },
    });
    const ids = users.map((user) => user.id);
    if (ids.length > 0) {
      // Recipes deliberately restrict deletion of referenced foods, so remove
      // the test author's recipes before the user (and owned foods) cascade.
      await prisma.recipe.deleteMany({ where: { authorId: { in: ids } } });
    }
    await prisma.user.deleteMany({
      where: { email: { in: [emailA, emailB, emailTrainer] } },
    });
  }

  beforeAll(async () => {
    if (!process.env.DATABASE_URL || !process.env.DATABASE_URL.includes('forge_test')) {
      throw new Error(
        `Refusing to run E2E suite without isolated forge_test database (got DATABASE_URL=${process.env.DATABASE_URL})`,
      );
    }

    process.env.JWT_SECRET =
      process.env.JWT_SECRET || 'nutrition-e2e-test-jwt-secret-minimum-32-bytes';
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
    await cleanupUsers();
    await prisma.dietPlan.deleteMany({ where: { title: planTitle } });

    const regA = await api<{ accessToken: string; user: { id: string } }>(
      'POST',
      '/auth/register',
      {
        body: {
          name: 'Nutrition Athlete',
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
        name: 'Nutrition Isolation',
        email: emailB,
        password: 'StrongPassword123!',
      },
    });
    expect(regB.status).toBe(201);
    tokenB = regB.body.accessToken;

    const plan = await prisma.dietPlan.create({
      data: {
        title: planTitle,
        goal: 'Fat loss',
        dietType: 'Vegetarian',
        dailyCalories: 1750,
        proteinGrams: 130,
        carbsGrams: 180,
        fatsGrams: 55,
        fiberGrams: 30,
        isBudget: true,
        summary: 'E2E plan',
        description: 'E2E plan description',
        guidance: 'E2E guidance',
        tags: ['E2E'],
        mealsJson: JSON.stringify([{ meal: 'Breakfast', items: ['Idli'], calories: 300 }]),
      },
    });
    planId = plan.id;
  });

  afterAll(async () => {
    if (prisma) {
      await cleanupUsers();
      await prisma.dietPlan.deleteMany({ where: { title: planTitle } });
    }
    if (app) await app.close();
  });

  it('requires authentication on every nutrition route', async () => {
    for (const [method, path] of [
      ['GET', '/nutrition/foods'],
      ['GET', '/nutrition/day'],
      ['POST', '/nutrition/logs'],
      ['GET', '/nutrition/targets'],
      ['POST', '/nutrition/targets/calculate'],
      ['GET', '/nutrition/analytics?days=7'],
      ['GET', '/nutrition/recipes'],
      ['GET', '/nutrition/diet-plans'],
    ] as const) {
      const res = await api(method, path);
      expect(res.status).toBe(401);
    }
  });

  it('serves the seeded India-first catalogue and categories', async () => {
    const search = await api<{
      items: FoodBody[];
      total: number;
      hasMore: boolean;
    }>('GET', '/nutrition/foods?q=idli', { token: tokenA });
    expect(search.status).toBe(200);
    expect(search.body.items.some((item) => item.name === 'Idli')).toBe(true);
    expect(search.body.items[0].source).toBe('CALCULATED_RECIPE');
    expect(search.body.items[0].verification).toBe('CALCULATED');

    const categories = await api<{ category: string; count: number }[]>(
      'GET',
      '/nutrition/categories',
      { token: tokenA },
    );
    expect(categories.status).toBe(200);
    expect(categories.body.length).toBeGreaterThan(4);
    expect(categories.body.some((row) => row.category === 'Breakfast')).toBe(true);
  });

  it('distinguishes dry and cooked Tamil catalogue matches and preserves serving IDs on reimport', async () => {
    const records = FOOD_SEED.filter(({ slug }) =>
      ['raw-green-plantain', 'boiled-green-plantain'].includes(slug),
    );
    await importCatalogueFoods(prisma, records);
    const path = `/nutrition/foods?q=${encodeURIComponent('வாழைக்காய்')}`;
    const before = await api<{ items: FoodBody[] }>('GET', path, { token: tokenA });
    expect(before.status).toBe(200);
    const raw = before.body.items.find((item) => item.sourceRecordId === '168215');
    const cooked = before.body.items.find((item) => item.sourceRecordId === '168216');
    expect(raw).toMatchObject({
      preparation: 'Uncooked, peeled', caloriesPer100: 152, source: 'USDA_FDC',
    });
    expect(cooked).toMatchObject({
      preparation: 'Boiled, peeled', caloriesPer100: 121, source: 'USDA_FDC',
    });

    await importCatalogueFoods(prisma, records);
    const reimported = await api<FoodBody>('GET', `/nutrition/foods/${raw!.id}`, { token: tokenA });
    expect(reimported.body.defaultServing?.id).toBe(raw!.defaultServing?.id);
    expect(reimported.body.servings).toHaveLength(1);
  });

  it('creates a private custom food with explicit provenance and servings', async () => {
    const created = await api<FoodBody>('POST', '/nutrition/foods', {
      token: tokenA,
      body: {
        name: 'E2E Paneer Bowl',
        category: 'Rice & Meals',
        description: 'Test fixture',
        brand: 'Home',
        caloriesPer100: 200,
        proteinPer100: 10,
        carbsPer100: 20,
        fatsPer100: 5,
        fiberPer100: 3,
        dietTags: ['vegetarian'],
        servings: [
          { label: '100 g', gramsEquivalent: 100 },
          { label: '1 bowl', gramsEquivalent: 150, isDefault: true },
        ],
      },
    });
    expect(created.status).toBe(201);
    expect(created.body.source).toBe('USER_ENTERED');
    expect(created.body.verification).toBe('USER_ENTERED');
    expect(created.body.servings).toHaveLength(2);
    expect(created.body.defaultServing?.gramsEquivalent).toBe(150);
    food = created.body;
    lunchServingId = created.body.servings.find((row) => row.label === '1 bowl')!.id;

    const mine = await api<{ items: FoodBody[] }>(
      'GET',
      '/nutrition/foods?mine=true',
      { token: tokenA },
    );
    expect(mine.body.items.map((row) => row.id)).toContain(food.id);

    const otherSearch = await api<{ items: FoodBody[] }>(
      'GET',
      '/nutrition/foods?q=E2E%20Paneer',
      { token: tokenB },
    );
    expect(otherSearch.status).toBe(200);
    expect(otherSearch.body.items).toHaveLength(0);

    const otherDetail = await api('GET', `/nutrition/foods/${food.id}`, {
      token: tokenB,
    });
    expect(otherDetail.status).toBe(404);

    const otherEdit = await api('PATCH', `/nutrition/foods/${food.id}`, {
      token: tokenB,
      body: { name: 'Hijacked' },
    });
    expect(otherEdit.status).toBe(404);
  });

  it('logs catalogue food with server-computed macros and idempotent replay', async () => {
    const clientId = `nutrition-e2e-${Date.now()}`;
    const first = await api<LogBody>('POST', '/nutrition/logs', {
      token: tokenA,
      body: {
        clientId,
        foodId: food.id,
        servingId: lunchServingId,
        quantity: 2,
        mealType: 'Lunch',
      },
    });
    expect(first.status).toBe(201);
    expect(first.body.calories).toBe(600);
    expect(first.body.proteinGrams).toBe(30);
    expect(first.body.foodItemId).toBe(food.id);
    expect(first.body.source).toBe('USER_ENTERED');
    expect(first.body.servingLabel).toBe('2 × 1 bowl');

    const replay = await api<LogBody>('POST', '/nutrition/logs', {
      token: tokenA,
      body: {
        clientId,
        foodId: food.id,
        servingId: lunchServingId,
        quantity: 1,
        mealType: 'Lunch',
      },
    });
    expect(replay.status).toBe(201);
    expect(replay.body.id).toBe(first.body.id);
    expect(replay.body.calories).toBe(300);

    const manualMissing = await api('POST', '/nutrition/logs', {
      token: tokenA,
      body: {
        mealType: 'Snack',
        itemName: 'Mystery snack',
        calories: 200,
      },
    });
    expect(manualMissing.status).toBe(400);

    const manual = await api<LogBody>('POST', '/nutrition/logs', {
      token: tokenA,
      body: {
        mealType: 'Snack',
        itemName: 'Mystery snack',
        calories: 200,
        proteinGrams: 5,
        carbsGrams: 30,
        fatsGrams: 6,
      },
    });
    expect(manual.status).toBe(201);
    expect(manual.body.source).toBe('USER_ENTERED');
    expect(manual.body.foodItemId).toBeNull();
  });

  it('returns a day diary with meals, remaining macros and hydration', async () => {
    const waterId = `water-e2e-${Date.now()}`;
    const water = await api('POST', '/nutrition/water', {
      token: tokenA,
      body: { clientId: waterId, amountMl: 500 },
    });
    expect(water.status).toBe(201);

    const replay = await api('POST', '/nutrition/water', {
      token: tokenA,
      body: { clientId: waterId, amountMl: 500 },
    });
    expect(replay.status).toBe(201);

    const day = await api<{
      totals: { calories: number; proteinGrams: number; fiberGrams: number | null };
      meals: { mealType: string }[];
      water: { totalMl: number; items: unknown[] };
      remaining: { calories: number };
      target: { dailyCalories: number; isDefaultFallback: boolean };
    }>('GET', '/nutrition/day', { token: tokenA });
    expect(day.status).toBe(200);
    expect(day.body.totals.calories).toBe(500);
    expect(day.body.totals.proteinGrams).toBe(20);
    expect(day.body.totals.fiberGrams).toBe(5);
    expect(day.body.water.totalMl).toBe(500);
    expect(day.body.water.items).toHaveLength(1);
    expect(day.body.meals.map((meal) => meal.mealType)).toEqual(['Lunch', 'Snack']);
    expect(day.body.target.isDefaultFallback).toBe(true);
    expect(day.body.remaining.calories).toBe(1700);
  });

  it('returns a bounded food-log history window for recent and frequent foods', async () => {
    const today = new Date().toISOString().slice(0, 10);
    const tenDaysAgo = new Date(Date.now() - 10 * 24 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 10);
    const stamp = Date.now();
    const olderName = `History idli ${stamp}`;
    const todayName = `History sambar ${stamp}`;

    const older = await api<{ id: string }>('POST', '/learn/food-logs', {
      token: tokenA,
      body: {
        mealType: 'Breakfast',
        itemName: olderName,
        calories: 220,
        proteinGrams: 6,
        carbsGrams: 42,
        fatsGrams: 3,
        loggedDate: tenDaysAgo,
      },
    });
    expect(older.status).toBe(201);
    const recent = await api<{ id: string }>('POST', '/learn/food-logs', {
      token: tokenA,
      body: {
        mealType: 'Lunch',
        itemName: todayName,
        calories: 310,
        proteinGrams: 9,
        carbsGrams: 48,
        fatsGrams: 8,
        fiberGrams: 7,
        quantity: 2,
        servingLabel: '2 × 1 bowl',
        source: 'USER_ENTERED',
        notes: 'Copied from yesterday',
        loggedDate: today,
      },
    });
    expect(recent.status).toBe(201);
    const window = await api<
      {
        itemName: string;
        loggedDate: string;
        userId: string;
        quantity: number;
        servingLabel: string | null;
        fiberGrams: number | null;
        notes: string | null;
        source: string | null;
      }[]
    >('GET', `/learn/food-logs?from=${tenDaysAgo}&to=${today}`, {
      token: tokenA,
    });
    expect(window.status).toBe(200);
    const names = window.body.map((row) => row.itemName);
    expect(names).toContain(olderName);
    expect(names).toContain(todayName);
    expect(window.body[0].loggedDate).toBe(today);
    expect(window.body.every((row) => row.userId === userAId)).toBe(true);
    const historyRow = window.body.find((row) => row.itemName === todayName);
    expect(historyRow?.quantity).toBe(2);
    expect(historyRow?.servingLabel).toBe('2 × 1 bowl');
    expect(historyRow?.fiberGrams).toBe(7);
    expect(historyRow?.notes).toBe('Copied from yesterday');
    expect(historyRow?.source).toBe('USER_ENTERED');

    const singleDay = await api<{ itemName: string }[]>(
      'GET',
      `/learn/food-logs?date=${tenDaysAgo}`,
      { token: tokenA },
    );
    expect(singleDay.body.map((row) => row.itemName)).toEqual([olderName]);

    const otherUser = await api<{ itemName: string }[]>(
      'GET',
      `/learn/food-logs?from=${tenDaysAgo}&to=${today}`,
      { token: tokenB },
    );
    expect(otherUser.body.map((row) => row.itemName)).not.toContain(olderName);
    expect(otherUser.body.map((row) => row.itemName)).not.toContain(todayName);

    // Keep the later analytics assertions deterministic (single logged day).
    for (const id of [older.body.id, recent.body.id]) {
      const removed = await api('DELETE', `/nutrition/logs/${id}`, {
        token: tokenA,
      });
      expect(removed.status).toBe(200);
    }
  });

  it('updates targets with version history and rejects unsafe calculator inputs', async () => {
    const put = await api<{ dailyCalories: number; isDefaultFallback: boolean }>(
      'PUT',
      '/nutrition/targets',
      {
        token: tokenA,
        body: {
          dailyCalories: 2100,
          proteinGrams: 140,
          carbsGrams: 220,
          fatsGrams: 60,
          fiberGrams: 32,
          waterMl: 2800,
          note: 'E2E manual target',
        },
      },
    );
    expect(put.status).toBe(200);
    expect(put.body.dailyCalories).toBe(2100);
    expect(put.body.isDefaultFallback).toBe(false);

    const targets = await api<{
      target: { dailyCalories: number; fiberGrams: number | null };
      history: { source: string; note: string | null }[];
    }>('GET', '/nutrition/targets', { token: tokenA });
    expect(targets.status).toBe(200);
    expect(targets.body.target.fiberGrams).toBe(32);
    expect(targets.body.history).toHaveLength(1);
    expect(targets.body.history[0].note).toBe('E2E manual target');

    const noWeight = await api('POST', '/nutrition/targets/calculate', {
      token: tokenB,
      body: { sex: 'MALE', age: 30, activityLevel: 'MODERATE', goal: 'LOSE' },
    });
    expect(noWeight.status).toBe(400);

    const calculated = await api<{
      suggested: { dailyCalories: number; proteinGrams: number; waterMl: number };
      formula: string;
      disclaimer: string;
    }>('POST', '/nutrition/targets/calculate', {
      token: tokenA,
      body: {
        sex: 'MALE',
        age: 30,
        heightCm: 175,
        weightKg: 70,
        activityLevel: 'MODERATE',
        goal: 'LOSE',
      },
    });
    expect(calculated.status).toBe(201);
    expect(calculated.body.formula).toBe('Mifflin-St Jeor');
    expect(calculated.body.suggested.dailyCalories).toBeGreaterThanOrEqual(1500);
    expect(calculated.body.suggested.proteinGrams).toBe(140);
    expect(calculated.body.disclaimer).toContain('not a medical prescription');
  });

  it('surfaces trainer-assigned target provenance with coach name and note', async () => {
    const coach = await prisma.user.create({
      data: { name: 'Coach Meera', email: emailTrainer, role: 'TRAINER' },
    });
    // Reset prior versions so the coach note is unambiguously the latest.
    await prisma.nutritionTargetVersion.deleteMany({
      where: { userId: userAId },
    });
    await prisma.nutritionTarget.upsert({
      where: { userId: userAId },
      update: {
        dailyCalories: 1900,
        proteinGrams: 150,
        carbsGrams: 190,
        fatsGrams: 55,
        fiberGrams: 30,
        waterMl: 3000,
        source: 'TRAINER',
        assignedByUserId: coach.id,
        effectiveFrom: new Date(),
      },
      create: {
        userId: userAId,
        dailyCalories: 1900,
        proteinGrams: 150,
        carbsGrams: 190,
        fatsGrams: 55,
        fiberGrams: 30,
        waterMl: 3000,
        source: 'TRAINER',
        assignedByUserId: coach.id,
      },
    });
    await prisma.nutritionTargetVersion.create({
      data: {
        userId: userAId,
        dailyCalories: 1900,
        proteinGrams: 150,
        carbsGrams: 190,
        fatsGrams: 55,
        fiberGrams: 30,
        waterMl: 3000,
        source: 'TRAINER',
        assignedByUserId: coach.id,
        note: 'Keep dinner protein high.',
      },
    });

    const targets = await api<{
      target: {
        source: string;
        assignedByUserId: string | null;
        assignedByName: string | null;
        latestNote: string | null;
        latestNoteAt: string | null;
      };
    }>('GET', '/nutrition/targets', { token: tokenA });
    expect(targets.status).toBe(200);
    expect(targets.body.target.source).toBe('TRAINER');
    expect(targets.body.target.assignedByUserId).toBe(coach.id);
    expect(targets.body.target.assignedByName).toBe('Coach Meera');
    expect(targets.body.target.latestNote).toBe('Keep dinner protein high.');
    expect(targets.body.target.latestNoteAt).toBeTruthy();

    const day = await api<{
      target: { assignedByName: string | null; latestNote: string | null };
    }>('GET', '/nutrition/day', { token: tokenA });
    expect(day.body.target.assignedByName).toBe('Coach Meera');
    expect(day.body.target.latestNote).toBe('Keep dinner protein high.');

    const other = await api<{
      target: {
        isDefaultFallback: boolean;
        assignedByName: string | null;
        latestNote: string | null;
      };
    }>('GET', '/nutrition/targets', { token: tokenB });
    expect(other.body.target.isDefaultFallback).toBe(true);
    expect(other.body.target.assignedByName).toBeNull();
    expect(other.body.target.latestNote).toBeNull();

    const override = await api<{
      source: string;
      assignedByUserId: string | null;
    }>('PUT', '/nutrition/targets', {
      token: tokenA,
      body: {
        dailyCalories: 2050,
        proteinGrams: 145,
        carbsGrams: 210,
        fatsGrams: 60,
        fiberGrams: 30,
        waterMl: 2800,
        note: 'Self override after coach plan',
      },
    });
    expect(override.status).toBe(200);
    expect(override.body.source).toBe('MANUAL');
    expect(override.body.assignedByUserId).toBeNull();

    const after = await api<{
      target: { assignedByName: string | null; latestNote: string | null };
    }>('GET', '/nutrition/day', { token: tokenA });
    expect(after.body.target.assignedByName).toBeNull();
    expect(after.body.target.latestNote).toBe('Self override after coach plan');
  });

  it('builds recipes from catalogue foods with calculated provenance', async () => {
    const created = await api<{
      id: string;
      title: string;
      calories: number;
      perServing: { calories: number; proteinGrams: number };
    }>('POST', '/nutrition/recipes', {
      token: tokenA,
      body: {
        title: `E2E Paneer Bowl Recipe ${Date.now()}`,
        mealType: 'Lunch',
        description: 'E2E recipe',
        servings: 2,
        prepMinutes: 5,
        cookMinutes: 10,
        instructions: 'Combine and cook.',
        ingredients: [{ foodId: food.id, grams: 200, label: 'Paneer bowl base' }],
        tags: ['High protein'],
      },
    });
    expect(created.status).toBe(201);
    expect(created.body.calories).toBe(400);
    expect(created.body.perServing.calories).toBe(200);
    recipeId = created.body.id;

    const detail = await api<{
      computedTotals: { calories: number; proteinGrams: number; fiberGrams: number | null };
      provenance: string;
      ingredients: { foodId: string; quantityGrams: number }[];
    }>('GET', `/nutrition/recipes/${recipeId}`, { token: tokenA });
    expect(detail.status).toBe(200);
    expect(detail.body.provenance).toBe('CALCULATED_FROM_CATALOGUE');
    expect(detail.body.computedTotals.calories).toBe(400);
    expect(detail.body.computedTotals.fiberGrams).toBe(6);
    expect(detail.body.ingredients[0].quantityGrams).toBe(200);

    const otherDetail = await api('GET', `/nutrition/recipes/${recipeId}`, {
      token: tokenB,
    });
    expect(otherDetail.status).toBe(404);

    const protectedFood = await api('DELETE', `/nutrition/foods/${food.id}`, {
      token: tokenA,
    });
    expect(protectedFood.status).toBe(409);
  });

  it('assigns a diet plan and reports analytics without inventing unlogged days', async () => {
    const assigned = await api<{
      assignedPlanId: string;
      target: { dailyCalories: number; source: string };
    }>('POST', `/nutrition/diet-plans/${planId}/assign`, { token: tokenA });
    expect(assigned.status).toBe(201);
    expect(assigned.body.assignedPlanId).toBe(planId);
    expect(assigned.body.target.dailyCalories).toBe(1750);
    expect(assigned.body.target.source).toBe('DIET_PLAN');

    const plans = await api<{
      items: { id: string; meals: unknown[] }[];
      active: { plan: { id: string } } | null;
    }>('GET', '/nutrition/diet-plans', { token: tokenA });
    expect(plans.status).toBe(200);
    expect(plans.body.items.find((plan) => plan.id === planId)?.meals).toHaveLength(1);
    expect(plans.body.active?.plan.id).toBe(planId);

    const analytics = await api<{
      series: { date: string; logged: boolean; totals: unknown }[];
      summary: {
        loggedDays: number;
        avgCalories: number | null;
        daysWithinTarget: number;
        currentStreak: number;
      };
      topFoods: { name: string }[];
    }>('GET', '/nutrition/analytics?days=30', { token: tokenA });
    expect(analytics.status).toBe(200);
    expect(analytics.body.series).toHaveLength(30);
    expect(analytics.body.series.filter((day) => !day.logged).every((day) => day.totals === null)).toBe(
      true,
    );
    expect(analytics.body.summary.loggedDays).toBe(1);
    expect(analytics.body.summary.avgCalories).toBe(500);
    expect(analytics.body.summary.currentStreak).toBe(1);
    expect(analytics.body.topFoods.some((item) => item.name === 'E2E Paneer Bowl')).toBe(true);
  });

  it('logs a recipe as one consolidated entry scaled by servings', async () => {
    const logDate = '2024-05-05';
    const first = await api<LogBody & { servingLabel: string; quantity: number }>(
      'POST',
      `/nutrition/recipes/${recipeId}/log`,
      {
        token: tokenA,
        body: {
          clientId: 'e2e-recipe-log-1',
          servings: 1,
          mealType: 'Lunch',
          loggedDate: logDate,
        },
      },
    );
    expect(first.status).toBe(201);
    expect(first.body.calories).toBe(200);
    expect(first.body.servingLabel).toBe('1 of 2 servings');
    expect(first.body.quantity).toBe(1);

    const replay = await api<LogBody>('POST', `/nutrition/recipes/${recipeId}/log`, {
      token: tokenA,
      body: {
        clientId: 'e2e-recipe-log-1',
        servings: 1,
        mealType: 'Lunch',
        loggedDate: logDate,
      },
    });
    expect(replay.status).toBe(201);
    expect(replay.body.id).toBe(first.body.id);

    const wholeRecipe = await api<LogBody>('POST', `/nutrition/recipes/${recipeId}/log`, {
      token: tokenA,
      body: {
        clientId: 'e2e-recipe-log-2',
        servings: 2,
        mealType: 'Dinner',
        loggedDate: logDate,
      },
    });
    expect(wholeRecipe.status).toBe(201);
    expect(wholeRecipe.body.calories).toBe(400);

    const day = await api<{ logs: { id: string; source: string | null }[] }>(
      'GET',
      `/nutrition/day?date=${logDate}`,
      { token: tokenA },
    );
    expect(day.status).toBe(200);
    expect(day.body.logs).toHaveLength(2);
    expect(day.body.logs.every((row) => row.source === 'CALCULATED_RECIPE')).toBe(true);

    const otherUser = await api('POST', `/nutrition/recipes/${recipeId}/log`, {
      token: tokenB,
      body: { servings: 1, mealType: 'Lunch', loggedDate: logDate },
    });
    expect(otherUser.status).toBe(404);
  });

  it('saves meal presets for one user and reuses them only for that user', async () => {
    const empty = await api('POST', '/nutrition/meal-presets', {
      token: tokenA,
      body: { name: 'Empty meal', mealType: 'Breakfast', items: [] },
    });
    expect(empty.status).toBe(400);

    const created = await api<{
      id: string;
      name: string;
      mealType: string;
      items: { itemName: string; calories: number }[];
    }>('POST', '/nutrition/meal-presets', {
      token: tokenA,
      body: {
        name: 'E2E idli breakfast',
        mealType: 'Breakfast',
        items: [
          {
            itemName: 'Idli',
            calories: 140,
            proteinGrams: 4,
            carbsGrams: 28,
            fatsGrams: 1,
            fiberGrams: 2,
            quantity: 2,
            servingLabel: '2 × 2 idli',
            source: 'USER_ENTERED',
          },
          {
            itemName: 'Sambar',
            calories: 90,
            proteinGrams: 5,
            carbsGrams: 12,
            fatsGrams: 2,
          },
        ],
      },
    });
    expect(created.status).toBe(201);
    expect(created.body.mealType).toBe('Breakfast');
    expect(created.body.items).toHaveLength(2);
    expect(created.body.items[0].itemName).toBe('Idli');
    expect(created.body.items[0].calories).toBe(140);

    const own = await api<{ id: string }[]>('GET', '/nutrition/meal-presets', {
      token: tokenA,
    });
    expect(own.status).toBe(200);
    expect(own.body.map((preset) => preset.id)).toContain(created.body.id);

    const other = await api<{ id: string }[]>('GET', '/nutrition/meal-presets', {
      token: tokenB,
    });
    expect(other.body.map((preset) => preset.id)).not.toContain(created.body.id);

    const otherDelete = await api(
      'DELETE',
      `/nutrition/meal-presets/${created.body.id}`,
      { token: tokenB },
    );
    expect(otherDelete.status).toBe(404);

    const removed = await api('DELETE', `/nutrition/meal-presets/${created.body.id}`, {
      token: tokenA,
    });
    expect(removed.status).toBe(200);

    const after = await api<{ id: string }[]>('GET', '/nutrition/meal-presets', {
      token: tokenA,
    });
    expect(after.body.map((preset) => preset.id)).not.toContain(created.body.id);
  });

  it('enforces ownership on logs and hydration', async () => {
    const day = await api<{ logs: { id: string }[] }>('GET', '/nutrition/day', {
      token: tokenA,
    });
    const logId = day.body.logs[0].id;

    const otherDelete = await api('DELETE', `/nutrition/logs/${logId}`, {
      token: tokenB,
    });
    expect(otherDelete.status).toBe(403);

    const water = await api<{ items: { id: string }[] }>('GET', '/nutrition/water', {
      token: tokenA,
    });
    const otherWaterDelete = await api('DELETE', `/nutrition/water/${water.body.items[0].id}`, {
      token: tokenB,
    });
    expect(otherWaterDelete.status).toBe(403);

    const ownDelete = await api('DELETE', `/nutrition/logs/${logId}`, {
      token: tokenA,
    });
    expect(ownDelete.status).toBe(200);
  });

  it('validates and fails closed on text meal estimates without a Gemini key', async () => {
    expect((await api('POST', '/learn/scan/text')).status).toBe(401);

    const tooShort = await api<{ message: string | string[] }>(
      'POST',
      '/learn/scan/text',
      { token: tokenA, body: { description: 'a' } },
    );
    expect(tooShort.status).toBe(400);

    const estimate = await api<{ message: string }>('POST', '/learn/scan/text', {
      token: tokenA,
      body: { description: '2 idli with sambar and coconut chutney' },
    });
    expect(estimate.status).toBe(503);
    expect(String(estimate.body.message)).toContain('GEMINI_API_KEY');

    const badBarcode = await api('GET', '/learn/scan/barcode/not-a-code', {
      token: tokenA,
    });
    expect(badBarcode.status).toBe(400);
  });
});
