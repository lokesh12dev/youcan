'use client';

import React, { useState } from 'react';
import {
  CheckCircle2,
  FlaskConical,
  Pause,
  Play,
  Plus,
  RefreshCw,
  ShieldBan,
  Trash2,
  Workflow,
} from 'lucide-react';
import { Modal } from '@/components/ui/Overlays';
import { EmptyState, KpiCard, StatusBadge } from '@/components/ui/Primitives';
import { ApiClientError } from '@/lib/api';
import {
  AutomationWorkflowDto,
  CampaignDto,
  ChannelAccountDto,
  communicationApi,
  MessageTemplateDto,
} from '@/lib/communication-api';

export function CampaignsPanel({
  orgId,
  branches,
  channels,
  templates,
  campaigns,
  canCreate,
  canApprove,
  canExecute,
  canCancel,
  onRefresh,
  pushToast,
}: {
  orgId: string;
  branches: Array<{ id: string; code: string; name: string }>;
  channels: ChannelAccountDto[];
  templates: MessageTemplateDto[];
  campaigns: CampaignDto[];
  canCreate: boolean;
  canApprove: boolean;
  canExecute: boolean;
  canCancel: boolean;
  onRefresh: () => void;
  pushToast: (msg: string, tone: 'success' | 'error' | 'info') => void;
}) {
  const [newOpen, setNewOpen] = useState(false);
  const [name, setName] = useState('Summer Renewal Check-In');
  const [purpose, setPurpose] = useState('Send factual expiry or offer reminders to eligible opted-in members');
  const [category, setCategory] = useState('PROMOTIONAL');
  const [segment, setSegment] = useState('ACTIVE_OPTED_IN_MEMBERS');
  const [channelAccountId, setChannelAccountId] = useState('');
  const [branchId, setBranchId] = useState('');
  const [templateVersionId, setTemplateVersionId] = useState('');
  const [customBodyText, setCustomBodyText] = useState('');
  const [selectedDetail, setSelectedDetail] = useState<Awaited<ReturnType<typeof communicationApi.getCampaign>> | null>(null);
  const [busy, setBusy] = useState(false);

  const handlePreviewCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const chId = channelAccountId || channels[0]?.id;
    if (!chId) return;
    setBusy(true);
    try {
      const res = await communicationApi.createCampaignPreview(orgId, {
        name: name.trim(),
        purpose: purpose.trim(),
        category,
        channelAccountId: chId,
        branchId: branchId || undefined,
        templateVersionId: templateVersionId || undefined,
        customBodyText: templateVersionId ? undefined : customBodyText.trim() || 'Hi {{MemberName}}, friendly update from {{GymName}}.',
        audienceFilter: { segment, branchId: branchId || undefined, expiryWithinDays: 14 },
      });
      setNewOpen(false);
      setSelectedDetail({ campaign: res.campaign, analyticsSummary: {} });
      pushToast(`Campaign preview built: ${res.campaign.eligibleCount} eligible, ${res.campaign.suppressedCount} suppressed.`, 'success');
      onRefresh();
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : 'Preview creation failed.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div className="forge-card" style={{ padding: 14, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
        <div>
          <h3 style={{ margin: 0, fontSize: 15, fontWeight: 900 }}>Targeted Eligible Campaigns</h3>
          <div style={{ fontSize: 12, color: 'var(--forge-ink-muted)' }}>
            Strict consent &amp; STOP suppression screening with dry-run audit before approval or execution.
          </div>
        </div>
        {canCreate ? (
          <button type="button" className="forge-btn-primary" style={{ display: 'inline-flex', gap: 5, alignItems: 'center' }} onClick={() => setNewOpen(true)}>
            <Plus size={14} /> Build Audience Preview
          </button>
        ) : null}
      </div>

      {campaigns.length === 0 ? (
        <EmptyState title="No Campaigns Built" description="Create an eligible audience campaign preview to filter consented contacts cleanly." />
      ) : (
        <div className="forge-split-grid">
          {campaigns.map((c) => (
            <div key={c.id} className="forge-card" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <strong style={{ fontSize: 14 }}>{c.name}</strong>
                <StatusBadge
                  status={c.status === 'COMPLETED' || c.status === 'APPROVED' ? 'ACTIVE' : c.status === 'CANCELLED' ? 'DENIED' : 'SETUP'}
                  label={c.status}
                />
              </div>
              <div style={{ fontSize: 12, color: 'var(--forge-ink-muted)' }}>{c.purpose}</div>
              <div style={{ fontSize: 12 }}>
                Candidates: <strong>{c.totalCandidateCount}</strong> • Eligible: <strong>{c.eligibleCount}</strong> • Suppressed: <strong>{c.suppressedCount}</strong>
              </div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="forge-btn-secondary"
                  style={{ padding: '4px 8px', fontSize: 11 }}
                  onClick={async () => {
                    const d = await communicationApi.getCampaign(orgId, c.id);
                    setSelectedDetail(d);
                  }}
                >
                  Recipients
                </button>
                {c.status === 'PENDING_APPROVAL' && canApprove ? (
                  <button
                    type="button"
                    className="forge-btn-primary"
                    style={{ padding: '4px 8px', fontSize: 11 }}
                    onClick={async () => {
                      await communicationApi.decideCampaign(orgId, c.id, 'APPROVE', 'Approved from Web Console');
                      pushToast('Campaign approved.', 'success');
                      onRefresh();
                    }}
                  >
                    Approve
                  </button>
                ) : null}
                {(c.status === 'APPROVED' || c.status === 'PAUSED') && canExecute ? (
                  <button
                    type="button"
                    className="forge-btn-primary"
                    style={{ padding: '4px 8px', fontSize: 11, display: 'inline-flex', gap: 4, alignItems: 'center' }}
                    onClick={async () => {
                      await communicationApi.decideCampaign(orgId, c.id, 'EXECUTE');
                      pushToast('Campaign queued/executed safely.', 'success');
                      onRefresh();
                    }}
                  >
                    <Play size={11} /> Execute
                  </button>
                ) : null}
                {c.status !== 'COMPLETED' && c.status !== 'CANCELLED' && canCancel ? (
                  <button
                    type="button"
                    className="forge-btn-secondary"
                    style={{ padding: '4px 8px', fontSize: 11 }}
                    onClick={async () => {
                      await communicationApi.decideCampaign(orgId, c.id, 'CANCEL', 'Cancelled by operator');
                      pushToast('Campaign cancelled.', 'info');
                      onRefresh();
                    }}
                  >
                    Cancel
                  </button>
                ) : null}
              </div>
            </div>
          ))}
        </div>
      )}

      {selectedDetail ? (
        <div className="forge-card" style={{ padding: 14, overflowX: 'auto' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <h4 style={{ margin: 0, fontSize: 13, fontWeight: 800 }}>Audience Preview — {selectedDetail.campaign.name}</h4>
            <button type="button" className="forge-btn-secondary" style={{ padding: '3px 8px', fontSize: 11 }} onClick={() => setSelectedDetail(null)}>Close</button>
          </div>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
            <thead>
              <tr style={{ textAlign: 'left', borderBottom: '1px solid var(--forge-border)' }}>
                <th style={{ padding: '6px 8px' }}>Recipient</th>
                <th style={{ padding: '6px 8px' }}>Address / JID</th>
                <th style={{ padding: '6px 8px' }}>Eligibility</th>
                <th style={{ padding: '6px 8px' }}>Delivery State</th>
                <th style={{ padding: '6px 8px' }}>Suppression / Note</th>
              </tr>
            </thead>
            <tbody>
              {selectedDetail.campaign.recipients.map((r) => (
                <tr key={r.id} style={{ borderBottom: '1px solid var(--forge-border)' }}>
                  <td style={{ padding: '6px 8px', fontWeight: 700 }}>{r.recipientName}</td>
                  <td style={{ padding: '6px 8px' }}>{r.recipientAddress}</td>
                  <td style={{ padding: '6px 8px' }}>
                    <StatusBadge status={r.eligibilityStatus === 'ELIGIBLE' ? 'ACTIVE' : 'DENIED'} label={r.eligibilityStatus} />
                  </td>
                  <td style={{ padding: '6px 8px' }}>{r.deliveryState}</td>
                  <td style={{ padding: '6px 8px', color: 'var(--forge-ink-muted)' }}>{r.suppressionReason ?? 'Eligible'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      <Modal open={newOpen} title="Build Eligible Campaign Audience Preview" onClose={() => setNewOpen(false)}>
        <form onSubmit={handlePreviewCreate} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <label style={{ fontSize: 12, fontWeight: 700 }}>
            Campaign Name
            <input type="text" className="forge-input" style={{ marginTop: 4 }} value={name} onChange={(e) => setName(e.target.value)} required />
          </label>
          <label style={{ fontSize: 12, fontWeight: 700 }}>
            Purpose
            <input type="text" className="forge-input" style={{ marginTop: 4 }} value={purpose} onChange={(e) => setPurpose(e.target.value)} required />
          </label>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <label style={{ fontSize: 12, fontWeight: 700 }}>
              Segment
              <select className="forge-select" style={{ marginTop: 4 }} value={segment} onChange={(e) => setSegment(e.target.value)}>
                <option value="ACTIVE_OPTED_IN_MEMBERS">Active Opted-In Members</option>
                <option value="EXPIRING_MEMBERSHIPS">Expiring Memberships</option>
                <option value="OUTSTANDING_BALANCES">Outstanding Balances</option>
                <option value="CONFIRMED_TRIALS">Confirmed Trials</option>
                <option value="OPEN_FOLLOWUPS">Open Lead Follow-ups</option>
                <option value="EXPLICIT_CONTACTS">All Active Contacts (Screened)</option>
              </select>
            </label>
            <label style={{ fontSize: 12, fontWeight: 700 }}>
              Category
              <select className="forge-select" style={{ marginTop: 4 }} value={category} onChange={(e) => setCategory(e.target.value)}>
                <option value="PROMOTIONAL">PROMOTIONAL (Strict Opt-In)</option>
                <option value="MEMBERSHIP">MEMBERSHIP</option>
                <option value="FINANCIAL">FINANCIAL</option>
              </select>
            </label>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <label style={{ fontSize: 12, fontWeight: 700 }}>
              Channel
              <select className="forge-select" style={{ marginTop: 4 }} value={channelAccountId} onChange={(e) => setChannelAccountId(e.target.value)}>
                {channels.map((ch) => <option key={ch.id} value={ch.id}>{ch.displayName}</option>)}
              </select>
            </label>
            <label style={{ fontSize: 12, fontWeight: 700 }}>
              Branch Scope
              <select className="forge-select" style={{ marginTop: 4 }} value={branchId} onChange={(e) => setBranchId(e.target.value)}>
                <option value="">All Branches</option>
                {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
            </label>
          </div>
          <label style={{ fontSize: 12, fontWeight: 700 }}>
            Approved Template (Optional)
            <select className="forge-select" style={{ marginTop: 4 }} value={templateVersionId} onChange={(e) => setTemplateVersionId(e.target.value)}>
              <option value="">Use Custom Message Body</option>
              {templates
                .filter((t) => t.status === 'APPROVED' && t.versions[0])
                .map((t) => (
                  <option key={t.id} value={t.versions[0].id}>
                    [{t.language}] {t.name} (v{t.currentVersion})
                  </option>
                ))}
            </select>
          </label>
          {!templateVersionId ? (
            <label style={{ fontSize: 12, fontWeight: 700 }}>
              Message Copy (deterministic placeholders allowed)
              <textarea className="forge-input" rows={3} style={{ marginTop: 4 }} value={customBodyText} onChange={(e) => setCustomBodyText(e.target.value)} placeholder="Hi {{MemberName}}, check out our new strength schedule at {{BranchName}}!" />
            </label>
          ) : null}
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <button type="button" className="forge-btn-secondary" onClick={() => setNewOpen(false)}>Cancel</button>
            <button type="submit" className="forge-btn-primary" disabled={busy}>{busy ? 'Screening...' : 'Run Suppression Preview'}</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

export function WorkflowsPanel({
  orgId,
  workflows,
  executions = [],
  canApprove,
  onRefresh,
  pushToast,
}: {
  orgId: string;
  workflows: AutomationWorkflowDto[];
  executions: Array<{
    id: string;
    triggerEvent: string;
    entityType: string;
    status: string;
    isDryRun: boolean;
    stopReason: string | null;
    startedAt?: string;
    createdAt?: string;
    workflow: { code: string; name: string };
    steps: Array<{ stepOrder: number; actionType: string; status: string }>;
  }>;
  canApprove: boolean;
  onRefresh: () => void;
  pushToast: (msg: string, tone: 'success' | 'error' | 'info') => void;
}) {
  const [dryTrace, setDryTrace] = useState<{
    wfName: string;
    result: Awaited<ReturnType<typeof communicationApi.testWorkflow>>;
  } | null>(null);
  const [builderOpen, setBuilderOpen] = useState(false);
  const [wfCode, setWfCode] = useState('');
  const [wfName, setWfName] = useState('');
  const [wfTrigger, setWfTrigger] = useState('INBOUND_MESSAGE');
  const [wfDelay, setWfDelay] = useState('0');
  const [wfSteps, setWfSteps] = useState<Array<{ actionType: string; configNote: string }>>([
    { actionType: 'SEND_TEMPLATE', configNote: 'Welcome & studio hours' },
    { actionType: 'CREATE_CRM_TASK', configNote: 'Follow up within 2h' },
  ]);
  const [savingWf, setSavingWf] = useState(false);

  const handleSaveWorkflow = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!wfCode.trim() || !wfName.trim() || wfSteps.length === 0) return;
    setSavingWf(true);
    try {
      await communicationApi.upsertWorkflow(orgId, {
        code: wfCode.trim(),
        name: wfName.trim(),
        description: `Visual workflow triggered on ${wfTrigger} (${wfSteps.length} steps)`,
        triggerEvent: wfTrigger,
        delayMinutes: Number(wfDelay) || 0,
        isActive: true,
        actions: wfSteps.map((s) => ({
          actionType: s.actionType,
          config: { note: s.configNote },
        })),
      });
      setBuilderOpen(false);
      setWfCode('');
      setWfName('');
      pushToast('Automation workflow published cleanly.', 'success');
      onRefresh();
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : 'Unable to save workflow.', 'error');
    } finally {
      setSavingWf(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div className="forge-card" style={{ padding: 14, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
        <div>
          <h3 style={{ margin: 0, fontSize: 15, fontWeight: 900, display: 'flex', alignItems: 'center', gap: 6 }}>
            <Workflow size={16} /> Visual Workflow Studio &amp; Versioned Automations
          </h3>
          <div style={{ fontSize: 12, color: 'var(--forge-ink-muted)', marginTop: 4 }}>
            Trigger → Conditions → Ordered Steps → Delay → Stop Conditions with idempotent loop guards &amp; Dry-Run Test Mode.
          </div>
        </div>
        {canApprove ? (
          <button
            type="button"
            className="forge-btn-primary"
            style={{ display: 'inline-flex', gap: 5, alignItems: 'center', padding: '7px 12px', fontSize: 12 }}
            onClick={() => setBuilderOpen(true)}
          >
            <Plus size={14} /> New Visual Workflow
          </button>
        ) : null}
      </div>

      <div className="forge-split-grid">
        {workflows.map((wf) => {
          const latest = wf.versions[0];
          const actions = latest ? (JSON.parse(latest.actionsJson || '[]') as Array<{ actionType: string }>) : [];
          return (
            <div key={wf.id} className="forge-card" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <strong style={{ fontSize: 13 }}>{wf.name}</strong>
                <StatusBadge
                  status={wf.isPaused ? 'PAUSED' : wf.isActive ? 'ACTIVE' : 'UNCONFIGURED'}
                  label={wf.isPaused ? 'PAUSED' : `LIVE v${wf.currentVersion}`}
                />
              </div>
              <div style={{ fontSize: 11, color: 'var(--forge-ink-muted)' }}>
                {wf.description}
              </div>
              {latest ? (
                <div style={{ fontSize: 11, backgroundColor: 'var(--forge-surface-muted)', padding: 8, borderRadius: 8 }}>
                  <div><strong>Trigger:</strong> {latest.triggerEvent} • Delay: {latest.delayMinutes}m</div>
                  <div><strong>Actions:</strong> {actions.map((a) => a.actionType).join(' → ')}</div>
                </div>
              ) : null}

              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="forge-btn-primary"
                  style={{ padding: '4px 9px', fontSize: 11, display: 'inline-flex', gap: 4, alignItems: 'center' }}
                  onClick={async () => {
                    const res = await communicationApi.testWorkflow(orgId, wf.id, {
                      samplePayload: { invoiceType: 'MEMBERSHIP', notRenewed: true, trialStatus: 'CONFIRMED' },
                    });
                    setDryTrace({ wfName: wf.name, result: res });
                    pushToast('Dry-run test completed (0 messages sent).', 'success');
                    onRefresh();
                  }}
                >
                  <FlaskConical size={12} /> Test Mode (Dry-Run)
                </button>
                {canApprove ? (
                  <button
                    type="button"
                    className="forge-btn-secondary"
                    style={{ padding: '4px 9px', fontSize: 11, display: 'inline-flex', gap: 4, alignItems: 'center' }}
                    onClick={async () => {
                      await communicationApi.pauseWorkflow(orgId, wf.id, !wf.isPaused);
                      pushToast(wf.isPaused ? 'Workflow resumed.' : 'Workflow paused.', 'info');
                      onRefresh();
                    }}
                  >
                    {wf.isPaused ? <Play size={12} /> : <Pause size={12} />} {wf.isPaused ? 'Resume' : 'Pause'}
                  </button>
                ) : null}
              </div>
            </div>
          );
        })}
      </div>

      <Modal open={Boolean(dryTrace)} title={`Dry-Run Execution Trace — ${dryTrace?.wfName ?? ''}`} onClose={() => setDryTrace(null)}>
        {dryTrace ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, fontSize: 12 }}>
            <div style={{ padding: 8, borderRadius: 8, backgroundColor: 'var(--forge-surface-muted)', fontWeight: 700 }}>
              Zero Real Messages Sent • Conditions Matched: {String(dryTrace.result.conditionsEvaluated.matched)}
            </div>
            {dryTrace.result.plannedActions.map((act, idx) => (
              <div key={`${act.actionType}-${idx}`} className="forge-card" style={{ padding: 10 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <strong>{act.actionType}</strong>
                  <StatusBadge status={act.wouldExecute ? 'ACTIVE' : 'PAUSED'} label={act.wouldExecute ? 'WOULD EXECUTE' : 'SKIPPED'} />
                </div>
                {act.suppressedReason ? <div style={{ color: 'var(--forge-danger)', marginTop: 4 }}>{act.suppressedReason}</div> : null}
                {act.renderedPreview ? <div style={{ marginTop: 4, color: 'var(--forge-ink-muted)' }}>{act.renderedPreview}</div> : null}
              </div>
            ))}
          </div>
        ) : null}
      </Modal>

      <Modal open={builderOpen} title="Visual Workflow Studio — Build Ordered Flow" onClose={() => setBuilderOpen(false)}>
        <form onSubmit={handleSaveWorkflow} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            <label style={{ fontSize: 12, fontWeight: 700 }}>
              Workflow Code
              <input className="forge-input" style={{ marginTop: 4 }} placeholder="WF_TRIAL_NURTURE" value={wfCode} onChange={(e) => setWfCode(e.target.value)} required />
            </label>
            <label style={{ fontSize: 12, fontWeight: 700 }}>
              Name
              <input className="forge-input" style={{ marginTop: 4 }} placeholder="Trial Day Nurture Flow" value={wfName} onChange={(e) => setWfName(e.target.value)} required />
            </label>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 8 }}>
            <label style={{ fontSize: 12, fontWeight: 700 }}>
              Trigger Event
              <select className="forge-select" style={{ marginTop: 4 }} value={wfTrigger} onChange={(e) => setWfTrigger(e.target.value)}>
                <option value="INBOUND_MESSAGE">INBOUND_MESSAGE (WhatsApp / IG)</option>
                <option value="LEAD_CREATED">LEAD_CREATED</option>
                <option value="STAGE_CHANGED">STAGE_CHANGED</option>
                <option value="TRIAL_BOOKED">TRIAL_BOOKED</option>
                <option value="INVOICE_DUE">INVOICE_DUE</option>
              </select>
            </label>
            <label style={{ fontSize: 12, fontWeight: 700 }}>
              Delay (mins)
              <input type="number" min={0} className="forge-input" style={{ marginTop: 4 }} value={wfDelay} onChange={(e) => setWfDelay(e.target.value)} />
            </label>
          </div>

          <div style={{ fontSize: 12, fontWeight: 800, marginTop: 4 }}>Ordered Workflow Steps ({wfSteps.length})</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {wfSteps.map((st, idx) => (
              <div key={idx} className="forge-card" style={{ padding: 8, display: 'flex', gap: 6, alignItems: 'center' }}>
                <span style={{ fontSize: 11, fontWeight: 900, minWidth: 22 }}>#{idx + 1}</span>
                <select
                  className="forge-select"
                  style={{ width: 175, fontSize: 11 }}
                  value={st.actionType}
                  onChange={(e) => {
                    const next = [...wfSteps];
                    next[idx] = { ...st, actionType: e.target.value };
                    setWfSteps(next);
                  }}
                >
                  <option value="SEND_TEMPLATE">SEND_TEMPLATE</option>
                  <option value="CREATE_CRM_TASK">CREATE_CRM_TASK</option>
                  <option value="ASSIGN_ROUND_ROBIN">ASSIGN_ROUND_ROBIN</option>
                  <option value="TAG_CONVERSATION">TAG_CONVERSATION</option>
                  <option value="OPEN_TICKET">OPEN_TICKET</option>
                </select>
                <input
                  className="forge-input"
                  style={{ flex: 1, fontSize: 11 }}
                  value={st.configNote}
                  onChange={(e) => {
                    const next = [...wfSteps];
                    next[idx] = { ...st, configNote: e.target.value };
                    setWfSteps(next);
                  }}
                  placeholder="Step action note or template hint"
                />
                {wfSteps.length > 1 ? (
                  <button
                    type="button"
                    className="forge-btn-secondary"
                    style={{ padding: '4px 6px' }}
                    onClick={() => setWfSteps(wfSteps.filter((_, i) => i !== idx))}
                  >
                    <Trash2 size={12} />
                  </button>
                ) : null}
              </div>
            ))}
          </div>
          <button
            type="button"
            className="forge-btn-secondary"
            style={{ fontSize: 11, padding: '5px 10px', alignSelf: 'flex-start' }}
            onClick={() => setWfSteps([...wfSteps, { actionType: 'CREATE_CRM_TASK', configNote: 'Follow-up check' }])}
          >
            + Add Step Node
          </button>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 6 }}>
            <button type="button" className="forge-btn-secondary" onClick={() => setBuilderOpen(false)}>Cancel</button>
            <button type="submit" className="forge-btn-primary" disabled={savingWf}>
              {savingWf ? 'Publishing...' : 'Publish Workflow Version'}
            </button>
          </div>
        </form>
      </Modal>

      <div className="forge-card" style={{ padding: 14, overflowX: 'auto' }}>
        <h4 style={{ margin: '0 0 8px', fontSize: 13, fontWeight: 800 }}>Recent Automation Executions</h4>
        {executions.length === 0 ? (
          <div style={{ fontSize: 12, color: 'var(--forge-ink-muted)' }}>No workflow executions recorded yet. Use Test Mode above to run a dry-run trace.</div>
        ) : (
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
            <thead>
              <tr style={{ textAlign: 'left', borderBottom: '1px solid var(--forge-border)' }}>
                <th style={{ padding: '6px 8px' }}>Workflow</th>
                <th style={{ padding: '6px 8px' }}>Trigger</th>
                <th style={{ padding: '6px 8px' }}>Status</th>
                <th style={{ padding: '6px 8px' }}>Steps</th>
                <th style={{ padding: '6px 8px' }}>Time</th>
              </tr>
            </thead>
            <tbody>
              {executions.map((ex) => (
                <tr key={ex.id} style={{ borderBottom: '1px solid var(--forge-border)' }}>
                  <td style={{ padding: '6px 8px', fontWeight: 700 }}>{ex.workflow.name}</td>
                  <td style={{ padding: '6px 8px' }}>{ex.triggerEvent}</td>
                  <td style={{ padding: '6px 8px' }}>
                    <StatusBadge status={ex.isDryRun ? 'SETUP' : 'ACTIVE'} label={ex.isDryRun ? 'DRY_RUN' : ex.status} />
                  </td>
                  <td style={{ padding: '6px 8px' }}>{(ex.steps ?? []).map((s) => s.actionType).join(', ')}</td>
                  <td style={{ padding: '6px 8px', color: 'var(--forge-ink-muted)' }}>
                    {ex.startedAt || ex.createdAt ? new Date(ex.startedAt || ex.createdAt || '').toLocaleString() : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

export function QueueConsentSlaPanel({
  orgId,
  queueData,
  consentData,
  analytics,
  canRetry,
  canConsentManage,
  onRefresh,
  pushToast,
}: {
  orgId: string;
  queueData: Awaited<ReturnType<typeof communicationApi.listQueue>> | null;
  consentData: Awaited<ReturnType<typeof communicationApi.listConsent>> | null;
  analytics: Awaited<ReturnType<typeof communicationApi.getAnalytics>> | null;
  canRetry: boolean;
  canConsentManage: boolean;
  onRefresh: () => void;
  pushToast: (msg: string, tone: 'success' | 'error' | 'info') => void;
}) {
  const [optPhrase, setOptPhrase] = useState('Message anupadhinga vendam');
  const [optEval, setOptEval] = useState<{ status: string; normalizedReason: string } | null>(null);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* Factual SLA & Delivery Analytics */}
      {analytics ? (
        <div className="forge-card" style={{ padding: 14 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
            <h3 style={{ margin: 0, fontSize: 15, fontWeight: 900 }}>SLA &amp; Verified Delivery Telemetry</h3>
            <span style={{ fontSize: 11, color: 'var(--forge-ink-muted)' }}>{analytics.disclosure}</span>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 10 }}>
            <KpiCard label="Total Conversations" value={analytics.summary.totalConversations} subtext={`${analytics.summary.openConversations} open`} />
            <KpiCard label="Unanswered Open" value={analytics.summary.unansweredConversations} subtext="Awaiting first human reply" />
            <KpiCard label="Avg First Human Reply" value={`${analytics.summary.avgFirstHumanResponseSec}s`} subtext="Excludes automated drafts" />
            <KpiCard label="WA Leads Converted" value={analytics.summary.whatsAppLeadsConverted} subtext="Verified WON conversions" />
          </div>
        </div>
      ) : null}

      {/* Outbound Queue & Unknown Dead-Letter Reconciliation */}
      <div className="forge-card" style={{ padding: 14, overflowX: 'auto' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
          <h4 style={{ margin: 0, fontSize: 14, fontWeight: 800 }}>Durable Outbox Queue &amp; Unknown Outcome Reconciliation</h4>
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              type="button"
              className="forge-btn-secondary"
              style={{ padding: '5px 10px', fontSize: 11 }}
              onClick={async () => {
                const res = await communicationApi.syncInvoiceReminders(orgId);
                pushToast(`Synced invoice reminders: ${res.queuedCount} queued, ${res.cancelledCount} obsolete cancelled.`, 'success');
                onRefresh();
              }}
            >
              Sync Due Invoice Reminders
            </button>
            <button
              type="button"
              className="forge-btn-primary"
              style={{ padding: '5px 10px', fontSize: 11, display: 'inline-flex', gap: 4, alignItems: 'center' }}
              onClick={async () => {
                const res = await communicationApi.processQueue(orgId, 25);
                pushToast(`Processed ${res.processedCount} pending queue job(s).`, 'success');
                onRefresh();
              }}
            >
              <RefreshCw size={12} /> Process Pending Queue
            </button>
          </div>
        </div>

        {(queueData?.jobs ?? []).length === 0 ? (
          <EmptyState title="Queue Clear" description="No outbound communication jobs queued yet." />
        ) : (
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
            <thead>
              <tr style={{ textAlign: 'left', borderBottom: '1px solid var(--forge-border)' }}>
                <th style={{ padding: '6px 8px' }}>Recipient</th>
                <th style={{ padding: '6px 8px' }}>Category</th>
                <th style={{ padding: '6px 8px' }}>Status</th>
                <th style={{ padding: '6px 8px' }}>Preview</th>
                <th style={{ padding: '6px 8px' }}>Reconciliation</th>
              </tr>
            </thead>
            <tbody>
              {(queueData?.jobs ?? []).map((j) => (
                <tr key={j.id} style={{ borderBottom: '1px solid var(--forge-border)' }}>
                  <td style={{ padding: '6px 8px', fontWeight: 700 }}>{j.recipientAddress}</td>
                  <td style={{ padding: '6px 8px' }}>{j.messageCategory}</td>
                  <td style={{ padding: '6px 8px' }}>
                    <StatusBadge
                      status={j.status === 'COMPLETED' ? 'ACTIVE' : j.status === 'FAILED' || j.status === 'CANCELLED' ? 'DENIED' : j.status === 'UNKNOWN_REVIEW' ? 'PAUSED' : 'SETUP'}
                      label={j.status}
                    />
                  </td>
                  <td style={{ padding: '6px 8px', color: 'var(--forge-ink-muted)', maxWidth: 280 }}>
                    {j.previewText}
                    {j.suppressedReason ? ` (${j.suppressedReason})` : ''}
                    {j.lastError ? ` [${j.lastError}]` : ''}
                  </td>
                  <td style={{ padding: '6px 8px' }}>
                    {(j.status === 'UNKNOWN_REVIEW' || j.status === 'FAILED') && canRetry ? (
                      <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          className="forge-btn-secondary"
                          style={{ padding: '2px 7px', fontSize: 10 }}
                          onClick={async () => {
                            await communicationApi.reconcileJob(orgId, j.id, 'CONFIRMED_SENT', 'Confirmed delivered manually');
                            pushToast('Marked SENT cleanly.', 'success');
                            onRefresh();
                          }}
                        >
                          Confirm Sent
                        </button>
                        <button
                          type="button"
                          className="forge-btn-primary"
                          style={{ padding: '2px 7px', fontSize: 10 }}
                          onClick={async () => {
                            await communicationApi.reconcileJob(orgId, j.id, 'CONFIRMED_NOT_SENT_RETRY', 'Confirmed safe retry');
                            pushToast('Re-queued cleanly.', 'success');
                            onRefresh();
                          }}
                        >
                          Retry Safely
                        </button>
                      </div>
                    ) : (
                      <span style={{ color: 'var(--forge-ink-muted)' }}>—</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Consent & Multilingual STOP Suppressions */}
      <div className="forge-card" style={{ padding: 14 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 10 }}>
          <h4 style={{ margin: 0, fontSize: 14, fontWeight: 800, display: 'flex', gap: 6, alignItems: 'center' }}>
            <ShieldBan size={15} /> Consent Ledger &amp; STOP Suppression Shield
          </h4>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <input
              type="text"
              className="forge-input"
              style={{ fontSize: 11, width: 220 }}
              value={optPhrase}
              onChange={(e) => setOptPhrase(e.target.value)}
              placeholder="Test STOP phrase..."
            />
            <button
              type="button"
              className="forge-btn-secondary"
              style={{ fontSize: 11 }}
              onClick={async () => {
                const res = await communicationApi.evaluateOptOutText(orgId, optPhrase);
                setOptEval(res);
              }}
            >
              Test Multilingual STOP
            </button>
          </div>
        </div>
        {optEval ? (
          <div style={{ marginBottom: 10, padding: 8, borderRadius: 8, backgroundColor: 'var(--forge-surface-muted)', fontSize: 12 }}>
            Result: <strong>{optEval.status}</strong> — {optEval.normalizedReason}
          </div>
        ) : null}

        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {(consentData?.suppressions ?? []).map((s) => (
            <div
              key={s.id}
              style={{
                padding: 8,
                borderRadius: 8,
                backgroundColor: 'var(--forge-surface-muted)',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: 8,
                fontSize: 12,
              }}
            >
              <div>
                <strong>{s.contact?.fullName ?? s.customer?.fullName ?? s.normalizedPhone ?? s.externalJid}</strong>{' '}
                <StatusBadge status={s.isActive ? 'DENIED' : 'ACTIVE'} label={s.isActive ? 'SUPPRESSED' : 'LIFTED'} />
                <div style={{ fontSize: 11, color: 'var(--forge-ink-muted)' }}>
                  {s.reason} • Phone: {s.normalizedPhone ?? s.externalJid ?? '—'}
                </div>
              </div>
              {s.isActive && canConsentManage ? (
                <button
                  type="button"
                  className="forge-btn-secondary"
                  style={{ padding: '4px 8px', fontSize: 11, display: 'inline-flex', gap: 4, alignItems: 'center' }}
                  onClick={async () => {
                    await communicationApi.recordConsentDecision(orgId, {
                      contactId: s.contactId ?? undefined,
                      customerId: s.customerId ?? undefined,
                      scope: 'OPERATIONAL',
                      action: 'LIFT_SUPPRESSION',
                      overrideManualReconsent: true,
                      reason: 'Explicit verified member re-consent',
                    });
                    pushToast('Suppression update recorded.', 'info');
                    onRefresh();
                  }}
                >
                  <CheckCircle2 size={11} /> Audit Re-Consent
                </button>
              ) : null}
            </div>
          ))}
          {(consentData?.suppressions ?? []).length === 0 ? (
            <div style={{ fontSize: 12, color: 'var(--forge-ink-muted)' }}>No active STOP suppressions recorded yet.</div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
