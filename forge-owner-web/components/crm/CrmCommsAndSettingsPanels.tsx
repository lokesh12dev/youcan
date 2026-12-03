'use client';

import React, { useState } from 'react';
import { ApiClientError } from '@/lib/api';
import { crmApi } from '@/lib/crm-api';
import { formatMinorUnits, MoneyValue } from '@/lib/money';
import { KpiCard, StatusBadge } from '../ui/Primitives';

interface BranchRef {
  id: string;
  code: string;
  name: string;
}

export function CrmCommsAndClassifierPanel({
  orgId,
  branches,
  defaultBranchId,
  events,
  drafts,
  reviewQueue,
  onRefresh,
  pushToast,
}: {
  orgId: string;
  branches: BranchRef[];
  defaultBranchId: string;
  events: Array<Record<string, unknown>>;
  drafts: Array<Record<string, unknown>>;
  reviewQueue: Array<Record<string, unknown>>;
  onRefresh: () => void;
  pushToast: (t: { tone: 'success' | 'error' | 'info'; title: string; detail?: string }) => void;
}) {
  const [channel, setChannel] = useState<'WHATSAPP_MOCK' | 'INSTAGRAM_MOCK' | 'WEB_FORM'>('WHATSAPP_MOCK');
  const [branchId, setBranchId] = useState(defaultBranchId || branches[0]?.id || '');
  const [senderRawId, setSenderRawId] = useState('919840011122@c.us');
  const [senderDisplayName, setSenderDisplayName] = useState('Arjun Mehta');
  const [bodyText, setBodyText] = useState('Hi, how much for a three-month membership?');
  const [busy, setBusy] = useState(false);

  const handleSimulate = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await crmApi.simulateInbound(orgId, {
        channel,
        branchId: branchId || branches[0]?.id,
        channelAccountId: channel === 'WHATSAPP_MOCK' ? 'openwa-mock-branch' : 'ig-mock-branch',
        providerEventId: `sim-${Date.now()}`,
        senderRawId: senderRawId.trim(),
        senderDisplayName: senderDisplayName.trim() || undefined,
        bodyText,
      });
      const cls = res.classification as { detectedIntent?: string; confidenceScore?: number } | undefined;
      pushToast({
        tone: 'success',
        title: `Simulated ${channel} Ingested`,
        detail: `Intent: ${cls?.detectedIntent ?? 'UNCLASSIFIED'} (${cls?.confidenceScore ?? 0}%)`,
      });
      onRefresh();
    } catch (err) {
      pushToast({
        tone: 'error',
        title: 'Simulation Failed',
        detail: err instanceof ApiClientError ? err.message : 'Unable to process mock event.',
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div
        className="forge-card"
        style={{ padding: 16, borderLeft: '4px solid var(--forge-warning)', display: 'flex', flexDirection: 'column', gap: 10 }}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <div>
            <div style={{ fontSize: 15, fontWeight: 800 }}>Simulated Comms & Deterministic Classifier Sandbox</div>
            <div style={{ fontSize: 12, color: 'var(--forge-ink-muted)' }}>
              Phase 5 Safety Boundary: ENABLE_OPENWA_LIVE=false & ENABLE_INSTAGRAM_LIVE=false. Test OpenWA JIDs (@c.us / @lid), Instagram @handles & EN/TA/HI/Tanglish rules safely.
            </div>
          </div>
          <StatusBadge status="MOCK_READY" label="SIMULATED ONLY" />
        </div>

        <form onSubmit={handleSimulate} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 10, alignItems: 'end' }}>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 700 }}>
            Channel Simulator
            <select className="forge-input" value={channel} onChange={(e) => setChannel(e.target.value as 'WHATSAPP_MOCK' | 'INSTAGRAM_MOCK' | 'WEB_FORM')}>
              <option value="WHATSAPP_MOCK">WhatsApp (OPENWA_MOCK)</option>
              <option value="INSTAGRAM_MOCK">Instagram DM (META_IG_MOCK)</option>
              <option value="WEB_FORM">Website Form</option>
            </select>
          </label>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 700 }}>
            Branch
            <select className="forge-input" value={branchId} onChange={(e) => setBranchId(e.target.value)}>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.code} — {b.name}
                </option>
              ))}
            </select>
          </label>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 700 }}>
            Sender JID / @Handle
            <input className="forge-input" value={senderRawId} onChange={(e) => setSenderRawId(e.target.value)} required />
          </label>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 700 }}>
            Display Name
            <input className="forge-input" value={senderDisplayName} onChange={(e) => setSenderDisplayName(e.target.value)} />
          </label>
          <label style={{ gridColumn: '1 / -1', display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 700 }}>
            Inbound Message Text
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <input className="forge-input" style={{ flex: 1, minWidth: 220 }} value={bodyText} onChange={(e) => setBodyText(e.target.value)} required />
              <button type="submit" className="forge-btn-primary" disabled={busy}>
                {busy ? 'Running...' : 'Simulate Inbound Enquiry'}
              </button>
            </div>
          </label>
        </form>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 14 }}>
        <div className="forge-card" style={{ padding: 16 }}>
          <h4 style={{ margin: '0 0 10px', fontSize: 14, fontWeight: 800 }}>
            Low-Confidence Classification Review ({reviewQueue.length})
          </h4>
          {reviewQueue.length === 0 ? (
            <div style={{ fontSize: 12, color: 'var(--forge-ink-muted)' }}>No ambiguous inbound messages waiting for human review.</div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {reviewQueue.slice(0, 8).map((item) => (
                <div key={String(item.id)} className="forge-card" style={{ padding: 10, fontSize: 12 }}>
                  <div style={{ fontWeight: 700 }}>{String(item.rawText)}</div>
                  <div style={{ color: 'var(--forge-ink-muted)', marginTop: 4 }}>
                    Current: {String(item.detectedIntent)} ({String(item.confidenceScore)}%)
                  </div>
                  <div style={{ display: 'flex', gap: 6, marginTop: 6, flexWrap: 'wrap' }}>
                    {['MEMBERSHIP_PRICING', 'PERSONAL_TRAINING', 'TRIAL_REQUEST'].map((intent) => (
                      <button
                        key={intent}
                        type="button"
                        className="forge-btn-secondary"
                        style={{ padding: '3px 7px', fontSize: 10 }}
                        onClick={async () => {
                          await crmApi.overrideClassification(orgId, String(item.id), intent);
                          pushToast({ tone: 'success', title: `Classified as ${intent}` });
                          onRefresh();
                        }}
                      >
                        Set {intent.replace('_', ' ')}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="forge-card" style={{ padding: 16 }}>
          <h4 style={{ margin: '0 0 10px', fontSize: 14, fontWeight: 800 }}>
            Rule-Suggested Draft Replies ({drafts.length})
          </h4>
          {drafts.length === 0 ? (
            <div style={{ fontSize: 12, color: 'var(--forge-ink-muted)' }}>No simulated reply drafts yet.</div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {drafts.slice(0, 6).map((d) => (
                <div key={String(d.id)} className="forge-card" style={{ padding: 10, fontSize: 12 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                    <strong>{String(d.channel)}</strong>
                    <StatusBadge status={d.status === 'APPROVED_FOR_PHASE6' ? 'ALLOWED' : 'SETUP'} label={String(d.status)} />
                  </div>
                  <div>{String(d.draftBody)}</div>
                  {d.status === 'DRAFT' ? (
                    <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
                      <button
                        type="button"
                        className="forge-btn-primary"
                        style={{ padding: '4px 8px', fontSize: 11 }}
                        onClick={async () => {
                          await crmApi.updateDraft(orgId, String(d.id), 'APPROVED_FOR_PHASE6');
                          onRefresh();
                        }}
                      >
                        Approve Draft (Phase 6 Ready)
                      </button>
                    </div>
                  ) : null}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="forge-card" style={{ padding: 16 }}>
        <h4 style={{ margin: '0 0 10px', fontSize: 14, fontWeight: 800 }}>Simulated Inbound Event Log ({events.length})</h4>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {events.slice(0, 10).map((ev) => (
            <div key={String(ev.id)} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, padding: '6px 0', borderBottom: '1px solid var(--forge-border)' }}>
              <div>
                <strong>[{String(ev.provider)}]</strong> {String(ev.senderDisplayName ?? ev.senderRawId)}: {String(ev.bodyText)}
              </div>
              <span style={{ color: 'var(--forge-ink-muted)', whiteSpace: 'nowrap' }}>SIMULATED</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function CrmReportsPanel({ report }: { report: Record<string, unknown> | null }) {
  if (!report) return <div style={{ fontSize: 13, color: 'var(--forge-ink-muted)' }}>Loading CRM analytics...</div>;

  const totals = (report.totals ?? {}) as Record<string, number>;
  const fva = (report.forecastVsActual ?? {}) as Record<string, unknown>;
  const funnel = (report.pipelineFunnel ?? []) as Array<Record<string, unknown>>;
  const sources = (report.sourceAttribution ?? []) as Array<Record<string, unknown>>;
  const staff = (report.staffSlaPerformance ?? []) as Array<Record<string, unknown>>;
  const trials = (report.trialMetrics ?? {}) as Record<string, number>;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div
        className="forge-card"
        style={{ padding: 14, borderLeft: '4px solid var(--forge-lime)', fontSize: 12 }}
      >
        <strong>Accounting Integrity Guardrail:</strong> {String(fva.disclosure ?? '')}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 12 }}>
        <KpiCard label="Total Leads" value={String(totals.totalLeads ?? 0)} subtext={`${totals.openLeads ?? 0} currently open`} />
        <KpiCard label="Conversion Rate" value={`${totals.overallConversionRatePct ?? 0}%`} subtext={`${totals.convertedLeads ?? 0} converted members`} />
        <KpiCard
          label="Weighted CRM Forecast"
          value={formatMinorUnits(fva.weightedForecast as MoneyValue)}
          badge={<StatusBadge status="SETUP" label="ESTIMATE" />}
          subtext={`Unweighted: ${formatMinorUnits(fva.unweightedOpenPipeline as MoneyValue)}`}
        />
        <KpiCard
          label="Actual Posted GL Revenue"
          value={formatMinorUnits(fva.actualPostedGlRevenueThisMonth as MoneyValue)}
          badge={<StatusBadge status="ACTIVE" label="GL VERIFIED" />}
          subtext={`Trial conversion rate: ${trials.trialToConversionPct ?? 0}%`}
        />
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 14 }}>
        <div className="forge-card" style={{ padding: 16 }}>
          <h4 style={{ margin: '0 0 10px', fontSize: 14, fontWeight: 800 }}>Pipeline Stage Funnel</h4>
          {funnel.map((st) => (
            <div key={String(st.stageId)} style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0', borderBottom: '1px solid var(--forge-border)', fontSize: 12 }}>
              <span>{String(st.name)} ({String(st.probabilityPct)}%)</span>
              <strong>{String(st.leadCount)} leads • {formatMinorUnits(st.estimatedPipelineValue as MoneyValue)}</strong>
            </div>
          ))}
        </div>

        <div className="forge-card" style={{ padding: 16 }}>
          <h4 style={{ margin: '0 0 10px', fontSize: 14, fontWeight: 800 }}>Source Attribution & Staff SLA</h4>
          {sources.map((sr) => (
            <div key={String(sr.source)} style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0', borderBottom: '1px solid var(--forge-border)', fontSize: 12 }}>
              <span>{String(sr.source)}</span>
              <strong>{String(sr.totalLeads)} leads • {String(sr.conversionRatePct)}% won</strong>
            </div>
          ))}
          <div style={{ marginTop: 12, fontWeight: 800, fontSize: 12 }}>Staff Workload & SLA</div>
          {staff.map((st) => (
            <div key={String(st.userId)} style={{ display: 'flex', justifyContent: 'space-between', padding: '5px 0', fontSize: 12 }}>
              <span>{String(st.name)}</span>
              <span>{String(st.assignedLeads)} leads • {String(st.breachedOrOverdueTasks)} overdue</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
