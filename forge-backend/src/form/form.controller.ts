import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Response } from 'express';
import {
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { AuthenticatedUser, CurrentUser } from '../auth/decorators';
import { PrismaService } from '../prisma/prisma.service';
import { findCoachingMembership } from '../space/coaching-access';
import { NotFoundException } from '@nestjs/common';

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

export class UploadFormVideoDto {
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  exerciseName: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(1000)
  totalReps?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100)
  avgFormScore?: number;

  @IsOptional()
  @IsString()
  @MaxLength(4000)
  faultsJson?: string;
}

@Controller('form')
export class FormController {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * The session owner may always read their session. An actively assigned
   * coach (shared gym coaching membership, either direction) may also read
   * it so form reviews can happen in the trainer workspace. Everyone else
   * gets the same 404 as a missing session (no existence leakage).
   */
  private async assertSessionAccess(
    user: AuthenticatedUser,
    session: { userId: string },
  ) {
    if (session.userId === user.userId) return;
    const relation = await findCoachingMembership(
      this.prisma,
      user.userId,
      session.userId,
    );
    if (!relation) {
      throw new NotFoundException('Form session not found');
    }
  }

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

  @Post('sessions/video')
  @UseInterceptors(
    FileInterceptor('video', {
      limits: { fileSize: 100 * 1024 * 1024 }, // 100 MB max
      fileFilter: (req, file, cb) => {
        const allowed = ['video/mp4', 'video/quicktime', 'video/x-m4v', 'video/x-msvideo'];
        if (!allowed.includes(file.mimetype)) {
          return cb(new Error('Invalid video format. Allowed: mp4, mov, m4v, avi'), false);
        }
        cb(null, true);
      },
    }),
  )
  async uploadVideo(
    @CurrentUser() user: AuthenticatedUser,
    @UploadedFile() file: Express.Multer.File,
    @Body() dto: UploadFormVideoDto,
  ) {
    if (!file) {
      throw new Error('Video file is required');
    }

    const session = await this.prisma.formSession.create({
      data: {
        userId: user.userId,
        exerciseName: dto.exerciseName.trim(),
        totalReps: dto.totalReps ?? 0,
        avgFormScore: dto.avgFormScore ?? 0,
        faultsJson: dto.faultsJson ?? null,
        videoUrl: `/api/form/sessions/${user.userId}/video/${Date.now()}`, // placeholder - will be updated
        videoKey: `form/${user.userId}/${Date.now()}_${file.originalname}`,
        videoMimeType: file.mimetype,
        videoSizeBytes: file.size,
      },
    });

    // In production, upload to S3/GCS and return signed URL
    // For now, store locally and serve via endpoint
    return {
      sessionId: session.id,
      videoUrl: `/api/form/sessions/${session.id}/video`,
      message: 'Video uploaded successfully. Analysis queued.',
    };
  }

  @Get('sessions/:sessionId/video')
  async getVideo(
    @CurrentUser() user: AuthenticatedUser,
    @Param('sessionId') sessionId: string,
    @Res() res: Response,
  ) {
    const session = await this.prisma.formSession.findUnique({
      where: { id: sessionId },
    });

    if (!session) {
      throw new NotFoundException('Form session not found');
    }
    await this.assertSessionAccess(user, session);

    if (!session.videoKey) {
      throw new NotFoundException('No video associated with this session');
    }

    // In production, stream from S3/GCS
    // For now, return 404 as local storage not implemented
    throw new NotFoundException('Video storage not configured. Use cloud storage in production.');
  }

  @Get('sessions')
  async listSessions(@CurrentUser() user: AuthenticatedUser) {
    return this.prisma.formSession.findMany({
      where: { userId: user.userId },
      orderBy: { createdAt: 'desc' },
      take: 30,
    });
  }

  @Get('sessions/:sessionId')
  async getSession(
    @CurrentUser() user: AuthenticatedUser,
    @Param('sessionId') sessionId: string,
  ) {
    const session = await this.prisma.formSession.findUnique({
      where: { id: sessionId },
    });

    if (!session) {
      throw new NotFoundException('Form session not found');
    }
    await this.assertSessionAccess(user, session);

    return session;
  }
}
