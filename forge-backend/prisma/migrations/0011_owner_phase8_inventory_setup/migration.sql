-- CreateTable
CREATE TABLE "InventoryProduct" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "sku" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "unit" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InventoryProduct_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "InventoryProduct_sku_format" CHECK ("sku" ~ '^[A-Z0-9][A-Z0-9._-]{0,39}$'),
    CONSTRAINT "InventoryProduct_required_text" CHECK (length(btrim("name")) BETWEEN 1 AND 100 AND length(btrim("unit")) BETWEEN 1 AND 20)
);

-- CreateTable
CREATE TABLE "InventoryWarehouse" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InventoryWarehouse_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "InventoryWarehouse_code_format" CHECK ("code" ~ '^[A-Z0-9][A-Z0-9._-]{0,39}$'),
    CONSTRAINT "InventoryWarehouse_required_name" CHECK (length(btrim("name")) BETWEEN 1 AND 100)
);

-- CreateIndex
CREATE UNIQUE INDEX "InventoryProduct_organizationId_sku_key" ON "InventoryProduct"("organizationId", "sku");

-- CreateIndex
CREATE UNIQUE INDEX "InventoryWarehouse_organizationId_branchId_code_key" ON "InventoryWarehouse"("organizationId", "branchId", "code");

-- CreateIndex
CREATE UNIQUE INDEX "Branch_organizationId_id_key" ON "Branch"("organizationId", "id");

-- AddForeignKey
ALTER TABLE "InventoryProduct" ADD CONSTRAINT "InventoryProduct_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InventoryWarehouse" ADD CONSTRAINT "InventoryWarehouse_organizationId_branchId_fkey" FOREIGN KEY ("organizationId", "branchId") REFERENCES "Branch"("organizationId", "id") ON DELETE CASCADE ON UPDATE CASCADE;
