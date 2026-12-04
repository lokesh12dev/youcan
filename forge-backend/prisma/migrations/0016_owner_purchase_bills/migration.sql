-- CreateTable
CREATE TABLE "PurchaseBill" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "payableId" TEXT NOT NULL,
    "journalId" TEXT NOT NULL,
    "postedById" TEXT NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "requestHash" TEXT NOT NULL,
    "supplierInvoiceNumber" TEXT NOT NULL,
    "supplierInvoiceKey" TEXT NOT NULL,
    "supplierId" TEXT NOT NULL,
    "invoiceDate" DATE NOT NULL,
    "postingDate" DATE NOT NULL,
    "dueDate" DATE NOT NULL,
    "postedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "netMinor" BIGINT NOT NULL,

    CONSTRAINT "PurchaseBill_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PurchaseBillLine" (
    "id" TEXT NOT NULL,
    "billId" TEXT NOT NULL,
    "receiptLineId" TEXT NOT NULL,
    "invoicedQuantityMilli" INTEGER NOT NULL,
    "invoicedUnitPriceMinor" BIGINT NOT NULL,
    "netMinor" BIGINT NOT NULL,

    CONSTRAINT "PurchaseBillLine_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PurchaseBill_payableId_key" ON "PurchaseBill"("payableId");

-- CreateIndex
CREATE UNIQUE INDEX "PurchaseBill_journalId_key" ON "PurchaseBill"("journalId");

-- CreateIndex
CREATE INDEX "PurchaseBill_orderId_id_idx" ON "PurchaseBill"("orderId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "PurchaseBill_orderId_idempotencyKey_key" ON "PurchaseBill"("orderId", "idempotencyKey");

-- CreateIndex
CREATE UNIQUE INDEX "PurchaseBill_supplierId_supplierInvoiceKey_key" ON "PurchaseBill"("supplierId", "supplierInvoiceKey");

-- CreateIndex
CREATE UNIQUE INDEX "PurchaseBillLine_receiptLineId_key" ON "PurchaseBillLine"("receiptLineId");

-- CreateIndex
CREATE INDEX "PurchaseBillLine_billId_idx" ON "PurchaseBillLine"("billId");

-- AddForeignKey
ALTER TABLE "PurchaseBill" ADD CONSTRAINT "PurchaseBill_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "PurchaseOrder"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseBill" ADD CONSTRAINT "PurchaseBill_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "SupplierContact"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseBill" ADD CONSTRAINT "PurchaseBill_payableId_fkey" FOREIGN KEY ("payableId") REFERENCES "PayableDocument"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseBill" ADD CONSTRAINT "PurchaseBill_journalId_fkey" FOREIGN KEY ("journalId") REFERENCES "JournalEntry"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseBill" ADD CONSTRAINT "PurchaseBill_postedById_fkey" FOREIGN KEY ("postedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseBillLine" ADD CONSTRAINT "PurchaseBillLine_billId_fkey" FOREIGN KEY ("billId") REFERENCES "PurchaseBill"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseBillLine" ADD CONSTRAINT "PurchaseBillLine_receiptLineId_fkey" FOREIGN KEY ("receiptLineId") REFERENCES "GoodsReceiptLine"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "PurchaseBill" ADD CONSTRAINT "PurchaseBill_positive_net" CHECK ("netMinor" > 0);
ALTER TABLE "PurchaseBill" ADD CONSTRAINT "PurchaseBill_valid_dates" CHECK ("dueDate" >= "invoiceDate" AND "postingDate" >= "invoiceDate");
ALTER TABLE "PurchaseBillLine" ADD CONSTRAINT "PurchaseBillLine_valid_amounts"
  CHECK ("invoicedQuantityMilli" > 0 AND "invoicedUnitPriceMinor" >= 0 AND "netMinor" >= 0);
