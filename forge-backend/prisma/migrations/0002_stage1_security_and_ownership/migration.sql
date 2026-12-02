-- Clean up unowned test-artifact rows and unhashed legacy OTP codes before tightening NOT NULL constraints
DELETE FROM "ExerciseFeedback" WHERE "userId" IS NULL;
DELETE FROM "FormSession" WHERE "userId" IS NULL;
DELETE FROM "FoodLog" WHERE "userId" IS NULL;
DELETE FROM "OtpCode";

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_CrmLead" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "gymId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "stage" TEXT NOT NULL DEFAULT 'INQUIRY',
    "notes" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "CrmLead_gymId_fkey" FOREIGN KEY ("gymId") REFERENCES "Gym" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_CrmLead" ("createdAt", "gymId", "id", "name", "notes", "phone", "stage") SELECT "createdAt", "gymId", "id", "name", "notes", "phone", "stage" FROM "CrmLead";
DROP TABLE "CrmLead";
ALTER TABLE "new_CrmLead" RENAME TO "CrmLead";
CREATE INDEX "CrmLead_gymId_idx" ON "CrmLead"("gymId");
CREATE TABLE "new_EquipmentItem" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "gymId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'OPERATIONAL',
    "lastServicedAt" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "EquipmentItem_gymId_fkey" FOREIGN KEY ("gymId") REFERENCES "Gym" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_EquipmentItem" ("createdAt", "gymId", "id", "lastServicedAt", "name", "status") SELECT "createdAt", "gymId", "id", "lastServicedAt", "name", "status" FROM "EquipmentItem";
DROP TABLE "EquipmentItem";
ALTER TABLE "new_EquipmentItem" RENAME TO "EquipmentItem";
CREATE INDEX "EquipmentItem_gymId_idx" ON "EquipmentItem"("gymId");
CREATE TABLE "new_ErpTransaction" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "gymId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "amountInr" INTEGER NOT NULL,
    "description" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ErpTransaction_gymId_fkey" FOREIGN KEY ("gymId") REFERENCES "Gym" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_ErpTransaction" ("amountInr", "createdAt", "description", "gymId", "id", "type") SELECT "amountInr", "createdAt", "description", "gymId", "id", "type" FROM "ErpTransaction";
DROP TABLE "ErpTransaction";
ALTER TABLE "new_ErpTransaction" RENAME TO "ErpTransaction";
CREATE INDEX "ErpTransaction_gymId_idx" ON "ErpTransaction"("gymId");
CREATE TABLE "new_ExerciseFeedback" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "exerciseId" TEXT NOT NULL,
    "feltZone" TEXT NOT NULL,
    "isWarningZone" BOOLEAN NOT NULL DEFAULT false,
    "cueReturned" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ExerciseFeedback_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_ExerciseFeedback" ("createdAt", "cueReturned", "exerciseId", "feltZone", "id", "isWarningZone", "userId") SELECT "createdAt", "cueReturned", "exerciseId", "feltZone", "id", "isWarningZone", "userId" FROM "ExerciseFeedback";
DROP TABLE "ExerciseFeedback";
ALTER TABLE "new_ExerciseFeedback" RENAME TO "ExerciseFeedback";
CREATE INDEX "ExerciseFeedback_userId_exerciseId_idx" ON "ExerciseFeedback"("userId", "exerciseId");
CREATE TABLE "new_FoodLog" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "clientId" TEXT,
    "mealType" TEXT NOT NULL,
    "itemName" TEXT NOT NULL,
    "calories" INTEGER NOT NULL,
    "proteinGrams" INTEGER NOT NULL DEFAULT 0,
    "carbsGrams" INTEGER NOT NULL DEFAULT 0,
    "fatsGrams" INTEGER NOT NULL DEFAULT 0,
    "loggedDate" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "FoodLog_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_FoodLog" ("calories", "carbsGrams", "createdAt", "fatsGrams", "id", "itemName", "loggedDate", "mealType", "proteinGrams", "updatedAt", "userId") SELECT "calories", "carbsGrams", "createdAt", "fatsGrams", "id", "itemName", "loggedDate", "mealType", "proteinGrams", "createdAt", "userId" FROM "FoodLog";
DROP TABLE "FoodLog";
ALTER TABLE "new_FoodLog" RENAME TO "FoodLog";
CREATE UNIQUE INDEX "FoodLog_clientId_key" ON "FoodLog"("clientId");
CREATE INDEX "FoodLog_userId_loggedDate_idx" ON "FoodLog"("userId", "loggedDate");
CREATE TABLE "new_FormSession" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "exerciseName" TEXT NOT NULL,
    "totalReps" INTEGER NOT NULL,
    "avgFormScore" INTEGER NOT NULL,
    "faultsJson" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "FormSession_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_FormSession" ("avgFormScore", "createdAt", "exerciseName", "faultsJson", "id", "totalReps", "userId") SELECT "avgFormScore", "createdAt", "exerciseName", "faultsJson", "id", "totalReps", "userId" FROM "FormSession";
DROP TABLE "FormSession";
ALTER TABLE "new_FormSession" RENAME TO "FormSession";
CREATE INDEX "FormSession_userId_createdAt_idx" ON "FormSession"("userId", "createdAt");
CREATE TABLE "new_GymMembership" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "gymId" TEXT NOT NULL,
    "trainerId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "planName" TEXT NOT NULL DEFAULT 'Standard Monthly',
    "monthlyFeeInr" INTEGER NOT NULL DEFAULT 1500,
    "expiresAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "GymMembership_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "GymMembership_gymId_fkey" FOREIGN KEY ("gymId") REFERENCES "Gym" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "GymMembership_trainerId_fkey" FOREIGN KEY ("trainerId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_GymMembership" ("createdAt", "expiresAt", "gymId", "id", "monthlyFeeInr", "planName", "status", "trainerId", "userId") SELECT "createdAt", "expiresAt", "gymId", "id", "monthlyFeeInr", "planName", "status", "trainerId", "userId" FROM "GymMembership";
DROP TABLE "GymMembership";
ALTER TABLE "new_GymMembership" RENAME TO "GymMembership";
CREATE UNIQUE INDEX "GymMembership_userId_gymId_key" ON "GymMembership"("userId", "gymId");
CREATE TABLE "new_OtpCode" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "target" TEXT NOT NULL,
    "channel" TEXT NOT NULL,
    "codeHash" TEXT NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "expiresAt" DATETIME NOT NULL,
    "consumed" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
DROP TABLE "OtpCode";
ALTER TABLE "new_OtpCode" RENAME TO "OtpCode";
CREATE INDEX "OtpCode_target_channel_createdAt_idx" ON "OtpCode"("target", "channel", "createdAt");
CREATE TABLE "new_SpaceMessage" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "gymId" TEXT,
    "senderId" TEXT NOT NULL,
    "receiverId" TEXT NOT NULL,
    "type" TEXT NOT NULL DEFAULT 'TEXT',
    "body" TEXT NOT NULL,
    "metadataJson" TEXT,
    "readAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "SpaceMessage_gymId_fkey" FOREIGN KEY ("gymId") REFERENCES "Gym" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "SpaceMessage_senderId_fkey" FOREIGN KEY ("senderId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "SpaceMessage_receiverId_fkey" FOREIGN KEY ("receiverId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_SpaceMessage" ("body", "createdAt", "gymId", "id", "metadataJson", "readAt", "receiverId", "senderId", "type") SELECT "body", "createdAt", "gymId", "id", "metadataJson", "readAt", "receiverId", "senderId", "type" FROM "SpaceMessage";
DROP TABLE "SpaceMessage";
ALTER TABLE "new_SpaceMessage" RENAME TO "SpaceMessage";
CREATE INDEX "SpaceMessage_senderId_receiverId_createdAt_idx" ON "SpaceMessage"("senderId", "receiverId", "createdAt");
CREATE TABLE "new_User" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "email" TEXT,
    "phone" TEXT,
    "passwordHash" TEXT,
    "googleId" TEXT,
    "name" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'CLIENT',
    "avatarUrl" TEXT,
    "activeGymId" TEXT,
    "tokenVersion" INTEGER NOT NULL DEFAULT 0,
    "hidePhoneNumber" BOOLEAN NOT NULL DEFAULT true,
    "preferredUnits" TEXT NOT NULL DEFAULT 'METRIC',
    "preferredTheme" TEXT NOT NULL DEFAULT 'SYSTEM',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);
INSERT INTO "new_User" ("activeGymId", "avatarUrl", "createdAt", "email", "googleId", "id", "name", "passwordHash", "phone", "role", "updatedAt") SELECT "activeGymId", "avatarUrl", "createdAt", "email", "googleId", "id", "name", "passwordHash", "phone", "role", "updatedAt" FROM "User";
DROP TABLE "User";
ALTER TABLE "new_User" RENAME TO "User";
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");
CREATE UNIQUE INDEX "User_phone_key" ON "User"("phone");
CREATE UNIQUE INDEX "User_googleId_key" ON "User"("googleId");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE INDEX "Gym_zone_idx" ON "Gym"("zone");

-- CreateIndex
CREATE INDEX "Gym_pinCode_idx" ON "Gym"("pinCode");

-- CreateIndex
CREATE INDEX "Gym_name_idx" ON "Gym"("name");
