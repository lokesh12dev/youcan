'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Download } from 'lucide-react';
import { accountingApi } from '@/lib/accounting-api';
import { ApiClientError } from '@/lib/api';
import { formatMinorUnits } from '@/lib/money';
import { useOwnerApp } from '@/components/owner-provider';
import { AccountingSubNav } from '@/components/accounting/AccountingSubNav';
import { OwnerShell } from '@/components/shell/OwnerShell';
import { DeniedState, ErrorState } from '@/components/ui/Primitives';

export default function OwnerEquityPage() {
  const { authenticated, activeOrgId, activeLegalEntityId, hasPermission, pushToast } =
    useOwnerApp();
  const [from, setFrom] = useState(() => `${new Date().getUTCFullYear()}-04-01`);
  const [to, setTo] = useState(() => new Date().toISOString().slice(0, 10));
  const [data, setData] = useState<Awaited<ReturnType<typeof accountingApi.getOwnerEquity>> | null>(null);
  const [errorText, setErrorText] = useState<string | null>(null);

  const loadEq = useCallback(async () => {
    if (!authenticated || !activeOrgId) return;
    setErrorText(null);
    try {
      const res = await accountingApi.getOwnerEquity(activeOrgId, {
        legalEntityId: activeLegalEntityId || undefined,
        from,
        to,
      });
      setData(res);
    } catch (err: unknown) {
      setErrorText(err instanceof ApiClientError ? err.message : 'Failed loading Owner Equity.');
    }
  }, [activeLegalEntityId, activeOrgId, authenticated, from, to]);

  useEffect(() => {
    if (authenticated && activeOrgId) loadEq();
  }, [authenticated, activeOrgId, loadEq]);

  return (
    <OwnerShell title="Statement of Owner's Equity" breadcrumbLabel="Owner Equity">
      <AccountingSubNav
        rightSlot={
          hasPermission('REPORT_EXPORT') ? (
            <button
              type="button"
              className="forge-btn-secondary"
              style={{ fontSize: 12 }}
              onClick={() =>
                accountingApi
                  .exportCsv(activeOrgId, 'owner-equity', {
                    legalEntityId: activeLegalEntityId || undefined,
                    from,
                    to,
                  })
                  .catch((e) => pushToast(String(e), 'error'))
              }
            >
              <Download size={13} /> Export CSV
            </button>
          ) : null
        }
      />

      {!hasPermission('ACCOUNTING_READ') ? (
        <DeniedState title="Restricted" description="Requires ACCOUNTING_READ." />
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="forge-card" style={{ padding: 14, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
            <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
              <input type="date" className="forge-input" style={{ width: 'auto' }} value={from} onChange={(e) => setFrom(e.target.value)} />
              <input type="date" className="forge-input" style={{ width: 'auto' }} value={to} onChange={(e) => setTo(e.target.value)} />
              <button type="button" className="forge-btn-primary" style={{ fontSize: 12 }} onClick={loadEq}>Refresh</button>
            </div>
            {data ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, fontWeight: 800, color: data.isReconciled ? 'var(--forge-success)' : 'var(--forge-danger)' }}>
                <CheckCircle2 size={16} />
                <span>{data.isReconciled ? 'Reconciled to Balance Sheet Equity' : 'Mismatch'}</span>
              </div>
            ) : null}
          </div>

          {errorText ? <ErrorState message={errorText} onRetry={loadEq} /> : null}

          {data ? (
            <div className="forge-card" style={{ padding: 20, maxWidth: 680 }}>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <tbody>
                  {[
                    { label: `Opening Owner Equity (Before ${data.period.from})`, val: data.openingEquity },
                    { label: '+ Owner Capital & Contributions (3010, 3020)', val: data.capitalContributions },
                    { label: '+ Period Accrual Net Profit / (Loss)', val: data.netProfitOrLoss },
                    { label: '- Owner Drawings (3030)', val: data.ownerDrawings },
                    { label: '+ Opening Balance Offset Net Movement (3900)', val: data.openingBalanceOffsetMovement },
                    { label: '+ Other Direct Retained Adjustments', val: data.otherEquityAdjustments },
                  ].map((item) => (
                    <tr key={item.label} style={{ borderBottom: '1px solid var(--forge-border)', fontSize: 14 }}>
                      <td style={{ padding: '11px 6px' }}>{item.label}</td>
                      <td className="tabular-nums" style={{ padding: '11px 6px', textAlign: 'right', fontWeight: 700 }}>{formatMinorUnits(item.val)}</td>
                    </tr>
                  ))}
                  <tr style={{ fontWeight: 900, fontSize: 16, backgroundColor: 'var(--forge-surface-muted)' }}>
                    <td style={{ padding: '12px 6px' }}>Closing Owner Equity ({data.period.to})</td>
                    <td className="tabular-nums" style={{ padding: '12px 6px', textAlign: 'right' }}>{formatMinorUnits(data.closingEquity)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          ) : null}
        </div>
      )}
    </OwnerShell>
  );
}
