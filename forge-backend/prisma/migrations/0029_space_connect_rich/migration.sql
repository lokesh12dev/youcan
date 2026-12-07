-- AlterTable
ALTER TABLE "SpaceMessage"
  ADD COLUMN IF NOT EXISTS "replyToMessageId" TEXT,
  ADD COLUMN IF NOT EXISTS "reactionsJson" TEXT;

-- CreateTable
CREATE TABLE IF NOT EXISTS "SpaceAttachment" (
    "id" TEXT NOT NULL,
    "gymId" TEXT,
    "uploaderId" TEXT NOT NULL,
    "receiverId" TEXT NOT NULL,
    "messageId" TEXT,
    "kind" TEXT NOT NULL,
    "filename" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "bytes" INTEGER NOT NULL,
    "storageKey" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SpaceAttachment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "SpaceAttachment_uploaderId_receiverId_createdAt_idx" ON "SpaceAttachment"("uploaderId", "receiverId", "createdAt");
