import { execFileSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { PrismaClient } from '@prisma/client';

type SqliteRow = Record<string, string | number | null>;

function parseArgs(): { sqlitePath: string; verifyOnly: boolean } {
  const args = process.argv.slice(2);
  let sqlitePath = path.resolve(process.cwd(), 'prisma/dev.db');
  let verifyOnly = false;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--sqlite' && args[i + 1]) {
      sqlitePath = path.resolve(process.cwd(), args[i + 1]);
      i++;
    } else if (args[i] === '--verify') {
      verifyOnly = true;
    }
  }
  return { sqlitePath, verifyOnly };
}

function readSqliteTable(sqlitePath: string, table: string): SqliteRow[] {
  const out = execFileSync(
    'sqlite3',
    ['-readonly', '-json', sqlitePath, `SELECT * FROM "${table}";`],
    { encoding: 'utf8', maxBuffer: 50 * 1024 * 1024 },
  ).trim();
  if (!out) return [];
  return JSON.parse(out) as SqliteRow[];
}

function toDate(val: string | number | null | undefined): Date {
  if (val === null || val === undefined) return new Date();
  if (typeof val === 'number') return new Date(val);
  const asNum = Number(val);
  if (!Number.isNaN(asNum) && /^\d+$/.test(val)) return new Date(asNum);
  return new Date(val);
}

function toNullableDate(val: string | number | null | undefined): Date | null {
  if (val === null || val === undefined || val === '') return null;
  return toDate(val);
}

function toBool(val: string | number | null | undefined): boolean {
  return val === 1 || val === '1' || val === 'true';
}

function toNullableString(val: string | number | null | undefined): string | null {
  if (val === null || val === undefined) return null;
  return String(val);
}

function toNullableInt(val: string | number | null | undefined): number | null {
  if (val === null || val === undefined || val === '') return null;
  return Number(val);
}

function toNullableFloat(val: string | number | null | undefined): number | null {
  if (val === null || val === undefined || val === '') return null;
  return Number(val);
}

async function main() {
  const { sqlitePath, verifyOnly } = parseArgs();
  if (!fs.existsSync(sqlitePath)) {
    throw new Error(`SQLite database not found at ${sqlitePath}`);
  }
  const dbUrl = process.env.DATABASE_URL ?? '';
  if (!dbUrl.startsWith('postgresql://') && !dbUrl.startsWith('postgres://')) {
    throw new Error('DATABASE_URL must point to PostgreSQL before running SQLite migration.');
  }

  const prisma = new PrismaClient();
  await prisma.$connect();

  try {
    const users = readSqliteTable(sqlitePath, 'User');
    const gyms = readSqliteTable(sqlitePath, 'Gym');
    const otpCodes = readSqliteTable(sqlitePath, 'OtpCode');
    const gymMemberships = readSqliteTable(sqlitePath, 'GymMembership');
    const exercises = readSqliteTable(sqlitePath, 'Exercise');
    const spaceMessages = readSqliteTable(sqlitePath, 'SpaceMessage');
    const feedbackRows = readSqliteTable(sqlitePath, 'ExerciseFeedback');
    const workoutPrograms = readSqliteTable(sqlitePath, 'WorkoutProgram');
    const articles = readSqliteTable(sqlitePath, 'Article');
    const dietPlans = readSqliteTable(sqlitePath, 'DietPlan');
    const recipes = readSqliteTable(sqlitePath, 'Recipe');
    const foodLogs = readSqliteTable(sqlitePath, 'FoodLog');
    const formSessions = readSqliteTable(sqlitePath, 'FormSession');
    const crmLeads = readSqliteTable(sqlitePath, 'CrmLead');
    const equipmentItems = readSqliteTable(sqlitePath, 'EquipmentItem');
    const erpTransactions = readSqliteTable(sqlitePath, 'ErpTransaction');
    const workoutPlans = readSqliteTable(sqlitePath, 'WorkoutPlan');
    const workoutPlanExercises = readSqliteTable(sqlitePath, 'WorkoutPlanExercise');
    const workoutSessions = readSqliteTable(sqlitePath, 'WorkoutSession');
    const workoutSessionExercises = readSqliteTable(sqlitePath, 'WorkoutSessionExercise');
    const workoutSets = readSqliteTable(sqlitePath, 'WorkoutSet');

    if (!verifyOnly) {
      await prisma.$transaction(
        async (tx) => {
          if (users.length > 0) {
            await tx.user.createMany({
              data: users.map((r) => ({
                id: String(r.id),
                email: toNullableString(r.email),
                phone: toNullableString(r.phone),
                passwordHash: toNullableString(r.passwordHash),
                googleId: toNullableString(r.googleId),
                name: String(r.name),
                role: String(r.role ?? 'CLIENT'),
                avatarUrl: toNullableString(r.avatarUrl),
                activeGymId: toNullableString(r.activeGymId),
                tokenVersion: Number(r.tokenVersion ?? 0),
                hidePhoneNumber: toBool(r.hidePhoneNumber),
                preferredUnits: String(r.preferredUnits ?? 'METRIC'),
                preferredTheme: String(r.preferredTheme ?? 'SYSTEM'),
                createdAt: toDate(r.createdAt),
                updatedAt: toDate(r.updatedAt),
              })),
              skipDuplicates: true,
            });
          }

          if (gyms.length > 0) {
            await tx.gym.createMany({
              data: gyms.map((r) => ({
                id: String(r.id),
                externalId: toNullableInt(r.externalId),
                name: String(r.name),
                locality: toNullableString(r.locality),
                address: toNullableString(r.address),
                pinCode: toNullableString(r.pinCode),
                zone: toNullableString(r.zone),
                ward: toNullableString(r.ward),
                facilityType: toNullableString(r.facilityType),
                latitude: toNullableFloat(r.latitude),
                longitude: toNullableFloat(r.longitude),
                mapLink: toNullableString(r.mapLink),
                phone: toNullableString(r.phone),
                website: toNullableString(r.website),
                monthlyFeeInr: toNullableInt(r.monthlyFeeInr),
                activeOccupancy: Number(r.activeOccupancy ?? 0),
                inviteCode: String(r.inviteCode),
                ownerId: toNullableString(r.ownerId),
                createdAt: toDate(r.createdAt),
              })),
              skipDuplicates: true,
            });
          }

          if (otpCodes.length > 0) {
            await tx.otpCode.createMany({
              data: otpCodes.map((r) => ({
                id: String(r.id),
                target: String(r.target),
                channel: String(r.channel),
                codeHash: String(r.codeHash),
                attempts: Number(r.attempts ?? 0),
                expiresAt: toDate(r.expiresAt),
                consumed: toBool(r.consumed),
                createdAt: toDate(r.createdAt),
              })),
              skipDuplicates: true,
            });
          }

          if (gymMemberships.length > 0) {
            await tx.gymMembership.createMany({
              data: gymMemberships.map((r) => ({
                id: String(r.id),
                userId: String(r.userId),
                gymId: String(r.gymId),
                trainerId: toNullableString(r.trainerId),
                status: String(r.status ?? 'ACTIVE'),
                planName: String(r.planName ?? 'Standard Monthly'),
                monthlyFeeInr: Number(r.monthlyFeeInr ?? 1500),
                expiresAt: toNullableDate(r.expiresAt),
                createdAt: toDate(r.createdAt),
              })),
              skipDuplicates: true,
            });
          }

          if (exercises.length > 0) {
            await tx.exercise.createMany({
              data: exercises.map((r) => ({
                id: String(r.id),
                assetId: String(r.assetId),
                name: String(r.name),
                section: String(r.section),
                muscleSection: String(r.muscleSection),
                primaryMuscles: String(r.primaryMuscles),
                analysis: toNullableString(r.analysis),
                mediaType: String(r.mediaType ?? 'Video'),
                durationSeconds: toNullableFloat(r.durationSeconds),
                videoPath: toNullableString(r.videoPath),
                targetZones: toNullableString(r.targetZones),
                warningZones: toNullableString(r.warningZones),
                createdAt: toDate(r.createdAt),
              })),
              skipDuplicates: true,
            });
          }

          if (spaceMessages.length > 0) {
            await tx.spaceMessage.createMany({
              data: spaceMessages.map((r) => ({
                id: String(r.id),
                gymId: toNullableString(r.gymId),
                senderId: String(r.senderId),
                receiverId: String(r.receiverId),
                type: String(r.type ?? 'TEXT'),
                body: String(r.body),
                metadataJson: toNullableString(r.metadataJson),
                readAt: toNullableDate(r.readAt),
                createdAt: toDate(r.createdAt),
              })),
              skipDuplicates: true,
            });
          }

          if (feedbackRows.length > 0) {
            await tx.exerciseFeedback.createMany({
              data: feedbackRows.map((r) => ({
                id: String(r.id),
                userId: String(r.userId),
                exerciseId: String(r.exerciseId),
                feltZone: String(r.feltZone),
                isWarningZone: toBool(r.isWarningZone),
                cueReturned: String(r.cueReturned),
                createdAt: toDate(r.createdAt),
              })),
              skipDuplicates: true,
            });
          }

          if (workoutPrograms.length > 0) {
            await tx.workoutProgram.createMany({
              data: workoutPrograms.map((r) => ({
                id: String(r.id),
                title: String(r.title),
                goal: String(r.goal),
                level: String(r.level),
                location: String(r.location),
                daysPerWeek: Number(r.daysPerWeek),
                summary: String(r.summary),
                exercisesJson: String(r.exercisesJson),
                createdAt: toDate(r.createdAt),
              })),
              skipDuplicates: true,
            });
          }

          if (articles.length > 0) {
            await tx.article.createMany({
              data: articles.map((r) => ({
                id: String(r.id),
                title: String(r.title),
                category: String(r.category),
                readMinutes: Number(r.readMinutes ?? 4),
                summary: String(r.summary),
                body: String(r.body),
                createdAt: toDate(r.createdAt),
              })),
              skipDuplicates: true,
            });
          }

          if (dietPlans.length > 0) {
            await tx.dietPlan.createMany({
              data: dietPlans.map((r) => ({
                id: String(r.id),
                title: String(r.title),
                goal: String(r.goal),
                dietType: String(r.dietType),
                dailyCalories: Number(r.dailyCalories),
                proteinGrams: Number(r.proteinGrams),
                carbsGrams: Number(r.carbsGrams),
                fatsGrams: Number(r.fatsGrams),
                isBudget: toBool(r.isBudget),
                summary: String(r.summary),
                createdAt: toDate(r.createdAt),
              })),
              skipDuplicates: true,
            });
          }

          if (recipes.length > 0) {
            await tx.recipe.createMany({
              data: recipes.map((r) => ({
                id: String(r.id),
                title: String(r.title),
                mealType: String(r.mealType),
                calories: Number(r.calories),
                proteinGrams: Number(r.proteinGrams),
                carbsGrams: Number(r.carbsGrams),
                fatsGrams: Number(r.fatsGrams),
                prepMinutes: Number(r.prepMinutes),
                ingredients: String(r.ingredients),
                instructions: String(r.instructions),
                createdAt: toDate(r.createdAt),
              })),
              skipDuplicates: true,
            });
          }

          if (foodLogs.length > 0) {
            await tx.foodLog.createMany({
              data: foodLogs.map((r) => ({
                id: String(r.id),
                userId: String(r.userId),
                clientId: toNullableString(r.clientId),
                mealType: String(r.mealType),
                itemName: String(r.itemName),
                calories: Number(r.calories),
                proteinGrams: Number(r.proteinGrams ?? 0),
                carbsGrams: Number(r.carbsGrams ?? 0),
                fatsGrams: Number(r.fatsGrams ?? 0),
                loggedDate: String(r.loggedDate),
                createdAt: toDate(r.createdAt),
                updatedAt: toDate(r.updatedAt),
              })),
              skipDuplicates: true,
            });
          }

          if (formSessions.length > 0) {
            await tx.formSession.createMany({
              data: formSessions.map((r) => ({
                id: String(r.id),
                userId: String(r.userId),
                exerciseName: String(r.exerciseName),
                totalReps: Number(r.totalReps),
                avgFormScore: Number(r.avgFormScore),
                faultsJson: toNullableString(r.faultsJson),
                createdAt: toDate(r.createdAt),
              })),
              skipDuplicates: true,
            });
          }

          if (crmLeads.length > 0) {
            await tx.crmLead.createMany({
              data: crmLeads.map((r) => ({
                id: String(r.id),
                gymId: String(r.gymId),
                name: String(r.name),
                phone: String(r.phone),
                stage: String(r.stage ?? 'INQUIRY'),
                notes: toNullableString(r.notes),
                createdAt: toDate(r.createdAt),
              })),
              skipDuplicates: true,
            });
          }

          if (equipmentItems.length > 0) {
            await tx.equipmentItem.createMany({
              data: equipmentItems.map((r) => ({
                id: String(r.id),
                gymId: String(r.gymId),
                name: String(r.name),
                status: String(r.status ?? 'OPERATIONAL'),
                lastServicedAt: toNullableString(r.lastServicedAt),
                createdAt: toDate(r.createdAt),
              })),
              skipDuplicates: true,
            });
          }

          if (erpTransactions.length > 0) {
            await tx.erpTransaction.createMany({
              data: erpTransactions.map((r) => ({
                id: String(r.id),
                gymId: String(r.gymId),
                type: String(r.type),
                amountInr: Number(r.amountInr),
                description: String(r.description),
                createdAt: toDate(r.createdAt),
              })),
              skipDuplicates: true,
            });
          }

          if (workoutPlans.length > 0) {
            await tx.workoutPlan.createMany({
              data: workoutPlans.map((r) => ({
                id: String(r.id),
                userId: String(r.userId),
                clientId: toNullableString(r.clientId),
                name: String(r.name),
                splitType: String(r.splitType),
                scheduledWeekdays: String(r.scheduledWeekdays ?? '[]'),
                notes: toNullableString(r.notes),
                createdAt: toDate(r.createdAt),
                updatedAt: toDate(r.updatedAt),
              })),
              skipDuplicates: true,
            });
          }

          if (workoutPlanExercises.length > 0) {
            await tx.workoutPlanExercise.createMany({
              data: workoutPlanExercises.map((r) => ({
                id: String(r.id),
                planId: String(r.planId),
                orderIndex: Number(r.orderIndex),
                exerciseId: toNullableString(r.exerciseId),
                exerciseName: String(r.exerciseName),
                targetSets: Number(r.targetSets ?? 3),
                targetReps: Number(r.targetReps ?? 10),
                restSeconds: Number(r.restSeconds ?? 90),
                notes: toNullableString(r.notes),
              })),
              skipDuplicates: true,
            });
          }

          if (workoutSessions.length > 0) {
            await tx.workoutSession.createMany({
              data: workoutSessions.map((r) => ({
                id: String(r.id),
                userId: String(r.userId),
                clientId: toNullableString(r.clientId),
                planId: toNullableString(r.planId),
                title: String(r.title),
                category: String(r.category),
                status: String(r.status ?? 'COMPLETED'),
                workoutDate: String(r.workoutDate),
                startedAt: toDate(r.startedAt),
                completedAt: toNullableDate(r.completedAt),
                durationSeconds: Number(r.durationSeconds ?? 0),
                estimatedCaloriesBurned: Number(r.estimatedCaloriesBurned ?? 0),
                totalWorkingSets: Number(r.totalWorkingSets ?? 0),
                totalVolumeKg: Number(r.totalVolumeKg ?? 0),
                notes: toNullableString(r.notes),
                createdAt: toDate(r.createdAt),
                updatedAt: toDate(r.updatedAt),
              })),
              skipDuplicates: true,
            });
          }

          if (workoutSessionExercises.length > 0) {
            await tx.workoutSessionExercise.createMany({
              data: workoutSessionExercises.map((r) => ({
                id: String(r.id),
                sessionId: String(r.sessionId),
                orderIndex: Number(r.orderIndex),
                exerciseId: toNullableString(r.exerciseId),
                exerciseName: String(r.exerciseName),
                restSeconds: Number(r.restSeconds ?? 90),
                notes: toNullableString(r.notes),
              })),
              skipDuplicates: true,
            });
          }

          if (workoutSets.length > 0) {
            await tx.workoutSet.createMany({
              data: workoutSets.map((r) => ({
                id: String(r.id),
                sessionExerciseId: String(r.sessionExerciseId),
                setNumber: Number(r.setNumber),
                setType: String(r.setType ?? 'WORKING'),
                weightKg: Number(r.weightKg ?? 0),
                reps: Number(r.reps ?? 0),
                rpe: toNullableFloat(r.rpe),
                completed: toBool(r.completed),
                completedAt: toNullableDate(r.completedAt),
              })),
              skipDuplicates: true,
            });
          }
        },
        { timeout: 60_000 },
      );
    }

    const comparisons: Array<[string, number, number]> = [
      ['User', users.length, await prisma.user.count()],
      ['Gym', gyms.length, await prisma.gym.count()],
      ['OtpCode', otpCodes.length, await prisma.otpCode.count()],
      ['GymMembership', gymMemberships.length, await prisma.gymMembership.count()],
      ['Exercise', exercises.length, await prisma.exercise.count()],
      ['SpaceMessage', spaceMessages.length, await prisma.spaceMessage.count()],
      ['ExerciseFeedback', feedbackRows.length, await prisma.exerciseFeedback.count()],
      ['WorkoutProgram', workoutPrograms.length, await prisma.workoutProgram.count()],
      ['Article', articles.length, await prisma.article.count()],
      ['DietPlan', dietPlans.length, await prisma.dietPlan.count()],
      ['Recipe', recipes.length, await prisma.recipe.count()],
      ['FoodLog', foodLogs.length, await prisma.foodLog.count()],
      ['FormSession', formSessions.length, await prisma.formSession.count()],
      ['CrmLead', crmLeads.length, await prisma.crmLead.count()],
      ['EquipmentItem', equipmentItems.length, await prisma.equipmentItem.count()],
      ['ErpTransaction', erpTransactions.length, await prisma.erpTransaction.count()],
      ['WorkoutPlan', workoutPlans.length, await prisma.workoutPlan.count()],
      ['WorkoutPlanExercise', workoutPlanExercises.length, await prisma.workoutPlanExercise.count()],
      ['WorkoutSession', workoutSessions.length, await prisma.workoutSession.count()],
      ['WorkoutSessionExercise', workoutSessionExercises.length, await prisma.workoutSessionExercise.count()],
      ['WorkoutSet', workoutSets.length, await prisma.workoutSet.count()],
    ];

    let mismatch = false;
    console.log('\nSQLite -> PostgreSQL Row Count Verification:');
    for (const [model, srcCount, dstCount] of comparisons) {
      const ok = dstCount >= srcCount;
      if (!ok) mismatch = true;
      console.log(`  ${model.padEnd(24)} SQLite=${String(srcCount).padStart(5)} | Postgres=${String(dstCount).padStart(5)} | ${ok ? 'OK' : 'MISMATCH'}`);
    }

    // Representative ID, relationship & value integrity checks
    for (const srcUser of users) {
      const pgUser = await prisma.user.findUnique({ where: { id: String(srcUser.id) } });
      if (!pgUser || pgUser.email !== toNullableString(srcUser.email) || pgUser.role !== String(srcUser.role ?? 'CLIENT')) {
        throw new Error(`User equivalence failure for id=${srcUser.id}`);
      }
    }
    if (gyms.length > 0) {
      const firstGym = gyms[0];
      const pgGym = await prisma.gym.findUnique({ where: { id: String(firstGym.id) } });
      if (!pgGym || pgGym.name !== String(firstGym.name) || pgGym.inviteCode !== String(firstGym.inviteCode)) {
        throw new Error(`Representative Gym equivalence failure for id=${firstGym.id}`);
      }
    }
    if (exercises.length > 0) {
      const firstEx = exercises[0];
      const pgEx = await prisma.exercise.findUnique({ where: { id: String(firstEx.id) } });
      if (!pgEx || pgEx.assetId !== String(firstEx.assetId)) {
        throw new Error(`Representative Exercise equivalence failure for id=${firstEx.id}`);
      }
    }
    if (gymMemberships.length > 0) {
      const firstMem = gymMemberships[0];
      const pgMem = await prisma.gymMembership.findUnique({
        where: { id: String(firstMem.id) },
        include: { user: true, gym: true },
      });
      if (!pgMem || !pgMem.user || !pgMem.gym) {
        throw new Error(`Representative GymMembership relation failure for id=${firstMem.id}`);
      }
    }

    if (mismatch) {
      throw new Error('Table row count mismatch detected between SQLite source and PostgreSQL target.');
    }
    console.log('Representative ID, field value, and relationship checks PASSED.');
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
