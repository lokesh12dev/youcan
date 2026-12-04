import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { createHmac, generateKeyPairSync, randomBytes, randomUUID, sign } from 'node:crypto';
import { AppModule } from '../src/app.module';
import { CLERK_DEV_INSTANCE } from '../src/auth/clerk/clerk-dev.config';
import { ClerkDevProvider } from '../src/auth/clerk/clerk-dev.provider';
import { PrismaService } from '../src/prisma/prisma.service';

const issuer = 'https://forge-qa.clerk.accounts.dev';
const origin = 'http://localhost:3000';
const password = 'Forge-qa-credential-5820';
const keys = generateKeyPairSync('rsa', { modulusLength: 2048 });
const webhookKey = randomBytes(32);

function sessionToken(subject: string, session: string, overrides: object = {}) {
  const now = Math.floor(Date.now() / 1000);
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const payload = {
    iss: issuer, azp: origin, sub: subject, sid: session,
    iat: now, nbf: now - 1, exp: now + 60, role: 'OWNER', ...overrides,
  };
  const unsigned = `${encode({ alg: 'RS256', typ: 'JWT', kid: 'qa', cat: 'cl_B7d4PD111AAA' })}.${encode(payload)}`;
  return `Clerk ${unsigned}.${sign('RSA-SHA256', Buffer.from(unsigned), keys.privateKey).toString('base64url')}`;
}

describe('Clerk development auth at the HTTP boundary', () => {
  const previousEnv = { ...process.env };
  const allowed: Record<string, string> = {};
  const users = new Map<string, { email: string; verified: boolean }>();
  const sessions = new Map<string, string>();
  const provider = {
    session: jest.fn(async (_key: string, id: string) => ({
      id, userId: sessions.get(id), status: 'active',
      expireAt: Date.now() + 60_000, abandonAt: Date.now() + 60_000,
    })),
    user: jest.fn(async (_key: string, id: string) => {
      const fixture = users.get(id);
      return {
        id, banned: false, locked: false, firstName: 'FORGE', lastName: 'QA',
        primaryEmailAddressId: 'primary',
        emailAddresses: [{
          id: 'primary', emailAddress: fixture?.email ?? '',
          verification: { status: fixture?.verified ? 'verified' : 'unverified' },
        }],
      };
    }),
    revoke: jest.fn(async (_key: string, id: string) => { sessions.delete(id); }),
  };
  let app: INestApplication;
  let prisma: PrismaService;
  let baseUrl: string;

  beforeAll(async () => {
    Object.assign(process.env, {
      FORGE_ENABLE_CLERK_DEV: 'true',
      FORGE_CLERK_DEV_ISSUER: issuer,
      FORGE_CLERK_DEV_AUTHORIZED_PARTIES: origin,
      FORGE_CLERK_DEV_QA_LINKS: '{}',
      CLERK_SECRET_KEY: 'sk_test_forge_qa_fixture',
      CLERK_JWT_KEY: keys.publicKey.export({ type: 'spki', format: 'pem' }),
      CLERK_WEBHOOK_SIGNING_SECRET: `whsec_${webhookKey.toString('base64')}`,
      ENABLE_PHASE2_WORKSPACES: 'true',
      ENABLE_OWNER_CONSOLE: 'true',
    });
    delete process.env.FORGE_CLERK_DEV_AUDIENCE;
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(ClerkDevProvider).useValue(provider).compile();
    app = module.createNestApplication({ rawBody: true });
    app.useGlobalPipes(new ValidationPipe({
      whitelist: true, forbidNonWhitelisted: true, transform: true,
    }));
    await app.listen(0, '127.0.0.1');
    baseUrl = await app.getUrl();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    await app?.close();
    process.env = previousEnv;
  });

  async function api(path: string, method = 'GET', authorization?: string, body?: object, headers: Record<string, string> = {}) {
    const response = await fetch(baseUrl + path, {
      method,
      headers: {
        ...(authorization ? { Authorization: authorization } : {}),
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...headers,
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    return { status: response.status, body: await response.json() };
  }

  function fixture(target: string, verified = true, existingEmail?: string) {
    const suffix = randomBytes(10).toString('hex');
    const subject = `user_${suffix}`;
    const session = `sess_${suffix}`;
    const email = existingEmail ?? `forge-qa-${suffix}+clerk_test@example.com`;
    users.set(subject, { email, verified });
    sessions.set(session, subject);
    allowed[subject] = target;
    process.env.FORGE_CLERK_DEV_QA_LINKS = JSON.stringify(allowed);
    return { subject, session, email, token: sessionToken(subject, session) };
  }

  async function legacy(role: 'CLIENT' | 'TRAINER' | 'OWNER', email = `${randomUUID()}@forge.local`) {
    const registration = await api('/auth/register', 'POST', undefined, { email, name: 'Legacy QA', password });
    expect(registration.status).toBe(201);
    const id: string = registration.body.user.id;
    await prisma.user.update({ where: { id }, data: { role } });
    const login = await api('/auth/login', 'POST', undefined, { identifier: email, password });
    expect(login.status).toBe(201);
    return { id, token: `Bearer ${login.body.accessToken}` };
  }

  it('validates verified enrollment, preserves the original role and refuses email-only links', async () => {
    const enrolled = fixture('NEW_CLIENT', false);
    expect((await api('/auth/clerk/enroll', 'POST', enrolled.token)).status).toBe(403);
    users.set(enrolled.subject, { email: enrolled.email, verified: true });
    expect((await api('/auth/me', 'GET', enrolled.token)).status).toBe(401);
    const created = await api('/auth/clerk/enroll', 'POST', enrolled.token);
    expect(created.status).toBe(201);
    expect((await api('/auth/clerk/enroll', 'POST', enrolled.token)).body).toEqual(created.body);
    expect((await api('/auth/me', 'GET', enrolled.token)).body).toMatchObject({
      id: created.body.userId, email: enrolled.email, role: 'CLIENT',
    });
    expect((await api('/auth/me', 'DELETE', enrolled.token)).status).toBe(403);
    const colliding = fixture('NEW_CLIENT', true, enrolled.email);
    expect((await api('/auth/clerk/enroll', 'POST', colliding.token)).status).toBe(409);
    expect((await api('/auth/me', 'GET', colliding.token)).status).toBe(401);
  });

  it('links only the approved FORGE user and enforces private data and organization boundaries', async () => {
    const linked = new Map<string, { id: string; token: string; clerkToken: string }>();
    const wrongAccount = await legacy('CLIENT');
    for (const role of ['CLIENT', 'TRAINER', 'OWNER'] as const) {
      const account = await legacy(role);
      const proof = fixture(account.id);
      const headers = { 'X-Forge-Clerk-Token': proof.token.slice('Clerk '.length) };
      expect((await api('/auth/clerk/link', 'POST', wrongAccount.token, undefined, headers)).status).toBe(403);
      const link = await api('/auth/clerk/link', 'POST', account.token, undefined, headers);
      expect(link).toEqual({ status: 201, body: { userId: account.id, linked: true } });
      expect((await api('/auth/me', 'GET', proof.token)).body).toMatchObject({ id: account.id, role });
      linked.set(role, { ...account, clerkToken: proof.token });
    }
    const owner = linked.get('OWNER')!;
    const client = linked.get('CLIENT')!;
    const trainer = linked.get('TRAINER')!;
    const org = await api('/owner/organizations', 'POST', owner.clerkToken, { name: 'Clerk QA', baseCurrency: 'INR' });
    expect(org.status).toBe(201);
    const otherOwner = await legacy('OWNER');
    const otherOrg = await api('/owner/organizations', 'POST', otherOwner.token, { name: 'Clerk QA outside', baseCurrency: 'INR' });
    expect(otherOrg.status).toBe(201);
    const products = (id: string) => `/owner/organizations/${id}/inventory/products`;
    expect((await api(products(org.body.organization.id), 'GET', owner.clerkToken)).status).toBe(200);
    expect((await api(products(otherOrg.body.organization.id), 'GET', owner.clerkToken)).status).toBe(403);
    expect((await api(products(org.body.organization.id), 'GET', client.clerkToken)).status).toBe(403);
    expect((await api(products(org.body.organization.id), 'GET', trainer.clerkToken)).status).toBe(403);
    const result = await api('/workouts/plans', 'POST', client.clerkToken, { name: 'Clerk private QA', splitType: 'CUSTOM', exercises: [] });
    expect(result.status).toBe(201);
    const path = `/workouts/plans/${result.body.id}`;
    expect((await api('/workouts/plans', 'GET', owner.clerkToken)).body).toEqual([]);
    expect((await api('/workouts/plans', 'GET', trainer.clerkToken)).body).toEqual([]);
    expect((await api(path, 'PATCH', owner.clerkToken, { name: 'Other' })).status).toBe(403);
    expect((await api(path, 'DELETE', trainer.clerkToken)).status).toBe(403);
  });

  it('checks issuer, token lifetime and origin with Clerk SDK and keeps legacy authentication working', async () => {
    const proof = fixture('NEW_CLIENT');
    for (const overrides of [{ iss: 'https://other.clerk.accounts.dev' },
      { azp: 'https://elsewhere.example.com' }, { exp: 1 }, { sts: 'pending' }]) {
      const token = sessionToken(proof.subject, proof.session, overrides);
      expect((await api('/auth/me', 'GET', token)).status).toBe(401);
    }
    const legacyAccount = await legacy('CLIENT');
    process.env.FORGE_ENABLE_CLERK_DEV = 'false';
    try {
      expect((await api('/auth/clerk/enroll', 'POST', proof.token)).status).toBe(404);
      expect((await api('/auth/me', 'GET', legacyAccount.token)).status).toBe(200);
    } finally {
      process.env.FORGE_ENABLE_CLERK_DEV = 'true';
    }
  });

  it('revokes a session and accepts a fresh session without changing the internal user ID', async () => {
    const proof = fixture('NEW_CLIENT');
    const enrolled = await api('/auth/clerk/enroll', 'POST', proof.token);
    expect((await api('/auth/logout', 'POST', proof.token)).body).toEqual({ loggedOut: true, providerRevoked: true });
    expect(provider.revoke).toHaveBeenCalledWith(expect.any(String), proof.session);
    expect((await api('/auth/me', 'GET', proof.token)).status).toBe(401);
    const fresh = `sess_${randomBytes(10).toString('hex')}`;
    sessions.set(fresh, proof.subject);
    expect((await api('/auth/me', 'GET', sessionToken(proof.subject, fresh))).body.id).toBe(enrolled.body.userId);
  });

  it('verifies raw webhook signatures, handles redelivery and preserves FORGE records', async () => {
    const proof = fixture('NEW_CLIENT');
    const enrolled = await api('/auth/clerk/enroll', 'POST', proof.token);
    const id = `msg_${randomUUID()}`;
    const timestamp = String(Math.floor(Date.now() / 1000));
    const body = {
      object: 'event', type: 'user.deleted', instance_id: CLERK_DEV_INSTANCE,
      data: { id: proof.subject, deleted: true },
    };
    const path = '/auth/clerk/webhook';
    function headers(value: object) {
      const signed = createHmac('sha256', webhookKey)
        .update(`${id}.${timestamp}.${JSON.stringify(value)}`).digest('base64');
      return { 'svix-id': id, 'svix-timestamp': timestamp, 'svix-signature': `v1,${signed}` };
    }
    const wrongInstance = { ...body, instance_id: 'ins_wrong' };
    expect((await api(path, 'POST', undefined, wrongInstance, headers(body))).status).toBe(401);
    expect((await api(path, 'POST', undefined, wrongInstance, headers(wrongInstance))).status).toBe(401);
    expect((await api(path, 'POST', undefined, body, headers(body))).body).toEqual({ received: true });
    expect((await api(path, 'POST', undefined, body, headers(body))).body).toEqual({ received: true, duplicate: true });
    expect((await api('/auth/me', 'GET', proof.token)).status).toBe(401);
    expect(await prisma.user.findUnique({ where: { id: enrolled.body.userId } })).not.toBeNull();
    expect(await prisma.clerkDevWebhookReceipt.count({ where: { eventId: id } })).toBe(1);
  });
});
