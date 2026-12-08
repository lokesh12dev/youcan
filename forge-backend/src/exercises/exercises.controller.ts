import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpException,
  NotFoundException,
  Param,
  Post,
  Put,
  Query,
  Res,
  StreamableFile,
} from '@nestjs/common';
import { IsBoolean, IsString, MaxLength, MinLength } from 'class-validator';
import * as fs from 'node:fs';
import type { Response } from 'express';
import { AuthenticatedUser, CurrentUser } from '../auth/decorators';
import { PrismaService } from '../prisma/prisma.service';
import { ExercisesMediaService } from './exercises-media.service';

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
  constructor(
    private readonly prisma: PrismaService,
    private readonly media: ExercisesMediaService,
  ) {}

  @Get()
  async list(
    @Query('section') section?: string,
    @Query('muscleSection') muscleSection?: string,
    @Query('equipment') equipment?: string,
    @Query('difficulty') difficulty?: string,
    @Query('category') category?: string,
    @Query('hasVideo') hasVideo?: string,
    @Query('isWarmup') isWarmup?: string,
    @Query('isCooldown') isCooldown?: string,
    @Query('q') q?: string,
    @Query('limit') limit = '50',
    @Query('offset') offset = '0',
    @Query('includeMedia') includeMedia = 'true',
  ) {
    const take = Math.min(Math.max(Number(limit) || 100, 1), 500);
    const skip = Math.max(Number(offset) || 0, 0);
    const wantMedia = includeMedia !== 'false';

    return this.prisma.exercise.findMany({
      where: {
        ...(section ? { section: { contains: section, mode: 'insensitive' } } : {}),
        ...(muscleSection ? { muscleSection: { contains: muscleSection, mode: 'insensitive' } } : {}),
        ...(equipment ? { equipment: { contains: equipment, mode: 'insensitive' } } : {}),
        ...(difficulty ? { difficulty } : {}),
        ...(category ? { category } : {}),
        ...(isWarmup === 'true' ? { isWarmup: true } : {}),
        ...(isCooldown === 'true' ? { isCooldown: true } : {}),
        ...(hasVideo === 'true'
          ? {
              mediaAssets: {
                some: {
                  mediaType: { equals: 'VIDEO', mode: 'insensitive' },
                  reviewStatus: 'APPROVED',
                  playbackStatus: 'VERIFIED',
                },
              },
            }
          : {}),
        ...(q
          ? {
              OR: [
                { name: { contains: q, mode: 'insensitive' } },
                { primaryMuscles: { contains: q, mode: 'insensitive' } },
                { muscleSection: { contains: q, mode: 'insensitive' } },
                { equipment: { contains: q, mode: 'insensitive' } },
                { aliasesJson: { contains: q, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      include: wantMedia
        ? {
            mediaAssets: {
              where: { reviewStatus: 'APPROVED' },
              orderBy: [{ isPrimary: 'desc' }, { sortOrder: 'asc' }],
              take: 5,
            },
          }
        : undefined,
      skip,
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

  @Get('muscles/summary')
  async muscleSummary() {
    const rows = await this.prisma.exercise.groupBy({
      by: ['section', 'muscleSection'],
      _count: { id: true },
      orderBy: [{ section: 'asc' }, { muscleSection: 'asc' }],
    });
    return rows.map((r) => ({
      section: r.section,
      muscleSection: r.muscleSection,
      count: r._count.id,
    }));
  }

  @Get('feedback/mine')
  async myFeedback(@CurrentUser() user: AuthenticatedUser) {
    return this.prisma.exerciseFeedback.findMany({
      where: { userId: user.userId },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
  }

  @Get('favorites/mine')
  async myFavorites(@CurrentUser() user: AuthenticatedUser) {
    return this.prisma.exerciseFavorite.findMany({
      where: { userId: user.userId },
      orderBy: { createdAt: 'desc' },
    });
  }

  @Put(':id/favorite')
  async addFavorite(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    const ex = await this.prisma.exercise.findUnique({ where: { id } });
    if (!ex) {
      throw new NotFoundException('Exercise not found.');
    }
    return this.prisma.exerciseFavorite.upsert({
      where: {
        userId_exerciseId: { userId: user.userId, exerciseId: id },
      },
      update: {},
      create: { userId: user.userId, exerciseId: id },
    });
  }

  @Delete(':id/favorite')
  async removeFavorite(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    await this.prisma.exerciseFavorite.deleteMany({
      where: { userId: user.userId, exerciseId: id },
    });
    return { ok: true };
  }

  @Get('media/:mediaId/stream')
  async streamMedia(
    @Param('mediaId') mediaId: string,
    @Headers('range') range: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ) {
    const resource = await this.media.resolveVideoStream(mediaId);
    const total = resource.bytes;

    res.set({
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'private, max-age=86400',
      'X-Content-Type-Options': 'nosniff',
    });

    if (!range) {
      res.set({ 'Content-Type': resource.mimeType, 'Content-Length': String(total) });
      return new StreamableFile(fs.createReadStream(resource.filePath), {
        type: resource.mimeType,
        length: total,
      });
    }

    const match = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
    if (!match || (!match[1] && !match[2])) {
      res.set('Content-Range', `bytes */${total}`);
      throw new HttpException('Requested range not satisfiable.', 416);
    }

    const start = match[1] ? Number(match[1]) : Math.max(0, total - Number(match[2]));
    const end =
      match[1] && match[2]
        ? Math.min(total - 1, Number(match[2]))
        : total - 1;

    if (
      !Number.isSafeInteger(start) ||
      !Number.isSafeInteger(end) ||
      start > end ||
      start >= total
    ) {
      res.set('Content-Range', `bytes */${total}`);
      throw new HttpException('Requested range not satisfiable.', 416);
    }

    const chunkLength = end - start + 1;
    res.status(206).set({
      'Content-Range': `bytes ${start}-${end}/${total}`,
      'Content-Length': String(chunkLength),
      'Content-Type': resource.mimeType,
    });

    return new StreamableFile(fs.createReadStream(resource.filePath, { start, end }), {
      type: resource.mimeType,
      length: chunkLength,
    });
  }

  @Get('media/:mediaId/thumbnail')
  async mediaThumbnail(
    @Param('mediaId') mediaId: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    const thumb = await this.media.resolveThumbnail(mediaId);
    res.set({
      'Cache-Control': 'private, max-age=86400',
      'X-Content-Type-Options': 'nosniff',
    });
    return new StreamableFile(fs.createReadStream(thumb.filePath), {
      type: thumb.mimeType,
      length: thumb.bytes,
    });
  }

  @Get(':id')
  async byId(@Param('id') id: string) {
    const ex = await this.prisma.exercise.findUnique({
      where: { id },
      include: {
        mediaAssets: {
          where: { reviewStatus: 'APPROVED' },
          orderBy: [{ isPrimary: 'desc' }, { sortOrder: 'asc' }],
        },
      },
    });
    if (!ex) {
      throw new NotFoundException('Exercise not found.');
    }

    const related = await this.prisma.exercise.findMany({
      where: {
        id: { not: ex.id },
        section: ex.section,
      },
      include: {
        mediaAssets: {
          where: { reviewStatus: 'APPROVED', isPrimary: true },
          take: 1,
        },
      },
      take: 8,
      orderBy: { assetId: 'asc' },
    });

    return {
      ...ex,
      relatedExercises: related,
    };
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

    // A self-reported sensation does not validate technique or diagnose injury.
    const cueReturned = dto.isWarningZone
      ? 'Stop this exercise if you feel pain. Do not push through it. Seek medical assessment for severe or persistent pain.'
      : 'Muscle effort recorded. This does not confirm correct technique or readiness to increase weight. Use controlled movements and stop if pain occurs.';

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
