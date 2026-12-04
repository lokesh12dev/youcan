import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { createHash, randomUUID } from 'node:crypto';
import { MoneyHelper } from '../../common/money/money.helper';
import { PrismaService } from '../../prisma/prisma.service';
import { AccountingPostingService, InternalAccountingLineInput } from '../accounting/accounting-posting.service';
import { parseIsoDateStrict } from '../accounting/accounting.types';
import { OwnerAuditService } from '../audit/owner-audit.service';
import { allocateOperationalNumberTx } from '../finance/finance.helpers';
import { inventoryTax } from './inventory-tax';
import { assertStockPostingOrder, lockWarehouses, prorateStockValue } from './stock-locks';
import { CreateRetailSaleDto } from './retail-sale.dto';

type RetailScope = { organizationId: string; branchId: string; warehouseId: string };
const saleDetails = { lines: { orderBy: { sku: 'asc' as const } } } satisfies Prisma.RetailSaleInclude;

function serializeSale({
  idempotencyKey: _key, requestHash: _hash, totalMinor, cogsMinor, taxMinor, lines, ...sale
}: Prisma.RetailSaleGetPayload<{ include: typeof saleDetails }>) {
  return {
    ...sale, totalMinor: totalMinor.toString(), cogsMinor: cogsMinor.toString(), taxMinor: taxMinor.toString(),
    lines: lines.map(({ totalMinor: revenue, cogsMinor: cost, unitPriceMinor, taxMinor: tax, ...line }) => ({
      ...line, totalMinor: revenue.toString(), cogsMinor: cost.toString(), unitPriceMinor: unitPriceMinor.toString(), taxMinor: tax.toString(),
    })),
  };
}

@Injectable()
export class RetailSaleService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: OwnerAuditService,
    private readonly posting: AccountingPostingService,
  ) {}

  async post(scope: RetailScope, actorUserId: string, dto: CreateRetailSaleDto) {
    const { warehouseId, organizationId, branchId } = scope;
    const postingDate = parseIsoDateStrict(dto.postingDate);
    const paymentReference = dto.paymentReference?.trim() || null;
    const lines = dto.lines.map(({ productId, quantityMilli, unitPriceMinor, taxCodeId }) => ({
      productId, quantityMilli, unitPriceMinor, taxCodeId: taxCodeId ?? null,
    }))
      .sort((a, b) => a.productId.localeCompare(b.productId));
    const requestHash = createHash('sha256').update(JSON.stringify({
      financialAccountId: dto.financialAccountId, postingDate, paymentReference,
      lines: lines.map(({ taxCodeId, ...line }) => taxCodeId ? { ...line, taxCodeId } : line),
    })).digest('hex');

    return this.prisma.$transaction(async (tx) => {
      const warehouse = await this.warehouse(tx, scope);
      await lockWarehouses(tx, [warehouseId]);
      const prior = await tx.retailSale.findUnique({
        where: { warehouseId_idempotencyKey: { warehouseId, idempotencyKey: dto.idempotencyKey } },
        include: saleDetails,
      });
      if (prior) {
        if (prior.requestHash !== requestHash) throw new ConflictException('Retail sale key is already in use.');
        return serializeSale(prior);
      }

      const legalEntityId = warehouse.branch.legalEntityId;
      const currency = warehouse.branch.organization.baseCurrency;
      const financialAccount = await tx.bankAccountProfile.findFirst({
        where: {
          id: dto.financialAccountId, organizationId, legalEntityId, currency, isActive: true,
          OR: [{ branchId: null }, { branchId }],
          glAccount: { accountType: 'ASSET', isActive: true, OR: [{ isBankAccount: true }, { isCashAccount: true }] },
        },
        select: { id: true, glAccount: { select: { code: true } } },
      });
      if (!financialAccount) throw new BadRequestException('Select a valid cash or bank account in this branch or legal entity.');
      const productIds = lines.map((line) => line.productId);
      await assertStockPostingOrder(tx, [warehouseId], productIds, postingDate);
      const balances = await tx.warehouseStock.findMany({
        where: { warehouseId, productId: { in: productIds }, product: { organizationId } },
        include: { product: { select: { sku: true, name: true } } },
      });
      const stock = new Map(balances.map((balance) => [balance.productId, balance]));
      const saleLines = lines.map((line) => {
        const balance = stock.get(line.productId);
        const quantity = BigInt(line.quantityMilli);
        if (!balance || balance.quantityMilli < quantity) {
          throw new ConflictException('The warehouse has insufficient stock for this sale.');
        }
        const unitPriceMinor = BigInt(line.unitPriceMinor);
        return {
          productId: line.productId, sku: balance.product.sku, productName: balance.product.name,
          quantityMilli: line.quantityMilli, unitPriceMinor, taxCodeId: line.taxCodeId,
          totalMinor: MoneyHelper.roundHalfUpDivision(unitPriceMinor * quantity, 1000n),
          cogsMinor: prorateStockValue(balance.stockValueMinor, quantity, balance.quantityMilli),
        };
      });
      const revenue = saleLines.reduce((sum, line) => sum + line.totalMinor, 0n);
      const { amounts, journalLines: taxLines, totalTax } = await inventoryTax(tx, legalEntityId, 'OUTPUT',
        saleLines.map((line) => ({ taxCodeId: line.taxCodeId, netMinor: line.totalMinor })));
      const totalMinor = revenue + totalTax;
      const cogsMinor = saleLines.reduce((sum, line) => sum + line.cogsMinor, 0n);
      if (revenue <= 0n || totalMinor + cogsMinor > 9_223_372_036_854_775_807n) {
        throw new BadRequestException('Retail sale total or journal amount is outside the supported range.');
      }
      const id = randomUUID();
      const documentNumber = await allocateOperationalNumberTx(tx, organizationId, legalEntityId, 'RTL', 'RTL');
      const journalLines: InternalAccountingLineInput[] = [
        { accountCode: financialAccount.glAccount.code, debitPaise: totalMinor },
        { accountCode: '4110', creditPaise: revenue },
        ...taxLines,
      ];
      if (cogsMinor > 0n) journalLines.push(
        { accountCode: '5010', debitPaise: cogsMinor }, { accountCode: '1200', creditPaise: cogsMinor },
      );
      const journal = await this.posting.postInternalEventInTx(tx, {
        organizationId, legalEntityId, branchId, actorUserId, documentNumber,
        sourceModule: 'inventory', sourceType: 'RETAIL_SALE', sourceEntityType: 'RETAIL_SALE',
        sourceEntityId: id, idempotencyKey: `retail-sale:${id}`, postingDate: dto.postingDate,
        description: `Retail sale ${documentNumber}`, referenceNumber: paymentReference ?? undefined,
        lines: journalLines,
      });
      const sale = await tx.retailSale.create({
        data: {
          id, warehouseId, financialAccountId: financialAccount.id, actorUserId, documentNumber,
          idempotencyKey: dto.idempotencyKey, requestHash, postingDate, paymentReference,
          currency, totalMinor, cogsMinor, taxMinor: totalTax, journalId: journal.journal.id,
          lines: { create: saleLines.map((line, index) => ({
            ...line, taxMinor: amounts[index], totalMinor: line.totalMinor + amounts[index],
          })) },
        },
        include: saleDetails,
      });

      for (const line of sale.lines) {
        const quantity = BigInt(line.quantityMilli);
        await tx.warehouseStock.update({
          where: { warehouseId_productId: { warehouseId, productId: line.productId } },
          data: { quantityMilli: { decrement: quantity }, stockValueMinor: { decrement: line.cogsMinor } },
        });
        await tx.stockMovement.create({
          data: {
            warehouseId, productId: line.productId, retailSaleLineId: line.id, kind: 'RETAIL_SALE', postingDate,
            quantityDeltaMilli: -quantity, valuationDeltaMinor: -line.cogsMinor,
          },
        });
      }
      await this.audit.record({
        organizationId, branchId, actorUserId, action: 'RETAIL_SALE_POSTED', resourceType: 'RETAIL_SALE',
        resourceId: id, metadata: { warehouseId, journalId: sale.journalId, documentNumber },
      }, tx);
      return serializeSale(sale);
    });
  }

  async list(scope: RetailScope, after?: string) {
    await this.warehouse(this.prisma, scope);
    const rows = await this.prisma.retailSale.findMany({
      where: { warehouseId: scope.warehouseId, id: after ? { gt: after } : undefined },
      orderBy: { id: 'asc' }, take: 101, include: saleDetails,
    });
    return { items: rows.slice(0, 100).map(serializeSale), nextCursor: rows[100] ? rows[99].id : null };
  }

  private async warehouse(tx: Prisma.TransactionClient, { warehouseId, organizationId, branchId }: RetailScope) {
    const warehouse = await tx.inventoryWarehouse.findFirst({
      where: { id: warehouseId, organizationId, branchId },
      select: { branch: { select: { legalEntityId: true, organization: { select: { baseCurrency: true } } } } },
    });
    if (!warehouse) throw new NotFoundException('Warehouse was not found in this branch.');
    return warehouse;
  }
}
