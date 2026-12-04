import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { createHash, randomUUID } from 'node:crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { AccountingPostingService, InternalAccountingLineInput } from '../accounting/accounting-posting.service';
import { parseIsoDateStrict } from '../accounting/accounting.types';
import { FiscalPeriodService } from '../accounting/fiscal-period.service';
import { OwnerAuditService } from '../audit/owner-audit.service';
import { assertStockPostingOrder, lockWarehouses, prorateStockValue } from './stock-locks';
import { StockCountDto, StockIssueDto } from './stock-operation.dto';

type StockScope = { organizationId: string; branchId: string; warehouseId: string };
type StockAction = { kind: 'ISSUE'; dto: StockIssueDto } | { kind: 'COUNT'; dto: StockCountDto };
const operationDetails = { lines: { orderBy: { productId: 'asc' as const } } } satisfies Prisma.StockOperationInclude;
const maxStoredValue = 9_223_372_036_854_775_807n;

function serializeOperation({
  idempotencyKey: _key, requestHash: _hash, lines, ...operation
}: Prisma.StockOperationGetPayload<{ include: typeof operationDetails }>) {
  return {
    ...operation,
    lines: lines.map(({ quantityBeforeMilli, quantityAfterMilli, valuationDeltaMinor, ...line }) => ({
      ...line, quantityBeforeMilli: quantityBeforeMilli.toString(), quantityAfterMilli: quantityAfterMilli.toString(),
      valuationDeltaMinor: valuationDeltaMinor.toString(),
    })),
  };
}

@Injectable()
export class StockOperationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: OwnerAuditService,
    private readonly posting: AccountingPostingService,
    private readonly fiscal: FiscalPeriodService,
  ) {}

  async post(scope: StockScope, actorUserId: string, action: StockAction) {
    const { kind, dto } = action;
    const { warehouseId, organizationId, branchId } = scope;
    const reason = dto.reason.trim();
    if (!reason) throw new BadRequestException('A reason is required for this stock operation.');
    const postingDate = parseIsoDateStrict(dto.postingDate);
    const lines = [...dto.lines].sort((a, b) => a.productId.localeCompare(b.productId));
    const requestHash = createHash('sha256').update(JSON.stringify({
      kind, reason, postingDate, lines: lines.map((line) => 'quantityMilli' in line
        ? [line.productId, line.quantityMilli]
        : [line.productId, line.expectedQuantityMilli, line.countedQuantityMilli, line.unitCostMinor ?? null]),
    })).digest('hex');

    return this.prisma.$transaction(async (tx) => {
      const warehouse = await tx.inventoryWarehouse.findFirst({
        where: { id: warehouseId, organizationId, branchId },
        select: { branch: { select: { legalEntityId: true } } },
      });
      if (!warehouse) throw new NotFoundException('Warehouse was not found in this branch.');
      const legalEntityId = warehouse.branch.legalEntityId;
      await lockWarehouses(tx, [warehouseId]);
      const existing = await tx.stockOperation.findUnique({
        where: { warehouseId_idempotencyKey: { warehouseId, idempotencyKey: dto.idempotencyKey } },
        include: operationDetails,
      });
      if (existing) {
        if (existing.requestHash !== requestHash) throw new ConflictException('Stock operation key is already in use.');
        return serializeOperation(existing);
      }

      const productIds = lines.map((line) => line.productId);
      await assertStockPostingOrder(tx, [warehouseId], productIds, postingDate);
      const count = await tx.inventoryProduct.count({ where: { id: { in: productIds }, organizationId } });
      if (count !== lines.length) throw new BadRequestException('Select stock products within this organization.');
      const balances = await tx.warehouseStock.findMany({ where: { warehouseId, productId: { in: productIds } } });
      const byProduct = new Map(balances.map((balance) => [balance.productId, balance]));
      const valued = lines.map((line) => {
        const balance = byProduct.get(line.productId);
        const quantityBeforeMilli = balance?.quantityMilli ?? 0n;
        const currentValue = balance?.stockValueMinor ?? 0n;
        if (!('quantityMilli' in line) && quantityBeforeMilli !== BigInt(line.expectedQuantityMilli)) {
          throw new ConflictException('Stock changed after the count started. Review the current balance.');
        }
        const quantityAfterMilli = 'quantityMilli' in line
          ? quantityBeforeMilli - BigInt(line.quantityMilli)
          : BigInt(line.countedQuantityMilli);
        if (quantityAfterMilli < 0n) throw new ConflictException('The warehouse has insufficient stock.');
        const delta = quantityAfterMilli - quantityBeforeMilli;
        const cost = 'unitCostMinor' in line ? line.unitCostMinor : undefined;
        const addedToEmptyStock = quantityBeforeMilli === 0n && delta > 0n;
        if (addedToEmptyStock !== (cost !== undefined)) {
          throw new BadRequestException('Provide a unit cost only when a count adds previously unvalued stock.');
        }
        const magnitude = delta < 0n ? -delta : delta;
        const value = addedToEmptyStock
          ? (BigInt(cost!) * magnitude + 500n) / 1000n
          : prorateStockValue(currentValue, magnitude, quantityBeforeMilli);
        const valuationDeltaMinor = delta < 0n ? -value : value;
        if (currentValue + valuationDeltaMinor > maxStoredValue) {
          throw new BadRequestException('The resulting inventory value exceeds the supported range.');
        }
        return { productId: line.productId, quantityBeforeMilli, quantityAfterMilli, valuationDeltaMinor };
      });

      const gain = valued.reduce((total, line) => total + (line.valuationDeltaMinor > 0n ? line.valuationDeltaMinor : 0n), 0n);
      const loss = valued.reduce((total, line) => total - (line.valuationDeltaMinor < 0n ? line.valuationDeltaMinor : 0n), 0n);
      if (gain + loss > maxStoredValue) throw new BadRequestException('The journal exceeds the supported value range.');
      const accounts: InternalAccountingLineInput[] = [];
      if (gain > 0n) accounts.push({ accountCode: '1200', debitPaise: gain }, { accountCode: '6130', creditPaise: gain });
      if (loss > 0n) accounts.push({ accountCode: kind === 'ISSUE' ? '6120' : '6130', debitPaise: loss },
        { accountCode: '1200', creditPaise: loss });

      const id = randomUUID();
      let journalId: string | null = null;
      if (accounts.length) {
        const journal = await this.posting.postInternalEventInTx(tx, {
          organizationId, branchId, actorUserId, legalEntityId, sourceModule: 'inventory',
          sourceType: kind === 'ISSUE' ? 'STOCK_ISSUE' : 'STOCK_COUNT', sourceEntityType: 'STOCK_OPERATION',
          sourceEntityId: id, idempotencyKey: `stock-op:${id}`, postingDate: dto.postingDate,
          description: kind === 'ISSUE' ? 'Inventory issued for use' : 'Physical inventory count adjustment',
          lines: accounts,
        });
        journalId = journal.journal.id;
      } else {
        await this.fiscal.resolvePeriodForPostingTx(tx, legalEntityId, postingDate);
      }

      const operation = await tx.stockOperation.create({
        data: {
          id, warehouseId, actorUserId, kind, idempotencyKey: dto.idempotencyKey,
          requestHash, reason, postingDate, journalId, lines: { create: valued },
        },
        include: operationDetails,
      });
      for (const line of operation.lines) {
        const quantityDeltaMilli = line.quantityAfterMilli - line.quantityBeforeMilli;
        if (quantityDeltaMilli === 0n) continue;
        const stockValueMinor = (byProduct.get(line.productId)?.stockValueMinor ?? 0n) + line.valuationDeltaMinor;
        await tx.warehouseStock.upsert({
          where: { warehouseId_productId: { warehouseId, productId: line.productId } },
          create: { warehouseId, productId: line.productId, quantityMilli: line.quantityAfterMilli, stockValueMinor },
          update: { quantityMilli: line.quantityAfterMilli, stockValueMinor },
        });
        await tx.stockMovement.create({
          data: {
            warehouseId, productId: line.productId, operationLineId: line.id,
            kind: kind === 'ISSUE' ? 'STOCK_ISSUE' : 'COUNT_ADJUSTMENT', postingDate,
            quantityDeltaMilli, valuationDeltaMinor: line.valuationDeltaMinor,
          },
        });
      }
      await this.audit.record({
        organizationId, branchId, actorUserId, action: `STOCK_${kind}_POSTED`, resourceType: 'STOCK_OPERATION',
        resourceId: id, metadata: { warehouseId, journalId },
      }, tx);
      return serializeOperation(operation);
    });
  }
}
