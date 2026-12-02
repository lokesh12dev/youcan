import {
  Body,
  Controller,
  Get,
  NotFoundException,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import { IsBoolean, IsString, MaxLength, MinLength } from 'class-validator';
import { AuthenticatedUser, CurrentUser } from '../auth/decorators';
import { PrismaService } from '../prisma/prisma.service';

export class ExerciseFeedbackDto {
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  feltZone: string;

  @IsBoolean()
  isWarningZone: boolean;
}

@Controller('exercises')
export class ExercisesController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async list(
    @Query('section') section?: string,
    @Query('muscleSection') muscleSection?: string,
    @Query('q') q?: string,
    @Query('limit') limit = '50',
  ) {
    const take = Math.min(Math.max(Number(limit) || 100, 1), 500);
    return this.prisma.exercise.findMany({
      where: {
        ...(section ? { section } : {}),
        ...(muscleSection ? { muscleSection } : {}),
        ...(q
          ? {
              OR: [
                { name: { contains: q, mode: 'insensitive' } },
                { primaryMuscles: { contains: q, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      take,
      orderBy: { assetId: 'asc' },
    });
  }

  @Get('sections')
  async sections() {
    const rows = await this.prisma.exercise.groupBy({
      by: ['section'],
      _count: { id: true },
      orderBy: { section: 'asc' },
    });
    return rows.map((r) => ({ section: r.section, count: r._count.id }));
  }

  @Get('feedback/mine')
  async myFeedback(@CurrentUser() user: AuthenticatedUser) {
    return this.prisma.exerciseFeedback.findMany({
      where: { userId: user.userId },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
  }

  @Get(':id')
  async byId(@Param('id') id: string) {
    const ex = await this.prisma.exercise.findUnique({ where: { id } });
    if (!ex) {
      throw new NotFoundException('Exercise not found.');
    }
    return ex;
  }

  @Post(':id/feedback')
  async submitFeedback(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: ExerciseFeedbackDto,
  ) {
    const ex = await this.prisma.exercise.findUnique({ where: { id } });
    if (!ex) {
      throw new NotFoundException('Exercise not found.');
    }

    const cueReturned = dto.isWarningZone
      ? `Warning zone (${dto.feltZone.trim()}) flagged: reduce load by 20%, brace core, and switch to a joint-friendly variation.`
      : `Target muscle (${dto.feltZone.trim()}) activated cleanly! Maintain controlled tempo.`;

    const saved = await this.prisma.exerciseFeedback.create({
      data: {
        userId: user.userId,
        exerciseId: id,
        feltZone: dto.feltZone.trim(),
        isWarningZone: dto.isWarningZone,
        cueReturned,
      },
    });

    return { ...saved, cueReturned };
  }
}
