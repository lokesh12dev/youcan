import {
  Controller,
  ForbiddenException,
  Get,
  Query,
  UseGuards,
} from '@nestjs/common';
import { BranchStatus } from '@prisma/client';
import {
  AuthenticatedUser,
  CurrentUser,
  OwnerConsoleOnly,
  Phase2Only,
} from '../../auth/decorators';
import { PrismaService } from '../../prisma/prisma.service';
import { OwnerAccessService } from '../rbac/owner-access.service';
import {
  BranchScopeFrom,
  OrgScopeFrom,
  OwnerContext,
  OwnerResolvedContext,
  RequireOwnerPermissions,
} from '../rbac/owner-rbac.decorator';
import { OwnerRbacGuard } from '../rbac/owner-rbac.guard';

export interface OverviewMetricSlot {
  key: string;
  label: string;
  category: 'FINANCE' | 'MEMBERS' | 'CRM' | 'OPERATIONS' | 'HRMS';
  status: 'LIVE' | 'UNCONFIGURED';
  scheduledPhase: number;
  value?: number | string | null;
  currency?: string;
  note: string;
}

@Phase2Only()
@OwnerConsoleOnly()
@Controller('owner')
export class OwnerDashboardController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly accessService: OwnerAccessService,
  ) {}

  @Get('context')
  async getContext(@CurrentUser() user: AuthenticatedUser) {
    const workspaces = await this.accessService.getUserWorkspaceContext(user.userId);
    return {
      userId: user.userId,
      userName: user.name,
      userRole: user.role,
      hasOwnerAccess: workspaces.length > 0,
      workspaces,
    };
  }

  @Get('overview')
  async defaultOverview(@CurrentUser() user: AuthenticatedUser) {
    const workspaces = await this.accessService.getUserWorkspaceContext(user.userId);
    const eligible = workspaces.find((w) => w.permissions.includes('DASHBOARD_READ'));
    if (!eligible) {
      throw new ForbiddenException(
        'No active owner dashboard workspace membership found for this account.',
      );
    }

    const allowedBranchIds = eligible.hasAllBranchAccess
      ? null
      : eligible.branches.map((b) => b.id);

    return this.buildOverviewPayload({
      organizationId: eligible.organization.id,
      roles: eligible.roles,
      permissions: eligible.permissions,
      hasAllBranchAccess: eligible.hasAllBranchAccess,
      allowedBranchIds,
    });
  }

  @UseGuards(OwnerRbacGuard)
  @Get('organizations/:orgId/overview')
  @OrgScopeFrom('params', 'orgId')
  @BranchScopeFrom('query', 'branchId', true)
  @RequireOwnerPermissions('DASHBOARD_READ')
  async orgOverview(
    @OwnerContext() ctx: OwnerResolvedContext,
    @Query('branchId') branchId?: string,
  ) {
    return this.buildOverviewPayload({
      organizationId: ctx.organizationId,
      branchId: branchId?.trim() || undefined,
      roles: ctx.roles,
      permissions: ctx.permissions,
      hasAllBranchAccess: ctx.hasAllBranchAccess,
      allowedBranchIds: ctx.hasAllBranchAccess ? null : ctx.allowedBranchIds,
    });
  }

  private async buildOverviewPayload(params: {
    organizationId: string;
    branchId?: string;
    roles: string[];
    permissions: string[];
    hasAllBranchAccess: boolean;
    allowedBranchIds: string[] | null;
  }) {
    const org = await this.prisma.organization.findUnique({
      where: { id: params.organizationId },
      include: {
        legalEntities: { orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }] },
      },
    });
    if (!org) {
      throw new ForbiddenException('Organization not accessible.');
    }

    const branchWhere = {
      organizationId: params.organizationId,
      ...(params.branchId ? { id: params.branchId } : {}),
      ...(params.allowedBranchIds !== null
        ? { id: { in: params.allowedBranchIds } }
        : {}),
    };

    const [
      branches,
      activeBranchesCount,
      staffRolesCount,
      messagingConfigs,
      recentAuditCount,
      directoryBenchmarkCount,
    ] = await Promise.all([
      this.prisma.branch.findMany({
        where: branchWhere,
        orderBy: { createdAt: 'asc' },
      }),
      this.prisma.branch.count({
        where: { ...branchWhere, status: BranchStatus.ACTIVE },
      }),
      this.prisma.orgMembership.count({
        where: {
          organizationId: params.organizationId,
          isActive: true,
          revokedAt: null,
        },
      }),
      this.prisma.messagingChannelConfig.findMany({
        where: {
          organizationId: params.organizationId,
          ...(params.branchId ? { branchId: params.branchId } : {}),
        },
      }),
      this.prisma.ownerAuditLog.count({
        where: { organizationId: params.organizationId },
      }),
      this.prisma.gym.count(),
    ]);

    // Honest KPI slots: zero fabricated currency balances or fake members!
    const kpiSlots: OverviewMetricSlot[] = [
      {
        key: 'cash_available',
        label: 'Cash Available',
        category: 'FINANCE',
        status: 'UNCONFIGURED',
        scheduledPhase: 2,
        value: null,
        currency: org.baseCurrency,
        note: 'Requires Phase 2 Double-Entry Accounting & Cash Register setup.',
      },
      {
        key: 'bank_balance',
        label: 'Bank Balance',
        category: 'FINANCE',
        status: 'UNCONFIGURED',
        scheduledPhase: 2,
        value: null,
        currency: org.baseCurrency,
        note: 'Requires Phase 2 Bank Account & Statement Reconciliation.',
      },
      {
        key: 'monthly_revenue',
        label: 'Monthly Revenue',
        category: 'FINANCE',
        status: 'UNCONFIGURED',
        scheduledPhase: 2,
        value: null,
        currency: org.baseCurrency,
        note: 'Requires Phase 2 Earned Ledger & Phase 3 Accrual Schedules.',
      },
      {
        key: 'monthly_expenses',
        label: 'Monthly Expenses',
        category: 'FINANCE',
        status: 'UNCONFIGURED',
        scheduledPhase: 2,
        value: null,
        currency: org.baseCurrency,
        note: 'Requires Phase 2 Expense Journals & Vendor Bills.',
      },
      {
        key: 'net_profit',
        label: 'Net Profit',
        category: 'FINANCE',
        status: 'UNCONFIGURED',
        scheduledPhase: 2,
        value: null,
        currency: org.baseCurrency,
        note: 'Derived strictly from posted 4xxx Revenue minus 5xxx/6xxx GL.',
      },
      {
        key: 'outstanding_receivables',
        label: 'Outstanding Receivables',
        category: 'FINANCE',
        status: 'UNCONFIGURED',
        scheduledPhase: 3,
        value: null,
        currency: org.baseCurrency,
        note: 'Requires Phase 3 Member Invoices & Debt Center.',
      },
      {
        key: 'outstanding_payables',
        label: 'Outstanding Payables',
        category: 'FINANCE',
        status: 'UNCONFIGURED',
        scheduledPhase: 4,
        value: null,
        currency: org.baseCurrency,
        note: 'Requires Phase 4 Vendor Purchase Bills & AP Ledger.',
      },
      {
        key: 'active_members',
        label: 'Active Members',
        category: 'MEMBERS',
        status: 'UNCONFIGURED',
        scheduledPhase: 3,
        value: null,
        note: 'Requires Phase 3 Commercial Membership Subscriptions.',
      },
      {
        key: 'new_members',
        label: 'New Members',
        category: 'MEMBERS',
        status: 'UNCONFIGURED',
        scheduledPhase: 3,
        value: null,
        note: 'Requires Phase 3 Membership Lifecycle Activation.',
      },
      {
        key: 'memberships_expiring',
        label: 'Memberships Expiring',
        category: 'MEMBERS',
        status: 'UNCONFIGURED',
        scheduledPhase: 3,
        value: null,
        note: 'Requires Phase 3 Subscription Renewal Tracking.',
      },
      {
        key: 'new_leads',
        label: 'New Leads',
        category: 'CRM',
        status: 'UNCONFIGURED',
        scheduledPhase: 5,
        value: null,
        note: 'Requires Phase 5 Multi-Branch CRM Pipeline.',
      },
      {
        key: 'pending_follow_ups',
        label: 'Pending Follow-Ups',
        category: 'CRM',
        status: 'UNCONFIGURED',
        scheduledPhase: 5,
        value: null,
        note: 'Requires Phase 5 Lead SLA & Follow-Up Scheduler.',
      },
      {
        key: 'low_inventory',
        label: 'Low Inventory SKUs',
        category: 'OPERATIONS',
        status: 'UNCONFIGURED',
        scheduledPhase: 4,
        value: null,
        note: 'Requires Phase 4 Retail Warehouse & Stock Ledger.',
      },
      {
        key: 'upcoming_payroll',
        label: 'Upcoming Payroll',
        category: 'HRMS',
        status: 'UNCONFIGURED',
        scheduledPhase: 7,
        value: null,
        currency: org.baseCurrency,
        note: 'Requires Phase 7 HRMS Attendance & Salary Runs.',
      },
    ];

    const todaysActions: Array<{
      id: string;
      title: string;
      detail: string;
      severity: 'INFO' | 'ACTION';
      targetRoute: string;
    }> = [];

    if (!org.taxRegistrationNumber && org.legalEntities.every((e) => !e.taxRegistered)) {
      todaysActions.push({
        id: 'setup-legal-tax',
        title: 'Confirm Legal Entity & Tax Configuration',
        detail: 'Verify GST registration status and fiscal start month before Phase 2 ledger setup.',
        severity: 'INFO',
        targetRoute: '/owner/settings',
      });
    }
    if (staffRolesCount <= 1) {
      todaysActions.push({
        id: 'assign-branch-team',
        title: 'Assign Branch Manager or Accountant Roles',
        detail: 'Add team access under Settings -> Team & RBAC Roles.',
        severity: 'ACTION',
        targetRoute: '/owner/settings',
      });
    }
    todaysActions.push({
      id: 'phase1-boundary-check',
      title: 'OpenWA & Messaging Providers Safe-Paused (Phase 1)',
      detail: `${messagingConfigs.length} branch channel configs present with live outbound disabled until Phase 6.`,
      severity: 'INFO',
      targetRoute: '/owner/settings',
    });

    return {
      phase: 1,
      organization: {
        id: org.id,
        name: org.name,
        baseCurrency: org.baseCurrency,
        timezone: org.timezone,
        fiscalYearStartMonth: org.fiscalYearStartMonth,
      },
      branchScope: params.branchId ?? 'ALL_ALLOWED',
      actorRoles: params.roles,
      liveFoundationMetrics: {
        activeBranchesCount,
        totalVisibleBranchesCount: branches.length,
        legalEntitiesCount: org.legalEntities.length,
        staffRolesAssignedCount: staffRolesCount,
        auditEventsCount: recentAuditCount,
        directoryGymsBenchmarkCount: directoryBenchmarkCount,
      },
      branches: branches.map((b) => ({
        id: b.id,
        code: b.code,
        name: b.name,
        city: b.city,
        locality: b.locality,
        status: b.status,
        maxCapacity: b.maxCapacity,
      })),
      kpiSlots,
      todaysActions,
    };
  }
}
