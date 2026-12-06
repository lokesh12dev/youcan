import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

export function computeKpiRatios(params: {
  collectedPaise: bigint;
  expensesPaise: bigint;
  activeMembers: number;
  expiredMembersInWindow: number;
  totalLeads: number;
  convertedLeads: number;
}) {
  const netMarginPaise = params.collectedPaise - params.expensesPaise;
  const profitMarginPct =
    params.collectedPaise > 0n
      ? Number(((Number(netMarginPaise) / Number(params.collectedPaise)) * 100).toFixed(1))
      : 0;
  const memberBase = params.activeMembers + params.expiredMembersInWindow;
  const retentionRatePct =
    memberBase > 0
      ? Number(((params.activeMembers / memberBase) * 100).toFixed(1))
      : 0;
  const leadConversionPct =
    params.totalLeads > 0
      ? Number(((params.convertedLeads / params.totalLeads) * 100).toFixed(1))
      : 0;

  return {
    netMarginPaise,
    profitMarginPct,
    retentionRatePct,
    churnRatePct: memberBase > 0 ? Number((100 - retentionRatePct).toFixed(1)) : 0,
    leadConversionPct,
  };
}

function formatInr(paise: bigint): string {
  const sign = paise < 0n ? '-' : '';
  const abs = paise < 0n ? -paise : paise;
  return `${sign}₹${(abs / 100n).toString()}.${(abs % 100n).toString().padStart(2, '0')}`;
}

export function sanitizeCsvFormulaCell(raw: string): string {
  const trimmedStart = raw.replace(/^[\uFEFF]+/, '');
  const neutralized = /^[=+\-@\t\r]/.test(trimmedStart) ? `'${trimmedStart}` : trimmedStart;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

@Injectable()
export class OwnerBiService {
  constructor(private readonly prisma: PrismaService) {}

  async getExecutiveBiReport(
    organizationId: string,
    branchId?: string,
    daysWindow = 30,
  ) {
    const safeDays = Math.max(7, Math.min(365, daysWindow));
    const sinceDate = new Date(Date.now() - safeDays * 86_400_000);
    const scope = branchId ? { organizationId, branchId } : { organizationId };

    const [
      paymentsAgg,
      invoicesAgg,
      expensesAgg,
      activeMembers,
      newMembers,
      expiredMembers,
      totalLeads,
      convertedLeads,
      checkinsCount,
      stockAgg,
      openEquipTickets,
      activeEmployees,
    ] = await Promise.all([
      this.prisma.payment.aggregate({
        where: { ...scope, paymentDate: { gte: sinceDate }, status: 'POSTED' },
        _sum: { amountPaise: true },
        _count: { id: true },
      }),
      this.prisma.invoice.aggregate({
        where: { ...scope, paymentStatus: { in: ['UNPAID', 'PARTIALLY_PAID'] } },
        _sum: { outstandingPaise: true },
        _count: { id: true },
      }),
      this.prisma.expense.aggregate({
        where: { ...scope, expenseDate: { gte: sinceDate }, status: 'POSTED' },
        _sum: { totalAmountPaise: true },
        _count: { id: true },
      }),
      this.prisma.membershipContract.count({
        where: { ...scope, status: 'ACTIVE' },
      }),
      this.prisma.membershipContract.count({
        where: { ...scope, createdAt: { gte: sinceDate } },
      }),
      this.prisma.membershipContract.count({
        where: { ...scope, status: 'EXPIRED', endDate: { gte: sinceDate } },
      }),
      this.prisma.crmLeadRecord.count({
        where: { ...scope, createdAt: { gte: sinceDate } },
      }),
      this.prisma.crmLeadRecord.count({
        where: { ...scope, status: 'CONVERTED', convertedAt: { gte: sinceDate } },
      }),
      this.prisma.memberAttendanceCheckin.count({
        where: { ...scope, checkinAt: { gte: sinceDate } },
      }),
      this.prisma.warehouseStock.aggregate({
        where: {
          warehouse: {
            organizationId,
            ...(branchId ? { branchId } : {}),
          },
        },
        _sum: { stockValueMinor: true },
      }),
      this.prisma.equipmentAsset.count({
        where: { ...scope, status: 'OUT_OF_SERVICE' },
      }),
      this.prisma.employee.count({
        where: scope,
      }),
    ]);

    const collectedPaise = paymentsAgg._sum.amountPaise ?? 0n;
    const receivablesPaise = invoicesAgg._sum.outstandingPaise ?? 0n;
    const expensesPaise = expensesAgg._sum.totalAmountPaise ?? 0n;
    const inventoryValPaise = stockAgg._sum.stockValueMinor ?? 0n;

    const ratios = computeKpiRatios({
      collectedPaise,
      expensesPaise,
      activeMembers,
      expiredMembersInWindow: expiredMembers,
      totalLeads,
      convertedLeads,
    });

    return {
      windowDays: safeDays,
      branchId: branchId ?? 'ALL',
      generatedAt: new Date().toISOString(),
      financial: {
        cashCollectedPaise: collectedPaise.toString(),
        cashCollectedFormatted: formatInr(collectedPaise),
        postedPaymentsCount: paymentsAgg._count.id,
        postedExpensesPaise: expensesPaise.toString(),
        postedExpensesFormatted: formatInr(expensesPaise),
        netOperatingCashFormatted: formatInr(ratios.netMarginPaise),
        profitMarginPct: ratios.profitMarginPct,
        outstandingReceivablesPaise: receivablesPaise.toString(),
        outstandingReceivablesFormatted: formatInr(receivablesPaise),
        unpaidInvoicesCount: invoicesAgg._count.id,
      },
      membership: {
        activeMemberships: activeMembers,
        newMembershipsInWindow: newMembers,
        expiredMembershipsInWindow: expiredMembers,
        retentionRatePct: ratios.retentionRatePct,
        churnRatePct: ratios.churnRatePct,
      },
      sales: {
        leadsInWindow: totalLeads,
        convertedLeadsInWindow: convertedLeads,
        leadConversionPct: ratios.leadConversionPct,
      },
      operations: {
        memberCheckinsInWindow: checkinsCount,
        inventoryValuationFormatted: formatInr(inventoryValPaise),
        openEquipmentTickets: openEquipTickets,
        activeStaffCount: activeEmployees,
      },
      kpiDefinitions: [
        { kpi: 'Cash Collected', formula: 'SUM(Payment.amountPaise) where status = POSTED within date window' },
        { kpi: 'Profit Margin %', formula: '(Cash Collected - Posted Expenses) / Cash Collected × 100' },
        { kpi: 'Retention Rate %', formula: 'Active Members / (Active Members + Expired in Window) × 100' },
        { kpi: 'Lead Conversion %', formula: 'Converted Leads / Total Leads Created in Window × 100' },
      ],
    };
  }

  async exportBiCsv(organizationId: string, branchId?: string, daysWindow = 30): Promise<string> {
    const report = await this.getExecutiveBiReport(organizationId, branchId, daysWindow);
    const rows: Array<[string, string, string]> = [
      ['Domain', 'Metric', 'Value'],
      ['Financial', 'Cash Collected', report.financial.cashCollectedFormatted],
      ['Financial', 'Posted Expenses', report.financial.postedExpensesFormatted],
      ['Financial', 'Net Operating Cash', report.financial.netOperatingCashFormatted],
      ['Financial', 'Profit Margin (%)', `${report.financial.profitMarginPct}%`],
      ['Financial', 'Outstanding Receivables', report.financial.outstandingReceivablesFormatted],
      ['Membership', 'Active Memberships', `${report.membership.activeMemberships}`],
      ['Membership', 'New Memberships', `${report.membership.newMembershipsInWindow}`],
      ['Membership', 'Retention Rate (%)', `${report.membership.retentionRatePct}%`],
      ['Sales', 'Leads Created', `${report.sales.leadsInWindow}`],
      ['Sales', 'Converted Leads', `${report.sales.convertedLeadsInWindow}`],
      ['Sales', 'Conversion Rate (%)', `${report.sales.leadConversionPct}%`],
      ['Operations', 'Member Check-Ins', `${report.operations.memberCheckinsInWindow}`],
      ['Operations', 'Inventory Valuation', report.operations.inventoryValuationFormatted],
      ['Operations', 'Open Equipment Tickets', `${report.operations.openEquipmentTickets}`],
      ['Operations', 'Active Staff', `${report.operations.activeStaffCount}`],
    ];
    return rows
      .map((r) => r.map((cell) => sanitizeCsvFormulaCell(cell)).join(','))
      .join('\n');
  }
}

