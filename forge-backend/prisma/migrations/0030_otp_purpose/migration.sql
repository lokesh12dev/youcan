-- AlterTable
ALTER TABLE "OtpCode" ADD COLUMN "purpose" TEXT NOT NULL DEFAULT 'SIGNIN';

-- DropIndex
DROP INDEX IF EXISTS "OtpCode_target_channel_createdAt_idx";

-- CreateIndex
CREATE INDEX "OtpCode_target_channel_purpose_createdAt_idx" ON "OtpCode"("target", "channel", "purpose", "createdAt");
