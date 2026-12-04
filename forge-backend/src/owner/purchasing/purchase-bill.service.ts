import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { createHash, randomUUID } from 'node:crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { AccountingPostingService } from '../accounting/accounting-posting.service';
import { parseIsoDateStrict } from '../accounting/accounting.types';
import { OwnerAuditService } from '../audit/owner-audit.service';
import { allocateOperationalNumberTx } from '../finance/finance.helpers';
import { inventoryTax } from '../inventory/inventory-tax';
import { lockSupplierPurchasing } from './purchase-locks';
import { CreatePurchaseBillDto } from './purchase-bill.dto';

type BillScope = { organizationId: string; branchId: string };
const billDetails = {
  lines: { orderBy: { receiptLineId: 'asc' as const } },
  payable: { select: { documentNumber: true, outstandingPaise: true, status: true } },
} satisfies Prisma.PurchaseBillInclude;
type Bill = Prisma.PurchaseBillGetPayload<{ include: typeof billDetails }>;

function serializeBill({
  idempotencyKey: _key, requestHash: _hash, supplierInvoiceKey: _invoiceKey,
  netMinor, taxMinor, lines, payable, ...bill
}: Bill) {
  return {
    ...bill,
    netMinor: netMinor.toString(), taxMinor: taxMinor.toString(), totalMinor: (netMinor + taxMinor).toString(),
    status: 'POSTED',
    payable: {
      documentNumber: payable.documentNumber, status: payable.status,
      outstandingMinor: payable.outstandingPaise.toString(),
    },
    lines: lines.map(({ invoicedUnitPriceMinor, netMinor: lineNet, taxMinor: lineTax, ...line }) => ({
      ...line, invoicedUnitPriceMinor: invoicedUnitPriceMinor.toString(), netMinor: lineNet.toString(), taxMinor: lineTax.toString(),
    })),
  };
}

@Injectable()
export class PurchaseBillService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: OwnerAuditService,
    private readonly posting: AccountingPostingService,
  ) {}

  async post(scope: BillScope, orderId: string, actorUserId: string, dto: CreatePurchaseBillDto) {
    const supplierInvoiceNumber = dto.supplierInvoiceNumber.normalize('NFKC').trim();
    if (!supplierInvoiceNumber || supplierInvoiceNumber.length > 100 ||
        /[\u0000-\u001f\u007f]/.test(supplierInvoiceNumber)) {
      throw new BadRequestException('A valid supplier invoice number is required.');
    }
    const supplierInvoiceKey = supplierInvoiceNumber.toLowerCase();
    const invoiceDate = parseIsoDateStrict(dto.invoiceDate);
    const dueDate = parseIsoDateStrict(dto.dueDate);
    const postingDate = parseIsoDateStrict(dto.postingDate);
    if (dueDate < invoiceDate || postingDate < invoiceDate) {
      throw new BadRequestException('Due date and posting date must be on or after the invoice date.');
    }
    const lines = dto.lines.map(({ receiptLineId, quantityMilli, unitPriceMinor, netMinor, taxCodeId, taxMinor }) => ({
      receiptLineId, quantityMilli, unitPriceMinor, netMinor, taxCodeId: taxCodeId ?? null, taxMinor: taxMinor ?? '0',
    })).sort((a, b) => a.receiptLineId.localeCompare(b.receiptLineId));
    const inputTotal = BigInt(dto.totalMinor);
    const requestHash = createHash('sha256').update(JSON.stringify({
      supplierInvoiceKey, invoiceDate, dueDate, postingDate, totalMinor: dto.totalMinor,
      lines: lines.map(({ taxCodeId, taxMinor, ...line }) => taxCodeId || taxMinor !== '0'
        ? { ...line, taxCodeId, taxMinor } : line),
    })).digest('hex');

    return this.prisma.$transaction(async (tx) => {
      const order = await this.loadOrder(tx, scope, orderId);
      await lockSupplierPurchasing(tx, order.supplierId);
      const existing = await tx.purchaseBill.findUnique({
        where: { orderId_idempotencyKey: { orderId, idempotencyKey: dto.idempotencyKey } },
        include: billDetails,
      });
      if (existing) {
        if (existing.requestHash !== requestHash) throw new ConflictException('Purchase bill key is already in use.');
        return serializeBill(existing);
      }
      const priorInvoice = await tx.purchaseBill.findUnique({
        where: { supplierId_supplierInvoiceKey: { supplierId: order.supplierId, supplierInvoiceKey } },
        select: { id: true },
      });
      if (priorInvoice) throw new ConflictException('This supplier invoice has already been posted.');

      const received = await tx.goodsReceiptLine.findMany({
        where: { id: { in: lines.map((line) => line.receiptLineId) }, receipt: { orderId } },
        select: {
          id: true, quantityMilli: true, receivedCostMinor: true,
          billLine: { select: { id: true } },
          orderLine: { select: { unitPriceMinor: true } },
          receipt: { select: { receivedDate: true } },
        },
      });
      const receivedById = new Map(received.map((line) => [line.id, line]));
      if (received.length !== lines.length) throw new BadRequestException('Select receipt lines for this purchase order.');
      const receiptLineIds = lines.map((line) => line.receiptLineId);
      const returns = await tx.purchaseReturnLine.groupBy({
        by: ['receiptLineId'], where: { receiptLineId: { in: receiptLineIds } },
        _sum: { quantityMilli: true, vendorCreditMinor: true },
      });
      const laterReturn = await tx.purchaseReturnLine.findFirst({
        where: { receiptLineId: { in: receiptLineIds }, purchaseReturn: { postingDate: { gt: postingDate } } },
        select: { id: true },
      });
      if (laterReturn) throw new ConflictException('The bill posting date precedes a matched purchase return.');
      const returnedByLine = new Map(returns.map((line) => [line.receiptLineId, line._sum]));
      const matched = lines.map((line) => {
        const receiptLine = receivedById.get(line.receiptLineId)!;
        if (receiptLine.billLine) throw new ConflictException('One or more receipt lines have already been billed.');
        if (postingDate < receiptLine.receipt.receivedDate) {
          throw new ConflictException('The posting date may not precede the matched receipt.');
        }
        const returned = returnedByLine.get(line.receiptLineId);
        const matchedQuantity = receiptLine.quantityMilli - (returned?.quantityMilli ?? 0);
        const matchedCost = receiptLine.receivedCostMinor - (returned?.vendorCreditMinor ?? 0n);
        if (matchedQuantity !== line.quantityMilli ||
            receiptLine.orderLine.unitPriceMinor !== BigInt(line.unitPriceMinor) || matchedCost !== BigInt(line.netMinor)) {
          throw new ConflictException('Invoice quantity, unit price or amount differs from the matched order and receipt.');
        }
        return {
          receiptLineId: line.receiptLineId, invoicedQuantityMilli: line.quantityMilli,
          invoicedUnitPriceMinor: receiptLine.orderLine.unitPriceMinor, netMinor: matchedCost, taxCodeId: line.taxCodeId,
        };
      });
      const netMinor = matched.reduce((sum, line) => sum + line.netMinor, 0n);
      const legalEntityId = order.request.branch.legalEntityId;
      const { amounts, journalLines, totalTax } = await inventoryTax(tx, legalEntityId, 'INPUT', matched);
      const totalMinor = netMinor + totalTax;
      if (lines.some((line, index) => BigInt(line.taxMinor) !== amounts[index])) {
        throw new ConflictException('Invoice tax differs from the matched lines and selected tax codes.');
      }
      if (netMinor <= 0n || totalMinor !== inputTotal) {
        throw new ConflictException('Invoice total must equal the positive matched receipt cost plus tax.');
      }

      const documentNumber = await allocateOperationalNumberTx(tx, scope.organizationId, legalEntityId, 'PBL', 'PBL');
      const id = randomUUID();
      const journal = await this.posting.postInternalEventInTx(tx, {
        ...scope, actorUserId, legalEntityId, sourceModule: 'purchasing', sourceType: 'PURCHASE_BILL',
        sourceEntityType: 'PURCHASE_BILL', sourceEntityId: id, documentNumber,
        idempotencyKey: `purchase-bill:${id}`, postingDate: dto.postingDate,
        description: `Purchase bill ${documentNumber}`, referenceNumber: supplierInvoiceNumber,
        lines: [
          { accountCode: '2090', debitPaise: netMinor },
          ...journalLines,
          { accountCode: '2010', creditPaise: totalMinor },
        ],
      });
      const payable = await tx.payableDocument.create({
        data: {
          ...scope, legalEntityId, supplierId: order.supplierId, vendorName: order.supplierName,
          issueDate: postingDate, dueDate, documentNumber, totalPaise: totalMinor, outstandingPaise: totalMinor,
        },
      });
      const bill = await tx.purchaseBill.create({
        data: {
          id, orderId, supplierId: order.supplierId, payableId: payable.id, journalId: journal.journal.id,
          postedById: actorUserId, idempotencyKey: dto.idempotencyKey, requestHash,
          supplierInvoiceNumber, supplierInvoiceKey, invoiceDate, dueDate, postingDate, netMinor, taxMinor: totalTax,
          lines: { create: matched.map((line, index) => ({ ...line, taxMinor: amounts[index] })) },
        },
        include: billDetails,
      });
      await this.audit.record({
        ...scope, actorUserId, action: 'PURCHASE_BILL_POSTED', resourceType: 'PURCHASE_BILL', resourceId: bill.id,
        metadata: { orderId, payableId: payable.id, journalId: bill.journalId },
      }, tx);
      return serializeBill(bill);
    });
  }

  async list(scope: BillScope, orderId: string, after?: string) {
    await this.loadOrder(this.prisma, scope, orderId);
    const rows = await this.prisma.purchaseBill.findMany({
      where: { orderId, id: after ? { gt: after } : undefined },
      orderBy: { id: 'asc' }, take: 101, include: billDetails,
    });
    return { items: rows.slice(0, 100).map(serializeBill), nextCursor: rows[100] ? rows[99].id : null };
  }

  private async loadOrder(tx: Prisma.TransactionClient, scope: BillScope, orderId: string) {
    const order = await tx.purchaseOrder.findFirst({
      where: { id: orderId, request: scope },
      select: {
        supplierId: true, supplierName: true,
        request: { select: { branch: { select: { legalEntityId: true } } } },
      },
    });
    if (!order) throw new NotFoundException('Purchase order was not found in this branch.');
    return order;
  }
}
