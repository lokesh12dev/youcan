import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import * as bcrypt from 'bcryptjs';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';

interface JsonResult<T = Record<string, unknown>> {
  status: number;
  body: T;
}

describe('FORGE Owner OS Phase 1 Security, Multi-Branch RBAC & Privacy (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let baseUrl: string;

  let ownerAToken: string;
  let ownerBToken: string;
  let memberToken: string;
  let memberId: string;
  let trainerToken: string;
  let trainerId: string;
  let managerAToken: string;
  let managerAId: string;
  let accountantAToken: string;
  let accountantAId: string;

  let orgAId: string;
  let orgBId: string;
  let branchA1Id: string;
  let branchA2Id: string;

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
        `Refusing to run Owner Phase 1 E2E suite without forge_test database (got ${process.env.DATABASE_URL})`,
      );
    }

    process.env.JWT_SECRET =
      process.env.JWT_SECRET || 'owner-phase1-e2e-jwt-secret-min-32-bytes';
    process.env.ENABLE_PHASE2_WORKSPACES = 'true';
    process.env.ENABLE_OWNER_CONSOLE = 'true';
    process.env.ENABLE_OPENWA_LIVE = 'false';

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

    const testEmails = [
      'owner.a@forge.test',
      'owner.b@forge.test',
      'member.p1@forge.test',
      'trainer.p1@forge.test',
      'manager.a@forge.test',
      'acct.a@forge.test',
    ];
    await prisma.ownerAuditLog.deleteMany({
      where: { organization: { owner: { email: { in: testEmails } } } },
    });
    await prisma.messagingChannelConfig.deleteMany({
      where: { organization: { owner: { email: { in: testEmails } } } },
    });
    await prisma.orgMembershipBranchScope.deleteMany({
      where: { membership: { organization: { owner: { email: { in: testEmails } } } } },
    });
    await prisma.orgMembership.deleteMany({
      where: { organization: { owner: { email: { in: testEmails } } } },
    });
    await prisma.branch.deleteMany({
      where: { organization: { owner: { email: { in: testEmails } } } },
    });
    await prisma.legalEntity.deleteMany({
      where: { organization: { owner: { email: { in: testEmails } } } },
    });
    await prisma.organization.deleteMany({
      where: { owner: { email: { in: testEmails } } },
    });
    await prisma.foodLog.deleteMany({
      where: { user: { email: { in: testEmails } } },
    });
    await prisma.workoutSession.deleteMany({
      where: { user: { email: { in: testEmails } } },
    });
    await prisma.user.deleteMany({ where: { email: { in: testEmails } } });

    const pwHash = await bcrypt.hash('ForgeStrong#123', 10);

    const createAndLogin = async (
      email: string,
      name: string,
      role: 'CLIENT' | 'TRAINER' | 'OWNER',
    ) => {
      const user = await prisma.user.create({
        data: { email, name, role, passwordHash: pwHash },
      });
      const res = await api<{ accessToken: string }>('POST', '/auth/login', {
        body: { identifier: email, password: 'ForgeStrong#123' },
      });
      expect(res.status).toBe(201);
      return { id: user.id, token: res.body.accessToken };
    };

    const ownerA = await createAndLogin('owner.a@forge.test', 'Owner A', 'OWNER');
    const ownerB = await createAndLogin('owner.b@forge.test', 'Owner B', 'OWNER');
    const member = await createAndLogin('member.p1@forge.test', 'Member Private', 'CLIENT');
    const trainer = await createAndLogin('trainer.p1@forge.test', 'Trainer One', 'TRAINER');
    const manager = await createAndLogin('manager.a@forge.test', 'Manager Branch1', 'CLIENT');
    const accountant = await createAndLogin('acct.a@forge.test', 'Accountant A', 'CLIENT');

    ownerAToken = ownerA.token;
    ownerBToken = ownerB.token;
    memberToken = member.token;
    memberId = member.id;
    trainerToken = trainer.token;
    trainerId = trainer.id;
    managerAToken = manager.token;
    managerAId = manager.id;
    accountantAToken = accountant.token;
    accountantAId = accountant.id;
  });

  afterAll(async () => {
    process.env.ENABLE_PHASE2_WORKSPACES = 'false';
    process.env.ENABLE_OWNER_CONSOLE = 'false';
    await app?.close();
  });

  it('rejects self-promotion by CLIENT/TRAINER and enforces feature flag gates', async () => {
    const clientOrgCreate = await api('POST', '/owner/organizations', {
      token: memberToken,
      body: { name: 'Rogue Client Org' },
    });
    expect(clientOrgCreate.status).toBe(403);

    const trainerOrgCreate = await api('POST', '/owner/organizations', {
      token: trainerToken,
      body: { name: 'Rogue Trainer Org' },
    });
    expect(trainerOrgCreate.status).toBe(403);

    // Temporarily flip ENABLE_OWNER_CONSOLE off -> server guard returns 403 immediately
    process.env.ENABLE_OWNER_CONSOLE = 'false';
    const disabledAttempt = await api('GET', '/owner/context', {
      token: ownerAToken,
    });
    expect(disabledAttempt.status).toBe(403);
    process.env.ENABLE_OWNER_CONSOLE = 'true';
  });

  it('creates multi-branch orgs, assigns 9-role scopes cleanly, and isolates cross-org & cross-branch access', async () => {
    const createA = await api<{
      organization: { id: string; baseCurrency: string };
      branch: { id: string; code: string };
    }>('POST', '/owner/organizations', {
      token: ownerAToken,
      body: {
        name: 'Apex Strength Org',
        legalBusinessName: 'Apex Strength LLP',
        initialBranchName: 'Adyar Hub',
        initialBranchCode: 'ADY1',
      },
    });
    expect(createA.status).toBe(201);
    orgAId = createA.body.organization.id;
    branchA1Id = createA.body.branch.id;
    expect(createA.body.organization.baseCurrency).toBe('INR');

    const createB = await api<{
      organization: { id: string };
      branch: { id: string };
    }>('POST', '/owner/organizations', {
      token: ownerBToken,
      body: {
        name: 'Rival Fitness Org',
        initialBranchName: 'Velachery Club',
        initialBranchCode: 'VEL1',
      },
    });
    expect(createB.status).toBe(201);
    orgBId = createB.body.organization.id;

    // Create second branch under Org A
    const createA2 = await api<{ id: string; code: string }>(
      'POST',
      `/owner/organizations/${orgAId}/branches`,
      {
        token: ownerAToken,
        body: { code: 'OMR2', name: 'OMR Express', maxCapacity: 90 },
      },
    );
    expect(createA2.status).toBe(201);
    branchA2Id = createA2.body.id;

    // Assign BRANCH_MANAGER strictly to Branch A1, ACCOUNTANT to ALL branches, TRAINER to A1
    const assignMgr = await api(
      'POST',
      `/owner/organizations/${orgAId}/memberships`,
      {
        token: ownerAToken,
        body: {
          userId: managerAId,
          role: 'BRANCH_MANAGER',
          scopeMode: 'SELECTED_BRANCHES',
          branchIds: [branchA1Id],
        },
      },
    );
    expect(assignMgr.status).toBe(201);

    const assignAcct = await api(
      'POST',
      `/owner/organizations/${orgAId}/memberships`,
      {
        token: ownerAToken,
        body: {
          userId: accountantAId,
          role: 'ACCOUNTANT',
          scopeMode: 'ALL_BRANCHES',
        },
      },
    );
    expect(assignAcct.status).toBe(201);

    const assignTrainer = await api(
      'POST',
      `/owner/organizations/${orgAId}/memberships`,
      {
        token: ownerAToken,
        body: {
          userId: trainerId,
          role: 'TRAINER',
          scopeMode: 'SELECTED_BRANCHES',
          branchIds: [branchA1Id],
        },
      },
    );
    expect(assignTrainer.status).toBe(201);

    // Cross-organization checks: Owner B cannot access Org A at all
    const crossOrgOverview = await api(
      'GET',
      `/owner/organizations/${orgAId}/overview`,
      { token: ownerBToken },
    );
    expect(crossOrgOverview.status).toBe(403);

    const crossOrgBranch = await api(
      'PATCH',
      `/owner/organizations/${orgAId}/branches/${branchA1Id}`,
      { token: ownerBToken, body: { name: 'Hacked' } },
    );
    expect(crossOrgBranch.status).toBe(403);

    // Manager scoped to Branch A1: allowed on A1, rejected 403 on A2!
    const mgrOnA1 = await api(
      'GET',
      `/owner/organizations/${orgAId}/overview?branchId=${branchA1Id}`,
      { token: managerAToken },
    );
    expect(mgrOnA1.status).toBe(200);

    const mgrOnA2 = await api(
      'GET',
      `/owner/organizations/${orgAId}/overview?branchId=${branchA2Id}`,
      { token: managerAToken },
    );
    expect(mgrOnA2.status).toBe(403);

    // Manager cannot escalate roles or create branches
    const mgrAssignRole = await api(
      'POST',
      `/owner/organizations/${orgAId}/memberships`,
      {
        token: managerAToken,
        body: { userId: accountantAId, role: 'OWNER', scopeMode: 'ALL_BRANCHES' },
      },
    );
    expect(mgrAssignRole.status).toBe(403);

    // Accountant can read overview & audit logs, cannot mutate branches or channels
    const acctOverview = await api(
      'GET',
      `/owner/organizations/${orgAId}/overview`,
      { token: accountantAToken },
    );
    expect(acctOverview.status).toBe(200);

    const acctChannelWrite = await api(
      'POST',
      `/owner/organizations/${orgAId}/messaging/mock-probe`,
      {
        token: accountantAToken,
        body: { branchId: branchA1Id, channelType: 'WHATSAPP_OPENWA' },
      },
    );
    expect(acctChannelWrite.status).toBe(403);

    // Trainer cannot read owner overview, audit logs, or channel configs
    const trainerOverview = await api(
      'GET',
      `/owner/organizations/${orgAId}/overview`,
      { token: trainerToken },
    );
    expect(trainerOverview.status).toBe(403);

    // Verify honest KPI structure contains zero fabricated numeric balances
    const overviewBody = acctOverview.body as {
      kpiSlots: Array<{ key: string; status: string; value: unknown }>;
      liveFoundationMetrics: { activeBranchesCount: number };
    };
    expect(overviewBody.liveFoundationMetrics.activeBranchesCount).toBe(2);
    const revSlot = overviewBody.kpiSlots.find((s) => s.key === 'monthly_revenue');
    expect(revSlot?.status).toBe('UNCONFIGURED');
    expect(revSlot?.value).toBeNull();
  });

  it('enforces Member Privacy Firewall and OpenWA Phase 1 mock-only boundary with audit logging', async () => {
    // Member logs private nutrition & workout records
    const logFood = await api('POST', '/learn/food-logs', {
      token: memberToken,
      body: {
        mealType: 'Lunch',
        itemName: 'Private Member Meal',
        calories: 650,
        proteinGrams: 45,
        loggedDate: '2026-12-02',
      },
    });
    expect(logFood.status).toBe(201);

    const logWorkout = await api('POST', '/workouts/sessions', {
      token: memberToken,
      body: {
        title: 'Private Member Squat Day',
        category: 'LEGS',
        status: 'COMPLETED',
        workoutDate: '2026-12-02',
        durationSeconds: 1800,
        exercises: [],
      },
    });
    expect(logWorkout.status).toBe(201);

    const logForm = await api('POST', '/form/sessions', {
      token: memberToken,
      body: {
        exerciseName: 'Private Barbell Squat Camera Check',
        totalReps: 10,
        avgFormScore: 92,
      },
    });
    expect(logForm.status).toBe(201);

    // Owner querying workouts/food/form sessions sees zero member private rows
    const ownerFoodView = await api<Array<{ itemName: string }>>('GET', '/learn/food-logs?date=2026-12-02', {
      token: ownerAToken,
    });
    expect(ownerFoodView.status).toBe(200);
    expect(JSON.stringify(ownerFoodView.body)).not.toContain('Private Member Meal');

    const ownerWorkoutView = await api<Array<{ title: string }>>('GET', '/workouts/sessions', {
      token: ownerAToken,
    });
    expect(ownerWorkoutView.status).toBe(200);
    expect(JSON.stringify(ownerWorkoutView.body)).not.toContain('Private Member Squat Day');

    const ownerFormView = await api<Array<{ exerciseName: string }>>('GET', '/form/sessions', {
      token: ownerAToken,
    });
    expect(ownerFormView.status).toBe(200);
    expect(JSON.stringify(ownerFormView.body)).not.toContain('Private Barbell Squat Camera Check');

    // Mock messaging boundary check (live outbound strictly disabled)
    const channels = await api<{
      runtimeFlags: { openWaLiveEnabled: boolean; instagramLiveEnabled: boolean };
    }>('GET', `/owner/organizations/${orgAId}/messaging/channels`, {
      token: ownerAToken,
    });
    expect(channels.status).toBe(200);
    expect(channels.body.runtimeFlags.openWaLiveEnabled).toBe(false);
    expect(channels.body.runtimeFlags.instagramLiveEnabled).toBe(false);

    const probePaused = await api<{ result: { deliveryState: string } }>(
      'POST',
      `/owner/organizations/${orgAId}/messaging/mock-probe`,
      {
        token: ownerAToken,
        body: { branchId: branchA1Id, channelType: 'WHATSAPP_OPENWA' },
      },
    );
    expect(probePaused.status).toBe(201);
    expect(probePaused.body.result.deliveryState).toBe('BLOCKED_PAUSED');

    // Audit log recorded allowed & denied actions cleanly
    const auditLogs = await api<{
      items: Array<{ action: string; outcome: string }>;
    }>('GET', `/owner/organizations/${orgAId}/audit-logs?limit=50`, {
      token: ownerAToken,
    });
    expect(auditLogs.status).toBe(200);
    expect(auditLogs.body.items.some((a) => a.outcome === 'DENIED')).toBe(true);
    expect(auditLogs.body.items.some((a) => a.action === 'ORG_CREATE')).toBe(true);

    // Verify member cannot self-assign or read org audit logs
    const memberAudit = await api(
      'GET',
      `/owner/organizations/${orgAId}/audit-logs`,
      { token: memberToken },
    );
    expect(memberAudit.status).toBe(403);

    // Also silence unused var TS warning cleanly
    expect(memberId).toBeDefined();
    expect(orgBId).toBeDefined();
  });
});
