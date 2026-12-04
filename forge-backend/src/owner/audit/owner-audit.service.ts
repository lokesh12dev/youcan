import { Injectable } from '@nestjs/common';
import { AuditOutcome, Prisma } from '@prisma/client';
import { redactSensitiveData } from '../../common/logging/pii-redactor';
import { PrismaService } from '../../prisma/prisma.service';

export interface RecordAuditInput {
  organizationId?: string | null;
  branchId?: string | null;
  actorUserId: string;
  action: string;
  resourceType: string;
  resourceId?: string | null;
  outcome?: AuditOutcome;
  reason?: string | null;
  metadata?: Record<string, unknown> | null;
  ipAddress?: string | null;
  requestId?: string | null;
}

@Injectable()
export class OwnerAuditService {
  constructor(private readonly prisma: PrismaService) {}

  async record(input: RecordAuditInput, db: Prisma.TransactionClient = this.prisma) {
    const safeMetadata = input.metadata
      ? JSON.stringify(redactSensitiveData(input.metadata))
      : null;

    return db.ownerAuditLog.create({
      data: {
        organizationId: input.organizationId ?? null,
        branchId: input.branchId ?? null,
        actorUserId: input.actorUserId,
        action: input.action,
        resourceType: input.resourceType,
        resourceId: input.resourceId ?? null,
        outcome: input.outcome ?? AuditOutcome.ALLOWED,
        reason: input.reason ?? null,
        metadataJson: safeMetadata,
        ipAddress: input.ipAddress ?? null,
        requestId: input.requestId ?? null,
      },
    });
  }

  async listLogs(params: {
    organizationId: string;
    branchId?: string;
    allowedBranchIds?: string[] | null; // null => ALL_BRANCHES
    action?: string;
    limit?: number;
  }) {
    const take = Math.min(Math.max(params.limit ?? 50, 1), 200);
    return this.prisma.ownerAuditLog.findMany({
      where: {
        organizationId: params.organizationId,
        ...(params.branchId ? { branchId: params.branchId } : {}),
        ...(params.allowedBranchIds !== undefined && params.allowedBranchIds !== null
          ? {
              OR: [
                { branchId: { in: params.allowedBranchIds } },
                { branchId: null },
              ],
            }
          : {}),
        ...(params.action ? { action: params.action } : {}),
      },
      include: {
        actor: {
          select: { id: true, name: true, email: true, role: true },
        },
        branch: {
          select: { id: true, code: true, name: true },
        },
      },
      orderBy: { createdAt: 'desc' },
      take,
    });
  }
}
