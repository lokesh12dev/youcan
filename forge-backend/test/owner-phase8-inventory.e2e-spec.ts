import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';

describe('Owner inventory setup', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let baseUrl: string;

  async function api(path: string, token?: string, body?: object) {
    const response = await fetch(`${baseUrl}${path}`, {
      method: body ? 'POST' : 'GET',
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    return { status: response.status, body: await response.json() };
  }

  async function account(role: 'CLIENT' | 'OWNER') {
    const identifier = `${randomUUID()}@forge.local`;
    const password = 'Inventory-e2e-4201';
    const registration = await api('/auth/register', undefined, {
      email: identifier, name: 'Inventory test', password,
    });
    expect(registration.status).toBe(201);
    const id: string = registration.body.user.id;
    if (role === 'OWNER') {
      await prisma.user.update({ where: { id }, data: { role } });
    }
    const login = await api('/auth/login', undefined, { identifier, password });
    expect([200, 201]).toContain(login.status);
    return { id, token: login.body.accessToken as string };
  }

  async function organization(token: string) {
    const response = await api('/owner/organizations', token, {
      name: `Inventory ${randomUUID()}`, baseCurrency: 'INR',
    });
    expect(response.status).toBe(201);
    return {
      id: response.body.organization.id as string,
      branchId: response.body.branch.id as string,
    };
  }

  beforeAll(async () => {
    expect(new URL(process.env.DATABASE_URL || '').pathname).toBe('/forge_test');
    process.env.ENABLE_PHASE2_WORKSPACES = 'true';
    process.env.ENABLE_OWNER_CONSOLE = 'true';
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

  it('normalizes catalog codes, rejects duplicates and enforces tenant and branch scope', async () => {
    const owner = await account('OWNER');
    const outsideOwner = await account('OWNER');
    const member = await account('CLIENT');
    const manager = await account('CLIENT');
    const org = await organization(owner.token);
    const outsideOrg = await organization(outsideOwner.token);
    await prisma.orgMembership.create({
      data: {
        organizationId: org.id,
        userId: manager.id,
        role: 'INVENTORY_MANAGER',
        scopeMode: 'SELECTED_BRANCHES',
        branchScopes: { create: { branchId: org.branchId } },
      },
    });

    const base = `/owner/organizations/${org.id}`;
    const products = `${base}/inventory/products`;
    expect((await api(products)).status).toBe(401);
    expect((await api(products, member.token)).status).toBe(403);
    const product = { sku: ' band-01 ', name: ' Resistance band ', unit: 'unit' };
    expect((await api(products, manager.token, product)).status).toBe(403);
    const added = await api(products, owner.token, product);
    expect(added.status).toBe(201);
    expect(added.body).toMatchObject({ sku: 'BAND-01', name: 'Resistance band', organizationId: org.id });
    expect((await api(products, owner.token, product)).status).toBe(409);
    expect((await api(products, owner.token, { ...product, sku: ' ' })).status).toBe(400);
    expect((await api(products, owner.token, { ...product, sku: 'BAND-02' })).status).toBe(201);
    const first = await api(`${products}?limit=1`, manager.token);
    expect(first.body.nextCursor).toBe('BAND-01');
    const second = await api(`${products}?limit=1&after=BAND-01`, manager.token);
    expect(second.body.items.map((item: { sku: string }) => item.sku)).toEqual(['BAND-02']);
    expect(second.body.nextCursor).toBeNull();
    expect((await api(products, outsideOwner.token)).status).toBe(403);

    const warehouses = `${base}/branches/${org.branchId}/inventory/warehouses`;
    const warehouse = { code: ' front ', name: 'Front store' };
    const created = await api(warehouses, manager.token, warehouse);
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({ code: 'FRONT', branchId: org.branchId });
    expect((await api(warehouses, manager.token, warehouse)).status).toBe(409);
    expect((await api(`${base}/branches/${outsideOrg.branchId}/inventory/warehouses`, owner.token)).status).toBe(403);
    const legitimateBranch = await prisma.branch.findUniqueOrThrow({ where: { id: org.branchId } });
    const other = await prisma.branch.create({
      data: {
        organizationId: org.id, legalEntityId: legitimateBranch.legalEntityId,
        code: 'SECOND', name: 'Second branch',
      },
    });
    expect((await api(`${base}/branches/${other.id}/inventory/warehouses`, manager.token, warehouse)).status).toBe(403);
    expect((await api(warehouses, manager.token)).body.items).toHaveLength(1);
    expect(await prisma.ownerAuditLog.count({
      where: {
        organizationId: org.id,
        resourceId: created.body.id,
        actorUserId: manager.id,
        action: 'INVENTORY_WAREHOUSE_CREATED',
      },
    })).toBe(1);
  });
});
