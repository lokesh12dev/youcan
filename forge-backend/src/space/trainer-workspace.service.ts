import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  IsArray,
  IsDateString,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { AuthenticatedUser } from '../auth/decorators';
import { PrismaService } from '../prisma/prisma.service';
import { activeCoachingMembership, FOOD_SUMMARY_MESSAGE_TYPE } from './coaching-access';
import { SpaceGateway } from './space.gateway';

export class TrainerProgramExerciseDto {
  @IsOptional()
  @IsString()
  exerciseId?: string;

  @IsString()
  @MinLength(1)
  @MaxLength(160)
  exerciseName: string;

  @IsInt()
  @Min(1)
  @Max(20)
  targetSets: number;

  @IsInt()
  @Min(1)
  @Max(200)
  targetReps: number;

  @IsOptional()
  @IsInt()
  @Min(15)
  @Max(600)
  restSeconds?: number;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  notes?: string;
}

export class CreateTrainerProgramDto {
  @IsString()
  clientId: string;

  @IsString()
  @MinLength(2)
  @MaxLength(140)
  name: string;

  @IsString()
  @MinLength(2)
  @MaxLength(60)
  splitType: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  scheduledWeekdays?: string[];

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => TrainerProgramExerciseDto)
  exercises: TrainerProgramExerciseDto[];
}

export class AssignNutritionTargetsDto {
  @IsString()
  clientId: string;

  @IsInt()
  @Min(1000)
  @Max(8000)
  dailyCalories: number;

  @IsInt()
  @Min(30)
  @Max(450)
  proteinGrams: number;

  @IsInt()
  @Min(20)
  @Max(900)
  carbsGrams: number;

  @IsInt()
  @Min(15)
  @Max(300)
  fatsGrams: number;

  @IsOptional()
  @IsInt()
  @Min(1000)
  @Max(8000)
  waterMl?: number;

  @IsOptional()
  @IsString()
  @MaxLength(400)
  coachingNote?: string;
}

export class AssignClientDietPlanDto {
  @IsString()
  clientId: string;

  @IsString()
  dietPlanId: string;

  @IsOptional()
  @IsString()
  @MaxLength(400)
  coachingNote?: string;
}

export class CreateTrainerAppointmentDto {
  @IsOptional()
  @IsString()
  clientId?: string;

  @IsOptional()
  @IsString()
  customerId?: string;

  @IsOptional()
  @IsString()
  organizationId?: string;

  @IsOptional()
  @IsString()
  branchId?: string;

  @IsOptional()
  @IsString()
  packageContractId?: string;

  @IsDateString()
  scheduledStartAt: string;

  @IsDateString()
  scheduledEndAt: string;

  @IsOptional()
  @IsString()
  @MaxLength(400)
  notes?: string;
}

export class CreateTrainerNoteDto {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  title?: string;

  @IsString()
  @MinLength(1)
  @MaxLength(3000)
  body: string;

  @IsOptional()
  @IsIn(['COACHING', 'INJURY', 'NUTRITION', 'ADHERENCE', 'MILESTONE'])
  category?: 'COACHING' | 'INJURY' | 'NUTRITION' | 'ADHERENCE' | 'MILESTONE';
}

export class SubmitCheckInDto {
  @IsOptional()
  @IsString()
  trainerId?: string;

  @IsOptional()
  @IsString()
  gymId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  weekStartDate?: string;

  @IsOptional()
  @IsNumber()
  @Min(25)
  @Max(300)
  weightKg?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(10)
  adherenceScore?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(10)
  energyScore?: number;

  @IsOptional()
  @IsNumber()
  @Min(1)
  @Max(20)
  sleepHours?: number;

  @IsOptional()
  @IsString()
  @MaxLength(1500)
  notes?: string;
}

export class ReviewCheckInDto {
  @IsString()
  @MinLength(1)
  @MaxLength(1500)
  feedback: string;
}

export class CreateProgramTemplateDto {
  @IsString()
  @MinLength(2)
  @MaxLength(140)
  name: string;

  @IsString()
  @MinLength(2)
  @MaxLength(60)
  splitType: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  scheduledWeekdays?: string[];

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => TrainerProgramExerciseDto)
  exercises: TrainerProgramExerciseDto[];
}

export class UpdateAppointmentStatusDto {
  @IsIn(['CHECKED_IN', 'COMPLETED', 'CANCELLED_BY_TRAINER', 'NO_SHOW', 'RESCHEDULED'])
  status: 'CHECKED_IN' | 'COMPLETED' | 'CANCELLED_BY_TRAINER' | 'NO_SHOW' | 'RESCHEDULED';

  @IsOptional()
  @IsString()
  @MaxLength(300)
  reason?: string;
}

export class ShareMealWithClientDto {
  @IsString()
  clientId: string;

  @IsString()
  mealPresetId: string;

  @IsOptional()
  @IsString()
  @MaxLength(400)
  coachingNote?: string;

  @IsOptional()
  @IsString()
  gymId?: string;
}

export class ShareRecipeWithClientDto {
  @IsString()
  clientId: string;

  @IsString()
  recipeId: string;

  @IsOptional()
  @IsString()
  @MaxLength(400)
  coachingNote?: string;

  @IsOptional()
  @IsString()
  gymId?: string;
}

export class TrainerProfileUpdateDto {
  @IsOptional()
  @IsString()
  @MaxLength(1500)
  bio?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(60)
  experienceYears?: number;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  qualifications?: string[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  specializations?: string[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  languages?: string[];

  @IsOptional()
  @IsString()
  @MaxLength(1500)
  availabilityJson?: string;
}

@Injectable()
export class TrainerWorkspaceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly gateway: SpaceGateway,
  ) {}

  private async assertAssignedClient(trainerUserId: string, clientId: string) {
    const assignment = await this.prisma.gymMembership.findFirst({
      where: {
        ...activeCoachingMembership(),
        userId: clientId,
        trainerId: trainerUserId,
      },
      include: {
        user: { select: { id: true, name: true, email: true } },
        gym: { select: { id: true, name: true } },
      },
    });
    if (!assignment) {
      throw new ForbiddenException(
        'Access denied: client is not actively assigned to this trainer.',
      );
    }
    return assignment;
  }

  async getTrainerProfile(userId: string) {
    const existing = await this.prisma.trainerProfile.findUnique({ where: { userId } });
    if (existing) return existing;
    return {
      userId,
      bio: null,
      experienceYears: 0,
      qualificationsJson: '[]',
      specializationsJson: '[]',
      languagesJson: '[]',
      availabilityJson: null,
      verificationStatus: 'PROFILE_INCOMPLETE',
      reviewNotes: null,
    };
  }

  async upsertTrainerProfile(userId: string, dto: TrainerProfileUpdateDto) {
    const current = await this.prisma.trainerProfile.findUnique({ where: { userId } });
    // Completing profile never self-approves APPROVED status; only shifts PROFILE_INCOMPLETE -> VERIFICATION_PENDING.
    const nextStatus =
      current && current.verificationStatus !== 'PROFILE_INCOMPLETE'
        ? current.verificationStatus
        : 'VERIFICATION_PENDING';

    return this.prisma.trainerProfile.upsert({
      where: { userId },
      create: {
        userId,
        bio: dto.bio?.trim() ?? null,
        experienceYears: dto.experienceYears ?? 0,
        qualificationsJson: JSON.stringify(dto.qualifications ?? []),
        specializationsJson: JSON.stringify(dto.specializations ?? []),
        languagesJson: JSON.stringify(dto.languages ?? []),
        availabilityJson: dto.availabilityJson ?? null,
        verificationStatus: nextStatus,
      },
      update: {
        ...(dto.bio !== undefined ? { bio: dto.bio.trim() || null } : {}),
        ...(dto.experienceYears !== undefined ? { experienceYears: dto.experienceYears } : {}),
        ...(dto.qualifications !== undefined
          ? { qualificationsJson: JSON.stringify(dto.qualifications) }
          : {}),
        ...(dto.specializations !== undefined
          ? { specializationsJson: JSON.stringify(dto.specializations) }
          : {}),
        ...(dto.languages !== undefined ? { languagesJson: JSON.stringify(dto.languages) } : {}),
        ...(dto.availabilityJson !== undefined ? { availabilityJson: dto.availabilityJson } : {}),
        verificationStatus: nextStatus,
      },
    });
  }

  async getTrainerDashboard(trainer: AuthenticatedUser) {
    const now = new Date();
    const startOfToday = new Date(now.toISOString().slice(0, 10) + 'T00:00:00.000Z');
    const endOfToday = new Date(now.toISOString().slice(0, 10) + 'T23:59:59.999Z');
    const sevenDaysAgoIso = new Date(Date.now() - 7 * 86_400_000).toISOString().slice(0, 10);

    const [memberships, unreadMessagesCount, upcomingAppointments, ptContracts, pendingCheckIns] =
      await Promise.all([
        this.prisma.gymMembership.findMany({
          where: { ...activeCoachingMembership(), trainerId: trainer.userId },
          include: {
            user: { select: { id: true, name: true } },
            gym: { select: { id: true, name: true } },
          },
          take: 100,
        }),
        this.prisma.spaceMessage.count({
          where: { receiverId: trainer.userId, readAt: null },
        }),
        this.prisma.trainingAppointment.findMany({
          where: {
            trainerUserId: trainer.userId,
            scheduledStartAt: { gte: startOfToday },
            status: { in: ['SCHEDULED', 'CONFIRMED', 'CHECKED_IN'] },
          },
          include: {
            customer: { select: { id: true, fullName: true } },
          },
          orderBy: { scheduledStartAt: 'asc' },
          take: 20,
        }),
        this.prisma.trainingPackageContract.findMany({
          where: { assignedTrainerUserId: trainer.userId, status: 'ACTIVE' },
          include: {
            ledgerEntries: { select: { sessionsDelta: true } },
          },
          take: 100,
        }),
        this.prisma.clientCheckIn.findMany({
          where: { trainerId: trainer.userId, status: 'PENDING' },
          include: { client: { select: { id: true, name: true } } },
          orderBy: { createdAt: 'desc' },
          take: 10,
        }),
      ]);

    const clientIds = memberships.map((m) => m.user.id);
    const recentWorkouts = clientIds.length
      ? await this.prisma.workoutSession.findMany({
          where: {
            userId: { in: clientIds },
            status: 'COMPLETED',
            workoutDate: { gte: sevenDaysAgoIso },
          },
          select: { userId: true, workoutDate: true },
        })
      : [];

    const activeClientSet = new Set(recentWorkouts.map((w) => w.userId));
    const clientsNeedingAttention = memberships
      .filter((m) => !activeClientSet.has(m.user.id))
      .map((m) => ({
        clientId: m.user.id,
        clientName: m.user.name,
        gymName: m.gym.name,
        reason: 'No completed workouts logged in the past 7 days',
      }));

    const totalPtCreditsRemaining = ptContracts.reduce((acc, contract) => {
      const remaining = contract.ledgerEntries.reduce((s, e) => s + e.sessionsDelta, 0);
      return acc + Math.max(0, remaining);
    }, 0);

    const todaysAppointments = upcomingAppointments.filter(
      (a) => a.scheduledStartAt >= startOfToday && a.scheduledStartAt <= endOfToday,
    );

    return {
      assignedClientsCount: memberships.length,
      activeClientsThisWeek: activeClientSet.size,
      unreadCoachingMessages: unreadMessagesCount,
      todaysAppointmentsCount: todaysAppointments.length,
      totalActivePtCreditsRemaining: totalPtCreditsRemaining,
      pendingCheckInsCount: pendingCheckIns.length,
      pendingCheckIns: pendingCheckIns.map((ci) => ({
        id: ci.id,
        clientId: ci.clientId,
        clientName: ci.client.name,
        weekStartDate: ci.weekStartDate,
        weightKg: ci.weightKg,
        adherenceScore: ci.adherenceScore,
        energyScore: ci.energyScore,
        sleepHours: ci.sleepHours,
        notes: ci.notes,
        createdAt: ci.createdAt.toISOString(),
      })),
      clientsNeedingAttention,
      upcomingAppointments: upcomingAppointments.map((a) => ({
        id: a.id,
        customerId: a.customerId,
        customerName: a.customer.fullName,
        scheduledStartAt: a.scheduledStartAt.toISOString(),
        scheduledEndAt: a.scheduledEndAt.toISOString(),
        status: a.status,
        notes: a.notes,
      })),
    };
  }

  async getClientOverview(trainer: AuthenticatedUser, clientId: string) {
    const assignment = await this.assertAssignedClient(trainer.userId, clientId);
    const [
      workouts,
      plans,
      nutritionTarget,
      sharedDietCards,
      clientProfile,
      activeDietPlan,
      checkIns,
      linkedCustomer,
      bodyMeasurements,
      recentFoodLogs,
    ] = await Promise.all([
      this.prisma.workoutSession.findMany({
        where: { userId: clientId, status: 'COMPLETED' },
        orderBy: { workoutDate: 'desc' },
        take: 30,
        select: {
          id: true,
          title: true,
          category: true,
          workoutDate: true,
          durationSeconds: true,
          estimatedCaloriesBurned: true,
          totalVolumeKg: true,
          exercises: {
            orderBy: { orderIndex: 'asc' },
            include: {
              sets: { orderBy: { setNumber: 'asc' } },
            },
          },
        },
      }),
      this.prisma.workoutPlan.findMany({
        where: { userId: clientId },
        include: { exercises: { orderBy: { orderIndex: 'asc' } } },
        orderBy: { updatedAt: 'desc' },
        take: 10,
      }),
      this.prisma.nutritionTarget.findUnique({ where: { userId: clientId } }),
      this.prisma.spaceMessage.findMany({
        where: {
          gymId: assignment.gymId,
          senderId: clientId,
          receiverId: trainer.userId,
          OR: [
            { type: FOOD_SUMMARY_MESSAGE_TYPE },
            {
              type: 'DIET_CARD',
              body: { startsWith: 'Authorized Food Diary Summary (' },
              metadataJson: { startsWith: '{"authorizedByClient":true,' },
            },
          ],
        },
        orderBy: { createdAt: 'desc' },
        take: 7,
      }),
      this.prisma.user.findUnique({
        where: { id: clientId },
        select: {
          heightCm: true,
          weightKg: true,
          onboardingGoal: true,
          onboardingExperience: true,
          onboardingDaysPerWeek: true,
          preferredUnits: true,
        },
      }),
      this.prisma.dietPlanAssignment.findFirst({
        where: { userId: clientId, active: true },
        orderBy: { assignedAt: 'desc' },
        include: { dietPlan: true },
      }),
      this.prisma.clientCheckIn.findMany({
        where: { clientId, trainerId: trainer.userId },
        orderBy: { createdAt: 'desc' },
        take: 10,
      }),
      this.prisma.customer.findFirst({
        where: { linkedUserId: clientId, status: 'ACTIVE' },
        include: {
          ptPackageContracts: {
            where: { status: 'ACTIVE' },
            include: { ledgerEntries: { select: { sessionsDelta: true } } },
          },
          trainingAppointments: {
            where: { trainerUserId: trainer.userId },
            orderBy: { scheduledStartAt: 'desc' },
            take: 10,
          },
        },
      }),
      this.prisma.bodyMeasurement.findMany({
        where: { userId: clientId },
        orderBy: { measuredOn: 'desc' },
        take: 60,
      }),
      // Diary review: last 7 days of the assigned client's food logs.
      // Reachable only through this coach-gated overview (assertAssignedClient
      // above); the client never exposes raw logs to arbitrary trainers.
      this.prisma.foodLog.findMany({
        where: {
          userId: clientId,
          loggedDate: {
            gte: new Date(Date.now() - 6 * 24 * 3600 * 1000)
              .toISOString()
              .slice(0, 10),
          },
        },
        orderBy: [{ loggedDate: 'desc' }, { createdAt: 'desc' }],
        take: 60,
        select: {
          id: true,
          loggedDate: true,
          mealType: true,
          itemName: true,
          calories: true,
          proteinGrams: true,
          carbsGrams: true,
          fatsGrams: true,
          quantity: true,
          servingLabel: true,
        },
      }),
    ]);

    const activePtCreditsRemaining = linkedCustomer
      ? linkedCustomer.ptPackageContracts.reduce(
          (sum, c) =>
            sum +
            Math.max(
              0,
              c.ledgerEntries.reduce((s, e) => s + e.sessionsDelta, 0),
            ),
          0,
        )
      : 0;

    const prMap = new Map<
      string,
      {
        exerciseKey: string;
        exerciseName: string;
        maxWeightKg: number;
        bestEstimated1RmKg: number;
        bestSetVolumeKg: number;
        lastPerformedDate: string;
        totalCompletedSets: number;
      }
    >();
    for (const s of workouts) {
      for (const ex of s.exercises) {
        const key = ex.exerciseName.trim().toLowerCase();
        if (!key) continue;
        const working = ex.sets.filter(
          (set) => set.completed && set.setType !== 'WARMUP' && set.reps > 0,
        );
        if (working.length === 0) continue;
        let record = prMap.get(key);
        if (!record) {
          record = {
            exerciseKey: key,
            exerciseName: ex.exerciseName.trim(),
            maxWeightKg: 0,
            bestEstimated1RmKg: 0,
            bestSetVolumeKg: 0,
            lastPerformedDate: s.workoutDate,
            totalCompletedSets: 0,
          };
          prMap.set(key, record);
        }
        record.totalCompletedSets += working.length;
        for (const set of working) {
          if (set.weightKg > record.maxWeightKg) {
            record.maxWeightKg = set.weightKg;
          }
          const e1rm =
            Math.round(set.weightKg * (1 + set.reps / 30) * 10) / 10;
          if (e1rm > record.bestEstimated1RmKg) {
            record.bestEstimated1RmKg = e1rm;
          }
          const vol = Math.round(set.weightKg * set.reps * 10) / 10;
          if (vol > record.bestSetVolumeKg) {
            record.bestSetVolumeKg = vol;
          }
        }
      }
    }
    const personalRecords = Array.from(prMap.values())
      .sort((a, b) => b.lastPerformedDate.localeCompare(a.lastPerformedDate))
      .slice(0, 12);

    return {
      client: {
        id: assignment.user.id,
        name: assignment.user.name,
        gymId: assignment.gym.id,
        gymName: assignment.gym.name,
        membershipStatus: assignment.status,
      },
      profileMetrics: clientProfile,
      recentWorkouts: workouts.slice(0, 15).map((w) => ({
        id: w.id,
        title: w.title,
        category: w.category,
        workoutDate: w.workoutDate,
        durationSeconds: w.durationSeconds,
        estimatedCaloriesBurned: w.estimatedCaloriesBurned,
        totalVolumeKg: w.totalVolumeKg,
      })),
      personalRecords,
      bodyMeasurements,
      weightTrend: [...bodyMeasurements]
        .filter((m) => m.weightKg != null)
        .reverse()
        .map((m) => ({
          measuredOn: m.measuredOn,
          weightKg: m.weightKg,
          bodyFatPct: m.bodyFatPct,
        })),
      assignedPlans: plans,
      nutritionTarget,
      recentFoodLogs,
      activeDietPlan: activeDietPlan
        ? {
            assignmentId: activeDietPlan.id,
            assignedAt: activeDietPlan.assignedAt,
            assignedByUserId: activeDietPlan.assignedByUserId,
            assignedByCurrentTrainer: activeDietPlan.assignedByUserId === trainer.userId,
            plan: {
              id: activeDietPlan.dietPlan.id,
              title: activeDietPlan.dietPlan.title,
              goal: activeDietPlan.dietPlan.goal,
              dietType: activeDietPlan.dietPlan.dietType,
              dailyCalories: activeDietPlan.dietPlan.dailyCalories,
              proteinGrams: activeDietPlan.dietPlan.proteinGrams,
              carbsGrams: activeDietPlan.dietPlan.carbsGrams,
              fatsGrams: activeDietPlan.dietPlan.fatsGrams,
            },
          }
        : null,
      sharedDietCards,
      checkIns,
      ptSummary: linkedCustomer
        ? {
            customerId: linkedCustomer.id,
            organizationId: linkedCustomer.organizationId,
            branchId: linkedCustomer.homeBranchId,
            activePtCreditsRemaining,
            activeContracts: linkedCustomer.ptPackageContracts.map((c) => ({
              id: c.id,
              packageNameSnapshot: c.packageNameSnapshot,
              totalSessions: c.totalSessions,
              remainingSessions: Math.max(
                0,
                c.ledgerEntries.reduce((s, e) => s + e.sessionsDelta, 0),
              ),
            })),
            appointments: linkedCustomer.trainingAppointments,
          }
        : null,
    };
  }

  async createAndAssignProgram(
    trainer: AuthenticatedUser,
    dto: CreateTrainerProgramDto,
  ) {
    const assignment = await this.assertAssignedClient(trainer.userId, dto.clientId);
    if (dto.exercises.length === 0) {
      throw new BadRequestException('A workout program must include at least one exercise.');
    }

    const versionTag = `v${Date.now().toString().slice(-4)}`;
    const planName = `${dto.name.trim()} (${versionTag})`;
    const normalizedWeekdays = this.normalizeWeekdaysToIso(
      dto.scheduledWeekdays ?? [],
    );

    const createdPlan = await this.prisma.workoutPlan.create({
      data: {
        userId: dto.clientId,
        name: planName,
        splitType: this.normalizeSplitType(dto.splitType),
        scheduledWeekdays: JSON.stringify(normalizedWeekdays),
        notes: [
          `Assigned by Trainer ${trainer.name}`,
          dto.notes?.trim() || null,
        ]
          .filter(Boolean)
          .join(' — '),
        exercises: {
          create: dto.exercises.map((ex, idx) => ({
            orderIndex: idx,
            exerciseId: ex.exerciseId ?? null,
            exerciseName: ex.exerciseName.trim(),
            targetSets: ex.targetSets,
            targetReps: ex.targetReps,
            restSeconds: ex.restSeconds ?? 90,
            notes: ex.notes?.trim() ?? null,
          })),
        },
      },
      include: { exercises: { orderBy: { orderIndex: 'asc' } } },
    });

    const summaryCard = await this.prisma.spaceMessage.create({
      data: {
        gymId: assignment.gymId,
        senderId: trainer.userId,
        receiverId: dto.clientId,
        type: 'WORKOUT_CARD',
        body: `New Program Assigned: ${planName} (${dto.exercises.length} exercises · ${dto.splitType}). Ready in your Workout Plans tab.`,
        metadataJson: JSON.stringify({
          planId: createdPlan.id,
          splitType: dto.splitType,
          exerciseCount: dto.exercises.length,
        }),
      },
    });
    this.gateway.emitNewMessage(summaryCard);

    return {
      plan: createdPlan,
      inboxMessageId: summaryCard.id,
    };
  }

  async assignNutritionTargets(
    trainer: AuthenticatedUser,
    dto: AssignNutritionTargetsDto,
  ) {
    const assignment = await this.assertAssignedClient(trainer.userId, dto.clientId);

    const target = await this.prisma.$transaction(async (tx) => {
      const values = {
        dailyCalories: dto.dailyCalories,
        proteinGrams: dto.proteinGrams,
        carbsGrams: dto.carbsGrams,
        fatsGrams: dto.fatsGrams,
        waterMl: dto.waterMl ?? 2500,
        source: 'TRAINER',
        assignedByUserId: trainer.userId,
        effectiveFrom: new Date(),
      };
      const saved = await tx.nutritionTarget.upsert({
        where: { userId: dto.clientId },
        create: { userId: dto.clientId, ...values },
        update: values,
      });
      await tx.nutritionTargetVersion.create({
        data: {
          userId: dto.clientId,
          dailyCalories: dto.dailyCalories,
          proteinGrams: dto.proteinGrams,
          carbsGrams: dto.carbsGrams,
          fatsGrams: dto.fatsGrams,
          waterMl: dto.waterMl ?? 2500,
          source: 'TRAINER',
          assignedByUserId: trainer.userId,
          note: dto.coachingNote?.trim() || 'Assigned by trainer',
        },
      });
      return saved;
    });

    const msg = await this.prisma.spaceMessage.create({
      data: {
        gymId: assignment.gymId,
        senderId: trainer.userId,
        receiverId: dto.clientId,
        type: 'DIET_CARD',
        body: `Trainer Nutrition Targets Updated: ${dto.dailyCalories} kcal · P ${dto.proteinGrams}g · C ${dto.carbsGrams}g · F ${dto.fatsGrams}g · Water ${dto.waterMl ?? 2500}ml.${dto.coachingNote ? `\nNote: ${dto.coachingNote}` : ''}`,
        metadataJson: JSON.stringify({ targetId: target.id }),
      },
    });
    this.gateway.emitNewMessage(msg);

    return { target, inboxMessageId: msg.id };
  }

  async assignClientDietPlan(
    trainer: AuthenticatedUser,
    dto: AssignClientDietPlanDto,
  ) {
    const assignment = await this.assertAssignedClient(
      trainer.userId,
      dto.clientId,
    );
    const plan = await this.prisma.dietPlan.findUnique({
      where: { id: dto.dietPlanId },
    });
    if (!plan) throw new NotFoundException('Diet plan not found.');

    const note = dto.coachingNote?.trim() || null;
    const values = {
      dailyCalories: plan.dailyCalories,
      proteinGrams: plan.proteinGrams,
      carbsGrams: plan.carbsGrams,
      fatsGrams: plan.fatsGrams,
      source: 'TRAINER',
      assignedByUserId: trainer.userId,
      effectiveFrom: new Date(),
    };

    const target = await this.prisma.$transaction(async (tx) => {
      const saved = await tx.nutritionTarget.upsert({
        where: { userId: dto.clientId },
        create: {
          userId: dto.clientId,
          ...values,
          fiberGrams: plan.fiberGrams,
          waterMl: 2500,
        },
        update: { ...values, fiberGrams: plan.fiberGrams },
      });
      await tx.nutritionTargetVersion.create({
        data: {
          userId: dto.clientId,
          dailyCalories: plan.dailyCalories,
          proteinGrams: plan.proteinGrams,
          carbsGrams: plan.carbsGrams,
          fatsGrams: plan.fatsGrams,
          waterMl: 2500,
          source: 'TRAINER',
          assignedByUserId: trainer.userId,
          note: [`Diet plan: ${plan.title}`, note].filter(Boolean).join(' — '),
        },
      });
      await tx.dietPlanAssignment.updateMany({
        where: { userId: dto.clientId, active: true },
        data: { active: false },
      });
      await tx.dietPlanAssignment.create({
        data: {
          userId: dto.clientId,
          dietPlanId: plan.id,
          assignedByUserId: trainer.userId,
          active: true,
        },
      });
      return saved;
    });

    const msg = await this.prisma.spaceMessage.create({
      data: {
        gymId: assignment.gymId,
        senderId: trainer.userId,
        receiverId: dto.clientId,
        type: 'DIET_CARD',
        body: `Diet Plan Assigned: ${plan.title} · ${plan.dailyCalories} kcal · P ${plan.proteinGrams}g · C ${plan.carbsGrams}g · F ${plan.fatsGrams}g. Ready in your Nutrition tab.${note ? `\nNote: ${note}` : ''}`,
        metadataJson: JSON.stringify({
          dietPlanId: plan.id,
          dailyCalories: plan.dailyCalories,
          proteinGrams: plan.proteinGrams,
        }),
      },
    });
    this.gateway.emitNewMessage(msg);

    return {
      assignedPlanId: plan.id,
      assignedPlanTitle: plan.title,
      target,
      inboxMessageId: msg.id,
    };
  }

  async listTrainerAppointments(trainer: AuthenticatedUser) {
    return this.prisma.trainingAppointment.findMany({
      where: { trainerUserId: trainer.userId },
      include: {
        customer: { select: { id: true, fullName: true } },
        packageContract: { select: { id: true, packageNameSnapshot: true, totalSessions: true } },
      },
      orderBy: { scheduledStartAt: 'asc' },
      take: 50,
    });
  }

  async bookAppointment(
    trainer: AuthenticatedUser,
    dto: CreateTrainerAppointmentDto,
  ) {
    const start = new Date(dto.scheduledStartAt);
    const end = new Date(dto.scheduledEndAt);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end <= start) {
      throw new BadRequestException('Valid scheduledStartAt and scheduledEndAt are required.');
    }

    let customerId = dto.customerId;
    let organizationId = dto.organizationId;
    let branchId = dto.branchId;
    let packageContractId = dto.packageContractId ?? null;

    if ((!customerId || !organizationId || !branchId) && dto.clientId) {
      await this.assertAssignedClient(trainer.userId, dto.clientId);
      const linked = await this.prisma.customer.findFirst({
        where: { linkedUserId: dto.clientId, status: 'ACTIVE' },
        include: {
          ptPackageContracts: { where: { status: 'ACTIVE' }, take: 1 },
          organization: {
            include: { branches: { take: 1, select: { id: true } } },
          },
        },
      });
      if (!linked) {
        throw new BadRequestException(
          'Client does not have an active gym billing profile linked for PT scheduling.',
        );
      }
      customerId = linked.id;
      organizationId = linked.organizationId;
      branchId = linked.homeBranchId ?? linked.organization.branches[0]?.id;
      if (!packageContractId && linked.ptPackageContracts[0]) {
        packageContractId = linked.ptPackageContracts[0].id;
      }
    }

    if (!customerId || !organizationId || !branchId) {
      throw new BadRequestException(
        'customerId, organizationId, and branchId (or linked clientId) are required.',
      );
    }

    // Conflict prevention: reject overlapping scheduled/checked-in sessions for this trainer
    const conflict = await this.prisma.trainingAppointment.findFirst({
      where: {
        trainerUserId: trainer.userId,
        status: { in: ['SCHEDULED', 'CONFIRMED', 'CHECKED_IN'] },
        scheduledStartAt: { lt: end },
        scheduledEndAt: { gt: start },
      },
      select: { id: true, scheduledStartAt: true, scheduledEndAt: true },
    });
    if (conflict) {
      throw new ConflictException(
        'Scheduling conflict: you already have a PT session booked in this time slot.',
      );
    }

    return this.prisma.trainingAppointment.create({
      data: {
        organizationId,
        branchId,
        customerId,
        trainerUserId: trainer.userId,
        packageContractId,
        scheduledStartAt: start,
        scheduledEndAt: end,
        status: 'SCHEDULED',
        notes: dto.notes?.trim() ?? null,
        createdByUserId: trainer.userId,
      },
    });
  }

  async updateAppointmentStatus(
    trainer: AuthenticatedUser,
    appointmentId: string,
    dto: UpdateAppointmentStatusDto,
  ) {
    const existing = await this.prisma.trainingAppointment.findUnique({
      where: { id: appointmentId },
    });
    if (!existing) {
      throw new NotFoundException('PT appointment not found.');
    }
    if (existing.trainerUserId !== trainer.userId && trainer.role !== 'OWNER') {
      throw new ForbiddenException('Only the assigned trainer can update this PT appointment.');
    }

    const updated = await this.prisma.trainingAppointment.update({
      where: { id: appointmentId },
      data: {
        status: dto.status,
        completedAt: dto.status === 'COMPLETED' ? new Date() : existing.completedAt,
        cancelledAt:
          dto.status === 'CANCELLED_BY_TRAINER' ? new Date() : existing.cancelledAt,
        cancellationReason:
          dto.status === 'CANCELLED_BY_TRAINER' ? dto.reason ?? 'Cancelled by trainer' : existing.cancellationReason,
      },
    });

    // Single-deduction idempotent PT session credit consumption on COMPLETED
    if (dto.status === 'COMPLETED' && existing.packageContractId) {
      const idempotencyKey = `trainer-complete-${appointmentId}`;
      const alreadyDeducted = await this.prisma.ptPackageLedger.findFirst({
        where: {
          packageContractId: existing.packageContractId,
          idempotencyKey,
        },
        select: { id: true },
      });
      if (!alreadyDeducted) {
        await this.prisma.ptPackageLedger.create({
          data: {
            organizationId: existing.organizationId,
            packageContractId: existing.packageContractId,
            customerId: existing.customerId,
            appointmentId: existing.id,
            entryType: 'SESSION_COMPLETED',
            sessionsDelta: -1,
            reservedDelta: 0,
            recognizedAmountPaise: 0n,
            note: `PT session completed by trainer ${trainer.name}`,
            idempotencyKey,
            actorUserId: trainer.userId,
          },
        });
      }
    }

    return updated;
  }

  // Strictly private Trainer-only client notes (never exposed to CLIENT role or other trainers)
  async listClientNotes(trainer: AuthenticatedUser, clientId: string) {
    await this.assertAssignedClient(trainer.userId, clientId);
    return this.prisma.trainerClientNote.findMany({
      where: { trainerId: trainer.userId, clientId },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }

  async createClientNote(
    trainer: AuthenticatedUser,
    clientId: string,
    dto: CreateTrainerNoteDto,
  ) {
    await this.assertAssignedClient(trainer.userId, clientId);
    return this.prisma.trainerClientNote.create({
      data: {
        trainerId: trainer.userId,
        clientId,
        title: dto.title?.trim() || null,
        body: dto.body.trim(),
        category: dto.category ?? 'COACHING',
      },
    });
  }

  async deleteClientNote(
    trainer: AuthenticatedUser,
    clientId: string,
    noteId: string,
  ) {
    await this.assertAssignedClient(trainer.userId, clientId);
    const existing = await this.prisma.trainerClientNote.findUnique({
      where: { id: noteId },
    });
    if (!existing || existing.clientId !== clientId || existing.trainerId !== trainer.userId) {
      throw new NotFoundException('Private client note not found.');
    }
    await this.prisma.trainerClientNote.delete({ where: { id: noteId } });
    return { deleted: true, id: noteId };
  }

  async submitMemberCheckIn(client: AuthenticatedUser, dto: SubmitCheckInDto) {
    const memberships = await this.prisma.gymMembership.findMany({
      where: {
        ...activeCoachingMembership(),
        userId: client.userId,
        ...(dto.trainerId ? { trainerId: dto.trainerId } : {}),
        ...(dto.gymId ? { gymId: dto.gymId } : {}),
      },
      select: { trainerId: true, gymId: true },
      take: 2,
    });
    if (memberships.length === 0 || !memberships[0].trainerId) {
      throw new ForbiddenException('Active assigned coach required before submitting check-ins.');
    }
    if (memberships.length > 1 && !dto.trainerId) {
      throw new BadRequestException('Multiple assigned coaches found; please specify trainerId.');
    }

    const assignment = memberships[0];
    const trainerId = assignment.trainerId!;
    const weekStartDate = dto.weekStartDate?.trim() || new Date().toISOString().slice(0, 10);

    const checkIn = await this.prisma.clientCheckIn.create({
      data: {
        clientId: client.userId,
        trainerId,
        gymId: assignment.gymId,
        weekStartDate,
        weightKg: dto.weightKg ?? null,
        adherenceScore: dto.adherenceScore ?? null,
        energyScore: dto.energyScore ?? null,
        sleepHours: dto.sleepHours ?? null,
        notes: dto.notes?.trim() || null,
        status: 'PENDING',
      },
    });

    const summaryParts = [
      `Weekly Check-In (${weekStartDate})`,
      dto.weightKg != null ? `Weight ${dto.weightKg} kg` : null,
      dto.adherenceScore != null ? `Adherence ${dto.adherenceScore}/10` : null,
      dto.energyScore != null ? `Energy ${dto.energyScore}/10` : null,
      dto.sleepHours != null ? `Sleep ${dto.sleepHours}h` : null,
    ].filter(Boolean);

    const msg = await this.prisma.spaceMessage.create({
      data: {
        gymId: assignment.gymId,
        senderId: client.userId,
        receiverId: trainerId,
        type: 'CHECKIN',
        body: `${summaryParts.join(' · ')}${dto.notes?.trim() ? `\n${dto.notes.trim()}` : ''}`,
        metadataJson: JSON.stringify({
          checkInId: checkIn.id,
          weekStartDate,
          weightKg: dto.weightKg ?? null,
          adherenceScore: dto.adherenceScore ?? null,
          energyScore: dto.energyScore ?? null,
          sleepHours: dto.sleepHours ?? null,
        }),
      },
    });
    this.gateway.emitNewMessage(msg);

    return { checkIn, inboxMessageId: msg.id };
  }

  async listMemberCheckIns(client: AuthenticatedUser) {
    return this.prisma.clientCheckIn.findMany({
      where: { clientId: client.userId },
      orderBy: { createdAt: 'desc' },
      take: 30,
    });
  }

  async listTrainerCheckIns(
    trainer: AuthenticatedUser,
    clientId?: string,
    status?: string,
  ) {
    if (clientId) {
      await this.assertAssignedClient(trainer.userId, clientId);
    }
    return this.prisma.clientCheckIn.findMany({
      where: {
        trainerId: trainer.userId,
        ...(clientId ? { clientId } : {}),
        ...(status ? { status } : {}),
      },
      include: {
        client: { select: { id: true, name: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
  }

  async reviewCheckIn(
    trainer: AuthenticatedUser,
    checkInId: string,
    dto: ReviewCheckInDto,
  ) {
    const existing = await this.prisma.clientCheckIn.findUnique({
      where: { id: checkInId },
    });
    if (!existing) {
      throw new NotFoundException('Check-in not found.');
    }
    if (existing.trainerId !== trainer.userId) {
      throw new ForbiddenException('Only the assigned trainer can review this check-in.');
    }
    const updated = await this.prisma.clientCheckIn.update({
      where: { id: checkInId },
      data: {
        status: 'REVIEWED',
        trainerFeedback: dto.feedback.trim(),
        reviewedAt: new Date(),
      },
    });

    const msg = await this.prisma.spaceMessage.create({
      data: {
        gymId: existing.gymId,
        senderId: trainer.userId,
        receiverId: existing.clientId,
        type: 'CHECKIN',
        body: `Check-In Reviewed (${existing.weekStartDate}): ${dto.feedback.trim()}`,
        metadataJson: JSON.stringify({
          checkInId: updated.id,
          status: 'REVIEWED',
        }),
      },
    });
    this.gateway.emitNewMessage(msg);

    return { checkIn: updated, inboxMessageId: msg.id };
  }

  async listProgramTemplates(trainer: AuthenticatedUser) {
    return this.prisma.trainerProgramTemplate.findMany({
      where: { trainerId: trainer.userId },
      orderBy: { updatedAt: 'desc' },
      take: 50,
    });
  }

  async createProgramTemplate(
    trainer: AuthenticatedUser,
    dto: CreateProgramTemplateDto,
  ) {
    if (dto.exercises.length === 0) {
      throw new BadRequestException('A template must include at least one exercise.');
    }
    return this.prisma.trainerProgramTemplate.create({
      data: {
        trainerId: trainer.userId,
        name: dto.name.trim(),
        splitType: this.normalizeSplitType(dto.splitType),
        scheduledWeekdays: JSON.stringify(
          this.normalizeWeekdaysToIso(dto.scheduledWeekdays ?? []),
        ),
        notes: dto.notes?.trim() || null,
        exercisesJson: JSON.stringify(dto.exercises),
      },
    });
  }

  async deleteProgramTemplate(trainer: AuthenticatedUser, templateId: string) {
    const existing = await this.prisma.trainerProgramTemplate.findUnique({
      where: { id: templateId },
    });
    if (!existing || existing.trainerId !== trainer.userId) {
      throw new NotFoundException('Program template not found.');
    }
    await this.prisma.trainerProgramTemplate.delete({ where: { id: templateId } });
    return { deleted: true, id: templateId };
  }

  async shareMealWithClient(trainer: AuthenticatedUser, dto: ShareMealWithClientDto) {
    const assignment = await this.assertAssignedClient(trainer.userId, dto.clientId);
    const gymId = dto.gymId ?? assignment.gymId;

    const mealPreset = await this.prisma.mealPreset.findFirst({
      where: { id: dto.mealPresetId, userId: trainer.userId },
    });
    if (!mealPreset) {
      throw new NotFoundException('Meal preset not found.');
    }

    const items = JSON.parse(mealPreset.itemsJson) as Array<{
      itemName: string;
      calories: number;
      proteinGrams?: number;
      carbsGrams?: number;
      fatsGrams?: number;
      fiberGrams?: number;
      quantity?: number;
      servingLabel?: string;
      source?: string;
      notes?: string;
    }>;
    const totalCalories = items.reduce((sum, item) => sum + item.calories * (item.quantity ?? 1), 0);
    const totalProtein = items.reduce((sum, item) => sum + (item.proteinGrams ?? 0) * (item.quantity ?? 1), 0);
    const totalCarbs = items.reduce((sum, item) => sum + (item.carbsGrams ?? 0) * (item.quantity ?? 1), 0);
    const totalFats = items.reduce((sum, item) => sum + (item.fatsGrams ?? 0) * (item.quantity ?? 1), 0);

    const summaryBody = [
      `Shared Meal: ${mealPreset.name} (${mealPreset.mealType})`,
      `${totalCalories} kcal · P ${totalProtein}g · C ${totalCarbs}g · F ${totalFats}g (${items.length} items)`,
      dto.coachingNote?.trim() ? `Coach note: ${dto.coachingNote.trim()}` : null,
    ]
      .filter(Boolean)
      .join('\n');

    const msg = await this.prisma.spaceMessage.create({
      data: {
        gymId,
        senderId: trainer.userId,
        receiverId: dto.clientId,
        type: 'MEAL_CARD',
        body: summaryBody,
        metadataJson: JSON.stringify({
          mealPresetId: mealPreset.id,
          mealPresetName: mealPreset.name,
          mealType: mealPreset.mealType,
          items: items.map((item) => ({
            itemName: item.itemName,
            calories: item.calories,
            proteinGrams: item.proteinGrams ?? 0,
            carbsGrams: item.carbsGrams ?? 0,
            fatsGrams: item.fatsGrams ?? 0,
            fiberGrams: item.fiberGrams ?? null,
            quantity: item.quantity ?? 1,
            servingLabel: item.servingLabel ?? null,
            source: item.source ?? null,
            notes: item.notes ?? null,
          })),
          totalCalories,
          totalProtein,
          totalCarbs,
          totalFats,
          coachingNote: dto.coachingNote?.trim() ?? null,
          sharedByTrainer: true,
        }),
      },
    });
    this.gateway.emitNewMessage(msg);

    return { mealPreset, inboxMessageId: msg.id };
  }

  async shareRecipeWithClient(trainer: AuthenticatedUser, dto: ShareRecipeWithClientDto) {
    const assignment = await this.assertAssignedClient(trainer.userId, dto.clientId);
    const gymId = dto.gymId ?? assignment.gymId;

    const recipe = await this.prisma.recipe.findFirst({
      where: { id: dto.recipeId },
      include: { ingredientsList: true },
    });
    if (!recipe) {
      throw new NotFoundException('Recipe not found.');
    }

    const summaryBody = [
      `Shared Recipe: ${recipe.title}`,
      `${recipe.calories} kcal · P ${recipe.proteinGrams}g · C ${recipe.carbsGrams}g · F ${recipe.fatsGrams}g (${recipe.servings} serving${recipe.servings !== 1 ? 's' : ''})`,
      dto.coachingNote?.trim() ? `Coach note: ${dto.coachingNote.trim()}` : null,
    ]
      .filter(Boolean)
      .join('\n');

    const msg = await this.prisma.spaceMessage.create({
      data: {
        gymId,
        senderId: trainer.userId,
        receiverId: dto.clientId,
        type: 'RECIPE_CARD',
        body: summaryBody,
        metadataJson: JSON.stringify({
          recipeId: recipe.id,
          title: recipe.title,
          mealType: recipe.mealType,
          servings: recipe.servings,
          calories: recipe.calories,
          proteinGrams: recipe.proteinGrams,
          carbsGrams: recipe.carbsGrams,
          fatsGrams: recipe.fatsGrams,
          fiberGrams: recipe.fiberGrams,
          prepMinutes: recipe.prepMinutes,
          cookMinutes: recipe.cookMinutes,
          ingredients: recipe.ingredientsList.map((ing) => ({
            foodId: ing.foodId,
            label: ing.label,
            quantityGrams: ing.quantityGrams,
          })),
          instructions: recipe.instructions,
          coachingNote: dto.coachingNote?.trim() ?? null,
          sharedByTrainer: true,
        }),
      },
    });
    this.gateway.emitNewMessage(msg);

    return { recipe, inboxMessageId: msg.id };
  }

  private normalizeWeekdaysToIso(raw: string[]): number[] {
    const dayMap: Record<string, number> = {
      MON: 1,
      MONDAY: 1,
      TUE: 2,
      TUESDAY: 2,
      WED: 3,
      WEDNESDAY: 3,
      THU: 4,
      THURSDAY: 4,
      FRI: 5,
      FRIDAY: 5,
      SAT: 6,
      SATURDAY: 6,
      SUN: 7,
      SUNDAY: 7,
    };
    const out = new Set<number>();
    for (const entry of raw) {
      const n = Number(entry);
      if (Number.isInteger(n) && n >= 1 && n <= 7) {
        out.add(n);
        continue;
      }
      const key = String(entry ?? '').trim().toUpperCase();
      if (dayMap[key]) out.add(dayMap[key]);
    }
    return Array.from(out).sort((a, b) => a - b);
  }

  private normalizeSplitType(raw: string): string {
    const clean = raw.trim().toUpperCase();
    if (clean === 'PUSH' || clean === 'PUSH DAY') return 'PUSH';
    if (clean === 'PULL' || clean === 'PULL DAY') return 'PULL';
    if (clean === 'LEGS' || clean === 'LEGS DAY') return 'LEGS';
    if (clean === 'CARDIO' || clean === 'CONDITIONING') return 'CARDIO';
    if (clean === 'FULL BODY' || clean === 'FULL_BODY') return 'FULL_BODY';
    if (clean === 'UPPER / LOWER' || clean === 'UPPER_LOWER') return 'FULL_BODY';
    if (clean === 'PUSH / PULL / LEGS' || clean === 'PPL') return 'FULL_BODY';
    if (clean === 'STRENGTH' || clean === 'HYPERTROPHY' || clean === 'CUSTOM') {
      return 'FULL_BODY';
    }
    return clean;
  }
}
