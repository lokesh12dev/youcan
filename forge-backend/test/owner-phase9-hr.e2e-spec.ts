import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';

describe('Owner Phase 9 staff foundation', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let baseUrl: string;

  beforeAll(async () => {
    process.env.ENABLE_PHASE2_WORKSPACES = 'true';
    process.env.ENABLE_OWNER_CONSOLE = 'true';
    const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = module.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ transform: true, whitelist: true, forbidNonWhitelisted: true }));
    await app.listen(0, '127.0.0.1');
    baseUrl = await app.getUrl();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    await app?.close();
  });

  async function api(path: string, token?: string, body?: object) {
    const response = await fetch(baseUrl + path, {
      method: body ? 'POST' : 'GET',
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    return { status: response.status, body: await response.json() };
  }

  async function account(role: 'OWNER' | 'CLIENT' | 'TRAINER') {
    const email = `${randomUUID()}@forge.local`;
    const password = 'FORGE-staff-test-29';
    const registered = await api('/auth/register', undefined, { email, password, name: 'Staff QA' });
    expect(registered.status).toBe(201);
    const id: string = registered.body.user.id;
    await prisma.user.update({ where: { id }, data: { role } });
    const login = await api('/auth/login', undefined, { identifier: email, password });
    expect(login.status).toBe(201);
    return { id, token: login.body.accessToken as string };
  }

  it('scopes staff records and posts one immutable payroll accrual and payslip for the approved revision', async () => {
    const owner = await account('OWNER');
    const manager = await account('CLIENT');
    const trainer = await account('TRAINER');
    const outside = await account('OWNER');
    const created = await api('/owner/organizations', owner.token, { name: 'Staff test', baseCurrency: 'INR' });
    expect(created.status).toBe(201);
    const orgId = created.body.organization.id;
    const branchId = created.body.branch.id;
    const branch = await prisma.branch.findUniqueOrThrow({ where: { id: branchId } });
    const other = await prisma.branch.create({
      data: { organizationId: orgId, legalEntityId: branch.legalEntityId, code: 'STAFF02', name: 'Receiving branch' },
    });
    await prisma.orgMembership.createMany({ data: [
      { organizationId: orgId, userId: manager.id, role: 'HR_MANAGER', scopeMode: 'SELECTED_BRANCHES' },
      { organizationId: orgId, userId: trainer.id, role: 'TRAINER', scopeMode: 'ALL_BRANCHES' },
    ] });
    const membership = await prisma.orgMembership.findFirstOrThrow({ where: { organizationId: orgId, userId: manager.id } });
    await prisma.orgMembership.update({
      where: { id: membership.id }, data: { branchScopes: { create: { branchId } } },
    });

    const path = `/owner/organizations/${orgId}/branches/${branchId}/hr/employees`;
    expect((await api(path, trainer.token)).status).toBe(403);
    expect((await api(path, outside.token)).status).toBe(403);
    expect((await api(path.replace(branchId, other.id), manager.token)).status).toBe(403);
    const employee = {
      code: ' st-01 ', fullName: 'Synthetic Staff', jobTitle: 'Coach', hiredOn: '2026-01-12',
    };
    const record = await api(path, manager.token, employee);
    expect(record.status).toBe(201);
    expect(record.body).toMatchObject({ code: 'ST-01', fullName: employee.fullName });
    expect((await api(path, manager.token, employee)).status).toBe(409);

    const shiftPath = `${path}/${record.body.id}/shifts`;
    const shift = {
      idempotencyKey: 'qa-staff-shift-01',
      startsAt: '2026-01-12T02:00:00+05:30', endsAt: '2026-01-12T10:00:00+05:30',
    };
    const concurrent = await Promise.all([api(shiftPath, manager.token, shift), api(shiftPath, manager.token, shift)]);
    expect(concurrent.map((row) => row.status)).toEqual([201, 201]);
    expect(concurrent[0].body).toEqual(concurrent[1].body);
    expect(concurrent[0].body.startsAt).toBe('2026-01-11T20:30:00.000Z');
    const competing = await api(shiftPath, manager.token, { ...shift, idempotencyKey: 'qa-staff-overlap' });
    expect(competing.status).toBe(409);

    const attendancePath = `${shiftPath}/${concurrent[0].body.id}/attendance`;
    const punch = { absent: false, checkedInAt: shift.startsAt, checkedOutAt: shift.endsAt };
    expect((await api(attendancePath, trainer.token, punch)).status).toBe(403);
    expect((await api(attendancePath, manager.token, { absent: true, checkedInAt: shift.startsAt })).status).toBe(400);
    const attendance = await api(attendancePath, manager.token, punch);
    expect(attendance.status).toBe(201);
    expect((await api(attendancePath, manager.token, punch)).body.id).toBe(attendance.body.id);
    expect((await api(attendancePath, manager.token, { absent: true })).status).toBe(409);
    expect((await api(shiftPath, manager.token)).body.items[0].attendance.id).toBe(attendance.body.id);

    const organizationPath = `/owner/organizations/${orgId}`;
    const payrollPath = `${organizationPath}/branches/${branchId}/hr/payroll`;
    const initialized = await api(`${organizationPath}/accounting/initialize`, owner.token, { legalEntityId: branch.legalEntityId });
    expect(initialized.status).toBe(201);
    const period = await prisma.fiscalPeriod.findFirstOrThrow({
      where: { legalEntityId: branch.legalEntityId }, orderBy: { startDate: 'asc' },
    });
    const month = period.startDate.toISOString().slice(0, 7);
    const salary = {
      month, lines: [{ employeeId: record.body.id, grossMinor: '100000', withholdingMinor: '5000' }],
    };
    expect((await api(payrollPath, trainer.token)).status).toBe(403);
    expect((await api(payrollPath, outside.token, salary)).status).toBe(403);
    const draft = await api(payrollPath, manager.token, salary);
    expect(draft.status).toBe(201);
    expect(draft.body).toMatchObject({ status: 'DRAFT', revision: 1, netMinor: '95000' });
    const draftPath = `${payrollPath}/${draft.body.id}`;
    expect((await api(`${draftPath}/payslips/${record.body.id}`, manager.token)).status).toBe(404);
    const changed = { ...salary, lines: [{ ...salary.lines[0], grossMinor: '110000' }] };
    expect((await api(payrollPath, manager.token, changed)).status).toBe(409);
    const revised = await api(payrollPath, manager.token, { ...changed, expectedRevision: 1 });
    expect(revised.body).toMatchObject({ id: draft.body.id, revision: 2, netMinor: '105000' });

    expect((await api(`${draftPath}/approve`, manager.token, { expectedRevision: 2 })).status).toBe(403);
    expect((await api(`${draftPath}/approve`, owner.token, { expectedRevision: 1 })).status).toBe(409);
    await prisma.fiscalPeriod.update({ where: { id: period.id }, data: { status: 'LOCKED' } });
    expect((await api(`${draftPath}/approve`, owner.token, { expectedRevision: 2 })).status).toBe(403);
    await prisma.fiscalPeriod.update({ where: { id: period.id }, data: { status: 'OPEN' } });
    const approvals = await Promise.all([
      api(`${draftPath}/approve`, owner.token, { expectedRevision: 2 }),
      api(`${draftPath}/approve`, owner.token, { expectedRevision: 2 }),
    ]);
    expect(approvals.map((response) => response.status)).toEqual([201, 201]);
    expect(approvals[0].body).toEqual(approvals[1].body);
    const posted = approvals[0].body;
    expect(posted).toMatchObject({ status: 'POSTED', journalId: expect.any(String) });
    expect((await api(payrollPath, manager.token, { ...salary, expectedRevision: 2 })).status).toBe(409);
    expect(await prisma.journalLine.findMany({
      where: { journalEntryId: posted.journalId }, include: { account: { select: { code: true } } },
    })).toEqual(expect.arrayContaining([
      expect.objectContaining({ debitPaise: 110000n, account: { code: '6030' } }),
      expect.objectContaining({ creditPaise: 5000n, account: { code: '2240' } }),
      expect.objectContaining({ creditPaise: 105000n, account: { code: '2310' } }),
    ]));
    await expect(prisma.payrollLine.deleteMany({ where: { runId: posted.id } })).rejects.toThrow('Posted payroll lines are immutable');
    const slip = await fetch(`${baseUrl}${draftPath}/payslips/${record.body.id}`, {
      headers: { Authorization: `Bearer ${manager.token}` },
    });
    expect(slip.status).toBe(200);
    expect(slip.headers.get('content-type')).toContain('application/pdf');
    expect(slip.headers.get('cache-control')).toBe('no-store');
    expect(Buffer.from(await slip.arrayBuffer()).subarray(0, 5).toString()).toBe('%PDF-');
  });
});
