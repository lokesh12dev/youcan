import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { createHash, randomUUID } from 'node:crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { AccountingPostingService } from '../accounting/accounting-posting.service';
import { parseIsoDateStrict } from '../accounting/accounting.types';
import { FiscalPeriodService } from '../accounting/fiscal-period.service';
import { OwnerAuditService } from '../audit/owner-audit.service';
import { assertStockPostingOrder, lockWarehouses } from '../inventory/stock-locks';
import { CreateGoodsReceiptDto } from './goods-receipt.dto';

type ReceiptScope = { organizationId: string; branchId: string };
const receiptDetails = { lines: { orderBy: { orderLineId: 'asc' as const } } } satisfies Prisma.GoodsReceiptInclude;
type Receipt = Prisma.GoodsReceiptGetPayload<{ include: typeof receiptDetails }>;

function serializeReceipt({ idempotencyKey: _key, receiptHash: _hash, totalMinor, lines, ...receipt }: Receipt) {
  return {
    ...receipt, totalMinor: totalMinor.toString(),
    lines: lines.map(({ receivedCostMinor, ...line }) => ({
      ...line, receivedCostMinor: receivedCostMinor.toString(),
    })),
  };
}

function allocatedCost(unitPrice: bigint, quantityMilli: number) {
  return (unitPrice * BigInt(quantityMilli) + 500n) / 1000n;
}

@Injectable()
export class GoodsReceiptService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: OwnerAuditService,
    private readonly posting: AccountingPostingService,
    private readonly fiscalPeriods: FiscalPeriodService,
  ) {}

  async receive(scope: ReceiptScope, orderId: string, actorUserId: string, dto: CreateGoodsReceiptDto) {
    const receivedDate = parseIsoDateStrict(dto.receivedDate);
    const supplierDeliveryReference = dto.supplierDeliveryReference?.trim() || null;
    const lines = dto.lines.map(({ orderLineId, quantityMilli }) => ({ orderLineId, quantityMilli }))
      .sort((a, b) => a.orderLineId.localeCompare(b.orderLineId));
    const receiptHash = createHash('sha256').update(JSON.stringify({
      warehouseId: dto.warehouseId, receivedDate, supplierDeliveryReference, lines,
    })).digest('hex');

    return this.prisma.$transaction(async (tx) => {
      const order = await this.loadOrder(tx, scope, orderId);
      // Serialize receipts against a single order, then movements against a single warehouse.
      await this.lock(tx, `order:${order.id}`);
      const existing = await tx.goodsReceipt.findUnique({
        where: { orderId_idempotencyKey: { orderId, idempotencyKey: dto.idempotencyKey } },
        include: receiptDetails,
      });
      if (existing) {
        if (existing.receiptHash !== receiptHash) throw new ConflictException('Goods receipt key is already in use.');
        return serializeReceipt(existing);
      }

      const warehouse = await tx.inventoryWarehouse.findFirst({
        where: { id: dto.warehouseId, ...scope },
        select: { id: true, branch: { select: { legalEntityId: true } } },
      });
      if (!warehouse) throw new BadRequestException('Select a warehouse from the purchase order branch.');
      const legalEntityId = warehouse.branch.legalEntityId;
      const orderLines = new Map(order.lines.map((line) => [line.id, line]));
      if (lines.some((line) => !orderLines.has(line.orderLineId))) {
        throw new BadRequestException('Receipt lines must belong to the purchase order.');
      }
      const previous = await tx.goodsReceiptLine.groupBy({
        by: ['orderLineId'],
        where: { orderLineId: { in: lines.map((line) => line.orderLineId) } },
        _sum: { quantityMilli: true },
      });
      const receivedByLine = new Map(previous.map((row) => [row.orderLineId, row._sum.quantityMilli ?? 0]));
      const receiptLines = lines.map((line) => {
        const orderLine = orderLines.get(line.orderLineId)!;
        const alreadyReceived = receivedByLine.get(line.orderLineId) ?? 0;
        const cumulative = alreadyReceived + line.quantityMilli;
        if (cumulative > orderLine.requestLine.quantityMilli) {
          throw new ConflictException('Receipt quantity exceeds the remaining purchase order quantity.');
        }
        return {
          ...line,
          receivedCostMinor: allocatedCost(orderLine.unitPriceMinor, cumulative) -
            allocatedCost(orderLine.unitPriceMinor, alreadyReceived),
        };
      });
      const totalMinor = receiptLines.reduce((sum, line) => sum + line.receivedCostMinor, 0n);

      await lockWarehouses(tx, [warehouse.id]);
      await assertStockPostingOrder(tx, [warehouse.id],
        receiptLines.map((line) => orderLines.get(line.orderLineId)!.requestLine.productId), receivedDate);
      const id = randomUUID();
      const journalId = await this.postReceiptJournal(tx, { ...scope, legalEntityId, actorUserId },
        id, receivedDate, dto.receivedDate, totalMinor);
      const receipt = await tx.goodsReceipt.create({
        data: {
          id, orderId, warehouseId: warehouse.id, receivedById: actorUserId, receivedDate,
          idempotencyKey: dto.idempotencyKey, receiptHash, supplierDeliveryReference, totalMinor, journalId,
          lines: { create: receiptLines },
        },
        include: receiptDetails,
      });
      for (const line of receipt.lines) {
        const productId = orderLines.get(line.orderLineId)!.requestLine.productId;
        const quantity = BigInt(line.quantityMilli);
        await tx.stockMovement.create({
          data: {
            warehouseId: warehouse.id, productId, receiptLineId: line.id, kind: 'GOODS_RECEIPT',
            postingDate: receivedDate, quantityDeltaMilli: quantity, valuationDeltaMinor: line.receivedCostMinor,
          },
        });
        await tx.warehouseStock.upsert({
          where: { warehouseId_productId: { warehouseId: warehouse.id, productId } },
          create: {
            warehouseId: warehouse.id, productId, quantityMilli: quantity, stockValueMinor: line.receivedCostMinor,
          },
          update: {
            quantityMilli: { increment: quantity }, stockValueMinor: { increment: line.receivedCostMinor },
          },
        });
      }
      await this.audit.record({
        ...scope, actorUserId, action: 'GOODS_RECEIPT_POSTED', resourceType: 'GOODS_RECEIPT', resourceId: id,
        metadata: { orderId, warehouseId: warehouse.id, journalId },
      }, tx);
      return serializeReceipt(receipt);
    });
  }

  async list(scope: ReceiptScope, orderId: string) {
    const order = await this.loadOrder(this.prisma, scope, orderId);
    const rows = await this.prisma.goodsReceipt.findMany({
      where: { orderId: order.id },
      orderBy: [{ receivedDate: 'asc' }, { id: 'asc' }],
      include: receiptDetails,
    });
    return { items: rows.map(serializeReceipt) };
  }

  async stock(scope: ReceiptScope, warehouseId: string, after?: string) {
    const warehouse = await this.prisma.inventoryWarehouse.findFirst({ where: { id: warehouseId, ...scope } });
    if (!warehouse) throw new NotFoundException('Warehouse was not found in this branch.');
    const rows = await this.prisma.warehouseStock.findMany({
      where: { warehouseId, productId: after ? { gt: after } : undefined },
      orderBy: { productId: 'asc' }, take: 101,
      include: { product: { select: { sku: true, name: true, unit: true } } },
    });
    return {
      items: rows.slice(0, 100).map(({ quantityMilli, stockValueMinor, ...stock }) => ({
        ...stock, quantityMilli: quantityMilli.toString(), stockValueMinor: stockValueMinor.toString(),
      })),
      nextCursor: rows[100] ? rows[99].productId : null,
    };
  }

  private async postReceiptJournal(
    tx: Prisma.TransactionClient, scope: ReceiptScope & { legalEntityId: string; actorUserId: string },
    id: string, receivedDate: Date, postingDate: string, totalMinor: bigint,
  ) {
    if (totalMinor === 0n) {
      await this.fiscalPeriods.resolvePeriodForPostingTx(tx, scope.legalEntityId, receivedDate);
      return null;
    }
    const clearing = await tx.account.findUnique({
      where: { legalEntityId_code: { legalEntityId: scope.legalEntityId, code: '2090' } },
      select: { accountType: true, subType: true, isSystem: true, isActive: true },
    });
    if (!clearing?.isSystem || !clearing.isActive || clearing.accountType !== 'LIABILITY' ||
        clearing.subType !== 'GRNI') {
      throw new ConflictException('Configure the Goods Received Not Billed account before posting receipts.');
    }
    const accounting = await this.posting.postInternalEventInTx(tx, {
      ...scope, sourceModule: 'purchasing', sourceType: 'GOODS_RECEIPT', sourceEntityType: 'GOODS_RECEIPT',
      sourceEntityId: id, idempotencyKey: `goods-receipt:${id}`, postingDate,
      description: 'Goods received against a purchase order',
      lines: [
        { accountCode: '1200', debitPaise: totalMinor },
        { accountCode: '2090', creditPaise: totalMinor },
      ],
    });
    return accounting.journal.id;
  }

  private async loadOrder(tx: Prisma.TransactionClient, scope: ReceiptScope, orderId: string) {
    const order = await tx.purchaseOrder.findFirst({
      where: { id: orderId, request: scope },
      include: { lines: { include: { requestLine: { select: { productId: true, quantityMilli: true } } } } },
    });
    if (!order) throw new NotFoundException('Purchase order was not found in this branch.');
    return order;
  }

  private async lock(tx: Prisma.TransactionClient, key: string) {
    const lockKey = `forge-stock:${key}`;
    await tx.$queryRaw`SELECT 1 FROM (SELECT pg_advisory_xact_lock(hashtextextended(${lockKey}, 0))) AS lock`;
  }
}
