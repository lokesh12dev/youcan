import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  NotFoundException,
  Param,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import {
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { AuthenticatedUser, CurrentUser, Public, RateLimit } from '../auth/decorators';
import { PrismaService } from '../prisma/prisma.service';
import { NutritionAiService } from './nutrition-ai.service';

export class CreateFoodLogDto {
  @IsOptional()
  @IsString()
  @MaxLength(80)
  clientId?: string;

  @IsString()
  @MinLength(1)
  @MaxLength(32)
  mealType: string;

  @IsString()
  @MinLength(1)
  @MaxLength(160)
  itemName: string;

  @IsInt()
  @Min(0)
  @Max(20000)
  calories: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(2000)
  proteinGrams?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(2000)
  carbsGrams?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(2000)
  fatsGrams?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(1000)
  fiberGrams?: number;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.1)
  @Max(50)
  quantity?: number;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  servingLabel?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  source?: string;

  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  loggedDate?: string;
}

export class UpdateFoodLogDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(32)
  mealType?: string;

  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(160)
  itemName?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(20000)
  calories?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(2000)
  proteinGrams?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(2000)
  carbsGrams?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(2000)
  fatsGrams?: number;

  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  loggedDate?: string;
}

export class UpsertNutritionTargetDto {
  @IsInt()
  @Min(800)
  @Max(10000)
  dailyCalories: number;

  @IsInt()
  @Min(20)
  @Max(600)
  proteinGrams: number;

  @IsInt()
  @Min(0)
  @Max(1200)
  carbsGrams: number;

  @IsInt()
  @Min(10)
  @Max(400)
  fatsGrams: number;

  @IsOptional()
  @IsInt()
  @Min(500)
  @Max(10000)
  waterMl?: number;

  @IsOptional()
  @IsIn(['MANUAL', 'DIET_PLAN', 'CALCULATOR'])
  source?: 'MANUAL' | 'DIET_PLAN' | 'CALCULATOR';
}

export class CreateWaterLogDto {
  @IsOptional()
  @IsString()
  @MaxLength(80)
  clientId?: string;

  @IsInt()
  @Min(25)
  @Max(5000)
  amountMl: number;

  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  loggedDate?: string;
}

export class ScanNutritionImageDto {
  @IsString()
  @MaxLength(60)
  mimeType: string;

  @IsString()
  imageBase64: string;

  @IsOptional()
  @IsString()
  @MaxLength(140)
  hint?: string;
}

export class EstimateTextMealDto {
  @IsString()
  @MinLength(3)
  @MaxLength(500)
  description: string;

  @IsOptional()
  @IsString()
  @MaxLength(140)
  hint?: string;
}

export class AskNutritionAssistantDto {
  @IsString()
  @MinLength(2)
  @MaxLength(600)
  question: string;
}

@Controller('learn')
export class LearnController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly nutritionAi: NutritionAiService,
  ) {}

  @Public()
  @Get('ai/status')
  aiStatus() {
    return this.nutritionAi.getAiStatus();
  }

  @Get('workouts')
  async workouts(
    @Query('goal') goal?: string,
    @Query('location') location?: string,
  ) {
    return this.prisma.workoutProgram.findMany({
      where: {
        ...(goal ? { goal } : {}),
        ...(location ? { location } : {}),
      },
      orderBy: { level: 'asc' },
    });
  }

  @Get('workouts/:id')
  async workoutById(@Param('id') id: string) {
    const program = await this.prisma.workoutProgram.findUnique({ where: { id } });
    if (!program) {
      throw new NotFoundException('Workout program not found.');
    }
    return program;
  }

  @Get('articles')
  async articles(@Query('category') category?: string) {
    return this.prisma.article.findMany({
      where: { ...(category ? { category } : {}) },
      orderBy: { createdAt: 'desc' },
    });
  }

  @Get('diet-plans')
  async dietPlans(
    @Query('goal') goal?: string,
    @Query('dietType') dietType?: string,
  ) {
    return this.prisma.dietPlan.findMany({
      where: {
        ...(goal ? { goal } : {}),
        ...(dietType ? { dietType } : {}),
      },
      orderBy: { dailyCalories: 'asc' },
    });
  }

  @Post('diet-plans/:id/assign')
  async assignDietPlan(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    const plan = await this.prisma.dietPlan.findUnique({ where: { id } });
    if (!plan) {
      throw new NotFoundException('Diet plan not found.');
    }
    const target = await this.prisma.$transaction(async (tx) => {
      const values = {
        dailyCalories: plan.dailyCalories,
        proteinGrams: plan.proteinGrams,
        carbsGrams: plan.carbsGrams,
        fatsGrams: plan.fatsGrams,
        fiberGrams: plan.fiberGrams,
        waterMl: 2500,
        source: 'DIET_PLAN',
        assignedByUserId: null,
        effectiveFrom: new Date(),
      };
      const saved = await tx.nutritionTarget.upsert({
        where: { userId: user.userId },
        update: values,
        create: { userId: user.userId, ...values },
      });
      await tx.nutritionTargetVersion.create({
        data: {
          userId: user.userId,
          dailyCalories: plan.dailyCalories,
          proteinGrams: plan.proteinGrams,
          carbsGrams: plan.carbsGrams,
          fatsGrams: plan.fatsGrams,
          fiberGrams: plan.fiberGrams,
          waterMl: 2500,
          source: 'DIET_PLAN',
          note: `Diet plan: ${plan.title}`,
        },
      });
      return saved;
    });
    return { assignedPlanId: plan.id, assignedPlanTitle: plan.title, target };
  }

  @Get('recipes')
  async recipes(@Query('mealType') mealType?: string) {
    return this.prisma.recipe.findMany({
      where: { isPublished: true, ...(mealType ? { mealType } : {}) },
      orderBy: { mealType: 'asc' },
    });
  }

  @Get('food-logs')
  async foodLogs(
    @CurrentUser() user: AuthenticatedUser,
    @Query('date') date?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    // `date` returns one day; `from`/`to` return a bounded history window so
    // the app can build recent/frequent foods from real past logs.
    const loggedDate =
      from || to
        ? {
            ...(from ? { gte: from } : {}),
            ...(to ? { lte: to } : {}),
          }
        : date || new Date().toISOString().slice(0, 10);
    return this.prisma.foodLog.findMany({
      where: {
        userId: user.userId,
        loggedDate,
      },
      orderBy: [{ loggedDate: 'desc' }, { createdAt: 'desc' }],
      take: 500,
    });
  }

  @Post('food-logs')
  async addFoodLog(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateFoodLogDto,
  ) {
    const loggedDate = dto.loggedDate || new Date().toISOString().slice(0, 10);
    const values = {
      mealType: dto.mealType.trim(),
      itemName: dto.itemName.trim(),
      calories: dto.calories,
      proteinGrams: dto.proteinGrams ?? 0,
      carbsGrams: dto.carbsGrams ?? 0,
      fatsGrams: dto.fatsGrams ?? 0,
      fiberGrams: dto.fiberGrams ?? null,
      quantity: dto.quantity ?? 1,
      servingLabel: dto.servingLabel?.trim() || null,
      notes: dto.notes?.trim() || null,
      source: dto.source?.trim() || null,
      loggedDate,
    };
    const data = { ...values, userId: user.userId, clientId: dto.clientId ?? null };

    if (dto.clientId?.startsWith('plan-meal-') && values.source === 'DIET_PLAN') {
      // Each confirmed meal is a single snapshot. A retry must not replace
      // what was originally logged (or later edited through the diary).
      await this.prisma.foodLog.createMany({ data, skipDuplicates: true });
      const saved = await this.prisma.foodLog.findUniqueOrThrow({
        where: { clientId: dto.clientId },
      });
      if (saved.userId !== user.userId) {
        throw new ForbiddenException('Cannot modify another user food record.');
      }
      return saved;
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
          data: values,
        });
      }
    }

    return this.prisma.foodLog.create({ data });
  }

  @Patch('food-logs/:id')
  async updateFoodLog(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: UpdateFoodLogDto,
  ) {
    const existing = await this.prisma.foodLog.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException('Food log not found.');
    }
    if (existing.userId !== user.userId) {
      throw new ForbiddenException('Cannot update another user food log.');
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
        ...(dto.loggedDate !== undefined ? { loggedDate: dto.loggedDate } : {}),
      },
    });
  }

  @Delete('food-logs/:id')
  async deleteFoodLog(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    const existing = await this.prisma.foodLog.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException('Food log not found.');
    }
    if (existing.userId !== user.userId) {
      throw new ForbiddenException('Cannot delete another user food log.');
    }
    await this.prisma.foodLog.delete({ where: { id } });
    return { deleted: true, id };
  }

  @Get('water-logs')
  async waterLogs(
    @CurrentUser() user: AuthenticatedUser,
    @Query('date') date?: string,
  ) {
    const loggedDate = date || new Date().toISOString().slice(0, 10);
    const items = await this.prisma.waterLog.findMany({
      where: { userId: user.userId, loggedDate },
      orderBy: { createdAt: 'desc' },
    });
    const totalMl = items.reduce((acc, w) => acc + w.amountMl, 0);
    return { loggedDate, totalMl, items };
  }

  @Post('water-logs')
  async addWaterLog(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateWaterLogDto,
  ) {
    const loggedDate = dto.loggedDate || new Date().toISOString().slice(0, 10);
    if (dto.clientId) {
      const existing = await this.prisma.waterLog.findUnique({
        where: { clientId: dto.clientId },
      });
      if (existing) {
        if (existing.userId !== user.userId) {
          throw new ForbiddenException('Cannot modify another user hydration log.');
        }
        return existing;
      }
    }
    return this.prisma.waterLog.create({
      data: {
        userId: user.userId,
        clientId: dto.clientId ?? null,
        amountMl: dto.amountMl,
        loggedDate,
      },
    });
  }

  @Delete('water-logs/:id')
  async deleteWaterLog(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    const existing = await this.prisma.waterLog.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException('Hydration log not found.');
    }
    if (existing.userId !== user.userId) {
      throw new ForbiddenException('Cannot delete another user hydration log.');
    }
    await this.prisma.waterLog.delete({ where: { id } });
    return { deleted: true, id };
  }

  @Get('nutrition-targets')
  async getNutritionTargets(@CurrentUser() user: AuthenticatedUser) {
    const existing = await this.prisma.nutritionTarget.findUnique({
      where: { userId: user.userId },
    });
    return (
      existing ?? {
        userId: user.userId,
        dailyCalories: 2200,
        proteinGrams: 150,
        carbsGrams: 230,
        fatsGrams: 70,
        waterMl: 2500,
        source: 'MANUAL',
        isDefaultFallback: true,
      }
    );
  }

  @Put('nutrition-targets')
  async upsertNutritionTargets(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpsertNutritionTargetDto,
  ) {
    return this.prisma.nutritionTarget.upsert({
      where: { userId: user.userId },
      update: {
        dailyCalories: dto.dailyCalories,
        proteinGrams: dto.proteinGrams,
        carbsGrams: dto.carbsGrams,
        fatsGrams: dto.fatsGrams,
        ...(dto.waterMl !== undefined ? { waterMl: dto.waterMl } : {}),
        ...(dto.source !== undefined ? { source: dto.source } : {}),
      },
      create: {
        userId: user.userId,
        dailyCalories: dto.dailyCalories,
        proteinGrams: dto.proteinGrams,
        carbsGrams: dto.carbsGrams,
        fatsGrams: dto.fatsGrams,
        waterMl: dto.waterMl ?? 2500,
        source: dto.source ?? 'MANUAL',
      },
    });
  }

  @RateLimit(20, 60)
  @Get('scan/barcode/:code')
  scanBarcode(@Param('code') code: string) {
    return this.nutritionAi.lookupBarcode(code);
  }

  @RateLimit(10, 60)
  @Post('scan/label')
  scanFoodLabel(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: ScanNutritionImageDto,
  ) {
    return this.nutritionAi.scanNutritionImage({
      userId: user.userId,
      mode: 'LABEL',
      mimeType: dto.mimeType,
      imageBase64: dto.imageBase64,
      hint: dto.hint,
    });
  }

  @RateLimit(10, 60)
  @Post('scan/photo')
  scanMealPhoto(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: ScanNutritionImageDto,
  ) {
    return this.nutritionAi.scanNutritionImage({
      userId: user.userId,
      mode: 'PHOTO',
      mimeType: dto.mimeType,
      imageBase64: dto.imageBase64,
      hint: dto.hint,
    });
  }

  @RateLimit(10, 60)
  @Post('scan/text')
  estimateTextMeal(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: EstimateTextMealDto,
  ) {
    return this.nutritionAi.estimateTextMeal({
      userId: user.userId,
      description: dto.description,
      hint: dto.hint,
    });
  }

  @RateLimit(15, 60)
  @Post('assistant/ask')
  askNutritionAssistant(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: AskNutritionAssistantDto,
  ) {
    return this.nutritionAi.askNutritionAssistant(user.userId, dto.question);
  }
}
