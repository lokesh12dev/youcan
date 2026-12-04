-- AlterEnum
ALTER TYPE "JournalSourceType" ADD VALUE 'GOODS_RECEIPT';

-- CreateTable
CREATE TABLE "GoodsReceipt" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "warehouseId" TEXT NOT NULL,
    "receivedById" TEXT NOT NULL,
    "receivedDate" DATE NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "idempotencyKey" TEXT NOT NULL,
    "receiptHash" TEXT NOT NULL,
    "supplierDeliveryReference" TEXT,
    "totalMinor" BIGINT NOT NULL,
    "journalId" TEXT,

    CONSTRAINT "GoodsReceipt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GoodsReceiptLine" (
    "id" TEXT NOT NULL,
    "receiptId" TEXT NOT NULL,
    "orderLineId" TEXT NOT NULL,
    "quantityMilli" INTEGER NOT NULL,
    "receivedCostMinor" BIGINT NOT NULL,

    CONSTRAINT "GoodsReceiptLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WarehouseStock" (
    "warehouseId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "quantityMilli" BIGINT NOT NULL,
    "stockValueMinor" BIGINT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WarehouseStock_pkey" PRIMARY KEY ("warehouseId","productId")
);

-- CreateTable
CREATE TABLE "StockMovement" (
    "id" TEXT NOT NULL,
    "warehouseId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "receiptLineId" TEXT,
    "kind" TEXT NOT NULL,
    "postingDate" DATE NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "quantityDeltaMilli" BIGINT NOT NULL,
    "valuationDeltaMinor" BIGINT NOT NULL,

    CONSTRAINT "StockMovement_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "GoodsReceipt_journalId_key" ON "GoodsReceipt"("journalId");

-- CreateIndex
CREATE UNIQUE INDEX "GoodsReceipt_orderId_idempotencyKey_key" ON "GoodsReceipt"("orderId", "idempotencyKey");

-- CreateIndex
CREATE INDEX "GoodsReceiptLine_orderLineId_idx" ON "GoodsReceiptLine"("orderLineId");

-- CreateIndex
CREATE UNIQUE INDEX "GoodsReceiptLine_receiptId_orderLineId_key" ON "GoodsReceiptLine"("receiptId", "orderLineId");

-- CreateIndex
CREATE UNIQUE INDEX "StockMovement_receiptLineId_key" ON "StockMovement"("receiptLineId");

-- CreateIndex
CREATE INDEX "StockMovement_warehouseId_createdAt_idx" ON "StockMovement"("warehouseId", "createdAt");

-- CreateIndex
CREATE INDEX "StockMovement_warehouseId_productId_postingDate_idx" ON "StockMovement"("warehouseId", "productId", "postingDate");

-- AddForeignKey
ALTER TABLE "GoodsReceipt" ADD CONSTRAINT "GoodsReceipt_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "PurchaseOrder"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GoodsReceipt" ADD CONSTRAINT "GoodsReceipt_warehouseId_fkey" FOREIGN KEY ("warehouseId") REFERENCES "InventoryWarehouse"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GoodsReceipt" ADD CONSTRAINT "GoodsReceipt_receivedById_fkey" FOREIGN KEY ("receivedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GoodsReceipt" ADD CONSTRAINT "GoodsReceipt_journalId_fkey" FOREIGN KEY ("journalId") REFERENCES "JournalEntry"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GoodsReceiptLine" ADD CONSTRAINT "GoodsReceiptLine_receiptId_fkey" FOREIGN KEY ("receiptId") REFERENCES "GoodsReceipt"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GoodsReceiptLine" ADD CONSTRAINT "GoodsReceiptLine_orderLineId_fkey" FOREIGN KEY ("orderLineId") REFERENCES "PurchaseOrderLine"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WarehouseStock" ADD CONSTRAINT "WarehouseStock_warehouseId_fkey" FOREIGN KEY ("warehouseId") REFERENCES "InventoryWarehouse"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WarehouseStock" ADD CONSTRAINT "WarehouseStock_productId_fkey" FOREIGN KEY ("productId") REFERENCES "InventoryProduct"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_warehouseId_fkey" FOREIGN KEY ("warehouseId") REFERENCES "InventoryWarehouse"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_productId_fkey" FOREIGN KEY ("productId") REFERENCES "InventoryProduct"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_receiptLineId_fkey" FOREIGN KEY ("receiptLineId") REFERENCES "GoodsReceiptLine"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

INSERT INTO "Account" (
  "id", "organizationId", "legalEntityId", "groupId", "code", "name",
  "accountType", "subType", "normalBalance", "isSystem", "allowManualPosting", "currency", "displayOrder", "updatedAt"
)
SELECT gen_random_uuid()::text, ag."organizationId", ag."legalEntityId", ag."id",
       '2090', 'Goods Received Not Billed', 'LIABILITY', 'GRNI', 'CREDIT', true, false, o."baseCurrency", 2090, NOW()
FROM "AccountGroup" ag
JOIN "Organization" o ON o."id" = ag."organizationId"
WHERE ag."code" = '2001'
ON CONFLICT ("legalEntityId", "code") DO NOTHING;

ALTER TABLE "GoodsReceipt" ADD CONSTRAINT "GoodsReceipt_total_nonnegative" CHECK ("totalMinor" >= 0);
ALTER TABLE "GoodsReceiptLine" ADD CONSTRAINT "GoodsReceiptLine_positive_quantity" CHECK ("quantityMilli" > 0 AND "receivedCostMinor" >= 0);
ALTER TABLE "WarehouseStock" ADD CONSTRAINT "WarehouseStock_nonnegative" CHECK ("quantityMilli" >= 0 AND "stockValueMinor" >= 0);
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_nonzero_quantity" CHECK ("quantityDeltaMilli" <> 0);
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_receipt_consistency"
  CHECK ("kind" <> 'GOODS_RECEIPT' OR ("receiptLineId" IS NOT NULL AND "quantityDeltaMilli" > 0 AND "valuationDeltaMinor" >= 0));

CREATE FUNCTION reject_stock_movement_mutation() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Stock movements are immutable';
END;
$$;
CREATE TRIGGER stock_movement_is_immutable
  BEFORE UPDATE OR DELETE ON "StockMovement"
  FOR EACH ROW EXECUTE FUNCTION reject_stock_movement_mutation();
