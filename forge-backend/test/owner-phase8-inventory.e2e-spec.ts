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

  it('reconciles purchasing, returns, stock movements and retail COGS through the ledger', async () => {
    const owner = await account('OWNER');
    const manager = await account('CLIENT');
    const outsideOwner = await account('OWNER');
    const org = await organization(owner.token);
    const outside = await organization(outsideOwner.token);
    await prisma.orgMembership.create({
      data: {
        organizationId: org.id, userId: manager.id, role: 'INVENTORY_MANAGER',
        scopeMode: 'SELECTED_BRANCHES', branchScopes: { create: { branchId: org.branchId } },
      },
    });
    const base = `/owner/organizations/${org.id}`;
    const requests = `${base}/branches/${org.branchId}/purchasing/requests`;
    const products = `${base}/inventory/products`;
    const first = await api(products, owner.token, { sku: 'BAND', name: 'Band', unit: 'kg' });
    const second = await api(products, owner.token, { sku: 'CORD', name: 'Cord', unit: 'm' });
    const branch = await prisma.branch.findUniqueOrThrow({ where: { id: org.branchId } });
    const otherBranch = await prisma.branch.findUniqueOrThrow({ where: { id: outside.branchId } });
    const supplier = await prisma.supplierContact.create({
      data: { organizationId: org.id, legalEntityId: branch.legalEntityId, name: 'Supplier QA', category: 'GENERAL' },
    });
    const outsideSupplier = await prisma.supplierContact.create({
      data: {
        organizationId: outside.id, legalEntityId: otherBranch.legalEntityId, name: 'Outside QA', category: 'GENERAL',
      },
    });
    const journalsBefore = await prisma.journalEntry.count({ where: { organizationId: org.id } });
    const payablesBefore = await prisma.payableDocument.count({ where: { organizationId: org.id } });

    const body = {
      idempotencyKey: 'r-qa-012345',
      notes: 'Replenish stock',
      lines: [
        { productId: first.body.id, quantityMilli: 1500 },
        { productId: second.body.id, quantityMilli: 2500 },
      ],
    };
    const concurrency = await Promise.all([
      api(requests, manager.token, body), api(requests, manager.token, { ...body, lines: [...body.lines].reverse() }),
    ]);
    expect(concurrency.map((result) => result.status)).toEqual([201, 201]);
    const request = concurrency[0].body;
    expect(concurrency[1].body.id).toBe(request.id);
    expect(request).toMatchObject({ status: 'SUBMITTED', requestedById: manager.id });
    expect((await api(requests, manager.token, { ...body, notes: 'Changed' })).status).toBe(409);
    expect((await api(requests, manager.token, { ...body, lines: [body.lines[0], body.lines[0]] })).status).toBe(400);
    const path = `${requests}/${request.id}`;
    expect((await api(path, outsideOwner.token)).status).toBe(403);
    expect((await api(`${base}/branches/${outside.branchId}/purchasing/requests`, owner.token)).status).toBe(403);
    expect((await api(`${path}/decision`, manager.token, { status: 'APPROVED' })).status).toBe(403);
    expect((await api(`${path}/decision`, owner.token, { status: 'REJECTED' })).status).toBe(400);

    const order = {
      supplierId: supplier.id,
      lines: [
        { requestLineId: request.lines[0].id, unitPriceMinor: '101' },
        { requestLineId: request.lines[1].id, unitPriceMinor: '22' },
      ],
    };
    expect((await api(`${path}/order`, manager.token, order)).status).toBe(409);
    const approval = await api(`${path}/decision`, owner.token, { status: 'APPROVED' });
    expect(approval.body).toMatchObject({ status: 'APPROVED', decidedById: owner.id });
    expect((await api(`${path}/decision`, owner.token, { status: 'REJECTED', reason: 'Budget' })).status).toBe(409);
    expect((await api(`${path}/order`, manager.token, { ...order, supplierId: outsideSupplier.id })).status).toBe(400);
    expect((await api(`${path}/order`, manager.token, { ...order, lines: order.lines.slice(0, 1) })).status).toBe(400);
    const issued = await Promise.all([api(`${path}/order`, manager.token, order), api(`${path}/order`, manager.token, order)]);
    expect(issued.map((result) => result.status)).toEqual([201, 201]);
    expect(issued[0].body).toEqual(issued[1].body);
    expect(issued[0].body).toMatchObject({ currency: 'INR', totalMinor: '207', status: 'ORDERED', orderedById: manager.id });
    expect(await prisma.purchaseOrder.count({ where: { requestId: request.id } })).toBe(1);
    expect(await prisma.ownerAuditLog.count({
      where: { organizationId: org.id, action: 'PURCHASE_ORDER_ISSUED', resourceId: issued[0].body.id },
    })).toBe(1);
    const changed = { ...order, lines: [order.lines[0], { ...order.lines[1], unitPriceMinor: '23' }] };
    expect((await api(`${path}/order`, manager.token, changed)).status).toBe(409);
    expect((await api(`${requests}?status=ORDERED`, manager.token)).body.items).toHaveLength(1);
    expect(await prisma.journalEntry.count({ where: { organizationId: org.id } })).toBe(journalsBefore);
    expect(await prisma.payableDocument.count({ where: { organizationId: org.id } })).toBe(payablesBefore);

    const initialized = await api(`${base}/accounting/initialize`, owner.token, { legalEntityId: branch.legalEntityId });
    expect(initialized.status).toBe(201);
    const periods = await prisma.fiscalPeriod.findMany({
      where: { legalEntityId: branch.legalEntityId }, orderBy: { startDate: 'asc' }, take: 2,
    });
    expect(periods).toHaveLength(2);
    const openDate = periods[0].startDate.toISOString().slice(0, 10);
    const closedDate = periods[1].startDate.toISOString().slice(0, 10);
    await prisma.fiscalPeriod.update({ where: { id: periods[1].id }, data: { status: 'LOCKED' } });

    const warehousePath = `${base}/branches/${org.branchId}/inventory/warehouses`;
    const warehouse = await api(warehousePath, manager.token, { code: 'MAIN', name: 'Stockroom' });
    expect(warehouse.status).toBe(201);
    const externalWarehouse = await api(`/owner/organizations/${outside.id}/branches/${outside.branchId}/inventory/warehouses`,
      outsideOwner.token, { code: 'MAIN', name: 'Outside stockroom' });
    expect(externalWarehouse.status).toBe(201);

    const receiptPath = `${base}/branches/${org.branchId}/purchasing/orders/${issued[0].body.id}/receipts`;
    const orderLineId = issued[0].body.lines.find((line: { requestLineId: string }) => line.requestLineId === request.lines[0].id).id;
    const receipt = {
      idempotencyKey: 'qa-goods-first',
      receivedDate: openDate,
      warehouseId: warehouse.body.id,
      lines: [{ orderLineId, quantityMilli: 500 }],
    };
    expect((await api(receiptPath, manager.token, { ...receipt, warehouseId: externalWarehouse.body.id })).status).toBe(400);
    expect((await api(receiptPath, manager.token, { ...receipt, receivedDate: closedDate })).status).toBe(403);
    expect(await prisma.goodsReceipt.count({ where: { orderId: issued[0].body.id } })).toBe(0);
    const stocked = await Promise.all([api(receiptPath, manager.token, receipt), api(receiptPath, manager.token, receipt)]);
    expect(stocked.map((result) => result.status)).toEqual([201, 201]);
    expect(stocked[1].body).toEqual(stocked[0].body);
    expect(stocked[0].body).toMatchObject({ totalMinor: '51', warehouseId: warehouse.body.id });
    expect((await api(receiptPath, manager.token, { ...receipt, receivedDate: closedDate })).status).toBe(409);
    const remainder = {
      ...receipt, idempotencyKey: 'qa-goods-second', lines: [{ orderLineId, quantityMilli: 1000 }],
    };
    const competing = await Promise.all([
      api(receiptPath, manager.token, remainder),
      api(receiptPath, manager.token, { ...remainder, idempotencyKey: 'qa-goods-competing' }),
    ]);
    expect(competing.map((row) => row.status).sort()).toEqual([201, 409]);
    expect(competing.find((row) => row.status === 201)?.body.totalMinor).toBe('101');
    expect((await api(receiptPath, outsideOwner.token)).status).toBe(403);
    expect((await api(receiptPath, manager.token)).body.items).toHaveLength(2);

    const stock = await api(`${warehousePath}/${warehouse.body.id}/stock`, manager.token);
    expect(stock.body.items).toHaveLength(1);
    expect(stock.body.items[0]).toMatchObject({ productId: first.body.id, quantityMilli: '1500', stockValueMinor: '152' });
    const movements = await prisma.stockMovement.findMany({ where: { warehouseId: warehouse.body.id } });
    expect(movements.reduce((sum, movement) => sum + movement.valuationDeltaMinor, 0n)).toBe(152n);
    expect(movements).toHaveLength(2);
    const journals = await prisma.journalLine.groupBy({
      where: { journalEntry: { organizationId: org.id, sourceType: 'GOODS_RECEIPT', status: 'POSTED' } },
      by: ['accountId'],
      _sum: { debitPaise: true, creditPaise: true },
    });
    const accounts = await prisma.account.findMany({
      where: { legalEntityId: branch.legalEntityId, code: { in: ['1200', '2090'] } },
    });
    expect(journals.find((row) => row.accountId === accounts.find((a) => a.code === '1200')?.id)?._sum)
      .toEqual({ debitPaise: 152n, creditPaise: 0n });
    expect(journals.find((row) => row.accountId === accounts.find((a) => a.code === '2090')?.id)?._sum)
      .toEqual({ debitPaise: 0n, creditPaise: 152n });

    const billPath = receiptPath.replace(/receipts$/, 'bills');
    const receipts = (await api(receiptPath, manager.token)).body.items;
    const billLines = receipts.map((record: { lines: Array<{ id: string; quantityMilli: number; receivedCostMinor: string }> }) => ({
      receiptLineId: record.lines[0].id, quantityMilli: record.lines[0].quantityMilli,
      unitPriceMinor: '101', netMinor: record.lines[0].receivedCostMinor,
    }));
    const bill = {
      idempotencyKey: 'qa-bill-001',
      supplierInvoiceNumber: 'QA-Invoice-01',
      invoiceDate: openDate, dueDate: closedDate, postingDate: openDate,
      totalMinor: '152', lines: billLines,
    };
    expect((await api(billPath, manager.token, bill)).status).toBe(403);
    expect((await api(billPath, outsideOwner.token, bill)).status).toBe(403);
    expect((await api(billPath, owner.token, { ...bill, postingDate: closedDate })).status).toBe(403);
    const mismatched = { ...bill, lines: [{ ...billLines[0], unitPriceMinor: '102' }, billLines[1]] };
    expect((await api(billPath, owner.token, mismatched)).status).toBe(409);
    expect(await prisma.payableDocument.count({ where: { organizationId: org.id } })).toBe(payablesBefore);

    const billed = await Promise.all([api(billPath, owner.token, bill), api(billPath, owner.token, bill)]);
    expect(billed.map((row) => row.status)).toEqual([201, 201]);
    expect(billed[0].body).toEqual(billed[1].body);
    const postedBill = billed[0].body;
    expect(postedBill).toMatchObject({ status: 'POSTED', netMinor: '152', payable: { outstandingMinor: '152' } });
    expect((await api(billPath, owner.token, { ...bill, idempotencyKey: 'qa-bill-002', supplierInvoiceNumber: 'qa-invoice-01' })).status).toBe(409);
    expect((await api(billPath, owner.token, { ...bill, idempotencyKey: 'qa-bill-003', supplierInvoiceNumber: 'QA-Invoice-03' })).status).toBe(409);
    expect((await api(billPath, owner.token)).body.items).toHaveLength(1);

    const accountPath = `${base}/finance/banking/accounts?legalEntityId=${branch.legalEntityId}`;
    const bankAccounts = await api(accountPath, owner.token);
    expect(bankAccounts.status).toBe(200);
    const bank = bankAccounts.body.accounts.find((entry: { glAccountCode: string }) => entry.glAccountCode === '1020');
    expect(bank?.id).toBeDefined();
    const paymentPath = `${base}/finance/debt/payables/${postedBill.payableId}/settle`;
    const settlement = await api(paymentPath, owner.token, {
      financialAccountId: bank.id, paymentDate: openDate, amountPaiseStr: '152',
      method: 'BANK_TRANSFER', idempotencyKey: 'qa-bill-settle-01',
    });
    expect(settlement.status).toBe(201);
    expect(settlement.body.payableStatus).toBe('PAID');
    const ledgerPath = `${base}/finance/suppliers/${supplier.id}/ledger?asOf=${openDate}`;
    expect((await api(ledgerPath, owner.token)).body).toMatchObject({
      totalOutstanding: { amountPaiseStr: '0' },
      items: [{ id: postedBill.payableId, statusAsOf: 'PAID' }],
    });
    const reconciled = await prisma.journalLine.groupBy({
      where: {
        journalEntry: { organizationId: org.id, status: 'POSTED' },
        account: { code: { in: ['2010', '2090'] } },
      },
      by: ['accountId'], _sum: { debitPaise: true, creditPaise: true },
    });
    expect(reconciled).toHaveLength(2);
    expect(reconciled.every(({ _sum }) => _sum.debitPaise === 152n && _sum.creditPaise === 152n)).toBe(true);

    const overflowWarehouse = await api(warehousePath, manager.token, { code: 'OVERFLOW', name: 'Overflow' });
    expect(overflowWarehouse.status).toBe(201);
    const receivingBranch = await prisma.branch.create({
      data: { organizationId: org.id, legalEntityId: branch.legalEntityId, code: 'TRANSFER', name: 'Receiving gym' },
    });
    const receivingWarehousePath = `${base}/branches/${receivingBranch.id}/inventory/warehouses`;
    const receivingWarehouse = await api(receivingWarehousePath, owner.token, { code: 'RECEIVE', name: 'Receiving stockroom' });
    expect(receivingWarehouse.status).toBe(201);
    const sourceWarehouse = `${warehousePath}/${warehouse.body.id}`;
    const transferDate = new Date(periods[0].startDate.getTime() + 86_400_000).toISOString().slice(0, 10);
    const transfer = {
      idempotencyKey: 'qa-stock-move-01', destinationWarehouseId: overflowWarehouse.body.id,
      postingDate: transferDate, lines: [{ productId: first.body.id, quantityMilli: 500 }],
    };
    const transferPath = `${sourceWarehouse}/transfers`;
    const repeated = await Promise.all([api(transferPath, manager.token, transfer), api(transferPath, manager.token, transfer)]);
    expect(repeated.map((result) => result.status)).toEqual([201, 201]);
    expect(repeated[0].body).toEqual(repeated[1].body);
    expect(repeated[0].body).toMatchObject({ journalId: null, totalValueMinor: '51' });

    const branchTransfer = {
      ...transfer, idempotencyKey: 'qa-stock-branch-01', destinationWarehouseId: receivingWarehouse.body.id,
      lines: [{ productId: first.body.id, quantityMilli: 1000 }],
    };
    expect((await api(transferPath, manager.token, branchTransfer)).status).toBe(403);
    expect((await api(transferPath, owner.token, { ...branchTransfer, postingDate: closedDate })).status).toBe(403);
    expect((await api(transferPath, owner.token, { ...branchTransfer, postingDate: openDate })).status).toBe(409);
    const racing = await Promise.all([
      api(transferPath, owner.token, branchTransfer),
      api(transferPath, owner.token, { ...branchTransfer, idempotencyKey: 'qa-stock-branch-race' }),
    ]);
    expect(racing.map((response) => response.status).sort()).toEqual([201, 409]);
    const branchPosted = racing.find((response) => response.status === 201)!.body;
    expect(branchPosted).toMatchObject({ totalValueMinor: '101', journalId: expect.any(String) });

    const sourceBalance = await api(`${sourceWarehouse}/stock`, manager.token);
    expect(sourceBalance.body.items[0]).toMatchObject({ quantityMilli: '0', stockValueMinor: '0' });
    const destination = await api(`${receivingWarehousePath}/${receivingWarehouse.body.id}/stock`, owner.token);
    expect(destination.body.items[0]).toMatchObject({ quantityMilli: '1000', stockValueMinor: '101' });
    const sourceMovements = await api(`${sourceWarehouse}/movements`, manager.token);
    expect(sourceMovements.body.items).toHaveLength(4);
    expect(sourceMovements.body.items.reduce((sum: number, movement: { quantityDeltaMilli: string }) =>
      sum + Number(movement.quantityDeltaMilli), 0)).toBe(0);
    const journalLines = await prisma.journalLine.findMany({
      where: { journalEntryId: branchPosted.journalId }, include: { account: { select: { code: true } } },
    });
    expect(journalLines).toEqual(expect.arrayContaining([
      expect.objectContaining({ branchId: org.branchId, creditPaise: 101n, account: { code: '1200' } }),
      expect.objectContaining({ branchId: receivingBranch.id, debitPaise: 101n, account: { code: '1200' } }),
    ]));
    await expect(prisma.stockMovement.deleteMany({ where: { transferId: branchPosted.id } }))
      .rejects.toThrow('Stock movements are immutable');

    const overflowPath = `${warehousePath}/${overflowWarehouse.body.id}`;
    const stockIssue = {
      idempotencyKey: 'qa-stock-issue-01', postingDate: transferDate, reason: 'Internal use',
      lines: [{ productId: first.body.id, quantityMilli: 300 }],
    };
    const issuedStock = await Promise.all([
      api(`${overflowPath}/issues`, manager.token, stockIssue),
      api(`${overflowPath}/issues`, manager.token, stockIssue),
    ]);
    expect(issuedStock.map((response) => response.status)).toEqual([201, 201]);
    expect(issuedStock[0].body).toEqual(issuedStock[1].body);
    expect(issuedStock[0].body).toMatchObject({
      kind: 'ISSUE', lines: [{ quantityBeforeMilli: '500', quantityAfterMilli: '200', valuationDeltaMinor: '-31' }],
    });
    expect((await api(`${overflowPath}/issues`, manager.token, {
      ...stockIssue, idempotencyKey: 'qa-stock-issue-over',
    })).status).toBe(409);

    const physicalCount = {
      idempotencyKey: 'qa-stock-count-01', postingDate: transferDate, reason: 'Physical count of shelf',
      lines: [
        { productId: first.body.id, expectedQuantityMilli: '200', countedQuantityMilli: '100' },
        { productId: second.body.id, expectedQuantityMilli: '0', countedQuantityMilli: '1200', unitCostMinor: '25' },
      ],
    };
    expect((await api(`${overflowPath}/counts`, manager.token, physicalCount)).status).toBe(403);
    expect((await api(`${overflowPath}/counts`, owner.token, {
      ...physicalCount, lines: [{ ...physicalCount.lines[0], expectedQuantityMilli: '500' }],
    })).status).toBe(409);
    const counted = await api(`${overflowPath}/counts`, owner.token, physicalCount);
    expect(counted.status).toBe(201);
    expect(counted.body.lines).toEqual(expect.arrayContaining([
      expect.objectContaining({ productId: first.body.id, quantityAfterMilli: '100', valuationDeltaMinor: '-10' }),
      expect.objectContaining({ productId: second.body.id, quantityAfterMilli: '1200', valuationDeltaMinor: '30' }),
    ]));
    const unchanged = await api(`${overflowPath}/counts`, owner.token, {
      ...physicalCount, idempotencyKey: 'qa-stock-count-even',
      lines: [{ productId: first.body.id, expectedQuantityMilli: '100', countedQuantityMilli: '100' }],
    });
    expect(unchanged.body).toMatchObject({ kind: 'COUNT', journalId: null });

    const valuation = await prisma.warehouseStock.aggregate({
      where: { warehouse: { organizationId: org.id } }, _sum: { stockValueMinor: true },
    });
    const inventoryGl = await prisma.journalLine.aggregate({
      where: { journalEntry: { organizationId: org.id, status: 'POSTED' }, account: { code: '1200' } },
      _sum: { debitPaise: true, creditPaise: true },
    });
    expect(valuation._sum.stockValueMinor).toBe(141n);
    expect(inventoryGl._sum.debitPaise! - inventoryGl._sum.creditPaise!).toBe(141n);

    const salesPath = `${overflowPath}/retail-sales`;
    const sale = {
      idempotencyKey: 'qa-retail-sale-01', financialAccountId: bank.id,
      postingDate: transferDate, paymentReference: 'LOCAL-RETAIL-QA',
      lines: [{ productId: second.body.id, quantityMilli: 1000, unitPriceMinor: '200' }],
    };
    expect((await api(salesPath, manager.token, sale)).status).toBe(403);
    expect((await api(salesPath, owner.token, { ...sale, postingDate: closedDate })).status).toBe(403);
    const sales = await Promise.all([api(salesPath, owner.token, sale), api(salesPath, owner.token, sale)]);
    expect(sales.map((result) => result.status)).toEqual([201, 201]);
    expect(sales[0].body).toEqual(sales[1].body);
    expect(sales[0].body).toMatchObject({ totalMinor: '200', cogsMinor: '25', currency: 'INR' });
    expect((await api(salesPath, owner.token, { ...sale, idempotencyKey: 'qa-retail-over' })).status).toBe(409);
    expect((await api(salesPath, owner.token)).body.items).toHaveLength(1);
    const saleLedger = await prisma.journalLine.findMany({
      where: { journalEntryId: sales[0].body.journalId }, include: { account: { select: { code: true } } },
    });
    expect(saleLedger).toEqual(expect.arrayContaining([
      expect.objectContaining({ debitPaise: 200n, account: { code: '1020' } }),
      expect.objectContaining({ creditPaise: 200n, account: { code: '4110' } }),
      expect.objectContaining({ debitPaise: 25n, account: { code: '5010' } }),
      expect.objectContaining({ creditPaise: 25n, account: { code: '1200' } }),
    ]));
    expect((await prisma.warehouseStock.aggregate({
      where: { warehouse: { organizationId: org.id } }, _sum: { stockValueMinor: true },
    }))._sum.stockValueMinor).toBe(116n);

    const surplus = await api(`${overflowPath}/counts`, owner.token, {
      idempotencyKey: 'qa-surplus-01', postingDate: transferDate, reason: 'Count adjustment fixture',
      lines: [{ productId: second.body.id, expectedQuantityMilli: '200', countedQuantityMilli: '1200' }],
    });
    expect(surplus.status).toBe(201);
    const secondLineId = issued[0].body.lines.find((line: { requestLineId: string }) => line.requestLineId === request.lines[1].id).id;
    const furtherReceipt = await api(receiptPath, manager.token, {
      idempotencyKey: 'qa-goods-for-return', receivedDate: transferDate, warehouseId: overflowWarehouse.body.id,
      lines: [{ orderLineId: secondLineId, quantityMilli: 2500 }],
    });
    expect(furtherReceipt.body).toMatchObject({ totalMinor: '55' });
    const returnBase = `${base}/branches/${org.branchId}/purchasing/receipts`;
    const returnPath = `${returnBase}/${furtherReceipt.body.id}/returns`;
    const returnDto = {
      idempotencyKey: 'qa-purchase-return-01',
      postingDate: transferDate, reason: 'Supplier agreed return',
      lines: [{ receiptLineId: furtherReceipt.body.lines[0].id, quantityMilli: 1000 }],
    };
    expect((await api(returnPath, outsideOwner.token, returnDto)).status).toBe(403);
    const billedReceipt = receipts[0];
    expect((await api(`${returnBase}/${billedReceipt.id}/returns`, manager.token, {
      ...returnDto, lines: [{ receiptLineId: billedReceipt.lines[0].id, quantityMilli: 100 }],
    })).status).toBe(409);
    const returns = await Promise.all([api(returnPath, manager.token, returnDto), api(returnPath, manager.token, returnDto)]);
    expect(returns.map((row) => row.status)).toEqual([201, 201]);
    expect(returns[0].body).toEqual(returns[1].body);
    const returned = returns[0].body;
    expect(returned).toMatchObject({ vendorCreditMinor: '22', stockCostMinor: '23' });
    expect((await api(returnPath, manager.token)).body.items).toHaveLength(1);

    const returnLedger = await prisma.journalLine.findMany({
      where: { journalEntryId: returned.journalId }, include: { account: { select: { code: true } } },
    });
    expect(returnLedger).toEqual(expect.arrayContaining([
      expect.objectContaining({ debitPaise: 22n, account: { code: '2090' } }),
      expect.objectContaining({ debitPaise: 1n, account: { code: '6140' } }),
      expect.objectContaining({ creditPaise: 23n, account: { code: '1200' } }),
    ]));
    const gst = await prisma.taxCode.findUniqueOrThrow({
      where: { legalEntityId_code: { legalEntityId: branch.legalEntityId, code: 'GST_18' } },
    });
    const netBill = {
      ...bill, idempotencyKey: 'qa-return-net-bill', supplierInvoiceNumber: 'QA-Invoice-Net-Return',
      postingDate: transferDate, totalMinor: '39',
      lines: [{
        receiptLineId: furtherReceipt.body.lines[0].id, quantityMilli: 1500, unitPriceMinor: '22',
        netMinor: '33', taxMinor: '6', taxCodeId: gst.id,
      }],
    };
    expect((await api(billPath, owner.token, { ...netBill, postingDate: openDate })).status).toBe(409);
    expect((await api(billPath, owner.token, {
      ...netBill, totalMinor: '55', lines: [{ ...netBill.lines[0], quantityMilli: 2500, netMinor: '55' }],
    })).status).toBe(409);
    expect((await api(billPath, owner.token, {
      ...netBill, totalMinor: '38', lines: [{ ...netBill.lines[0], taxMinor: '5' }],
    })).status).toBe(409);
    const taxedBill = await api(billPath, owner.token, netBill);
    expect(taxedBill.body).toMatchObject({
      netMinor: '33', taxMinor: '6', totalMinor: '39', payable: { outstandingMinor: '39' },
    });
    expect(await prisma.journalLine.findMany({
      where: { journalEntryId: taxedBill.body.journalId }, include: { account: { select: { code: true } } },
    })).toEqual(expect.arrayContaining([
      expect.objectContaining({ debitPaise: 33n, account: { code: '2090' } }),
      expect.objectContaining({ debitPaise: 3n, account: { code: '1320' } }),
      expect.objectContaining({ debitPaise: 3n, account: { code: '1330' } }),
      expect.objectContaining({ creditPaise: 39n, account: { code: '2010' } }),
    ]));
    const finalValuation = await prisma.warehouseStock.aggregate({
      where: { warehouse: { organizationId: org.id } }, _sum: { stockValueMinor: true },
    });
    const finalInventoryGl = await prisma.journalLine.aggregate({
      where: { journalEntry: { organizationId: org.id, status: 'POSTED' }, account: { code: '1200' } },
      _sum: { debitPaise: true, creditPaise: true },
    });
    expect(finalValuation._sum.stockValueMinor).toBe(173n);
    expect(finalInventoryGl._sum.debitPaise! - finalInventoryGl._sum.creditPaise!).toBe(173n);

    const interstateTax = await prisma.taxCode.findUniqueOrThrow({
      where: { legalEntityId_code: { legalEntityId: branch.legalEntityId, code: 'IGST_18' } },
    });
    const taxedSale = await api(salesPath, owner.token, {
      ...sale, idempotencyKey: 'qa-retail-taxed-01',
      lines: [{ ...sale.lines[0], unitPriceMinor: '1000', taxCodeId: interstateTax.id }],
    });
    expect(taxedSale.status).toBe(201);
    expect(taxedSale.body).toMatchObject({ totalMinor: '1180', taxMinor: '180', cogsMinor: '23' });
    expect(await prisma.journalLine.findMany({
      where: { journalEntryId: taxedSale.body.journalId }, include: { account: { select: { code: true } } },
    })).toEqual(expect.arrayContaining([
      expect.objectContaining({ debitPaise: 1180n, account: { code: '1020' } }),
      expect.objectContaining({ creditPaise: 1000n, account: { code: '4110' } }),
      expect.objectContaining({ creditPaise: 180n, account: { code: '2230' } }),
      expect.objectContaining({ debitPaise: 23n, account: { code: '5010' } }),
      expect.objectContaining({ creditPaise: 23n, account: { code: '1200' } }),
    ]));
  });

  it('keeps the equipment register scoped and posts capitalization, depreciation and disposal once', async () => {
    const owner = await account('OWNER');
    const technician = await account('CLIENT');
    const otherOwner = await account('OWNER');
    const org = await organization(owner.token);
    await prisma.orgMembership.create({
      data: {
        organizationId: org.id, userId: technician.id, role: 'INVENTORY_MANAGER',
        scopeMode: 'SELECTED_BRANCHES', branchScopes: { create: { branchId: org.branchId } },
      },
    });
    const branch = await prisma.branch.findUniqueOrThrow({ where: { id: org.branchId } });
    const base = `/owner/organizations/${org.id}`;
    const initialization = await api(`${base}/accounting/initialize`, owner.token, { legalEntityId: branch.legalEntityId });
    expect(initialization.status).toBe(201);
    const periods = await prisma.fiscalPeriod.findMany({
      where: { legalEntityId: branch.legalEntityId }, orderBy: { startDate: 'asc' }, take: 3,
    });
    const first = periods[0].startDate.toISOString().slice(0, 10);
    const monthOneEnd = periods[0].endDate.toISOString().slice(0, 10);
    const monthTwoEnd = periods[1].endDate.toISOString().slice(0, 10);
    const disposalDate = periods[2].startDate.toISOString().slice(0, 10);
    const bank = await api(`${base}/finance/banking/accounts?legalEntityId=${branch.legalEntityId}`, owner.token);
    const bankId = bank.body.accounts.find((item: { glAccountCode: string }) => item.glAccountCode === '1020').id;

    const path = `${base}/branches/${org.branchId}/equipment`;
    const record = { assetTag: ' treadmill-01 ', name: 'Treadmill', serialNumber: 'QAEQ-1234' };
    const registered = await api(path, technician.token, record);
    expect(registered.status).toBe(201);
    expect(registered.body).toMatchObject({ assetTag: 'TREADMILL-01', status: 'ACTIVE' });
    expect((await api(path, technician.token, record)).status).toBe(409);
    expect((await api(path, otherOwner.token)).status).toBe(403);
    expect((await api(path, technician.token)).body.items[0]).not.toHaveProperty('acquisitionMinor');

    const detail = `${path}/${registered.body.id}`;
    const maintenance = {
      idempotencyKey: 'qa-maint-fix-01', date: first, title: 'Belt inspection', nextServiceDate: monthOneEnd,
      resultingStatus: 'OUT_OF_SERVICE',
    };
    const inspected = await api(`${detail}/maintenance`, technician.token, maintenance);
    expect(inspected.status).toBe(201);
    expect((await api(`${detail}/maintenance`, technician.token, maintenance)).body.id).toBe(inspected.body.id);
    expect((await api(path, technician.token)).body.items[0].status).toBe('OUT_OF_SERVICE');
    expect((await api(`${detail}/maintenance`, technician.token)).body.items).toHaveLength(1);

    const capitalize = {
      date: first, idempotencyKey: 'qa-capitalize-01', acquisitionMinor: '10001', residualMinor: '1000',
      usefulLifeMonths: 3, financialAccountId: bankId,
    };
    expect((await api(`${detail}/financials`, technician.token)).status).toBe(403);
    expect((await api(`${detail}/capitalization`, technician.token, capitalize)).status).toBe(403);
    const posted = await api(`${detail}/capitalization`, owner.token, capitalize);
    expect(posted.status).toBe(201);
    expect(posted.body).toMatchObject({ amountMinor: '10001', kind: 'CAPITALIZATION' });
    expect((await api(`${detail}/capitalization`, owner.token, capitalize)).body).toEqual(posted.body);

    const disposal = {
      date: disposalDate, idempotencyKey: 'qa-dispose-01', proceedsMinor: '4500', financialAccountId: bankId,
    };
    expect((await api(`${detail}/disposal`, owner.token, disposal)).status).toBe(409);
    const depOne = { date: monthOneEnd, idempotencyKey: 'qa-deprec-01' };
    const depTwo = { date: monthTwoEnd, idempotencyKey: 'qa-deprec-02' };
    expect((await api(`${detail}/depreciation`, owner.token, depTwo)).status).toBe(409);
    await prisma.fiscalPeriod.update({ where: { id: periods[0].id }, data: { status: 'LOCKED' } });
    expect((await api(`${detail}/depreciation`, owner.token, depOne)).status).toBe(403);
    await prisma.fiscalPeriod.update({ where: { id: periods[0].id }, data: { status: 'OPEN' } });
    expect((await api(`${detail}/depreciation`, owner.token, depOne)).body.amountMinor).toBe('3000');
    const concurrent = await Promise.all([
      api(`${detail}/depreciation`, owner.token, depTwo), api(`${detail}/depreciation`, owner.token, depTwo),
    ]);
    expect(concurrent.map((result) => result.status)).toEqual([201, 201]);
    expect(concurrent[0].body).toEqual(concurrent[1].body);
    expect(concurrent[0].body.amountMinor).toBe('3001');
    expect((await api(`${detail}/financials`, owner.token)).body).toMatchObject({
      carryingMinor: '4000', accumulatedMinor: '6001',
    });

    const disposed = await api(`${detail}/disposal`, owner.token, disposal);
    expect(disposed.status).toBe(201);
    expect((await api(`${detail}/disposal`, owner.token, disposal)).body).toEqual(disposed.body);
    const final = await api(`${detail}/financials`, owner.token);
    expect(final.body).toMatchObject({ carryingMinor: '0', status: 'DISPOSED' });
    expect(final.body.postings).toHaveLength(4);
    expect((await api(`${detail}/maintenance`, technician.token, {
      ...maintenance, idempotencyKey: 'qa-maint-after-01',
    })).status).toBe(409);
    const lines = await prisma.journalLine.findMany({
      where: { journalEntryId: disposed.body.journalId }, include: { account: { select: { code: true } } },
    });
    expect(lines).toEqual(expect.arrayContaining([
      expect.objectContaining({ creditPaise: 10001n, account: { code: '1510' } }),
      expect.objectContaining({ debitPaise: 6001n, account: { code: '1519' } }),
      expect.objectContaining({ debitPaise: 4500n, account: { code: '1020' } }),
      expect.objectContaining({ creditPaise: 500n, account: { code: '4910' } }),
    ]));
  });
});
