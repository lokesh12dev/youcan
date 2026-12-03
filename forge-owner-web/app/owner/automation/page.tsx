'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Bell, Play, Send, ShieldCheck } from 'lucide-react';
import { useOwnerApp } from '@/components/owner-provider';
import { OwnerShell } from '@/components/shell/OwnerShell';
import { DeniedState, ErrorState, StatusBadge } from '@/components/ui/Primitives';
import { ApiClientError } from '@/lib/api';
import { operationsApi } from '@/lib/operations-api';

export default function RemindersAutomationPage() {
  const {
    authenticated,
    activeOrgId,
    activeBranchId,
    hasPermission,
    pushToast,
  } = useOwnerApp();

  const [data, setData] = useState<Awaited<ReturnType<typeof operationsApi.listReminders>> | null>(null);
  const [eventType, setEventType] = useState<'EXPIRY_SOON' | 'INVOICE_DUE' | 'FREEZE_ENDING' | 'PT_APPOINTMENT' | 'LOW_PT_BALANCE'>('EXPIRY_SOON');
  const [channel, setChannel] = useState<'IN_APP' | 'WHATSAPP_MOCK'>('IN_APP');
  const [leadDays, setLeadDays] = useState('7');
  const [templateBody, setTemplateBody] = useState('Hi {name}, your FORGE contract {ref} expires on {date}. Visit desk or FORGE app to renew.');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    if (!authenticated || !activeOrgId || !hasPermission('REMINDERS_READ')) return;
    setLoading(true);
    setErrorText(null);
    try {
      const res = await operationsApi.listReminders(activeOrgId, activeBranchId || undefined);
      setData(res);
    } catch (err: unknown) {
      setErrorText(err instanceof ApiClientError ? err.message : 'Failed to load reminders.');
    } finally {
      setLoading(false);
    }
  }, [authenticated, activeOrgId, activeBranchId, hasPermission]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleSaveRule = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await operationsApi.upsertReminderRule(activeOrgId, {
        branchId: activeBranchId || undefined,
        eventType,
        channel,
        leadDays: Number(leadDays),
        isEnabled: true,
        templateBody,
      });
      pushToast('Reminder rule saved & enabled (mock-safe).', 'success');
      loadAll();
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : 'Failed to save rule.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleEvaluate = async () => {
    setBusy(true);
    try {
      const out = await operationsApi.evaluateReminders(activeOrgId, {
        branchId: activeBranchId || undefined,
      });
      pushToast(`Evaluated reminders (${out.newIntentsCreated} new deduplicated intents).`, 'success');
      loadAll();
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : 'Evaluation failed.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleDispatch = async (id: string) => {
    try {
      await operationsApi.dispatchReminderIntent(activeOrgId, id);
      pushToast('Processed reminder intent via MockMessagingProvider.', 'success');
      loadAll();
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : 'Dispatch failed.', 'error');
    }
  };

  return (
    <OwnerShell title="Reminder Automation & Preparation" breadcrumbLabel="Reminders">
      {!hasPermission('REMINDERS_READ') ? (
        <DeniedState title="Reminders Access Denied" description="Requires REMINDERS_READ permission." />
      ) : errorText ? (
        <ErrorState message={errorText} onRetry={loadAll} />
      ) : loading || !data ? (
        <div className="forge-card" style={{ padding: 28, fontWeight: 700 }}>Loading reminder rules & queued intents...</div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div style={{ padding: 12, borderRadius: 12, border: '1px solid var(--forge-border)', backgroundColor: 'var(--forge-surface-muted)', fontSize: 12, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <ShieldCheck size={16} />
              <span>Phase 4 Safety Boundary: Intents execute ONLY via MockMessagingProvider (`IN_APP` / `WHATSAPP_MOCK`). Live WhatsApp/IG remain disabled until Phase 6+.</span>
            </div>
            {hasPermission('REMINDERS_MANAGE') ? (
              <button type="button" className="forge-btn-primary" style={{ fontSize: 12, padding: '7px 14px', display: 'inline-flex', alignItems: 'center', gap: 6 }} disabled={busy} onClick={handleEvaluate}>
                <Play size={14} /> Evaluate Candidates Now
              </button>
            ) : null}
          </div>

          {hasPermission('REMINDERS_MANAGE') ? (
            <form onSubmit={handleSaveRule} className="forge-card" style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', fontWeight: 800, fontSize: 14 }}>
                <Bell size={16} /> Configure Automated Reminder Rule
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 8 }}>
                <select className="forge-select" value={eventType} onChange={(e) => setEventType(e.target.value as typeof eventType)}>
                  <option value="EXPIRY_SOON">Membership Expiring Soon</option>
                  <option value="INVOICE_DUE">Overdue / Due Invoice</option>
                  <option value="FREEZE_ENDING">Freeze Ending Soon</option>
                  <option value="PT_APPOINTMENT">Upcoming PT Session</option>
                  <option value="LOW_PT_BALANCE">Low PT Session Balance</option>
                </select>
                <select className="forge-select" value={channel} onChange={(e) => setChannel(e.target.value as typeof channel)}>
                  <option value="IN_APP">FORGE In-App Portal</option>
                  <option value="WHATSAPP_MOCK">WhatsApp (Mock Provider Only)</option>
                </select>
                <input className="forge-input" value={leadDays} onChange={(e) => setLeadDays(e.target.value)} placeholder="Lead days" required />
              </div>
              <input className="forge-input" value={templateBody} onChange={(e) => setTemplateBody(e.target.value)} required />
              <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <button type="submit" className="forge-btn-secondary" disabled={busy}>Save & Enable Rule</button>
              </div>
            </form>
          ) : null}

          <div className="forge-card" style={{ padding: 18 }}>
            <div style={{ fontWeight: 800, fontSize: 14, marginBottom: 10 }}>Active Rules ({data.rules.length})</div>
            {data.rules.length === 0 ? (
              <div style={{ fontSize: 13, color: 'var(--forge-ink-muted)' }}>No reminder rules configured yet.</div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {data.rules.map((r) => (
                  <div key={r.id} style={{ padding: 10, borderRadius: 10, border: '1px solid var(--forge-border)', fontSize: 12, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div>
                      <strong>{r.eventType}</strong> • {r.channel} • Lead {r.leadDays}d
                      <div style={{ color: 'var(--forge-ink-muted)' }}>{r.templateBody}</div>
                    </div>
                    <StatusBadge status={r.isEnabled ? 'ACTIVE' : 'INACTIVE'} label={r.isEnabled ? 'ENABLED' : 'PAUSED'} />
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="forge-card" style={{ padding: 18 }}>
            <div style={{ fontWeight: 800, fontSize: 14, marginBottom: 10 }}>Queued & Dispatched Reminder Intents ({data.intents.length})</div>
            {data.intents.length === 0 ? (
              <div style={{ fontSize: 13, color: 'var(--forge-ink-muted)' }}>No intents evaluated yet.</div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {data.intents.map((it) => (
                  <div key={it.id} style={{ padding: 10, borderRadius: 10, border: '1px solid var(--forge-border)', fontSize: 12, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                    <div>
                      <strong>{it.customer.fullName}</strong> ({it.customer.customerCode}) • {it.eventType} • {it.channel}
                      <div style={{ color: 'var(--forge-ink-muted)', marginTop: 2 }}>{it.renderedMessage}</div>
                      {it.skipReason ? <div style={{ color: 'var(--forge-warning)', marginTop: 2 }}>{it.skipReason}</div> : null}
                    </div>
                    <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                      <StatusBadge status={it.status === 'DISPATCHED_MOCK' ? 'ACTIVE' : it.status === 'BLOCKED' || it.status === 'SKIPPED' ? 'INACTIVE' : 'SETUP'} label={it.status} />
                      {hasPermission('REMINDERS_MANAGE') && it.status === 'PENDING_APPROVAL' ? (
                        <button type="button" className="forge-btn-primary" style={{ fontSize: 11, padding: '4px 10px', display: 'inline-flex', alignItems: 'center', gap: 4 }} onClick={() => handleDispatch(it.id)}>
                          <Send size={12} /> Mock Send
                        </button>
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </OwnerShell>
  );
}
