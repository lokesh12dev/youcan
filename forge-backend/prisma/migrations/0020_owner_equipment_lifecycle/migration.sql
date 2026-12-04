-- CreateEnum
CREATE TYPE "EquipmentAssetStatus" AS ENUM ('ACTIVE', 'OUT_OF_SERVICE', 'DISPOSED');

-- CreateEnum
CREATE TYPE "EquipmentPostingKind" AS ENUM ('CAPITALIZATION', 'DEPRECIATION', 'DISPOSAL');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "JournalSourceType" ADD VALUE 'EQUIPMENT_CAPITALIZATION';
ALTER TYPE "JournalSourceType" ADD VALUE 'EQUIPMENT_DISPOSAL';

-- CreateTable
CREATE TABLE "EquipmentAsset" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "assetTag" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "serialNumber" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "status" "EquipmentAssetStatus" NOT NULL DEFAULT 'ACTIVE',
    "capitalizedOn" DATE,
    "disposedOn" DATE,
    "acquisitionMinor" BIGINT,
    "residualMinor" BIGINT,
    "usefulLifeMonths" INTEGER,
    "accumulatedMinor" BIGINT NOT NULL DEFAULT 0,
    "depreciatedMonths" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "EquipmentAsset_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EquipmentMaintenance" (
    "id" TEXT NOT NULL,
    "equipmentId" TEXT NOT NULL,
    "recordedById" TEXT NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "requestHash" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "detail" TEXT,
    "serviceDate" DATE NOT NULL,
    "nextServiceDate" DATE,
    "resultingStatus" "EquipmentAssetStatus" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EquipmentMaintenance_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EquipmentPosting" (
    "id" TEXT NOT NULL,
    "equipmentId" TEXT NOT NULL,
    "postedById" TEXT NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "requestHash" TEXT NOT NULL,
    "kind" "EquipmentPostingKind" NOT NULL,
    "postingDate" DATE NOT NULL,
    "amountMinor" BIGINT NOT NULL,
    "journalId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EquipmentPosting_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "EquipmentAsset_organizationId_branchId_id_idx" ON "EquipmentAsset"("organizationId", "branchId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "EquipmentAsset_organizationId_assetTag_key" ON "EquipmentAsset"("organizationId", "assetTag");

-- CreateIndex
CREATE INDEX "EquipmentMaintenance_equipmentId_id_idx" ON "EquipmentMaintenance"("equipmentId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "EquipmentMaintenance_equipmentId_idempotencyKey_key" ON "EquipmentMaintenance"("equipmentId", "idempotencyKey");

-- CreateIndex
CREATE UNIQUE INDEX "EquipmentPosting_journalId_key" ON "EquipmentPosting"("journalId");

-- CreateIndex
CREATE UNIQUE INDEX "EquipmentPosting_equipmentId_idempotencyKey_key" ON "EquipmentPosting"("equipmentId", "idempotencyKey");

-- CreateIndex
CREATE UNIQUE INDEX "EquipmentPosting_equipmentId_kind_postingDate_key" ON "EquipmentPosting"("equipmentId", "kind", "postingDate");

-- AddForeignKey
ALTER TABLE "EquipmentAsset" ADD CONSTRAINT "EquipmentAsset_organizationId_branchId_fkey" FOREIGN KEY ("organizationId", "branchId") REFERENCES "Branch"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EquipmentAsset" ADD CONSTRAINT "EquipmentAsset_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EquipmentMaintenance" ADD CONSTRAINT "EquipmentMaintenance_equipmentId_fkey" FOREIGN KEY ("equipmentId") REFERENCES "EquipmentAsset"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EquipmentMaintenance" ADD CONSTRAINT "EquipmentMaintenance_recordedById_fkey" FOREIGN KEY ("recordedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EquipmentPosting" ADD CONSTRAINT "EquipmentPosting_equipmentId_fkey" FOREIGN KEY ("equipmentId") REFERENCES "EquipmentAsset"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EquipmentPosting" ADD CONSTRAINT "EquipmentPosting_postedById_fkey" FOREIGN KEY ("postedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EquipmentPosting" ADD CONSTRAINT "EquipmentPosting_journalId_fkey" FOREIGN KEY ("journalId") REFERENCES "JournalEntry"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

INSERT INTO "Account" (
  "id", "organizationId", "legalEntityId", "groupId", "code", "name",
  "accountType", "subType", "normalBalance", "cashFlowCategory", "isSystem", "allowManualPosting",
  "currency", "displayOrder", "updatedAt"
)
SELECT gen_random_uuid()::text, ag."organizationId", ag."legalEntityId", ag."id",
       accounts.code, accounts.name, accounts.account_type::"AccountType", 'ASSET_DISPOSAL',
       accounts.balance::"NormalBalance", 'INVESTING', true, false, o."baseCurrency", accounts.code::int, NOW()
FROM "AccountGroup" ag
JOIN "Organization" o ON o."id" = ag."organizationId"
JOIN (VALUES
  ('4000', '4910', 'Gain on Equipment Disposal', 'INCOME', 'CREDIT'),
  ('6000', '6190', 'Loss on Equipment Disposal', 'EXPENSE', 'DEBIT')
) accounts(group_code, code, name, account_type, balance) ON ag."code" = accounts.group_code
ON CONFLICT ("legalEntityId", "code") DO NOTHING;

ALTER TABLE "EquipmentAsset" ADD CONSTRAINT "EquipmentAsset_value_consistency" CHECK (
  "accumulatedMinor" >= 0 AND "depreciatedMonths" >= 0 AND
  (("capitalizedOn" IS NULL AND "acquisitionMinor" IS NULL AND "residualMinor" IS NULL AND "usefulLifeMonths" IS NULL)
   OR ("capitalizedOn" IS NOT NULL AND "acquisitionMinor" > 0 AND "residualMinor" BETWEEN 0 AND "acquisitionMinor"
       AND "usefulLifeMonths" BETWEEN 1 AND 600 AND "depreciatedMonths" <= "usefulLifeMonths"
       AND "accumulatedMinor" <= "acquisitionMinor" - "residualMinor"))
  AND (("status" = 'DISPOSED') = ("disposedOn" IS NOT NULL))
);
ALTER TABLE "EquipmentPosting" ADD CONSTRAINT "EquipmentPosting_value_consistency" CHECK (
  "amountMinor" >= 0 AND ("journalId" IS NOT NULL OR ("kind" = 'DEPRECIATION' AND "amountMinor" = 0))
);
