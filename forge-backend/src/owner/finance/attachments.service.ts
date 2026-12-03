import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import * as crypto from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import { PrismaService } from '../../prisma/prisma.service';
import { OwnerAuditService } from '../audit/owner-audit.service';

export interface UploadedBinaryInput {
  originalName: string;
  mimeType: string;
  buffer: Buffer;
}

const MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024; // 5 MB

@Injectable()
export class AttachmentsService {
  private readonly storageRoot: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: OwnerAuditService,
  ) {
    const configuredDir = process.env.PRIVATE_UPLOADS_DIR?.trim();
    const fallbackDir =
      process.env.NODE_ENV === 'test' ? '.private_uploads_test' : '.private_uploads';
    this.storageRoot = path.resolve(process.cwd(), configuredDir || fallbackDir);
    fs.mkdirSync(this.storageRoot, { recursive: true });
  }

  private detectMimeFromMagicBytes(buf: Buffer): {
    mimeType: string;
    ext: string;
  } | null {
    if (buf.length < 4) return null;
    // JPEG: FF D8 FF
    if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
      return { mimeType: 'image/jpeg', ext: 'jpg' };
    }
    // PNG: 89 50 4E 47 0D 0A 1A 0A
    if (
      buf.length >= 8 &&
      buf[0] === 0x89 &&
      buf[1] === 0x50 &&
      buf[2] === 0x4e &&
      buf[3] === 0x47 &&
      buf[4] === 0x0d &&
      buf[5] === 0x0a &&
      buf[6] === 0x1a &&
      buf[7] === 0x0a
    ) {
      return { mimeType: 'image/png', ext: 'png' };
    }
    // WEBP: RIFF....WEBP
    if (
      buf.length >= 12 &&
      buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buf.subarray(8, 12).toString('ascii') === 'WEBP'
    ) {
      return { mimeType: 'image/webp', ext: 'webp' };
    }
    // PDF: %PDF-
    if (buf.subarray(0, 5).toString('ascii') === '%PDF-') {
      return { mimeType: 'application/pdf', ext: 'pdf' };
    }
    return null;
  }

  private resolveSafeStoragePath(storageKey: string): string {
    const cleaned = storageKey.replace(/^\/+/, '');
    const resolved = path.resolve(this.storageRoot, cleaned);
    const rel = path.relative(this.storageRoot, resolved);
    if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) {
      throw new BadRequestException('Invalid attachment storage path.');
    }
    return resolved;
  }

  private buildDraftMetadataSuggestion(
    originalName: string,
    detectedMime: string,
    sizeBytes: number,
  ) {
    // Non-authoritative draft metadata hints only: NEVER invents vendor or monetary amounts.
    return {
      isAuthoritative: false,
      isDraftSuggestionOnly: true,
      autoApplied: false,
      ocrProvider: 'LOCAL_METADATA_HINT',
      detectedFileName: path.basename(originalName).slice(0, 120),
      detectedMimeType: detectedMime,
      sizeBytes,
      requiresHumanVerification: true,
    };
  }

  async uploadAttachment(
    organizationId: string,
    actorUserId: string,
    file: UploadedBinaryInput,
    legalEntityId?: string,
  ) {
    if (!file || !Buffer.isBuffer(file.buffer) || file.buffer.length === 0) {
      throw new BadRequestException('Uploaded file is empty or missing.');
    }
    if (file.buffer.length > MAX_ATTACHMENT_BYTES) {
      throw new BadRequestException(
        `Attachment exceeds maximum allowed size (${MAX_ATTACHMENT_BYTES} bytes).`,
      );
    }

    const detected = this.detectMimeFromMagicBytes(file.buffer);
    if (!detected) {
      throw new BadRequestException(
        'Unsupported or invalid file signature. Allowed formats: JPEG, PNG, WEBP, PDF.',
      );
    }

    if (legalEntityId) {
      const entity = await this.prisma.legalEntity.findFirst({
        where: { id: legalEntityId, organizationId },
        select: { id: true },
      });
      if (!entity) {
        throw new BadRequestException(
          'Legal entity not found inside this organization.',
        );
      }
    }

    const sha256Hex = crypto
      .createHash('sha256')
      .update(file.buffer)
      .digest('hex');

    const safeOriginalName = path
      .basename(file.originalName || `upload.${detected.ext}`)
      .replace(/[^\w.\- ()]/g, '_')
      .slice(0, 120);

    const storageKey = `${organizationId}/${Date.now()}-${crypto.randomUUID()}.${detected.ext}`;
    const fullPath = this.resolveSafeStoragePath(storageKey);
    fs.mkdirSync(path.dirname(fullPath), { recursive: true });
    fs.writeFileSync(fullPath, file.buffer, { mode: 0o600 });

    const suggestion = this.buildDraftMetadataSuggestion(
      safeOriginalName,
      detected.mimeType,
      file.buffer.length,
    );

    const record = await this.prisma.financialAttachment.create({
      data: {
        organizationId,
        legalEntityId: legalEntityId ?? null,
        storageKey,
        originalFileName: safeOriginalName,
        mimeType: detected.mimeType,
        sizeBytes: file.buffer.length,
        sha256Hex,
        ocrSuggestionJson: JSON.stringify(suggestion),
        uploadedByUserId: actorUserId,
      },
    });

    await this.auditService.record({
      organizationId,
      actorUserId,
      action: 'FINANCIAL_ATTACHMENT_UPLOADED',
      resourceType: 'FINANCIAL_ATTACHMENT',
      resourceId: record.id,
      metadata: {
        mimeType: record.mimeType,
        sizeBytes: record.sizeBytes,
        sha256Hex: record.sha256Hex,
      },
    });

    return {
      id: record.id,
      originalFileName: record.originalFileName,
      mimeType: record.mimeType,
      sizeBytes: record.sizeBytes,
      sha256Hex: record.sha256Hex,
      draftSuggestion: suggestion,
      createdAt: record.createdAt.toISOString(),
    };
  }

  async getAuthorizedAttachmentContent(
    organizationId: string,
    attachmentId: string,
  ) {
    const attachment = await this.prisma.financialAttachment.findFirst({
      where: { id: attachmentId, organizationId },
    });
    if (!attachment) {
      throw new NotFoundException('Financial attachment not found.');
    }

    const fullPath = this.resolveSafeStoragePath(attachment.storageKey);
    if (!fs.existsSync(fullPath)) {
      throw new NotFoundException('Attachment binary could not be located on disk.');
    }

    const buffer = fs.readFileSync(fullPath);
    return {
      attachment,
      buffer,
      draftSuggestion: attachment.ocrSuggestionJson
        ? (JSON.parse(attachment.ocrSuggestionJson) as Record<string, unknown>)
        : null,
    };
  }

  async assertAttachmentInOrg(
    organizationId: string,
    attachmentId?: string | null,
  ): Promise<string | null> {
    if (!attachmentId) return null;
    const found = await this.prisma.financialAttachment.findFirst({
      where: { id: attachmentId, organizationId },
      select: { id: true },
    });
    if (!found) {
      throw new BadRequestException(
        'Referenced attachment was not found inside this organization.',
      );
    }
    return found.id;
  }
}
