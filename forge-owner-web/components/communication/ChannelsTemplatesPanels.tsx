'use client';

import React, { useState } from 'react';
import {
  Activity,
  CheckCircle2,
  PauseCircle,
  PlayCircle,
  Plus,
  QrCode,
  Radio,
  RefreshCw,
  ShieldAlert,
} from 'lucide-react';
import { Modal } from '@/components/ui/Overlays';
import { StatusBadge } from '@/components/ui/Primitives';
import { ApiClientError } from '@/lib/api';
import {
  ChannelsOverviewDto,
  communicationApi,
  MessageTemplateDto,
} from '@/lib/communication-api';

export function ChannelsPanel({
  orgId,
  branches,
  overview,
  canManageChannels,
  canPauseEmergency,
  canSessionControl,
  onRefresh,
  pushToast,
}: {
  orgId: string;
  branches: Array<{ id: string; code: string; name: string }>;
  overview: ChannelsOverviewDto | null;
  canManageChannels: boolean;
  canPauseEmergency: boolean;
  canSessionControl: boolean;
  onRefresh: () => void;
  pushToast: (msg: string, tone: 'success' | 'error' | 'info') => void;
}) {
  const [addOpen, setAddOpen] = useState(false);
  const [dispName, setDispName] = useState('');
  const [provMode, setProvMode] = useState<'MOCK' | 'OPENWA'>('MOCK');
  const [engine, setEngine] = useState<'MOCK' | 'WWJS' | 'BAILEYS'>('MOCK');
  const [maskedPhone, setMaskedPhone] = useState('');
  const [selBranchIds, setSelBranchIds] = useState<string[]>([]);
  const [qrView, setQrView] = useState<{ accountName: string; qrPayload: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const handleToggleGlobalPause = async () => {
    if (!overview) return;
    const next = !overview.policy.globalPauseActive;
    try {
      await communicationApi.setEmergencyPause(
        orgId,
        next,
        next ? 'Activated by Owner from Business Inbox' : undefined,
      );
      pushToast(next ? 'Global Emergency Pause ACTIVATED.' : 'Global Emergency Pause lifted.', next ? 'info' : 'success');
      onRefresh();
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : 'Failed to toggle pause.', 'error');
    }
  };

  const handleCreateChannel = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await communicationApi.createChannel(orgId, {
        channelType: 'WHATSAPP_OPENWA',
        providerMode: provMode,
        engine: provMode === 'MOCK' ? 'MOCK' : engine,
        displayName: dispName.trim(),
        maskedPhoneNumber: maskedPhone.trim() || undefined,
        branchIds: selBranchIds.length ? selBranchIds : branches.slice(0, 1).map((b) => b.id),
      });
      setAddOpen(false);
      setDispName('');
      setMaskedPhone('');
      pushToast('Communication channel account created.', 'success');
      onRefresh();
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : 'Channel creation failed.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleSessionCmd = async (
    accountId: string,
    accountName: string,
    action: 'CONNECT' | 'REFRESH' | 'DISCONNECT' | 'QR',
  ) => {
    try {
      const res = await communicationApi.sessionAction(orgId, accountId, action);
      if (action === 'QR' && res.result.qrPayload) {
        setQrView({ accountName, qrPayload: res.result.qrPayload });
      }
      pushToast(res.result.detail || `Session ${action} completed.`, res.result.ok ? 'success' : 'info');
      onRefresh();
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : 'Session action failed.', 'error');
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* Top Status & Emergency Pause Card */}
      <div className="forge-card" style={{ padding: 16, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <h3 style={{ margin: 0, fontSize: 16, fontWeight: 900 }}>OpenWA &amp; WhatsApp Connection Center</h3>
            <StatusBadge
              status={overview?.runtimeFlags.openWaLiveEnabled ? 'ACTIVE' : 'PAUSED'}
              label={overview?.runtimeFlags.openWaLiveEnabled ? 'OPENWA LIVE ENABLED' : 'OPENWA LIVE DISABLED (SAFE SANDBOX)'}
            />
            <StatusBadge
              status={overview?.gatewayHealth.reachable ? 'ACTIVE' : 'UNCONFIGURED'}
              label={
                overview?.gatewayHealth.reachable
                  ? `Gateway UP (${overview.gatewayHealth.version ?? 'OpenWA'})`
                  : 'Gateway Unreachable / Standby'
              }
            />
            <StatusBadge status="PLANNED" label="Instagram Graph: Phase 7 Deferred" />
          </div>
          <div style={{ fontSize: 12, color: 'var(--forge-ink-muted)', marginTop: 4 }}>
            Self-hosted OpenWA HTTP transport strictly isolated behind server flags &amp; HMAC-SHA256 webhook verification.
          </div>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {canPauseEmergency ? (
            <button
              type="button"
              className="forge-btn-secondary"
              style={{
                display: 'inline-flex',
                gap: 6,
                alignItems: 'center',
                borderColor: overview?.policy.globalPauseActive ? 'var(--forge-danger)' : undefined,
                color: overview?.policy.globalPauseActive ? 'var(--forge-danger)' : undefined,
              }}
              onClick={handleToggleGlobalPause}
            >
              {overview?.policy.globalPauseActive ? <PlayCircle size={14} /> : <PauseCircle size={14} />}
              {overview?.policy.globalPauseActive ? 'Resume Global Outbound' : 'Emergency Global Pause'}
            </button>
          ) : null}
          {canManageChannels ? (
            <button type="button" className="forge-btn-primary" style={{ display: 'inline-flex', gap: 5, alignItems: 'center' }} onClick={() => setAddOpen(true)}>
              <Plus size={14} /> Add Channel Account
            </button>
          ) : null}
        </div>
      </div>

      {/* Connected Channel Account Cards */}
      <div className="forge-split-grid">
        {(overview?.accounts ?? []).map((acc) => (
          <div key={acc.id} className="forge-card" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
              <div>
                <div style={{ fontWeight: 900, fontSize: 14, display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Radio size={14} /> {acc.displayName}
                </div>
                <div style={{ fontSize: 11, color: 'var(--forge-ink-muted)' }}>
                  {acc.providerMode} • Engine {acc.engine} • {acc.maskedPhoneNumber ?? 'Unpaired'}
                </div>
              </div>
              <StatusBadge
                status={acc.connectionState === 'CONNECTED' ? 'ACTIVE' : acc.connectionState === 'DISABLED_BY_POLICY' ? 'PAUSED' : 'SETUP'}
                label={acc.connectionState}
              />
            </div>

            <div style={{ fontSize: 11, color: 'var(--forge-ink-muted)' }}>
              Branches: {acc.branchAssignments.map((b) => b.branch.code).join(', ') || 'All Allowed'} •
              Threads: <strong>{acc._count?.conversations ?? 0}</strong> •
              Pending/Issue Jobs: <strong>{acc._count?.outboundJobs ?? 0}</strong>
            </div>

            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 2 }}>
              {canManageChannels ? (
                <button
                  type="button"
                  className="forge-btn-secondary"
                  style={{ padding: '4px 8px', fontSize: 11 }}
                  onClick={async () => {
                    await communicationApi.updateChannel(orgId, acc.id, { outgoingPaused: !acc.outgoingPaused });
                    pushToast(acc.outgoingPaused ? 'Channel resumed.' : 'Channel outbound paused.', 'info');
                    onRefresh();
                  }}
                >
                  {acc.outgoingPaused ? 'Resume Channel' : 'Pause Channel'}
                </button>
              ) : null}

              {canSessionControl && acc.providerMode === 'OPENWA' ? (
                <>
                  <button type="button" className="forge-btn-secondary" style={{ padding: '4px 8px', fontSize: 11 }} onClick={() => void handleSessionCmd(acc.id, acc.displayName, 'CONNECT')}>
                    Connect
                  </button>
                  <button type="button" className="forge-btn-secondary" style={{ padding: '4px 8px', fontSize: 11, display: 'inline-flex', gap: 3, alignItems: 'center' }} onClick={() => void handleSessionCmd(acc.id, acc.displayName, 'QR')}>
                    <QrCode size={12} /> Show QR
                  </button>
                  <button type="button" className="forge-btn-secondary" style={{ padding: '4px 8px', fontSize: 11 }} onClick={() => void handleSessionCmd(acc.id, acc.displayName, 'REFRESH')}>
                    <RefreshCw size={12} />
                  </button>
                </>
              ) : null}
            </div>
          </div>
        ))}
      </div>

      {/* Honest Provider Capabilities Matrix */}
      {overview ? (
        <div className="forge-card" style={{ padding: 14, overflowX: 'auto' }}>
          <h4 style={{ margin: '0 0 10px', fontSize: 13, fontWeight: 800, display: 'flex', gap: 6, alignItems: 'center' }}>
            <Activity size={14} /> Provider Engine Capability Matrix (OpenWA v0.34.0 vs Sandbox &amp; Phase 7 Stub)
          </h4>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
            <thead>
              <tr style={{ textAlign: 'left', borderBottom: '1px solid var(--forge-border)' }}>
                <th style={{ padding: '6px 8px' }}>Mode / Engine</th>
                <th style={{ padding: '6px 8px' }}>Live Flag</th>
                <th style={{ padding: '6px 8px' }}>PDF Docs</th>
                <th style={{ padding: '6px 8px' }}>Ack / Read</th>
                <th style={{ padding: '6px 8px' }}>Receipt REST</th>
                <th style={{ padding: '6px 8px' }}>Notes</th>
              </tr>
            </thead>
            <tbody>
              {Object.entries(overview.capabilityMatrix).map(([k, cap]) => (
                <tr key={k} style={{ borderBottom: '1px solid var(--forge-border)' }}>
                  <td style={{ padding: '6px 8px', fontWeight: 700 }}>{k}</td>
                  <td style={{ padding: '6px 8px' }}>{cap.liveEnabled ? 'Enabled' : 'Disabled'}</td>
                  <td style={{ padding: '6px 8px' }}>{cap.supportsDocumentPdf ? 'Yes' : 'No'}</td>
                  <td style={{ padding: '6px 8px' }}>{cap.supportsDeliveryAck ? 'Yes' : 'No'}</td>
                  <td style={{ padding: '6px 8px' }}>{cap.supportsReceiptReadback ? 'Yes' : '501 (Webhook only)'}</td>
                  <td style={{ padding: '6px 8px', color: 'var(--forge-ink-muted)' }}>{cap.notes[0] ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      <Modal open={addOpen} title="Add WhatsApp / OpenWA Channel Account" onClose={() => setAddOpen(false)}>
        <form onSubmit={handleCreateChannel} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <label style={{ fontSize: 12, fontWeight: 700 }}>
            Display Name
            <input type="text" className="forge-input" style={{ marginTop: 4 }} value={dispName} onChange={(e) => setDispName(e.target.value)} placeholder="e.g., OMR Branch Reception WA" required />
          </label>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <label style={{ fontSize: 12, fontWeight: 700 }}>
              Transport Mode
              <select className="forge-select" style={{ marginTop: 4 }} value={provMode} onChange={(e) => setProvMode(e.target.value as 'MOCK' | 'OPENWA')}>
                <option value="MOCK">MOCK (Safe Sandbox)</option>
                <option value="OPENWA">OPENWA (Self-Hosted HTTP)</option>
              </select>
            </label>
            <label style={{ fontSize: 12, fontWeight: 700 }}>
              Engine
              <select className="forge-select" style={{ marginTop: 4 }} value={provMode === 'MOCK' ? 'MOCK' : engine} onChange={(e) => setEngine(e.target.value as 'MOCK' | 'WWJS' | 'BAILEYS')} disabled={provMode === 'MOCK'}>
                <option value="WWJS">WWJS (Full Receipts)</option>
                <option value="BAILEYS">BAILEYS (WebSocket)</option>
                <option value="MOCK">MOCK</option>
              </select>
            </label>
          </div>
          <label style={{ fontSize: 12, fontWeight: 700 }}>
            Phone Number (stored masked)
            <input type="text" className="forge-input" style={{ marginTop: 4 }} value={maskedPhone} onChange={(e) => setMaskedPhone(e.target.value)} placeholder="+91 98400 00001" />
          </label>
          <div style={{ fontSize: 12, fontWeight: 700 }}>
            Assigned Branches
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 6 }}>
              {branches.map((b) => {
                const checked = selBranchIds.includes(b.id);
                return (
                  <button
                    key={b.id}
                    type="button"
                    className={checked ? 'forge-btn-primary' : 'forge-btn-secondary'}
                    style={{ padding: '4px 9px', fontSize: 11 }}
                    onClick={() =>
                      setSelBranchIds((cur) => (cur.includes(b.id) ? cur.filter((x) => x !== b.id) : [...cur, b.id]))
                    }
                  >
                    {b.code} — {b.name}
                  </button>
                );
              })}
            </div>
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 6 }}>
            <button type="button" className="forge-btn-secondary" onClick={() => setAddOpen(false)}>Cancel</button>
            <button type="submit" className="forge-btn-primary" disabled={busy}>
              {busy ? 'Creating...' : 'Save Channel Account'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(qrView)} title={`Ephemeral QR — ${qrView?.accountName ?? ''}`} onClose={() => setQrView(null)}>
        {qrView ? (
          <div style={{ textAlign: 'center', fontSize: 12 }}>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, marginBottom: 8, color: 'var(--forge-warning)', fontWeight: 700 }}>
              <ShieldAlert size={14} /> Session QR never persisted to PostgreSQL or logs
            </div>
            <pre style={{ padding: 12, borderRadius: 10, backgroundColor: 'var(--forge-surface-muted)', overflowX: 'auto', fontSize: 10 }}>
              {qrView.qrPayload}
            </pre>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}

export function TemplatesPanel({
  orgId,
  templates,
  variables,
  canManage,
  canApprove,
  onRefresh,
  pushToast,
}: {
  orgId: string;
  templates: MessageTemplateDto[];
  variables: Array<{ key: string; description: string; example: string; scope: string }>;
  canManage: boolean;
  canApprove: boolean;
  onRefresh: () => void;
  pushToast: (msg: string, tone: 'success' | 'error' | 'info') => void;
}) {
  const [langFilter, setLangFilter] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [category, setCategory] = useState('PROMOTIONAL');
  const [language, setLanguage] = useState('EN');
  const [bodyText, setBodyText] = useState('Hi {{MemberName}}, welcome back to {{GymName}} {{BranchName}}!');
  const [previewResult, setPreviewResult] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const visibleTemplates = templates.filter((t) => !langFilter || t.language === langFilter);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await communicationApi.upsertTemplate(orgId, {
        code: code.trim(),
        name: name.trim(),
        category,
        language,
        bodyText,
        approveImmediately: canApprove,
      });
      setModalOpen(false);
      pushToast('Template version saved cleanly.', 'success');
      onRefresh();
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : 'Template validation failed.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div className="forge-card" style={{ padding: 14, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {(['', 'EN', 'TA'] as const).map((l) => (
            <button
              key={l || 'ALL'}
              type="button"
              className={langFilter === l ? 'forge-btn-primary' : 'forge-btn-secondary'}
              style={{ padding: '5px 10px', fontSize: 11 }}
              onClick={() => setLangFilter(l)}
            >
              {l === '' ? `All Languages (${templates.length})` : l === 'EN' ? 'English (EN)' : 'Tamil (TA)'}
            </button>
          ))}
        </div>

        {canManage ? (
          <button
            type="button"
            className="forge-btn-primary"
            style={{ display: 'inline-flex', gap: 5, alignItems: 'center' }}
            onClick={() => {
              setCode('CUSTOM_OFFER_EN');
              setName('Custom Member Update');
              setPreviewResult(null);
              setModalOpen(true);
            }}
          >
            <Plus size={14} /> New / Version Template
          </button>
        ) : null}
      </div>

      <div className="forge-split-grid">
        {visibleTemplates.map((t) => (
          <div key={t.id} className="forge-card" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
              <div>
                <div style={{ fontWeight: 900, fontSize: 13 }}>{t.name}</div>
                <div style={{ fontSize: 11, color: 'var(--forge-ink-muted)' }}>
                  {t.code} • {t.language} • {t.category} • v{t.currentVersion}
                </div>
              </div>
              <StatusBadge status={t.status === 'APPROVED' ? 'ACTIVE' : 'SETUP'} label={t.status} />
            </div>

            <pre
              style={{
                margin: 0,
                padding: 8,
                borderRadius: 8,
                backgroundColor: 'var(--forge-surface-muted)',
                whiteSpace: 'pre-wrap',
                fontFamily: 'inherit',
                fontSize: 12,
              }}
            >
              {t.versions[0]?.bodyText ?? ''}
            </pre>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, fontSize: 11 }}>
              <span style={{ color: 'var(--forge-ink-muted)' }}>{t.versions.length} version(s) preserved</span>
              <div style={{ display: 'flex', gap: 6 }}>
                {canManage ? (
                  <button
                    type="button"
                    className="forge-btn-secondary"
                    style={{ padding: '3px 8px', fontSize: 11 }}
                    onClick={() => {
                      setCode(t.code);
                      setName(t.name);
                      setCategory(t.category);
                      setLanguage(t.language);
                      setBodyText(t.versions[0]?.bodyText ?? '');
                      setPreviewResult(null);
                      setModalOpen(true);
                    }}
                  >
                    New Version
                  </button>
                ) : null}
                {t.status !== 'APPROVED' && canApprove ? (
                  <button
                    type="button"
                    className="forge-btn-primary"
                    style={{ padding: '3px 8px', fontSize: 11, display: 'inline-flex', gap: 3, alignItems: 'center' }}
                    onClick={async () => {
                      await communicationApi.approveTemplate(orgId, t.id);
                      pushToast(`Template ${t.code} approved.`, 'success');
                      onRefresh();
                    }}
                  >
                    <CheckCircle2 size={11} /> Approve
                  </button>
                ) : null}
              </div>
            </div>
          </div>
        ))}
      </div>

      <Modal open={modalOpen} title="Create / Update Versioned Template" onClose={() => setModalOpen(false)}>
        <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <label style={{ fontSize: 12, fontWeight: 700 }}>
              Code (Immutable Group Key)
              <input type="text" className="forge-input" style={{ marginTop: 4 }} value={code} onChange={(e) => setCode(e.target.value)} required />
            </label>
            <label style={{ fontSize: 12, fontWeight: 700 }}>
              Display Name
              <input type="text" className="forge-input" style={{ marginTop: 4 }} value={name} onChange={(e) => setName(e.target.value)} required />
            </label>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <label style={{ fontSize: 12, fontWeight: 700 }}>
              Category
              <select className="forge-select" style={{ marginTop: 4 }} value={category} onChange={(e) => setCategory(e.target.value)}>
                <option value="OPERATIONAL">OPERATIONAL</option>
                <option value="FINANCIAL">FINANCIAL</option>
                <option value="MEMBERSHIP">MEMBERSHIP</option>
                <option value="PT">PT</option>
                <option value="PROMOTIONAL">PROMOTIONAL</option>
              </select>
            </label>
            <label style={{ fontSize: 12, fontWeight: 700 }}>
              Language
              <select className="forge-select" style={{ marginTop: 4 }} value={language} onChange={(e) => setLanguage(e.target.value)}>
                <option value="EN">EN</option>
                <option value="TA">TA</option>
              </select>
            </label>
          </div>
          <div>
            <div style={{ fontSize: 11, fontWeight: 700, marginBottom: 4 }}>Approved Variable Registry (click to insert)</div>
            <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
              {variables.map((v) => (
                <button
                  key={v.key}
                  type="button"
                  className="forge-btn-secondary"
                  style={{ padding: '2px 6px', fontSize: 10 }}
                  onClick={() => setBodyText((b) => `${b} {{${v.key}}}`)}
                  title={`${v.description} (e.g., ${v.example})`}
                >
                  + {`{{${v.key}}}`}
                </button>
              ))}
            </div>
          </div>
          <label style={{ fontSize: 12, fontWeight: 700 }}>
            Template Body (strict deterministic variables only)
            <textarea className="forge-input" rows={4} style={{ marginTop: 4 }} value={bodyText} onChange={(e) => setBodyText(e.target.value)} required />
          </label>
          {previewResult ? (
            <div style={{ padding: 9, borderRadius: 8, backgroundColor: 'var(--forge-surface-muted)', fontSize: 12 }}>
              <strong>Preview:</strong> {previewResult}
            </div>
          ) : null}
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
            <button
              type="button"
              className="forge-btn-secondary"
              onClick={async () => {
                try {
                  const sampleVars = Object.fromEntries(variables.map((v) => [v.key, v.example]));
                  const p = await communicationApi.previewTemplate(orgId, bodyText, sampleVars);
                  setPreviewResult(p.renderedText);
                } catch (err: unknown) {
                  pushToast(err instanceof ApiClientError ? err.message : 'Preview failed.', 'error');
                }
              }}
            >
              Validate &amp; Preview
            </button>
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" className="forge-btn-secondary" onClick={() => setModalOpen(false)}>Cancel</button>
              <button type="submit" className="forge-btn-primary" disabled={busy}>
                {busy ? 'Saving...' : 'Save New Version'}
              </button>
            </div>
          </div>
        </form>
      </Modal>
    </div>
  );
}
