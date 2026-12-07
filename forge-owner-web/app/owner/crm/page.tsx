'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Download, Plus, RefreshCw, Upload } from 'lucide-react';
import { useOwnerApp } from '@/components/owner-provider';
import { OwnerShell } from '@/components/shell/OwnerShell';
import {
  CrmCommsAndClassifierPanel,
  CrmReportsPanel,
} from '@/components/crm/CrmCommsAndSettingsPanels';
import { CrmPipelineConfigAndViews } from '@/components/crm/CrmPipelineConfigAndViews';
import {
  BookTrialModal,
  Lead360Drawer,
  NewLeadModal,
  QuotationModal,
} from '@/components/crm/CrmDrawersAndModals';
import { SendToWhatsappModal, SendWhatsappDocTarget } from '@/components/communication/SendToWhatsappModal';
import { DataTable, TableColumn } from '@/components/ui/DataTable';
import { Drawer, Modal } from '@/components/ui/Overlays';
import { DeniedState, ErrorState, KpiCard, SearchField, StatusBadge } from '@/components/ui/Primitives';
import { ApiClientError, ownerApi } from '@/lib/api';
import {
  crmApi,
  CrmContactRowDto,
  CrmKanbanCardDto,
  CrmLeadRowDto,
  CrmPipelineDto,
  CrmQuotationDto,
  CrmStageDto,
  CrmTaskDto,
  CrmTrialDto,
} from '@/lib/crm-api';
import { financeApi } from '@/lib/finance-api';
import { formatMinorUnits, MoneyValue } from '@/lib/money';
import { operationsApi } from '@/lib/operations-api';

type CrmSubTab = 'KANBAN' | 'LEADS' | 'CONTACTS' | 'TASKS' | 'TRIALS' | 'QUOTES' | 'COMMS' | 'REPORTS' | 'SETTINGS';

export default function CrmWorkspacePage() {
  const {
    authenticated,
    activeOrgId,
    activeBranchId,
    activeLegalEntityId,
    activeWorkspace,
    hasPermission,
    pushToast,
  } = useOwnerApp();

  const branches = useMemo(() => activeWorkspace?.branches ?? [], [activeWorkspace]);
  const [subTab, setSubTab] = useState<CrmSubTab>('KANBAN');
  const [search, setSearch] = useState('');
  const [selectedPipelineId, setSelectedPipelineId] = useState('');
  const [loading, setLoading] = useState(true);
  const [errorText, setErrorText] = useState<string | null>(null);

  const [pipelines, setPipelines] = useState<CrmPipelineDto[]>([]);
  const [lostReasons, setLostReasons] = useState<Array<{ id: string; code: string; label: string }>>([]);
  const [boardColumns, setBoardColumns] = useState<
    Array<{ stage: CrmStageDto; totalCount: number; totalEstimatedValue: MoneyValue; cards: CrmKanbanCardDto[] }>
  >([]);
  const [leads, setLeads] = useState<CrmLeadRowDto[]>([]);
  const [contacts, setContacts] = useState<CrmContactRowDto[]>([]);
  const [tasks, setTasks] = useState<CrmTaskDto[]>([]);
  const [taskQueue, setTaskQueue] = useState<'ALL' | 'OVERDUE' | 'TODAY'>('ALL');
  const [trials, setTrials] = useState<CrmTrialDto[]>([]);
  const [quotations, setQuotations] = useState<CrmQuotationDto[]>([]);
  const [commsData, setCommsData] = useState<{
    events: Array<Record<string, unknown>>;
    drafts: Array<Record<string, unknown>>;
    reviewQueue: Array<Record<string, unknown>>;
  }>({ events: [], drafts: [], reviewQueue: [] });
  const [reportData, setReportData] = useState<Record<string, unknown> | null>(null);
  const [routingConfig, setRoutingConfig] = useState<{
    slaPolicies: Array<Record<string, unknown>>;
    assignmentRules: Array<Record<string, unknown>>;
  }>({ slaPolicies: [], assignmentRules: [] });
  const [crmExtras, setCrmExtras] = useState<{
    customFields: Array<{ id: string; targetEntity: string; fieldKey: string; label: string; fieldType: string }>;
    sources: Array<{ id: string; code: string; name: string }>;
    tags: Array<{ id: string; code: string; label: string; colorHex: string }>;
    savedViews: Array<{ id: string; name: string; entityType: string; filterJson: string }>;
  }>({ customFields: [], sources: [], tags: [], savedViews: [] });
  const [selectedLeadIds, setSelectedLeadIds] = useState<string[]>([]);
  const [bulkAssigneeId, setBulkAssigneeId] = useState('');
  const [savedViewName, setSavedViewName] = useState('');
  const [cfDraftValues, setCfDraftValues] = useState<Record<string, string>>({});

  const [plans, setPlans] = useState<Array<Record<string, unknown>>>([]);
  const [packages, setPackages] = useState<Array<Record<string, unknown>>>([]);
  const [bankAccounts, setBankAccounts] = useState<Array<Record<string, unknown>>>([]);
  const [trainers, setTrainers] = useState<Array<Record<string, unknown>>>([]);
  const [staffOptions, setStaffOptions] = useState<Array<{ userId: string; name: string; role: string }>>([]);

  // Modals & Drawers
  const [newLeadOpen, setNewLeadOpen] = useState(false);
  const [waQuoteTarget, setWaQuoteTarget] = useState<SendWhatsappDocTarget | null>(null);
  const [selectedLeadId, setSelectedLeadId] = useState<string | null>(null);
  const [selectedContactId, setSelectedContactId] = useState<string | null>(null);
  const [contact360, setContact360] = useState<Record<string, unknown> | null>(null);
  const [quoteModalCtx, setQuoteModalCtx] = useState<{
    branchId: string;
    leadId?: string;
    contactId: string;
    contactName: string;
  } | null>(null);
  const [trialModalCtx, setTrialModalCtx] = useState<{
    branchId: string;
    leadId: string;
    leadLabel: string;
  } | null>(null);
  const [csvModalOpen, setCsvModalOpen] = useState(false);
  const [csvText, setCsvText] = useState('fullName,phone,email,membershipInterest\nDivya Krishnan,9840033445,divya@example.com,3-Month Gold Membership');
  const [csvPreview, setCsvPreview] = useState<string | null>(null);
  const [draggingCard, setDraggingCard] = useState<CrmKanbanCardDto | null>(null);

  const canRead = hasPermission('CRM_READ');
  const canCreateLead = hasPermission('LEAD_CREATE');
  const canMoveStage = hasPermission('STAGE_TRANSITION');
  const canConvert = hasPermission('LEAD_CONVERT');
  const canApproveDiscount = hasPermission('QUOTATION_APPROVE');

  const notifyToast = useCallback(
    (t: { tone: 'success' | 'error' | 'info'; title: string; detail?: string }) => {
      pushToast(t.detail ? `${t.title}: ${t.detail}` : t.title, t.tone);
    },
    [pushToast],
  );

  const refreshAll = useCallback(async () => {
    if (!authenticated || !activeOrgId || !canRead) return;
    setLoading(true);
    setErrorText(null);
    const brFilter = activeBranchId || undefined;
    try {
      const [cfg, brd, lds, cnts, tsks, trls, qts, inb, rq, rpt, rtg] = await Promise.all([
        crmApi.getConfig(activeOrgId),
        crmApi.getBoard(activeOrgId, {
          pipelineId: selectedPipelineId || undefined,
          branchId: brFilter,
          search: search || undefined,
        }),
        crmApi.listLeads(activeOrgId, { branchId: brFilter, search: search || undefined, limit: 80 }),
        crmApi.listContacts(activeOrgId, { branchId: brFilter, search: search || undefined }),
        crmApi.listTasks(activeOrgId, { branchId: brFilter, queue: taskQueue }),
        crmApi.listTrials(activeOrgId, { branchId: brFilter }),
        crmApi.listQuotations(activeOrgId, { branchId: brFilter }),
        crmApi.listInboundInbox(activeOrgId, { branchId: brFilter }),
        crmApi.listReviewQueue(activeOrgId),
        hasPermission('CRM_REPORT_READ')
          ? crmApi.getReportsSummary(activeOrgId, { branchId: brFilter, pipelineId: selectedPipelineId || undefined })
          : Promise.resolve(null),
        crmApi.getRoutingAndSla(activeOrgId),
      ]);

      setPipelines(cfg.pipelines);
      setLostReasons(cfg.lostReasons);
      setCrmExtras({
        customFields: cfg.customFields ?? [],
        sources: cfg.sources ?? [],
        tags: cfg.tags ?? [],
        savedViews: cfg.savedViews ?? [],
      });
      setBoardColumns(brd.columns);
      if (!selectedPipelineId && brd.pipeline?.id) setSelectedPipelineId(brd.pipeline.id);
      setLeads(lds.leads);
      setContacts(cnts.contacts);
      setTasks(tsks.tasks);
      setTrials(trls.trials);
      setQuotations(qts.quotations);
      setCommsData({ events: inb.events, drafts: inb.drafts, reviewQueue: rq.items });
      setReportData(rpt);
      setRoutingConfig(rtg);

      const [plns, pkgs, bnks, trns, mems] = await Promise.all([
        hasPermission('BILLING_READ') || hasPermission('CUSTOMER_READ')
          ? financeApi.listPlans(activeOrgId, activeLegalEntityId || undefined)
          : Promise.resolve([]),
        hasPermission('PT_SCHEDULE_READ')
          ? operationsApi.listPtPackages(activeOrgId, activeLegalEntityId || undefined)
          : Promise.resolve([]),
        hasPermission('TRANSACTIONS_READ')
          ? financeApi.listBankAccounts(activeOrgId, activeLegalEntityId || undefined).catch(() => ({ accounts: [] }))
          : Promise.resolve({ accounts: [] }),
        hasPermission('PT_SCHEDULE_READ')
          ? operationsApi.listTrainers(activeOrgId, brFilter)
          : Promise.resolve({ trainers: [] }),
        hasPermission('ROLE_ASSIGN') || hasPermission('CRM_READ')
          ? ownerApi.listMemberships(activeOrgId).catch(() => [])
          : Promise.resolve([]),
      ]);

      setPlans(plns);
      setPackages(pkgs);
      setBankAccounts((bnks as { accounts?: Array<Record<string, unknown>> }).accounts ?? []);
      setTrainers((trns as { trainers?: Array<Record<string, unknown>> }).trainers ?? []);
      setStaffOptions(
        (mems as Array<{ userId: string; role: string; user?: { name?: string } }>).map((m) => ({
          userId: m.userId,
          name: m.user?.name ?? m.userId,
          role: m.role,
        })),
      );
    } catch (err) {
      setErrorText(err instanceof ApiClientError ? err.message : 'Unable to load CRM workspace.');
    } finally {
      setLoading(false);
    }
  }, [
    authenticated,
    activeOrgId,
    activeBranchId,
    activeLegalEntityId,
    canRead,
    hasPermission,
    search,
    selectedPipelineId,
    taskQueue,
  ]);

  useEffect(() => {
    void refreshAll();
  }, [refreshAll]);

  useEffect(() => {
    if (!selectedContactId || !activeOrgId) {
      setContact360(null);
      return;
    }
    crmApi
      .getContact360(activeOrgId, selectedContactId)
      .then((res) => setContact360(res))
      .catch(() => setContact360(null));
  }, [activeOrgId, selectedContactId]);

  const handleCardDrop = async (toStageId: string) => {
    if (!draggingCard || !activeOrgId || !canMoveStage) return;
    const card = draggingCard;
    setDraggingCard(null);
    try {
      await crmApi.moveLeadStage(activeOrgId, card.id, {
        toStageId,
        expectedVersion: card.version,
      });
      notifyToast({ tone: 'success', title: `${card.title} moved` });
      void refreshAll();
    } catch (err) {
      notifyToast({
        tone: 'error',
        title: 'Move Blocked',
        detail: err instanceof ApiClientError ? err.message : 'Check conversion/required field rules.',
      });
    }
  };

  const leadCols: TableColumn<CrmLeadRowDto>[] = [
    {
      key: 'select',
      header: 'Sel',
      render: (r) => {
        const checked = selectedLeadIds.includes(r.id);
        return (
          <input
            type="checkbox"
            checked={checked}
            onChange={(e) => {
              setSelectedLeadIds((prev) =>
                e.target.checked ? [...prev, r.id] : prev.filter((id) => id !== r.id),
              );
            }}
          />
        );
      },
    },
    {
      key: 'lead',
      header: 'Lead / Prospect',
      render: (r) => (
        <button
          type="button"
          onClick={() => setSelectedLeadId(r.id)}
          style={{ background: 'none', border: 'none', textAlign: 'left', padding: 0, cursor: 'pointer', color: 'var(--forge-ink)' }}
        >
          <div style={{ fontWeight: 800 }}>{r.fullName || r.displayPhone || r.leadNumber}</div>
          <div style={{ fontSize: 11, color: 'var(--forge-ink-muted)' }}>
            {r.leadNumber} • {r.displayPhone ?? 'No phone'} • {r.branch.code}
          </div>
        </button>
      ),
    },
    {
      key: 'stage',
      header: 'Stage & Status',
      render: (r) => (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
          <span style={{ fontWeight: 700, fontSize: 12 }}>{r.currentStage.name}</span>
          <span style={{ fontSize: 11, color: 'var(--forge-ink-muted)' }}>
            {r.status} • {r.originalSource}
          </span>
        </div>
      ),
    },
    {
      key: 'interest',
      header: 'Interest & Value (Est.)',
      render: (r) => (
        <div>
          <div style={{ fontSize: 12 }}>{r.membershipInterest ?? 'General Enquiry'}</div>
          <div className="tabular-nums" style={{ fontSize: 11, fontWeight: 700, color: 'var(--forge-ink-muted)' }}>
            {formatMinorUnits(r.estimatedValue)}
          </div>
        </div>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (r) => (
        <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
          <button type="button" className="forge-btn-secondary" style={{ padding: '4px 8px', fontSize: 11 }} onClick={() => setSelectedLeadId(r.id)}>
            Open 360
          </button>
          <button
            type="button"
            className="forge-btn-secondary"
            style={{ padding: '4px 8px', fontSize: 11 }}
            onClick={() => setTrialModalCtx({ branchId: r.branchId, leadId: r.id, leadLabel: r.fullName || r.leadNumber })}
          >
            Trial
          </button>
          <button
            type="button"
            className="forge-btn-secondary"
            style={{ padding: '4px 8px', fontSize: 11 }}
            onClick={() =>
              setQuoteModalCtx({
                branchId: r.branchId,
                leadId: r.id,
                contactId: r.contactId,
                contactName: r.fullName || r.leadNumber,
              })
            }
          >
            Quote
          </button>
        </div>
      ),
    },
  ];

  const openLeadsCount = leads.filter((l) => l.status === 'OPEN' || l.status === 'QUALIFIED').length;
  const overdueTasksCount = tasks.filter((t) => t.isOverdue).length;
  const activeTrialsCount = trials.filter((t) => t.status === 'CONFIRMED' || t.status === 'REQUESTED').length;

  return (
    <OwnerShell title="CRM Pipeline & Growth" breadcrumbLabel="Phase 5 CRM">
      {!canRead ? (
        <DeniedState
          title="CRM Permission Required"
          description="Your assigned workspace role does not hold CRM_READ permission."
        />
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {/* Toolbar */}
          <div
            className="forge-card"
            style={{
              padding: 14,
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
            }}
          >
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', flex: 1 }}>
              <SearchField value={search} onChange={setSearch} placeholder="Search name, phone, lead..." />
              {pipelines.length > 0 ? (
                <select
                  className="forge-input"
                  style={{ width: 220, whiteSpace: 'nowrap' }}
                  value={selectedPipelineId}
                  onChange={(e) => setSelectedPipelineId(e.target.value)}
                >
                  {pipelines.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              ) : null}
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              <button type="button" className="forge-btn-secondary" onClick={() => void refreshAll()}>
                <RefreshCw size={14} style={{ marginRight: 5 }} /> Refresh
              </button>
              {hasPermission('CRM_IMPORT') ? (
                <button type="button" className="forge-btn-secondary" onClick={() => setCsvModalOpen(true)}>
                  <Upload size={14} style={{ marginRight: 5 }} /> Import CSV
                </button>
              ) : null}
              {hasPermission('CRM_EXPORT') ? (
                <button
                  type="button"
                  className="forge-btn-secondary"
                  onClick={() => void crmApi.downloadLeadsCsv(activeOrgId, activeBranchId || undefined)}
                >
                  <Download size={14} style={{ marginRight: 5 }} /> Export CSV
                </button>
              ) : null}
              {canCreateLead ? (
                <button type="button" className="forge-btn-primary" onClick={() => setNewLeadOpen(true)}>
                  <Plus size={14} style={{ marginRight: 5 }} /> New Lead
                </button>
              ) : null}
            </div>
          </div>

          {/* Summary KPIs */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 12 }}>
            <KpiCard label="Open Leads" value={openLeadsCount} subtext={`${leads.length} total loaded`} />
            <KpiCard
              label="Follow-Up Tasks"
              value={tasks.length}
              subtext={`${overdueTasksCount} overdue SLA alert(s)`}
            />
            <KpiCard label="Scheduled Trials" value={activeTrialsCount} subtext={`${trials.length} total trial records`} />
            <KpiCard
              label="Quotations (Non-Posting)"
              value={quotations.length}
              badge={<StatusBadge status="MOCK_READY" label="0 GL ON QUOTE" />}
              subtext="Zero GL until conversion"
            />
          </div>

          {/* Sub-Navigation Pills */}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {(
              [
                ['KANBAN', 'Kanban'],
                ['LEADS', 'Leads'],
                ['CONTACTS', 'Contacts 360'],
                ['TASKS', 'Tasks & SLA'],
                ['TRIALS', 'Trials'],
                ['QUOTES', 'Quotations'],
                ['COMMS', 'Comms & Classifier'],
                ['REPORTS', 'Reports'],
                ['SETTINGS', 'Pipeline Config'],
              ] as Array<[CrmSubTab, string]>
            ).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                className={subTab === k ? 'forge-btn-primary' : 'forge-btn-secondary'}
                style={{ padding: '7px 12px', fontSize: 12 }}
                onClick={() => setSubTab(k)}
              >
                {lbl}
              </button>
            ))}
          </div>

          {errorText ? <ErrorState message={errorText} onRetry={() => void refreshAll()} /> : null}

          {loading ? (
            <div className="forge-card" style={{ padding: 28, textAlign: 'center', fontSize: 13 }}>
              Loading FORGE CRM workspace...
            </div>
          ) : null}

          {!loading && subTab === 'KANBAN' ? (
            <div style={{ display: 'flex', gap: 12, overflowX: 'auto', paddingBottom: 12 }}>
              {boardColumns.map((col) => (
                <div
                  key={col.stage.id}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => void handleCardDrop(col.stage.id)}
                  className="forge-card"
                  style={{
                    minWidth: 268,
                    maxWidth: 285,
                    flexShrink: 0,
                    padding: 12,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 10,
                    backgroundColor: 'var(--forge-surface-muted)',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                    <div style={{ fontSize: 13, fontWeight: 800 }}>
                      <span
                        style={{
                          display: 'inline-block',
                          width: 9,
                          height: 9,
                          borderRadius: 99,
                          backgroundColor: col.stage.colorHex,
                          marginRight: 6,
                        }}
                      />
                      {col.stage.name}
                    </div>
                    <span style={{ fontSize: 11, fontWeight: 800 }}>{col.totalCount}</span>
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--forge-ink-muted)' }}>
                    Est: {formatMinorUnits(col.totalEstimatedValue)}
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {col.cards.map((card) => (
                      <div
                        key={card.id}
                        draggable={canMoveStage && card.status !== 'CONVERTED'}
                        onDragStart={() => setDraggingCard(card)}
                        onClick={() => setSelectedLeadId(card.id)}
                        className="forge-card"
                        style={{
                          padding: 11,
                          cursor: 'pointer',
                          borderLeft: card.overdue ? '3px solid var(--forge-danger)' : '3px solid var(--forge-lime)',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 5,
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6 }}>
                          <span style={{ fontWeight: 800, fontSize: 13 }}>{card.title}</span>
                          <span style={{ fontSize: 10, fontWeight: 800, color: 'var(--forge-ink-muted)' }}>
                            {card.number}
                          </span>
                        </div>
                        <div style={{ fontSize: 11, color: 'var(--forge-ink-muted)' }}>
                          {card.interest} • {card.source}
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 11 }}>
                          <strong>{formatMinorUnits(card.estimatedValue)}</strong>
                          <span>{card.assignedTo?.name ?? 'Unassigned'}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          ) : null}

          {!loading && subTab === 'LEADS' ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div className="forge-card" style={{ padding: 10, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                  <span style={{ fontSize: 11, fontWeight: 800, color: 'var(--forge-ink-muted)' }}>
                    Saved Views:
                  </span>
                  {crmExtras.savedViews.map((sv) => (
                    <button
                      key={sv.id}
                      type="button"
                      className="forge-btn-secondary"
                      style={{ padding: '4px 9px', fontSize: 11 }}
                      onClick={() => {
                        try {
                          const f = JSON.parse(sv.filterJson || '{}') as { search?: string; pipelineId?: string };
                          if (f.search !== undefined) setSearch(f.search);
                          if (f.pipelineId) setSelectedPipelineId(f.pipelineId);
                          notifyToast({ tone: 'info', title: `Applied view "${sv.name}"` });
                        } catch {
                          // ignore malformed
                        }
                      }}
                    >
                      {sv.name}
                    </button>
                  ))}
                  <input
                    className="forge-input"
                    style={{ width: 145, padding: '4px 8px', fontSize: 11 }}
                    placeholder="Save filter view..."
                    value={savedViewName}
                    onChange={(e) => setSavedViewName(e.target.value)}
                  />
                  <button
                    type="button"
                    className="forge-btn-secondary"
                    style={{ padding: '4px 9px', fontSize: 11 }}
                    onClick={async () => {
                      if (!savedViewName.trim()) return;
                      await crmApi.createSavedView(activeOrgId, {
                        name: savedViewName.trim(),
                        entityType: 'LEADS',
                        filterJson: { search, pipelineId: selectedPipelineId },
                        isShared: true,
                      });
                      setSavedViewName('');
                      notifyToast({ tone: 'success', title: 'Saved CRM View' });
                      void refreshAll();
                    }}
                  >
                    + Save View
                  </button>
                </div>

                {selectedLeadIds.length > 0 ? (
                  <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                    <span style={{ fontSize: 11, fontWeight: 800, color: 'var(--forge-crimson)' }}>
                      {selectedLeadIds.length} selected
                    </span>
                    <select
                      className="forge-select"
                      style={{ width: 155, fontSize: 11, padding: '4px 8px' }}
                      value={bulkAssigneeId}
                      onChange={(e) => setBulkAssigneeId(e.target.value)}
                    >
                      <option value="">Assign owner...</option>
                      {staffOptions.map((s) => (
                        <option key={s.userId} value={s.userId}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      className="forge-btn-primary"
                      style={{ padding: '4px 10px', fontSize: 11 }}
                      disabled={!bulkAssigneeId}
                      onClick={async () => {
                        await crmApi.bulkAssignLeads(activeOrgId, selectedLeadIds, bulkAssigneeId);
                        notifyToast({
                          tone: 'success',
                          title: `Assigned ${selectedLeadIds.length} leads`,
                        });
                        setSelectedLeadIds([]);
                        void refreshAll();
                      }}
                    >
                      Bulk Assign
                    </button>
                    <button
                      type="button"
                      className="forge-btn-secondary"
                      style={{ padding: '4px 8px', fontSize: 11 }}
                      onClick={() => setSelectedLeadIds([])}
                    >
                      Clear
                    </button>
                  </div>
                ) : null}
              </div>

              <DataTable
                rows={leads}
                columns={leadCols}
                rowKey={(r) => r.id}
                emptyTitle="No CRM leads yet"
                emptyDescription="Click New Lead or simulate an inbound WhatsApp enquiry under Comms."
              />
            </div>
          ) : null}

          {!loading && subTab === 'CONTACTS' ? (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 12 }}>
              {contacts.map((c) => (
                <div
                  key={c.id}
                  className="forge-card"
                  style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 6, cursor: 'pointer' }}
                  onClick={() => setSelectedContactId(c.id)}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <strong style={{ fontSize: 14 }}>{c.fullName}</strong>
                    <span style={{ fontSize: 11, color: 'var(--forge-ink-muted)' }}>{c.contactCode}</span>
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--forge-ink-muted)' }}>
                    {c.displayPhone ?? 'No phone'} • {c.email ?? 'No email'}
                  </div>
                  <div style={{ fontSize: 11 }}>
                    Leads: {c._count?.leads ?? 0} • Quotes: {c._count?.quotations ?? 0}
                    {c.customer ? ` • Billing: ${c.customer.customerCode}` : ''}
                  </div>
                </div>
              ))}
            </div>
          ) : null}

          {!loading && subTab === 'TASKS' ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                <div style={{ display: 'flex', gap: 6 }}>
                  {(['ALL', 'OVERDUE', 'TODAY'] as const).map((q) => (
                    <button
                      key={q}
                      type="button"
                      className={taskQueue === q ? 'forge-btn-primary' : 'forge-btn-secondary'}
                      style={{ padding: '5px 10px', fontSize: 11 }}
                      onClick={() => setTaskQueue(q)}
                    >
                      {q}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  className="forge-btn-secondary"
                  style={{ fontSize: 12 }}
                  onClick={async () => {
                    const res = await crmApi.evaluateSla(activeOrgId, activeBranchId || undefined);
                    notifyToast({ tone: 'info', title: `SLA Check Complete`, detail: `${res.escalatedCount} escalated` });
                    void refreshAll();
                  }}
                >
                  Run SLA Breach Check
                </button>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {tasks.map((t) => (
                  <div key={t.id} className="forge-card" style={{ padding: 12, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                    <div>
                      <div style={{ fontWeight: 800, fontSize: 13 }}>{t.title}</div>
                      <div style={{ fontSize: 11, color: t.isOverdue ? 'var(--forge-danger)' : 'var(--forge-ink-muted)' }}>
                        Due: {t.dueAt.slice(0, 16).replace('T', ' ')} • {t.status} • {t.assignedTo?.name ?? 'Unassigned'}
                      </div>
                    </div>
                    {t.status !== 'COMPLETED' ? (
                      <button
                        type="button"
                        className="forge-btn-primary"
                        style={{ padding: '5px 10px', fontSize: 11 }}
                        onClick={async () => {
                          await crmApi.updateTask(activeOrgId, t.id, { status: 'COMPLETED', completionNotes: 'Completed from console' });
                          void refreshAll();
                        }}
                      >
                        Mark Complete
                      </button>
                    ) : null}
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          {!loading && subTab === 'TRIALS' ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {trials.map((tr) => (
                <div key={tr.id} className="forge-card" style={{ padding: 12, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                  <div>
                    <div style={{ fontWeight: 800, fontSize: 13 }}>
                      {tr.lead.fullName || tr.lead.leadNumber} — {tr.trialType.replace(/_/g, ' ')}
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--forge-ink-muted)' }}>
                      {tr.scheduledStartAt.slice(0, 16).replace('T', ' ')} ({tr.durationMinutes}m) • {tr.status}
                      {tr.temporaryPassCode ? ` • Pass: ${tr.temporaryPassCode}` : ''}
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    {tr.status === 'CONFIRMED' || tr.status === 'REQUESTED' ? (
                      <>
                        <button
                          type="button"
                          className="forge-btn-primary"
                          style={{ padding: '4px 9px', fontSize: 11 }}
                          onClick={async () => {
                            await crmApi.updateTrialStatus(activeOrgId, tr.id, { status: 'COMPLETED' });
                            void refreshAll();
                          }}
                        >
                          Completed
                        </button>
                        <button
                          type="button"
                          className="forge-btn-danger"
                          style={{ padding: '4px 9px', fontSize: 11 }}
                          onClick={async () => {
                            await crmApi.updateTrialStatus(activeOrgId, tr.id, { status: 'NO_SHOW' });
                            void refreshAll();
                          }}
                        >
                          No-Show
                        </button>
                      </>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
          ) : null}

          {!loading && subTab === 'QUOTES' ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {quotations.map((q) => (
                <div key={q.id} className="forge-card" style={{ padding: 14, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                  <div>
                    <div style={{ fontWeight: 800, fontSize: 14 }}>
                      {q.quotationNumber} — {q.contact.fullName} ({formatMinorUnits(q.grandTotal)})
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--forge-ink-muted)' }}>
                      Status: <strong>{q.status}</strong> • Valid until {q.expiryDate} • Zero GL until conversion
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="forge-btn-secondary"
                      style={{ padding: '4px 9px', fontSize: 11 }}
                      onClick={() => void crmApi.downloadQuotationPdf(activeOrgId, q.id, q.quotationNumber)}
                    >
                      PDF
                    </button>
                    {hasPermission('INVOICE_WHATSAPP_SEND') ? (
                      <button
                        type="button"
                        className="forge-btn-secondary"
                        style={{ padding: '4px 9px', fontSize: 11 }}
                        onClick={() =>
                          setWaQuoteTarget({
                            documentType: 'QUOTATION',
                            documentId: q.id,
                            documentNumber: q.quotationNumber,
                          })
                        }
                      >
                        Send to WhatsApp
                      </button>
                    ) : null}
                    {q.status === 'DRAFT' && canApproveDiscount ? (
                      <button
                        type="button"
                        className="forge-btn-secondary"
                        style={{ padding: '4px 9px', fontSize: 11 }}
                        onClick={async () => {
                          await crmApi.approveQuotation(activeOrgId, q.id);
                          void refreshAll();
                        }}
                      >
                        Approve
                      </button>
                    ) : null}
                    {q.status !== 'ACCEPTED' && q.status !== 'CONVERTED' && q.status !== 'REJECTED' ? (
                      <button
                        type="button"
                        className="forge-btn-primary"
                        style={{ padding: '4px 9px', fontSize: 11 }}
                        onClick={async () => {
                          await crmApi.acceptQuotation(activeOrgId, q.id);
                          void refreshAll();
                        }}
                      >
                        Mark Accepted
                      </button>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
          ) : null}

          {!loading && subTab === 'COMMS' ? (
            <CrmCommsAndClassifierPanel
              orgId={activeOrgId}
              branches={branches}
              defaultBranchId={activeBranchId || branches[0]?.id || ''}
              events={commsData.events}
              drafts={commsData.drafts}
              reviewQueue={commsData.reviewQueue}
              onRefresh={() => void refreshAll()}
              pushToast={notifyToast}
            />
          ) : null}

          {!loading && subTab === 'REPORTS' ? <CrmReportsPanel report={reportData} /> : null}

          {!loading && subTab === 'SETTINGS' ? (
            <CrmPipelineConfigAndViews
              orgId={activeOrgId}
              branches={branches}
              pipelines={pipelines}
              customFields={crmExtras.customFields}
              sources={crmExtras.sources}
              tags={crmExtras.tags}
              routingConfig={routingConfig}
              canConfigure={hasPermission('PIPELINE_CONFIGURE')}
              onRefresh={() => void refreshAll()}
              pushToast={(msg, tone) => pushToast(msg, tone)}
            />
          ) : null}

          {/* Modals & Drawers */}
          <NewLeadModal
            open={newLeadOpen}
            orgId={activeOrgId}
            branches={branches}
            defaultBranchId={activeBranchId || branches[0]?.id || ''}
            staffOptions={staffOptions}
            onClose={() => setNewLeadOpen(false)}
            onCreated={() => void refreshAll()}
            pushToast={notifyToast}
          />

          <Lead360Drawer
            orgId={activeOrgId}
            legalEntityId={activeLegalEntityId}
            leadId={selectedLeadId}
            lostReasons={lostReasons}
            plans={plans}
            packages={packages}
            bankAccounts={bankAccounts}
            canConvert={canConvert}
            onClose={() => setSelectedLeadId(null)}
            onOpenQuoteModal={(ctx) => setQuoteModalCtx(ctx)}
            onOpenTrialModal={(ctx) => setTrialModalCtx(ctx)}
            onMutated={() => void refreshAll()}
            pushToast={notifyToast}
          />

          {quoteModalCtx ? (
            <QuotationModal
              open={Boolean(quoteModalCtx)}
              orgId={activeOrgId}
              legalEntityId={activeLegalEntityId}
              branchId={quoteModalCtx.branchId}
              leadId={quoteModalCtx.leadId}
              contactId={quoteModalCtx.contactId}
              contactName={quoteModalCtx.contactName}
              plans={plans}
              packages={packages}
              onClose={() => setQuoteModalCtx(null)}
              onCreated={() => void refreshAll()}
              pushToast={notifyToast}
            />
          ) : null}

          {trialModalCtx ? (
            <BookTrialModal
              open={Boolean(trialModalCtx)}
              orgId={activeOrgId}
              legalEntityId={activeLegalEntityId}
              branchId={trialModalCtx.branchId}
              leadId={trialModalCtx.leadId}
              leadLabel={trialModalCtx.leadLabel}
              trainers={trainers}
              onClose={() => setTrialModalCtx(null)}
              onBooked={() => void refreshAll()}
              pushToast={notifyToast}
            />
          ) : null}

          <SendToWhatsappModal
            open={Boolean(waQuoteTarget)}
            orgId={activeOrgId}
            target={waQuoteTarget}
            onClose={() => setWaQuoteTarget(null)}
            pushToast={pushToast}
          />

          <Drawer
            open={Boolean(selectedContactId)}
            title={String((contact360?.contact as Record<string, unknown> | undefined)?.fullName ?? 'Contact 360')}
            onClose={() => setSelectedContactId(null)}
          >
            {contact360 ? (() => {
              const ct = contact360.contact as Record<string, unknown>;
              const ctLeads = (contact360.leads as Array<Record<string, unknown>> | undefined) ?? [];
              const ctTickets = (contact360.supportTickets as Array<Record<string, unknown>> | undefined) ?? [];
              const cfValues = (contact360.customFields as Array<{ fieldKey: string; label: string; valueJson: string | null }> | undefined) ?? [];
              const contactFieldDefs = crmExtras.customFields.filter((f) => f.targetEntity === 'CONTACT');
              return (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12, fontSize: 12 }}>
                  <div className="forge-card" style={{ padding: 12, display: 'grid', gap: 4 }}>
                    <div><strong>Code:</strong> {String(ct.contactCode ?? 'N/A')}</div>
                    <div><strong>Phone:</strong> {String(ct.displayPhone ?? 'None')}</div>
                    <div><strong>Email:</strong> {String(ct.email ?? 'None')}</div>
                    <div>
                      <strong>Consent Global Opt-Out:</strong>{' '}
                      <StatusBadge
                        status={((contact360.consent as Record<string, unknown> | null)?.globalOptOut) ? 'DENIED' : 'ACTIVE'}
                        label={((contact360.consent as Record<string, unknown> | null)?.globalOptOut) ? 'OPTED OUT' : 'ACTIVE'}
                      />
                    </div>
                  </div>
                  <button
                    type="button"
                    className="forge-btn-secondary"
                    onClick={async () => {
                      const curOptOut = Boolean((contact360.consent as Record<string, unknown> | null)?.globalOptOut);
                      await crmApi.updateConsent(activeOrgId, {
                        contactId: selectedContactId,
                        globalOptOut: !curOptOut,
                      });
                      const next = await crmApi.getContact360(activeOrgId, selectedContactId!);
                      setContact360(next);
                    }}
                  >
                    Toggle Opt-Out Consent
                  </button>

                  <div className="forge-card" style={{ padding: 12, display: 'grid', gap: 8 }}>
                    <strong style={{ fontSize: 12 }}>Custom Contact Fields ({contactFieldDefs.length})</strong>
                    {contactFieldDefs.length === 0 ? (
                      <span style={{ color: 'var(--forge-ink-muted)', fontSize: 11 }}>
                        No custom contact fields defined yet — configure custom fields in Pipeline Config.
                      </span>
                    ) : (
                      <>
                        {contactFieldDefs.map((def) => {
                          const existingVal = cfValues.find((v) => v.fieldKey === def.fieldKey)?.valueJson ?? '';
                          const cleanVal = existingVal.startsWith('"') ? existingVal.slice(1, -1) : existingVal;
                          return (
                            <label key={def.id} style={{ display: 'grid', gap: 3 }}>
                              <span>{def.label}</span>
                              <input
                                className="forge-input"
                                value={cfDraftValues[def.fieldKey] ?? cleanVal}
                                onChange={(e) => setCfDraftValues({ ...cfDraftValues, [def.fieldKey]: e.target.value })}
                              />
                            </label>
                          );
                        })}
                        <button
                          type="button"
                          className="forge-btn-primary"
                          style={{ padding: '5px 10px', fontSize: 11 }}
                          onClick={async () => {
                            await crmApi.setCustomFieldValues(activeOrgId, {
                              entityType: 'CONTACT',
                              entityId: selectedContactId!,
                              values: cfDraftValues,
                            });
                            const next = await crmApi.getContact360(activeOrgId, selectedContactId!);
                            setContact360(next);
                            notifyToast({ tone: 'success', title: 'Custom fields saved' });
                          }}
                        >
                          Save Custom Fields
                        </button>
                      </>
                    )}
                  </div>

                  <div className="forge-card" style={{ padding: 12, display: 'grid', gap: 6 }}>
                    <strong>Linked Leads ({ctLeads.length})</strong>
                    {ctLeads.map((l) => (
                      <div key={String(l.id)} style={{ fontSize: 11, display: 'flex', justifyContent: 'space-between' }}>
                        <span>{String(l.leadNumber)} · {String(l.status)}</span>
                        <button
                          type="button"
                          className="forge-btn-secondary"
                          style={{ padding: '2px 7px', fontSize: 10 }}
                          onClick={() => {
                            setSelectedContactId(null);
                            setSelectedLeadId(String(l.id));
                          }}
                        >
                          Inspect Lead
                        </button>
                      </div>
                    ))}
                  </div>

                  <div className="forge-card" style={{ padding: 12, display: 'grid', gap: 6 }}>
                    <strong>Support Tickets ({ctTickets.length})</strong>
                    {ctTickets.length === 0 ? (
                      <span style={{ color: 'var(--forge-ink-muted)', fontSize: 11 }}>No tickets logged.</span>
                    ) : (
                      ctTickets.map((t) => (
                        <div key={String(t.id)} style={{ fontSize: 11, display: 'flex', justifyContent: 'space-between' }}>
                          <span>{String(t.ticketNumber)}: {String(t.subject)}</span>
                          <StatusBadge status={t.status === 'RESOLVED' ? 'ACTIVE' : 'PAUSED'} label={String(t.status)} />
                        </div>
                      ))
                    )}
                  </div>
                </div>
              );
            })() : (
              <div style={{ fontSize: 12 }}>Loading Contact 360...</div>
            )}
          </Drawer>

          <Modal open={csvModalOpen} title="CSV Lead Importer" onClose={() => setCsvModalOpen(false)}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <textarea
                className="forge-input"
                rows={5}
                value={csvText}
                onChange={(e) => setCsvText(e.target.value)}
              />
              {csvPreview ? (
                <div className="forge-card" style={{ padding: 10, fontSize: 12 }}>
                  {csvPreview}
                </div>
              ) : null}
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button
                  type="button"
                  className="forge-btn-secondary"
                  onClick={async () => {
                    const br = activeBranchId || branches[0]?.id;
                    if (!br) return;
                    const res = await crmApi.importCsv(activeOrgId, {
                      branchId: br,
                      fileName: 'ui-import.csv',
                      csvText,
                      dryRun: true,
                    });
                    setCsvPreview(`Dry Run: ${res.totalRows} rows • ${res.createdCount} ready • ${res.skippedDupCount} duplicates • ${res.errorCount} errors`);
                  }}
                >
                  Dry Run Preview
                </button>
                <button
                  type="button"
                  className="forge-btn-primary"
                  onClick={async () => {
                    const br = activeBranchId || branches[0]?.id;
                    if (!br) return;
                    const res = await crmApi.importCsv(activeOrgId, {
                      branchId: br,
                      fileName: `ui-import-${Date.now()}.csv`,
                      csvText,
                      dryRun: false,
                    });
                    notifyToast({ tone: 'success', title: `Imported ${res.createdCount} leads`, detail: `${res.skippedDupCount} duplicates skipped` });
                    setCsvModalOpen(false);
                    setCsvPreview(null);
                    void refreshAll();
                  }}
                >
                  Confirm Import
                </button>
              </div>
            </div>
          </Modal>
        </div>
      )}
    </OwnerShell>
  );
}
