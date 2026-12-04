import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as crypto from 'crypto';
import { AppModule } from '../src/app.module';
import { InstagramOAuthIdentityService } from '../src/owner/communication/instagram-oauth-identity.service';
import { PrismaService } from '../src/prisma/prisma.service';

describe('Owner Phase 7 Instagram & Unified Inbox E2E', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let baseUrl: string;
  let ownerToken: string;
  let memberToken: string;
  let orgId: string;
  let branchId: string;
  let igChannelAccountId: string;
  let igProviderAccountId: string;
  let igConversationId: string;
  let igIdentityId: string;

  const appSecret = 'test_meta_app_secret_phase7';
  const verifyToken = 'test_meta_verify_token_phase7';

  async function api(
    method: string,
    path: string,
    opts?: {
      token?: string;
      body?: unknown;
      rawBody?: string;
      headers?: Record<string, string>;
    },
  ) {
    const headers: Record<string, string> = {
      ...(opts?.token ? { Authorization: `Bearer ${opts.token}` } : {}),
      ...(opts?.token && opts.token === ownerToken
        ? { 'x-forge-client-surface': 'owner-web' }
        : {}),
      ...(opts?.headers ?? {}),
    };
    let payloadBody: string | undefined;
    if (opts?.rawBody !== undefined) {
      headers['Content-Type'] = headers['Content-Type'] || 'application/json';
      payloadBody = opts.rawBody;
    } else if (opts?.body !== undefined) {
      headers['Content-Type'] = 'application/json';
      payloadBody = JSON.stringify(opts.body);
    }
    const res = await fetch(`${baseUrl}${path.replace(/^\/api\/v1/, '')}`, {
      method,
      headers,
      body: payloadBody,
    });
    const text = await res.text();
    let json: any = null;
    try {
      json = JSON.parse(text);
    } catch {
      json = text;
    }
    return { status: res.status, body: json, text };
  }

  beforeAll(async () => {
    process.env.ENABLE_PHASE2_WORKSPACES = 'true';
    process.env.ENABLE_OWNER_CONSOLE = 'true';
    process.env.ENABLE_INSTAGRAM_LIVE = 'false';
    process.env.META_INSTAGRAM_APP_SECRET = appSecret;
    process.env.META_WEBHOOK_VERIFY_TOKEN = verifyToken;

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication({ rawBody: true });
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    await app.init();
    await app.listen(0);
    baseUrl = await app.getUrl();

    prisma = app.get(PrismaService);
    expect(prisma).toBeDefined();

    const ts = Date.now();
    const ownerEmail = `owner_p7_${ts}@forge.local`;
    const memberEmail = `member_p7_${ts}@forge.local`;

    const ownerSignup = await api('POST', '/auth/register', {
      body: { email: ownerEmail, password: 'Password123!', name: 'P7 Owner' },
    });
    expect(ownerSignup.status).toBe(201);
    await prisma.user.update({
      where: { id: ownerSignup.body.user.id },
      data: { role: 'OWNER' },
    });
    const ownerLogin = await api('POST', '/auth/login', {
      body: { identifier: ownerEmail, password: 'Password123!' },
    });
    expect([200, 201]).toContain(ownerLogin.status);
    ownerToken = ownerLogin.body.accessToken;

    const memberSignup = await api('POST', '/auth/register', {
      body: { email: memberEmail, password: 'Password123!', name: 'P7 Member' },
    });
    expect(memberSignup.status).toBe(201);
    memberToken = memberSignup.body.accessToken;

    const orgRes = await api('POST', '/owner/organizations', {
      token: ownerToken,
      body: { name: `P7 Gym ${ts}`, baseCurrency: 'INR', countryCode: 'IN' },
    });
    expect(orgRes.status).toBe(201);
    orgId = orgRes.body.organization.id;
    branchId = orgRes.body.branch.id;
  });

  afterAll(async () => {
    await app?.close();
  });

  it('creates simulated Instagram account and starts OAuth authorization', async () => {
    const simRes = await api(
      'POST',
      `/api/v1/owner/organizations/${orgId}/communication/instagram/simulate-account`,
      {
        token: ownerToken,
        body: {
          displayName: 'FORGE Instagram Main',
          username: 'forge_fitness_ig',
          branchId,
          humanAgentAuthorized: true,
        },
      },
    );
    expect(simRes.status).toBe(201);

    igChannelAccountId = simRes.body.channelAccount.id;
    expect(igChannelAccountId).toBeTruthy();
    igProviderAccountId = (await prisma.providerAccountAuthorization.findUniqueOrThrow({
      where: { channelAccountId: igChannelAccountId },
    })).instagramAccountId;

    const oauthRes = await api(
      'POST',
      `/api/v1/owner/organizations/${orgId}/communication/instagram/oauth/start`,
      {
        token: ownerToken,
        body: { branchId, loginMode: 'INSTAGRAM_LOGIN' },
      },
    );
    expect(oauthRes.status).toBe(201);
    expect(oauthRes.body.authorizeUrl || oauthRes.body.authorizationUrl).toContain('instagram.com/oauth/authorize');
  });

  it('verifies Meta webhook challenge and rejects tampered X-Hub-Signature-256', async () => {
    const challengeRes = await api(
      'GET',
      `/api/v1/webhooks/instagram?hub.mode=subscribe&hub.verify_token=${verifyToken}&hub.challenge=chal_12345`,
    );
    expect(challengeRes.status).toBe(200);
    expect(challengeRes.text).toBe('chal_12345');

    const badSigRes = await api(
      'POST',
      `/api/v1/webhooks/instagram/${igChannelAccountId}`,
      {
        headers: { 'x-hub-signature-256': 'sha256=deadbeef' },
        body: { object: 'instagram', entry: [] },
      },
    );
    expect(badSigRes.status).toBe(401);
  });

  it('ingests signed Instagram DM + Click-to-Direct Ad referral, deduplicates, and captures CRM lead', async () => {
    const payload = {
      object: 'instagram',
      entry: [
        {
          id: igProviderAccountId,
          time: Date.now(),
          messaging: [
            {
              sender: { id: 'ig_user_9001' },
              recipient: { id: igProviderAccountId },
              timestamp: Date.now(),
              message: {
                mid: 'mid.ig.1001',
                text: 'Hi! Saw your ad, what is the monthly price?',
              },
              referral: {
                source: 'ADS',
                type: 'OPEN_THREAD',
                ad_id: 'ad_777',
                ads_context_data: { ad_title: 'Summer Transformation 7d' },
              },
            },
          ],
        },
      ],
    };
    const raw = JSON.stringify(payload);
    const sig = 'sha256=' + crypto.createHmac('sha256', appSecret).update(raw).digest('hex');

    const mismatched = JSON.stringify({
      ...payload,
      entry: [{ ...payload.entry[0], id: 'unbound_account_id' }],
    });
    const mismatchedSignature = crypto.createHmac('sha256', appSecret).update(mismatched).digest('hex');
    const rejected = await api('POST', `/webhooks/instagram/${igChannelAccountId}`, {
      headers: { 'x-hub-signature-256': `sha256=${mismatchedSignature}` },
      rawBody: mismatched,
    });
    expect(rejected.status).toBe(200);
    expect(rejected.body.results[0].status).toBe('NO_CHANNEL_ACCOUNT');

    const deliveries = await Promise.all([
      api('POST', `/webhooks/instagram/${igChannelAccountId}`, {
        headers: { 'x-hub-signature-256': sig },
        rawBody: raw,
      }),
      api('POST', '/webhooks/instagram', {
        headers: { 'x-hub-signature-256': sig },
        rawBody: raw,
      }),
    ]);
    for (const delivery of deliveries) {
      expect(delivery.status).toBe(200);
      expect(delivery.body.receivedCount).toBe(1);
    }
    const results = deliveries.map((delivery) => delivery.body.results[0]);
    expect(results.map((result) => result.status).sort()).toEqual(['DUPLICATE_SKIPPED', 'PROCESSED_INBOUND']);
    igConversationId = results.find((result) => result.status === 'PROCESSED_INBOUND').conversationId;
    expect(igConversationId).toBeTruthy();
    expect(await prisma.businessMessage.count({ where: { conversationId: igConversationId } })).toBe(1);
  });

  it('lists Unified Inbox filtered by INSTAGRAM_META, generates factual plan draft, and sends reply', async () => {
    const listRes = await api(
      'GET',
      `/api/v1/owner/organizations/${orgId}/communication/conversations?channelType=INSTAGRAM_META`,
      { token: ownerToken },
    );
    expect(listRes.status).toBe(200);
    expect(listRes.body.conversations.some((c: { id: string }) => c.id === igConversationId)).toBe(true);

    const draftRes = await api(
      'POST',
      `/api/v1/owner/organizations/${orgId}/communication/conversations/${igConversationId}/ig-plan-draft`,
      { token: ownerToken },
    );
    expect(draftRes.status).toBe(201);
    expect(typeof draftRes.body.hasPlans).toBe('boolean');
    expect(draftRes.body.draftText.length).toBeGreaterThan(10);

    const sendRes = await api(
      'POST',
      `/api/v1/owner/organizations/${orgId}/communication/conversations/${igConversationId}/messages`,
      {
        token: ownerToken,
        body: { bodyText: draftRes.body.draftText },
      },
    );
    expect(sendRes.status).toBe(201);
    expect(['STANDARD', 'AD_EXTENDED_7D']).toContain(sendRes.body.message.policyTagUsed);
  });

  it('blocks bulk promotional campaigns on Instagram (409) and returns multi-channel analytics', async () => {
    const campRes = await api(
      'POST',
      `/api/v1/owner/organizations/${orgId}/communication/campaigns/preview`,
      {
        token: ownerToken,
        body: {
          name: 'IG Promo Blast',
          channelAccountId: igChannelAccountId,
          category: 'PROMOTIONAL',
          customBodyText: '50% off today!',
          audienceFilter: { segment: 'ACTIVE_OPTED_IN_MEMBERS' },
        },
      },
    );
    expect([400, 409]).toContain(campRes.status);

    const analyticsRes = await api(
      'GET',
      `/api/v1/owner/organizations/${orgId}/communication/analytics`,
      { token: ownerToken },
    );
    expect(analyticsRes.status).toBe(200);
    expect(analyticsRes.body.channelBreakdown.instagram.total).toBeGreaterThanOrEqual(1);
    expect(typeof analyticsRes.body.adVsOrganic.adClicks7d).toBe('number');
  });

  it('lists external identities and enforces member isolation on non-owner routes', async () => {
    const idRes = await api(
      'GET',
      `/api/v1/owner/organizations/${orgId}/communication/identities`,
      { token: ownerToken },
    );
    expect(idRes.status).toBe(200);
    const list = Array.isArray(idRes.body) ? idRes.body : (idRes.body.identities ?? idRes.body.items ?? []);
    expect(list.length).toBeGreaterThanOrEqual(1);
    igIdentityId = list[0].id;
    expect(igIdentityId).toBeTruthy();

    const forbiddenRes = await api(
      'GET',
      `/api/v1/owner/organizations/${orgId}/communication/identities`,
      { token: memberToken },
    );
    expect(forbiddenRes.status).toBe(403);
  });

  it('consumes simulated OAuth state once and observes token expiry, renewal, and disconnect', async () => {
    const owner = await prisma.organization.findUniqueOrThrow({
      where: { id: orgId }, select: { ownerUserId: true },
    });
    const service = app.get(InstagramOAuthIdentityService);
    const state = await service.startOAuthAuthorization(orgId, owner.ownerUserId, { branchIds: [branchId] });
    const endpoint = `/owner/organizations/${orgId}/communication/instagram/oauth/callback`;
    expect((await api('POST', endpoint, {
      token: ownerToken, body: { state: state.state, code: 'qa-code-with-live-disabled' },
    })).status).toBe(403);

    const input = {
      state: state.state,
      simulatedProfile: {
        instagramAccountId: 'qa_' + crypto.randomUUID(),
        username: 'qa_oauth',
      },
    };
    const attempts = await Promise.allSettled([
      service.completeOAuthCallback(orgId, owner.ownerUserId, input),
      service.completeOAuthCallback(orgId, owner.ownerUserId, input),
    ]);
    expect(attempts.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    const accepted = attempts.find((result) => result.status === 'fulfilled');
    const rejected = attempts.find((result) => result.status === 'rejected');
    expect(rejected?.reason.getStatus()).toBe(409);
    const account = accepted?.value.channelAccount;
    expect(account?.connectionState).toBe('SIMULATED');
    expect(await prisma.channelBranchAssignment.count({
      where: { channelAccountId: account?.id, branchId, isDefault: true },
    })).toBe(1);

    const health = `/owner/organizations/${orgId}/communication/instagram/accounts/${account?.id}/health`;
    for (const [action, expected] of [
      ['EXPIRE_TOKEN', 'TOKEN_EXPIRED'], ['REFRESH_TOKEN', 'SIMULATED'], ['DISCONNECT', 'DISCONNECTED'],
    ]) {
      const response = await api('POST', health, { token: ownerToken, body: { action } });
      expect(response.status).toBe(201);
      expect(response.body.channelAccount.connectionState).toBe(expected);
    }
    const localAuthorization = await prisma.providerAccountAuthorization.findUnique({
      where: { channelAccountId: account?.id },
      select: { revokedAt: true, tokenEncrypted: true },
    });
    expect(localAuthorization?.revokedAt).toBeTruthy();
    expect(localAuthorization?.tokenEncrypted).toBeNull();
  });

  it('records one authentic deletion request, revokes the simulated authorization and preserves business records', async () => {
    const authorization = await prisma.providerAccountAuthorization.findUniqueOrThrow({
      where: { channelAccountId: igChannelAccountId },
    });
    const payload = Buffer.from(JSON.stringify({
      algorithm: 'HMAC-SHA256', issued_at: Math.floor(Date.now() / 1000),
      user_id: authorization.instagramAccountId,
    })).toString('base64url');
    const signature = crypto.createHmac('sha256', appSecret).update(payload).digest('base64url');
    const signedRequest = `${signature}.${payload}`;
    const request = { body: { signed_request: signedRequest } };
    const endpoint = '/webhooks/instagram/data-deletion';
    const journals = await prisma.journalEntry.count({ where: { organizationId: orgId } });
    const inbox = await prisma.businessConversation.count({ where: { organizationId: orgId } });

    expect((await api('POST', endpoint, { body: { signed_request: `bad.${payload}` } })).status).toBe(401);
    expect((await api('POST', endpoint, { body: { signed_request: `${signedRequest}.extra` } })).status).toBe(401);
    const responses = await Promise.all([api('POST', endpoint, request), api('POST', endpoint, request)]);
    expect(responses.map((result) => result.status)).toEqual([200, 200]);
    expect(responses[0].body).toEqual(responses[1].body);
    expect(responses[0].body.revokedAccounts).toBe(1);
    const statusUrl = new URL(responses[0].body.url);
    const status = await api('GET', statusUrl.pathname + statusUrl.search);
    expect(status).toMatchObject({ status: 200, body: { status: 'RECEIVED' } });
    const unknown = await api('GET', statusUrl.pathname + '?code=fgdel_' + '0'.repeat(32));
    expect(unknown.status).toBe(404);
    const requests = await prisma.dataDeletionRequest.findMany({
      where: { confirmationCode: responses[0].body.confirmation_code },
    });
    expect(requests).toHaveLength(1);
    expect(requests[0]).toMatchObject({ status: 'RECEIVED', completedAt: null });
    expect(await prisma.channelAccount.findUnique({ where: { id: igChannelAccountId } }))
      .toMatchObject({ connectionState: 'DISCONNECTED' });
    expect(await prisma.providerAccountAuthorization.findUnique({ where: { channelAccountId: igChannelAccountId } }))
      .toMatchObject({ permissionsHealth: 'REVOKED', tokenEncrypted: null, webhookSubscribed: false });
    expect(await prisma.journalEntry.count({ where: { organizationId: orgId } })).toBe(journals);
    expect(await prisma.businessConversation.count({ where: { organizationId: orgId } })).toBe(inbox);
  });
});
