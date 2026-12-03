'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { CheckCircle2, Download } from 'lucide-react';
import { accountingApi } from '@/lib/accounting-api';
import { ApiClientError } from '@/lib/api';
import { formatMinorUnits } from '@/lib/money';
import { useOwnerApp } from '@/components/owner-provider';
import { AccountingSubNav } from '@/components/accounting/AccountingSubNav';
import { OwnerShell } from '@/components/shell/OwnerShell';
import { DeniedState, ErrorState } from '@/components/ui/Primitives';

export default function TrialBalancePage() {
  const { authenticated, activeOrgId, activeLegalEntityId, hasPermission, pushToast } =
    useOwnerApp();
  const [from, setFrom] = useState('');
  const [to, setTo] = useState(() => new Date().toISOString().slice(0, 10));
  const [includeZero, setIncludeZero] = useState(false);
  const [data, setData] = useState<Awaited<ReturnType<typeof accountingApi.getTrialBalance>> | null>(null);
  const [errorText, setErrorText] = useState<string | null>(null);

  const loadTb = useCallback(async () => {
    if (!authenticated || !activeOrgId) return;
    setErrorText(null);
    try {
      const res = await accountingApi.getTrialBalance(activeOrgId, {
        legalEntityId: activeLegalEntityId || undefined,
        from: from || undefined,
        to,
        includeZero,
      });
      setData(res);
    } catch (err: unknown) {
      setErrorText(err instanceof ApiClientError ? err.message : 'Failed loading Trial Balance.');
    }
  }, [activeLegalEntityId, activeOrgId, authenticated, from, includeZero, to]);

  useEffect(() => {
    if (authenticated && activeOrgId) loadTb();
  }, [authenticated, activeOrgId, loadTb]);

  return (
    <OwnerShell title="Trial Balance" breadcrumbLabel="Trial Balance">
      <AccountingSubNav
        rightSlot={
          hasPermission('REPORT_EXPORT') ? (
            <button
              type="button"
              className="forge-btn-secondary"
              style={{ fontSize: 12 }}
              onClick={() =>
                accountingApi
                  .exportCsv(activeOrgId, 'trial-balance', {
                    legalEntityId: activeLegalEntityId || undefined,
                    from: from || undefined,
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
          <div className="forge-card" style={{ padding: 14, display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
              <label style={{ fontSize: 12 }}>
                From (optional){' '}
                <input type="date" className="forge-input" style={{ width: 'auto', marginLeft: 6 }} value={from} onChange={(e) => setFrom(e.target.value)} />
              </label>
              <label style={{ fontSize: 12 }}>
                As Of{' '}
                <input type="date" className="forge-input" style={{ width: 'auto', marginLeft: 6 }} value={to} onChange={(e) => setTo(e.target.value)} />
              </label>
              <label style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 6 }}>
                <input type="checkbox" checked={includeZero} onChange={(e) => setIncludeZero(e.target.checked)} />
                Show zero accounts
              </label>
            </div>

            {data ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, fontWeight: 800, color: data.isBalanced ? 'var(--forge-success)' : 'var(--forge-danger)' }}>
                <CheckCircle2 size={16} />
                <span>{data.isBalanced ? 'Balanced (Variance: ₹0.00)' : `Variance: ${formatMinorUnits(data.difference)}`}</span>
              </div>
            ) : null}
          </div>

          {errorText ? <ErrorState message={errorText} onRetry={loadTb} /> : null}

          {data ? (
            <div className="forge-card" style={{ padding: 16, overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 780 }}>
                <thead>
                  <tr style={{ textAlign: 'left', fontSize: 11, color: 'var(--forge-ink-muted)', borderBottom: '1px solid var(--forge-border)' }}>
                    <th style={{ padding: '8px 6px' }}>Code</th>
                    <th style={{ padding: '8px 6px' }}>Account</th>
                    <th style={{ padding: '8px 6px', textAlign: 'right' }}>Open DR</th>
                    <th style={{ padding: '8px 6px', textAlign: 'right' }}>Open CR</th>
                    <th style={{ padding: '8px 6px', textAlign: 'right' }}>Period DR</th>
                    <th style={{ padding: '8px 6px', textAlign: 'right' }}>Period CR</th>
                    <th style={{ padding: '8px 6px', textAlign: 'right' }}>Closing DR</th>
                    <th style={{ padding: '8px 6px', textAlign: 'right' }}>Closing CR</th>
                  </tr>
                </thead>
                <tbody>
                  {data.rows.map((r) => (
                    <tr key={r.accountId} style={{ borderBottom: '1px solid var(--forge-border)', fontSize: 13 }}>
                      <td className="tabular-nums" style={{ padding: '9px 6px', fontWeight: 800 }}>
                        <Link href={`/owner/accounting/accounts/${r.accountId}`} style={{ color: 'inherit' }}>{r.code}</Link>
                      </td>
                      <td style={{ padding: '9px 6px' }}>{r.name}</td>
                      <td className="tabular-nums" style={{ padding: '9px 6px', textAlign: 'right' }}>{formatMinorUnits(r.openingDebit)}</td>
                      <td className="tabular-nums" style={{ padding: '9px 6px', textAlign: 'right' }}>{formatMinorUnits(r.openingCredit)}</td>
                      <td className="tabular-nums" style={{ padding: '9px 6px', textAlign: 'right' }}>{formatMinorUnits(r.periodDebit)}</td>
                      <td className="tabular-nums" style={{ padding: '9px 6px', textAlign: 'right' }}>{formatMinorUnits(r.periodCredit)}</td>
                      <td className="tabular-nums" style={{ padding: '9px 6px', textAlign: 'right', fontWeight: 700 }}>{formatMinorUnits(r.closingDebit)}</td>
                      <td className="tabular-nums" style={{ padding: '9px 6px', textAlign: 'right', fontWeight: 700 }}>{formatMinorUnits(r.closingCredit)}</td>
                    </tr>
                  ))}
                  <tr style={{ fontWeight: 900, backgroundColor: 'var(--forge-surface-muted)' }}>
                    <td colSpan={2} style={{ padding: '10px 6px' }}>TOTALS</td>
                    <td className="tabular-nums" style={{ padding: '10px 6px', textAlign: 'right' }}>{formatMinorUnits(data.totals.openingDebit)}</td>
                    <td className="tabular-nums" style={{ padding: '10px 6px', textAlign: 'right' }}>{formatMinorUnits(data.totals.openingCredit)}</td>
                    <td className="tabular-nums" style={{ padding: '10px 6px', textAlign: 'right' }}>{formatMinorUnits(data.totals.periodDebit)}</td>
                    <td className="tabular-nums" style={{ padding: '10px 6px', textAlign: 'right' }}>{formatMinorUnits(data.totals.periodCredit)}</td>
                    <td className="tabular-nums" style={{ padding: '10px 6px', textAlign: 'right' }}>{formatMinorUnits(data.totals.closingDebit)}</td>
                    <td className="tabular-nums" style={{ padding: '10px 6px', textAlign: 'right' }}>{formatMinorUnits(data.totals.closingCredit)}</td>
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
