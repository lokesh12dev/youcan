-- CreateEnum
CREATE TYPE "MediaAssetStatus" AS ENUM ('PENDING', 'READY', 'DELETED');

-- CreateEnum
CREATE TYPE "MediaAssetPurpose" AS ENUM ('AVATAR', 'COACHING_ATTACHMENT', 'CATALOG');

-- CreateTable
CREATE TABLE "MediaAsset" (
    "id" TEXT NOT NULL,
    "ownerUserId" TEXT,
    "gymId" TEXT,
    "coachPeerId" TEXT,
    "purpose" "MediaAssetPurpose" NOT NULL,
    "category" TEXT NOT NULL,
    "status" "MediaAssetStatus" NOT NULL DEFAULT 'PENDING',
    "sha256" TEXT NOT NULL,
    "bytes" INTEGER NOT NULL,
    "dedupKey" TEXT,
    "pendingUntil" TIMESTAMP(3),
    "mimeType" TEXT,
    "format" TEXT,
    "width" INTEGER,
    "height" INTEGER,
    "durationMs" INTEGER,
    "storageKey" TEXT,
    "provider" TEXT NOT NULL DEFAULT 'LOCAL',
    "providerAssetId" TEXT,
    "publicId" TEXT,
    "providerVersion" TEXT,
    "providerCloud" TEXT,
    "resourceType" TEXT,
    "deliveryType" TEXT NOT NULL DEFAULT 'FORGE_AUTHENTICATED',
    "originalSource" TEXT,
    "usageAuthorization" TEXT,
    "intendedScreen" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "readyAt" TIMESTAMP(3),
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "MediaAsset_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "MediaAsset_dedupKey_key" ON "MediaAsset"("dedupKey");

-- CreateIndex
CREATE INDEX "MediaAsset_ownerUserId_createdAt_idx" ON "MediaAsset"("ownerUserId", "createdAt");

-- CreateIndex
CREATE INDEX "MediaAsset_purpose_status_idx" ON "MediaAsset"("purpose", "status");

-- AddForeignKey
ALTER TABLE "MediaAsset" ADD CONSTRAINT "MediaAsset_ownerUserId_fkey" FOREIGN KEY ("ownerUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "MediaAsset" ADD CONSTRAINT "MediaAsset_content_metadata_check"
  CHECK ("sha256" ~ '^[a-f0-9]{64}$' AND "bytes" BETWEEN 1 AND 20971520);
ALTER TABLE "MediaAsset" ADD CONSTRAINT "MediaAsset_coaching_scope_check"
  CHECK (("purpose" = 'COACHING_ATTACHMENT' AND "gymId" IS NOT NULL AND "coachPeerId" IS NOT NULL)
    OR ("purpose" <> 'COACHING_ATTACHMENT' AND "gymId" IS NULL AND "coachPeerId" IS NULL));
ALTER TABLE "MediaAsset" ADD CONSTRAINT "MediaAsset_delivery_check"
  CHECK (("provider" = 'LOCAL' AND "deliveryType" = 'FORGE_AUTHENTICATED') OR
        ("provider" = 'CLOUDINARY' AND "deliveryType" = 'PUBLIC_CDN' AND "purpose" = 'CATALOG'
         AND "publicId" IS NOT NULL AND "providerAssetId" IS NOT NULL AND "providerCloud" IS NOT NULL
         AND "providerVersion" IS NOT NULL));
