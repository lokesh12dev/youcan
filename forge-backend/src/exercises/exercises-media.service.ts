import { Injectable, NotFoundException } from '@nestjs/common';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { PrismaService } from '../prisma/prisma.service';

export interface StreamResource {
  filePath: string;
  mimeType: string;
  bytes: number;
}

@Injectable()
export class ExercisesMediaService {
  constructor(private readonly prisma: PrismaService) {}

  private getMediaBaseDir(): string {
    return (
      process.env.FORGE_EXERCISE_LIBRARY_BASE?.trim() ||
      path.resolve(process.cwd(), '..', 'Gym exercise  copy')
    );
  }

  private getThumbnailBaseDir(): string {
    return (
      process.env.FORGE_THUMBNAILS_DIR?.trim() ||
      path.resolve(process.env.HOME || '', 'Desktop', 'FORGE_MEDIA_WORKSPACE', 'thumbnails')
    );
  }

  private getTranscodedBaseDir(): string {
    return (
      process.env.FORGE_TRANSCODED_DIR?.trim() ||
      path.resolve(process.env.HOME || '', 'Desktop', 'FORGE_MEDIA_WORKSPACE', 'transcoded')
    );
  }

  private assertSafeSubpath(rootDir: string, relOrFile: string): string {
    const resolvedRoot = path.resolve(rootDir);
    const resolvedTarget = path.resolve(resolvedRoot, relOrFile);
    if (
      resolvedTarget !== resolvedRoot &&
      !resolvedTarget.startsWith(resolvedRoot + path.sep)
    ) {
      throw new NotFoundException('Invalid media path.');
    }
    if (!fs.existsSync(resolvedTarget) || !fs.statSync(resolvedTarget).isFile()) {
      throw new NotFoundException('Media file not found on storage.');
    }
    return resolvedTarget;
  }

  async resolveVideoStream(mediaId: string): Promise<StreamResource> {
    const asset = await this.prisma.exerciseMediaAsset.findUnique({
      where: { mediaId },
    });
    if (!asset || asset.reviewStatus === 'REJECTED') {
      throw new NotFoundException('Exercise media asset not found.');
    }

    const filePath = asset.playbackKey.startsWith('transcoded/')
      ? this.assertSafeSubpath(
          this.getTranscodedBaseDir(),
          asset.playbackKey.slice('transcoded/'.length),
        )
      : this.assertSafeSubpath(this.getMediaBaseDir(), asset.playbackKey);
    const stat = fs.statSync(filePath);
    return {
      filePath,
      mimeType: asset.mimeType || 'video/mp4',
      bytes: stat.size,
    };
  }

  async resolveThumbnail(mediaId: string): Promise<StreamResource> {
    const asset = await this.prisma.exerciseMediaAsset.findUnique({
      where: { mediaId },
    });
    if (!asset) {
      throw new NotFoundException('Exercise media thumbnail not found.');
    }

    // 1. Check derived thumbnail directory first
    if (asset.thumbnailKey) {
      const thumbDir = this.getThumbnailBaseDir();
      try {
        const filePath = this.assertSafeSubpath(thumbDir, asset.thumbnailKey);
        const stat = fs.statSync(filePath);
        return {
          filePath,
          mimeType: 'image/jpeg',
          bytes: stat.size,
        };
      } catch {
        // Fallback if playbackKey itself is an image
      }
    }

    if (asset.mediaType === 'IMAGE' || /\.(jpg|jpeg|png)$/i.test(asset.playbackKey)) {
      const filePath = this.assertSafeSubpath(this.getMediaBaseDir(), asset.playbackKey);
      const stat = fs.statSync(filePath);
      return {
        filePath,
        mimeType: asset.playbackKey.toLowerCase().endsWith('.png')
          ? 'image/png'
          : 'image/jpeg',
        bytes: stat.size,
      };
    }

    throw new NotFoundException('Thumbnail not yet generated for this media asset.');
  }
}
