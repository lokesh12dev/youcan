-- AlterEnum
ALTER TYPE "JournalSourceType" ADD VALUE 'PURCHASE_RETURN';

-- AlterTable
ALTER TABLE "StockMovement" ADD COLUMN     "purchaseReturnLineId" TEXT;

-- CreateTable
CREATE TABLE "PurchaseReturn" (
    "id" TEXT NOT NULL,
    "receiptId" TEXT NOT NULL,
    "actorUserId" TEXT NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "requestHash" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "postingDate" DATE NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "vendorCreditMinor" BIGINT NOT NULL,
    "stockCostMinor" BIGINT NOT NULL,
    "journalId" TEXT,

    CONSTRAINT "PurchaseReturn_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PurchaseReturnLine" (
    "id" TEXT NOT NULL,
    "purchaseReturnId" TEXT NOT NULL,
    "receiptLineId" TEXT NOT NULL,
    "quantityMilli" INTEGER NOT NULL,
    "vendorCreditMinor" BIGINT NOT NULL,
    "stockCostMinor" BIGINT NOT NULL,

    CONSTRAINT "PurchaseReturnLine_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PurchaseReturn_journalId_key" ON "PurchaseReturn"("journalId");

-- CreateIndex
CREATE INDEX "PurchaseReturn_receiptId_id_idx" ON "PurchaseReturn"("receiptId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "PurchaseReturn_receiptId_idempotencyKey_key" ON "PurchaseReturn"("receiptId", "idempotencyKey");

-- CreateIndex
CREATE INDEX "PurchaseReturnLine_receiptLineId_idx" ON "PurchaseReturnLine"("receiptLineId");

-- CreateIndex
CREATE UNIQUE INDEX "PurchaseReturnLine_purchaseReturnId_receiptLineId_key" ON "PurchaseReturnLine"("purchaseReturnId", "receiptLineId");

-- CreateIndex
CREATE UNIQUE INDEX "StockMovement_purchaseReturnLineId_key" ON "StockMovement"("purchaseReturnLineId");

-- AddForeignKey
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_purchaseReturnLineId_fkey" FOREIGN KEY ("purchaseReturnLineId") REFERENCES "PurchaseReturnLine"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseReturn" ADD CONSTRAINT "PurchaseReturn_receiptId_fkey" FOREIGN KEY ("receiptId") REFERENCES "GoodsReceipt"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseReturn" ADD CONSTRAINT "PurchaseReturn_actorUserId_fkey" FOREIGN KEY ("actorUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseReturn" ADD CONSTRAINT "PurchaseReturn_journalId_fkey" FOREIGN KEY ("journalId") REFERENCES "JournalEntry"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseReturnLine" ADD CONSTRAINT "PurchaseReturnLine_purchaseReturnId_fkey" FOREIGN KEY ("purchaseReturnId") REFERENCES "PurchaseReturn"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseReturnLine" ADD CONSTRAINT "PurchaseReturnLine_receiptLineId_fkey" FOREIGN KEY ("receiptLineId") REFERENCES "GoodsReceiptLine"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

INSERT INTO "Account" (
  "id", "organizationId", "legalEntityId", "groupId", "code", "name",
  "accountType", "subType", "normalBalance", "isSystem", "allowManualPosting", "currency", "displayOrder", "updatedAt"
)
SELECT gen_random_uuid()::text, ag."organizationId", ag."legalEntityId", ag."id",
       '6140', 'Purchase Return Valuation Difference', 'EXPENSE', 'PURCHASE_RETURN_VARIANCE', 'DEBIT',
       true, false, o."baseCurrency", 6140, NOW()
FROM "AccountGroup" ag JOIN "Organization" o ON o."id" = ag."organizationId"
WHERE ag."code" = '6000'
ON CONFLICT ("legalEntityId", "code") DO NOTHING;

ALTER TABLE "PurchaseReturn" ADD CONSTRAINT "PurchaseReturn_nonnegative_amounts"
  CHECK ("vendorCreditMinor" >= 0 AND "stockCostMinor" >= 0);
ALTER TABLE "PurchaseReturnLine" ADD CONSTRAINT "PurchaseReturnLine_valid_amounts"
  CHECK ("quantityMilli" > 0 AND "vendorCreditMinor" >= 0 AND "stockCostMinor" >= 0);
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_return_consistency" CHECK (
  "kind" <> 'PURCHASE_RETURN' OR ("purchaseReturnLineId" IS NOT NULL AND "quantityDeltaMilli" < 0 AND "valuationDeltaMinor" <= 0)
);
