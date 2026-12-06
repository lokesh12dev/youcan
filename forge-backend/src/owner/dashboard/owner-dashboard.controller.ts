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
import { AccountingReportsService } from '../accounting/accounting-reports.service';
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
    private readonly accountingReports: AccountingReportsService,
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
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    return this.buildOverviewPayload({
      organizationId: ctx.organizationId,
      branchId: branchId?.trim() || undefined,
      from: from?.trim() || undefined,
      to: to?.trim() || undefined,
      roles: ctx.roles,
      permissions: ctx.permissions,
      hasAllBranchAccess: ctx.hasAllBranchAccess,
      allowedBranchIds: ctx.hasAllBranchAccess ? null : ctx.allowedBranchIds,
    });
  }

  private async buildOverviewPayload(params: {
    organizationId: string;
    branchId?: string;
    from?: string;
    to?: string;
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

    // Honest KPI slots: populate Phase 2 accounting metrics strictly when posted GL entries exist!
    const defaultEntity = org.legalEntities[0];
    let liveSummary: Awaited<ReturnType<AccountingReportsService['getOverviewSummary']>> | null =
      null;
    let liveBs: Awaited<ReturnType<AccountingReportsService['getBalanceSheet']>> | null = null;
    if (defaultEntity && params.permissions.includes('ACCOUNTING_READ')) {
      const postedCount = await this.prisma.journalEntry.count({
        where: { legalEntityId: defaultEntity.id, status: 'POSTED' },
      });
      if (postedCount > 0) {
        [liveSummary, liveBs] = await Promise.all([
          this.accountingReports.getOverviewSummary(
            org.id,
            defaultEntity.id,
            params.branchId,
            params.from,
            params.to,
          ),
          this.accountingReports.getBalanceSheet(org.id, defaultEntity.id),
        ]);
      }
    }

    const nowUtc = new Date();
    const todayUtc = new Date(
      Date.UTC(nowUtc.getUTCFullYear(), nowUtc.getUTCMonth(), nowUtc.getUTCDate()),
    );
    const defaultStartUtc = new Date(
      Date.UTC(nowUtc.getUTCFullYear(), nowUtc.getUTCMonth(), 1),
    );
    const parsedFrom = params.from && /^\d{4}-\d{2}-\d{2}$/.test(params.from)
      ? new Date(`${params.from}T00:00:00.000Z`)
      : defaultStartUtc;
    const parsedTo = params.to && /^\d{4}-\d{2}-\d{2}$/.test(params.to)
      ? new Date(`${params.to}T23:59:59.999Z`)
      : new Date(todayUtc.getTime() + 86400000 - 1);
    const windowFromIso = parsedFrom.toISOString().slice(0, 10);
    const windowToIso = parsedTo.toISOString().slice(0, 10);

    const acctRowVal = (code: string): string | null => {
      if (!liveBs) return null;
      const all = [...liveBs.assets.rows, ...liveBs.liabilities.rows];
      return all.find((r) => r.code === code)?.balance.amountDecimal ?? '0.00';
    };

    const monthStartUtc = parsedFrom;
    const windowEndUtc = parsedTo;
    const in14DaysUtc = new Date(todayUtc.getTime() + 14 * 86400000);
    const branchIdListFilter =
      params.branchId
        ? params.branchId
        : params.allowedBranchIds !== null
          ? { in: params.allowedBranchIds }
          : undefined;

    const tomorrowUtc = new Date(todayUtc.getTime() + 86400000);
    const staleFloorCutoff = new Date(nowUtc.getTime() - 120 * 60000);

    const [
      customerCount,
      activeContractsCount,
      frozenContractsCount,
      newMembersMonthCount,
      expiringContractsCount,
      overdueInvoicesCount,
      overduePayablesCount,
      pendingExpensesCount,
      dueRecognitionsCount,
      todayCheckinsCount,
      liveFloorCount,
      todayPtCount,
      pendingFreezeReqsCount,
      crmOpenLeadsCount,
      crmPendingTasksCount,
      crmOverdueTasksCount,
      crmTrialsTodayCount,
      crmReviewQueueCount,
      commUnreadAgg,
      commUnknownJobsCount,
      inventorySkusCount,
      lowStockCount,
      payrollPendingAgg,
      windowPayments,
      windowExpenses,
      leadFunnelGroups,
      branchActiveContracts,
    ] = await Promise.all([
      this.prisma.customer.count({
        where: {
          organizationId: org.id,
          ...(branchIdListFilter ? { homeBranchId: branchIdListFilter } : {}),
        },
      }),
      this.prisma.membershipContract.count({
        where: {
          organizationId: org.id,
          status: 'ACTIVE',
          ...(branchIdListFilter ? { branchId: branchIdListFilter } : {}),
        },
      }),
      this.prisma.membershipContract.count({
        where: {
          organizationId: org.id,
          status: 'FROZEN',
          ...(branchIdListFilter ? { branchId: branchIdListFilter } : {}),
        },
      }),
      this.prisma.customer.count({
        where: {
          organizationId: org.id,
          joiningDate: { gte: monthStartUtc, lte: windowEndUtc },
          ...(branchIdListFilter ? { homeBranchId: branchIdListFilter } : {}),
        },
      }),
      this.prisma.membershipContract.count({
        where: {
          organizationId: org.id,
          status: 'ACTIVE',
          endDate: { gte: todayUtc, lte: in14DaysUtc },
          ...(branchIdListFilter ? { branchId: branchIdListFilter } : {}),
        },
      }),
      this.prisma.invoice.count({
        where: {
          organizationId: org.id,
          status: 'POSTED',
          outstandingPaise: { gt: 0n },
          dueDate: { lt: todayUtc },
          ...(branchIdListFilter ? { branchId: branchIdListFilter } : {}),
        },
      }),
      this.prisma.payableDocument.count({
        where: {
          organizationId: org.id,
          status: { in: ['UNPAID', 'PARTIAL'] },
          outstandingPaise: { gt: 0n },
          dueDate: { lt: todayUtc },
          ...(branchIdListFilter ? { branchId: branchIdListFilter } : {}),
        },
      }),
      this.prisma.expense.count({
        where: {
          organizationId: org.id,
          status: { in: ['DRAFT', 'SUBMITTED'] },
          ...(branchIdListFilter ? { branchId: branchIdListFilter } : {}),
        },
      }),
      this.prisma.revenueRecognitionInstallment.count({
        where: {
          status: 'PENDING',
          recognitionDate: { lte: todayUtc },
          schedule: {
            organizationId: org.id,
            status: 'ACTIVE',
          },
        },
      }),
      this.prisma.memberAttendanceCheckin.count({
        where: {
          organizationId: org.id,
          accessDecision: { in: ['ALLOWED', 'OVERRIDE_ALLOWED'] },
          checkinAt: { gte: todayUtc, lt: tomorrowUtc },
          ...(branchIdListFilter ? { branchId: branchIdListFilter } : {}),
        },
      }),
      this.prisma.memberAttendanceCheckin.count({
        where: {
          organizationId: org.id,
          status: 'ACTIVE_SESSION',
          accessDecision: { in: ['ALLOWED', 'OVERRIDE_ALLOWED'] },
          checkinAt: { gte: staleFloorCutoff },
          ...(branchIdListFilter ? { branchId: branchIdListFilter } : {}),
        },
      }),
      this.prisma.trainingAppointment.count({
        where: {
          organizationId: org.id,
          status: { in: ['SCHEDULED', 'CHECKED_IN', 'COMPLETED'] },
          scheduledStartAt: { gte: todayUtc, lt: tomorrowUtc },
          ...(branchIdListFilter ? { branchId: branchIdListFilter } : {}),
        },
      }),
      this.prisma.membershipFreeze.count({
        where: {
          organizationId: org.id,
          status: 'REQUESTED',
        },
      }),
      this.prisma.crmLeadRecord.count({
        where: {
          organizationId: org.id,
          status: { in: ['OPEN', 'QUALIFIED'] },
          ...(branchIdListFilter ? { branchId: branchIdListFilter } : {}),
        },
      }),
      this.prisma.crmFollowUpTask.count({
        where: {
          organizationId: org.id,
          status: { in: ['OPEN', 'IN_PROGRESS', 'WAITING'] },
          ...(branchIdListFilter ? { branchId: branchIdListFilter } : {}),
        },
      }),
      this.prisma.crmFollowUpTask.count({
        where: {
          organizationId: org.id,
          status: { in: ['OPEN', 'IN_PROGRESS', 'WAITING'] },
          dueAt: { lt: nowUtc },
          ...(branchIdListFilter ? { branchId: branchIdListFilter } : {}),
        },
      }),
      this.prisma.crmTrialBooking.count({
        where: {
          organizationId: org.id,
          status: { in: ['REQUESTED', 'CONFIRMED', 'RESCHEDULED'] },
          scheduledStartAt: { gte: todayUtc, lt: tomorrowUtc },
          ...(branchIdListFilter ? { branchId: branchIdListFilter } : {}),
        },
      }),
      this.prisma.crmClassificationResult.count({
        where: {
          organizationId: org.id,
          reviewRequired: true,
        },
      }),
      this.prisma.businessConversation.aggregate({
        _sum: { unreadCount: true },
        where: {
          organizationId: org.id,
          status: { not: 'ARCHIVED' },
          ...(branchIdListFilter ? { branchId: branchIdListFilter } : {}),
        },
      }),
      this.prisma.outboundMessageJob.count({
        where: {
          organizationId: org.id,
          status: 'UNKNOWN_REVIEW',
          ...(branchIdListFilter ? { branchId: branchIdListFilter } : {}),
        },
      }),
      this.prisma.inventoryProduct.count({
        where: { organizationId: org.id },
      }),
      this.prisma.warehouseStock.count({
        where: {
          quantityMilli: { lte: 5000n },
          product: { organizationId: org.id },
        },
      }),
      this.prisma.payrollRun.aggregate({
        _sum: { netMinor: true },
        _count: true,
        where: {
          organizationId: org.id,
          status: 'DRAFT',
          ...(branchIdListFilter ? { branchId: branchIdListFilter } : {}),
        },
      }),
      this.prisma.payment.findMany({
        where: {
          organizationId: org.id,
          status: 'POSTED',
          paymentDate: { gte: monthStartUtc, lte: windowEndUtc },
          ...(branchIdListFilter ? { branchId: branchIdListFilter } : {}),
        },
        select: { paymentDate: true, amountPaise: true },
      }),
      this.prisma.expense.findMany({
        where: {
          organizationId: org.id,
          status: 'POSTED',
          expenseDate: { gte: monthStartUtc, lte: windowEndUtc },
          ...(branchIdListFilter ? { branchId: branchIdListFilter } : {}),
        },
        select: { expenseDate: true, totalAmountPaise: true },
      }),
      this.prisma.crmLeadRecord.groupBy({
        by: ['status'],
        where: {
          organizationId: org.id,
          ...(branchIdListFilter ? { branchId: branchIdListFilter } : {}),
        },
        _count: true,
      }),
      this.prisma.membershipContract.groupBy({
        by: ['branchId'],
        where: {
          organizationId: org.id,
          status: 'ACTIVE',
          ...(branchIdListFilter ? { branchId: branchIdListFilter } : {}),
        },
        _count: true,
      }),
    ]);
    const unreadInboxMessagesCount = Number(commUnreadAgg._sum.unreadCount ?? 0);
    const hasPhase3Members = customerCount > 0 || activeContractsCount > 0;
    const upcomingPayrollRunsCount = Number(payrollPendingAgg._count ?? 0);
    const upcomingPayrollMinor = (
      Number(payrollPendingAgg._sum?.netMinor ?? 0n) / 100
    ).toFixed(2);

    const dailyCashMap = new Map<string, { label: string; inflows: number; outflows: number }>();
    for (const p of windowPayments) {
      const k = p.paymentDate.toISOString().slice(0, 10);
      const cur = dailyCashMap.get(k) ?? { label: k, inflows: 0, outflows: 0 };
      cur.inflows += Number(p.amountPaise) / 100;
      dailyCashMap.set(k, cur);
    }
    for (const e of windowExpenses) {
      const k = e.expenseDate.toISOString().slice(0, 10);
      const cur = dailyCashMap.get(k) ?? { label: k, inflows: 0, outflows: 0 };
      cur.outflows += Number(e.totalAmountPaise) / 100;
      dailyCashMap.set(k, cur);
    }
    const cashflowBars = Array.from(dailyCashMap.values())
      .sort((a, b) => a.label.localeCompare(b.label))
      .slice(-10);

    const leadFunnel = leadFunnelGroups.map((g) => ({
      stage: g.status,
      count: g._count,
    }));

    const branchCountMap = new Map(branchActiveContracts.map((b) => [b.branchId, b._count]));
    const branchBreakdown = branches.map((b) => ({
      branchId: b.id,
      code: b.code,
      name: b.name,
      activeContracts: branchCountMap.get(b.id) ?? 0,
      capacity: b.maxCapacity ?? 0,
    }));

    const kpiSlots: OverviewMetricSlot[] = [
      {
        key: 'cash_available',
        label: 'Cash Available',
        category: 'FINANCE',
        status: liveBs ? 'LIVE' : 'UNCONFIGURED',
        scheduledPhase: 2,
        value: liveBs ? acctRowVal('1010') : null,
        currency: org.baseCurrency,
        note: liveBs
          ? 'Live posted 1010 Cash in Hand balance from PostgreSQL GL.'
          : 'Requires Phase 2 Double-Entry Accounting & Cash Register setup.',
      },
      {
        key: 'bank_balance',
        label: 'Bank Balance',
        category: 'FINANCE',
        status: liveBs ? 'LIVE' : 'UNCONFIGURED',
        scheduledPhase: 2,
        value: liveBs ? acctRowVal('1020') : null,
        currency: org.baseCurrency,
        note: liveBs
          ? 'Live posted 1020 Operating Bank balance (see Banking for all sub-accounts).'
          : 'Requires Phase 2 Bank Account & Statement Reconciliation.',
      },
      {
        key: 'monthly_revenue',
        label: 'Monthly Revenue',
        category: 'FINANCE',
        status: liveSummary ? 'LIVE' : 'UNCONFIGURED',
        scheduledPhase: 2,
        value: liveSummary ? liveSummary.simpleCards.periodRevenue.amountDecimal : null,
        currency: org.baseCurrency,
        note: liveSummary
          ? `Earned 4xxx revenue for ${liveSummary.dateRange.from} to ${liveSummary.dateRange.to}.`
          : 'Requires Phase 2 Earned Ledger & Phase 3 Accrual Schedules.',
      },
      {
        key: 'monthly_expenses',
        label: 'Monthly Expenses',
        category: 'FINANCE',
        status: liveSummary ? 'LIVE' : 'UNCONFIGURED',
        scheduledPhase: 2,
        value: liveSummary ? liveSummary.simpleCards.periodExpenses.amountDecimal : null,
        currency: org.baseCurrency,
        note: liveSummary
          ? `Posted 6xxx expenses for ${liveSummary.dateRange.from} to ${liveSummary.dateRange.to}.`
          : 'Requires Phase 2 Expense Journals & Vendor Bills.',
      },
      {
        key: 'net_profit',
        label: 'Net Profit',
        category: 'FINANCE',
        status: liveSummary ? 'LIVE' : 'UNCONFIGURED',
        scheduledPhase: 2,
        value: liveSummary ? liveSummary.simpleCards.netProfit.amountDecimal : null,
        currency: org.baseCurrency,
        note: 'Derived strictly from posted 4xxx Revenue minus 5xxx/6xxx GL.',
      },
      {
        key: 'outstanding_receivables',
        label: 'Outstanding Receivables',
        category: 'FINANCE',
        status: liveSummary ? 'LIVE' : 'UNCONFIGURED',
        scheduledPhase: 3,
        value: liveSummary
          ? liveSummary.simpleCards.accountsReceivable.amountDecimal
          : null,
        currency: org.baseCurrency,
        note: liveSummary
          ? 'Live 1100 Accounts Receivable reconciled with Debt Center & Open Member Invoices.'
          : 'Requires Phase 3 Member Invoices & Debt Center.',
      },
      {
        key: 'outstanding_payables',
        label: 'Outstanding Payables',
        category: 'FINANCE',
        status: liveSummary ? 'LIVE' : 'UNCONFIGURED',
        scheduledPhase: 3,
        value: liveSummary ? liveSummary.simpleCards.accountsPayable.amountDecimal : null,
        currency: org.baseCurrency,
        note: liveSummary
          ? 'Live 2010 Accounts Payable reconciled with Unpaid Expenses & Vendor Bills.'
          : 'Requires Phase 3 Unpaid Expenses / Vendor Payables.',
      },
      {
        key: 'active_members',
        label: 'Active Members',
        category: 'MEMBERS',
        status: hasPhase3Members ? 'LIVE' : 'UNCONFIGURED',
        scheduledPhase: 3,
        value: hasPhase3Members ? String(activeContractsCount) : null,
        note: hasPhase3Members
          ? `${customerCount} client profiles registered; ${activeContractsCount} active membership contracts.`
          : 'Create Member Profiles & Membership Contracts under Members.',
      },
      {
        key: 'new_members',
        label: 'New Members',
        category: 'MEMBERS',
        status: hasPhase3Members ? 'LIVE' : 'UNCONFIGURED',
        scheduledPhase: 3,
        value: hasPhase3Members ? String(newMembersMonthCount) : null,
        note: hasPhase3Members
          ? 'New clients registered since the start of the current month.'
          : 'Requires Phase 3 Client Registration.',
      },
      {
        key: 'memberships_expiring',
        label: 'Memberships Expiring',
        category: 'MEMBERS',
        status: hasPhase3Members ? 'LIVE' : 'UNCONFIGURED',
        scheduledPhase: 4,
        value: hasPhase3Members ? String(expiringContractsCount) : null,
        note: hasPhase3Members
          ? `${expiringContractsCount} expiring in 14d; ${frozenContractsCount} currently frozen.`
          : 'Requires Membership Contracts.',
      },
      {
        key: 'daily_checkins',
        label: 'Today Check-Ins',
        category: 'OPERATIONS',
        status: 'LIVE',
        scheduledPhase: 4,
        value: String(todayCheckinsCount),
        note: `${liveFloorCount} estimated on floor right now (non-stale active sessions).`,
      },
      {
        key: 'pt_sessions_today',
        label: 'PT Sessions Today',
        category: 'OPERATIONS',
        status: 'LIVE',
        scheduledPhase: 4,
        value: String(todayPtCount),
        note: 'Scheduled, checked-in, or completed PT sessions for today.',
      },
      {
        key: 'new_leads',
        label: 'Open Leads',
        category: 'CRM',
        status: 'LIVE',
        scheduledPhase: 5,
        value: String(crmOpenLeadsCount),
        note: `${crmOpenLeadsCount} open/qualified pipeline enquiries (${crmTrialsTodayCount} trials scheduled today).`,
      },
      {
        key: 'pending_follow_ups',
        label: 'Pending Follow-Ups',
        category: 'CRM',
        status: 'LIVE',
        scheduledPhase: 5,
        value: String(crmPendingTasksCount),
        note: `${crmOverdueTasksCount} overdue SLA follow-up task(s); ${crmReviewQueueCount} enquiry classification review(s).`,
      },
      {
        key: 'unread_inbox_messages',
        label: 'Unread Inbox Messages',
        category: 'CRM',
        status: 'LIVE',
        scheduledPhase: 6,
        value: String(unreadInboxMessagesCount),
        note: `${unreadInboxMessagesCount} unread Business Inbox message(s); ${commUnknownJobsCount} unknown delivery reconciliation(s).`,
      },
      {
        key: 'low_inventory',
        label: 'Inventory & Low Stock',
        category: 'OPERATIONS',
        status: 'LIVE',
        scheduledPhase: 8,
        value: String(lowStockCount),
        note: `${inventorySkusCount} catalog SKU(s) tracked across branches (${lowStockCount} at or below 5 units).`,
      },
      {
        key: 'upcoming_payroll',
        label: 'Payroll Runs',
        category: 'HRMS',
        status: 'LIVE',
        scheduledPhase: 9,
        value: upcomingPayrollMinor,
        currency: org.baseCurrency,
        note: `${upcomingPayrollRunsCount} open/approved payroll run(s) ready in HR & Payroll.`,
      },
    ];

    const todaysActions: Array<{
      id: string;
      title: string;
      detail: string;
      severity: 'INFO' | 'ACTION';
      targetRoute: string;
    }> = [];

    if (crmOverdueTasksCount > 0) {
      todaysActions.push({
        id: 'crm-overdue-followups',
        title: `${crmOverdueTasksCount} Overdue CRM Follow-Up Task${crmOverdueTasksCount === 1 ? '' : 's'}`,
        detail: 'Complete overdue lead callbacks or review SLA escalations in CRM -> Follow-Ups.',
        severity: 'ACTION',
        targetRoute: '/owner/crm',
      });
    }
    if (crmReviewQueueCount > 0) {
      todaysActions.push({
        id: 'crm-classification-review',
        title: `${crmReviewQueueCount} Ambiguous Enquiry Classification${crmReviewQueueCount === 1 ? '' : 's'}`,
        detail: 'Verify deterministic intent labels under CRM -> Inbound & Classifier.',
        severity: 'ACTION',
        targetRoute: '/owner/crm',
      });
    }
    if (pendingFreezeReqsCount > 0) {
      todaysActions.push({
        id: 'pending-freeze-requests',
        title: `${pendingFreezeReqsCount} Pending Member Freeze Request${pendingFreezeReqsCount === 1 ? '' : 's'}`,
        detail: 'Approve or review member-requested freeze windows under Memberships.',
        severity: 'ACTION',
        targetRoute: '/owner/members',
      });
    }
    if (overdueInvoicesCount > 0) {
      todaysActions.push({
        id: 'overdue-receivables',
        title: `${overdueInvoicesCount} Overdue Member Invoice${overdueInvoicesCount === 1 ? '' : 's'}`,
        detail: 'Review AR aging buckets, log payment commitments, or record collections.',
        severity: 'ACTION',
        targetRoute: '/owner/debt',
      });
    }
    if (overduePayablesCount > 0) {
      todaysActions.push({
        id: 'overdue-payables',
        title: `${overduePayablesCount} Overdue Vendor Payable${overduePayablesCount === 1 ? '' : 's'}`,
        detail: 'Settle pending landlord/vendor payables to avoid late penalties.',
        severity: 'ACTION',
        targetRoute: '/owner/debt',
      });
    }
    if (dueRecognitionsCount > 0) {
      todaysActions.push({
        id: 'due-rev-rec',
        title: `${dueRecognitionsCount} Deferred Revenue Installment${dueRecognitionsCount === 1 ? '' : 's'} Due`,
        detail: 'Release earned membership revenue from Unearned Revenue (2110) into P&L.',
        severity: 'ACTION',
        targetRoute: '/owner/sales',
      });
    }
    if (pendingExpensesCount > 0) {
      todaysActions.push({
        id: 'pending-expenses',
        title: `${pendingExpensesCount} Draft / Pending Expense${pendingExpensesCount === 1 ? '' : 's'}`,
        detail: 'Review and approve expense entries to post them into the accounting ledger.',
        severity: 'ACTION',
        targetRoute: '/owner/expenses',
      });
    }

    if (!org.taxRegistrationNumber && org.legalEntities.every((e) => !e.taxRegistered)) {
      todaysActions.push({
        id: 'setup-legal-tax',
        title: 'Confirm Legal Entity & Tax Configuration',
        detail: 'Verify GST registration status and fiscal start month before filing.',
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
    if (commUnknownJobsCount > 0) {
      todaysActions.push({
        id: 'comm-unknown-delivery-review',
        title: `${commUnknownJobsCount} Unknown Delivery Outcome${commUnknownJobsCount === 1 ? '' : 's'} Needs Manual Review`,
        detail: 'Check Business Inbox -> Queue & Deliveries before resending to prevent duplicate messages.',
        severity: 'ACTION',
        targetRoute: '/owner/inbox',
      });
    }
    const openwaLiveEnabled = process.env.ENABLE_OPENWA_LIVE === 'true';
    todaysActions.push({
      id: 'phase1-boundary-check',
      title: openwaLiveEnabled
        ? 'OpenWA Live Transport Enabled'
        : 'Live External WhatsApp Delivery Safely Paused (Mock/Review Active)',
      detail: `${messagingConfigs.length} branch channel configs present; Business Inbox & E-Billing PDFs run safely.`,
      severity: 'INFO',
      targetRoute: '/owner/inbox',
    });

    return {
      phase: 6,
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
      dateRange: { from: windowFromIso, to: windowToIso },
      charts: {
        cashflowBars,
        leadFunnel,
        branchBreakdown,
      },
    };
  }
}
