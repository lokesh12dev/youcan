import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { createHash, randomUUID } from 'node:crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { AccountingPostingService, InternalAccountingLineInput } from '../accounting/accounting-posting.service';
import { parseIsoDateStrict } from '../accounting/accounting.types';
import { FiscalPeriodService } from '../accounting/fiscal-period.service';
import { OwnerAuditService } from '../audit/owner-audit.service';
import { assertStockPostingOrder, lockWarehouses, prorateStockValue } from '../inventory/stock-locks';
import { lockSupplierPurchasing } from './purchase-locks';
import { PurchaseReturnDto } from './purchase-return.dto';

type ReturnScope = { organizationId: string; branchId: string; receiptId: string };
const returnDetails = { lines: { orderBy: { receiptLineId: 'asc' as const } } } satisfies Prisma.PurchaseReturnInclude;

function serializeReturn({
  idempotencyKey: _key, requestHash: _hash, stockCostMinor, vendorCreditMinor, lines, ...record
}: Prisma.PurchaseReturnGetPayload<{ include: typeof returnDetails }>) {
  return {
    ...record, stockCostMinor: stockCostMinor.toString(), vendorCreditMinor: vendorCreditMinor.toString(),
    lines: lines.map(({ stockCostMinor: cost, vendorCreditMinor: credit, ...line }) => ({
      ...line, stockCostMinor: cost.toString(), vendorCreditMinor: credit.toString(),
    })),
  };
}

@Injectable()
export class PurchaseReturnService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: OwnerAuditService,
    private readonly posting: AccountingPostingService,
    private readonly fiscal: FiscalPeriodService,
  ) {}

  async post(scope: ReturnScope, actorUserId: string, dto: PurchaseReturnDto) {
    const { organizationId, branchId, receiptId } = scope;
    const reason = dto.reason.trim();
    if (!reason) throw new BadRequestException('A reason is required for a purchase return.');
    const postingDate = parseIsoDateStrict(dto.postingDate);
    const lines = dto.lines.map(({ receiptLineId, quantityMilli }) => ({ receiptLineId, quantityMilli }))
      .sort((a, b) => a.receiptLineId.localeCompare(b.receiptLineId));
    const requestHash = createHash('sha256').update(JSON.stringify({ reason, postingDate, lines })).digest('hex');

    return this.prisma.$transaction(async (tx) => {
      const receipt = await this.receipt(tx, scope);
      const warehouseId = receipt.warehouseId;
      const legalEntityId = receipt.warehouse.branch.legalEntityId;
      await lockSupplierPurchasing(tx, receipt.order.supplierId);
      await lockWarehouses(tx, [warehouseId]);
      const previous = await tx.purchaseReturn.findUnique({
        where: { receiptId_idempotencyKey: { receiptId, idempotencyKey: dto.idempotencyKey } },
        include: returnDetails,
      });
      if (previous) {
        if (previous.requestHash !== requestHash) throw new ConflictException('Purchase return key is already in use.');
        return serializeReturn(previous);
      }
      if (postingDate < receipt.receivedDate) throw new BadRequestException('The return date precedes the receipt date.');
      const receiptLines = await tx.goodsReceiptLine.findMany({
        where: { receiptId, id: { in: lines.map((line) => line.receiptLineId) } },
        include: {
          billLine: { select: { id: true } },
          orderLine: { select: { requestLine: { select: { productId: true } } } },
        },
      });
      if (receiptLines.length !== lines.length) throw new BadRequestException('Purchase return lines must belong to the receipt.');
      const receiptById = new Map(receiptLines.map((line) => [line.id, line]));
      const productIds = receiptLines.map((line) => line.orderLine.requestLine.productId);
      await assertStockPostingOrder(tx, [warehouseId], productIds, postingDate);
      const priorReturns = await tx.purchaseReturnLine.groupBy({
        by: ['receiptLineId'], where: { receiptLineId: { in: lines.map((line) => line.receiptLineId) } },
        _sum: { quantityMilli: true, vendorCreditMinor: true },
      });
      const priorById = new Map(priorReturns.map((line) => [line.receiptLineId, line._sum]));
      const balances = await tx.warehouseStock.findMany({
        where: { warehouseId, productId: { in: productIds } },
      });
      const stock = new Map(balances.map((row) => [row.productId, row]));
      const returnedLines = lines.map((line) => {
        const received = receiptById.get(line.receiptLineId)!;
        if (received.billLine) throw new ConflictException('Purchase returns require unbilled receipt quantities.');
        const prior = priorById.get(line.receiptLineId);
        const cumulativeReturn = (prior?.quantityMilli ?? 0) + line.quantityMilli;
        const productId = received.orderLine.requestLine.productId;
        const quantity = BigInt(line.quantityMilli);
        const balance = stock.get(productId);
        if (cumulativeReturn > received.quantityMilli || !balance || balance.quantityMilli < quantity) {
          throw new ConflictException('Return exceeds unreturned receipt quantity or current stock.');
        }
        const allocatedCredit = prorateStockValue(received.receivedCostMinor, BigInt(cumulativeReturn), BigInt(received.quantityMilli));
        return {
          ...line, stockCostMinor: prorateStockValue(balance.stockValueMinor, quantity, balance.quantityMilli),
          vendorCreditMinor: allocatedCredit - (prior?.vendorCreditMinor ?? 0n),
        };
      });
      const stockCostMinor = returnedLines.reduce((sum, line) => sum + line.stockCostMinor, 0n);
      const vendorCreditMinor = returnedLines.reduce((sum, line) => sum + line.vendorCreditMinor, 0n);
      const variance = stockCostMinor - vendorCreditMinor;
      const journalLines: InternalAccountingLineInput[] = [];
      if (vendorCreditMinor > 0n) journalLines.push({ accountCode: '2090', debitPaise: vendorCreditMinor });
      if (stockCostMinor > 0n) journalLines.push({ accountCode: '1200', creditPaise: stockCostMinor });
      if (variance > 0n) journalLines.push({ accountCode: '6140', debitPaise: variance });
      if (variance < 0n) journalLines.push({ accountCode: '6140', creditPaise: -variance });

      const id = randomUUID();
      let journalId: string | null = null;
      if (journalLines.length) {
        const journal = await this.posting.postInternalEventInTx(tx, {
          organizationId, branchId, actorUserId, legalEntityId, sourceModule: 'purchasing', sourceType: 'PURCHASE_RETURN',
          sourceEntityType: 'PURCHASE_RETURN', sourceEntityId: id, idempotencyKey: `purchase-return:${id}`,
          postingDate: dto.postingDate, description: 'Purchase return against an unbilled receipt', lines: journalLines,
        });
        journalId = journal.journal.id;
      } else {
        await this.fiscal.resolvePeriodForPostingTx(tx, legalEntityId, postingDate);
      }

      const record = await tx.purchaseReturn.create({
        data: {
          id, receiptId, actorUserId, postingDate, reason, idempotencyKey: dto.idempotencyKey,
          requestHash, stockCostMinor, vendorCreditMinor, journalId, lines: { create: returnedLines },
        },
        include: returnDetails,
      });
      for (const line of record.lines) {
        const productId = receiptById.get(line.receiptLineId)!.orderLine.requestLine.productId;
        const quantity = BigInt(line.quantityMilli);
        await tx.warehouseStock.update({
          where: { warehouseId_productId: { warehouseId, productId } },
          data: { quantityMilli: { decrement: quantity }, stockValueMinor: { decrement: line.stockCostMinor } },
        });
        await tx.stockMovement.create({
          data: {
            warehouseId, productId, purchaseReturnLineId: line.id, kind: 'PURCHASE_RETURN', postingDate,
            quantityDeltaMilli: -quantity, valuationDeltaMinor: -line.stockCostMinor,
          },
        });
      }
      await this.audit.record({
        organizationId, branchId, actorUserId, action: 'PURCHASE_RETURN_POSTED', resourceType: 'PURCHASE_RETURN',
        resourceId: id, metadata: { receiptId, warehouseId, journalId },
      }, tx);
      return serializeReturn(record);
    });
  }

  async list(scope: ReturnScope, after?: string) {
    await this.receipt(this.prisma, scope);
    const rows = await this.prisma.purchaseReturn.findMany({
      where: { receiptId: scope.receiptId, id: after ? { gt: after } : undefined },
      orderBy: { id: 'asc' }, take: 101, include: returnDetails,
    });
    return { items: rows.slice(0, 100).map(serializeReturn), nextCursor: rows[100] ? rows[99].id : null };
  }

  private async receipt(tx: Prisma.TransactionClient, { receiptId, organizationId, branchId }: ReturnScope) {
    const receipt = await tx.goodsReceipt.findFirst({
      where: {
        id: receiptId, warehouse: { organizationId, branchId },
        order: { request: { organizationId, branchId } },
      },
      select: {
        warehouseId: true, receivedDate: true, order: { select: { supplierId: true } },
        warehouse: { select: { branch: { select: { legalEntityId: true } } } },
      },
    });
    if (!receipt) throw new NotFoundException('Goods receipt was not found in this branch.');
    return receipt;
  }
}
