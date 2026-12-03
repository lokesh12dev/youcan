import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { AccountingReportsService } from '../accounting/accounting-reports.service';
import { AccountingSetupService } from '../accounting/accounting-setup.service';
import { resolveEffectiveBranchFilter, toMoney } from '../finance/finance.helpers';
import { OwnerResolvedContext } from '../rbac/owner-rbac.decorator';

@Injectable()
export class CrmReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly setupService: AccountingSetupService,
    private readonly accountingReports: AccountingReportsService,
  ) {}

  async getSummaryReports(
    organizationId: string,
    query: { branchId?: string; pipelineId?: string },
    ownerCtx?: OwnerResolvedContext,
  ) {
    const org = await this.prisma.organization.findUniqueOrThrow({ where: { id: organizationId } });
    const { legalEntity } = await this.setupService.resolveEntity(organizationId);
    const effBranch = ownerCtx
      ? resolveEffectiveBranchFilter(ownerCtx, query.branchId, true)
      : query.branchId;

    const branchScopeWhere = effBranch
      ? { branchId: effBranch }
      : ownerCtx && !ownerCtx.hasAllBranchAccess
        ? { branchId: { in: ownerCtx.allowedBranchIds } }
        : {};

    const pipeline = query.pipelineId
      ? await this.prisma.crmPipeline.findFirst({
          where: { id: query.pipelineId, organizationId },
          include: { stages: { where: { isArchived: false }, orderBy: { displayOrder: 'asc' } } },
        })
      : await this.prisma.crmPipeline.findFirst({
          where: { organizationId, isDefault: true, isArchived: false },
          include: { stages: { where: { isArchived: false }, orderBy: { displayOrder: 'asc' } } },
        });

    const [
      allLeads,
      openDeals,
      conversions,
      lostReasons,
      trials,
      tasks,
      postedGlCount,
    ] = await Promise.all([
      this.prisma.crmLeadRecord.findMany({
        where: {
          organizationId,
          status: { notIn: ['ARCHIVED', 'MERGED'] },
          ...branchScopeWhere,
          ...(pipeline ? { pipelineId: pipeline.id } : {}),
        },
        select: {
          id: true,
          status: true,
          currentStageId: true,
          originalSource: true,
          estimatedValuePaise: true,
          assignedToUserId: true,
          lostReasonId: true,
          stageEnteredAt: true,
          assignedTo: { select: { id: true, name: true } },
        },
      }),
      this.prisma.crmDeal.findMany({
        where: {
          organizationId,
          status: 'OPEN',
          ...branchScopeWhere,
        },
        select: {
          id: true,
          estimatedValuePaise: true,
          probabilityPct: true,
        },
      }),
      this.prisma.crmLeadConversion.findMany({
        where: { organizationId },
        select: {
          id: true,
          originalSource: true,
          assignedEmployeeId: true,
          commercialAmountPaise: true,
          paymentStatus: true,
        },
      }),
      this.prisma.crmLostReason.findMany({
        where: { organizationId },
        select: { id: true, code: true, label: true },
      }),
      this.prisma.crmTrialBooking.findMany({
        where: { organizationId, ...branchScopeWhere },
        select: { id: true, status: true, leadId: true },
      }),
      this.prisma.crmFollowUpTask.findMany({
        where: { organizationId, ...branchScopeWhere },
        select: {
          id: true,
          status: true,
          dueAt: true,
          slaDueAt: true,
          slaBreachedAt: true,
          assignedToUserId: true,
        },
      }),
      this.prisma.journalEntry.count({
        where: { legalEntityId: legalEntity.id, status: 'POSTED' },
      }),
    ]);

    const cur = org.baseCurrency;
    const exp = org.currencyExponent;
    const nowMs = Date.now();

    // 1. Pipeline funnel
    const stageProbMap = new Map(pipeline?.stages.map((s) => [s.id, s]) ?? []);
    const funnel = (pipeline?.stages ?? []).map((st) => {
      const stageLeads = allLeads.filter((l) => l.currentStageId === st.id);
      const sumPaise = stageLeads.reduce((acc, l) => acc + l.estimatedValuePaise, 0n);
      const avgAgeHours = stageLeads.length
        ? Math.round(
            stageLeads.reduce((acc, l) => acc + (nowMs - l.stageEnteredAt.getTime()) / 3600000, 0) /
              stageLeads.length,
          )
        : 0;
      return {
        stageId: st.id,
        code: st.code,
        name: st.name,
        category: st.category,
        probabilityPct: st.probabilityPct,
        leadCount: stageLeads.length,
        avgStageAgeHours: avgAgeHours,
        estimatedPipelineValue: toMoney(sumPaise, cur, exp),
      };
    });

    // 2. Source Attribution
    const sourceMap = new Map<
      string,
      { leads: number; converted: number; commercialPaise: bigint }
    >();
    for (const l of allLeads) {
      const curRow = sourceMap.get(l.originalSource) ?? {
        leads: 0,
        converted: 0,
        commercialPaise: 0n,
      };
      curRow.leads += 1;
      if (l.status === 'CONVERTED') curRow.converted += 1;
      sourceMap.set(l.originalSource, curRow);
    }
    for (const c of conversions) {
      const curRow = sourceMap.get(c.originalSource) ?? {
        leads: 0,
        converted: 0,
        commercialPaise: 0n,
      };
      curRow.commercialPaise += c.commercialAmountPaise;
      sourceMap.set(c.originalSource, curRow);
    }
    const sourceAttribution = Array.from(sourceMap.entries()).map(([source, s]) => ({
      source,
      totalLeads: s.leads,
      convertedLeads: s.converted,
      conversionRatePct: s.leads > 0 ? Math.round((s.converted / s.leads) * 1000) / 10 : 0,
      convertedCommercialAmount: toMoney(s.commercialPaise, cur, exp),
    }));

    // 3. Lost Reason Breakdown
    const reasonLabelMap = new Map(lostReasons.map((r) => [r.id, r.label]));
    const lostCountMap = new Map<string, number>();
    for (const l of allLeads) {
      if (l.status !== 'LOST') continue;
      const lbl = (l.lostReasonId && reasonLabelMap.get(l.lostReasonId)) || 'Unspecified';
      lostCountMap.set(lbl, (lostCountMap.get(lbl) ?? 0) + 1);
    }
    const lostReasonBreakdown = Array.from(lostCountMap.entries()).map(([reason, count]) => ({
      reason,
      count,
    }));

    // 4. Trial Metrics
    const trialLeadIds = new Set(trials.map((t) => t.leadId));
    const convertedTrialLeads = allLeads.filter(
      (l) => l.status === 'CONVERTED' && trialLeadIds.has(l.id),
    ).length;
    const trialMetrics = {
      totalTrials: trials.length,
      confirmed: trials.filter((t) => t.status === 'CONFIRMED' || t.status === 'RESCHEDULED').length,
      completed: trials.filter((t) => t.status === 'COMPLETED').length,
      noShow: trials.filter((t) => t.status === 'NO_SHOW').length,
      cancelled: trials.filter((t) => t.status === 'CANCELLED').length,
      convertedTrialLeads,
      trialToConversionPct:
        trialLeadIds.size > 0
          ? Math.round((convertedTrialLeads / trialLeadIds.size) * 1000) / 10
          : 0,
    };

    // 5. Staff SLA Performance
    const staffMap = new Map<
      string,
      {
        userId: string;
        name: string;
        assignedLeads: number;
        convertedLeads: number;
        openTasks: number;
        breachedOrOverdueTasks: number;
      }
    >();
    const ensureStaff = (userId: string, name?: string) => {
      let entry = staffMap.get(userId);
      if (!entry) {
        entry = {
          userId,
          name: name || userId,
          assignedLeads: 0,
          convertedLeads: 0,
          openTasks: 0,
          breachedOrOverdueTasks: 0,
        };
        staffMap.set(userId, entry);
      } else if (name && entry.name === entry.userId) {
        entry.name = name;
      }
      return entry;
    };
    for (const l of allLeads) {
      if (!l.assignedToUserId) continue;
      const st = ensureStaff(l.assignedToUserId, l.assignedTo?.name);
      st.assignedLeads += 1;
      if (l.status === 'CONVERTED') st.convertedLeads += 1;
    }
    for (const t of tasks) {
      if (!t.assignedToUserId) continue;
      const st = ensureStaff(t.assignedToUserId);
      const isOpen = t.status === 'OPEN' || t.status === 'IN_PROGRESS' || t.status === 'WAITING';
      if (isOpen) {
        st.openTasks += 1;
        if (t.slaBreachedAt || t.dueAt.getTime() < nowMs) {
          st.breachedOrOverdueTasks += 1;
        }
      }
    }

    // 6. Weighted Pipeline Forecast STRICTLY SEPARATED from Actual GL Revenue
    let openLeadEstimatePaise = 0n;
    let weightedLeadForecastPaise = 0n;
    for (const l of allLeads) {
      if (l.status !== 'OPEN' && l.status !== 'QUALIFIED') continue;
      openLeadEstimatePaise += l.estimatedValuePaise;
      const prob = BigInt(stageProbMap.get(l.currentStageId)?.probabilityPct ?? 20);
      weightedLeadForecastPaise += (l.estimatedValuePaise * prob) / 100n;
    }
    let openDealEstimatePaise = 0n;
    let weightedDealForecastPaise = 0n;
    for (const d of openDeals) {
      openDealEstimatePaise += d.estimatedValuePaise;
      weightedDealForecastPaise += (d.estimatedValuePaise * BigInt(d.probabilityPct)) / 100n;
    }

    let actualPostedRevenue = toMoney(0n, cur, exp);
    if (postedGlCount > 0) {
      const overview = await this.accountingReports.getOverviewSummary(
        org.id,
        legalEntity.id,
        effBranch,
      );
      actualPostedRevenue = overview.simpleCards.periodRevenue;
    }

    return {
      totals: {
        totalLeads: allLeads.length,
        openLeads: allLeads.filter((l) => l.status === 'OPEN' || l.status === 'QUALIFIED').length,
        convertedLeads: allLeads.filter((l) => l.status === 'CONVERTED').length,
        lostLeads: allLeads.filter((l) => l.status === 'LOST').length,
        overallConversionRatePct:
          allLeads.length > 0
            ? Math.round(
                (allLeads.filter((l) => l.status === 'CONVERTED').length / allLeads.length) * 1000,
              ) / 10
            : 0,
      },
      forecastVsActual: {
        disclosure:
          'Estimated pipeline & weighted forecast are non-posting CRM projections and do NOT affect Accounting GL revenue or receivables.',
        unweightedOpenPipeline: toMoney(openLeadEstimatePaise + openDealEstimatePaise, cur, exp),
        weightedForecast: toMoney(weightedLeadForecastPaise + weightedDealForecastPaise, cur, exp),
        actualPostedGlRevenueThisMonth: actualPostedRevenue,
      },
      pipelineFunnel: funnel,
      sourceAttribution,
      lostReasonBreakdown,
      trialMetrics,
      staffSlaPerformance: Array.from(staffMap.values()),
    };
  }
}
