import { Prisma } from '@prisma/client';

export async function lockSupplierPurchasing(tx: Prisma.TransactionClient, supplierId: string) {
  const key = `forge-purchase-bill:${supplierId}`;
  await tx.$queryRaw`SELECT 1 FROM (SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))) AS lock`;
}
