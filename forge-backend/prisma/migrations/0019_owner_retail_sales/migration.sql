-- AlterEnum
ALTER TYPE "JournalSourceType" ADD VALUE 'RETAIL_SALE';

-- AlterTable
ALTER TABLE "StockMovement" ADD COLUMN     "retailSaleLineId" TEXT;

-- CreateTable
CREATE TABLE "RetailSale" (
    "id" TEXT NOT NULL,
    "warehouseId" TEXT NOT NULL,
    "financialAccountId" TEXT NOT NULL,
    "actorUserId" TEXT NOT NULL,
    "documentNumber" TEXT NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "requestHash" TEXT NOT NULL,
    "paymentReference" TEXT,
    "postingDate" DATE NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "currency" TEXT NOT NULL,
    "totalMinor" BIGINT NOT NULL,
    "cogsMinor" BIGINT NOT NULL,
    "journalId" TEXT NOT NULL,

    CONSTRAINT "RetailSale_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RetailSaleLine" (
    "id" TEXT NOT NULL,
    "saleId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "sku" TEXT NOT NULL,
    "productName" TEXT NOT NULL,
    "quantityMilli" INTEGER NOT NULL,
    "unitPriceMinor" BIGINT NOT NULL,
    "totalMinor" BIGINT NOT NULL,
    "cogsMinor" BIGINT NOT NULL,

    CONSTRAINT "RetailSaleLine_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "RetailSale_journalId_key" ON "RetailSale"("journalId");

-- CreateIndex
CREATE INDEX "RetailSale_warehouseId_id_idx" ON "RetailSale"("warehouseId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "RetailSale_warehouseId_idempotencyKey_key" ON "RetailSale"("warehouseId", "idempotencyKey");

-- CreateIndex
CREATE UNIQUE INDEX "RetailSaleLine_saleId_productId_key" ON "RetailSaleLine"("saleId", "productId");

-- CreateIndex
CREATE UNIQUE INDEX "StockMovement_retailSaleLineId_key" ON "StockMovement"("retailSaleLineId");

-- AddForeignKey
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_retailSaleLineId_fkey" FOREIGN KEY ("retailSaleLineId") REFERENCES "RetailSaleLine"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RetailSale" ADD CONSTRAINT "RetailSale_warehouseId_fkey" FOREIGN KEY ("warehouseId") REFERENCES "InventoryWarehouse"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RetailSale" ADD CONSTRAINT "RetailSale_financialAccountId_fkey" FOREIGN KEY ("financialAccountId") REFERENCES "BankAccountProfile"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RetailSale" ADD CONSTRAINT "RetailSale_actorUserId_fkey" FOREIGN KEY ("actorUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RetailSale" ADD CONSTRAINT "RetailSale_journalId_fkey" FOREIGN KEY ("journalId") REFERENCES "JournalEntry"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RetailSaleLine" ADD CONSTRAINT "RetailSaleLine_saleId_fkey" FOREIGN KEY ("saleId") REFERENCES "RetailSale"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RetailSaleLine" ADD CONSTRAINT "RetailSaleLine_productId_fkey" FOREIGN KEY ("productId") REFERENCES "InventoryProduct"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "RetailSale" ADD CONSTRAINT "RetailSale_valid_value" CHECK ("totalMinor" > 0 AND "cogsMinor" >= 0);
ALTER TABLE "RetailSaleLine" ADD CONSTRAINT "RetailSaleLine_valid_value" CHECK (
  "quantityMilli" > 0 AND "unitPriceMinor" >= 0 AND "totalMinor" >= 0 AND "cogsMinor" >= 0
);
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_sale_consistency" CHECK (
  "kind" <> 'RETAIL_SALE' OR ("retailSaleLineId" IS NOT NULL AND "quantityDeltaMilli" < 0 AND "valuationDeltaMinor" <= 0)
);
