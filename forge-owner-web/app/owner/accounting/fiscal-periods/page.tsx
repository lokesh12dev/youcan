'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Lock, ShieldAlert, Unlock } from 'lucide-react';
import { accountingApi, FiscalPeriodDto, FiscalYearDto } from '@/lib/accounting-api';
import { ApiClientError } from '@/lib/api';
import { useOwnerApp } from '@/components/owner-provider';
import { AccountingSubNav } from '@/components/accounting/AccountingSubNav';
import { OwnerShell } from '@/components/shell/OwnerShell';
import { Modal } from '@/components/ui/Overlays';
import { DeniedState, ErrorState, FormField, StatusBadge } from '@/components/ui/Primitives';

export default function FiscalPeriodsPage() {
  const { authenticated, activeOrgId, activeLegalEntityId, hasPermission, pushToast } =
    useOwnerApp();
  const [years, setYears] = useState<FiscalYearDto[]>([]);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [reopenTarget, setReopenTarget] = useState<FiscalPeriodDto | null>(null);
  const [reopenReason, setReopenReason] = useState('');
  const [busy, setBusy] = useState(false);

  const loadYears = useCallback(async () => {
    if (!authenticated || !activeOrgId) return;
    setErrorText(null);
    try {
      const res = await accountingApi.listFiscalYears(
        activeOrgId,
        activeLegalEntityId || undefined,
      );
      setYears(res.fiscalYears);
    } catch (err: unknown) {
      setErrorText(err instanceof ApiClientError ? err.message : 'Failed loading fiscal periods.');
    }
  }, [activeLegalEntityId, activeOrgId, authenticated]);

  useEffect(() => {
    if (authenticated && activeOrgId) loadYears();
  }, [authenticated, activeOrgId, loadYears]);

  async function handleTransition(p: FiscalPeriodDto, mode: 'soft-close' | 'lock') {
    if (!activeOrgId) return;
    setBusy(true);
    try {
      if (mode === 'soft-close') {
        await accountingApi.softClosePeriod(activeOrgId, p.id);
        pushToast(`${p.name} transitioned to SOFT_CLOSED.`, 'success');
      } else {
        await accountingApi.lockPeriod(activeOrgId, p.id);
        pushToast(`${p.name} is now strictly LOCKED.`, 'success');
      }
      await loadYears();
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : 'Period action failed.', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function handleReopen(e: React.FormEvent) {
    e.preventDefault();
    if (!reopenTarget || !activeOrgId) return;
    setBusy(true);
    try {
      await accountingApi.reopenPeriod(activeOrgId, reopenTarget.id, reopenReason.trim());
      setReopenTarget(null);
      setReopenReason('');
      pushToast('Locked period reopened & audit-logged.', 'success');
      await loadYears();
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : 'Reopen denied.', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function handleCloseYear(fy: FiscalYearDto) {
    if (!activeOrgId) return;
    setBusy(true);
    try {
      const res = await accountingApi.closeFiscalYear(activeOrgId, fy.id);
      pushToast(`Closed ${fy.code}. Closing voucher: ${res.closingVoucherNumber ?? 'None needed'}.`, 'success');
      await loadYears();
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : 'Year-end close failed.', 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <OwnerShell title="Fiscal Years & Period Lock Controls" breadcrumbLabel="Fiscal Periods">
      <AccountingSubNav />
      {!hasPermission('ACCOUNTING_READ') ? (
        <DeniedState title="Restricted" description="Requires ACCOUNTING_READ." />
      ) : errorText ? (
        <ErrorState message={errorText} onRetry={loadYears} />
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          {years.map((fy) => (
            <div key={fy.id} className="forge-card" style={{ padding: 20 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14, flexWrap: 'wrap', gap: 10 }}>
                <div>
                  <h3 style={{ margin: 0, fontSize: 16, fontWeight: 900 }}>
                    {fy.name} ({fy.code})
                  </h3>
                  <div style={{ fontSize: 12, color: 'var(--forge-ink-muted)' }}>
                    {fy.startDate} to {fy.endDate}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                  <StatusBadge status={fy.isClosed ? 'ACTIVE' : 'SETUP'} label={fy.isClosed ? 'YEAR CLOSED' : 'ACTIVE FY'} />
                  {!fy.isClosed && hasPermission('FISCAL_PERIOD_LOCK') && hasPermission('JOURNAL_POST') ? (
                    <button type="button" disabled={busy} className="forge-btn-secondary" style={{ fontSize: 12 }} onClick={() => handleCloseYear(fy)}>
                      <ShieldAlert size={13} /> Execute Year-End Close
                    </button>
                  ) : null}
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 10 }}>
                {fy.periods.map((p) => (
                  <div key={p.id} style={{ padding: 12, borderRadius: 12, border: '1px solid var(--forge-border)', backgroundColor: 'var(--forge-surface-muted)', display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <strong style={{ fontSize: 13 }}>{p.name}</strong>
                      <StatusBadge status={p.status === 'OPEN' ? 'ACTIVE' : p.status === 'LOCKED' ? 'PAUSED' : 'SETUP'} label={p.status} />
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--forge-ink-muted)' }}>{p.startDate} .. {p.endDate}</div>
                    {p.lastReason ? <div style={{ fontSize: 11, fontStyle: 'italic' }}>Audit: {p.lastReason}</div> : null}

                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 4 }}>
                      {p.status === 'OPEN' && hasPermission('FISCAL_PERIOD_LOCK') ? (
                        <>
                          <button type="button" disabled={busy} className="forge-btn-secondary" style={{ padding: '4px 8px', fontSize: 11 }} onClick={() => handleTransition(p, 'soft-close')}>
                            Soft Close
                          </button>
                          <button type="button" disabled={busy} className="forge-btn-secondary" style={{ padding: '4px 8px', fontSize: 11 }} onClick={() => handleTransition(p, 'lock')}>
                            <Lock size={11} /> Lock
                          </button>
                        </>
                      ) : null}
                      {p.status === 'SOFT_CLOSED' && hasPermission('FISCAL_PERIOD_LOCK') ? (
                        <button type="button" disabled={busy} className="forge-btn-secondary" style={{ padding: '4px 8px', fontSize: 11 }} onClick={() => handleTransition(p, 'lock')}>
                          <Lock size={11} /> Hard Lock
                        </button>
                      ) : null}
                      {p.status === 'LOCKED' && hasPermission('FISCAL_PERIOD_REOPEN') ? (
                        <button
                          type="button"
                          disabled={busy}
                          className="forge-btn-secondary"
                          style={{ padding: '4px 8px', fontSize: 11 }}
                          onClick={() => setReopenTarget(p)}
                        >
                          <Unlock size={11} /> Owner Reopen
                        </button>
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal open={Boolean(reopenTarget)} onClose={() => setReopenTarget(null)} title={`Reopen Locked Period: ${reopenTarget?.name ?? ''}`}>
        <form onSubmit={handleReopen} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <FormField label="Mandatory Audit Reason (min 10 characters)">
            <textarea
              className="forge-input"
              rows={3}
              value={reopenReason}
              onChange={(e) => setReopenReason(e.target.value)}
              placeholder="Explain the statutory / auditor reason for reopening this locked fiscal period..."
              required
            />
          </FormField>
          <button type="submit" disabled={busy || reopenReason.trim().length < 10} className="forge-btn-primary">
            {busy ? 'Reopening...' : 'Confirm Audited Reopen'}
          </button>
        </form>
      </Modal>
    </OwnerShell>
  );
}
