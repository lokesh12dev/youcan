-- AlterTable
ALTER TABLE "PurchaseBill" ADD COLUMN     "taxMinor" BIGINT NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "PurchaseBillLine" ADD COLUMN     "taxCodeId" TEXT,
ADD COLUMN     "taxMinor" BIGINT NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "RetailSale" ADD COLUMN     "taxMinor" BIGINT NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "RetailSaleLine" ADD COLUMN     "taxCodeId" TEXT,
ADD COLUMN     "taxMinor" BIGINT NOT NULL DEFAULT 0;

-- AddForeignKey
ALTER TABLE "PurchaseBillLine" ADD CONSTRAINT "PurchaseBillLine_taxCodeId_fkey" FOREIGN KEY ("taxCodeId") REFERENCES "TaxCode"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RetailSaleLine" ADD CONSTRAINT "RetailSaleLine_taxCodeId_fkey" FOREIGN KEY ("taxCodeId") REFERENCES "TaxCode"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "PurchaseBill" ADD CONSTRAINT "PurchaseBill_tax_nonnegative" CHECK ("taxMinor" >= 0);
ALTER TABLE "PurchaseBillLine" ADD CONSTRAINT "PurchaseBillLine_tax_nonnegative" CHECK ("taxMinor" >= 0);
ALTER TABLE "RetailSale" ADD CONSTRAINT "RetailSale_tax_nonnegative" CHECK ("taxMinor" >= 0 AND "taxMinor" < "totalMinor");
ALTER TABLE "RetailSaleLine" ADD CONSTRAINT "RetailSaleLine_tax_nonnegative" CHECK ("taxMinor" BETWEEN 0 AND "totalMinor");
