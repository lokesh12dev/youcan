import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import * as bcrypt from 'bcryptjs';
import * as crypto from 'crypto';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';

describe('Portal Context & Single-Use Owner Web Handoff (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let baseUrl: string;
  const createdUserIds: string[] = [];
  let createdOrgId: string | null = null;

  async function api<T = Record<string, unknown>>(
    method: string,
    path: string,
    options: { token?: string; body?: Record<string, unknown> } = {},
  ): Promise<{ status: number; body: T }> {
    const res = await fetch(`${baseUrl}${path}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
      },
      body: options.body ? JSON.stringify(options.body) : undefined,
    });
    const text = await res.text();
    return { status: res.status, body: (text ? JSON.parse(text) : {}) as T };
  }

  beforeAll(async () => {
    if (!process.env.DATABASE_URL || !process.env.DATABASE_URL.includes('forge_test')) {
      throw new Error(`Refusing without forge_test DATABASE_URL: ${process.env.DATABASE_URL}`);
    }
    process.env.JWT_SECRET =
      process.env.JWT_SECRET || 'portal-routing-e2e-secret-min-32-chars';
    process.env.ENABLE_PHASE2_WORKSPACES = 'true';
    process.env.ENABLE_OWNER_CONSOLE = 'true';

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
    await app.init();
    await app.listen(0);
    const addr = app.getHttpServer().address() as { port: number };
    baseUrl = `http://127.0.0.1:${addr.port}/api/v1`;
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    if (createdOrgId) {
      await prisma.organization.delete({ where: { id: createdOrgId } }).catch(() => undefined);
    }
    if (createdUserIds.length > 0) {
      await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } }).catch(() => undefined);
    }
    await app.close();
  });

  it('deterministically resolves CLIENT, TRAINER, and OWNER portals and enforces single-use PKCE web handoff', async () => {
    const pwHash = await bcrypt.hash('ForgeRouteTest@123', 10);
    const suffix = Date.now();

    const [clientUser, trainerUser, ownerUser] = await Promise.all([
      prisma.user.create({
        data: { name: 'Portal Client', email: `pc-${suffix}@forge.test`, passwordHash: pwHash, role: 'CLIENT' },
      }),
      prisma.user.create({
        data: { name: 'Portal Trainer', email: `pt-${suffix}@forge.test`, passwordHash: pwHash, role: 'TRAINER' },
      }),
      prisma.user.create({
        data: { name: 'Portal Owner', email: `po-${suffix}@forge.test`, passwordHash: pwHash, role: 'OWNER' },
      }),
    ]);
    createdUserIds.push(clientUser.id, trainerUser.id, ownerUser.id);

    const org = await prisma.organization.create({
      data: {
        owner: { connect: { id: ownerUser.id } },
        name: `Portal Test Org ${suffix}`,
        slug: `portal-test-org-${suffix}`,
        baseCurrency: 'INR',
        timezone: 'Asia/Kolkata',
      },
    });
    createdOrgId = org.id;

    await prisma.orgMembership.createMany({
      data: [
        { organizationId: org.id, userId: ownerUser.id, role: 'OWNER', scopeMode: 'ALL_BRANCHES', isActive: true },
        { organizationId: org.id, userId: trainerUser.id, role: 'TRAINER', scopeMode: 'ALL_BRANCHES', isActive: true },
      ],
    });

    // Unauthenticated denied
    expect((await api('GET', '/auth/portal-context')).status).toBe(401);
    expect((await api('POST', '/auth/web-handoff/code', { body: {} })).status).toBe(401);

    const login = async (email: string) => {
      const res = await api<{ accessToken: string }>('POST', '/auth/login', {
        body: { identifier: email, password: 'ForgeRouteTest@123' },
      });
      expect(res.status).toBe(201);
      return res.body.accessToken;
    };

    const [clientTok, trainerTok, ownerTok] = await Promise.all([
      login(clientUser.email!),
      login(trainerUser.email!),
      login(ownerUser.email!),
    ]);

    const dummyVerifier = 'verifier-sample-at-least-forty-three-characters-long-ok';
    const dummyChallenge = crypto.createHash('sha256').update(dummyVerifier).digest('base64url');

    // 1. CLIENT resolves strictly to CLIENT only
    const cCtx = await api<{ primaryPortal: string; authorizedPortals: string[]; isOwnerAuthorized: boolean }>('GET', '/auth/portal-context', { token: clientTok });
    expect(cCtx.status).toBe(200);
    expect(cCtx.body.primaryPortal).toBe('CLIENT');
    expect(cCtx.body.authorizedPortals).toEqual(['CLIENT']);
    expect(cCtx.body.isOwnerAuthorized).toBe(false);
    expect((await api('POST', '/auth/web-handoff/code', { token: clientTok, body: { redirectOrigin: 'http://127.0.0.1:3100', codeChallenge: dummyChallenge } })).status).toBe(403);

    // 2. TRAINER resolves strictly to TRAINER (never OWNER or CLIENT)
    const tCtx = await api<{ primaryPortal: string; authorizedPortals: string[]; isOwnerAuthorized: boolean; isClientAuthorized: boolean }>('GET', '/auth/portal-context', { token: trainerTok });
    expect(tCtx.status).toBe(200);
    expect(tCtx.body.primaryPortal).toBe('TRAINER');
    expect(tCtx.body.authorizedPortals).toEqual(['TRAINER']);
    expect(tCtx.body.isOwnerAuthorized).toBe(false);
    expect(tCtx.body.isClientAuthorized).toBe(false);
    expect((await api('POST', '/auth/web-handoff/code', { token: trainerTok, body: { redirectOrigin: 'http://127.0.0.1:3100', codeChallenge: dummyChallenge } })).status).toBe(403);

    // 3. OWNER resolves strictly to OWNER
    const oCtx = await api<{ primaryPortal: string; authorizedPortals: string[]; isOwnerAuthorized: boolean }>('GET', '/auth/portal-context', { token: ownerTok });
    expect(oCtx.status).toBe(200);
    expect(oCtx.body.primaryPortal).toBe('OWNER');
    expect(oCtx.body.authorizedPortals).toEqual(['OWNER']);
    expect(oCtx.body.isOwnerAuthorized).toBe(true);

    // Missing PKCE codeChallenge rejected (400)
    const missingChallenge = await api('POST', '/auth/web-handoff/code', {
      token: ownerTok,
      body: { redirectOrigin: 'http://127.0.0.1:3100' },
    });
    expect(missingChallenge.status).toBe(400);

    // Reject untrusted origin
    const badOrigin = await api('POST', '/auth/web-handoff/code', {
      token: ownerTok,
      body: { redirectOrigin: 'https://evil.example.com', codeChallenge: dummyChallenge },
    });
    expect(badOrigin.status).toBe(403);

    // Issue single-use PKCE handoff code
    const verifier = 'verifier-sample-at-least-forty-three-characters-long-ok';
    const challenge = crypto.createHash('sha256').update(verifier).digest('base64url');
    const issued = await api<{ code: string; handoffUrl: string }>('POST', '/auth/web-handoff/code', {
      token: ownerTok,
      body: { redirectOrigin: 'http://127.0.0.1:3100', codeChallenge: challenge },
    });
    expect(issued.status).toBe(201);
    expect(issued.body.handoffUrl).toContain('http://127.0.0.1:3100/handoff?code=');
    expect(issued.body.handoffUrl).not.toContain(ownerTok);

    // Missing verifier rejected
    const missingVerifier = await api('POST', '/auth/web-handoff/exchange', {
      body: { code: issued.body.code, redirectOrigin: 'http://127.0.0.1:3100' },
    });
    expect(missingVerifier.status).toBe(400);

    // Wrong origin rejected
    const wrongOriginExchange = await api('POST', '/auth/web-handoff/exchange', {
      body: { code: issued.body.code, redirectOrigin: 'http://localhost:3100', codeVerifier: verifier },
    });
    expect(wrongOriginExchange.status).toBe(403);

    // Wrong verifier rejected
    const wrongPkce = await api('POST', '/auth/web-handoff/exchange', {
      body: { code: issued.body.code, redirectOrigin: 'http://127.0.0.1:3100', codeVerifier: 'wrong-verifier-that-is-still-at-least-43-characters-long' },
    });
    expect(wrongPkce.status).toBe(401);

    // Valid exchange succeeds
    const okExchange = await api<{ accessToken: string; user: { role: string } }>('POST', '/auth/web-handoff/exchange', {
      body: { code: issued.body.code, redirectOrigin: 'http://127.0.0.1:3100', codeVerifier: verifier },
    });
    expect(okExchange.status).toBe(201);
    expect(okExchange.body.user.role).toBe('OWNER');
    expect(typeof okExchange.body.accessToken).toBe('string');

    // Replay rejected
    const replay = await api('POST', '/auth/web-handoff/exchange', {
      body: { code: issued.body.code, redirectOrigin: 'http://127.0.0.1:3100', codeVerifier: verifier },
    });
    expect(replay.status).toBe(401);

    // Pilot flag false blocks TRAINER/OWNER cleanly rather than defaulting to CLIENT
    process.env.ENABLE_PHASE2_WORKSPACES = 'false';
    process.env.ENABLE_OWNER_CONSOLE = 'false';
    const blockedTrainer = await api<{ primaryPortal: string | null; authorizedPortals: string[]; blockedReason: string | null }>('GET', '/auth/portal-context', { token: trainerTok });
    expect(blockedTrainer.body.primaryPortal).toBeNull();
    expect(blockedTrainer.body.authorizedPortals).toEqual([]);
    expect(blockedTrainer.body.blockedReason).toBeTruthy();
  });
});
