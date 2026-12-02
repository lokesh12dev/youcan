import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AuditOutcome, BranchScopeMode, OrgRoleKey } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { OwnerAuditService } from '../audit/owner-audit.service';
import { OwnerResolvedContext } from './owner-rbac.decorator';
import {
  evaluateEffectivePermissions,
  OwnerPermission,
} from './permissions';

@Injectable()
export class OwnerAccessService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: OwnerAuditService,
  ) {}

  async resolveAccess(params: {
    userId: string;
    organizationId: string;
    branchId?: string;
    requiredPermissions: OwnerPermission[];
    actionLabel: string;
    resourceType: string;
    resourceId?: string;
    ipAddress?: string;
    requestId?: string;
  }): Promise<OwnerResolvedContext> {
    const org = await this.prisma.organization.findUnique({
      where: { id: params.organizationId },
      select: { id: true },
    });
    if (!org) {
      throw new NotFoundException('Organization not found.');
    }

    const memberships = await this.prisma.orgMembership.findMany({
      where: {
        organizationId: params.organizationId,
        userId: params.userId,
        isActive: true,
        revokedAt: null,
      },
      include: { branchScopes: { select: { branchId: true } } },
    });

    if (memberships.length === 0) {
      await this.audit.record({
        organizationId: params.organizationId,
        branchId: params.branchId,
        actorUserId: params.userId,
        action: params.actionLabel,
        resourceType: params.resourceType,
        resourceId: params.resourceId,
        outcome: AuditOutcome.DENIED,
        reason: 'User holds no active membership in target organization.',
        ipAddress: params.ipAddress,
        requestId: params.requestId,
      });
      throw new ForbiddenException(
        'You do not have access to this organization.',
      );
    }

    // Evaluate multi-role permissions: collect memberships holding the required permissions
    // or all memberships if verifying union across roles.
    const allRoles = memberships.map((m) => m.role);
    const effectivePermissions = evaluateEffectivePermissions(allRoles);

    const missing = params.requiredPermissions.filter(
      (reqPerm) => !effectivePermissions.includes(reqPerm),
    );
    if (missing.length > 0) {
      await this.audit.record({
        organizationId: params.organizationId,
        branchId: params.branchId,
        actorUserId: params.userId,
        action: params.actionLabel,
        resourceType: params.resourceType,
        resourceId: params.resourceId,
        outcome: AuditOutcome.DENIED,
        reason: `Missing permissions: ${missing.join(', ')}`,
        ipAddress: params.ipAddress,
        requestId: params.requestId,
      });
      throw new ForbiddenException(
        `Missing required owner permission: ${missing.join(', ')}`,
      );
    }

    // Filter to memberships whose role grants ALL required permissions (or any membership when none specified)
    const qualifyingMemberships =
      params.requiredPermissions.length === 0
        ? memberships
        : memberships.filter((m) => {
            const rolePerms = evaluateEffectivePermissions([m.role]);
            return params.requiredPermissions.every((p) =>
              rolePerms.includes(p),
            );
          });

    const hasAllBranchAccess = qualifyingMemberships.some(
      (m) => m.scopeMode === BranchScopeMode.ALL_BRANCHES,
    );
    const allowedBranchIds = Array.from(
      new Set(
        qualifyingMemberships.flatMap((m) =>
          m.branchScopes.map((s) => s.branchId),
        ),
      ),
    );

    if (params.branchId) {
      const branch = await this.prisma.branch.findUnique({
        where: { id: params.branchId },
        select: { id: true, organizationId: true },
      });
      if (!branch || branch.organizationId !== params.organizationId) {
        await this.audit.record({
          organizationId: params.organizationId,
          branchId: params.branchId,
          actorUserId: params.userId,
          action: params.actionLabel,
          resourceType: params.resourceType,
          resourceId: params.resourceId,
          outcome: AuditOutcome.DENIED,
          reason: 'Branch does not belong to specified organization.',
          ipAddress: params.ipAddress,
          requestId: params.requestId,
        });
        throw new ForbiddenException(
          'Branch not found within this organization.',
        );
      }

      if (!hasAllBranchAccess && !allowedBranchIds.includes(params.branchId)) {
        await this.audit.record({
          organizationId: params.organizationId,
          branchId: params.branchId,
          actorUserId: params.userId,
          action: params.actionLabel,
          resourceType: params.resourceType,
          resourceId: params.resourceId,
          outcome: AuditOutcome.DENIED,
          reason: 'User role scope does not include requested branch.',
          ipAddress: params.ipAddress,
          requestId: params.requestId,
        });
        throw new ForbiddenException(
          'You do not have permission for this branch.',
        );
      }
    }

    return {
      organizationId: params.organizationId,
      branchId: params.branchId,
      roles: allRoles,
      permissions: effectivePermissions,
      hasAllBranchAccess,
      allowedBranchIds,
    };
  }

  async getUserWorkspaceContext(userId: string) {
    const memberships = await this.prisma.orgMembership.findMany({
      where: {
        userId,
        isActive: true,
        revokedAt: null,
        role: { not: OrgRoleKey.MEMBER },
      },
      include: {
        organization: {
          include: {
            legalEntities: { orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }] },
            branches: { orderBy: { createdAt: 'asc' } },
          },
        },
        branchScopes: { select: { branchId: true } },
      },
      orderBy: { createdAt: 'asc' },
    });

    const byOrg = new Map<
      string,
      {
        organization: (typeof memberships)[number]['organization'];
        roles: Set<OrgRoleKey>;
        allBranches: boolean;
        scopedBranchIds: Set<string>;
      }
    >();

    for (const m of memberships) {
      let bucket = byOrg.get(m.organizationId);
      if (!bucket) {
        bucket = {
          organization: m.organization,
          roles: new Set<OrgRoleKey>(),
          allBranches: false,
          scopedBranchIds: new Set<string>(),
        };
        byOrg.set(m.organizationId, bucket);
      }
      bucket.roles.add(m.role);
      if (m.scopeMode === BranchScopeMode.ALL_BRANCHES) {
        bucket.allBranches = true;
      } else {
        for (const s of m.branchScopes) {
          bucket.scopedBranchIds.add(s.branchId);
        }
      }
    }

    return Array.from(byOrg.values()).map((entry) => {
      const roles = Array.from(entry.roles);
      const permissions = evaluateEffectivePermissions(roles);
      const visibleBranches = entry.allBranches
        ? entry.organization.branches
        : entry.organization.branches.filter((b) =>
            entry.scopedBranchIds.has(b.id),
          );

      return {
        organization: {
          id: entry.organization.id,
          name: entry.organization.name,
          slug: entry.organization.slug,
          legalBusinessName: entry.organization.legalBusinessName,
          businessAddress: entry.organization.businessAddress,
          brandTagline: entry.organization.brandTagline,
          primaryAccentHex: entry.organization.primaryAccentHex,
          baseCurrency: entry.organization.baseCurrency,
          currencyExponent: entry.organization.currencyExponent,
          timezone: entry.organization.timezone,
          fiscalYearStartMonth: entry.organization.fiscalYearStartMonth,
          taxRegistrationNumber: entry.organization.taxRegistrationNumber,
        },
        roles,
        permissions,
        hasAllBranchAccess: entry.allBranches,
        legalEntities: entry.organization.legalEntities,
        branches: visibleBranches,
      };
    });
  }
}
