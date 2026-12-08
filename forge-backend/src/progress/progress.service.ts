import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import {
  BODY_METRIC_KEYS,
  BodyMetricKey,
  UpsertBodyMeasurementDto,
} from './progress.dto';

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
const DEFAULT_LIMIT = 120;
const MAX_LIMIT = 500;

@Injectable()
export class ProgressService {
  constructor(private readonly prisma: PrismaService) {}

  async listMeasurements(
    userId: string,
    from?: string,
    to?: string,
    limit?: number,
  ) {
    this.assertDate(from, 'from');
    this.assertDate(to, 'to');
    const take = Math.min(
      Math.max(Number.isFinite(limit) ? Number(limit) : DEFAULT_LIMIT, 1),
      MAX_LIMIT,
    );
    return this.prisma.bodyMeasurement.findMany({
      where: {
        userId,
        ...(from || to
          ? {
              measuredOn: {
                ...(from ? { gte: from } : {}),
                ...(to ? { lte: to } : {}),
              },
            }
          : {}),
      },
      orderBy: { measuredOn: 'desc' },
      take,
    });
  }

  async upsertMeasurement(userId: string, dto: UpsertBodyMeasurementDto) {
    this.assertDate(dto.measuredOn, 'measuredOn');
    // A new reading needs at least one real value; an existing reading may be
    // updated with only explicit nulls (clearing metrics).
    const hasValue =
      BODY_METRIC_KEYS.some(
        (key) => dto[key] !== undefined && dto[key] !== null,
      ) || Boolean(dto.notes?.trim());
    const hasField =
      BODY_METRIC_KEYS.some((key) => dto[key] !== undefined) ||
      dto.notes !== undefined;

    const metricData: Record<string, number | null> = {};
    for (const key of BODY_METRIC_KEYS) {
      const value = dto[key as BodyMetricKey];
      if (value === undefined) continue;
      // An explicit null clears a previously recorded metric; NaN/Infinity is
      // never a valid reading.
      if (value === null) {
        metricData[key] = null;
        continue;
      }
      if (!Number.isFinite(value)) {
        throw new BadRequestException(`${key} must be a finite number.`);
      }
      metricData[key] = value;
    }

    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.bodyMeasurement.findUnique({
        where: {
          userId_measuredOn: { userId, measuredOn: dto.measuredOn },
        },
        select: { id: true },
      });
      if (!existing && (!hasValue || !hasField)) {
        throw new BadRequestException(
          'Record at least one body metric or a note.',
        );
      }
      const record = await tx.bodyMeasurement.upsert({
        where: {
          userId_measuredOn: { userId, measuredOn: dto.measuredOn },
        },
        create: {
          userId,
          measuredOn: dto.measuredOn,
          notes: dto.notes?.trim() || null,
          ...metricData,
        },
        update: {
          ...(dto.notes !== undefined
            ? { notes: dto.notes?.trim() || null }
            : {}),
          ...metricData,
        },
      });
      if (dto.weightKg !== undefined) {
        // Keep the profile's current weight aligned with the newest reading
        // only; back-filling or clearing an older day must not overwrite it.
        const latest = await tx.bodyMeasurement.findFirst({
          where: { userId, weightKg: { not: null } },
          orderBy: { measuredOn: 'desc' },
          select: { weightKg: true },
        });
        await tx.user.update({
          where: { id: userId },
          data: { weightKg: latest?.weightKg ?? null },
        });
      }
      return record;
    });
  }

  async deleteMeasurement(userId: string, id: string) {
    return this.prisma.$transaction(async (tx) => {
      const deleted = await tx.bodyMeasurement.deleteMany({
        where: { id, userId },
      });
      if (deleted.count === 0) {
        throw new NotFoundException('Measurement not found.');
      }
      // The profile weight mirrors the newest remaining weigh-in; removing it
      // must not leave the deleted reading behind as the current weight.
      const latest = await tx.bodyMeasurement.findFirst({
        where: { userId, weightKg: { not: null } },
        orderBy: { measuredOn: 'desc' },
        select: { weightKg: true },
      });
      await tx.user.update({
        where: { id: userId },
        data: { weightKg: latest?.weightKg ?? null },
      });
      return { id, deleted: true };
    });
  }

  /// Daily nutrition aggregates for the Progress trend views. Days without
  /// logs are omitted rather than reported as zero intake.
  async nutritionSummary(userId: string, days?: number) {
    const window = Math.min(Math.max(Number(days) || 30, 1), 365);
    const from = new Date(Date.now() - (window - 1) * 86_400_000)
      .toISOString()
      .slice(0, 10);
    const rows = await this.prisma.foodLog.findMany({
      where: { userId, loggedDate: { gte: from } },
      orderBy: { loggedDate: 'asc' },
      select: {
        loggedDate: true,
        calories: true,
        proteinGrams: true,
        carbsGrams: true,
        fatsGrams: true,
      },
    });
    const byDay = new Map<
      string,
      { date: string; calories: number; protein: number; carbs: number; fats: number }
    >();
    for (const row of rows) {
      let day = byDay.get(row.loggedDate);
      if (!day) {
        day = {
          date: row.loggedDate,
          calories: 0,
          protein: 0,
          carbs: 0,
          fats: 0,
        };
        byDay.set(row.loggedDate, day);
      }
      day.calories += row.calories;
      day.protein += row.proteinGrams;
      day.carbs += row.carbsGrams;
      day.fats += row.fatsGrams;
    }
    const loggedDays = Array.from(byDay.values());
    const totals = loggedDays.reduce(
      (acc, d) => ({
        calories: acc.calories + d.calories,
        protein: acc.protein + d.protein,
      }),
      { calories: 0, protein: 0 },
    );
    return {
      from,
      days: window,
      loggedDays,
      averageCalories:
        loggedDays.length > 0
          ? Math.round(totals.calories / loggedDays.length)
          : 0,
      averageProteinGrams:
        loggedDays.length > 0
          ? Math.round(totals.protein / loggedDays.length)
          : 0,
      totalLoggedDays: loggedDays.length,
    };
  }

  private assertDate(value: string | undefined, field: string) {
    if (value === undefined || value === '') return;
    if (!DATE_ONLY.test(value)) {
      throw new BadRequestException(`${field} must be YYYY-MM-DD.`);
    }
  }
}
