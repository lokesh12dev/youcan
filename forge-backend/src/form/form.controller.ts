import { Body, Controller, Get, Post } from '@nestjs/common';
import { IsInt, IsOptional, IsString, Max, MaxLength, Min, MinLength } from 'class-validator';
import { AuthenticatedUser, CurrentUser } from '../auth/decorators';
import { PrismaService } from '../prisma/prisma.service';

export class CreateFormSessionDto {
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  exerciseName: string;

  @IsInt()
  @Min(0)
  @Max(1000)
  totalReps: number;

  @IsInt()
  @Min(0)
  @Max(100)
  avgFormScore: number;

  @IsOptional()
  @IsString()
  @MaxLength(4000)
  faultsJson?: string;
}

@Controller('form')
export class FormController {
  constructor(private readonly prisma: PrismaService) {}

  @Post('sessions')
  async saveSession(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateFormSessionDto,
  ) {
    return this.prisma.formSession.create({
      data: {
        userId: user.userId,
        exerciseName: dto.exerciseName.trim(),
        totalReps: dto.totalReps,
        avgFormScore: dto.avgFormScore,
        faultsJson: dto.faultsJson ?? null,
      },
    });
  }

  @Get('sessions')
  async listSessions(@CurrentUser() user: AuthenticatedUser) {
    return this.prisma.formSession.findMany({
      where: { userId: user.userId },
      orderBy: { createdAt: 'desc' },
      take: 30,
    });
  }
}
