'use client';

import { bffRequest } from './api';

export interface EmployeeRowDto {
  id: string;
  employeeCode: string;
  fullName: string;
  department: string;
  designation: string;
  employmentType: string;
  status: string;
  branchId: string;
  joiningDate: string;
  grossConfiguredFormatted: string;
}

export interface LeaveRequestRowDto {
  id: string;
  employeeId: string;
  leaveType: string;
  startDate: string;
  endDate: string;
  daysCount: number;
  status: string;
  reason?: string | null;
  employee?: { fullName: string; employeeCode: string };
}

export interface PayrollRunRowDto {
  id: string;
  periodCode: string;
  status: string;
  totalGrossFormatted: string;
  totalCommissionsFormatted: string;
  totalDeductionsFormatted: string;
  totalNetFormatted: string;
  approvedAt: string | null;
}

export interface PayrollLineItemDto {
  id: string;
  payslipNumber: string;
  employeeCode: string;
  fullName: string;
  department: string;
  designation: string;
  workingDays: number;
  unpaidLeaveDays: number;
  baseEarnedFormatted: string;
  allowancesFormatted: string;
  overtimeFormatted: string;
  commissionFormatted: string;
  statutoryDeductionsFormatted: string;
  netPayFormatted: string;
}

export interface PayrollRunLinesResponse {
  runId: string;
  periodCode: string;
  status: string;
  totalGrossFormatted: string;
  totalCommissionsFormatted: string;
  totalDeductionsFormatted: string;
  totalNetFormatted: string;
  lines: PayrollLineItemDto[];
}

export interface CommissionRuleRowDto {
  id: string;
  name: string;
  triggerType: string;
  flatFormatted: string;
  ratePct: number;
  effectiveFrom: string;
}

export interface HrmsSummaryResponse {
  summary: {
    totalEmployees: number;
    activeEmployees: number;
    activeTrainers: number;
    pendingLeaveRequests: number;
    monthlyScheduledPayrollPaise: string;
    monthlyScheduledPayrollFormatted: string;
  };
  employees: EmployeeRowDto[];
  pendingLeaves: LeaveRequestRowDto[];
  payrollRuns: PayrollRunRowDto[];
  commissionRules: CommissionRuleRowDto[];
  statutoryComplianceNotice: string;
}

export interface ExecutiveBiResponse {
  windowDays: number;
  branchId: string;
  generatedAt: string;
  financial: {
    cashCollectedPaise: string;
    cashCollectedFormatted: string;
    postedPaymentsCount: number;
    postedExpensesPaise: string;
    postedExpensesFormatted: string;
    netOperatingCashFormatted: string;
    profitMarginPct: number;
    outstandingReceivablesPaise: string;
    outstandingReceivablesFormatted: string;
    unpaidInvoicesCount: number;
  };
  membership: {
    activeMemberships: number;
    newMembershipsInWindow: number;
    expiredMembershipsInWindow: number;
    retentionRatePct: number;
    churnRatePct: number;
  };
  sales: {
    leadsInWindow: number;
    convertedLeadsInWindow: number;
    leadConversionPct: number;
  };
  operations: {
    memberCheckinsInWindow: number;
    inventoryValuationFormatted: string;
    openEquipmentTickets: number;
    activeStaffCount: number;
  };
  kpiDefinitions: Array<{ kpi: string; formula: string }>;
}

export interface OwnerAssistantEnvelope {
  mode: string;
  provider: 'GEMINI' | 'DETERMINISTIC_FALLBACK';
  model: string;
  provenance: 'VERIFIED_DATA' | 'RECOMMENDATION';
  requiresUserConfirmation: boolean;
  disclaimer: string;
  quotaRemaining: number;
  generatedAt: string;
  data: {
    answer: string;
    verifiedMetrics: {
      activeMemberships: number;
      unpaidInvoiceCount: number;
      outstandingReceivablesInr: number;
      openCrmLeads: number;
      lowStockSkuCount: number;
    };
  };
}

export const hrmsBiApi = {
  getHrmsSummary(orgId: string, branchId?: string) {
    const qs = branchId ? `?branchId=${encodeURIComponent(branchId)}` : '';
    return bffRequest<HrmsSummaryResponse>(
      `/owner/organizations/${orgId}/hrms/summary${qs}`,
    );
  },

  createEmployee(
    orgId: string,
    payload: {
      branchId: string;
      employeeCode: string;
      fullName: string;
      department: string;
      designation: string;
      employmentType: 'FULL_TIME' | 'PART_TIME' | 'TRAINER' | 'CONTRACT';
      joiningDate: string;
      baseSalaryPaise: number;
      hraPaise?: number;
      allowancesPaise?: number;
    },
  ) {
    return bffRequest<{ id: string; employeeCode: string }>(
      `/owner/organizations/${orgId}/hrms/employees`,
      { method: 'POST', body: JSON.stringify(payload) },
    );
  },

  decideLeave(
    orgId: string,
    leaveId: string,
    payload: { decision: 'APPROVED' | 'REJECTED'; notes?: string },
  ) {
    return bffRequest<{ id: string; status: string }>(
      `/owner/organizations/${orgId}/hrms/leaves/${leaveId}/decision`,
      { method: 'PATCH', body: JSON.stringify(payload) },
    );
  },

  createCommissionRule(
    orgId: string,
    payload: {
      branchId?: string;
      name: string;
      triggerType: 'PT_SESSION' | 'MEMBERSHIP_SALE' | 'MEMBERSHIP_RENEWAL';
      flatPaise?: number;
      rateBps?: number;
      effectiveFrom: string;
    },
  ) {
    return bffRequest<{ id: string; name: string }>(
      `/owner/organizations/${orgId}/hrms/commission-rules`,
      { method: 'POST', body: JSON.stringify(payload) },
    );
  },

  generatePayrollRun(
    orgId: string,
    payload: { branchId?: string; periodCode: string; workingDays?: number },
  ) {
    return bffRequest<{ id: string; periodCode: string; status: string }>(
      `/owner/organizations/${orgId}/hrms/payroll/runs`,
      { method: 'POST', body: JSON.stringify(payload) },
    );
  },

  getPayrollRunLines(orgId: string, runId: string) {
    return bffRequest<PayrollRunLinesResponse>(
      `/owner/organizations/${orgId}/hrms/payroll/runs/${runId}/lines`,
    );
  },

  approvePayrollRun(orgId: string, runId: string) {
    return bffRequest<{ id: string; status: string }>(
      `/owner/organizations/${orgId}/hrms/payroll/runs/${runId}/approve`,
      { method: 'POST', body: JSON.stringify({}) },
    );
  },

  reversePayrollRun(orgId: string, runId: string, reason: string) {
    return bffRequest<{ id: string; status: string }>(
      `/owner/organizations/${orgId}/hrms/payroll/runs/${runId}/reverse`,
      { method: 'POST', body: JSON.stringify({ reason }) },
    );
  },

  getExecutiveBi(orgId: string, branchId?: string, days = 30) {
    const params = new URLSearchParams({ days: String(days) });
    if (branchId) params.set('branchId', branchId);
    return bffRequest<ExecutiveBiResponse>(
      `/owner/organizations/${orgId}/analytics/executive?${params.toString()}`,
    );
  },

  askOwnerAssistant(
    orgId: string,
    payload: { question: string; branchId?: string },
  ) {
    return bffRequest<OwnerAssistantEnvelope>(
      `/intelligence/owner/${orgId}/assistant`,
      { method: 'POST', body: JSON.stringify(payload) },
    );
  },
};
