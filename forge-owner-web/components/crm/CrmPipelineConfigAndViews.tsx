'use client';

import React, { useState } from 'react';
import { ArrowDown, ArrowUp, Code2, Copy, Plus, Sliders, Tag } from 'lucide-react';
import { StatusBadge } from '@/components/ui/Primitives';
import { ApiClientError } from '@/lib/api';
import { CrmPipelineDto, crmApi } from '@/lib/crm-api';

export function CrmPipelineConfigAndViews({
  orgId,
  branches,
  pipelines,
  customFields,
  sources,
  tags,
  routingConfig,
  canConfigure,
  onRefresh,
  pushToast,
}: {
  orgId: string;
  branches: Array<{ id: string; code: string; name: string }>;
  pipelines: CrmPipelineDto[];
  customFields: Array<{ id: string; targetEntity: string; fieldKey: string; label: string; fieldType: string }>;
  sources: Array<{ id: string; code: string; name: string }>;
  tags: Array<{ id: string; code: string; label: string; colorHex: string }>;
  routingConfig: {
    slaPolicies: Array<Record<string, unknown>>;
    assignmentRules: Array<Record<string, unknown>>;
  };
  canConfigure: boolean;
  onRefresh: () => void;
  pushToast: (msg: string, tone: 'success' | 'error' | 'info') => void;
}) {
  const [pipeName, setPipeName] = useState('');
  const [pipeCode, setPipeCode] = useState('');
  const [targetPipelineId, setTargetPipelineId] = useState(pipelines[0]?.id ?? '');
  const [stageName, setStageName] = useState('');
  const [stageColor, setStageColor] = useState('#AD2720');

  const [cfEntity, setCfEntity] = useState<'LEAD' | 'CONTACT' | 'DEAL'>('CONTACT');
  const [cfKey, setCfKey] = useState('');
  const [cfLabel, setCfLabel] = useState('');
  const [cfType, setCfType] = useState<'TEXT' | 'NUMBER' | 'DATE' | 'SELECT' | 'BOOLEAN'>('TEXT');
  const [cfOptions, setCfOptions] = useState('');

  const [tagCode, setTagCode] = useState('');
  const [tagLabel, setTagLabel] = useState('');
  const [sourceCode, setSourceCode] = useState('');
  const [sourceName, setSourceName] = useState('');

  const [captureBranchId, setCaptureBranchId] = useState(branches[0]?.id ?? '');
  const activePipeline = pipelines.find((p) => p.id === (targetPipelineId || pipelines[0]?.id));

  const captureSnippet = `// Authenticated FORGE CRM Lead Capture Webhook (Server-side / Form Backend)
await fetch('${typeof window !== 'undefined' ? window.location.origin : 'https://app.forgefitness.app'}/api/proxy/owner/organizations/${orgId}/crm/leads', {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'Authorization': 'Bearer <SERVICE_OR_STAFF_JWT>'
  },
  body: JSON.stringify({
    branchId: '${captureBranchId}',
    fullName: form.fullName,
    phone: form.phone,
    email: form.email,
    originalSource: 'WEB_FORM',
    membershipInterest: form.goal
  })
});`;

  const moveStageOrder = async (pipeline: CrmPipelineDto, index: number, delta: -1 | 1) => {
    const nextIdx = index + delta;
    if (nextIdx < 0 || nextIdx >= pipeline.stages.length) return;
    const ids = pipeline.stages.map((s) => s.id);
    const [moved] = ids.splice(index, 1);
    ids.splice(nextIdx, 0, moved);
    try {
      await crmApi.reorderStages(orgId, pipeline.id, ids);
      pushToast('Pipeline stage order updated.', 'success');
      onRefresh();
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : 'Reorder failed.', 'error');
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* Editable Pipelines & Stage Order */}
      <div className="forge-card" style={{ padding: 16, display: 'grid', gap: 12 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
          <div>
            <h4 style={{ margin: 0, fontSize: 15, fontWeight: 900, display: 'flex', alignItems: 'center', gap: 6 }}>
              <Sliders size={15} /> Editable CRM Pipelines &amp; Stages
            </h4>
            <div style={{ fontSize: 12, color: 'var(--forge-ink-muted)', marginTop: 2 }}>
              Create dedicated sales/renewal pipelines, add stages, customize colors, or reorder Kanban columns.
            </div>
          </div>
          <select
            className="forge-select"
            style={{ width: 220 }}
            value={activePipeline?.id ?? ''}
            onChange={(e) => setTargetPipelineId(e.target.value)}
          >
            {pipelines.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} ({p.stages.length} stages)
              </option>
            ))}
          </select>
        </div>

        {activePipeline ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {activePipeline.stages.map((st, idx) => (
              <div
                key={st.id}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 8,
                  padding: '8px 10px',
                  borderRadius: 10,
                  backgroundColor: 'var(--forge-surface-muted)',
                  border: '1px solid var(--forge-border)',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ width: 11, height: 11, borderRadius: 99, backgroundColor: st.colorHex }} />
                  <strong style={{ fontSize: 13 }}>{st.name}</strong>
                  <span style={{ fontSize: 11, color: 'var(--forge-ink-muted)', fontFamily: 'monospace' }}>
                    {st.code}
                  </span>
                  {st.category === 'WON' ? <StatusBadge status="ACTIVE" label="WON" /> : null}
                  {st.category === 'LOST' ? <StatusBadge status="DENIED" label="LOST" /> : null}
                </div>
                {canConfigure ? (
                  <div style={{ display: 'flex', gap: 4 }}>
                    <button
                      type="button"
                      className="forge-btn-secondary"
                      style={{ padding: '4px 6px' }}
                      disabled={idx === 0}
                      onClick={() => void moveStageOrder(activePipeline, idx, -1)}
                      title="Move stage up"
                    >
                      <ArrowUp size={12} />
                    </button>
                    <button
                      type="button"
                      className="forge-btn-secondary"
                      style={{ padding: '4px 6px' }}
                      disabled={idx === activePipeline.stages.length - 1}
                      onClick={() => void moveStageOrder(activePipeline, idx, 1)}
                      title="Move stage down"
                    >
                      <ArrowDown size={12} />
                    </button>
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        ) : null}

        {canConfigure ? (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 10, paddingTop: 6 }}>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!activePipeline || !stageName.trim()) return;
                try {
                  await crmApi.createStage(orgId, activePipeline.id, {
                    code: stageName.trim().toUpperCase().replace(/[^A-Z0-9]+/g, '_'),
                    name: stageName.trim(),
                    colorHex: stageColor,
                    displayOrder: (activePipeline.stages.length + 1) * 10,
                  });
                  setStageName('');
                  pushToast('Added pipeline stage.', 'success');
                  onRefresh();
                } catch (err: unknown) {
                  pushToast(err instanceof ApiClientError ? err.message : 'Unable to add stage.', 'error');
                }
              }}
              style={{ display: 'flex', gap: 6, alignItems: 'center' }}
            >
              <input
                type="text"
                className="forge-input"
                placeholder="New stage name (e.g. PT Demo)"
                value={stageName}
                onChange={(e) => setStageName(e.target.value)}
                required
              />
              <input
                type="color"
                value={stageColor}
                onChange={(e) => setStageColor(e.target.value)}
                style={{ width: 34, height: 34, borderRadius: 6, border: '1px solid var(--forge-border)' }}
              />
              <button type="submit" className="forge-btn-primary" style={{ padding: '7px 11px', fontSize: 12, whiteSpace: 'nowrap' }}>
                + Add Stage
              </button>
            </form>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!pipeName.trim() || !pipeCode.trim()) return;
                try {
                  await crmApi.createPipeline(orgId, {
                    code: pipeCode.trim().toUpperCase().replace(/[^A-Z0-9_]/g, '_'),
                    name: pipeName.trim(),
                  });
                  setPipeName('');
                  setPipeCode('');
                  pushToast('Created new CRM pipeline.', 'success');
                  onRefresh();
                } catch (err: unknown) {
                  pushToast(err instanceof ApiClientError ? err.message : 'Unable to create pipeline.', 'error');
                }
              }}
              style={{ display: 'flex', gap: 6, alignItems: 'center' }}
            >
              <input
                type="text"
                className="forge-input"
                style={{ width: 120 }}
                placeholder="CODE (PT_UPSELL)"
                value={pipeCode}
                onChange={(e) => setPipeCode(e.target.value)}
                required
              />
              <input
                type="text"
                className="forge-input"
                placeholder="New pipeline name..."
                value={pipeName}
                onChange={(e) => setPipeName(e.target.value)}
                required
              />
              <button type="submit" className="forge-btn-secondary" style={{ padding: '7px 11px', fontSize: 12, whiteSpace: 'nowrap' }}>
                + New Pipeline
              </button>
            </form>
          </div>
        ) : null}
      </div>

      {/* Custom Fields & Tags/Sources */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 14 }}>
        <div className="forge-card" style={{ padding: 16, display: 'grid', gap: 10 }}>
          <h4 style={{ margin: 0, fontSize: 14, fontWeight: 800 }}>Custom Fields ({customFields.length})</h4>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {customFields.map((cf) => (
              <span key={cf.id} style={{ fontSize: 11, padding: '4px 8px', borderRadius: 8, backgroundColor: 'var(--forge-surface-muted)', border: '1px solid var(--forge-border)' }}>
                <strong>{cf.label}</strong> ({cf.targetEntity} · {cf.fieldType})
              </span>
            ))}
          </div>
          {canConfigure ? (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!cfKey.trim() || !cfLabel.trim()) return;
                try {
                  await crmApi.upsertCustomField(orgId, {
                    targetEntity: cfEntity,
                    fieldKey: cfKey.trim().toLowerCase().replace(/[^a-z0-9_]/g, '_'),
                    label: cfLabel.trim(),
                    fieldType: cfType,
                    options: cfType === 'SELECT' ? cfOptions.split(',').map((s) => s.trim()).filter(Boolean) : undefined,
                  });
                  setCfKey('');
                  setCfLabel('');
                  setCfOptions('');
                  pushToast('Custom field definition saved.', 'success');
                  onRefresh();
                } catch (err: unknown) {
                  pushToast(err instanceof ApiClientError ? err.message : 'Unable to save custom field.', 'error');
                }
              }}
              style={{ display: 'grid', gap: 8 }}
            >
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                <select className="forge-select" value={cfEntity} onChange={(e) => setCfEntity(e.target.value as typeof cfEntity)}>
                  <option value="CONTACT">Contact</option>
                  <option value="LEAD">Lead</option>
                  <option value="DEAL">Deal</option>
                </select>
                <select className="forge-select" value={cfType} onChange={(e) => setCfType(e.target.value as typeof cfType)}>
                  <option value="TEXT">TEXT</option>
                  <option value="NUMBER">NUMBER</option>
                  <option value="DATE">DATE</option>
                  <option value="SELECT">SELECT</option>
                  <option value="BOOLEAN">BOOLEAN</option>
                </select>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                <input className="forge-input" placeholder="key (e.g. preferred_time)" value={cfKey} onChange={(e) => setCfKey(e.target.value)} required />
                <input className="forge-input" placeholder="Label (Preferred Slot)" value={cfLabel} onChange={(e) => setCfLabel(e.target.value)} required />
              </div>
              {cfType === 'SELECT' ? (
                <input className="forge-input" placeholder="Comma options (Morning, Evening)" value={cfOptions} onChange={(e) => setCfOptions(e.target.value)} />
              ) : null}
              <button type="submit" className="forge-btn-primary" style={{ padding: '6px 10px', fontSize: 12, display: 'inline-flex', gap: 5, alignItems: 'center', justifyContent: 'center' }}>
                <Plus size={13} /> Save Custom Field
              </button>
            </form>
          ) : null}
        </div>

        <div className="forge-card" style={{ padding: 16, display: 'grid', gap: 10 }}>
          <h4 style={{ margin: 0, fontSize: 14, fontWeight: 800, display: 'flex', alignItems: 'center', gap: 5 }}>
            <Tag size={14} /> Lead Tags ({tags.length}) &amp; Sources ({sources.length})
          </h4>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {tags.map((t) => (
              <span key={t.id} style={{ fontSize: 11, padding: '3px 8px', borderRadius: 99, border: `1px solid ${t.colorHex}`, color: t.colorHex, fontWeight: 700 }}>
                {t.label}
              </span>
            ))}
          </div>
          {canConfigure ? (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!tagCode.trim() || !tagLabel.trim()) return;
                await crmApi.upsertTag(orgId, {
                  code: tagCode.trim().toUpperCase().replace(/[^A-Z0-9_]/g, '_'),
                  label: tagLabel.trim(),
                  colorHex: '#AD2720',
                });
                setTagCode('');
                setTagLabel('');
                pushToast('Tag saved.', 'success');
                onRefresh();
              }}
              style={{ display: 'flex', gap: 6 }}
            >
              <input className="forge-input" style={{ width: 110 }} placeholder="HOT_TRIAL" value={tagCode} onChange={(e) => setTagCode(e.target.value)} required />
              <input className="forge-input" placeholder="Tag label" value={tagLabel} onChange={(e) => setTagLabel(e.target.value)} required />
              <button type="submit" className="forge-btn-secondary" style={{ fontSize: 11, padding: '6px 10px' }}>+ Tag</button>
            </form>
          ) : null}
          {canConfigure ? (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!sourceCode.trim() || !sourceName.trim()) return;
                await crmApi.createLeadSource(orgId, {
                  code: sourceCode.trim().toUpperCase().replace(/[^A-Z0-9_]/g, '_'),
                  name: sourceName.trim(),
                });
                setSourceCode('');
                setSourceName('');
                pushToast('Lead source saved.', 'success');
                onRefresh();
              }}
              style={{ display: 'flex', gap: 6 }}
            >
              <input className="forge-input" style={{ width: 110 }} placeholder="CORPORATE" value={sourceCode} onChange={(e) => setSourceCode(e.target.value)} required />
              <input className="forge-input" placeholder="Source name" value={sourceName} onChange={(e) => setSourceName(e.target.value)} required />
              <button type="submit" className="forge-btn-secondary" style={{ fontSize: 11, padding: '6px 10px' }}>+ Source</button>
            </form>
          ) : null}
        </div>
      </div>

      {/* SLA Policies + Authenticated Web Lead Capture Integration */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 14 }}>
        <div className="forge-card" style={{ padding: 16 }}>
          <h4 style={{ margin: '0 0 10px', fontSize: 14, fontWeight: 800 }}>SLA &amp; Routing ({routingConfig.slaPolicies.length} / {routingConfig.assignmentRules.length})</h4>
          {routingConfig.slaPolicies.map((s) => (
            <div key={String(s.id)} style={{ fontSize: 12, padding: '6px 0', borderBottom: '1px solid var(--forge-border)' }}>
              <strong>{String(s.name)}</strong> — 1st Reply: {String(s.firstResponseMins)}m / Next Action: {String(s.nextActionHours)}h
            </div>
          ))}
          {routingConfig.assignmentRules.map((r) => (
            <div key={String(r.id)} style={{ fontSize: 12, padding: '6px 0', borderBottom: '1px solid var(--forge-border)' }}>
              <strong>{String(r.name)}</strong> — Strategy: {String(r.strategy)}
            </div>
          ))}
        </div>

        <div className="forge-card" style={{ padding: 16, display: 'grid', gap: 8 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            <h4 style={{ margin: 0, fontSize: 14, fontWeight: 800, display: 'flex', alignItems: 'center', gap: 5 }}>
              <Code2 size={14} /> Branch Web Lead Capture Snippet
            </h4>
            <button
              type="button"
              className="forge-btn-secondary"
              style={{ padding: '4px 9px', fontSize: 11, display: 'inline-flex', gap: 4, alignItems: 'center' }}
              onClick={() => {
                if (typeof navigator !== 'undefined' && navigator.clipboard) {
                  void navigator.clipboard.writeText(captureSnippet);
                  pushToast('Lead capture webhook snippet copied.', 'success');
                }
              }}
            >
              <Copy size={12} /> Copy Snippet
            </button>
          </div>
          <select className="forge-select" value={captureBranchId} onChange={(e) => setCaptureBranchId(e.target.value)}>
            {branches.map((b) => (
              <option key={b.id} value={b.id}>
                Target Branch: {b.name}
              </option>
            ))}
          </select>
          <pre style={{ margin: 0, padding: 10, borderRadius: 8, backgroundColor: '#141414', color: '#e5e5e5', fontSize: 10.5, overflowX: 'auto' }}>
            {captureSnippet}
          </pre>
        </div>
      </div>
    </div>
  );
}
