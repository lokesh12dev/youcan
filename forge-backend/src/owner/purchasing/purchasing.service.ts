import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { createHash } from 'node:crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { OwnerAuditService } from '../audit/owner-audit.service';
import { CreatePurchaseRequestDto, DecidePurchaseDto, IssuePurchaseOrderDto, PurchaseListQuery } from './purchasing.dto';

type PurchaseScope = { organizationId: string; branchId: string };
const requestDetails = {
  lines: { orderBy: { sku: 'asc' as const } },
  order: { include: { lines: { orderBy: { requestLineId: 'asc' as const } } } },
} satisfies Prisma.PurchaseRequestInclude;
type PurchaseRequest = Prisma.PurchaseRequestGetPayload<{ include: typeof requestDetails }>;

function fingerprint(value: object) {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

function serializeRequest({
  idempotencyKey: _key, requestHash: _hash, order, ...request
}: PurchaseRequest) {
  if (!order) return { ...request, order: null };
  const { orderHash: _orderHash, totalMinor, lines, ...orderFields } = order;
  return {
    ...request,
    order: {
      ...orderFields,
      status: 'ORDERED',
      totalMinor: totalMinor.toString(),
      lines: lines.map(({ unitPriceMinor, lineTotalMinor, ...line }) => ({
        ...line, unitPriceMinor: unitPriceMinor.toString(), lineTotalMinor: lineTotalMinor.toString(),
      })),
    },
  };
}

@Injectable()
export class PurchasingService {
  constructor(private readonly prisma: PrismaService, private readonly audit: OwnerAuditService) {}

  async list(scope: PurchaseScope, query: PurchaseListQuery) {
    const rows = await this.prisma.purchaseRequest.findMany({
      where: { ...scope, status: query.status, id: query.after ? { gt: query.after } : undefined },
      orderBy: { id: 'asc' }, take: query.limit + 1, include: requestDetails,
    });
    const items = rows.slice(0, query.limit).map(serializeRequest);
    return { items, nextCursor: rows.length > query.limit ? items[query.limit - 1].id : null };
  }

  async get(scope: PurchaseScope, id: string) {
    return serializeRequest(await this.find(this.prisma, scope, id));
  }

  async submit(scope: PurchaseScope, actor: string, dto: CreatePurchaseRequestDto) {
    const notes = dto.notes?.trim() || null;
    const lines = dto.lines.map(({ productId, quantityMilli }) => ({ productId, quantityMilli }))
      .sort((a, b) => a.productId.localeCompare(b.productId));
    const requestHash = fingerprint({ notes, lines });

    return this.prisma.$transaction(async (tx) => {
      await this.lock(tx, scope.branchId, dto.idempotencyKey);
      const existing = await tx.purchaseRequest.findUnique({
        where: { branchId_idempotencyKey: { branchId: scope.branchId, idempotencyKey: dto.idempotencyKey } },
        include: requestDetails,
      });
      if (existing) {
        if (existing.organizationId !== scope.organizationId || existing.requestedById !== actor ||
            existing.requestHash !== requestHash) {
          throw new ConflictException('Purchase request key is already in use.');
        }
        return serializeRequest(existing);
      }

      const products = await tx.inventoryProduct.findMany({
        where: { organizationId: scope.organizationId, id: { in: lines.map((row) => row.productId) } },
      });
      const catalog = new Map(products.map((product) => [product.id, product]));
      if (catalog.size !== lines.length) throw new BadRequestException('Select products from this organization.');
      const created = await tx.purchaseRequest.create({
        data: {
          ...scope, requestedById: actor, notes, idempotencyKey: dto.idempotencyKey, requestHash,
          lines: {
            create: lines.map((row) => {
              const { sku, name, unit } = catalog.get(row.productId)!;
              return { ...row, sku, productName: name, unit };
            }),
          },
        },
        include: requestDetails,
      });
      await this.audit.record({
        ...scope, actorUserId: actor, action: 'PURCHASE_REQUEST_SUBMITTED',
        resourceType: 'PURCHASE_REQUEST', resourceId: created.id,
      }, tx);
      return serializeRequest(created);
    });
  }

  async decide(scope: PurchaseScope, actor: string, id: string, dto: DecidePurchaseDto) {
    const reason = dto.reason?.trim() || null;
    if (dto.status === 'REJECTED' && !reason) throw new BadRequestException('A rejection reason is required.');

    return this.prisma.$transaction(async (tx) => {
      await this.lock(tx, 'purchase-request', id);
      const request = await this.find(tx, scope, id);
      if ((request.status === dto.status || (request.status === 'ORDERED' && dto.status === 'APPROVED')) &&
          request.decidedById === actor && request.decisionReason === reason) return serializeRequest(request);
      if (request.status !== 'SUBMITTED') throw new ConflictException('Purchase request was already decided.');

      const updated = await tx.purchaseRequest.update({
        where: { id },
        data: { status: dto.status, decisionReason: reason, decidedById: actor, decidedAt: new Date() },
        include: requestDetails,
      });
      await this.audit.record({
        ...scope, actorUserId: actor, action: `PURCHASE_REQUEST_${dto.status}`,
        resourceType: 'PURCHASE_REQUEST', resourceId: id,
      }, tx);
      return serializeRequest(updated);
    });
  }

  async issue(scope: PurchaseScope, actor: string, id: string, dto: IssuePurchaseOrderDto) {
    const prices = dto.lines.map(({ requestLineId, unitPriceMinor }) => ({ requestLineId, unitPriceMinor }))
      .sort((a, b) => a.requestLineId.localeCompare(b.requestLineId));
    const orderHash = fingerprint({ supplierId: dto.supplierId, prices });

    return this.prisma.$transaction(async (tx) => {
      await this.lock(tx, 'purchase-request', id);
      const request = await this.find(tx, scope, id);
      if (request.order) {
        if (request.order.orderHash !== orderHash) throw new ConflictException('A different purchase order exists.');
        return serializeRequest(request).order;
      }
      if (request.status !== 'APPROVED') throw new ConflictException('Approve the purchase request before ordering.');

      const branch = await tx.branch.findFirstOrThrow({
        where: { id: scope.branchId, organizationId: scope.organizationId },
        select: { legalEntityId: true, organization: { select: { baseCurrency: true } } },
      });
      const supplier = await tx.supplierContact.findFirst({
        where: {
          id: dto.supplierId, organizationId: scope.organizationId,
          legalEntityId: branch.legalEntityId, isActive: true,
        },
        select: { id: true, name: true },
      });
      if (!supplier) throw new BadRequestException('Select an active supplier from this branch’s legal entity.');
      const priceByLine = new Map(prices.map((line) => [line.requestLineId, line.unitPriceMinor]));
      if (prices.length !== request.lines.length || request.lines.some((line) => !priceByLine.has(line.id))) {
        throw new BadRequestException('Provide a unit price for every approved request line.');
      }
      const lines = request.lines.map((line) => {
        const unitPriceMinor = BigInt(priceByLine.get(line.id)!);
        const lineTotalMinor = (unitPriceMinor * BigInt(line.quantityMilli) + 500n) / 1000n;
        return { requestLineId: line.id, unitPriceMinor, lineTotalMinor };
      });
      const totalMinor = lines.reduce((total, line) => total + line.lineTotalMinor, 0n);
      const updated = await tx.purchaseRequest.update({
        where: { id },
        data: {
          status: 'ORDERED',
          order: {
            create: {
              supplierId: supplier.id, supplierName: supplier.name, orderHash, orderedById: actor,
              currency: branch.organization.baseCurrency, totalMinor, lines: { create: lines },
            },
          },
        },
        include: requestDetails,
      });
      await this.audit.record({
        ...scope, actorUserId: actor, action: 'PURCHASE_ORDER_ISSUED',
        resourceType: 'PURCHASE_ORDER', resourceId: updated.order!.id,
      }, tx);
      return serializeRequest(updated).order;
    });
  }

  private async find(db: Prisma.TransactionClient, scope: PurchaseScope, id: string) {
    const request = await db.purchaseRequest.findFirst({ where: { id, ...scope }, include: requestDetails });
    if (!request) throw new NotFoundException('Purchase request was not found in this branch.');
    return request;
  }

  private async lock(tx: Prisma.TransactionClient, scope: string, key: string) {
    const lockKey = `forge-purchasing:${scope}:${key}`;
    await tx.$queryRaw`SELECT 1 FROM (SELECT pg_advisory_xact_lock(hashtextextended(${lockKey}, 0))) AS lock`;
  }
}
