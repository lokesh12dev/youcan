import { bffRequest, downloadBffFile } from './api';
import type { MoneyValue } from './money';

function qs(params: Record<string, string | number | undefined | null>) {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && String(v) !== '') sp.set(k, String(v));
  }
  const s = sp.toString();
  return s ? `?${s}` : '';
}

export interface CrmStageDto {
  id: string;
  code: string;
  name: string;
  displayOrder: number;
  colorHex: string;
  category: 'OPEN' | 'WON' | 'LOST';
  probabilityPct: number;
  slaMinutes: number | null;
}

export interface CrmPipelineDto {
  id: string;
  code: string;
  name: string;
  serviceKind: string;
  isDefault: boolean;
  stages: CrmStageDto[];
}

export interface CrmKanbanCardDto {
  kind: 'LEAD' | 'DEAL';
  id: string;
  number: string;
  title: string;
  contactName: string;
  interest: string;
  estimatedValue: MoneyValue;
  source: string;
  priority: 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
  assignedTo: { id: string; name: string } | null;
  branch: { id: string; code: string; name: string };
  nextFollowUpAt: string | null;
  overdue: boolean;
  lastActivityAt: string;
  version: number;
  status: string;
  reviewRequired?: boolean;
  detectedIntent?: string | null;
  tags: Array<{ code: string; label: string; colorHex: string }>;
}

export interface CrmLeadRowDto {
  id: string;
  leadNumber: string;
  fullName: string | null;
  displayPhone: string | null;
  email: string | null;
  status: string;
  priority: 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
  originalSource: string;
  membershipInterest: string | null;
  ptInterest: boolean;
  estimatedValue: MoneyValue;
  branchId: string;
  branch: { id: string; code: string; name: string };
  contactId: string;
  contact: { id: string; contactCode: string; fullName: string; displayPhone: string | null };
  customerId: string | null;
  currentStageId: string;
  currentStage: CrmStageDto;
  assignedToUserId: string | null;
  assignedTo: { id: string; name: string; role?: string } | null;
  nextFollowUpAt: string | null;
  overdue: boolean;
  reviewRequired: boolean;
  detectedIntent: string | null;
  isDuplicateDismissed: boolean;
  version: number;
  tags: Array<{ code: string; label: string; colorHex: string }>;
  createdAt: string;
}

export interface CrmContactRowDto {
  id: string;
  contactCode: string;
  contactType: string;
  fullName: string;
  displayPhone: string | null;
  email: string | null;
  companyName: string | null;
  preferredChannel: string;
  status: string;
  branchId: string | null;
  branch: { id: string; code: string; name: string } | null;
  customerId: string | null;
  customer: { id: string; customerCode: string; status: string } | null;
  _count?: { leads: number; deals: number; quotations: number };
}

export interface CrmTaskDto {
  id: string;
  branchId: string;
  leadId: string | null;
  contactId: string | null;
  taskType: string;
  title: string;
  description: string | null;
  priority: 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
  dueAt: string;
  status: 'OPEN' | 'IN_PROGRESS' | 'WAITING' | 'COMPLETED' | 'CANCELLED';
  slaDueAt: string | null;
  isOverdue: boolean;
  slaBreached: boolean;
  branch: { id: string; code: string; name: string };
  lead: { id: string; leadNumber: string; fullName: string | null; displayPhone: string | null } | null;
  assignedTo: { id: string; name: string } | null;
}

export interface CrmTrialDto {
  id: string;
  branchId: string;
  leadId: string;
  trialType: string;
  scheduledStartAt: string;
  scheduledEndAt: string;
  durationMinutes: number;
  status: string;
  temporaryPassCode: string | null;
  notes: string | null;
  branch: { id: string; code: string; name: string };
  lead: { id: string; leadNumber: string; fullName: string | null; displayPhone: string | null };
  assignedStaff: { id: string; name: string } | null;
}

export interface CrmQuotationDto {
  id: string;
  quotationNumber: string;
  status: string;
  issueDate: string;
  expiryDate: string;
  taxMode: string;
  discountRequiresApproval: boolean;
  subtotal: MoneyValue;
  discount: MoneyValue;
  taxTotal: MoneyValue;
  grandTotal: MoneyValue;
  convertedInvoiceId: string | null;
  nonPostingNote: string;
  branch: { id: string; code: string; name: string };
  contact: { id: string; contactCode: string; fullName: string; displayPhone: string | null };
  lead: { id: string; leadNumber: string; fullName: string | null } | null;
  lines: Array<{
    id: string;
    description: string;
    quantity: string;
    unitPrice: MoneyValue;
    discount: MoneyValue;
    tax: MoneyValue;
    lineTotal: MoneyValue;
    itemType: string;
    membershipPlanId: string | null;
    trainingPackageId: string | null;
  }>;
}

export const crmApi = {
  getConfig(orgId: string) {
    return bffRequest<{
      pipelines: CrmPipelineDto[];
      lostReasons: Array<{ id: string; code: string; label: string }>;
      tags: Array<{ id: string; code: string; label: string; colorHex: string }>;
      sources: Array<{ id: string; code: string; name: string; category: string }>;
      customFields: Array<{ id: string; targetEntity: string; fieldKey: string; label: string; fieldType: string }>;
      savedViews?: Array<{ id: string; name: string; entityType: string; filterJson: string }>;
    }>(`/owner/organizations/${orgId}/crm/config`);
  },
  getBoard(
    orgId: string,
    params: { pipelineId?: string; branchId?: string; search?: string; mode?: 'LEADS' | 'DEALS' } = {},
  ) {
    return bffRequest<{
      pipeline: CrmPipelineDto;
      columns: Array<{
        stage: CrmStageDto;
        totalCount: number;
        totalEstimatedValue: MoneyValue;
        cards: CrmKanbanCardDto[];
      }>;
    }>(`/owner/organizations/${orgId}/crm/board${qs(params)}`);
  },
  listLeads(
    orgId: string,
    params: { branchId?: string; status?: string; search?: string; limit?: number } = {},
  ) {
    return bffRequest<{ total: number; leads: CrmLeadRowDto[] }>(
      `/owner/organizations/${orgId}/crm/leads${qs(params)}`,
    );
  },
  createLead(orgId: string, body: Record<string, unknown>) {
    return bffRequest<{
      lead: CrmLeadRowDto;
      duplicateScan: {
        candidates: Array<{ entityType: string; id: string; code: string; fullName: string; matchReason: string }>;
        requiresHumanApproval: boolean;
        householdWarning: string | null;
      };
    }>(`/owner/organizations/${orgId}/crm/leads`, { method: 'POST', body });
  },
  getLeadDetail(orgId: string, leadId: string) {
    return bffRequest<Record<string, unknown>>(`/owner/organizations/${orgId}/crm/leads/${leadId}`);
  },
  updateLead(orgId: string, leadId: string, body: Record<string, unknown>) {
    return bffRequest<CrmLeadRowDto>(`/owner/organizations/${orgId}/crm/leads/${leadId}`, {
      method: 'PATCH',
      body,
    });
  },
  assignLead(orgId: string, leadId: string, assignedToUserId: string, expectedVersion?: number) {
    return bffRequest<CrmLeadRowDto>(`/owner/organizations/${orgId}/crm/leads/${leadId}/assign`, {
      method: 'POST',
      body: { assignedToUserId, expectedVersion },
    });
  },
  moveLeadStage(orgId: string, leadId: string, body: { toStageId: string; expectedVersion?: number; reason?: string; lostReasonId?: string; idempotencyKey?: string }) {
    return bffRequest<{ idempotentReplay: boolean; lead: CrmLeadRowDto }>(
      `/owner/organizations/${orgId}/crm/leads/${leadId}/move-stage`,
      { method: 'POST', body },
    );
  },
  markLeadLost(orgId: string, leadId: string, body: { lostReasonId: string; detail?: string; expectedVersion?: number }) {
    return bffRequest(`/owner/organizations/${orgId}/crm/leads/${leadId}/lost`, { method: 'POST', body });
  },
  reopenLead(orgId: string, leadId: string, reason?: string) {
    return bffRequest(`/owner/organizations/${orgId}/crm/leads/${leadId}/reopen`, {
      method: 'POST',
      body: { reason },
    });
  },
  dismissDuplicate(orgId: string, leadId: string) {
    return bffRequest(`/owner/organizations/${orgId}/crm/leads/${leadId}/dismiss-duplicate`, {
      method: 'POST',
      body: {},
    });
  },
  checkDuplicates(orgId: string, params: { phone?: string; email?: string; fullName?: string }) {
    return bffRequest<{
      candidates: Array<{ entityType: string; id: string; code: string; fullName: string; displayPhone: string | null; matchReason: string }>;
      requiresHumanApproval: boolean;
      householdWarning: string | null;
    }>(`/owner/organizations/${orgId}/crm/contacts/duplicates-check${qs(params)}`);
  },
  listContacts(orgId: string, params: { branchId?: string; search?: string } = {}) {
    return bffRequest<{ contacts: CrmContactRowDto[] }>(
      `/owner/organizations/${orgId}/crm/contacts${qs(params)}`,
    );
  },
  getContact360(orgId: string, contactId: string) {
    return bffRequest<Record<string, unknown>>(`/owner/organizations/${orgId}/crm/contacts/${contactId}`);
  },
  linkRelationship(orgId: string, contactId: string, relatedContactId: string, relationLabel: string) {
    return bffRequest(`/owner/organizations/${orgId}/crm/contacts/${contactId}/relationships`, {
      method: 'POST',
      body: { relatedContactId, relationLabel },
    });
  },
  mergeContacts(orgId: string, primaryId: string, secondaryId: string, reason: string) {
    return bffRequest(`/owner/organizations/${orgId}/crm/contacts/merge`, {
      method: 'POST',
      body: { primaryId, secondaryId, reason },
    });
  },
  updateConsent(orgId: string, body: Record<string, unknown>) {
    return bffRequest(`/owner/organizations/${orgId}/crm/consent`, { method: 'POST', body });
  },
  importCsv(orgId: string, body: Record<string, unknown>) {
    return bffRequest<{
      dryRun: boolean;
      idempotentReplay: boolean;
      totalRows: number;
      createdCount: number;
      skippedDupCount: number;
      errorCount: number;
      errors: Array<{ row: number; reason: string }>;
      duplicateRows: Array<{ row: number; name: string; matches: number }>;
    }>(`/owner/organizations/${orgId}/crm/import/csv`, { method: 'POST', body });
  },
  downloadLeadsCsv(orgId: string, branchId?: string) {
    return downloadBffFile(
      `/owner/organizations/${orgId}/crm/export/leads.csv${qs({ branchId })}`,
      'forge-crm-leads.csv',
    );
  },
  addActivity(orgId: string, body: Record<string, unknown>) {
    return bffRequest(`/owner/organizations/${orgId}/crm/activities`, { method: 'POST', body });
  },
  listTasks(orgId: string, params: { branchId?: string; queue?: string; leadId?: string } = {}) {
    return bffRequest<{ tasks: CrmTaskDto[] }>(
      `/owner/organizations/${orgId}/crm/tasks${qs(params)}`,
    );
  },
  createTask(orgId: string, body: Record<string, unknown>) {
    return bffRequest<CrmTaskDto>(`/owner/organizations/${orgId}/crm/tasks`, { method: 'POST', body });
  },
  updateTask(orgId: string, taskId: string, body: Record<string, unknown>) {
    return bffRequest<CrmTaskDto>(`/owner/organizations/${orgId}/crm/tasks/${taskId}`, {
      method: 'PATCH',
      body,
    });
  },
  evaluateSla(orgId: string, branchId?: string) {
    return bffRequest<{ escalatedCount: number }>(
      `/owner/organizations/${orgId}/crm/sla/evaluate${qs({ branchId })}`,
      { method: 'POST', body: {} },
    );
  },
  listTrials(orgId: string, params: { branchId?: string; status?: string } = {}) {
    return bffRequest<{ trials: CrmTrialDto[] }>(
      `/owner/organizations/${orgId}/crm/trials${qs(params)}`,
    );
  },
  createTrial(orgId: string, body: Record<string, unknown>) {
    return bffRequest<CrmTrialDto>(`/owner/organizations/${orgId}/crm/trials`, {
      method: 'POST',
      body,
    });
  },
  updateTrialStatus(orgId: string, trialId: string, body: Record<string, unknown>) {
    return bffRequest<CrmTrialDto>(`/owner/organizations/${orgId}/crm/trials/${trialId}/status`, {
      method: 'PATCH',
      body,
    });
  },
  listQuotations(orgId: string, params: { branchId?: string; leadId?: string } = {}) {
    return bffRequest<{ quotations: CrmQuotationDto[] }>(
      `/owner/organizations/${orgId}/crm/quotations${qs(params)}`,
    );
  },
  createQuotation(orgId: string, body: Record<string, unknown>) {
    return bffRequest<CrmQuotationDto>(`/owner/organizations/${orgId}/crm/quotations`, {
      method: 'POST',
      body,
    });
  },
  approveQuotation(orgId: string, quotationId: string) {
    return bffRequest<CrmQuotationDto>(
      `/owner/organizations/${orgId}/crm/quotations/${quotationId}/approve`,
      { method: 'POST', body: {} },
    );
  },
  acceptQuotation(orgId: string, quotationId: string) {
    return bffRequest<CrmQuotationDto>(
      `/owner/organizations/${orgId}/crm/quotations/${quotationId}/accept`,
      { method: 'POST', body: {} },
    );
  },
  rejectQuotation(orgId: string, quotationId: string) {
    return bffRequest<CrmQuotationDto>(
      `/owner/organizations/${orgId}/crm/quotations/${quotationId}/reject`,
      { method: 'POST', body: {} },
    );
  },
  downloadQuotationPdf(orgId: string, quotationId: string, quotationNumber: string) {
    return downloadBffFile(
      `/owner/organizations/${orgId}/crm/quotations/${quotationId}/pdf`,
      `${quotationNumber}.pdf`,
    );
  },
  convertLead(orgId: string, leadId: string, body: Record<string, unknown>) {
    return bffRequest<{
      idempotentReplay: boolean;
      conversion: {
        id: string;
        customerId: string;
        membershipContractId: string | null;
        ptContractId: string | null;
        invoiceId: string | null;
        paymentStatus: string;
        commercialAmount: MoneyValue;
      };
    }>(`/owner/organizations/${orgId}/crm/leads/${leadId}/convert`, {
      method: 'POST',
      body,
    });
  },
  simulateInbound(orgId: string, body: Record<string, unknown>) {
    return bffRequest<Record<string, unknown>>(
      `/owner/organizations/${orgId}/crm/comms/simulate-inbound`,
      { method: 'POST', body },
    );
  },
  listInboundInbox(orgId: string, params: { branchId?: string; leadId?: string } = {}) {
    return bffRequest<{
      liveOpenWaEnabled: boolean;
      liveInstagramEnabled: boolean;
      events: Array<Record<string, unknown>>;
      drafts: Array<Record<string, unknown>>;
    }>(`/owner/organizations/${orgId}/crm/comms/inbox${qs(params)}`);
  },
  updateDraft(orgId: string, draftId: string, status: 'APPROVED_FOR_PHASE6' | 'DISCARDED', draftBody?: string) {
    return bffRequest(`/owner/organizations/${orgId}/crm/comms/drafts/${draftId}`, {
      method: 'PATCH',
      body: { status, draftBody },
    });
  },
  listReviewQueue(orgId: string) {
    return bffRequest<{ items: Array<Record<string, unknown>> }>(
      `/owner/organizations/${orgId}/crm/classification/review-queue`,
    );
  },
  overrideClassification(orgId: string, classificationId: string, detectedIntent: string) {
    return bffRequest(`/owner/organizations/${orgId}/crm/classification/${classificationId}/override`, {
      method: 'POST',
      body: { detectedIntent },
    });
  },
  listClassificationRules(orgId: string) {
    return bffRequest<{ rules: Array<Record<string, unknown>> }>(
      `/owner/organizations/${orgId}/crm/classification/rules`,
    );
  },
  getRoutingAndSla(orgId: string) {
    return bffRequest<{
      slaPolicies: Array<Record<string, unknown>>;
      businessHours: Array<Record<string, unknown>>;
      assignmentRules: Array<Record<string, unknown>>;
    }>(`/owner/organizations/${orgId}/crm/routing-sla`);
  },
  upsertAssignmentRule(orgId: string, body: Record<string, unknown>) {
    return bffRequest(`/owner/organizations/${orgId}/crm/assignment-rules`, { method: 'POST', body });
  },
  upsertSlaPolicy(orgId: string, body: Record<string, unknown>) {
    return bffRequest(`/owner/organizations/${orgId}/crm/sla-policies`, { method: 'POST', body });
  },
  listAutomations(orgId: string) {
    return bffRequest<{ rules: Array<Record<string, unknown>>; recentRuns: Array<Record<string, unknown>> }>(
      `/owner/organizations/${orgId}/crm/automations`,
    );
  },
  getReportsSummary(orgId: string, params: { branchId?: string; pipelineId?: string } = {}) {
    return bffRequest<Record<string, unknown>>(
      `/owner/organizations/${orgId}/crm/reports/summary${qs(params)}`,
    );
  },
  createStage(orgId: string, pipelineId: string, body: Record<string, unknown>) {
    return bffRequest(`/owner/organizations/${orgId}/crm/pipelines/${pipelineId}/stages`, {
      method: 'POST',
      body,
    });
  },
  createDeal(orgId: string, body: Record<string, unknown>) {
    return bffRequest(`/owner/organizations/${orgId}/crm/deals`, { method: 'POST', body });
  },
  listDeals(orgId: string, branchId?: string) {
    return bffRequest<{ deals: Array<Record<string, unknown>> }>(
      `/owner/organizations/${orgId}/crm/deals${qs({ branchId })}`,
    );
  },
  upsertTag(orgId: string, body: { code: string; label: string; colorHex?: string }) {
    return bffRequest<{ id: string; code: string; label: string; colorHex: string }>(
      `/owner/organizations/${orgId}/crm/tags`,
      { method: 'POST', body },
    );
  },
  attachTagToLead(orgId: string, leadId: string, tagId: string) {
    return bffRequest<{ tag: { id: string; code: string; label: string; colorHex: string } }>(
      `/owner/organizations/${orgId}/crm/leads/${leadId}/tags/${tagId}`,
      { method: 'POST', body: {} },
    );
  },
  createPipeline(
    orgId: string,
    body: { code: string; name: string; description?: string; branchId?: string; isDefault?: boolean },
  ) {
    return bffRequest(`/owner/organizations/${orgId}/crm/pipelines`, { method: 'POST', body });
  },
  updateStage(
    orgId: string,
    stageId: string,
    body: { name?: string; colorHex?: string; isWonStage?: boolean; isLostStage?: boolean; isArchived?: boolean },
  ) {
    return bffRequest(`/owner/organizations/${orgId}/crm/stages/${stageId}`, { method: 'PATCH', body });
  },
  reorderStages(orgId: string, pipelineId: string, stageIds: string[]) {
    return bffRequest(`/owner/organizations/${orgId}/crm/pipelines/${pipelineId}/reorder`, {
      method: 'POST',
      body: { stageIds },
    });
  },
  upsertCustomField(
    orgId: string,
    body: {
      targetEntity: 'LEAD' | 'CONTACT' | 'DEAL';
      fieldKey: string;
      label: string;
      fieldType: 'TEXT' | 'NUMBER' | 'DATE' | 'SELECT' | 'BOOLEAN';
      options?: string[];
      isRequired?: boolean;
    },
  ) {
    return bffRequest(`/owner/organizations/${orgId}/crm/custom-fields`, { method: 'POST', body });
  },
  setCustomFieldValues(
    orgId: string,
    body: { entityType: 'LEAD' | 'CONTACT' | 'DEAL'; entityId: string; values: Record<string, unknown> },
  ) {
    return bffRequest(`/owner/organizations/${orgId}/crm/custom-fields/values`, { method: 'PUT', body });
  },
  createSavedView(
    orgId: string,
    body: { name: string; entityType: 'LEADS' | 'CONTACTS' | 'DEALS'; filterJson: Record<string, unknown>; isShared?: boolean },
  ) {
    return bffRequest(`/owner/organizations/${orgId}/crm/saved-views`, { method: 'POST', body });
  },
  bulkAssignLeads(orgId: string, leadIds: string[], assignedToUserId: string) {
    return bffRequest(`/owner/organizations/${orgId}/crm/leads/bulk-assign`, {
      method: 'POST',
      body: { leadIds, assignedToUserId },
    });
  },
  createLeadSource(orgId: string, body: { code: string; name: string; channelHint?: string }) {
    return bffRequest(`/owner/organizations/${orgId}/crm/sources`, { method: 'POST', body });
  },
};
