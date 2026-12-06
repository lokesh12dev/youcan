'use client';

import { bffRequest, downloadBffFile } from './api';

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
  branchId?: string;
  periodCode: string;
  status: string;
  totalGrossFormatted: string;
  totalCommissionsFormatted: string;
  totalDeductionsFormatted: string;
  totalNetFormatted: string;
  approvedAt: string | null;
}

export interface BranchPayrollRunDto {
  id: string;
  branchId?: string;
  month?: string;
  monthStart?: string;
  revision: number;
  status: string;
  grossMinor?: string;
  withholdingMinor?: string;
  netMinor?: string;
  postedAt?: string | null;
  journalId?: string | null;
}

export interface BranchPayrollDetailDto extends BranchPayrollRunDto {
  lines: Array<{
    id: string;
    employeeId: string;
    employeeCode?: string;
    employeeName?: string;
    grossMinor: string;
    withholdingMinor: string;
    netMinor: string;
    employee?: { id: string; code: string; fullName: string; jobTitle?: string };
  }>;
}

export interface EmployeeShiftRowDto {
  id: string;
  employeeId: string;
  startsAt: string;
  endsAt: string;
  status: string;
  attendance?: { absent: boolean; checkedInAt: string | null; checkedOutAt: string | null; note: string | null } | null;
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
    branchId: string,
    payload: {
      code: string;
      fullName: string;
      jobTitle: string;
      hiredOn: string;
    },
  ) {
    return bffRequest<{ id: string; code: string; fullName: string; jobTitle: string }>(
      `/owner/organizations/${orgId}/branches/${branchId}/hr/employees`,
      { method: 'POST', body: payload },
    );
  },

  listEmployeeShifts(orgId: string, branchId: string, employeeId: string) {
    return bffRequest<{ items: EmployeeShiftRowDto[]; nextCursor: string | null }>(
      `/owner/organizations/${orgId}/branches/${branchId}/hr/employees/${employeeId}/shifts`,
    );
  },

  createEmployeeShift(
    orgId: string,
    branchId: string,
    employeeId: string,
    payload: { idempotencyKey: string; startsAt: string; endsAt: string },
  ) {
    return bffRequest<EmployeeShiftRowDto>(
      `/owner/organizations/${orgId}/branches/${branchId}/hr/employees/${employeeId}/shifts`,
      { method: 'POST', body: payload },
    );
  },

  recordStaffAttendance(
    orgId: string,
    branchId: string,
    employeeId: string,
    shiftId: string,
    payload: { absent: boolean; checkedInAt?: string; checkedOutAt?: string; note?: string },
  ) {
    return bffRequest<Record<string, unknown>>(
      `/owner/organizations/${orgId}/branches/${branchId}/hr/employees/${employeeId}/shifts/${shiftId}/attendance`,
      { method: 'POST', body: payload },
    );
  },

  createLeaveRequest(
    orgId: string,
    payload: {
      employeeId: string;
      leaveType: 'CASUAL' | 'SICK' | 'EARNED' | 'UNPAID';
      startDate: string;
      endDate: string;
      daysCount: number;
      reason?: string;
    },
  ) {
    return bffRequest<{ id: string; status: string }>(
      `/owner/organizations/${orgId}/hrms/leaves`,
      { method: 'POST', body: payload },
    );
  },

  decideLeave(
    orgId: string,
    leaveId: string,
    payload: { decision: 'APPROVED' | 'REJECTED'; notes?: string },
  ) {
    return bffRequest<{ id: string; status: string }>(
      `/owner/organizations/${orgId}/hrms/leaves/${leaveId}/decision`,
      { method: 'PATCH', body: payload },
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
      { method: 'POST', body: payload },
    );
  },

  listBranchPayroll(orgId: string, branchId: string) {
    return bffRequest<{ items: BranchPayrollRunDto[]; nextCursor: string | null }>(
      `/owner/organizations/${orgId}/branches/${branchId}/hr/payroll`,
    );
  },

  getBranchPayrollDetail(orgId: string, branchId: string, runId: string) {
    return bffRequest<BranchPayrollDetailDto>(
      `/owner/organizations/${orgId}/branches/${branchId}/hr/payroll/${runId}`,
    );
  },

  preparePayrollRun(
    orgId: string,
    branchId: string,
    payload: {
      month: string;
      expectedRevision?: number;
      lines: Array<{ employeeId: string; grossMinor: string; withholdingMinor: string }>;
    },
  ) {
    return bffRequest<BranchPayrollRunDto>(
      `/owner/organizations/${orgId}/branches/${branchId}/hr/payroll`,
      { method: 'POST', body: payload },
    );
  },

  getPayrollRunLines(orgId: string, runId: string) {
    return bffRequest<PayrollRunLinesResponse>(
      `/owner/organizations/${orgId}/hrms/payroll/runs/${runId}/lines`,
    );
  },

  approvePayrollRun(orgId: string, branchId: string, runId: string, expectedRevision: number) {
    return bffRequest<BranchPayrollRunDto>(
      `/owner/organizations/${orgId}/branches/${branchId}/hr/payroll/${runId}/approve`,
      { method: 'POST', body: { expectedRevision } },
    );
  },

  downloadPayslipPdf(orgId: string, branchId: string, runId: string, employeeId: string, label: string) {
    return downloadBffFile(
      `/owner/organizations/${orgId}/branches/${branchId}/hr/payroll/${runId}/payslips/${employeeId}`,
      `payslip-${label}.pdf`,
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
      { method: 'POST', body: payload },
    );
  },
};
