-- CreateTable
CREATE TABLE IF NOT EXISTS "CommQuickReply" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "shortcut" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "category" TEXT NOT NULL DEFAULT 'CUSTOM',
    "contentText" TEXT NOT NULL,
    "isSystem" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CommQuickReply_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "CommQuickReply_organizationId_shortcut_key" ON "CommQuickReply"("organizationId", "shortcut");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "CommQuickReply_organizationId_category_idx" ON "CommQuickReply"("organizationId", "category");

-- AddForeignKey
ALTER TABLE "CommQuickReply" ADD CONSTRAINT "CommQuickReply_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
