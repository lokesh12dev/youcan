-- Reconciles recovered M1-M6 backend capabilities + Centralized Exercise Media Engine
-- cleanly on top of Workstream A migrations 0001-0024 without touching existing financial/HR triggers.

-- User: Clerk ID + Member onboarding fields
ALTER TABLE "User"
  ADD COLUMN IF NOT EXISTS "clerkUserId" TEXT,
  ADD COLUMN IF NOT EXISTS "onboardingGoal" TEXT,
  ADD COLUMN IF NOT EXISTS "onboardingExperience" TEXT,
  ADD COLUMN IF NOT EXISTS "onboardingEquipmentJson" TEXT,
  ADD COLUMN IF NOT EXISTS "onboardingDaysPerWeek" INTEGER,
  ADD COLUMN IF NOT EXISTS "onboardingWeekdaysJson" TEXT,
  ADD COLUMN IF NOT EXISTS "onboardingBirthday" TEXT,
  ADD COLUMN IF NOT EXISTS "heightCm" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "weightKg" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "artworkAvatarId" TEXT,
  ADD COLUMN IF NOT EXISTS "onboardingCompleted" BOOLEAN NOT NULL DEFAULT false;

CREATE UNIQUE INDEX IF NOT EXISTS "User_clerkUserId_key" ON "User"("clerkUserId");

-- Exercise: Centralized Media Engine & biomechanical enrichment
ALTER TABLE "Exercise"
  ADD COLUMN IF NOT EXISTS "thumbnailUrl" TEXT,
  ADD COLUMN IF NOT EXISTS "cloudinaryPublicId" TEXT,
  ADD COLUMN IF NOT EXISTS "canonicalSlug" TEXT,
  ADD COLUMN IF NOT EXISTS "aliasesJson" TEXT,
  ADD COLUMN IF NOT EXISTS "movementPattern" TEXT,
  ADD COLUMN IF NOT EXISTS "secondaryMusclesJson" TEXT,
  ADD COLUMN IF NOT EXISTS "stabilizingMusclesJson" TEXT,
  ADD COLUMN IF NOT EXISTS "equipment" TEXT,
  ADD COLUMN IF NOT EXISTS "difficulty" TEXT,
  ADD COLUMN IF NOT EXISTS "category" TEXT,
  ADD COLUMN IF NOT EXISTS "instructionsJson" TEXT,
  ADD COLUMN IF NOT EXISTS "commonMistakesJson" TEXT,
  ADD COLUMN IF NOT EXISTS "correctiveCuesJson" TEXT,
  ADD COLUMN IF NOT EXISTS "isWarmup" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "isCooldown" BOOLEAN NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS "Exercise_canonicalSlug_idx" ON "Exercise"("canonicalSlug");
CREATE INDEX IF NOT EXISTS "Exercise_equipment_idx" ON "Exercise"("equipment");

CREATE TABLE IF NOT EXISTS "ExerciseMediaAsset" (
  "id" TEXT NOT NULL,
  "mediaId" TEXT NOT NULL,
  "exerciseId" TEXT NOT NULL,
  "originalFilename" TEXT NOT NULL,
  "sourceArchive" TEXT,
  "sha256" TEXT NOT NULL,
  "mediaType" TEXT NOT NULL DEFAULT 'VIDEO',
  "variation" TEXT,
  "cameraAngle" TEXT,
  "durationSeconds" DOUBLE PRECISION,
  "width" INTEGER,
  "height" INTEGER,
  "fps" TEXT,
  "codec" TEXT,
  "mimeType" TEXT NOT NULL DEFAULT 'video/mp4',
  "bytes" INTEGER NOT NULL DEFAULT 0,
  "thumbnailKey" TEXT,
  "playbackKey" TEXT NOT NULL,
  "storageProvider" TEXT NOT NULL DEFAULT 'LOCAL_LIBRARY',
  "cloudinaryPublicId" TEXT,
  "cloudinarySecureUrl" TEXT,
  "source" TEXT,
  "creator" TEXT,
  "license" TEXT NOT NULL DEFAULT 'UNVERIFIED',
  "attribution" TEXT,
  "classificationConfidence" DOUBLE PRECISION NOT NULL DEFAULT 0.0,
  "reviewStatus" TEXT NOT NULL DEFAULT 'APPROVED',
  "playbackStatus" TEXT NOT NULL DEFAULT 'VERIFIED',
  "isPrimary" BOOLEAN NOT NULL DEFAULT false,
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "ExerciseMediaAsset_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "ExerciseMediaAsset_mediaId_key" ON "ExerciseMediaAsset"("mediaId");
CREATE INDEX IF NOT EXISTS "ExerciseMediaAsset_exerciseId_isPrimary_idx" ON "ExerciseMediaAsset"("exerciseId", "isPrimary");
CREATE INDEX IF NOT EXISTS "ExerciseMediaAsset_sha256_idx" ON "ExerciseMediaAsset"("sha256");
CREATE INDEX IF NOT EXISTS "ExerciseMediaAsset_reviewStatus_playbackStatus_idx" ON "ExerciseMediaAsset"("reviewStatus", "playbackStatus");

ALTER TABLE "ExerciseMediaAsset"
  ADD CONSTRAINT "ExerciseMediaAsset_exerciseId_fkey"
  FOREIGN KEY ("exerciseId") REFERENCES "Exercise"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Programs & Recipes imagery
ALTER TABLE "WorkoutProgram" ADD COLUMN IF NOT EXISTS "coverImageUrl" TEXT;
ALTER TABLE "Recipe" ADD COLUMN IF NOT EXISTS "imageUrl" TEXT;

-- Nutrition targets & Hydration
CREATE TABLE IF NOT EXISTS "NutritionTarget" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "dailyCalories" INTEGER NOT NULL DEFAULT 2200,
  "proteinGrams" INTEGER NOT NULL DEFAULT 150,
  "carbsGrams" INTEGER NOT NULL DEFAULT 230,
  "fatsGrams" INTEGER NOT NULL DEFAULT 70,
  "waterMl" INTEGER NOT NULL DEFAULT 2500,
  "source" TEXT NOT NULL DEFAULT 'MANUAL',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "NutritionTarget_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "NutritionTarget_userId_key" ON "NutritionTarget"("userId");
ALTER TABLE "NutritionTarget"
  ADD CONSTRAINT "NutritionTarget_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "WaterLog" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "clientId" TEXT,
  "amountMl" INTEGER NOT NULL,
  "loggedDate" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "WaterLog_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "WaterLog_clientId_key" ON "WaterLog"("clientId");
CREATE INDEX IF NOT EXISTS "WaterLog_userId_loggedDate_idx" ON "WaterLog"("userId", "loggedDate");
ALTER TABLE "WaterLog"
  ADD CONSTRAINT "WaterLog_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Clerk Webhook idempotency store
CREATE TABLE IF NOT EXISTS "ClerkWebhookEvent" (
  "id" TEXT NOT NULL,
  "svixId" TEXT NOT NULL,
  "eventType" TEXT NOT NULL,
  "clerkUserId" TEXT,
  "status" TEXT NOT NULL DEFAULT 'PROCESSED',
  "detailJson" TEXT,
  "processedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "ClerkWebhookEvent_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "ClerkWebhookEvent_svixId_key" ON "ClerkWebhookEvent"("svixId");
CREATE INDEX IF NOT EXISTS "ClerkWebhookEvent_eventType_processedAt_idx" ON "ClerkWebhookEvent"("eventType", "processedAt");

-- Trainer verification profile (never auto-grants verified coaching status)
CREATE TABLE IF NOT EXISTS "TrainerProfile" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "bio" TEXT,
  "experienceYears" INTEGER NOT NULL DEFAULT 0,
  "qualificationsJson" TEXT,
  "specializationsJson" TEXT,
  "languagesJson" TEXT,
  "availabilityJson" TEXT,
  "verificationStatus" TEXT NOT NULL DEFAULT 'PROFILE_INCOMPLETE',
  "reviewNotes" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "TrainerProfile_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "TrainerProfile_userId_key" ON "TrainerProfile"("userId");
ALTER TABLE "TrainerProfile"
  ADD CONSTRAINT "TrainerProfile_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Leave Requests (linked to Workstream A authoritative Employee) & Trainer Commission Rules
CREATE TABLE IF NOT EXISTS "LeaveRequest" (
  "id" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "employeeId" TEXT NOT NULL,
  "leaveType" TEXT NOT NULL,
  "startDate" DATE NOT NULL,
  "endDate" DATE NOT NULL,
  "daysCount" INTEGER NOT NULL,
  "reason" TEXT,
  "status" TEXT NOT NULL DEFAULT 'PENDING',
  "decidedByUserId" TEXT,
  "decisionNotes" TEXT,
  "decidedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "LeaveRequest_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "LeaveRequest_organizationId_status_idx" ON "LeaveRequest"("organizationId", "status");
CREATE INDEX IF NOT EXISTS "LeaveRequest_employeeId_startDate_idx" ON "LeaveRequest"("employeeId", "startDate");

ALTER TABLE "LeaveRequest"
  ADD CONSTRAINT "LeaveRequest_organizationId_fkey"
  FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "LeaveRequest"
  ADD CONSTRAINT "LeaveRequest_employeeId_fkey"
  FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "TrainerCommissionRule" (
  "id" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "branchId" TEXT,
  "name" TEXT NOT NULL,
  "triggerType" TEXT NOT NULL,
  "flatPaise" BIGINT NOT NULL DEFAULT 0,
  "rateBps" INTEGER NOT NULL DEFAULT 0,
  "effectiveFrom" DATE NOT NULL,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdByUserId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "TrainerCommissionRule_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "TrainerCommissionRule_organizationId_isActive_triggerType_idx"
  ON "TrainerCommissionRule"("organizationId", "isActive", "triggerType");

ALTER TABLE "TrainerCommissionRule"
  ADD CONSTRAINT "TrainerCommissionRule_organizationId_fkey"
  FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TrainerCommissionRule"
  ADD CONSTRAINT "TrainerCommissionRule_branchId_fkey"
  FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE SET NULL ON UPDATE CASCADE;
