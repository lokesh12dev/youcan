import {
  BadRequestException, ConflictException, ForbiddenException, Injectable,
  NotFoundException, PayloadTooLargeException, UnauthorizedException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { MediaAsset, MediaAssetPurpose, Prisma } from '@prisma/client';
import { createHash } from 'node:crypto';
import { AuthenticatedUser } from '../auth/decorators';
import { isOwnerConsoleEnabled, isPhase2Enabled } from '../auth/auth.constants';
import { PrismaService } from '../prisma/prisma.service';
import { findCoachingMembership } from '../space/coaching-access';
import { CATALOG_CATEGORIES, CloudinaryMediaProvider } from './cloudinary-media.provider';
import { inspectMedia, LocalMediaProvider } from './media-storage';

type UploadIntent = {
  purpose: MediaAssetPurpose;
  sha256: string;
  bytes: number;
  category?: string;
  gymId?: string;
  peerId?: string;
};

const ISSUER = 'forge-media';
const AUDIENCE = 'forge-media-complete';
const MAX_DAILY_BYTES = 40 * 1024 * 1024;
const MAX_DAILY_UPLOADS = 12;
const MAX_RETAINED_BYTES = 80 * 1024 * 1024;
const MAX_PUBLISHED_ASSETS = 25;
const MAX_PUBLISHED_BYTES = 100 * 1024 * 1024;

@Injectable()
export class MediaService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly local: LocalMediaProvider,
    private readonly cloud: CloudinaryMediaProvider,
  ) {}

  async initiate(user: AuthenticatedUser, input: UploadIntent) {
    const { purpose, sha256, bytes, peerId, gymId } = input;
    let category: string;
    let approval: ReturnType<CloudinaryMediaProvider['approval']> = null;
    if (purpose === 'CATALOG') {
      this.assertPublisher(user);
      category = input.category ?? '';
      if (!CATALOG_CATEGORIES.some((valid) => valid === category)) {
        throw new BadRequestException('Invalid catalog category.');
      }
      approval = this.cloud.approval(sha256, category);
      if (!approval) throw new ForbiddenException('Asset is absent from the approved catalog manifest.');
    } else if (purpose === 'COACHING_ATTACHMENT') {
      if (!peerId || !gymId || !isPhase2Enabled() ||
        !await findCoachingMembership(this.prisma, user.userId, peerId, gymId)) {
        throw new ForbiddenException('An active coaching assignment is required.');
      }
      category = 'trainer';
    } else {
      category = 'avatars';
      if (bytes > 5 * 1024 * 1024) throw new PayloadTooLargeException('Avatar exceeds 5 MiB.');
    }
    if (purpose !== 'COACHING_ATTACHMENT' && (peerId || gymId)) {
      throw new BadRequestException('Coaching scope is only valid for coaching attachments.');
    }

    const ownerUserId = user.userId;
    const dedupKey = createHash('sha256').update(JSON.stringify([
      ownerUserId, purpose, category, gymId ?? null, peerId ?? null, sha256,
    ])).digest('hex');
    const asset = await this.prisma.$transaction(async (tx) => {
      await this.lockOwner(tx, ownerUserId);
      const existing = await tx.mediaAsset.findUnique({ where: { dedupKey } });
      if (existing && existing.bytes !== bytes) throw new ConflictException('Media length changed.');
      if (existing?.status === 'READY') return existing;
      const now = new Date();
      if (existing?.pendingUntil && existing.pendingUntil > now) return existing;

      const usage = await tx.mediaAsset.aggregate({
        where: { ownerUserId, createdAt: { gt: new Date(now.getTime() - 86_400_000) } },
        _sum: { bytes: true }, _count: true,
      });
      const retained = await tx.mediaAsset.aggregate({
        where: { ownerUserId, OR: [{ status: 'READY' }, { status: 'PENDING', pendingUntil: { gt: now } }] },
        _sum: { bytes: true },
      });
      if (usage._count >= MAX_DAILY_UPLOADS || (usage._sum.bytes ?? 0) + bytes > MAX_DAILY_BYTES ||
        (retained._sum.bytes ?? 0) + bytes > MAX_RETAINED_BYTES) {
        throw new PayloadTooLargeException('Media quota reached.');
      }
      if (existing) await tx.mediaAsset.update({
        where: { id: existing.id },
        data: { status: 'DELETED', deletedAt: now, dedupKey: null },
      });
      return tx.mediaAsset.create({
        data: {
          ownerUserId, gymId, coachPeerId: peerId, purpose, category, sha256, bytes, dedupKey,
          pendingUntil: new Date(now.getTime() + 10 * 60_000),
          originalSource: approval?.source,
          usageAuthorization: approval?.usageAuthorization,
          intendedScreen: approval?.intendedScreen,
        },
      });
    });
    if (asset.status === 'READY') return { asset: this.dto(asset), uploadToken: null };
    const expiresIn = Math.max(1, Math.floor((asset.pendingUntil!.getTime() - Date.now()) / 1000));
    return { asset: this.dto(asset), uploadToken: this.jwt.sign(
      { id: asset.id, owner: ownerUserId, checksum: asset.sha256 },
      { issuer: ISSUER, audience: AUDIENCE, expiresIn },
    ), expiresAt: asset.pendingUntil };
  }

  async complete(user: AuthenticatedUser, id: string, ticket: string, buffer?: Buffer) {
    let claims: { id: string; owner: string; checksum: string };
    try {
      claims = await this.jwt.verifyAsync(ticket, { issuer: ISSUER, audience: AUDIENCE });
    } catch {
      throw new UnauthorizedException('Invalid or expired media upload permission.');
    }
    if (claims.id !== id || claims.owner !== user.userId) {
      throw new UnauthorizedException('Media upload permission does not match this asset.');
    }
    const asset = await this.getAuthorized(user, id, true);
    if (claims.checksum !== asset.sha256) throw new UnauthorizedException('Media checksum permission mismatch.');
    if (asset.status === 'READY') return this.dto(asset);
    if (!asset.pendingUntil || asset.pendingUntil <= new Date()) {
      throw new ConflictException('Upload permission expired.');
    }
    if (!buffer || asset.bytes !== buffer.length ||
      createHash('sha256').update(buffer).digest('hex') !== asset.sha256) {
      throw new UnprocessableEntityException('File does not match its declared size and SHA-256.');
    }
    const facts = await inspectMedia(buffer, asset.purpose !== 'AVATAR');
    return this.prisma.$transaction(async (tx) => {
      await this.lockOwner(tx, user.userId);
      const current = await tx.mediaAsset.findUnique({ where: { id } });
      if (!current || current.status === 'DELETED' || current.ownerUserId !== user.userId) {
        throw new NotFoundException('Media asset not found.');
      }
      if (current.status === 'READY') return this.dto(current);
      if (!current.pendingUntil || current.pendingUntil <= new Date()) {
        throw new ConflictException('Upload permission expired.');
      }
      await this.local.store(id, buffer, asset.sha256);
      return this.dto(await tx.mediaAsset.update({
        where: { id }, data: {
          ...facts, storageKey: id, status: 'READY', readyAt: new Date(), pendingUntil: null,
        },
      }));
    });
  }

  async get(user: AuthenticatedUser, id: string) {
    return this.dto(await this.getAuthorized(user, id));
  }

  async content(user: AuthenticatedUser, id: string) {
    const asset = await this.getAuthorized(user, id);
    return { buffer: await this.readOriginal(asset), mimeType: asset.mimeType! };
  }

  async remove(user: AuthenticatedUser, id: string) {
    await this.prisma.$transaction(async (tx) => {
      await this.lockOwner(tx, user.userId);
      const asset = await tx.mediaAsset.findFirst({ where: { id, ownerUserId: user.userId } });
      if (!asset) throw new NotFoundException('Media asset not found.');
      if (asset.purpose === 'CATALOG') this.assertPublisher(user);
      if (asset.provider === 'CLOUDINARY') {
        throw new ConflictException('Remove the published copy through the catalog operator first.');
      }
      if (asset.status !== 'DELETED') await tx.mediaAsset.update({
        where: { id },
        data: { status: 'DELETED', deletedAt: new Date(), dedupKey: null },
      });
    });
    // Hide the record before deleting the bytes. An interrupted deletion can be retried.
    await this.local.remove(id);
  }

  async publish(user: AuthenticatedUser, id: string) {
    this.assertPublisher(user);
    return this.prisma.$transaction(async (tx) => {
      await this.lockOwner(tx, user.userId);
      const asset = await tx.mediaAsset.findFirst({
        where: { id, ownerUserId: user.userId, purpose: 'CATALOG', status: 'READY' },
      });
      if (!asset) throw new NotFoundException('Catalog asset not found.');
      if (asset.provider === 'CLOUDINARY') return this.dto(asset);
      if (!this.cloud.approval(asset.sha256, asset.category)) {
        throw new ForbiddenException('The catalog approval is missing or withdrawn.');
      }
      await tx.$queryRaw`SELECT 1 FROM (SELECT pg_advisory_xact_lock(hashtextextended('forge-media:cloud-catalog', 0))) AS lock`;
      const usage = await this.publishedUsage(tx);
      if (usage.assets >= MAX_PUBLISHED_ASSETS || usage.bytes + asset.bytes > MAX_PUBLISHED_BYTES) {
        throw new PayloadTooLargeException('The FORGE cloud catalog pilot limit has been reached.');
      }
      const bytes = await this.readOriginal(asset);
      if (createHash('sha256').update(bytes).digest('hex') !== asset.sha256) {
        throw new ConflictException('Local file failed integrity verification.');
      }
      return this.dto(await tx.mediaAsset.update({
        where: { id },
        data: await this.cloud.publish(asset, bytes),
      }));
    }, { timeout: 15_000 });
  }

  async catalogUsage(user: AuthenticatedUser) {
    this.assertPublisher(user);
    return {
      ...(await this.publishedUsage(this.prisma)),
      maxAssets: MAX_PUBLISHED_ASSETS,
      maxBytes: MAX_PUBLISHED_BYTES,
    };
  }

  private async publishedUsage(db: Prisma.TransactionClient) {
    const usage = await db.mediaAsset.aggregate({
      where: { provider: 'CLOUDINARY' }, _count: true, _sum: { bytes: true },
    });
    return { assets: usage._count, bytes: usage._sum.bytes ?? 0 };
  }

  private async getAuthorized(user: AuthenticatedUser, id: string, write = false) {
    const asset = await this.prisma.mediaAsset.findUnique({ where: { id } });
    if (!asset || asset.status === 'DELETED' || (!write && asset.status !== 'READY')) {
      throw new NotFoundException('Media asset not found.');
    }
    if (asset.purpose === 'CATALOG' && !write && asset.provider === 'CLOUDINARY') return asset;
    const owner = asset.ownerUserId === user.userId;
    if (asset.purpose === 'COACHING_ATTACHMENT' && !asset.ownerUserId) {
      throw new NotFoundException('Media asset not found.');
    }
    if (asset.purpose === 'COACHING_ATTACHMENT' && (owner || asset.coachPeerId === user.userId)) {
      const peer = owner ? asset.coachPeerId : asset.ownerUserId;
      if (!peer || !asset.gymId || !isPhase2Enabled() ||
        !await findCoachingMembership(this.prisma, user.userId, peer, asset.gymId)) {
        throw new NotFoundException('Media asset not found.');
      }
      if (owner || !write) return asset;
    } else if (owner) {
      if (asset.purpose === 'CATALOG') this.assertPublisher(user);
      return asset;
    }
    throw new NotFoundException('Media asset not found.');
  }

  private assertPublisher(user: AuthenticatedUser) {
    if (user.role !== 'OWNER' || !isOwnerConsoleEnabled() ||
      user.userId !== process.env.FORGE_MEDIA_CATALOG_PUBLISHER_USER_ID) {
      throw new ForbiddenException('Catalog publisher access is required.');
    }
  }

  private async lockOwner(tx: Prisma.TransactionClient, userId: string) {
    await tx.$queryRaw`SELECT 1 FROM (SELECT pg_advisory_xact_lock(hashtextextended(${'forge-media:' + userId}, 0))) AS lock`;
  }

  private async readOriginal(asset: MediaAsset) {
    if (!asset.storageKey) throw new NotFoundException('Local media file is not available.');
    try {
      return await this.local.read(asset.storageKey);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        throw new NotFoundException('Local media file is not available.');
      }
      throw error;
    }
  }

  private dto(asset: MediaAsset) {
    return {
      id: asset.id, purpose: asset.purpose, category: asset.category, status: asset.status,
      format: asset.format, mimeType: asset.mimeType, bytes: asset.bytes,
      width: asset.width, height: asset.height, durationMs: asset.durationMs,
      provider: asset.provider, deliveryType: asset.deliveryType,
      contentPath: asset.status === 'READY' ? `/api/v1/media/${asset.id}/content` : null,
      cdn: this.cloud.urls(asset),
    };
  }
}
