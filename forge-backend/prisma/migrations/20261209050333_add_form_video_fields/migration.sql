-- AlterTable
ALTER TABLE "FormSession" ADD COLUMN     "videoDurationSeconds" INTEGER,
ADD COLUMN     "videoKey" TEXT,
ADD COLUMN     "videoMimeType" TEXT,
ADD COLUMN     "videoSizeBytes" INTEGER,
ADD COLUMN     "videoUrl" TEXT;
