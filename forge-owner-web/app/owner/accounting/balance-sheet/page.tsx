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

export default function BalanceSheetPage() {
  const { authenticated, activeOrgId, activeLegalEntityId, hasPermission, pushToast } =
    useOwnerApp();
  const [asOf, setAsOf] = useState(() => new Date().toISOString().slice(0, 10));
  const [data, setData] = useState<Awaited<ReturnType<typeof accountingApi.getBalanceSheet>> | null>(null);
  const [errorText, setErrorText] = useState<string | null>(null);

  const loadBs = useCallback(async () => {
    if (!authenticated || !activeOrgId) return;
    setErrorText(null);
    try {
      const res = await accountingApi.getBalanceSheet(activeOrgId, {
        legalEntityId: activeLegalEntityId || undefined,
        asOf,
      });
      setData(res);
    } catch (err: unknown) {
      setErrorText(err instanceof ApiClientError ? err.message : 'Failed loading Balance Sheet.');
    }
  }, [activeLegalEntityId, activeOrgId, asOf, authenticated]);

  useEffect(() => {
    if (authenticated && activeOrgId) loadBs();
  }, [authenticated, activeOrgId, loadBs]);

  return (
    <OwnerShell title="Balance Sheet (Statement of Financial Position)" breadcrumbLabel="Balance Sheet">
      <AccountingSubNav
        rightSlot={
          hasPermission('REPORT_EXPORT') ? (
            <button
              type="button"
              className="forge-btn-secondary"
              style={{ fontSize: 12 }}
              onClick={() =>
                accountingApi
                  .exportCsv(activeOrgId, 'balance-sheet', {
                    legalEntityId: activeLegalEntityId || undefined,
                    asOf,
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
              <label style={{ fontSize: 12 }}>
                As Of Date{' '}
                <input type="date" className="forge-input" style={{ width: 'auto', marginLeft: 6 }} value={asOf} onChange={(e) => setAsOf(e.target.value)} />
              </label>
              <button type="button" className="forge-btn-primary" style={{ fontSize: 12 }} onClick={loadBs}>
                Refresh
              </button>
            </div>
            {data ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, fontWeight: 800, color: data.isBalanced ? 'var(--forge-success)' : 'var(--forge-danger)' }}>
                <CheckCircle2 size={16} />
                <span>
                  {data.isBalanced
                    ? 'Assets === Liabilities + Equity (Diff: ₹0.00)'
                    : `Variance: ${formatMinorUnits(data.reconciliationDifference)}`}
                </span>
              </div>
            ) : null}
          </div>

          {errorText ? <ErrorState message={errorText} onRetry={loadBs} /> : null}

          {data ? (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: 16 }}>
              <div className="forge-card" style={{ padding: 20 }}>
                <h3 style={{ margin: '0 0 12px', fontSize: 16, fontWeight: 900 }}>Assets</h3>
                <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                  <tbody>
                    {data.assets.rows.map((r) => (
                      <tr key={r.accountId} style={{ borderBottom: '1px solid var(--forge-border)', fontSize: 13 }}>
                        <td style={{ padding: '8px 4px' }}>{r.code} — {r.name}</td>
                        <td className="tabular-nums" style={{ padding: '8px 4px', textAlign: 'right', fontWeight: 700 }}>{formatMinorUnits(r.balance)}</td>
                      </tr>
                    ))}
                    <tr style={{ fontWeight: 900, fontSize: 15, backgroundColor: 'var(--forge-surface-muted)' }}>
                      <td style={{ padding: '10px 6px' }}>Total Assets</td>
                      <td className="tabular-nums" style={{ padding: '10px 6px', textAlign: 'right' }}>{formatMinorUnits(data.assets.total)}</td>
                    </tr>
                  </tbody>
                </table>
              </div>

              <div className="forge-card" style={{ padding: 20 }}>
                <h3 style={{ margin: '0 0 12px', fontSize: 16, fontWeight: 900 }}>Liabilities & Owner Equity</h3>
                <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                  <tbody>
                    {data.liabilities.rows.map((r) => (
                      <tr key={r.accountId} style={{ borderBottom: '1px solid var(--forge-border)', fontSize: 13 }}>
                        <td style={{ padding: '8px 4px' }}>{r.code} — {r.name}</td>
                        <td className="tabular-nums" style={{ padding: '8px 4px', textAlign: 'right', fontWeight: 700 }}>{formatMinorUnits(r.balance)}</td>
                      </tr>
                    ))}
                    <tr style={{ fontWeight: 800, backgroundColor: 'var(--forge-surface-muted)' }}>
                      <td style={{ padding: '9px 6px' }}>Total Liabilities</td>
                      <td className="tabular-nums" style={{ padding: '9px 6px', textAlign: 'right' }}>{formatMinorUnits(data.liabilities.total)}</td>
                    </tr>
                    {data.equity.rows.map((r) => (
                      <tr key={r.accountId} style={{ borderBottom: '1px solid var(--forge-border)', fontSize: 13 }}>
                        <td style={{ padding: '8px 4px' }}>{r.code} — {r.name}</td>
                        <td className="tabular-nums" style={{ padding: '8px 4px', textAlign: 'right', fontWeight: 700 }}>{formatMinorUnits(r.balance)}</td>
                      </tr>
                    ))}
                    <tr style={{ borderBottom: '1px solid var(--forge-border)', fontSize: 13 }}>
                      <td style={{ padding: '8px 4px', fontStyle: 'italic' }}>Unclosed Current Period Net Earnings</td>
                      <td className="tabular-nums" style={{ padding: '8px 4px', textAlign: 'right', fontWeight: 700 }}>{formatMinorUnits(data.equity.unclosedCurrentPeriodEarnings)}</td>
                    </tr>
                    <tr style={{ fontWeight: 800, backgroundColor: 'var(--forge-surface-muted)' }}>
                      <td style={{ padding: '9px 6px' }}>Genuine Owner Equity</td>
                      <td className="tabular-nums" style={{ padding: '9px 6px', textAlign: 'right' }}>{formatMinorUnits(data.equity.genuineOwnerEquity)}</td>
                    </tr>
                    {data.equity.hasUnreconciledOffset ? (
                      <tr style={{ borderBottom: '1px solid var(--forge-border)', fontSize: 13, color: 'var(--forge-warning)' }}>
                        <td style={{ padding: '8px 4px', fontWeight: 700 }}>
                          3900 — Unreconciled Migration Offset (Suspense — Not Genuine Equity)
                        </td>
                        <td className="tabular-nums" style={{ padding: '8px 4px', textAlign: 'right', fontWeight: 800 }}>
                          {formatMinorUnits(data.equity.unreconciledMigrationOffset)}
                        </td>
                      </tr>
                    ) : null}
                    <tr style={{ fontWeight: 800, backgroundColor: 'var(--forge-surface-muted)' }}>
                      <td style={{ padding: '9px 6px' }}>
                        {data.equity.hasUnreconciledOffset ? 'Total Reconciliation Equity (Incl. 3900 Offset)' : 'Total Equity'}
                      </td>
                      <td className="tabular-nums" style={{ padding: '9px 6px', textAlign: 'right' }}>{formatMinorUnits(data.equity.total)}</td>
                    </tr>
                    <tr style={{ fontWeight: 900, fontSize: 15, borderTop: '2px solid var(--forge-border)' }}>
                      <td style={{ padding: '10px 6px' }}>Total Liabilities & Equity</td>
                      <td className="tabular-nums" style={{ padding: '10px 6px', textAlign: 'right' }}>{formatMinorUnits(data.totalLiabilitiesAndEquity)}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          ) : null}
        </div>
      )}
    </OwnerShell>
  );
}
