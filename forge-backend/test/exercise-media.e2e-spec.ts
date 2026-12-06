import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { createHash, randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const sharp: typeof import('sharp').default = require('sharp');
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';

describe('Forge Exercise Media & Video Streaming (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let baseUrl: string;
  let tempRoot: string;
  let token: string;
  let userId: string;
  let createdExerciseId: string;
  let createdBadExerciseId: string;

  const envKeys = [
    'FORGE_TRANSCODED_DIR',
    'FORGE_THUMBNAILS_DIR',
    'FORGE_EXERCISE_LIBRARY_BASE',
    'JWT_SECRET',
  ] as const;
  const savedEnv = new Map(envKeys.map((k) => [k, process.env[k]]));

  const testVideoPayload = Buffer.from(
    'FORGE-E2E-VIDEO-STREAM-TEST-PAYLOAD-0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ'.repeat(3),
  );
  let testThumbPayload: Buffer;
  const mediaId = `e2e_media_${randomUUID().replace(/-/g, '').slice(0, 12)}`;
  const traversalMediaId = `e2e_bad_${randomUUID().replace(/-/g, '').slice(0, 12)}`;
  const assetId = `E2E_${randomUUID().replace(/-/g, '').slice(0, 8)}`;
  const badAssetId = `E2E_BAD_${randomUUID().replace(/-/g, '').slice(0, 8)}`;

  beforeAll(async () => {
    expect(new URL(process.env.DATABASE_URL || '').pathname).toBe('/forge_test');

    tempRoot = await fs.mkdtemp(join(tmpdir(), 'forge-ex-media-e2e-'));
    const txDir = join(tempRoot, 'transcoded');
    const thumbDir = join(tempRoot, 'thumbnails');
    const libDir = join(tempRoot, 'library');
    await Promise.all([
      fs.mkdir(txDir, { recursive: true }),
      fs.mkdir(thumbDir, { recursive: true }),
      fs.mkdir(libDir, { recursive: true }),
    ]);

    await fs.writeFile(join(txDir, `${mediaId}.mp4`), testVideoPayload);
    testThumbPayload = await sharp({
      create: { width: 16, height: 16, channels: 3, background: '#9C2019' },
    })
      .jpeg()
      .toBuffer();
    await fs.writeFile(join(thumbDir, `${mediaId}.jpg`), testThumbPayload);

    process.env.FORGE_TRANSCODED_DIR = txDir;
    process.env.FORGE_THUMBNAILS_DIR = thumbDir;
    process.env.FORGE_EXERCISE_LIBRARY_BASE = libDir;
    process.env.JWT_SECRET =
      process.env.JWT_SECRET || 'exercise-media-e2e-jwt-secret-minimum-32-bytes';

    const moduleFixture = await Test.createTestingModule({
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
    const rawUrl = (await app.getUrl()).replace('[::1]', '127.0.0.1');
    baseUrl = `${rawUrl}/api/v1`;
    prisma = app.get(PrismaService);

    const email = `${randomUUID()}@forge.local`;
    const password = 'MediaStreamE2E-123!';
    const reg = await fetch(`${baseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Exercise Media Tester', email, password }),
    });
    expect(reg.status).toBe(201);
    const regJson = (await reg.json()) as { accessToken: string; user: { id: string } };
    token = regJson.accessToken;
    userId = regJson.user.id;

    const ex = await prisma.exercise.create({
      data: {
        assetId,
        canonicalSlug: `e2e-cable-fly-${assetId.toLowerCase()}`,
        name: 'E2E Cable Fly Press',
        aliasesJson: JSON.stringify(['Cable Chest Press']),
        section: '01 Chest',
        muscleSection: '01 Chest',
        primaryMuscles: 'Pectoralis Major',
        secondaryMusclesJson: JSON.stringify(['Anterior Deltoid', 'Triceps']),
        stabilizingMusclesJson: JSON.stringify(['Rectus Abdominis']),
        analysis: 'Controlled horizontal adduction under constant cable tension.',
        mediaType: 'Video',
        durationSeconds: 12.5,
        videoPath: `/api/v1/exercises/media/${mediaId}/stream`,
        thumbnailUrl: `/api/v1/exercises/media/${mediaId}/thumbnail`,
        equipment: 'Cable',
        difficulty: 'Intermediate',
        category: 'Isolation',
        movementPattern: 'Push',
        instructionsJson: JSON.stringify(['Set cables to chest height', 'Press forward cleanly']),
        commonMistakesJson: JSON.stringify(['Flaring elbows past 90 degrees']),
        correctiveCuesJson: JSON.stringify(['Keep scapulae depressed']),
        mediaAssets: {
          create: {
            mediaId,
            originalFilename: `${mediaId}.mp4`,
            sha256: createHash('sha256').update(testVideoPayload).digest('hex'),
            mediaType: 'Video',
            variation: 'Standard',
            cameraAngle: 'Front',
            mimeType: 'video/mp4',
            bytes: testVideoPayload.length,
            thumbnailKey: `${mediaId}.jpg`,
            playbackKey: `transcoded/${mediaId}.mp4`,
            storageProvider: 'LOCAL_LIBRARY',
            classificationConfidence: 0.99,
            reviewStatus: 'APPROVED',
            playbackStatus: 'VERIFIED',
            isPrimary: true,
            sortOrder: 0,
          },
        },
      },
    });
    createdExerciseId = ex.id;

    const badEx = await prisma.exercise.create({
      data: {
        assetId: badAssetId,
        canonicalSlug: `e2e-bad-${badAssetId.toLowerCase()}`,
        name: 'E2E Traversal Guard',
        section: '01 Chest',
        muscleSection: '01 Chest',
        primaryMuscles: 'Chest',
        mediaType: 'Video',
        mediaAssets: {
          create: {
            mediaId: traversalMediaId,
            originalFilename: 'passwd',
            sha256: createHash('sha256').update('bad').digest('hex'),
            mediaType: 'Video',
            variation: 'Standard',
            cameraAngle: 'Front',
            mimeType: 'video/mp4',
            bytes: 10,
            playbackKey: '../../../etc/passwd',
            storageProvider: 'LOCAL_LIBRARY',
            classificationConfidence: 0.5,
            reviewStatus: 'APPROVED',
            playbackStatus: 'VERIFIED',
            isPrimary: true,
          },
        },
      },
    });
    createdBadExerciseId = badEx.id;
  });

  afterAll(async () => {
    if (prisma) {
      await prisma.exerciseMediaAsset.deleteMany({
        where: { mediaId: { in: [mediaId, traversalMediaId] } },
      });
      await prisma.exercise.deleteMany({
        where: { id: { in: [createdExerciseId, createdBadExerciseId].filter(Boolean) } },
      });
      if (userId) {
        await prisma.user.deleteMany({ where: { id: userId } });
      }
    }
    await app?.close();
    if (tempRoot) {
      await fs.rm(tempRoot, { recursive: true, force: true });
    }
    for (const key of envKeys) {
      const val = savedEnv.get(key);
      if (val === undefined) delete process.env[key];
      else process.env[key] = val;
    }
  });

  it('requires authentication for catalog listing, streaming, and thumbnails', async () => {
    expect((await fetch(`${baseUrl}/exercises`)).status).toBe(401);
    expect((await fetch(`${baseUrl}/exercises/media/${mediaId}/stream`)).status).toBe(401);
    expect((await fetch(`${baseUrl}/exercises/media/${mediaId}/thumbnail`)).status).toBe(401);
  });

  it('filters exercises case-insensitively with contains and includes approved media assets', async () => {
    const res = await fetch(
      `${baseUrl}/exercises?section=chest&hasVideo=true&includeMedia=true&q=E2E%20Cable`,
      { headers: { Authorization: `Bearer ${token}` } },
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as Array<{
      id: string;
      name: string;
      section: string;
      mediaAssets: Array<{ mediaId: string; cameraAngle: string }>;
    }>;
    expect(Array.isArray(body)).toBe(true);
    const match = body.find((item) => item.id === createdExerciseId);
    expect(match).toBeDefined();
    expect(match?.name).toBe('E2E Cable Fly Press');
    expect(match?.mediaAssets[0]?.mediaId).toBe(mediaId);
    expect(match?.mediaAssets[0]?.cameraAngle).toBe('Front');

    const sectionsRes = await fetch(`${baseUrl}/exercises/sections`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(sectionsRes.status).toBe(200);
    const sections = (await sectionsRes.json()) as Array<{ section: string; count: number }>;
    expect(sections.some((s) => s.section === '01 Chest' && s.count >= 1)).toBe(true);
  });

  it('streams full MP4 (200), supports HTTP Range partial requests (206), serves JPEG thumbnails (200), and blocks traversal/missing media', async () => {
    const fullStream = await fetch(`${baseUrl}/exercises/media/${mediaId}/stream`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(fullStream.status).toBe(200);
    expect(fullStream.headers.get('accept-ranges')).toBe('bytes');
    const fullBytes = Buffer.from(await fullStream.arrayBuffer());
    expect(fullBytes.equals(testVideoPayload)).toBe(true);

    const partialStream = await fetch(`${baseUrl}/exercises/media/${mediaId}/stream`, {
      headers: {
        Authorization: `Bearer ${token}`,
        Range: 'bytes=0-63',
      },
    });
    expect(partialStream.status).toBe(206);
    expect(partialStream.headers.get('content-range')).toBe(
      `bytes 0-63/${testVideoPayload.length}`,
    );
    const partialBytes = Buffer.from(await partialStream.arrayBuffer());
    expect(partialBytes.length).toBe(64);
    expect(partialBytes.equals(testVideoPayload.subarray(0, 64))).toBe(true);

    const thumbRes = await fetch(`${baseUrl}/exercises/media/${mediaId}/thumbnail`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(thumbRes.status).toBe(200);
    expect(thumbRes.headers.get('content-type')).toContain('image/jpeg');
    const thumbBytes = Buffer.from(await thumbRes.arrayBuffer());
    expect(thumbBytes.equals(testThumbPayload)).toBe(true);

    const missingRes = await fetch(`${baseUrl}/exercises/media/does-not-exist/stream`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(missingRes.status).toBe(404);

    const traversalRes = await fetch(`${baseUrl}/exercises/media/${traversalMediaId}/stream`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect([400, 403, 404]).toContain(traversalRes.status);
  });
});
