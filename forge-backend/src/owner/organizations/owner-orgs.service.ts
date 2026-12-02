import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  AuditOutcome,
  BranchScopeMode,
  MessagingChannelType,
  MessagingEngineType,
  MessagingProviderMode,
  MessagingProviderStatus,
  OrgRoleKey,
} from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { OwnerAuditService } from '../audit/owner-audit.service';
import {
  AssignRoleMembershipDto,
  CreateBranchDto,
  CreateLegalEntityDto,
  CreateOrganizationDto,
  UpdateBranchDto,
  UpdateOrganizationDto,
} from './owner-orgs.dto';

@Injectable()
export class OwnerOrgsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: OwnerAuditService,
  ) {}

  private buildSlug(name: string): string {
    const base = name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '')
      .slice(0, 40);
    const suffix = Math.random().toString(36).slice(2, 7);
    return `${base || 'gym-org'}-${suffix}`;
  }

  async createOrganization(userId: string, userRole: string, dto: CreateOrganizationDto) {
    // Self-promotion guardrail: only pre-authorized OWNER accounts (or users who already own an Org)
    // can provision a new Owner Organization; ordinary CLIENT/TRAINER accounts cannot self-promote.
    const existingOwnerMembership = await this.prisma.orgMembership.findFirst({
      where: { userId, role: OrgRoleKey.OWNER, isActive: true, revokedAt: null },
      select: { id: true },
    });
    if (userRole !== 'OWNER' && !existingOwnerMembership) {
      await this.audit.record({
        actorUserId: userId,
        action: 'ORG_CREATE',
        resourceType: 'Organization',
        outcome: AuditOutcome.DENIED,
        reason: 'Non-owner user cannot self-provision owner workspace.',
      });
      throw new ForbiddenException(
        'Only authorized gym owner accounts can create an organization.',
      );
    }

    const result = await this.prisma.$transaction(async (tx) => {
      const org = await tx.organization.create({
        data: {
          name: dto.name.trim(),
          slug: this.buildSlug(dto.name),
          legalBusinessName: dto.legalBusinessName?.trim() || dto.name.trim(),
          businessAddress: dto.businessAddress?.trim() || null,
          brandTagline: dto.brandTagline?.trim() || null,
          primaryAccentHex: dto.primaryAccentHex ?? '#D4F95A',
          baseCurrency: (dto.baseCurrency ?? 'INR').toUpperCase(),
          currencyExponent: 2,
          timezone: dto.timezone?.trim() || 'Asia/Kolkata',
          fiscalYearStartMonth: dto.fiscalYearStartMonth ?? 4,
          taxRegistrationNumber: dto.taxRegistrationNumber?.trim() || null,
          ownerUserId: userId,
        },
      });

      const legalEntity = await tx.legalEntity.create({
        data: {
          organizationId: org.id,
          legalName: dto.legalBusinessName?.trim() || org.name,
          billingAddress: dto.businessAddress?.trim() || null,
          gstin: dto.taxRegistrationNumber?.trim() || null,
          taxRegistered: Boolean(dto.taxRegistrationNumber?.trim()),
          isDefault: true,
        },
      });

      const branch = await tx.branch.create({
        data: {
          organizationId: org.id,
          legalEntityId: legalEntity.id,
          code: (dto.initialBranchCode?.trim() || 'MAIN-01').toUpperCase(),
          name: dto.initialBranchName?.trim() || `${org.name} Main Branch`,
          address: dto.initialBranchAddress?.trim() || org.businessAddress,
          timezone: org.timezone,
        },
      });

      await tx.orgMembership.create({
        data: {
          organizationId: org.id,
          userId,
          role: OrgRoleKey.OWNER,
          scopeMode: BranchScopeMode.ALL_BRANCHES,
          assignedByUserId: userId,
        },
      });

      // Initialize messaging provider boundary safely disabled in Phase 1
      await tx.messagingChannelConfig.createMany({
        data: [
          {
            organizationId: org.id,
            branchId: branch.id,
            channelType: MessagingChannelType.WHATSAPP_OPENWA,
            providerMode: MessagingProviderMode.MOCK,
            engine: MessagingEngineType.WWJS,
            liveEnabled: false,
            messagingPaused: true,
            status: MessagingProviderStatus.DISABLED_PHASE1,
            sessionAlias: `org-${org.id.slice(-6)}-${branch.code.toLowerCase()}`,
          },
          {
            organizationId: org.id,
            branchId: branch.id,
            channelType: MessagingChannelType.INSTAGRAM_META,
            providerMode: MessagingProviderMode.MOCK,
            engine: MessagingEngineType.MOCK,
            liveEnabled: false,
            messagingPaused: true,
            status: MessagingProviderStatus.DISABLED_PHASE1,
          },
        ],
      });

      return { organization: org, legalEntity, branch };
    });

    await this.audit.record({
      organizationId: result.organization.id,
      branchId: result.branch.id,
      actorUserId: userId,
      action: 'ORG_CREATE',
      resourceType: 'Organization',
      resourceId: result.organization.id,
      metadata: { orgName: result.organization.name, branchCode: result.branch.code },
    });

    return result;
  }

  async getOrganizationDetails(orgId: string, allowedBranchIds: string[] | null) {
    const org = await this.prisma.organization.findUnique({
      where: { id: orgId },
      include: {
        legalEntities: { orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }] },
        branches: {
          where:
            allowedBranchIds === null
              ? undefined
              : { id: { in: allowedBranchIds } },
          orderBy: { createdAt: 'asc' },
        },
      },
    });
    if (!org) throw new NotFoundException('Organization not found.');
    return org;
  }

  async updateOrganization(orgId: string, actorUserId: string, dto: UpdateOrganizationDto) {
    const updated = await this.prisma.organization.update({
      where: { id: orgId },
      data: {
        ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
        ...(dto.legalBusinessName !== undefined
          ? { legalBusinessName: dto.legalBusinessName.trim() }
          : {}),
        ...(dto.businessAddress !== undefined
          ? { businessAddress: dto.businessAddress.trim() }
          : {}),
        ...(dto.brandTagline !== undefined
          ? { brandTagline: dto.brandTagline.trim() }
          : {}),
        ...(dto.primaryAccentHex !== undefined
          ? { primaryAccentHex: dto.primaryAccentHex }
          : {}),
        ...(dto.baseCurrency !== undefined
          ? { baseCurrency: dto.baseCurrency.toUpperCase() }
          : {}),
        ...(dto.timezone !== undefined ? { timezone: dto.timezone.trim() } : {}),
        ...(dto.fiscalYearStartMonth !== undefined
          ? { fiscalYearStartMonth: dto.fiscalYearStartMonth }
          : {}),
        ...(dto.taxRegistrationNumber !== undefined
          ? { taxRegistrationNumber: dto.taxRegistrationNumber.trim() }
          : {}),
      },
    });

    await this.audit.record({
      organizationId: orgId,
      actorUserId,
      action: 'ORG_UPDATE',
      resourceType: 'Organization',
      resourceId: orgId,
      metadata: { updatedFields: Object.keys(dto) },
    });

    return updated;
  }

  async listLegalEntities(orgId: string) {
    return this.prisma.legalEntity.findMany({
      where: { organizationId: orgId },
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
    });
  }

  async createLegalEntity(
    orgId: string,
    actorUserId: string,
    dto: CreateLegalEntityDto,
  ) {
    const entity = await this.prisma.legalEntity.create({
      data: {
        organizationId: orgId,
        legalName: dto.legalName.trim(),
        billingAddress: dto.billingAddress?.trim() || null,
        stateCode: dto.stateCode?.trim() || null,
        pan: dto.pan?.trim().toUpperCase() || null,
        gstin: dto.gstin?.trim().toUpperCase() || null,
        taxRegistered: dto.taxRegistered ?? Boolean(dto.gstin?.trim()),
        defaultTaxMode: dto.defaultTaxMode ?? 'NONE',
        defaultTaxRateBps: dto.defaultTaxRateBps ?? 0,
        isDefault: false,
      },
    });

    await this.audit.record({
      organizationId: orgId,
      actorUserId,
      action: 'LEGAL_ENTITY_CREATE',
      resourceType: 'LegalEntity',
      resourceId: entity.id,
      metadata: { legalName: entity.legalName, taxRegistered: entity.taxRegistered },
    });

    return entity;
  }

  async listBranches(orgId: string, allowedBranchIds: string[] | null) {
    return this.prisma.branch.findMany({
      where: {
        organizationId: orgId,
        ...(allowedBranchIds === null ? {} : { id: { in: allowedBranchIds } }),
      },
      include: {
        legalEntity: { select: { id: true, legalName: true, defaultTaxMode: true, defaultTaxRateBps: true } },
        directoryGym: { select: { id: true, name: true, locality: true, zone: true } },
      },
      orderBy: { createdAt: 'asc' },
    });
  }

  async createBranch(orgId: string, actorUserId: string, dto: CreateBranchDto) {
    let legalEntityId = dto.legalEntityId;
    if (legalEntityId) {
      const found = await this.prisma.legalEntity.findFirst({
        where: { id: legalEntityId, organizationId: orgId },
      });
      if (!found) {
        throw new BadRequestException('LegalEntity does not belong to this organization.');
      }
    } else {
      const def = await this.prisma.legalEntity.findFirst({
        where: { organizationId: orgId },
        orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
      });
      if (!def) {
        throw new BadRequestException('Organization has no legal entity configured.');
      }
      legalEntityId = def.id;
    }

    if (dto.directoryGymId) {
      const gym = await this.prisma.gym.findUnique({ where: { id: dto.directoryGymId } });
      if (!gym) {
        throw new BadRequestException('Referenced public directory gym does not exist.');
      }
    }

    const code = dto.code.trim().toUpperCase();
    const existingCode = await this.prisma.branch.findUnique({
      where: { organizationId_code: { organizationId: orgId, code } },
    });
    if (existingCode) {
      throw new ConflictException(`Branch code "${code}" already exists in this organization.`);
    }

    const branch = await this.prisma.$transaction(async (tx) => {
      const created = await tx.branch.create({
        data: {
          organizationId: orgId,
          legalEntityId,
          directoryGymId: dto.directoryGymId ?? null,
          code,
          name: dto.name.trim(),
          address: dto.address?.trim() || null,
          locality: dto.locality?.trim() || null,
          city: dto.city?.trim() || null,
          stateCode: dto.stateCode?.trim() || null,
          pinCode: dto.pinCode?.trim() || null,
          phone: dto.phone?.trim() || null,
          timezone: dto.timezone?.trim() || 'Asia/Kolkata',
          maxCapacity: dto.maxCapacity ?? null,
        },
      });

      await tx.messagingChannelConfig.createMany({
        data: [
          {
            organizationId: orgId,
            branchId: created.id,
            channelType: MessagingChannelType.WHATSAPP_OPENWA,
            providerMode: MessagingProviderMode.MOCK,
            engine: MessagingEngineType.WWJS,
            liveEnabled: false,
            messagingPaused: true,
            status: MessagingProviderStatus.DISABLED_PHASE1,
            sessionAlias: `org-${orgId.slice(-6)}-${created.code.toLowerCase()}`,
          },
          {
            organizationId: orgId,
            branchId: created.id,
            channelType: MessagingChannelType.INSTAGRAM_META,
            providerMode: MessagingProviderMode.MOCK,
            engine: MessagingEngineType.MOCK,
            liveEnabled: false,
            messagingPaused: true,
            status: MessagingProviderStatus.DISABLED_PHASE1,
          },
        ],
      });

      return created;
    });

    await this.audit.record({
      organizationId: orgId,
      branchId: branch.id,
      actorUserId,
      action: 'BRANCH_CREATE',
      resourceType: 'Branch',
      resourceId: branch.id,
      metadata: { code: branch.code, name: branch.name },
    });

    return branch;
  }

  async updateBranch(
    orgId: string,
    branchId: string,
    actorUserId: string,
    dto: UpdateBranchDto,
  ) {
    const existing = await this.prisma.branch.findFirst({
      where: { id: branchId, organizationId: orgId },
    });
    if (!existing) throw new NotFoundException('Branch not found.');

    const updated = await this.prisma.branch.update({
      where: { id: branchId },
      data: {
        ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
        ...(dto.address !== undefined ? { address: dto.address.trim() } : {}),
        ...(dto.locality !== undefined ? { locality: dto.locality.trim() } : {}),
        ...(dto.city !== undefined ? { city: dto.city.trim() } : {}),
        ...(dto.stateCode !== undefined ? { stateCode: dto.stateCode.trim() } : {}),
        ...(dto.pinCode !== undefined ? { pinCode: dto.pinCode.trim() } : {}),
        ...(dto.phone !== undefined ? { phone: dto.phone.trim() } : {}),
        ...(dto.status !== undefined ? { status: dto.status } : {}),
        ...(dto.maxCapacity !== undefined ? { maxCapacity: dto.maxCapacity } : {}),
      },
    });

    await this.audit.record({
      organizationId: orgId,
      branchId: updated.id,
      actorUserId,
      action: 'BRANCH_UPDATE',
      resourceType: 'Branch',
      resourceId: updated.id,
      metadata: { updatedFields: Object.keys(dto) },
    });

    return updated;
  }

  async listMemberships(orgId: string) {
    return this.prisma.orgMembership.findMany({
      where: { organizationId: orgId, isActive: true, revokedAt: null },
      include: {
        user: { select: { id: true, name: true, email: true, role: true } },
        branchScopes: {
          include: { branch: { select: { id: true, code: true, name: true } } },
        },
      },
      orderBy: [{ role: 'asc' }, { createdAt: 'asc' }],
    });
  }

  async assignMembership(
    orgId: string,
    actorUserId: string,
    dto: AssignRoleMembershipDto,
  ) {
    if (!dto.userId && !dto.email) {
      throw new BadRequestException('Either userId or email is required.');
    }

    const targetUser = dto.userId
      ? await this.prisma.user.findUnique({ where: { id: dto.userId } })
      : await this.prisma.user.findUnique({
          where: { email: dto.email!.toLowerCase().trim() },
        });
    if (!targetUser) {
      throw new NotFoundException('Target user account not found.');
    }

    // Prevent self-modification via role-assign endpoint unless an OWNER is updating branch scopes cleanly
    if (targetUser.id === actorUserId && dto.role === OrgRoleKey.OWNER) {
      throw new ForbiddenException('Cannot self-assign or modify own OWNER role.');
    }

    const scopeMode =
      dto.scopeMode ??
      (dto.role === OrgRoleKey.OWNER
        ? BranchScopeMode.ALL_BRANCHES
        : BranchScopeMode.SELECTED_BRANCHES);

    const branchIds = Array.from(new Set(dto.branchIds ?? []));
    if (scopeMode === BranchScopeMode.SELECTED_BRANCHES) {
      if (branchIds.length === 0) {
        throw new BadRequestException(
          'At least one branchId is required when scopeMode is SELECTED_BRANCHES.',
        );
      }
      const validBranches = await this.prisma.branch.findMany({
        where: { organizationId: orgId, id: { in: branchIds } },
        select: { id: true },
      });
      if (validBranches.length !== branchIds.length) {
        throw new BadRequestException(
          'One or more branchIds do not belong to this organization.',
        );
      }
    }

    const saved = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.orgMembership.findUnique({
        where: {
          organizationId_userId_role: {
            organizationId: orgId,
            userId: targetUser.id,
            role: dto.role,
          },
        },
      });

      const membership = existing
        ? await tx.orgMembership.update({
            where: { id: existing.id },
            data: {
              scopeMode,
              isActive: true,
              revokedAt: null,
              assignedByUserId: actorUserId,
            },
          })
        : await tx.orgMembership.create({
            data: {
              organizationId: orgId,
              userId: targetUser.id,
              role: dto.role,
              scopeMode,
              assignedByUserId: actorUserId,
            },
          });

      await tx.orgMembershipBranchScope.deleteMany({
        where: { membershipId: membership.id },
      });

      if (scopeMode === BranchScopeMode.SELECTED_BRANCHES && branchIds.length > 0) {
        await tx.orgMembershipBranchScope.createMany({
          data: branchIds.map((branchId) => ({
            membershipId: membership.id,
            branchId,
          })),
        });
      }

      return tx.orgMembership.findUnique({
        where: { id: membership.id },
        include: {
          user: { select: { id: true, name: true, email: true, role: true } },
          branchScopes: {
            include: { branch: { select: { id: true, code: true, name: true } } },
          },
        },
      });
    });

    await this.audit.record({
      organizationId: orgId,
      actorUserId,
      action: 'ROLE_ASSIGN',
      resourceType: 'OrgMembership',
      resourceId: saved?.id ?? null,
      metadata: {
        targetUserId: targetUser.id,
        role: dto.role,
        scopeMode,
        branchIds,
      },
    });

    return saved;
  }

  async revokeMembership(
    orgId: string,
    membershipId: string,
    actorUserId: string,
  ) {
    const target = await this.prisma.orgMembership.findFirst({
      where: { id: membershipId, organizationId: orgId, isActive: true },
    });
    if (!target) {
      throw new NotFoundException('Active role assignment not found.');
    }

    if (target.role === OrgRoleKey.OWNER) {
      const ownerCount = await this.prisma.orgMembership.count({
        where: {
          organizationId: orgId,
          role: OrgRoleKey.OWNER,
          isActive: true,
          revokedAt: null,
        },
      });
      if (ownerCount <= 1) {
        throw new ConflictException(
          'Cannot revoke the last remaining OWNER of the organization.',
        );
      }
    }

    const updated = await this.prisma.orgMembership.update({
      where: { id: membershipId },
      data: { isActive: false, revokedAt: new Date() },
    });

    await this.audit.record({
      organizationId: orgId,
      actorUserId,
      action: 'ROLE_REVOKE',
      resourceType: 'OrgMembership',
      resourceId: membershipId,
      metadata: { revokedUserId: target.userId, revokedRole: target.role },
    });

    return updated;
  }
}
