import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { randomUUID } from 'crypto';
import { AuthenticatedUser } from '../auth/decorators';
import { PrismaService } from '../prisma/prisma.service';
import {
  CalculateTargetDto,
  CreateFoodItemDto,
  CreateMealPresetDto,
  CreateRecipeDto,
  FoodServingDto,
  LogDietPlanDto,
  LogFoodDto,
  LogRecipeDto,
  UpdateFoodItemDto,
  UpdateTargetDto,
} from './nutrition.dto';

const DEFAULT_TARGET = {
  dailyCalories: 2200,
  proteinGrams: 150,
  carbsGrams: 230,
  fatsGrams: 70,
  fiberGrams: null as number | null,
  waterMl: 2500,
  source: 'MANUAL',
};

const MEAL_ORDER = ['Breakfast', 'Lunch', 'Snack', 'Dinner'];

const FOOD_INCLUDE = {
  servings: { orderBy: { sortOrder: 'asc' as const } },
};

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function addDays(dateIso: string, days: number): string {
  const d = new Date(`${dateIso}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function round(value: number, places = 0): number {
  const factor = 10 ** places;
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

function normalise(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, ' ');
}

function buildSearchText(parts: (string | null | undefined)[]): string {
  return normalise(parts.filter(Boolean).join(' '));
}

@Injectable()
export class NutritionService {
  constructor(private readonly prisma: PrismaService) {}

  // ---------------------------------------------------------------------------
  // Catalogue
  // ---------------------------------------------------------------------------

  private visibility(userId: string): Prisma.FoodItemWhereInput {
    return {
      OR: [
        { ownerId: null, isPublished: true },
        { ownerId: userId },
      ],
    };
  }

  async searchFoods(
    user: AuthenticatedUser,
    params: { q?: string; category?: string; tag?: string; mine?: boolean; limit: number; offset: number },
  ) {
    const q = params.q ? normalise(params.q) : '';
    const where: Prisma.FoodItemWhereInput = {
      AND: [
        this.visibility(user.userId),
        ...(params.category ? [{ category: params.category }] : []),
        ...(params.tag ? [{ dietTags: { has: params.tag } }] : []),
        ...(params.mine ? [{ ownerId: user.userId }] : []),
        ...(q
          ? [
              {
                OR: [
                  { searchText: { contains: q, mode: 'insensitive' as const } },
                  { name: { contains: q, mode: 'insensitive' as const } },
                ],
              },
            ]
          : []),
      ],
    };

    const [items, total] = await Promise.all([
      this.prisma.foodItem.findMany({
        where,
        include: FOOD_INCLUDE,
        orderBy: [{ category: 'asc' }, { name: 'asc' }],
        take: params.limit,
        skip: params.offset,
      }),
      this.prisma.foodItem.count({ where }),
    ]);

    return {
      items: items.map((item) => this.presentFood(item)),
      total,
      limit: params.limit,
      offset: params.offset,
      hasMore: params.offset + items.length < total,
    };
  }

  async getFood(user: AuthenticatedUser, id: string) {
    const food = await this.prisma.foodItem.findFirst({
      where: { AND: [{ id }, this.visibility(user.userId)] },
      include: FOOD_INCLUDE,
    });
    if (!food) throw new NotFoundException('Food not found.');
    return this.presentFood(food);
  }

  async categories(user: AuthenticatedUser) {
    const grouped = await this.prisma.foodItem.groupBy({
      by: ['category'],
      where: this.visibility(user.userId),
      _count: { _all: true },
      orderBy: { category: 'asc' },
    });
    return grouped.map((row) => ({ category: row.category, count: row._count._all }));
  }

  private presentFood(food: Prisma.FoodItemGetPayload<{ include: typeof FOOD_INCLUDE }>) {
    const defaultServing = food.servings.find((s) => s.isDefault) ?? food.servings[0] ?? null;
    const grams = defaultServing?.gramsEquivalent ?? 100;
    return {
      ...food,
      defaultServing,
      perDefaultServing: {
        grams,
        calories: Math.round((food.caloriesPer100 * grams) / 100),
        proteinGrams: round((food.proteinPer100 * grams) / 100, 1),
        carbsGrams: round((food.carbsPer100 * grams) / 100, 1),
        fatsGrams: round((food.fatsPer100 * grams) / 100, 1),
        fiberGrams:
          food.fiberPer100 == null ? null : round((food.fiberPer100 * grams) / 100, 1),
      },
      isCustom: food.ownerId != null,
    };
  }

  private normaliseServings(servings: FoodServingDto[] | undefined): FoodServingDto[] {
    if (!servings || servings.length === 0) {
      return [{ label: '100 g', unit: 'gram', quantity: 100, gramsEquivalent: 100, isDefault: true }];
    }
    const cleaned = servings.slice(0, 8).map((serving, index) => ({
      ...serving,
      label: serving.label.trim(),
      unit: serving.unit?.trim() || 'gram',
      quantity: serving.quantity ?? 1,
      isDefault: serving.isDefault === true,
      sortOrder: index,
    }));
    if (!cleaned.some((s) => s.isDefault)) cleaned[0].isDefault = true;
    let seenDefault = false;
    for (const serving of cleaned) {
      if (serving.isDefault) {
        if (seenDefault) serving.isDefault = false;
        seenDefault = true;
      }
    }
    return cleaned;
  }

  async createFood(user: AuthenticatedUser, dto: CreateFoodItemDto) {
    const servings = this.normaliseServings(dto.servings);
    const searchText = buildSearchText([
      dto.name,
      dto.tamilName,
      dto.brand,
      dto.category,
      ...(dto.aliases ?? []),
    ]);
    const food = await this.prisma.foodItem.create({
      data: {
        slug: `custom-${randomUUID()}`,
        ownerId: user.userId,
        name: dto.name.trim(),
        aliases: (dto.aliases ?? []).map((a) => a.trim()).filter(Boolean),
        tamilName: dto.tamilName?.trim() || null,
        category: dto.category.trim(),
        description: dto.description?.trim() || null,
        imageAsset: null,
        source: 'USER_ENTERED',
        verification: 'USER_ENTERED',
        license: null,
        searchText,
        isPublished: false,
        isBranded: Boolean(dto.brand),
        brand: dto.brand?.trim() || null,
        barcode: dto.barcode?.trim() || null,
        caloriesPer100: dto.caloriesPer100,
        proteinPer100: dto.proteinPer100,
        carbsPer100: dto.carbsPer100,
        fatsPer100: dto.fatsPer100,
        fiberPer100: dto.fiberPer100 ?? null,
        dietTags: (dto.dietTags ?? []).map((t) => t.trim().toUpperCase()).filter(Boolean),
        allergens: (dto.allergens ?? []).map((t) => t.trim().toUpperCase()).filter(Boolean),
        reviewNote: 'Entered by the account owner. Not laboratory-verified.',
        servings: {
          create: servings.map((s) => ({
            label: s.label,
            unit: s.unit ?? 'gram',
            quantity: s.quantity ?? 1,
            gramsEquivalent: s.gramsEquivalent,
            isDefault: s.isDefault ?? false,
            source: 'USER_ENTERED',
            sortOrder: (s as { sortOrder?: number }).sortOrder ?? 0,
          })),
        },
      },
      include: FOOD_INCLUDE,
    });
    return this.presentFood(food);
  }

  async updateFood(user: AuthenticatedUser, id: string, dto: UpdateFoodItemDto) {
    const food = await this.prisma.foodItem.findFirst({
      where: { AND: [{ id }, this.visibility(user.userId)] },
    });
    if (!food) throw new NotFoundException('Food not found.');
    if (food.ownerId !== user.userId) {
      throw new ForbiddenException('Only your own custom foods can be edited.');
    }
    const servings = dto.servings ? this.normaliseServings(dto.servings) : null;
    const searchText = buildSearchText([
      dto.name ?? food.name,
      dto.tamilName ?? food.tamilName,
      dto.brand ?? food.brand,
      dto.category ?? food.category,
      ...(dto.aliases ?? food.aliases),
    ]);
    const updated = await this.prisma.$transaction(async (tx) => {
      if (servings) {
        await tx.foodServing.deleteMany({ where: { foodId: id } });
      }
      return tx.foodItem.update({
        where: { id },
        data: {
          ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
          ...(dto.category !== undefined ? { category: dto.category.trim() } : {}),
          ...(dto.description !== undefined ? { description: dto.description?.trim() || null } : {}),
          ...(dto.tamilName !== undefined ? { tamilName: dto.tamilName?.trim() || null } : {}),
          ...(dto.brand !== undefined ? { brand: dto.brand?.trim() || null } : {}),
          ...(dto.barcode !== undefined ? { barcode: dto.barcode?.trim() || null } : {}),
          ...(dto.aliases !== undefined ? { aliases: dto.aliases.map((a) => a.trim()).filter(Boolean) } : {}),
          ...(dto.dietTags !== undefined
            ? { dietTags: dto.dietTags.map((t) => t.trim().toUpperCase()).filter(Boolean) }
            : {}),
          ...(dto.allergens !== undefined
            ? { allergens: dto.allergens.map((t) => t.trim().toUpperCase()).filter(Boolean) }
            : {}),
          ...(dto.caloriesPer100 !== undefined ? { caloriesPer100: dto.caloriesPer100 } : {}),
          ...(dto.proteinPer100 !== undefined ? { proteinPer100: dto.proteinPer100 } : {}),
          ...(dto.carbsPer100 !== undefined ? { carbsPer100: dto.carbsPer100 } : {}),
          ...(dto.fatsPer100 !== undefined ? { fatsPer100: dto.fatsPer100 } : {}),
          ...(dto.fiberPer100 !== undefined ? { fiberPer100: dto.fiberPer100 } : {}),
          searchText,
          ...(servings
            ? {
                servings: {
                  create: servings.map((s) => ({
                    label: s.label,
                    unit: s.unit ?? 'gram',
                    quantity: s.quantity ?? 1,
                    gramsEquivalent: s.gramsEquivalent,
                    isDefault: s.isDefault ?? false,
                    source: 'USER_ENTERED',
                    sortOrder: (s as { sortOrder?: number }).sortOrder ?? 0,
                  })),
                },
              }
            : {}),
        },
        include: FOOD_INCLUDE,
      });
    });
    return this.presentFood(updated);
  }

  async deleteFood(user: AuthenticatedUser, id: string) {
    const food = await this.prisma.foodItem.findFirst({
      where: { AND: [{ id }, this.visibility(user.userId)] },
    });
    if (!food) throw new NotFoundException('Food not found.');
    if (food.ownerId !== user.userId) {
      throw new ForbiddenException('Only your own custom foods can be deleted.');
    }
    const recipeUses = await this.prisma.recipeIngredient.count({ where: { foodId: id } });
    if (recipeUses > 0) {
      throw new ConflictException(
        'This food is used in a recipe you saved. Remove it from the recipe before deleting it.',
      );
    }
    await this.prisma.foodItem.delete({ where: { id } });
    return { deleted: true, id };
  }

  // ---------------------------------------------------------------------------
  // Favourites
  // ---------------------------------------------------------------------------

  async listFavourites(user: AuthenticatedUser) {
    const rows = await this.prisma.foodFavorite.findMany({
      where: { userId: user.userId },
      include: { food: { include: FOOD_INCLUDE } },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map((row) => ({
      foodId: row.foodId,
      createdAt: row.createdAt,
      food: this.presentFood(row.food),
    }));
  }

  async addFavourite(user: AuthenticatedUser, foodId: string) {
    const food = await this.prisma.foodItem.findFirst({
      where: { AND: [{ id: foodId }, this.visibility(user.userId)] },
      select: { id: true },
    });
    if (!food) throw new NotFoundException('Food not found.');
    await this.prisma.foodFavorite.upsert({
      where: { userId_foodId: { userId: user.userId, foodId } },
      update: {},
      create: { userId: user.userId, foodId },
    });
    return { foodId, favorited: true };
  }

  async removeFavourite(user: AuthenticatedUser, foodId: string) {
    await this.prisma.foodFavorite.deleteMany({
      where: { userId: user.userId, foodId },
    });
    return { foodId, favorited: false };
  }

  // ---------------------------------------------------------------------------
  // Daily diary
  // ---------------------------------------------------------------------------

  async getDay(user: AuthenticatedUser, date?: string) {
    const loggedDate = date || todayIso();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(loggedDate)) {
      throw new BadRequestException('date must be YYYY-MM-DD.');
    }
    const [logs, waterItems, targetRow] = await Promise.all([
      this.prisma.foodLog.findMany({
        where: { userId: user.userId, loggedDate },
        orderBy: { createdAt: 'asc' },
      }),
      this.prisma.waterLog.findMany({
        where: { userId: user.userId, loggedDate },
        orderBy: { createdAt: 'asc' },
      }),
      this.prisma.nutritionTarget.findUnique({ where: { userId: user.userId } }),
    ]);

    const provenance = await this.targetProvenance(targetRow);
    const target = targetRow
      ? { ...targetRow, ...provenance }
      : {
          id: null,
          userId: user.userId,
          ...DEFAULT_TARGET,
          ...provenance,
          isDefaultFallback: true,
        };
    const totals = this.totalsFor(logs);
    const meals = this.groupByMeal(logs);
    const waterTotal = waterItems.reduce((acc, row) => acc + row.amountMl, 0);
    return {
      date: loggedDate,
      target: { ...target, isDefaultFallback: !targetRow },
      totals,
      meals,
      logs,
      water: { totalMl: waterTotal, items: waterItems },
      remaining: {
        calories: (target.dailyCalories ?? 0) - totals.calories,
        proteinGrams: (target.proteinGrams ?? 0) - totals.proteinGrams,
        carbsGrams: (target.carbsGrams ?? 0) - totals.carbsGrams,
        fatsGrams: (target.fatsGrams ?? 0) - totals.fatsGrams,
        fiberGrams:
          target.fiberGrams == null || totals.fiberGrams == null
            ? null
            : target.fiberGrams - totals.fiberGrams,
        waterMl: (target.waterMl ?? 0) - waterTotal,
      },
    };
  }

  private totalsFor(
    logs: { calories: number; proteinGrams: number; carbsGrams: number; fatsGrams: number; fiberGrams: number | null }[],
  ) {
    const totals = logs.reduce(
      (acc, log) => {
        acc.calories += log.calories;
        acc.proteinGrams += log.proteinGrams;
        acc.carbsGrams += log.carbsGrams;
        acc.fatsGrams += log.fatsGrams;
        return acc;
      },
      { calories: 0, proteinGrams: 0, carbsGrams: 0, fatsGrams: 0 },
    );
    const fiberRows = logs.filter((log) => log.fiberGrams != null);
    return {
      ...totals,
      fiberGrams:
        fiberRows.length === 0
          ? null
          : fiberRows.reduce((acc, row) => acc + (row.fiberGrams ?? 0), 0),
      entries: logs.length,
    };
  }

  private groupByMeal<T extends { mealType: string; calories: number; proteinGrams: number; carbsGrams: number; fatsGrams: number; fiberGrams: number | null }>(
    logs: T[],
  ) {
    const buckets = new Map<string, T[]>();
    for (const log of logs) {
      const key = log.mealType.trim() || 'Other';
      buckets.set(key, [...(buckets.get(key) ?? []), log]);
    }
    const keys = [
      ...MEAL_ORDER.filter((meal) => buckets.has(meal)),
      ...[...buckets.keys()].filter((meal) => !MEAL_ORDER.includes(meal)),
    ];
    return keys.map((mealType) => ({
      mealType,
      items: buckets.get(mealType) ?? [],
      totals: this.totalsFor(buckets.get(mealType) ?? []),
    }));
  }

  async logFood(user: AuthenticatedUser, dto: LogFoodDto) {
    const loggedDate = dto.loggedDate || todayIso();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(loggedDate)) {
      throw new BadRequestException('loggedDate must be YYYY-MM-DD.');
    }
    const quantity = dto.quantity ?? 1;

    let data: Prisma.FoodLogUncheckedCreateInput;

    if (dto.foodId) {
      const food = await this.prisma.foodItem.findFirst({
        where: { AND: [{ id: dto.foodId }, this.visibility(user.userId)] },
        include: FOOD_INCLUDE,
      });
      if (!food) throw new NotFoundException('Food not found.');
      const serving = dto.servingId
        ? food.servings.find((row) => row.id === dto.servingId)
        : food.servings.find((row) => row.isDefault) ?? food.servings[0];
      if (dto.servingId && !serving) {
        throw new BadRequestException('The selected serving does not belong to this food.');
      }
      const gramsPerUnit = serving?.gramsEquivalent ?? 100;
      const totalGrams = gramsPerUnit * quantity;
      if (totalGrams > 5000) {
        throw new BadRequestException('A single entry cannot exceed 5000 g/ml.');
      }
      const factor = totalGrams / 100;
      const servingLabel = serving
        ? quantity === 1
          ? serving.label
          : `${quantity} × ${serving.label}`
        : `${totalGrams} g`;
      data = {
        userId: user.userId,
        clientId: dto.clientId ?? null,
        mealType: dto.mealType.trim(),
        itemName: (dto.itemName || food.name).trim(),
        calories: Math.round(food.caloriesPer100 * factor),
        proteinGrams: Math.round(food.proteinPer100 * factor),
        carbsGrams: Math.round(food.carbsPer100 * factor),
        fatsGrams: Math.round(food.fatsPer100 * factor),
        fiberGrams: food.fiberPer100 == null ? null : Math.round(food.fiberPer100 * factor),
        quantity,
        servingLabel,
        notes: dto.notes?.trim() || null,
        source: food.source,
        foodItemId: food.id,
        servingId: serving?.id ?? null,
        loggedDate,
      };
    } else {
      if (
        !dto.itemName ||
        dto.calories == null ||
        dto.proteinGrams == null ||
        dto.carbsGrams == null ||
        dto.fatsGrams == null
      ) {
        throw new BadRequestException(
          'Manual entries need a name, calories, protein, carbohydrate and fat values. Use a catalogue food to avoid guessing.',
        );
      }
      data = {
        userId: user.userId,
        clientId: dto.clientId ?? null,
        mealType: dto.mealType.trim(),
        itemName: dto.itemName.trim(),
        calories: dto.calories,
        proteinGrams: dto.proteinGrams,
        carbsGrams: dto.carbsGrams,
        fatsGrams: dto.fatsGrams,
        fiberGrams: dto.fiberGrams ?? null,
        quantity: 1,
        servingLabel: null,
        notes: dto.notes?.trim() || null,
        source: 'USER_ENTERED',
        foodItemId: null,
        servingId: null,
        loggedDate,
      };
    }

    if (dto.clientId) {
      const existing = await this.prisma.foodLog.findUnique({
        where: { clientId: dto.clientId },
      });
      if (existing) {
        if (existing.userId !== user.userId) {
          throw new ForbiddenException('Cannot modify another user food record.');
        }
        return this.prisma.foodLog.update({
          where: { id: existing.id },
          data: {
            mealType: data.mealType,
            itemName: data.itemName,
            calories: data.calories,
            proteinGrams: data.proteinGrams,
            carbsGrams: data.carbsGrams,
            fatsGrams: data.fatsGrams,
            fiberGrams: data.fiberGrams,
            quantity: data.quantity,
            servingLabel: data.servingLabel,
            notes: data.notes,
            source: data.source,
            foodItemId: data.foodItemId,
            servingId: data.servingId,
            loggedDate: data.loggedDate,
          },
        });
      }
    }

    return this.prisma.foodLog.create({ data });
  }

  async updateLog(user: AuthenticatedUser, id: string, dto: LogFoodDto) {
    const existing = await this.prisma.foodLog.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Food log not found.');
    if (existing.userId !== user.userId) {
      throw new ForbiddenException('Cannot update another user food log.');
    }
    if (dto.foodId) {
      throw new BadRequestException(
        'Editing a catalogue entry replaces its food reference. Delete and re-log it instead.',
      );
    }
    return this.prisma.foodLog.update({
      where: { id },
      data: {
        ...(dto.mealType !== undefined ? { mealType: dto.mealType.trim() } : {}),
        ...(dto.itemName !== undefined ? { itemName: dto.itemName.trim() } : {}),
        ...(dto.calories !== undefined ? { calories: dto.calories } : {}),
        ...(dto.proteinGrams !== undefined ? { proteinGrams: dto.proteinGrams } : {}),
        ...(dto.carbsGrams !== undefined ? { carbsGrams: dto.carbsGrams } : {}),
        ...(dto.fatsGrams !== undefined ? { fatsGrams: dto.fatsGrams } : {}),
        ...(dto.fiberGrams !== undefined ? { fiberGrams: dto.fiberGrams } : {}),
        ...(dto.notes !== undefined ? { notes: dto.notes?.trim() || null } : {}),
        ...(dto.loggedDate !== undefined ? { loggedDate: dto.loggedDate } : {}),
      },
    });
  }

  async deleteLog(user: AuthenticatedUser, id: string) {
    const existing = await this.prisma.foodLog.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Food log not found.');
    if (existing.userId !== user.userId) {
      throw new ForbiddenException('Cannot delete another user food log.');
    }
    await this.prisma.foodLog.delete({ where: { id } });
    return { deleted: true, id };
  }

  // ---------------------------------------------------------------------------
  // Hydration
  // ---------------------------------------------------------------------------

  async getWater(user: AuthenticatedUser, date?: string) {
    const loggedDate = date || todayIso();
    const items = await this.prisma.waterLog.findMany({
      where: { userId: user.userId, loggedDate },
      orderBy: { createdAt: 'asc' },
    });
    return {
      loggedDate,
      totalMl: items.reduce((acc, row) => acc + row.amountMl, 0),
      items,
    };
  }

  async addWater(
    user: AuthenticatedUser,
    amountMl: number,
    clientId?: string,
    date?: string,
    intakeType?: string,
    bottlePreset?: string,
  ) {
    const loggedDate = date || todayIso();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(loggedDate)) {
      throw new BadRequestException('loggedDate must be YYYY-MM-DD.');
    }
    if (clientId) {
      const existing = await this.prisma.waterLog.findUnique({ where: { clientId } });
      if (existing) {
        if (existing.userId !== user.userId) {
          throw new ForbiddenException('Cannot modify another user hydration log.');
        }
        return existing;
      }
    }
    // Validate intakeType: water, electrolyte, juice
    const validIntakeTypes = ['water', 'electrolyte', 'juice'];
    const normalizedIntakeType = intakeType?.toLowerCase();
    if (normalizedIntakeType && !validIntakeTypes.includes(normalizedIntakeType)) {
      throw new BadRequestException('intakeType must be water, electrolyte, or juice.');
    }
    return this.prisma.waterLog.create({
      data: {
        userId: user.userId,
        clientId: clientId ?? null,
        amountMl,
        loggedDate,
        intakeType: normalizedIntakeType ?? 'water',
        bottlePreset: bottlePreset ?? null,
      },
    });
  }

  async deleteWater(user: AuthenticatedUser, id: string) {
    const existing = await this.prisma.waterLog.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Hydration log not found.');
    if (existing.userId !== user.userId) {
      throw new ForbiddenException('Cannot delete another user hydration log.');
    }
    await this.prisma.waterLog.delete({ where: { id } });
    return { deleted: true, id };
  }

  // ---------------------------------------------------------------------------
  // Targets
  // ---------------------------------------------------------------------------

  private presentTarget(row: {
    id: string;
    userId: string;
    dailyCalories: number;
    proteinGrams: number;
    carbsGrams: number;
    fatsGrams: number;
    fiberGrams: number | null;
    waterMl: number;
    source: string;
    assignedByUserId: string | null;
    effectiveFrom: Date;
    updatedAt: Date;
  } | null) {
    if (!row) {
      return {
        ...DEFAULT_TARGET,
        id: null,
        effectiveFrom: null,
        updatedAt: null,
        assignedByUserId: null,
        isDefaultFallback: true,
      };
    }
    return { ...row, isDefaultFallback: false };
  }

  /**
   * Adds coach/version context to a target row without inventing data. The
   * assigner name is only exposed for a target the user is authorized to read
   * (their own row), and the note is the latest version authored for them.
   */
  private async targetProvenance(
    row: { userId: string; assignedByUserId: string | null } | null,
  ) {
    if (!row) {
      return { assignedByName: null, latestNote: null, latestNoteAt: null };
    }
    const [assigner, latestVersion] = await Promise.all([
      row.assignedByUserId
        ? this.prisma.user.findUnique({
            where: { id: row.assignedByUserId },
            select: { name: true },
          })
        : Promise.resolve(null),
      this.prisma.nutritionTargetVersion.findFirst({
        where: { userId: row.userId },
        orderBy: { effectiveFrom: 'desc' },
        select: { note: true, effectiveFrom: true },
      }),
    ]);
    return {
      assignedByName: assigner?.name ?? null,
      latestNote: latestVersion?.note ?? null,
      latestNoteAt: latestVersion?.effectiveFrom ?? null,
    };
  }

  async getTarget(user: AuthenticatedUser) {
    const [target, versions] = await Promise.all([
      this.prisma.nutritionTarget.findUnique({ where: { userId: user.userId } }),
      this.prisma.nutritionTargetVersion.findMany({
        where: { userId: user.userId },
        orderBy: { effectiveFrom: 'desc' },
        take: 20,
      }),
    ]);
    const provenance = await this.targetProvenance(target);
    return {
      target: { ...this.presentTarget(target), ...provenance },
      history: versions,
    };
  }

  async setTarget(user: AuthenticatedUser, dto: UpdateTargetDto) {
    const values = {
      dailyCalories: dto.dailyCalories,
      proteinGrams: dto.proteinGrams,
      carbsGrams: dto.carbsGrams,
      fatsGrams: dto.fatsGrams,
      fiberGrams: dto.fiberGrams ?? null,
      waterMl: dto.waterMl ?? 2500,
    };
    const [target] = await this.prisma.$transaction([
      this.prisma.nutritionTarget.upsert({
        where: { userId: user.userId },
        update: { ...values, source: 'MANUAL', assignedByUserId: null, effectiveFrom: new Date() },
        create: { userId: user.userId, ...values, source: 'MANUAL' },
      }),
      this.prisma.nutritionTargetVersion.create({
        data: {
          userId: user.userId,
          ...values,
          source: 'MANUAL',
          note: dto.note?.trim() || null,
        },
      }),
    ]);
    return this.presentTarget(target);
  }

  async calculateTarget(user: AuthenticatedUser, dto: CalculateTargetDto) {
    const account = await this.prisma.user.findUnique({
      where: { id: user.userId },
      select: { heightCm: true, weightKg: true },
    });
    let weightKg = dto.weightKg;
    if (weightKg == null) {
      const latest = await this.prisma.bodyMeasurement.findFirst({
        where: { userId: user.userId, weightKg: { not: null } },
        orderBy: { measuredOn: 'desc' },
        select: { weightKg: true },
      });
      weightKg = latest?.weightKg ?? account?.weightKg ?? undefined;
    }
    const heightCm = dto.heightCm ?? account?.heightCm ?? undefined;
    if (weightKg == null || heightCm == null) {
      throw new BadRequestException(
        'Add your height and weight (or a body measurement) before using the calculator.',
      );
    }

    const bmr =
      10 * weightKg + 6.25 * heightCm - 5 * dto.age + (dto.sex === 'MALE' ? 5 : -161);
    const factors: Record<CalculateTargetDto['activityLevel'], number> = {
      SEDENTARY: 1.2,
      LIGHT: 1.375,
      MODERATE: 1.55,
      ACTIVE: 1.725,
      ATHLETE: 1.9,
    };
    const maintenance = bmr * factors[dto.activityLevel];
    const floor = dto.sex === 'MALE' ? 1500 : 1200;
    const rawCalories = dto.goal === 'LOSE' ? maintenance - 350 : dto.goal === 'GAIN' ? maintenance + 250 : maintenance;
    const dailyCalories = Math.max(floor, Math.round(rawCalories / 10) * 10);
    const proteinPerKg = dto.goal === 'LOSE' ? 2.0 : 1.8;
    const proteinGrams = Math.round(Math.min(weightKg * proteinPerKg, 220));
    const fatsGrams = Math.round(Math.max(weightKg * 0.8, 40));
    const carbsGrams = Math.max(
      0,
      Math.round((dailyCalories - proteinGrams * 4 - fatsGrams * 9) / 4),
    );
    const waterMl = Math.min(4000, Math.max(2000, Math.round(weightKg * 35)));

    const notes = [
      `Estimate uses the Mifflin-St Jeor equation with a ${dto.activityLevel.toLowerCase()} activity factor.`,
      dto.goal === 'LOSE'
        ? 'The deficit is kept moderate (350 kcal). Do not go below the safety floor; review progress over weeks, not days.'
        : dto.goal === 'GAIN'
          ? 'The surplus is deliberately small (250 kcal) to limit fat gain.'
          : 'Maintenance estimate; adjust after two to three weeks of consistent logging.',
    ];
    if (dto.goal === 'LOSE' && Math.round(rawCalories) < floor) {
      notes.push(`The floor of ${floor} kcal was applied instead of the calculated deficit.`);
    }

    return {
      suggested: {
        dailyCalories,
        proteinGrams,
        carbsGrams,
        fatsGrams,
        waterMl,
        fiberGrams: 30,
      },
      inputs: {
        sex: dto.sex,
        age: dto.age,
        heightCm,
        weightKg: round(weightKg, 1),
        activityLevel: dto.activityLevel,
        goal: dto.goal,
        maintenanceCalories: Math.round(maintenance),
      },
      formula: 'Mifflin-St Jeor',
      notes,
      disclaimer:
        'This is a starting estimate, not a medical prescription. It does not account for pregnancy, medication, illness, eating-disorder history or clinical conditions.',
    };
  }

  // ---------------------------------------------------------------------------
  // Analytics
  // ---------------------------------------------------------------------------

  async analytics(user: AuthenticatedUser, days: number) {
    const safeDays = [7, 30, 90].includes(days) ? days : 7;
    const to = todayIso();
    const from = addDays(to, -(safeDays - 1));
    const [logs, water, targetRow] = await Promise.all([
      this.prisma.foodLog.findMany({
        where: { userId: user.userId, loggedDate: { gte: from, lte: to } },
        orderBy: { loggedDate: 'asc' },
      }),
      this.prisma.waterLog.findMany({
        where: { userId: user.userId, loggedDate: { gte: from, lte: to } },
      }),
      this.prisma.nutritionTarget.findUnique({ where: { userId: user.userId } }),
    ]);
    const target = this.presentTarget(targetRow);

    const byDate = new Map<string, typeof logs>();
    for (const log of logs) {
      byDate.set(log.loggedDate, [...(byDate.get(log.loggedDate) ?? []), log]);
    }
    const waterByDate = new Map<string, number>();
    for (const row of water) {
      waterByDate.set(row.loggedDate, (waterByDate.get(row.loggedDate) ?? 0) + row.amountMl);
    }

    const series = Array.from({ length: safeDays }, (_, index) => {
      const date = addDays(from, index);
      const dayLogs = byDate.get(date) ?? [];
      const totals = dayLogs.length > 0 ? this.totalsFor(dayLogs) : null;
      return {
        date,
        logged: dayLogs.length > 0,
        totals,
        waterMl: waterByDate.get(date) ?? 0,
      };
    });

    const loggedDays = series.filter((day) => day.logged);
    const avg = (pick: (total: NonNullable<(typeof series)[number]['totals']>) => number) =>
      loggedDays.length === 0
        ? null
        : round(loggedDays.reduce((acc, day) => acc + pick(day.totals!), 0) / loggedDays.length, 0);

    const avgCalories = avg((t) => t.calories);
    const daysWithinTarget =
      target.dailyCalories > 0
        ? loggedDays.filter((day) => {
            const calories = day.totals!.calories;
            return calories >= target.dailyCalories * 0.9 && calories <= target.dailyCalories * 1.1;
          }).length
        : 0;

    const dateSet = new Set(byDate.keys());
    let currentStreak = 0;
    let cursor = dateSet.has(to) ? to : addDays(to, -1);
    while (dateSet.has(cursor)) {
      currentStreak += 1;
      cursor = addDays(cursor, -1);
    }
    let longestStreak = 0;
    let running = 0;
    let previous: string | null = null;
    for (const date of [...dateSet].sort()) {
      running = previous && addDays(previous, 1) === date ? running + 1 : 1;
      longestStreak = Math.max(longestStreak, running);
      previous = date;
    }

    const foodCounts = new Map<string, { name: string; count: number; calories: number }>();
    for (const log of logs) {
      const key = normalise(log.itemName);
      const entry = foodCounts.get(key) ?? { name: log.itemName, count: 0, calories: 0 };
      entry.count += 1;
      entry.calories += log.calories;
      foodCounts.set(key, entry);
    }
    const topFoods = [...foodCounts.values()]
      .sort((a, b) => b.count - a.count)
      .slice(0, 5);

    return {
      from,
      to,
      days: safeDays,
      target,
      series,
      summary: {
        loggedDays: loggedDays.length,
        totalDays: safeDays,
        avgCalories,
        avgProteinGrams: avg((t) => t.proteinGrams),
        avgCarbsGrams: avg((t) => t.carbsGrams),
        avgFatsGrams: avg((t) => t.fatsGrams),
        avgFiberGrams: loggedDays.some((day) => day.totals!.fiberGrams != null)
          ? round(
              loggedDays.reduce((acc, day) => acc + (day.totals!.fiberGrams ?? 0), 0) /
                loggedDays.length,
              0,
            )
          : null,
        daysWithinTarget,
        calorieTarget: target.dailyCalories,
        averageWaterMl:
          series.length === 0
            ? 0
            : Math.round(series.reduce((acc, day) => acc + day.waterMl, 0) / series.length),
        currentStreak,
        longestStreak,
      },
      topFoods,
    };
  }

  // ---------------------------------------------------------------------------
  // Recipes
  // ---------------------------------------------------------------------------

  private presentRecipe(recipe: {
    id: string;
    title: string;
    mealType: string;
    calories: number;
    proteinGrams: number;
    carbsGrams: number;
    fatsGrams: number;
    fiberGrams: number | null;
    servings: number;
    prepMinutes: number;
    cookMinutes: number | null;
    imageAsset: string | null;
    imageUrl: string | null;
    description: string | null;
    instructions: string;
    storage: string | null;
    difficulty: string | null;
    tags: string[];
    allergens: string[];
    isPublished: boolean;
  }) {
    const servings = recipe.servings > 0 ? recipe.servings : 1;
    return {
      ...recipe,
      perServing: {
        calories: Math.round(recipe.calories / servings),
        proteinGrams: round(recipe.proteinGrams / servings, 1),
        carbsGrams: round(recipe.carbsGrams / servings, 1),
        fatsGrams: round(recipe.fatsGrams / servings, 1),
        fiberGrams: recipe.fiberGrams == null ? null : round(recipe.fiberGrams / servings, 1),
      },
    };
  }

  async listRecipes(user: AuthenticatedUser, mealType?: string) {
    const rows = await this.prisma.recipe.findMany({
      where: {
        AND: [
          { OR: [{ isPublished: true }, { authorId: user.userId }] },
          ...(mealType ? [{ mealType }] : []),
        ],
      },
      orderBy: [{ mealType: 'asc' }, { title: 'asc' }],
    });
    return rows.map((row) => this.presentRecipe(row));
  }

  private computeIngredientTotals(
    ingredients: {
      quantityGrams: number;
      food: {
        caloriesPer100: number;
        proteinPer100: number;
        carbsPer100: number;
        fatsPer100: number;
        fiberPer100: number | null;
      };
    }[],
  ) {
    return ingredients.reduce(
      (acc, item) => {
        const factor = item.quantityGrams / 100;
        acc.calories += item.food.caloriesPer100 * factor;
        acc.proteinGrams += item.food.proteinPer100 * factor;
        acc.carbsGrams += item.food.carbsPer100 * factor;
        acc.fatsGrams += item.food.fatsPer100 * factor;
        if (item.food.fiberPer100 != null) {
          acc.fiberGrams += item.food.fiberPer100 * factor;
          acc.fiberKnown = true;
        }
        return acc;
      },
      {
        calories: 0,
        proteinGrams: 0,
        carbsGrams: 0,
        fatsGrams: 0,
        fiberGrams: 0,
        fiberKnown: false,
      },
    );
  }

  async getRecipe(user: AuthenticatedUser, id: string) {
    const recipe = await this.prisma.recipe.findFirst({
      where: { AND: [{ id }, { OR: [{ isPublished: true }, { authorId: user.userId }] }] },
      include: {
        ingredientsList: {
          orderBy: { sortOrder: 'asc' },
          include: { food: { include: FOOD_INCLUDE } },
        },
      },
    });
    if (!recipe) throw new NotFoundException('Recipe not found.');
    const computed = this.computeIngredientTotals(recipe.ingredientsList);
    return {
      ...this.presentRecipe(recipe),
      ingredients: recipe.ingredientsList.map((item) => ({
        id: item.id,
        foodId: item.foodId,
        label: item.label,
        quantityGrams: item.quantityGrams,
        foodName: item.food.name,
        calories: Math.round((item.food.caloriesPer100 * item.quantityGrams) / 100),
        proteinGrams: round((item.food.proteinPer100 * item.quantityGrams) / 100, 1),
        carbsGrams: round((item.food.carbsPer100 * item.quantityGrams) / 100, 1),
        fatsGrams: round((item.food.fatsPer100 * item.quantityGrams) / 100, 1),
        fiberGrams:
          item.food.fiberPer100 == null
            ? null
            : round((item.food.fiberPer100 * item.quantityGrams) / 100, 1),
      })),
      computedTotals: {
        calories: Math.round(computed.calories),
        proteinGrams: round(computed.proteinGrams, 1),
        carbsGrams: round(computed.carbsGrams, 1),
        fatsGrams: round(computed.fatsGrams, 1),
        fiberGrams: computed.fiberKnown ? round(computed.fiberGrams, 1) : null,
      },
      provenance: 'CALCULATED_FROM_CATALOGUE',
    };
  }

  /**
   * Logs one consolidated diary row for a recipe. Macro values are snapshotted
   * at log time, so later catalogue edits cannot rewrite diary history.
   */
  async logRecipe(user: AuthenticatedUser, id: string, dto: LogRecipeDto) {
    const loggedDate = dto.loggedDate || todayIso();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(loggedDate)) {
      throw new BadRequestException('loggedDate must be YYYY-MM-DD.');
    }
    const recipe = await this.prisma.recipe.findFirst({
      where: { AND: [{ id }, { OR: [{ isPublished: true }, { authorId: user.userId }] }] },
      include: {
        ingredientsList: { include: { food: { include: FOOD_INCLUDE } } },
      },
    });
    if (!recipe) throw new NotFoundException('Recipe not found.');

    if (dto.clientId) {
      const existing = await this.prisma.foodLog.findUnique({
        where: { clientId: dto.clientId },
      });
      if (existing) {
        if (existing.userId !== user.userId) {
          throw new ForbiddenException('Cannot modify another user food record.');
        }
        return existing;
      }
    }

    const recipeServings = recipe.servings > 0 ? recipe.servings : 1;
    const computed = this.computeIngredientTotals(recipe.ingredientsList);
    const hasIngredients = recipe.ingredientsList.length > 0;
    const baseCalories = hasIngredients ? computed.calories : recipe.calories;
    const baseProtein = hasIngredients ? computed.proteinGrams : recipe.proteinGrams;
    const baseCarbs = hasIngredients ? computed.carbsGrams : recipe.carbsGrams;
    const baseFats = hasIngredients ? computed.fatsGrams : recipe.fatsGrams;
    const baseFiber = hasIngredients
      ? computed.fiberKnown
        ? computed.fiberGrams
        : null
      : recipe.fiberGrams;
    const factor = dto.servings / recipeServings;

    const calories = Math.round(baseCalories * factor);
    if (calories > 20000) {
      throw new BadRequestException('A single diary entry cannot exceed 20000 kcal.');
    }

    return this.prisma.foodLog.create({
      data: {
        userId: user.userId,
        clientId: dto.clientId ?? null,
        mealType: dto.mealType.trim(),
        itemName: recipe.title.trim(),
        calories,
        proteinGrams: Math.round(baseProtein * factor),
        carbsGrams: Math.round(baseCarbs * factor),
        fatsGrams: Math.round(baseFats * factor),
        fiberGrams: baseFiber == null ? null : Math.round(baseFiber * factor),
        quantity: dto.servings,
        servingLabel: `${dto.servings} of ${recipeServings} servings`,
        notes: dto.notes?.trim() || null,
        source: 'CALCULATED_RECIPE',
        foodItemId: null,
        servingId: null,
        loggedDate,
      },
    });
  }

  async createRecipe(user: AuthenticatedUser, dto: CreateRecipeDto) {
    const uniqueFoodIds = [...new Set(dto.ingredients.map((item) => item.foodId))];
    const foods = await this.prisma.foodItem.findMany({
      where: { AND: [{ id: { in: uniqueFoodIds } }, this.visibility(user.userId)] },
    });
    if (foods.length !== uniqueFoodIds.length) {
      throw new BadRequestException('One or more ingredients are unavailable.');
    }
    const foodMap = new Map(foods.map((food) => [food.id, food]));
    const computed = dto.ingredients.reduce(
      (acc, item) => {
        const food = foodMap.get(item.foodId)!;
        const factor = item.grams / 100;
        acc.calories += food.caloriesPer100 * factor;
        acc.protein += food.proteinPer100 * factor;
        acc.carbs += food.carbsPer100 * factor;
        acc.fats += food.fatsPer100 * factor;
        acc.fiber += food.fiberPer100 == null ? 0 : food.fiberPer100 * factor;
        return acc;
      },
      { calories: 0, protein: 0, carbs: 0, fats: 0, fiber: 0 },
    );
    const existing = await this.prisma.recipe.findUnique({ where: { title: dto.title.trim() } });
    if (existing) throw new ConflictException('A recipe with this title already exists.');

    const recipe = await this.prisma.recipe.create({
      data: {
        title: dto.title.trim(),
        mealType: dto.mealType.trim(),
        description: dto.description?.trim() || null,
        servings: dto.servings,
        prepMinutes: dto.prepMinutes ?? 0,
        cookMinutes: dto.cookMinutes ?? null,
        instructions: dto.instructions.trim(),
        storage: dto.storage?.trim() || null,
        difficulty: dto.difficulty?.trim() || null,
        tags: (dto.tags ?? []).map((tag) => tag.trim()).filter(Boolean),
        allergens: (dto.allergens ?? []).map((tag) => tag.trim().toUpperCase()).filter(Boolean),
        calories: Math.round(computed.calories),
        proteinGrams: Math.round(computed.protein),
        carbsGrams: Math.round(computed.carbs),
        fatsGrams: Math.round(computed.fats),
        fiberGrams: Math.round(computed.fiber),
        ingredients: dto.ingredients
          .map((item) => `${item.grams} g ${foodMap.get(item.foodId)!.name}`)
          .join(', '),
        authorId: user.userId,
        isPublished: false,
        ingredientsList: {
          create: dto.ingredients.map((item, index) => ({
            foodId: item.foodId,
            label: item.label?.trim() || foodMap.get(item.foodId)!.name,
            quantityGrams: item.grams,
            sortOrder: index,
          })),
        },
      },
    });
    return this.presentRecipe(recipe);
  }

  // ---------------------------------------------------------------------------
  // Diet plans
  // ---------------------------------------------------------------------------

  private presentPlan(plan: {
    id: string;
    title: string;
    goal: string;
    dietType: string;
    dailyCalories: number;
    proteinGrams: number;
    carbsGrams: number;
    fatsGrams: number;
    fiberGrams: number | null;
    isBudget: boolean;
    summary: string;
    description: string | null;
    mealsJson: string | null;
    guidance: string | null;
    tags: string[];
  }) {
    let meals: unknown = [];
    if (plan.mealsJson) {
      try {
        meals = JSON.parse(plan.mealsJson);
      } catch {
        meals = [];
      }
    }
    return { ...plan, meals, mealsJson: undefined };
  }

  async listDietPlans(user: AuthenticatedUser, goal?: string, dietType?: string) {
    const [plans, assignment] = await Promise.all([
      this.prisma.dietPlan.findMany({
        where: {
          ...(goal ? { goal } : {}),
          ...(dietType ? { dietType } : {}),
        },
        orderBy: { dailyCalories: 'asc' },
      }),
      this.prisma.dietPlanAssignment.findFirst({
        where: { userId: user.userId, active: true },
        orderBy: { assignedAt: 'desc' },
        include: { dietPlan: true },
      }),
    ]);
    return {
      items: plans.map((plan) => this.presentPlan(plan)),
      active: assignment
        ? {
            assignmentId: assignment.id,
            assignedAt: assignment.assignedAt,
            plan: this.presentPlan(assignment.dietPlan),
          }
        : null,
    };
  }

  async getDietPlan(user: AuthenticatedUser, id: string) {
    const plan = await this.prisma.dietPlan.findUnique({ where: { id } });
    if (!plan) throw new NotFoundException('Diet plan not found.');
    return this.presentPlan(plan);
  }

  async assignDietPlan(user: AuthenticatedUser, id: string) {
    const plan = await this.prisma.dietPlan.findUnique({ where: { id } });
    if (!plan) throw new NotFoundException('Diet plan not found.');
    const values = {
      dailyCalories: plan.dailyCalories,
      proteinGrams: plan.proteinGrams,
      carbsGrams: plan.carbsGrams,
      fatsGrams: plan.fatsGrams,
      fiberGrams: plan.fiberGrams,
      waterMl: 2500,
    };
    const [target] = await this.prisma.$transaction([
      this.prisma.nutritionTarget.upsert({
        where: { userId: user.userId },
        update: { ...values, source: 'DIET_PLAN', assignedByUserId: null, effectiveFrom: new Date() },
        create: { userId: user.userId, ...values, source: 'DIET_PLAN' },
      }),
      this.prisma.nutritionTargetVersion.create({
        data: {
          userId: user.userId,
          ...values,
          source: 'DIET_PLAN',
          note: `Diet plan: ${plan.title}`,
        },
      }),
      this.prisma.dietPlanAssignment.updateMany({
        where: { userId: user.userId, active: true },
        data: { active: false },
      }),
      this.prisma.dietPlanAssignment.create({
        data: { userId: user.userId, dietPlanId: plan.id, active: true },
      }),
    ]);
    return {
      assignedPlanId: plan.id,
      assignedPlanTitle: plan.title,
      target: this.presentTarget(target),
    };
  }

  async logDietPlanToDiary(
    user: AuthenticatedUser,
    planId: string,
    dto: LogDietPlanDto,
  ) {
    const plan = await this.prisma.dietPlan.findUnique({ where: { id: planId } });
    if (!plan) throw new NotFoundException('Diet plan not found.');

    const date = dto.loggedDate || todayIso();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      throw new BadRequestException('loggedDate must be YYYY-MM-DD.');
    }

    // Parse mealsJson the same way presentPlan does
    let meals: Array<Record<string, unknown>> = [];
    if (plan.mealsJson) {
      try {
        const parsed = JSON.parse(plan.mealsJson);
        if (Array.isArray(parsed)) {
          meals = parsed.filter((m) => m && typeof m === 'object') as Array<Record<string, unknown>>;
        }
      } catch {
        meals = [];
      }
    }

    // Derive carbs/fats proportionally from plan daily totals
    const totalDailyCalories = plan.dailyCalories ?? 0;
    const totalDailyCarbs = plan.carbsGrams ?? 0;
    const totalDailyFats = plan.fatsGrams ?? 0;
    const totalDailyFiber = plan.fiberGrams ?? null;

    // Guard: need daily totals to derive proportionally
    if (totalDailyCalories <= 0) {
      throw new BadRequestException('Diet plan has no daily totals to derive macros from.');
    }

    type FoodLogCreateInput = Prisma.FoodLogUncheckedCreateInput;
    const entries: Promise<{
      id: string;
      mealType: string;
      itemName: string;
      calories: number;
      proteinGrams: number;
      carbsGrams: number;
      fatsGrams: number;
      loggedDate: string;
    }>[] = [];

    for (const meal of meals) {
      const mealType = typeof meal.meal === 'string' ? meal.meal : 'Meal';
      const mealCalories = typeof meal.calories === 'number' ? meal.calories : 0;
      const mealProtein = typeof meal.proteinGrams === 'number' ? meal.proteinGrams : 0;

      // Pro-rata share of meal calories out of daily total
      const calShare = totalDailyCalories > 0 ? mealCalories / totalDailyCalories : 1 / meals.length;

      const mealCarbsGrams = Math.round(totalDailyCarbs * calShare);
      const mealFatsGrams = Math.round(totalDailyFats * calShare);
      const mealFiberGrams = totalDailyFiber != null ? Math.round(totalDailyFiber * calShare) : null;

      entries.push(
        this.prisma.foodLog.create({
          data: {
            userId: user.userId,
            clientId: dto.clientId ?? null,
            mealType,
            itemName: `${plan.title} · ${mealType}`,
            calories: mealCalories,
            proteinGrams: mealProtein,
            carbsGrams: mealCarbsGrams,
            fatsGrams: mealFatsGrams,
            fiberGrams: mealFiberGrams,
            quantity: 1,
            servingLabel: `${mealType} from ${plan.title}`,
            notes: dto.notes,
            source: 'DIET_PLAN',
            foodItemId: null,
            servingId: null,
            loggedDate: date,
          },
        }),
      );
    }

    // Create all entries
    const results = await Promise.all(entries);

    return {
      planId: plan.id,
      planTitle: plan.title,
      loggedMeals: results.length,
      date,
      entries: results.map((e) => ({
        id: e.id,
        mealType: e.mealType,
        itemName: e.itemName,
        calories: e.calories,
        proteinGrams: e.proteinGrams,
        carbsGrams: e.carbsGrams,
        fatsGrams: e.fatsGrams,
        loggedDate: e.loggedDate,
      })),
    };
  }

  private presentMealPreset(preset: {
    id: string;
    name: string;
    mealType: string;
    itemsJson: string;
    createdAt: Date;
    updatedAt: Date;
  }) {
    let items: unknown[] = [];
    try {
      const parsed = JSON.parse(preset.itemsJson);
      if (Array.isArray(parsed)) items = parsed;
    } catch {
      items = [];
    }
    return {
      id: preset.id,
      name: preset.name,
      mealType: preset.mealType,
      items,
      createdAt: preset.createdAt,
      updatedAt: preset.updatedAt,
    };
  }

  async listMealPresets(user: AuthenticatedUser) {
    const rows = await this.prisma.mealPreset.findMany({
      where: { userId: user.userId },
      orderBy: { updatedAt: 'desc' },
      take: 50,
    });
    return rows.map((row) => this.presentMealPreset(row));
  }

  async createMealPreset(user: AuthenticatedUser, dto: CreateMealPresetDto) {
    const count = await this.prisma.mealPreset.count({
      where: { userId: user.userId },
    });
    if (count >= 50) {
      throw new BadRequestException(
        'You already have 50 saved meals. Delete one before saving another.',
      );
    }
    const items = dto.items.map((item) => ({
      itemName: item.itemName.trim(),
      calories: item.calories,
      proteinGrams: item.proteinGrams ?? 0,
      carbsGrams: item.carbsGrams ?? 0,
      fatsGrams: item.fatsGrams ?? 0,
      ...(item.fiberGrams != null ? { fiberGrams: item.fiberGrams } : {}),
      quantity: item.quantity ?? 1,
      ...(item.servingLabel?.trim()
        ? { servingLabel: item.servingLabel.trim() }
        : {}),
      ...(item.source?.trim() ? { source: item.source.trim() } : {}),
      ...(item.notes?.trim() ? { notes: item.notes.trim() } : {}),
    }));
    const row = await this.prisma.mealPreset.create({
      data: {
        userId: user.userId,
        name: dto.name.trim(),
        mealType: dto.mealType.trim(),
        itemsJson: JSON.stringify(items),
      },
    });
    return this.presentMealPreset(row);
  }

  async deleteMealPreset(user: AuthenticatedUser, id: string) {
    const existing = await this.prisma.mealPreset.findFirst({
      where: { id, userId: user.userId },
    });
    if (!existing) throw new NotFoundException('Saved meal not found.');
    await this.prisma.mealPreset.delete({ where: { id: existing.id } });
    return { deleted: true, id: existing.id };
  }
}
