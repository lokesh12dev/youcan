-- CreateTable
CREATE TABLE "WebHandoffCode" (
    "id" TEXT NOT NULL,
    "codeHash" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "targetOrigin" TEXT NOT NULL,
    "codeChallenge" TEXT,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "consumedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WebHandoffCode_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "WebHandoffCode_codeHash_key" ON "WebHandoffCode"("codeHash");

-- CreateIndex
CREATE INDEX "WebHandoffCode_userId_expiresAt_idx" ON "WebHandoffCode"("userId", "expiresAt");

-- AddForeignKey
ALTER TABLE "WebHandoffCode" ADD CONSTRAINT "WebHandoffCode_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
