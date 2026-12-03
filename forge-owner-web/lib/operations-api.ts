import { bffRequest } from './api';
import type { MoneyValue } from './money';

function qs(params: Record<string, string | undefined | null>) {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== '') sp.set(k, v);
  }
  const s = sp.toString();
  return s ? `?${s}` : '';
}

export interface ContractDetailDto {
  id: string;
  contractNumber: string;
  versionNumber: number;
  planName: string;
  planKind: string;
  status: string;
  paymentStatus: string;
  startDate: string;
  endDate: string;
  originalEndDate: string;
  isFamilyOrCorporate: boolean;
  seatLimit: number;
  freezeAllowed: boolean;
  maxFreezeDays: number;
  minFreezeDays: number;
  totalFrozenDays: number;
  totalExtendedDays: number;
  gracePeriodDays: number;
  price: MoneyValue;
  branch: { id: string; code: string; name: string };
  plan?: { id: string; code: string; name: string; currentVersion: number };
  customer: { id: string; customerCode: string; fullName: string; phone: string | null; linkedUserId: string | null };
  beneficiaries: Array<{
    id: string;
    role: string;
    status: string;
    customer: { id: string; customerCode: string; fullName: string; phone: string | null };
  }>;
  freezes: Array<{
    id: string;
    status: string;
    startDate: string;
    plannedEndDate: string;
    actualEndDate: string | null;
    frozenDaysCalculated: number;
    extendedDaysApplied: number;
    pauseRevenueRecognition: boolean;
    freezeFee: MoneyValue;
    reason: string;
    requestedByCustomer: boolean;
  }>;
  extensions: Array<{
    id: string;
    extensionType: string;
    daysAdded: number;
    previousEndDate: string;
    newEndDate: string;
    amount: MoneyValue;
    reason: string;
  }>;
  events: Array<{
    id: string;
    eventType: string;
    fromStatus: string | null;
    toStatus: string | null;
    effectiveDate: string;
    description: string;
    createdAt: string;
  }>;
}

export interface AttendanceOverviewDto {
  date: string;
  summary: {
    allowedToday: number;
    overridesToday: number;
    deniedToday: number;
    totalCheckinEventsToday: number;
    estimatedCurrentOccupancy: number;
    staleOpenSessions: number;
  };
  branchOccupancy: Array<{
    branchId: string;
    branchCode: string;
    branchName: string;
    estimatedActiveInside: number;
    staleSessionsCount: number;
    activeSessionStaleMinutes: number;
    maxCapacity: number | null;
    utilizationPct: number | null;
    methodologyNote: string;
  }>;
  peakHoursUtc: Array<{ hour: number; count: number }>;
  recentCheckins: Array<{
    id: string;
    branch: { id: string; code: string; name: string };
    customer: { id: string; customerCode: string; fullName: string; phone: string | null };
    contractId: string | null;
    checkinMethod: string;
    accessDecision: 'ALLOWED' | 'DENIED' | 'OVERRIDE_ALLOWED';
    denialReason: string | null;
    overrideReason: string | null;
    status: 'ACTIVE_SESSION' | 'CHECKED_OUT' | 'DENIED';
    checkinAt: string;
    checkoutAt: string | null;
    correctionCount: number;
  }>;
}

export const operationsApi = {
  // Plan Versioning & Overrides
  listPlanVersions(orgId: string, planId: string) {
    return bffRequest<{
      planId: string;
      code: string;
      name: string;
      currentVersion: number;
      versions: Array<Record<string, unknown>>;
      branchOverrides: Array<Record<string, unknown>>;
    }>(`/owner/organizations/${orgId}/membership-plans/${planId}/versions`);
  },
  updatePlanVersion(orgId: string, planId: string, body: Record<string, unknown>) {
    return bffRequest<Record<string, unknown>>(
      `/owner/organizations/${orgId}/membership-plans/${planId}/versions`,
      { method: 'POST', body },
    );
  },

  // Contract Lifecycle
  getContractDetail(orgId: string, contractId: string) {
    return bffRequest<ContractDetailDto>(
      `/owner/organizations/${orgId}/membership-contracts/${contractId}`,
    );
  },
  renewContract(orgId: string, contractId: string, body: Record<string, unknown>) {
    return bffRequest<{ idempotentReplay: boolean; contract: ContractDetailDto }>(
      `/owner/organizations/${orgId}/membership-contracts/${contractId}/renew`,
      { method: 'POST', body },
    );
  },
  freezeContract(orgId: string, contractId: string, body: Record<string, unknown>) {
    return bffRequest<{ contract: ContractDetailDto }>(
      `/owner/organizations/${orgId}/membership-contracts/${contractId}/freeze`,
      { method: 'POST', body },
    );
  },
  approveFreezeRequest(orgId: string, freezeId: string) {
    return bffRequest<{ contract: ContractDetailDto }>(
      `/owner/organizations/${orgId}/membership-freezes/${freezeId}/approve`,
      { method: 'POST', body: {} },
    );
  },
  unfreezeContract(orgId: string, contractId: string, body: Record<string, unknown>) {
    return bffRequest<{ unfrozenDaysApplied: number; contract: ContractDetailDto }>(
      `/owner/organizations/${orgId}/membership-contracts/${contractId}/unfreeze`,
      { method: 'POST', body },
    );
  },
  extendContract(orgId: string, contractId: string, body: Record<string, unknown>) {
    return bffRequest<{ contract: ContractDetailDto }>(
      `/owner/organizations/${orgId}/membership-contracts/${contractId}/extend`,
      { method: 'POST', body },
    );
  },
  previewPlanChange(orgId: string, contractId: string, body: Record<string, unknown>) {
    return bffRequest<{
      changeType: 'UPGRADE' | 'DOWNGRADE';
      totalTermDays: number;
      remainingDays: number;
      paidBase: MoneyValue;
      previousRemainingCredit: MoneyValue;
      newPlanCharge: MoneyValue;
      netDelta: MoneyValue;
    }>(
      `/owner/organizations/${orgId}/membership-contracts/${contractId}/plan-change/preview`,
      { method: 'POST', body },
    );
  },
  executePlanChange(orgId: string, contractId: string, body: Record<string, unknown>) {
    return bffRequest<{ newContract: ContractDetailDto }>(
      `/owner/organizations/${orgId}/membership-contracts/${contractId}/plan-change`,
      { method: 'POST', body },
    );
  },
  suspendContract(orgId: string, contractId: string, reason: string) {
    return bffRequest<ContractDetailDto>(
      `/owner/organizations/${orgId}/membership-contracts/${contractId}/suspend`,
      { method: 'POST', body: { reason } },
    );
  },
  reactivateContract(orgId: string, contractId: string, reason: string) {
    return bffRequest<ContractDetailDto>(
      `/owner/organizations/${orgId}/membership-contracts/${contractId}/reactivate`,
      { method: 'POST', body: { reason } },
    );
  },
  cancelContract(orgId: string, contractId: string, body: Record<string, unknown>) {
    return bffRequest<{ contract: ContractDetailDto }>(
      `/owner/organizations/${orgId}/membership-contracts/${contractId}/cancel`,
      { method: 'POST', body },
    );
  },
  addBeneficiary(orgId: string, contractId: string, body: Record<string, unknown>) {
    return bffRequest<Record<string, unknown>>(
      `/owner/organizations/${orgId}/membership-contracts/${contractId}/beneficiaries`,
      { method: 'POST', body },
    );
  },
  createInvitation(orgId: string, customerId: string, body: Record<string, unknown>) {
    return bffRequest<{
      invitationId: string;
      customerId: string;
      customerName: string;
      expiresAt: string;
      inviteToken: string;
      status: string;
    }>(`/owner/organizations/${orgId}/customers/${customerId}/invitations`, {
      method: 'POST',
      body,
    });
  },
  issueAccessToken(orgId: string, customerId: string, body: Record<string, unknown>) {
    return bffRequest<{
      tokenId: string;
      shortCode: string;
      qrPayload: string;
      qrSvg: string;
      expiresAt: string;
      contractNumber: string;
    }>(`/owner/organizations/${orgId}/customers/${customerId}/access-token`, {
      method: 'POST',
      body,
    });
  },

  // Attendance & Occupancy
  listAttendance(orgId: string, branchId?: string, date?: string) {
    return bffRequest<AttendanceOverviewDto>(
      `/owner/organizations/${orgId}/attendance${qs({ branchId, date })}`,
    );
  },
  checkInByQr(orgId: string, body: { branchId: string; qrPayload: string }) {
    return bffRequest<{
      allowed: boolean;
      accessDecision: 'ALLOWED' | 'DENIED' | 'OVERRIDE_ALLOWED';
      reasonCode: string;
      reasonDetail: string;
      customer: { id: string; customerCode: string; fullName: string };
      checkin: { id: string };
    }>(`/owner/organizations/${orgId}/attendance/check-in/qr`, {
      method: 'POST',
      body,
    });
  },
  checkInManual(
    orgId: string,
    body: { branchId: string; customerId: string; overrideReason?: string },
  ) {
    return bffRequest<{
      allowed: boolean;
      accessDecision: 'ALLOWED' | 'DENIED' | 'OVERRIDE_ALLOWED';
      reasonCode: string;
      reasonDetail: string;
      customer: { id: string; customerCode: string; fullName: string };
      checkin: { id: string };
    }>(`/owner/organizations/${orgId}/attendance/check-in/manual`, {
      method: 'POST',
      body,
    });
  },
  checkOut(orgId: string, checkinId: string) {
    return bffRequest<Record<string, unknown>>(
      `/owner/organizations/${orgId}/attendance/${checkinId}/checkout`,
      { method: 'POST', body: {} },
    );
  },
  correctAttendance(
    orgId: string,
    checkinId: string,
    body: Record<string, unknown>,
  ) {
    return bffRequest<Record<string, unknown>>(
      `/owner/organizations/${orgId}/attendance/${checkinId}/correct`,
      { method: 'POST', body },
    );
  },

  // Personal Training Ops
  listTrainers(orgId: string, branchId?: string) {
    return bffRequest<{
      trainers: Array<{ userId: string; name: string; email: string | null; activeAssignedClients: number }>;
      assignments: Array<{
        id: string;
        customer: { id: string; customerCode: string; fullName: string };
        trainer: { id: string; name: string };
        branch: { id: string; code: string; name: string } | null;
      }>;
      availability: Array<{
        id: string;
        dayOfWeek: number;
        startTimeMinutes: number;
        endTimeMinutes: number;
        trainer: { id: string; name: string };
        branch: { id: string; code: string; name: string };
      }>;
    }>(`/owner/organizations/${orgId}/pt/trainers${qs({ branchId })}`);
  },
  assignTrainer(orgId: string, body: Record<string, unknown>) {
    return bffRequest<Record<string, unknown>>(
      `/owner/organizations/${orgId}/pt/trainers/assign`,
      { method: 'POST', body },
    );
  },
  setTrainerAvailability(orgId: string, body: Record<string, unknown>) {
    return bffRequest<Record<string, unknown>>(
      `/owner/organizations/${orgId}/pt/trainers/availability`,
      { method: 'POST', body },
    );
  },
  listPtPackages(orgId: string, legalEntityId?: string) {
    return bffRequest<Array<Record<string, unknown>>>(
      `/owner/organizations/${orgId}/pt/packages${qs({ legalEntityId })}`,
    );
  },
  createPtPackage(orgId: string, body: Record<string, unknown>) {
    return bffRequest<Record<string, unknown>>(
      `/owner/organizations/${orgId}/pt/packages`,
      { method: 'POST', body },
    );
  },
  purchasePtPackage(orgId: string, body: Record<string, unknown>) {
    return bffRequest<Record<string, unknown>>(
      `/owner/organizations/${orgId}/pt/packages/purchase`,
      { method: 'POST', body },
    );
  },
  listPtSchedule(orgId: string, branchId?: string) {
    return bffRequest<{
      packageContracts: Array<{
        id: string;
        contractNumber: string;
        packageName: string;
        status: string;
        totalSessions: number;
        remainingSessions: number;
        reservedSessions: number;
        availableSessions: number;
        expiryDate: string;
        recognizedRevenue: MoneyValue | null;
        customer: { id: string; customerCode: string; fullName: string };
        assignedTrainer: { id: string; name: string } | null;
        branch: { id: string; code: string; name: string };
      }>;
      appointments: Array<{
        id: string;
        status: string;
        scheduledStartAt: string;
        scheduledEndAt: string;
        chargeNoShow: boolean;
        notes: string | null;
        customer: { id: string; customerCode: string; fullName: string };
        trainer: { id: string; name: string };
        branch: { id: string; code: string; name: string };
        packageContract: { id: string; contractNumber: string; packageNameSnapshot: string } | null;
      }>;
    }>(`/owner/organizations/${orgId}/pt/schedule${qs({ branchId })}`);
  },
  getPtContractLedger(orgId: string, contractId: string) {
    return bffRequest<Record<string, unknown>>(
      `/owner/organizations/${orgId}/pt/contracts/${contractId}/ledger`,
    );
  },
  bookPtAppointment(orgId: string, body: Record<string, unknown>) {
    return bffRequest<Record<string, unknown>>(
      `/owner/organizations/${orgId}/pt/appointments`,
      { method: 'POST', body },
    );
  },
  completePtAppointment(orgId: string, appointmentId: string, body: Record<string, unknown>) {
    return bffRequest<Record<string, unknown>>(
      `/owner/organizations/${orgId}/pt/appointments/${appointmentId}/complete`,
      { method: 'POST', body },
    );
  },
  cancelPtAppointment(orgId: string, appointmentId: string, body: Record<string, unknown>) {
    return bffRequest<Record<string, unknown>>(
      `/owner/organizations/${orgId}/pt/appointments/${appointmentId}/cancel`,
      { method: 'POST', body },
    );
  },

  // Reminders Automation Preparation
  listReminders(orgId: string, branchId?: string) {
    return bffRequest<{
      rules: Array<{
        id: string;
        eventType: string;
        channel: string;
        leadDays: number;
        isEnabled: boolean;
        templateBody: string;
        branch: { id: string; code: string; name: string } | null;
      }>;
      intents: Array<{
        id: string;
        eventType: string;
        channel: string;
        targetDate: string;
        status: string;
        skipReason: string | null;
        renderedMessage: string;
        customer: { id: string; customerCode: string; fullName: string; communicationConsent: boolean };
        executions: Array<{ id: string; provider: string; outcome: string; detail: string; executedAt: string }>;
      }>;
    }>(`/owner/organizations/${orgId}/reminders${qs({ branchId })}`);
  },
  upsertReminderRule(orgId: string, body: Record<string, unknown>) {
    return bffRequest<Record<string, unknown>>(
      `/owner/organizations/${orgId}/reminders/rules`,
      { method: 'POST', body },
    );
  },
  evaluateReminders(orgId: string, body: Record<string, unknown>) {
    return bffRequest<{ asOfDate: string; newIntentsCreated: number }>(
      `/owner/organizations/${orgId}/reminders/evaluate`,
      { method: 'POST', body },
    );
  },
  dispatchReminderIntent(orgId: string, intentId: string) {
    return bffRequest<Record<string, unknown>>(
      `/owner/organizations/${orgId}/reminders/intents/${intentId}/dispatch`,
      { method: 'POST', body: {} },
    );
  },
};
