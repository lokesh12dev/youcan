import { ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

export async function lockWarehouses(tx: Prisma.TransactionClient, warehouseIds: string[]) {
  for (const id of [...warehouseIds].sort()) {
    const key = `forge-stock:warehouse:${id}`;
    await tx.$queryRaw`SELECT 1 FROM (SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))) AS lock`;
  }
}

export async function assertStockPostingOrder(
  tx: Prisma.TransactionClient, warehouseIds: string[], productIds: string[], postingDate: Date,
) {
  const later = await tx.stockMovement.findFirst({
    where: {
      warehouseId: { in: warehouseIds }, productId: { in: productIds }, postingDate: { gt: postingDate },
    },
    select: { id: true },
  });
  if (later) {
    throw new ConflictException('A stock movement for a selected product has a later posting date.');
  }
}

export function prorateStockValue(stockValue: bigint, quantity: bigint, available: bigint) {
  return available === 0n ? 0n : (stockValue * quantity + available / 2n) / available;
}
