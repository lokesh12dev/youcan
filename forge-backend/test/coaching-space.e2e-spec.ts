import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';

describe('Private coaching workspace', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let baseUrl: string;

  async function request(
    path: string,
    token?: string,
    body?: object,
    method?: 'GET' | 'POST' | 'PATCH' | 'DELETE' | 'PUT',
  ) {
    const response = await fetch(`${baseUrl}${path}`, {
      method: method ?? (body ? 'POST' : 'GET'),
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    return { status: response.status, body: await response.json() };
  }

  async function createAccount(role: 'CLIENT' | 'TRAINER') {
    const identifier = `${randomUUID()}@forge.local`;
    const password = 'E2e-test-password-01';
    const registered = await request('/auth/register', undefined, {
      email: identifier, name: `Test ${role}`, password,
    });
    expect(registered.status).toBe(201);
    const id: string = registered.body.user.id;
    if (role === 'TRAINER') {
      await prisma.user.update({ where: { id }, data: { role } });
    }
    const login = await request('/auth/login', undefined, { identifier, password });
    expect([200, 201]).toContain(login.status);
    return { id, token: login.body.accessToken as string };
  }

  beforeAll(async () => {
    expect(new URL(process.env.DATABASE_URL || '').pathname).toBe('/forge_test');
    process.env.ENABLE_PHASE2_WORKSPACES = 'true';
    const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = module.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({
      whitelist: true, forbidNonWhitelisted: true, transform: true,
    }));
    await app.listen(0);
    baseUrl = await app.getUrl();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    await app?.close();
  });

  it('allows only active participants in the same gym to share messages and coaching cards', async () => {
    const trainer = await createAccount('TRAINER');
    const member = await createAccount('CLIENT');
    const independent = await createAccount('CLIENT');
    const gym = await prisma.gym.create({
      data: { name: 'Coaching regression', inviteCode: randomUUID() },
    });
    const otherGym = await prisma.gym.create({
      data: { name: 'Other coaching gym', inviteCode: randomUUID() },
    });
    const membership = await prisma.gymMembership.create({
      data: { gymId: gym.id, userId: member.id, trainerId: trainer.id },
    });

    expect((await request('/space/trainer/roster')).status).toBe(401);
    expect((await request('/space/trainer/roster', member.token)).status).toBe(403);
    expect((await request('/space/trainer/roster', trainer.token)).body).toEqual([
      expect.objectContaining({ clientId: member.id, gymId: gym.id }),
    ]);
    expect((await request('/space/member/coaches', member.token)).body).toEqual([
      expect.objectContaining({ trainerId: trainer.id, gymId: gym.id }),
    ]);

    const path = `/space/messages?peerId=${trainer.id}&gymId=${gym.id}`;
    expect((await request(path, independent.token)).status).toBe(403);
    expect((await request('/space/messages', independent.token, {
      receiverId: trainer.id, gymId: gym.id, body: 'Coaching message',
    })).status).toBe(403);
    const card = { clientId: member.id, cardType: 'WORKOUT_CARD', title: 'Tempo', summary: 'Three sets' };
    expect((await request('/space/trainer/allocate', trainer.token, {
      ...card, gymId: otherGym.id,
    })).status).toBe(403);
    const allocated = await request('/space/trainer/allocate', trainer.token, {
      ...card, gymId: gym.id,
    });
    expect(allocated.status).toBe(201);
    expect((await request(path, member.token)).body).toEqual([
      expect.objectContaining({ id: allocated.body.id, gymId: gym.id, body: 'Three sets' }),
    ]);
    const readPath = `/space/messages/${allocated.body.id}/read`;
    expect((await request(readPath, independent.token, {})).status).toBe(404);
    const read = await request(readPath, member.token, {});
    expect(read.status).toBe(201);
    expect((await request(readPath, member.token, {})).body.readAt).toBe(read.body.readAt);

    // Reactions, quoted replies, attachments & in-thread search
    const react1 = await request(`/space/messages/${allocated.body.id}/react`, member.token, { emoji: '🔥' });
    expect(react1.status).toBe(201);
    expect(react1.body.reactionsJson).toContain('🔥');
    expect((await request(`/space/messages/${allocated.body.id}/react`, independent.token, { emoji: '🔥' })).status).toBe(404);

    const quoted = await request('/space/messages', member.token, {
      receiverId: trainer.id,
      gymId: gym.id,
      type: 'TEXT',
      body: 'Starting tempo sets tonight',
      replyToMessageId: allocated.body.id,
    });
    expect(quoted.status).toBe(201);
    expect(quoted.body.replyToMessageId).toBe(allocated.body.id);

    const pdfBytes = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n');
    const docUp = await request('/space/attachments', trainer.token, {
      receiverId: member.id,
      gymId: gym.id,
      kind: 'DOCUMENT',
      filename: 'deload-protocol.pdf',
      mimeType: 'application/pdf',
      contentBase64: pdfBytes.toString('base64'),
      caption: 'Week 4 Deload Plan',
    });
    expect(docUp.status).toBe(201);
    expect(docUp.body.message.type).toBe('DOCUMENT');

    const voiceUp = await request('/space/attachments', trainer.token, {
      receiverId: member.id,
      gymId: gym.id,
      kind: 'VOICE_NOTE',
      filename: 'coach-cue.m4a',
      mimeType: 'audio/m4a',
      contentBase64: Buffer.from('M4A_AUDIO_SAMPLE_FRAME_BYTES').toString('base64'),
      durationSec: 12,
    });
    expect(voiceUp.status).toBe(201);
    expect(voiceUp.body.message.type).toBe('VOICE_NOTE');

    const dlDocRes = await fetch(`${baseUrl}/space/attachments/${docUp.body.attachment.id}`, {
      headers: { Authorization: `Bearer ${member.token}` },
    });
    expect(dlDocRes.status).toBe(200);
    expect(dlDocRes.headers.get('content-type')).toContain('application/pdf');

    const dlVoiceRange = await fetch(`${baseUrl}/space/attachments/${voiceUp.body.attachment.id}`, {
      headers: { Authorization: `Bearer ${member.token}`, Range: 'bytes=0-7' },
    });
    expect(dlVoiceRange.status).toBe(206);

    const dlOutsider = await fetch(`${baseUrl}/space/attachments/${docUp.body.attachment.id}`, {
      headers: { Authorization: `Bearer ${independent.token}` },
    });
    expect(dlOutsider.status).toBe(404);

    const searchHits = await request(`${path}&search=Deload`, member.token);
    expect(searchHits.status).toBe(200);
    expect(searchHits.body.length).toBeGreaterThanOrEqual(1);
    expect(searchHits.body.every((m: { body: string }) => m.body.includes('Deload'))).toBe(true);

    // Cursor pagination (`limit` & `before`)
    const pageLatest = await request(`${path}&limit=2`, member.token);
    expect(pageLatest.status).toBe(200);
    expect(pageLatest.body.length).toBe(2);
    const oldestInLatest = pageLatest.body[0].createdAt as string;
    const pageEarlier = await request(
      `${path}&limit=2&before=${encodeURIComponent(oldestInLatest)}`,
      member.token,
    );
    expect(pageEarlier.status).toBe(200);
    expect(pageEarlier.body.length).toBeGreaterThanOrEqual(1);
    expect(
      pageEarlier.body.every(
        (m: { createdAt: string }) => new Date(m.createdAt).getTime() < new Date(oldestInLatest).getTime(),
      ),
    ).toBe(true);

    // Private TrainerClientNote isolation & CRUD
    const otherTrainer = await createAccount('TRAINER');
    expect(
      (await request(`/space/trainer/clients/${member.id}/notes`, member.token)).status,
    ).toBe(403);
    expect(
      (
        await request(`/space/trainer/clients/${member.id}/notes`, member.token, {
          body: 'Should fail',
        })
      ).status,
    ).toBe(403);
    expect(
      (await request(`/space/trainer/clients/${member.id}/notes`, otherTrainer.token)).status,
    ).toBe(403);

    const createdNote = await request(
      `/space/trainer/clients/${member.id}/notes`,
      trainer.token,
      {
        title: 'Knee cue',
        body: 'Watch depth on split squats; add 2s tempo pause.',
        category: 'INJURY',
      },
    );
    expect(createdNote.status).toBe(201);
    expect(createdNote.body.trainerId).toBe(trainer.id);

    const noteList = await request(
      `/space/trainer/clients/${member.id}/notes`,
      trainer.token,
    );
    expect(noteList.status).toBe(200);
    expect(noteList.body).toEqual([
      expect.objectContaining({ id: createdNote.body.id, category: 'INJURY' }),
    ]);

    expect(
      (
        await request(
          `/space/trainer/clients/${member.id}/notes/${createdNote.body.id}`,
          otherTrainer.token,
          undefined,
          'DELETE',
        )
      ).status,
    ).toBe(403);

    // Client Check-In -> Trainer Dashboard & Review flow
    const checkInRes = await request('/space/member/check-ins', member.token, {
      trainerId: trainer.id,
      gymId: gym.id,
      weightKg: 71.4,
      adherenceScore: 9,
      energyScore: 8,
      sleepHours: 7.5,
      notes: 'Hit all 4 sessions this week.',
    });
    expect(checkInRes.status).toBe(201);
    expect(checkInRes.body.checkIn.status).toBe('PENDING');

    const dashboardRes = await request('/space/trainer/dashboard', trainer.token);
    expect(dashboardRes.status).toBe(200);
    expect(dashboardRes.body.pendingCheckInsCount).toBeGreaterThanOrEqual(1);

    expect(
      (
        await request(
          `/space/trainer/check-ins/${checkInRes.body.checkIn.id}/review`,
          otherTrainer.token,
          { feedback: 'Hijack attempt' },
          'PATCH',
        )
      ).status,
    ).toBe(403);

    const reviewRes = await request(
      `/space/trainer/check-ins/${checkInRes.body.checkIn.id}/review`,
      trainer.token,
      { feedback: 'Great adherence! Keep protein steady at 145g.' },
      'PATCH',
    );
    expect(reviewRes.status).toBe(200);
    expect(reviewRes.body.checkIn.status).toBe('REVIEWED');

    const memberCheckIns = await request('/space/member/check-ins', member.token);
    expect(memberCheckIns.status).toBe(200);
    expect(memberCheckIns.body[0].trainerFeedback).toContain('Keep protein steady');

    // Program Templates + Program Assignment + Client 360 Overview
    const tplRes = await request('/space/trainer/program-templates', trainer.token, {
      name: 'Upper Hypertrophy Base',
      splitType: 'Upper / Lower',
      scheduledWeekdays: ['MON', 'THU'],
      notes: 'Focus on progressive overload',
      exercises: [
        { exerciseName: 'Barbell Bench Press', targetSets: 4, targetReps: 8, restSeconds: 120 },
      ],
    });
    expect(tplRes.status).toBe(201);
    const tplList = await request('/space/trainer/program-templates', trainer.token);
    expect(tplList.status).toBe(200);
    expect(tplList.body.length).toBeGreaterThanOrEqual(1);

    const delNote = await request(
      `/space/trainer/clients/${member.id}/notes/${createdNote.body.id}`,
      trainer.token,
      undefined,
      'DELETE',
    );
    expect(delNote.status).toBe(200);

    await prisma.gymMembership.update({
      where: { id: membership.id }, data: { expiresAt: new Date(0) },
    });
    expect((await request('/space/trainer/roster', trainer.token)).body).toEqual([]);
    expect((await request(path, member.token)).status).toBe(403);
    expect((await request(readPath, member.token, {})).status).toBe(403);
  });
});
