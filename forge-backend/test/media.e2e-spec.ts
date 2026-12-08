import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { createHash, randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const sharp: typeof import('sharp').default = require('sharp');
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';

describe('Private media storage', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let base: string;
  let storage: string;
  let image: Buffer;
  const env = [
    'FORGE_MEDIA_STORAGE_DIR', 'FORGE_MEDIA_ENABLE_CLOUDINARY',
    'FORGE_MEDIA_CATALOG_PUBLISHER_USER_ID', 'FORGE_MEDIA_CATALOG_APPROVALS',
    'ENABLE_PHASE2_WORKSPACES', 'ENABLE_OWNER_CONSOLE',
  ];
  const saved = new Map(env.map((key) => [key, process.env[key]]));

  function call(path: string, options: RequestInit & { token?: string } = {}) {
    const { token, headers, ...init } = options;
    return fetch(base + path, {
      ...init, headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers },
    });
  }

  function post(path: string, body: object, token?: string) {
    return call(path, { method: 'POST', token, body: JSON.stringify(body),
      headers: { 'Content-Type': 'application/json' } });
  }

  async function account(role = 'CLIENT') {
    const email = `${randomUUID()}@forge.local`;
    const password = 'Media-e2e-4201';
    const signup = await post('/auth/register', { name: 'Media test', email, password });
    expect(signup.status).toBe(201);
    const id = (await signup.json()).user.id as string;
    if (role !== 'CLIENT') await prisma.user.update({ where: { id }, data: { role } });
    const login = await post('/auth/login', { identifier: email, password });
    return { id, token: (await login.json()).accessToken as string };
  }

  function specification(bytes: Buffer, purpose: string) {
    return { bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex'), purpose };
  }

  async function upload(token: string, intent: { asset: { id: string }; uploadToken: string }, bytes: Buffer) {
    const form = new FormData();
    form.append('file', new Blob([new Uint8Array(bytes)], { type: 'application/octet-stream' }), 'asset.bin');
    return call(`/media/uploads/${intent.asset.id}/complete`, {
      method: 'POST', token, body: form, headers: { 'X-Forge-Media-Upload': intent.uploadToken },
    });
  }

  beforeAll(async () => {
    expect(new URL(process.env.DATABASE_URL || '').pathname).toBe('/forge_test');
    storage = await fs.mkdtemp(join(tmpdir(), 'forge-test-media-'));
    Object.assign(process.env, {
      FORGE_MEDIA_STORAGE_DIR: storage, FORGE_MEDIA_ENABLE_CLOUDINARY: 'false',
      ENABLE_PHASE2_WORKSPACES: 'true', ENABLE_OWNER_CONSOLE: 'true',
    });
    image = await sharp({
      create: { width: 4, height: 4, channels: 3, background: '#222222' },
    }).png().toBuffer();
    const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = module.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({
      whitelist: true, forbidNonWhitelisted: true, transform: true,
    }));
    await app.listen(0);
    base = await app.getUrl();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    await app?.close();
    if (storage) await fs.rm(storage, { recursive: true, force: true });
    for (const [key, value] of saved) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  it('validates files, deduplicates concurrent uploads and keeps avatars private', async () => {
    const member = await account();
    const outsider = await account();
    const spec = specification(image, 'AVATAR');
    expect((await post('/media/uploads', spec)).status).toBe(401);
    const reservations = await Promise.all([
      post('/media/uploads', spec, member.token),
      post('/media/uploads', spec, member.token),
    ]);
    const [intent, repeated] = await Promise.all(reservations.map((response) => response.json()));
    expect(intent.asset.id).toBe(repeated.asset.id);
    expect((await upload(outsider.token, intent, image)).status).toBe(401);
    expect((await upload(member.token, intent, Buffer.from('invalid'))).status).toBe(422);
    const finished = await upload(member.token, intent, image);
    expect(finished.status).toBe(201);
    expect((await finished.json()).mimeType).toBe('image/png');
    expect((await upload(member.token, repeated, image)).status).toBe(201);
    const ready = await post('/media/uploads', spec, member.token);
    expect(await ready.json()).toMatchObject({ asset: { id: intent.asset.id }, uploadToken: null });
    const path = `/media/${intent.asset.id}/content`;
    expect((await call(path, { token: outsider.token })).status).toBe(404);
    const content = await call(path, { token: member.token, headers: { Range: 'bytes=0-7' } });
    expect(content.status).toBe(206);
    expect(Buffer.from(await content.arrayBuffer())).toEqual(image.subarray(0, 8));

    const fake = Buffer.concat([image.subarray(0, 8), Buffer.from('fake PNG')]);
    const invalid = await post('/media/uploads', specification(fake, 'AVATAR'), member.token);
    expect((await upload(member.token, await invalid.json(), fake)).status).toBe(422);
    expect((await call(`/media/${intent.asset.id}`, { method: 'DELETE', token: outsider.token })).status).toBe(404);
    expect((await call(`/media/${intent.asset.id}`, { method: 'DELETE', token: member.token })).status).toBe(204);
    expect((await call(path, { token: member.token })).status).toBe(404);
  }, 15_000);

  it('rechecks the coaching relationship and keeps cloud-disabled catalog assets local', async () => {
    const member = await account();
    const trainer = await account('TRAINER');
    const publisher = await account('OWNER');
    const gym = await prisma.gym.create({ data: { name: 'Media QA', inviteCode: randomUUID() } });
    const membership = await prisma.gymMembership.create({
      data: { userId: member.id, gymId: gym.id, trainerId: trainer.id },
    });
    const reservation = await post('/media/uploads', {
      ...specification(image, 'COACHING_ATTACHMENT'), gymId: gym.id, peerId: trainer.id,
    }, member.token);
    const intent = await reservation.json();
    expect((await upload(member.token, intent, image)).status).toBe(201);
    const content = `/media/${intent.asset.id}/content`;
    expect((await call(content, { token: trainer.token })).status).toBe(200);
    expect((await call(content, { token: publisher.token })).status).toBe(404);
    await prisma.gymMembership.update({ where: { id: membership.id }, data: { expiresAt: new Date(0) } });
    expect((await call(content, { token: trainer.token })).status).toBe(404);

    process.env.FORGE_MEDIA_CATALOG_PUBLISHER_USER_ID = publisher.id;
    const usage = await call('/media/catalog/usage', { token: publisher.token });
    expect(await usage.json()).toMatchObject({ assets: 0, bytes: 0, maxAssets: 25 });
    expect((await call('/media/catalog/usage', { token: member.token })).status).toBe(403);
    const publicSpec = { ...specification(image, 'CATALOG'), category: 'exercises' };
    expect((await post('/media/uploads', publicSpec, publisher.token)).status).toBe(403);
    process.env.FORGE_MEDIA_CATALOG_APPROVALS = JSON.stringify([{
      ...publicSpec, source: 'Workstream A fixture', usageAuthorization: 'Isolated QA', intendedScreen: 'Exercises',
    }]);
    const staged = await post('/media/uploads', publicSpec, publisher.token);
    const approved = await staged.json();
    expect((await upload(publisher.token, approved, image)).status).toBe(201);
    expect((await post(`/media/${approved.asset.id}/publish`, {}, publisher.token)).status).toBe(503);
    expect((await call(`/media/${approved.asset.id}/content`, { token: publisher.token })).status).toBe(200);
    expect((await call(`/media/${approved.asset.id}/content`, { token: member.token })).status).toBe(404);
  });
});
