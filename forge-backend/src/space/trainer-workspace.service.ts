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
import { activeCoachingMembership } from './coaching-access';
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
            status: { in: ['SCHEDULED', 'CHECKED_IN'] },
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
    const sevenDaysAgo = new Date(Date.now() - 7 * 86_400_000).toISOString().slice(0, 10);
    const [
      workouts,
      plans,
      nutritionTarget,
      sharedDietCards,
      clientProfile,
      recentFoodLogs,
      checkIns,
      linkedCustomer,
    ] = await Promise.all([
      this.prisma.workoutSession.findMany({
        where: { userId: clientId, status: 'COMPLETED' },
        orderBy: { workoutDate: 'desc' },
        take: 15,
        select: {
          id: true,
          title: true,
          category: true,
          workoutDate: true,
          durationSeconds: true,
          estimatedCaloriesBurned: true,
          totalVolumeKg: true,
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
        where: { senderId: clientId, receiverId: trainer.userId, type: 'DIET_CARD' },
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
      this.prisma.foodLog.findMany({
        where: { userId: clientId, loggedDate: { gte: sevenDaysAgo } },
        orderBy: { loggedDate: 'desc' },
        take: 100,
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
    ]);

    const loggedDays = new Set(recentFoodLogs.map((l) => l.loggedDate));
    const totalCalories7d = recentFoodLogs.reduce((acc, l) => acc + l.calories, 0);
    const totalProtein7d = recentFoodLogs.reduce((acc, l) => acc + l.proteinGrams, 0);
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

    return {
      client: {
        id: assignment.user.id,
        name: assignment.user.name,
        gymId: assignment.gym.id,
        gymName: assignment.gym.name,
        membershipStatus: assignment.status,
      },
      profileMetrics: clientProfile,
      recentWorkouts: workouts,
      assignedPlans: plans,
      nutritionTarget,
      recentFoodSummary: {
        daysLogged7d: loggedDays.size,
        avgDailyCalories:
          loggedDays.size > 0 ? Math.round(totalCalories7d / loggedDays.size) : 0,
        avgDailyProteinGrams:
          loggedDays.size > 0 ? Math.round(totalProtein7d / loggedDays.size) : 0,
      },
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

    const createdPlan = await this.prisma.workoutPlan.create({
      data: {
        userId: dto.clientId,
        name: planName,
        splitType: dto.splitType.trim(),
        scheduledWeekdays: JSON.stringify(dto.scheduledWeekdays ?? []),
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

    const target = await this.prisma.nutritionTarget.upsert({
      where: { userId: dto.clientId },
      create: {
        userId: dto.clientId,
        dailyCalories: dto.dailyCalories,
        proteinGrams: dto.proteinGrams,
        carbsGrams: dto.carbsGrams,
        fatsGrams: dto.fatsGrams,
        waterMl: dto.waterMl ?? 2500,
        source: 'DIET_PLAN',
      },
      update: {
        dailyCalories: dto.dailyCalories,
        proteinGrams: dto.proteinGrams,
        carbsGrams: dto.carbsGrams,
        fatsGrams: dto.fatsGrams,
        waterMl: dto.waterMl ?? 2500,
        source: 'DIET_PLAN',
      },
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
        status: { in: ['SCHEDULED', 'CHECKED_IN'] },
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
        splitType: dto.splitType.trim(),
        scheduledWeekdays: JSON.stringify(dto.scheduledWeekdays ?? []),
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
}
