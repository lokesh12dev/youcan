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
  @IsString()
  customerId: string;

  @IsString()
  organizationId: string;

  @IsString()
  branchId: string;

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

    const [memberships, unreadMessagesCount, upcomingAppointments, ptContracts] =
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
    const [workouts, plans, nutritionTarget, sharedDietCards] = await Promise.all([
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
    ]);

    return {
      client: {
        id: assignment.user.id,
        name: assignment.user.name,
        gymName: assignment.gym.name,
        membershipStatus: assignment.status,
      },
      recentWorkouts: workouts,
      assignedPlans: plans,
      nutritionTarget,
      sharedDietCards,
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
        organizationId: dto.organizationId,
        branchId: dto.branchId,
        customerId: dto.customerId,
        trainerUserId: trainer.userId,
        packageContractId: dto.packageContractId ?? null,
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
}
