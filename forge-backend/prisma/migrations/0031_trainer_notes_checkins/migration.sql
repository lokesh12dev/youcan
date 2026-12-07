-- CreateTable
CREATE TABLE "TrainerClientNote" (
    "id" TEXT NOT NULL,
    "trainerId" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "title" TEXT,
    "body" TEXT NOT NULL,
    "category" TEXT NOT NULL DEFAULT 'COACHING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TrainerClientNote_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClientCheckIn" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "trainerId" TEXT NOT NULL,
    "gymId" TEXT NOT NULL,
    "weekStartDate" TEXT NOT NULL,
    "weightKg" DOUBLE PRECISION,
    "adherenceScore" INTEGER,
    "energyScore" INTEGER,
    "sleepHours" DOUBLE PRECISION,
    "notes" TEXT,
    "trainerFeedback" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "reviewedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ClientCheckIn_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TrainerProgramTemplate" (
    "id" TEXT NOT NULL,
    "trainerId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "splitType" TEXT NOT NULL,
    "scheduledWeekdays" TEXT NOT NULL DEFAULT '[]',
    "notes" TEXT,
    "exercisesJson" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TrainerProgramTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "TrainerClientNote_trainerId_clientId_createdAt_idx" ON "TrainerClientNote"("trainerId", "clientId", "createdAt");

-- CreateIndex
CREATE INDEX "ClientCheckIn_trainerId_status_createdAt_idx" ON "ClientCheckIn"("trainerId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "ClientCheckIn_clientId_createdAt_idx" ON "ClientCheckIn"("clientId", "createdAt");

-- CreateIndex
CREATE INDEX "TrainerProgramTemplate_trainerId_updatedAt_idx" ON "TrainerProgramTemplate"("trainerId", "updatedAt");

-- AddForeignKey
ALTER TABLE "TrainerClientNote" ADD CONSTRAINT "TrainerClientNote_trainerId_fkey" FOREIGN KEY ("trainerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TrainerClientNote" ADD CONSTRAINT "TrainerClientNote_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClientCheckIn" ADD CONSTRAINT "ClientCheckIn_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClientCheckIn" ADD CONSTRAINT "ClientCheckIn_trainerId_fkey" FOREIGN KEY ("trainerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TrainerProgramTemplate" ADD CONSTRAINT "TrainerProgramTemplate_trainerId_fkey" FOREIGN KEY ("trainerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
