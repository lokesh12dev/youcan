-- CreateTable
CREATE TABLE IF NOT EXISTS "OrgKnowledgeEntry" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "branchId" TEXT,
    "category" TEXT NOT NULL DEFAULT 'FAQ',
    "title" TEXT NOT NULL,
    "contentText" TEXT NOT NULL,
    "keywordsJson" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "updatedByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OrgKnowledgeEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "SupportTicket" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "branchId" TEXT,
    "ticketNumber" TEXT NOT NULL,
    "conversationId" TEXT,
    "contactId" TEXT,
    "customerId" TEXT,
    "subject" TEXT NOT NULL,
    "category" TEXT NOT NULL DEFAULT 'GENERAL',
    "priority" TEXT NOT NULL DEFAULT 'MEDIUM',
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "assignedToUserId" TEXT,
    "createdByUserId" TEXT NOT NULL,
    "resolutionNote" TEXT,
    "slaDueAt" TIMESTAMP(3),
    "resolvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SupportTicket_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "OrgKnowledgeEntry_organizationId_category_isActive_idx" ON "OrgKnowledgeEntry"("organizationId", "category", "isActive");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "OrgKnowledgeEntry_organizationId_branchId_idx" ON "OrgKnowledgeEntry"("organizationId", "branchId");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "SupportTicket_organizationId_ticketNumber_key" ON "SupportTicket"("organizationId", "ticketNumber");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "SupportTicket_organizationId_status_priority_idx" ON "SupportTicket"("organizationId", "status", "priority");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "SupportTicket_organizationId_conversationId_idx" ON "SupportTicket"("organizationId", "conversationId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "SupportTicket_organizationId_contactId_idx" ON "SupportTicket"("organizationId", "contactId");

-- AddForeignKey
ALTER TABLE "OrgKnowledgeEntry" ADD CONSTRAINT "OrgKnowledgeEntry_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupportTicket" ADD CONSTRAINT "SupportTicket_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
