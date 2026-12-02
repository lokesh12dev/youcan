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
  Query,
} from '@nestjs/common';
import {
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { AuthenticatedUser, CurrentUser } from '../auth/decorators';
import { PrismaService } from '../prisma/prisma.service';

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
}

@Controller('learn')
export class LearnController {
  constructor(private readonly prisma: PrismaService) {}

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

  @Get('recipes')
  async recipes(@Query('mealType') mealType?: string) {
    return this.prisma.recipe.findMany({
      where: { ...(mealType ? { mealType } : {}) },
      orderBy: { mealType: 'asc' },
    });
  }

  @Get('food-logs')
  async foodLogs(
    @CurrentUser() user: AuthenticatedUser,
    @Query('date') date?: string,
  ) {
    const targetDate = date || new Date().toISOString().slice(0, 10);
    return this.prisma.foodLog.findMany({
      where: {
        userId: user.userId,
        loggedDate: targetDate,
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  @Post('food-logs')
  async addFoodLog(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateFoodLogDto,
  ) {
    const loggedDate = dto.loggedDate || new Date().toISOString().slice(0, 10);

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
            mealType: dto.mealType.trim(),
            itemName: dto.itemName.trim(),
            calories: dto.calories,
            proteinGrams: dto.proteinGrams ?? 0,
            carbsGrams: dto.carbsGrams ?? 0,
            fatsGrams: dto.fatsGrams ?? 0,
            loggedDate,
          },
        });
      }
    }

    return this.prisma.foodLog.create({
      data: {
        userId: user.userId,
        clientId: dto.clientId ?? null,
        mealType: dto.mealType.trim(),
        itemName: dto.itemName.trim(),
        calories: dto.calories,
        proteinGrams: dto.proteinGrams ?? 0,
        carbsGrams: dto.carbsGrams ?? 0,
        fatsGrams: dto.fatsGrams ?? 0,
        loggedDate,
      },
    });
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
}
