import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import {
  UpdateWorkoutPlanDto,
  UpdateWorkoutSessionDto,
  UpsertWorkoutPlanDto,
  UpsertWorkoutSessionDto,
  WorkoutExerciseInputDto,
} from './workouts.dto';

export interface ExerciseRecordSummary {
  exerciseKey: string;
  exerciseName: string;
  maxWeightKg: number;
  bestEstimated1RmKg: number;
  bestSetVolumeKg: number;
  lastPerformedDate: string;
  sessionCount: number;
  totalCompletedSets: number;
  lastSets: Array<{
    setNumber: number;
    setType: string;
    weightKg: number;
    reps: number;
    rpe: number | null;
  }>;
  suggestedNextTarget: {
    weightKg: number;
    reps: number;
    rationale: string;
  };
}

@Injectable()
export class WorkoutsService {
  constructor(private readonly prisma: PrismaService) {}

  private readonly planInclude = {
    exercises: { orderBy: { orderIndex: 'asc' as const } },
  };

  private readonly sessionInclude = {
    exercises: {
      orderBy: { orderIndex: 'asc' as const },
      include: {
        sets: { orderBy: { setNumber: 'asc' as const } },
      },
    },
  };

  private parseWeekdays(raw: string): number[] {
    const labelMap: Record<string, number> = {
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
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        const out = new Set<number>();
        for (const entry of parsed) {
          const asNum = Number(entry);
          if (Number.isInteger(asNum) && asNum >= 1 && asNum <= 7) {
            out.add(asNum);
            continue;
          }
          const key = String(entry ?? '').trim().toUpperCase();
          if (labelMap[key]) {
            out.add(labelMap[key]);
          }
        }
        return Array.from(out).sort((a, b) => a - b);
      }
    } catch (_) {
      // ignore invalid JSON
    }
    return [];
  }

  private serializePlan(plan: {
    id: string;
    userId: string;
    clientId: string | null;
    name: string;
    splitType: string;
    scheduledWeekdays: string;
    notes: string | null;
    createdAt: Date;
    updatedAt: Date;
    exercises: unknown[];
  }) {
    return {
      ...plan,
      scheduledWeekdays: this.parseWeekdays(plan.scheduledWeekdays),
    };
  }

  private estimateMet(category: string, totalWorkingSets: number): number {
    if (totalWorkingSets === 0 && category !== 'CARDIO') return 3.0;
    switch (category) {
      case 'CARDIO':
        return 7.0;
      case 'LEGS':
      case 'FULL_BODY':
        return 5.5;
      case 'PUSH':
      case 'PULL':
        return 4.8;
      default:
        return 3.0;
    }
  }

  private computeMetrics(params: {
    category: string;
    status: string;
    durationSeconds: number;
    bodyWeightKg?: number;
    explicitCalories?: number;
    exercises: WorkoutExerciseInputDto[];
  }) {
    let totalWorkingSets = 0;
    let totalVolumeKg = 0;

    for (const ex of params.exercises) {
      for (const s of ex.sets) {
        if (s.completed && s.setType !== 'WARMUP') {
          totalWorkingSets += 1;
          totalVolumeKg += s.weightKg * s.reps;
        }
      }
    }

    totalVolumeKg = Math.round(totalVolumeKg * 10) / 10;

    if (
      params.status === 'REST' ||
      params.status === 'PLANNED' ||
      params.durationSeconds <= 0
    ) {
      return {
        totalWorkingSets,
        totalVolumeKg,
        estimatedCaloriesBurned: 0,
      };
    }

    if (params.explicitCalories !== undefined) {
      return {
        totalWorkingSets,
        totalVolumeKg,
        estimatedCaloriesBurned: params.explicitCalories,
      };
    }

    const weight = params.bodyWeightKg ?? 70;
    const met = this.estimateMet(params.category, totalWorkingSets);
    const estimatedCaloriesBurned = Math.max(
      0,
      Math.round(met * weight * (params.durationSeconds / 3600)),
    );

    return {
      totalWorkingSets,
      totalVolumeKg,
      estimatedCaloriesBurned,
    };
  }

  private estimate1Rm(weightKg: number, reps: number): number {
    if (weightKg <= 0 || reps <= 0) return 0;
    if (reps === 1) return Math.round(weightKg * 10) / 10;
    return Math.round(weightKg * (1 + reps / 30) * 10) / 10;
  }

  private roundTo2_5(kg: number): number {
    return Math.round(kg / 2.5) * 2.5;
  }

  // -------------------- Plans --------------------

  async listPlans(userId: string) {
    const plans = await this.prisma.workoutPlan.findMany({
      where: { userId },
      include: this.planInclude,
      orderBy: { updatedAt: 'desc' },
    });
    return plans.map((p) => this.serializePlan(p));
  }

  async upsertPlan(userId: string, dto: UpsertWorkoutPlanDto) {
    const weekdaysJson = JSON.stringify(
      Array.from(new Set(dto.scheduledWeekdays ?? [])).sort(),
    );

    if (dto.clientId) {
      const existing = await this.prisma.workoutPlan.findUnique({
        where: { clientId: dto.clientId },
      });
      if (existing) {
        if (existing.userId !== userId) {
          throw new ForbiddenException('Cannot modify another user workout plan.');
        }
        return this.replacePlan(existing.id, dto, weekdaysJson);
      }
    }

    const created = await this.prisma.workoutPlan.create({
      data: {
        userId,
        clientId: dto.clientId ?? null,
        name: dto.name.trim(),
        splitType: dto.splitType,
        scheduledWeekdays: weekdaysJson,
        notes: dto.notes?.trim() ?? null,
        exercises: {
          create: dto.exercises.map((ex, idx) => ({
            orderIndex: idx,
            exerciseId: ex.exerciseId ?? null,
            exerciseName: ex.exerciseName.trim(),
            targetSets: ex.targetSets,
            targetReps: ex.targetReps,
            targetRepsMax: ex.targetRepsMax ?? null,
            tempo: ex.tempo?.trim() ?? null,
            targetRpe: ex.targetRpe ?? null,
            targetRir: ex.targetRir ?? null,
            restSeconds: ex.restSeconds,
            notes: ex.notes?.trim() ?? null,
          })),
        },
      },
      include: this.planInclude,
    });

    return this.serializePlan(created);
  }

  private async replacePlan(
    planId: string,
    dto: UpsertWorkoutPlanDto,
    weekdaysJson: string,
  ) {
    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.workoutPlanExercise.deleteMany({ where: { planId } });
      return tx.workoutPlan.update({
        where: { id: planId },
        data: {
          name: dto.name.trim(),
          splitType: dto.splitType,
          scheduledWeekdays: weekdaysJson,
          notes: dto.notes?.trim() ?? null,
          exercises: {
            create: dto.exercises.map((ex, idx) => ({
              orderIndex: idx,
              exerciseId: ex.exerciseId ?? null,
              exerciseName: ex.exerciseName.trim(),
              targetSets: ex.targetSets,
              targetReps: ex.targetReps,
              targetRepsMax: ex.targetRepsMax ?? null,
              tempo: ex.tempo?.trim() ?? null,
              targetRpe: ex.targetRpe ?? null,
              targetRir: ex.targetRir ?? null,
              restSeconds: ex.restSeconds,
              notes: ex.notes?.trim() ?? null,
            })),
          },
        },
        include: this.planInclude,
      });
    });

    return this.serializePlan(updated);
  }

  async updatePlan(userId: string, id: string, dto: UpdateWorkoutPlanDto) {
    const existing = await this.prisma.workoutPlan.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Workout plan not found.');
    if (existing.userId !== userId) {
      throw new ForbiddenException('Cannot update another user workout plan.');
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      if (dto.exercises) {
        await tx.workoutPlanExercise.deleteMany({ where: { planId: id } });
      }
      return tx.workoutPlan.update({
        where: { id },
        data: {
          ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
          ...(dto.splitType !== undefined ? { splitType: dto.splitType } : {}),
          ...(dto.scheduledWeekdays !== undefined
            ? {
                scheduledWeekdays: JSON.stringify(
                  Array.from(new Set(dto.scheduledWeekdays)).sort(),
                ),
              }
            : {}),
          ...(dto.notes !== undefined
            ? { notes: dto.notes?.trim() ?? null }
            : {}),
          ...(dto.exercises
            ? {
                exercises: {
                  create: dto.exercises.map((ex, idx) => ({
                    orderIndex: idx,
                    exerciseId: ex.exerciseId ?? null,
                    exerciseName: ex.exerciseName.trim(),
                    targetSets: ex.targetSets,
                    targetReps: ex.targetReps,
                    targetRepsMax: ex.targetRepsMax ?? null,
                    tempo: ex.tempo?.trim() ?? null,
                    targetRpe: ex.targetRpe ?? null,
                    targetRir: ex.targetRir ?? null,
                    restSeconds: ex.restSeconds,
                    notes: ex.notes?.trim() ?? null,
                  })),
                },
              }
            : {}),
        },
        include: this.planInclude,
      });
    });

    return this.serializePlan(updated);
  }

  async deletePlan(userId: string, id: string) {
    const existing = await this.prisma.workoutPlan.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Workout plan not found.');
    if (existing.userId !== userId) {
      throw new ForbiddenException('Cannot delete another user workout plan.');
    }
    await this.prisma.workoutPlan.delete({ where: { id } });
    return { deleted: true, id };
  }

  // -------------------- Sessions --------------------

  async listSessions(userId: string, from?: string, to?: string) {
    return this.prisma.workoutSession.findMany({
      where: {
        userId,
        ...(from || to
          ? {
              workoutDate: {
                ...(from ? { gte: from } : {}),
                ...(to ? { lte: to } : {}),
              },
            }
          : {}),
      },
      include: this.sessionInclude,
      orderBy: [{ workoutDate: 'desc' }, { createdAt: 'desc' }],
      take: 200,
    });
  }

  async getSession(userId: string, id: string) {
    const session = await this.prisma.workoutSession.findUnique({
      where: { id },
      include: this.sessionInclude,
    });
    if (!session) throw new NotFoundException('Workout session not found.');
    if (session.userId !== userId) {
      throw new ForbiddenException('Cannot access another user workout session.');
    }
    return session;
  }

  async upsertSession(userId: string, dto: UpsertWorkoutSessionDto) {
    let validPlanId: string | null = null;
    if (dto.planId) {
      const plan = await this.prisma.workoutPlan.findUnique({
        where: { id: dto.planId },
      });
      if (plan) {
        if (plan.userId !== userId) {
          throw new ForbiddenException('Cannot link another user workout plan.');
        }
        validPlanId = plan.id;
      }
    }

    const metrics = this.computeMetrics({
      category: dto.category,
      status: dto.status,
      durationSeconds: dto.durationSeconds,
      bodyWeightKg: dto.bodyWeightKg,
      explicitCalories: dto.estimatedCaloriesBurned,
      exercises: dto.exercises,
    });

    const startedAt = dto.startedAt ? new Date(dto.startedAt) : new Date();
    const completedAt =
      dto.completedAt !== undefined
        ? new Date(dto.completedAt)
        : dto.status === 'COMPLETED'
          ? new Date()
          : null;

    if (dto.clientId) {
      const existing = await this.prisma.workoutSession.findUnique({
        where: { clientId: dto.clientId },
      });
      if (existing) {
        if (existing.userId !== userId) {
          throw new ForbiddenException(
            'Cannot modify another user workout session.',
          );
        }
        return this.replaceSession(existing.id, dto, metrics, validPlanId, startedAt, completedAt);
      }
    }

    return this.prisma.workoutSession.create({
      data: {
        userId,
        clientId: dto.clientId ?? null,
        planId: validPlanId,
        title: dto.title.trim(),
        category: dto.category,
        status: dto.status,
        workoutDate: dto.workoutDate,
        startedAt,
        completedAt,
        durationSeconds: dto.durationSeconds,
        estimatedCaloriesBurned: metrics.estimatedCaloriesBurned,
        totalWorkingSets: metrics.totalWorkingSets,
        totalVolumeKg: metrics.totalVolumeKg,
        notes: dto.notes?.trim() ?? null,
        exercises: {
          create: dto.exercises.map((ex, idx) => ({
            orderIndex: idx,
            exerciseId: ex.exerciseId ?? null,
            exerciseName: ex.exerciseName.trim(),
            restSeconds: ex.restSeconds ?? 90,
            notes: ex.notes?.trim() ?? null,
            sets: {
              create: ex.sets.map((s) => ({
                setNumber: s.setNumber,
                setType: s.setType,
                weightKg: s.weightKg,
                reps: s.reps,
                rpe: s.rpe ?? null,
                completed: s.completed,
                completedAt: s.completedAt ? new Date(s.completedAt) : null,
              })),
            },
          })),
        },
      },
      include: this.sessionInclude,
    });
  }

  private async replaceSession(
    sessionId: string,
    dto: UpsertWorkoutSessionDto,
    metrics: {
      totalWorkingSets: number;
      totalVolumeKg: number;
      estimatedCaloriesBurned: number;
    },
    validPlanId: string | null,
    startedAt: Date,
    completedAt: Date | null,
  ) {
    return this.prisma.$transaction(async (tx) => {
      await tx.workoutSessionExercise.deleteMany({ where: { sessionId } });
      return tx.workoutSession.update({
        where: { id: sessionId },
        data: {
          planId: validPlanId,
          title: dto.title.trim(),
          category: dto.category,
          status: dto.status,
          workoutDate: dto.workoutDate,
          startedAt,
          completedAt,
          durationSeconds: dto.durationSeconds,
          estimatedCaloriesBurned: metrics.estimatedCaloriesBurned,
          totalWorkingSets: metrics.totalWorkingSets,
          totalVolumeKg: metrics.totalVolumeKg,
          notes: dto.notes?.trim() ?? null,
          exercises: {
            create: dto.exercises.map((ex, idx) => ({
              orderIndex: idx,
              exerciseId: ex.exerciseId ?? null,
              exerciseName: ex.exerciseName.trim(),
              restSeconds: ex.restSeconds ?? 90,
              notes: ex.notes?.trim() ?? null,
              sets: {
                create: ex.sets.map((s) => ({
                  setNumber: s.setNumber,
                  setType: s.setType,
                  weightKg: s.weightKg,
                  reps: s.reps,
                  rpe: s.rpe ?? null,
                  completed: s.completed,
                  completedAt: s.completedAt ? new Date(s.completedAt) : null,
                })),
              },
            })),
          },
        },
        include: this.sessionInclude,
      });
    });
  }

  async updateSession(
    userId: string,
    id: string,
    dto: UpdateWorkoutSessionDto,
  ) {
    const existing = await this.prisma.workoutSession.findUnique({
      where: { id },
      include: this.sessionInclude,
    });
    if (!existing) throw new NotFoundException('Workout session not found.');
    if (existing.userId !== userId) {
      throw new ForbiddenException('Cannot update another user workout session.');
    }

    const effectiveCategory = dto.category ?? existing.category;
    const effectiveStatus = dto.status ?? existing.status;
    const effectiveDuration = dto.durationSeconds ?? existing.durationSeconds;
    const effectiveExercises: WorkoutExerciseInputDto[] =
      dto.exercises ??
      existing.exercises.map((ex) => ({
        exerciseId: ex.exerciseId ?? undefined,
        exerciseName: ex.exerciseName,
        restSeconds: ex.restSeconds,
        notes: ex.notes ?? undefined,
        sets: ex.sets.map((s) => ({
          setNumber: s.setNumber,
          setType: (s.setType as 'WARMUP' | 'WORKING' | 'DROP') ?? 'WORKING',
          weightKg: s.weightKg,
          reps: s.reps,
          rpe: s.rpe ?? undefined,
          completed: s.completed,
          completedAt: s.completedAt?.toISOString(),
        })),
      }));

    const metrics = this.computeMetrics({
      category: effectiveCategory,
      status: effectiveStatus,
      durationSeconds: effectiveDuration,
      bodyWeightKg: dto.bodyWeightKg,
      explicitCalories: dto.estimatedCaloriesBurned,
      exercises: effectiveExercises,
    });

    return this.prisma.$transaction(async (tx) => {
      if (dto.exercises) {
        await tx.workoutSessionExercise.deleteMany({ where: { sessionId: id } });
      }
      return tx.workoutSession.update({
        where: { id },
        data: {
          ...(dto.title !== undefined ? { title: dto.title.trim() } : {}),
          ...(dto.category !== undefined ? { category: dto.category } : {}),
          ...(dto.status !== undefined ? { status: dto.status } : {}),
          ...(dto.workoutDate !== undefined
            ? { workoutDate: dto.workoutDate }
            : {}),
          ...(dto.startedAt !== undefined
            ? { startedAt: new Date(dto.startedAt) }
            : {}),
          ...(dto.completedAt !== undefined
            ? { completedAt: new Date(dto.completedAt) }
            : effectiveStatus === 'COMPLETED' && !existing.completedAt
              ? { completedAt: new Date() }
              : {}),
          durationSeconds: effectiveDuration,
          estimatedCaloriesBurned: metrics.estimatedCaloriesBurned,
          totalWorkingSets: metrics.totalWorkingSets,
          totalVolumeKg: metrics.totalVolumeKg,
          ...(dto.notes !== undefined
            ? { notes: dto.notes?.trim() ?? null }
            : {}),
          ...(dto.exercises
            ? {
                exercises: {
                  create: dto.exercises.map((ex, idx) => ({
                    orderIndex: idx,
                    exerciseId: ex.exerciseId ?? null,
                    exerciseName: ex.exerciseName.trim(),
                    restSeconds: ex.restSeconds ?? 90,
                    notes: ex.notes?.trim() ?? null,
                    sets: {
                      create: ex.sets.map((s) => ({
                        setNumber: s.setNumber,
                        setType: s.setType,
                        weightKg: s.weightKg,
                        reps: s.reps,
                        rpe: s.rpe ?? null,
                        completed: s.completed,
                        completedAt: s.completedAt
                          ? new Date(s.completedAt)
                          : null,
                      })),
                    },
                  })),
                },
              }
            : {}),
        },
        include: this.sessionInclude,
      });
    });
  }

  async deleteSession(userId: string, id: string) {
    const existing = await this.prisma.workoutSession.findUnique({
      where: { id },
    });
    if (!existing) throw new NotFoundException('Workout session not found.');
    if (existing.userId !== userId) {
      throw new ForbiddenException('Cannot delete another user workout session.');
    }
    await this.prisma.workoutSession.delete({ where: { id } });
    return { deleted: true, id };
  }

  // -------------------- Personal Records & Progression --------------------

  async getPersonalRecords(userId: string, exerciseQuery?: string) {
    const sessions = await this.prisma.workoutSession.findMany({
      where: { userId, status: 'COMPLETED' },
      include: this.sessionInclude,
      orderBy: [{ workoutDate: 'desc' }, { createdAt: 'desc' }],
      take: 300,
    });

    const filterKey = exerciseQuery?.trim().toLowerCase();
    const map = new Map<string, ExerciseRecordSummary>();

    for (const session of sessions) {
      for (const ex of session.exercises) {
        const key = ex.exerciseName.trim().toLowerCase();
        if (!key) continue;
        if (filterKey && !key.includes(filterKey)) continue;

        const completedWorking = ex.sets.filter(
          (s) => s.completed && s.setType !== 'WARMUP' && s.reps > 0,
        );
        if (completedWorking.length === 0) continue;

        let summary = map.get(key);
        const isFirstEncounterForExercise = !summary;
        if (!summary) {
          summary = {
            exerciseKey: key,
            exerciseName: ex.exerciseName.trim(),
            maxWeightKg: 0,
            bestEstimated1RmKg: 0,
            bestSetVolumeKg: 0,
            lastPerformedDate: session.workoutDate,
            sessionCount: 0,
            totalCompletedSets: 0,
            lastSets: completedWorking.map((s) => ({
              setNumber: s.setNumber,
              setType: s.setType,
              weightKg: s.weightKg,
              reps: s.reps,
              rpe: s.rpe,
            })),
            suggestedNextTarget: { weightKg: 0, reps: 0, rationale: '' },
          };
          map.set(key, summary);
        }

        summary.sessionCount += 1;
        summary.totalCompletedSets += completedWorking.length;

        for (const s of completedWorking) {
          if (s.weightKg > summary.maxWeightKg) {
            summary.maxWeightKg = s.weightKg;
          }
          const e1rm = this.estimate1Rm(s.weightKg, s.reps);
          if (e1rm > summary.bestEstimated1RmKg) {
            summary.bestEstimated1RmKg = e1rm;
          }
          const vol = Math.round(s.weightKg * s.reps * 10) / 10;
          if (vol > summary.bestSetVolumeKg) {
            summary.bestSetVolumeKg = vol;
          }
        }

        if (isFirstEncounterForExercise) {
          summary.suggestedNextTarget = this.buildOverloadSuggestion(
            summary.lastSets,
          );
        }
      }
    }

    return Array.from(map.values()).sort((a, b) =>
      b.lastPerformedDate.localeCompare(a.lastPerformedDate),
    );
  }

  private buildOverloadSuggestion(
    lastSets: ExerciseRecordSummary['lastSets'],
  ) {
    if (lastSets.length === 0) {
      return {
        weightKg: 0,
        reps: 8,
        rationale: 'No completed working sets yet — focus on crisp technique.',
      };
    }

    const maxWeight = Math.max(...lastSets.map((s) => s.weightKg));
    const minReps = Math.min(...lastSets.map((s) => s.reps));
    const maxRpe = Math.max(...lastSets.map((s) => s.rpe ?? 7.5));

    if (maxWeight <= 0) {
      const topReps = Math.max(...lastSets.map((s) => s.reps));
      return {
        weightKg: 0,
        reps: topReps + 1,
        rationale: `Bodyweight progression: aim for ${topReps + 1} controlled reps.`,
      };
    }

    if (minReps >= 8 && maxRpe <= 8.5) {
      const nextWeight = this.roundTo2_5(maxWeight + 2.5);
      return {
        weightKg: nextWeight,
        reps: minReps,
        rationale: `Completed all working sets cleanly (>=8 reps, RPE <= 8.5) — increase load to ${nextWeight} kg.`,
      };
    }

    const targetReps = Math.max(...lastSets.map((s) => s.reps)) + 1;
    return {
      weightKg: maxWeight,
      reps: targetReps,
      rationale: `Hold ${maxWeight} kg and push toward ${targetReps} reps per set before increasing weight.`,
    };
  }
}
