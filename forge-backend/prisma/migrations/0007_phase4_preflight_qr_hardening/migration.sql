-- AlterEnum
ALTER TYPE "AccessTokenStatus" ADD VALUE 'USED';

-- AlterTable
ALTER TABLE "MembershipAccessToken" ADD COLUMN     "usedAt" TIMESTAMP(3),
ADD COLUMN     "usedByCheckinId" TEXT;
