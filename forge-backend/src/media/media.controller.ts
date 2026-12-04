import {
  Body, Controller, Delete, Get, Headers, HttpCode, HttpException, Param, Post, Res,
  StreamableFile, UploadedFile, UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { MediaAssetPurpose } from '@prisma/client';
import { IsEnum, IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min } from 'class-validator';
import type { Response } from 'express';
import { AuthenticatedUser, CurrentUser, RateLimit } from '../auth/decorators';
import { MEDIA_BYTES_LIMIT } from './media-storage';
import { MediaService } from './media.service';

class InitiateMediaDto {
  @IsEnum(MediaAssetPurpose)
  purpose: MediaAssetPurpose;

  @IsString()
  @Matches(/^[a-f0-9]{64}$/)
  sha256: string;

  @IsInt()
  @Min(1)
  @Max(MEDIA_BYTES_LIMIT)
  bytes: number;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  category?: string;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  gymId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  peerId?: string;
}

@Controller('media')
export class MediaController {
  constructor(private readonly media: MediaService) {}

  @RateLimit(20, 60)
  @Post('uploads')
  initiate(@CurrentUser() user: AuthenticatedUser, @Body() dto: InitiateMediaDto) {
    return this.media.initiate(user, dto);
  }

  @RateLimit(16, 60)
  @Post('uploads/:id/complete')
  @UseInterceptors(FileInterceptor('file', { limits: {
    fileSize: MEDIA_BYTES_LIMIT, files: 1, fields: 0, parts: 2,
  } }))
  complete(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Headers('x-forge-media-upload') ticket: string,
    @UploadedFile() file?: { buffer: Buffer },
  ) {
    return this.media.complete(user, id, ticket, file?.buffer);
  }

  @Get(':id')
  get(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.media.get(user, id);
  }

  @Get('catalog/usage')
  catalogUsage(@CurrentUser() user: AuthenticatedUser) {
    return this.media.catalogUsage(user);
  }

  @RateLimit(120, 60)
  @Get(':id/content')
  async content(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Headers('range') range: string | undefined,
    @Res({ passthrough: true }) response: Response,
  ) {
    const { buffer, mimeType } = await this.media.content(user, id);
    response.set({
      'Cache-Control': 'private, no-store',
      'Accept-Ranges': 'bytes',
      'X-Content-Type-Options': 'nosniff',
    });
    if (!range) return new StreamableFile(buffer, { type: mimeType, length: buffer.length });
    const match = /^bytes=(\d*)-(\d*)$/.exec(range);
    const invalid = () => {
      response.set('Content-Range', `bytes */${buffer.length}`);
      throw new HttpException('Unsupported byte range.', 416);
    };
    if (!match || (!match[1] && !match[2])) return invalid();
    const start = match[1] ? Number(match[1]) : Math.max(0, buffer.length - Number(match[2]));
    const end = match[1] && match[2] ? Math.min(buffer.length - 1, Number(match[2])) : buffer.length - 1;
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start > end || start >= buffer.length) {
      return invalid();
    }
    response.status(206).set('Content-Range', `bytes ${start}-${end}/${buffer.length}`);
    return new StreamableFile(buffer.subarray(start, end + 1), { type: mimeType, length: end - start + 1 });
  }

  @Delete(':id')
  @HttpCode(204)
  async remove(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    await this.media.remove(user, id);
  }

  @RateLimit(8, 60)
  @Post(':id/publish')
  publish(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.media.publish(user, id);
  }
}
