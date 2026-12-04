-- AlterEnum
ALTER TYPE "JournalSourceType" ADD VALUE 'STOCK_TRANSFER';

-- AlterTable
ALTER TABLE "StockMovement" ADD COLUMN     "transferId" TEXT;

-- CreateTable
CREATE TABLE "InventoryTransfer" (
    "id" TEXT NOT NULL,
    "sourceWarehouseId" TEXT NOT NULL,
    "destinationWarehouseId" TEXT NOT NULL,
    "actorUserId" TEXT NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "requestHash" TEXT NOT NULL,
    "postingDate" DATE NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "note" TEXT,
    "totalValueMinor" BIGINT NOT NULL,
    "journalId" TEXT,

    CONSTRAINT "InventoryTransfer_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "InventoryTransfer_journalId_key" ON "InventoryTransfer"("journalId");

-- CreateIndex
CREATE INDEX "InventoryTransfer_destinationWarehouseId_idx" ON "InventoryTransfer"("destinationWarehouseId");

-- CreateIndex
CREATE UNIQUE INDEX "InventoryTransfer_sourceWarehouseId_idempotencyKey_key" ON "InventoryTransfer"("sourceWarehouseId", "idempotencyKey");

-- CreateIndex
CREATE INDEX "StockMovement_warehouseId_id_idx" ON "StockMovement"("warehouseId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "StockMovement_transferId_productId_kind_key" ON "StockMovement"("transferId", "productId", "kind");

-- AddForeignKey
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_transferId_fkey" FOREIGN KEY ("transferId") REFERENCES "InventoryTransfer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InventoryTransfer" ADD CONSTRAINT "InventoryTransfer_sourceWarehouseId_fkey" FOREIGN KEY ("sourceWarehouseId") REFERENCES "InventoryWarehouse"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InventoryTransfer" ADD CONSTRAINT "InventoryTransfer_destinationWarehouseId_fkey" FOREIGN KEY ("destinationWarehouseId") REFERENCES "InventoryWarehouse"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InventoryTransfer" ADD CONSTRAINT "InventoryTransfer_actorUserId_fkey" FOREIGN KEY ("actorUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InventoryTransfer" ADD CONSTRAINT "InventoryTransfer_journalId_fkey" FOREIGN KEY ("journalId") REFERENCES "JournalEntry"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "InventoryTransfer" ADD CONSTRAINT "InventoryTransfer_valid" CHECK (
  "sourceWarehouseId" <> "destinationWarehouseId" AND "totalValueMinor" >= 0
);
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_transfer_consistency" CHECK (
  ("kind" <> 'TRANSFER_OUT' OR ("transferId" IS NOT NULL AND "quantityDeltaMilli" < 0 AND "valuationDeltaMinor" <= 0))
  AND ("kind" <> 'TRANSFER_IN' OR ("transferId" IS NOT NULL AND "quantityDeltaMilli" > 0 AND "valuationDeltaMinor" >= 0))
);
