import {
  ConflictException,
  ForbiddenException,
  UnauthorizedException,
} from '@nestjs/common';
import * as crypto from 'crypto';
import { AuthService } from '../auth.service';
import { ClerkTokenVerifierService } from './clerk-verifier.service';

function base64UrlEncode(input: Buffer | string): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function signRs256Jwt(
  payload: Record<string, unknown>,
  privateKeyPem: string,
  kid = 'test-key-1',
): string {
  const header = base64UrlEncode(
    JSON.stringify({ alg: 'RS256', typ: 'JWT', kid, cat: 'cl_B7d4PD111AAA' }),
  );
  const body = base64UrlEncode(JSON.stringify(payload));
  const signingInput = `${header}.${body}`;
  const sig = crypto.sign('RSA-SHA256', Buffer.from(signingInput), privateKeyPem);
  return `${signingInput}.${base64UrlEncode(sig)}`;
}

describe('Clerk Auth Adapter (Fail-Closed, Zero-Auto-Merge & Svix Webhook Unit Suite)', () => {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });

  const savedEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...savedEnv };
  });

  function makeService(prismaOverrides: Record<string, unknown> = {}) {
    const prismaMock = {
      user: {
        findUnique: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockImplementation(async ({ data }) => ({
          id: 'forge_user_1',
          role: 'CLIENT',
          email: data.email ?? null,
          phone: data.phone ?? null,
          name: data.name ?? 'Forge Member',
          avatarUrl: data.avatarUrl ?? null,
          clerkUserId: data.clerkUserId ?? null,
          activeGymId: null,
          hidePhoneNumber: true,
          preferredUnits: 'METRIC',
          preferredTheme: 'SYSTEM',
          tokenVersion: 0,
        })),
        update: jest.fn().mockImplementation(async ({ data }) => ({
          id: 'forge_user_1',
          role: 'CLIENT',
          email: 'member@forge.app',
          phone: null,
          name: 'Forge Member',
          avatarUrl: null,
          clerkUserId: data.clerkUserId ?? null,
          activeGymId: null,
          hidePhoneNumber: true,
          preferredUnits: 'METRIC',
          preferredTheme: 'SYSTEM',
          tokenVersion: 0,
        })),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      clerkWebhookEvent: {
        findUnique: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue({ id: 'evt_1' }),
      },
      ...prismaOverrides,
    };

    const jwtMock = {
      sign: jest.fn().mockReturnValue('forge.local.jwt'),
    };
    const authService = new AuthService(prismaMock as never, jwtMock as never);
    const clerkService = new ClerkTokenVerifierService(prismaMock as never, authService);
    return { clerkService, prismaMock };
  }

  it('fails closed when ENABLE_CLERK_AUTH is false', async () => {
    process.env.ENABLE_CLERK_AUTH = 'false';
    const { clerkService } = makeService();

    expect(clerkService.getStatus()).toMatchObject({
      enabled: false,
      connected: false,
    });

    await expect(
      clerkService.exchangeClerkTokenForForgeSession('a.b.c'),
    ).rejects.toThrow(ForbiddenException);

    await expect(
      clerkService.verifyAndProcessWebhook(Buffer.from('{}'), { 'svix-id': 'msg_1' }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('fails closed when ENABLE_CLERK_AUTH=true but server keys are missing', async () => {
    process.env.ENABLE_CLERK_AUTH = 'true';
    delete process.env.CLERK_SECRET_KEY;
    delete process.env.CLERK_JWT_KEY;
    const { clerkService } = makeService();

    await expect(
      clerkService.verifyClerkBearerToken('a.b.c'),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('verifies cryptographic RS256 Clerk JWT, rejects expired/wrong-issuer tokens, and never grants OWNER role', async () => {
    const now = Math.floor(Date.now() / 1000);
    process.env.ENABLE_CLERK_AUTH = 'true';
    process.env.CLERK_JWT_KEY = publicKey;
    process.env.CLERK_ISSUER = 'https://clerk.example.dev';
    process.env.CLERK_AUTHORIZED_PARTIES = 'https://owner.forge.local';

    const { clerkService, prismaMock } = makeService();

    const validJwt = signRs256Jwt(
      {
        sub: 'user_clerk_abc123',
        sid: 'sess_1',
        iss: 'https://clerk.example.dev',
        azp: 'https://owner.forge.local',
        email: 'athlete@forge.app',
        email_verified: true,
        name: 'Asha Rao',
        role: 'OWNER', // Attempted privileged claim in external token MUST be ignored
        iat: now - 5,
        exp: now + 300,
      },
      privateKey,
    );

    const session = await clerkService.exchangeClerkTokenForForgeSession(validJwt);
    expect(session.accessToken).toBe('forge.local.jwt');
    expect(session.user.role).toBe('CLIENT');
    expect(prismaMock.user.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          clerkUserId: 'user_clerk_abc123',
          role: 'CLIENT',
        }),
      }),
    );

    // Expired JWT rejected
    const expiredJwt = signRs256Jwt(
      {
        sub: 'user_clerk_abc123',
        iss: 'https://clerk.example.dev',
        azp: 'https://owner.forge.local',
        iat: now - 400,
        exp: now - 10,
      },
      privateKey,
    );
    await expect(clerkService.verifyClerkBearerToken(expiredJwt)).rejects.toThrow(
      UnauthorizedException,
    );

    // Wrong issuer rejected
    const wrongIssuerJwt = signRs256Jwt(
      {
        sub: 'user_clerk_abc123',
        iss: 'https://evil.example.dev',
        azp: 'https://owner.forge.local',
        iat: now - 5,
        exp: now + 300,
      },
      privateKey,
    );
    await expect(clerkService.verifyClerkBearerToken(wrongIssuerJwt)).rejects.toThrow(
      UnauthorizedException,
    );
  });

  it('refuses automatic account merge solely by matching email and blocks conflicting clerkUserId links', async () => {
    const now = Math.floor(Date.now() / 1000);
    process.env.ENABLE_CLERK_AUTH = 'true';
    process.env.CLERK_JWT_KEY = publicKey;
    delete process.env.CLERK_ISSUER;
    delete process.env.CLERK_AUTHORIZED_PARTIES;

    const jwt = signRs256Jwt(
      {
        sub: 'user_clerk_new99',
        email: 'existing@forge.app',
        email_verified: true,
        iat: now - 5,
        exp: now + 300,
      },
      privateKey,
    );

    const { clerkService } = makeService({
      user: {
        findUnique: jest.fn().mockImplementation(async ({ where }) => {
          if (where.clerkUserId) return null;
          if (where.email === 'existing@forge.app') {
            return { id: 'existing_forge_user', clerkUserId: null };
          }
          return null;
        }),
      },
    });

    await expect(clerkService.exchangeClerkTokenForForgeSession(jwt)).rejects.toThrow(
      ConflictException,
    );

    // Explicit linking also rejects if clerkUserId already belongs to someone else
    const { clerkService: linkService } = makeService({
      user: {
        findUnique: jest.fn().mockResolvedValue({ id: 'other_user_id' }),
      },
    });
    await expect(
      linkService.linkClerkAccountToForgeUser('my_user_id', jwt),
    ).rejects.toThrow(ConflictException);
  });

  it('verifies Svix Clerk webhook HMAC signatures, enforces idempotency, and revokes sessions on session.revoked', async () => {
    const secretRaw = crypto.randomBytes(32);
    process.env.ENABLE_CLERK_AUTH = 'true';
    process.env.CLERK_WEBHOOK_SIGNING_SECRET = `whsec_${secretRaw.toString('base64')}`;

    const { clerkService, prismaMock } = makeService();
    const payloadStr = JSON.stringify({
      type: 'session.revoked',
      data: { id: 'sess_rev_1', user_id: 'user_clerk_abc123' },
    });
    const svixId = 'msg_test_12345';
    const svixTimestamp = Math.floor(Date.now() / 1000).toString();
    const toSign = `${svixId}.${svixTimestamp}.${payloadStr}`;
    const sig = crypto.createHmac('sha256', secretRaw).update(toSign).digest('base64');

    const headers = {
      'svix-id': svixId,
      'svix-timestamp': svixTimestamp,
      'svix-signature': `v1,${sig}`,
    };

    const res = await clerkService.verifyAndProcessWebhook(
      Buffer.from(payloadStr, 'utf8'),
      headers,
    );
    expect(res).toEqual({
      received: true,
      duplicate: false,
      eventType: 'session.revoked',
      svixId,
    });
    expect(prismaMock.user.updateMany).toHaveBeenCalledWith({
      where: { clerkUserId: 'user_clerk_abc123' },
      data: { tokenVersion: { increment: 1 } },
    });

    // Tampered signature MUST throw 401
    await expect(
      clerkService.verifyAndProcessWebhook(Buffer.from(payloadStr, 'utf8'), {
        ...headers,
        'svix-signature': 'v1,tampered==',
      }),
    ).rejects.toThrow(UnauthorizedException);
  });
});
