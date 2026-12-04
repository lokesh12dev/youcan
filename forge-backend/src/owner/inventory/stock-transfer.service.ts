import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, StockMovement } from '@prisma/client';
import { createHash, randomUUID } from 'node:crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { AccountingPostingService } from '../accounting/accounting-posting.service';
import { parseIsoDateStrict } from '../accounting/accounting.types';
import { FiscalPeriodService } from '../accounting/fiscal-period.service';
import { OwnerAuditService } from '../audit/owner-audit.service';
import { OwnerResolvedContext } from '../rbac/owner-rbac.decorator';
import { assertStockPostingOrder, lockWarehouses, prorateStockValue } from './stock-locks';
import { CreateStockTransferDto } from './stock-transfer.dto';

const transferDetails = {
  movements: { orderBy: [{ productId: 'asc' as const }, { kind: 'asc' as const }] },
} satisfies Prisma.InventoryTransferInclude;

function serializeMovement({ quantityDeltaMilli, valuationDeltaMinor, ...movement }: StockMovement) {
  return { ...movement, quantityDeltaMilli: quantityDeltaMilli.toString(), valuationDeltaMinor: valuationDeltaMinor.toString() };
}

function serializeTransfer({
  idempotencyKey: _key, requestHash: _hash, totalValueMinor, movements, ...transfer
}: Prisma.InventoryTransferGetPayload<{ include: typeof transferDetails }>) {
  return { ...transfer, totalValueMinor: totalValueMinor.toString(), movements: movements.map(serializeMovement) };
}

@Injectable()
export class StockTransferService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: OwnerAuditService,
    private readonly posting: AccountingPostingService,
    private readonly fiscal: FiscalPeriodService,
  ) {}

  async transfer(scope: OwnerResolvedContext, sourceWarehouseId: string, actorUserId: string, dto: CreateStockTransferDto) {
    if (sourceWarehouseId === dto.destinationWarehouseId) {
      throw new BadRequestException('Source and destination warehouses must differ.');
    }
    const postingDate = parseIsoDateStrict(dto.postingDate);
    const note = dto.note?.trim() || null;
    const lines = dto.lines.map(({ productId, quantityMilli }) => ({ productId, quantityMilli }))
      .sort((a, b) => a.productId.localeCompare(b.productId));
    const requestHash = createHash('sha256').update(JSON.stringify({
      destinationWarehouseId: dto.destinationWarehouseId, postingDate, note, lines,
    })).digest('hex');

    return this.prisma.$transaction(async (tx) => {
      const [source, destination] = await Promise.all([
        this.warehouse(tx, scope.organizationId, sourceWarehouseId, scope.branchId),
        this.warehouse(tx, scope.organizationId, dto.destinationWarehouseId),
      ]);
      if (!scope.hasAllBranchAccess && !scope.allowedBranchIds.includes(destination.branchId)) {
        throw new ForbiddenException('Stock transfers require inventory write access to both branches.');
      }
      if (source.branch.legalEntityId !== destination.branch.legalEntityId) {
        throw new BadRequestException('Stock transfers require warehouses in the same legal entity.');
      }
      const warehouseIds = [source.id, destination.id];
      await lockWarehouses(tx, warehouseIds);
      const existing = await tx.inventoryTransfer.findUnique({
        where: { sourceWarehouseId_idempotencyKey: { sourceWarehouseId, idempotencyKey: dto.idempotencyKey } },
        include: transferDetails,
      });
      if (existing) {
        if (existing.requestHash !== requestHash) throw new ConflictException('Stock transfer key is already in use.');
        return serializeTransfer(existing);
      }
      const productIds = lines.map((line) => line.productId);
      await assertStockPostingOrder(tx, warehouseIds, productIds, postingDate);
      const stock = await tx.warehouseStock.findMany({
        where: { warehouseId: source.id, productId: { in: productIds } },
      });
      const sourceByProduct = new Map(stock.map((row) => [row.productId, row]));
      const valued = lines.map((line) => {
        const quantity = BigInt(line.quantityMilli);
        const balance = sourceByProduct.get(line.productId);
        if (!balance || balance.quantityMilli < quantity) {
          throw new ConflictException('The source warehouse has insufficient stock.');
        }
        const value = prorateStockValue(balance.stockValueMinor, quantity, balance.quantityMilli);
        return { productId: line.productId, quantity, value };
      });
      const totalValueMinor = valued.reduce((sum, line) => sum + line.value, 0n);

      const id = randomUUID();
      const legalEntityId = source.branch.legalEntityId;
      let journalId: string | null = null;
      if (source.branchId === destination.branchId || totalValueMinor === 0n) {
        await this.fiscal.resolvePeriodForPostingTx(tx, legalEntityId, postingDate);
      } else {
        const journal = await this.posting.postInternalEventInTx(tx, {
          organizationId: scope.organizationId, legalEntityId, actorUserId,
          sourceModule: 'inventory', sourceType: 'STOCK_TRANSFER', sourceEntityType: 'INVENTORY_TRANSFER',
          sourceEntityId: id, idempotencyKey: `stock-transfer:${id}`, postingDate: dto.postingDate,
          description: 'Inventory value transferred between branches',
          lines: [
            { accountCode: '1200', branchId: destination.branchId, debitPaise: totalValueMinor },
            { accountCode: '1200', branchId: source.branchId, creditPaise: totalValueMinor },
          ],
        });
        journalId = journal.journal.id;
      }

      const transfer = await tx.inventoryTransfer.create({
        data: {
          id, sourceWarehouseId, destinationWarehouseId: destination.id, actorUserId,
          idempotencyKey: dto.idempotencyKey, requestHash, postingDate, note, totalValueMinor, journalId,
          movements: {
            createMany: { data: valued.flatMap(({ productId, quantity, value }) => [
              { warehouseId: source.id, productId, kind: 'TRANSFER_OUT', postingDate, quantityDeltaMilli: -quantity, valuationDeltaMinor: -value },
              { warehouseId: destination.id, productId, kind: 'TRANSFER_IN', postingDate, quantityDeltaMilli: quantity, valuationDeltaMinor: value },
            ]) },
          },
        },
        include: transferDetails,
      });
      for (const { productId, quantity, value } of valued) {
        await tx.warehouseStock.update({
          where: { warehouseId_productId: { warehouseId: source.id, productId } },
          data: { quantityMilli: { decrement: quantity }, stockValueMinor: { decrement: value } },
        });
        await tx.warehouseStock.upsert({
          where: { warehouseId_productId: { warehouseId: destination.id, productId } },
          create: { warehouseId: destination.id, productId, quantityMilli: quantity, stockValueMinor: value },
          update: { quantityMilli: { increment: quantity }, stockValueMinor: { increment: value } },
        });
      }
      await this.audit.record({
        organizationId: scope.organizationId, branchId: source.branchId, actorUserId,
        action: 'STOCK_TRANSFER_POSTED', resourceType: 'INVENTORY_TRANSFER', resourceId: id,
        metadata: { sourceWarehouseId, destinationWarehouseId: destination.id, destinationBranchId: destination.branchId, journalId },
      }, tx);
      return serializeTransfer(transfer);
    });
  }

  async listMovements(organizationId: string, branchId: string, warehouseId: string, after?: string) {
    await this.warehouse(this.prisma, organizationId, warehouseId, branchId);
    const movements = await this.prisma.stockMovement.findMany({
      where: { warehouseId, id: after ? { gt: after } : undefined }, orderBy: { id: 'asc' }, take: 101,
    });
    return {
      items: movements.slice(0, 100).map(serializeMovement),
      nextCursor: movements[100] ? movements[99].id : null,
    };
  }

  private async warehouse(
    tx: Prisma.TransactionClient, organizationId: string, warehouseId: string, branchId?: string,
  ) {
    const warehouse = await tx.inventoryWarehouse.findFirst({
      where: { organizationId, id: warehouseId, branchId },
      select: { id: true, branchId: true, branch: { select: { legalEntityId: true } } },
    });
    if (!warehouse) throw new NotFoundException('Warehouse is unavailable in the requested scope.');
    return warehouse;
  }
}
