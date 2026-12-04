-- CreateEnum
CREATE TYPE "ClerkDevRevocationKind" AS ENUM ('IDENTITY', 'SESSION');

-- CreateTable
CREATE TABLE "ClerkDevIdentity" (
    "id" TEXT NOT NULL,
    "issuer" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "userId" TEXT,
    "linkedVia" TEXT NOT NULL,
    "linkedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revokedAt" TIMESTAMP(3),

    CONSTRAINT "ClerkDevIdentity_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClerkDevRevocation" (
    "issuer" TEXT NOT NULL,
    "kind" "ClerkDevRevocationKind" NOT NULL,
    "providerId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ClerkDevRevocation_pkey" PRIMARY KEY ("issuer","kind","providerId")
);

-- CreateTable
CREATE TABLE "ClerkDevWebhookReceipt" (
    "issuer" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ClerkDevWebhookReceipt_pkey" PRIMARY KEY ("issuer","eventId")
);

-- CreateIndex
CREATE UNIQUE INDEX "ClerkDevIdentity_userId_key" ON "ClerkDevIdentity"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "ClerkDevIdentity_issuer_subject_key" ON "ClerkDevIdentity"("issuer", "subject");

-- AddForeignKey
ALTER TABLE "ClerkDevIdentity" ADD CONSTRAINT "ClerkDevIdentity_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
