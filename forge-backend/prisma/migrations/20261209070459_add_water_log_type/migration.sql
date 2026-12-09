-- AlterTable
ALTER TABLE "WaterLog" ADD COLUMN     "bottlePreset" TEXT,
ADD COLUMN     "intakeType" TEXT NOT NULL DEFAULT 'water';
