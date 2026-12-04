-- CreateEnum
CREATE TYPE "StockOperationKind" AS ENUM ('ISSUE', 'COUNT');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "JournalSourceType" ADD VALUE 'STOCK_ISSUE';
ALTER TYPE "JournalSourceType" ADD VALUE 'STOCK_COUNT';

-- AlterTable
ALTER TABLE "StockMovement" ADD COLUMN     "operationLineId" TEXT;

-- CreateTable
CREATE TABLE "StockOperation" (
    "id" TEXT NOT NULL,
    "warehouseId" TEXT NOT NULL,
    "actorUserId" TEXT NOT NULL,
    "kind" "StockOperationKind" NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "requestHash" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "postingDate" DATE NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "journalId" TEXT,

    CONSTRAINT "StockOperation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StockOperationLine" (
    "id" TEXT NOT NULL,
    "operationId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "quantityBeforeMilli" BIGINT NOT NULL,
    "quantityAfterMilli" BIGINT NOT NULL,
    "valuationDeltaMinor" BIGINT NOT NULL,

    CONSTRAINT "StockOperationLine_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "StockOperation_journalId_key" ON "StockOperation"("journalId");

-- CreateIndex
CREATE UNIQUE INDEX "StockOperation_warehouseId_idempotencyKey_key" ON "StockOperation"("warehouseId", "idempotencyKey");

-- CreateIndex
CREATE UNIQUE INDEX "StockOperationLine_operationId_productId_key" ON "StockOperationLine"("operationId", "productId");

-- CreateIndex
CREATE UNIQUE INDEX "StockMovement_operationLineId_key" ON "StockMovement"("operationLineId");

-- AddForeignKey
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_operationLineId_fkey" FOREIGN KEY ("operationLineId") REFERENCES "StockOperationLine"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockOperation" ADD CONSTRAINT "StockOperation_warehouseId_fkey" FOREIGN KEY ("warehouseId") REFERENCES "InventoryWarehouse"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockOperation" ADD CONSTRAINT "StockOperation_actorUserId_fkey" FOREIGN KEY ("actorUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockOperation" ADD CONSTRAINT "StockOperation_journalId_fkey" FOREIGN KEY ("journalId") REFERENCES "JournalEntry"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockOperationLine" ADD CONSTRAINT "StockOperationLine_operationId_fkey" FOREIGN KEY ("operationId") REFERENCES "StockOperation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockOperationLine" ADD CONSTRAINT "StockOperationLine_productId_fkey" FOREIGN KEY ("productId") REFERENCES "InventoryProduct"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

INSERT INTO "Account" (
  "id", "organizationId", "legalEntityId", "groupId", "code", "name",
  "accountType", "subType", "normalBalance", "isSystem", "allowManualPosting", "currency", "displayOrder", "updatedAt"
)
SELECT gen_random_uuid()::text, ag."organizationId", ag."legalEntityId", ag."id",
       accounts.code, accounts.name, 'EXPENSE', accounts.subtype, 'DEBIT', true, false,
       o."baseCurrency", accounts.code::int, NOW()
FROM "AccountGroup" ag
JOIN "Organization" o ON o."id" = ag."organizationId"
CROSS JOIN (VALUES
  ('6120', 'Inventory Consumption', 'INVENTORY_CONSUMPTION'),
  ('6130', 'Inventory Count Variance', 'INVENTORY_VARIANCE')
) accounts(code, name, subtype)
WHERE ag."code" = '6000'
ON CONFLICT ("legalEntityId", "code") DO NOTHING;

ALTER TABLE "StockOperationLine" ADD CONSTRAINT "StockOperationLine_nonnegative_quantity"
  CHECK ("quantityBeforeMilli" >= 0 AND "quantityAfterMilli" >= 0);
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_operation_consistency" CHECK (
  ("kind" <> 'STOCK_ISSUE' OR ("operationLineId" IS NOT NULL AND "quantityDeltaMilli" < 0 AND "valuationDeltaMinor" <= 0))
  AND ("kind" <> 'COUNT_ADJUSTMENT' OR ("operationLineId" IS NOT NULL AND (
    ("quantityDeltaMilli" > 0 AND "valuationDeltaMinor" >= 0) OR ("quantityDeltaMilli" < 0 AND "valuationDeltaMinor" <= 0)
  )))
);
