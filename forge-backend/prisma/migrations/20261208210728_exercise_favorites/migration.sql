-- CreateTable
CREATE TABLE "ExerciseFavorite" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "exerciseId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ExerciseFavorite_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ExerciseFavorite_userId_createdAt_idx" ON "ExerciseFavorite"("userId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "ExerciseFavorite_userId_exerciseId_key" ON "ExerciseFavorite"("userId", "exerciseId");

-- AddForeignKey
ALTER TABLE "ExerciseFavorite" ADD CONSTRAINT "ExerciseFavorite_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
