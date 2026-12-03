'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import { accountingApi } from '@/lib/accounting-api';
import { ApiClientError } from '@/lib/api';
import { formatMinorUnits } from '@/lib/money';
import { useOwnerApp } from '@/components/owner-provider';
import { AccountingSubNav } from '@/components/accounting/AccountingSubNav';
import { OwnerShell } from '@/components/shell/OwnerShell';
import { DeniedState, ErrorState } from '@/components/ui/Primitives';

export default function ProfitLossPage() {
  const {
    authenticated,
    activeOrgId,
    activeBranchId,
    activeLegalEntityId,
    hasPermission,
    pushToast,
  } = useOwnerApp();

  const [from, setFrom] = useState(() => `${new Date().getUTCFullYear()}-04-01`);
  const [to, setTo] = useState(() => new Date().toISOString().slice(0, 10));
  const [monthly, setMonthly] = useState(true);
  const [data, setData] = useState<Awaited<ReturnType<typeof accountingApi.getProfitAndLoss>> | null>(null);
  const [errorText, setErrorText] = useState<string | null>(null);

  const loadPnl = useCallback(async () => {
    if (!authenticated || !activeOrgId) return;
    setErrorText(null);
    try {
      const res = await accountingApi.getProfitAndLoss(activeOrgId, {
        legalEntityId: activeLegalEntityId || undefined,
        branchId: activeBranchId || undefined,
        from,
        to,
        monthlyBreakdown: monthly,
      });
      setData(res);
    } catch (err: unknown) {
      setErrorText(err instanceof ApiClientError ? err.message : 'Failed loading P&L.');
    }
  }, [activeBranchId, activeLegalEntityId, activeOrgId, authenticated, from, monthly, to]);

  useEffect(() => {
    if (authenticated && activeOrgId) loadPnl();
  }, [authenticated, activeOrgId, loadPnl]);

  return (
    <OwnerShell title="Profit & Loss (Income Statement)" breadcrumbLabel="Profit & Loss">
      <AccountingSubNav
        rightSlot={
          hasPermission('REPORT_EXPORT') ? (
            <button
              type="button"
              className="forge-btn-secondary"
              style={{ fontSize: 12 }}
              onClick={() =>
                accountingApi
                  .exportCsv(activeOrgId, 'profit-and-loss', {
                    legalEntityId: activeLegalEntityId || undefined,
                    branchId: activeBranchId || undefined,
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

      {!hasPermission('REPORTS_READ') ? (
        <DeniedState title="Restricted" description="Requires REPORTS_READ permission." />
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="forge-card" style={{ padding: 14, display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
            <input type="date" className="forge-input" style={{ width: 'auto' }} value={from} onChange={(e) => setFrom(e.target.value)} />
            <input type="date" className="forge-input" style={{ width: 'auto' }} value={to} onChange={(e) => setTo(e.target.value)} />
            <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12 }}>
              <input type="checkbox" checked={monthly} onChange={(e) => setMonthly(e.target.checked)} />
              Include monthly trend
            </label>
            <button type="button" className="forge-btn-primary" style={{ fontSize: 12 }} onClick={loadPnl}>
              Run P&L
            </button>
          </div>

          {errorText ? <ErrorState message={errorText} onRetry={loadPnl} /> : null}

          {data ? (
            <>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12 }}>
                <div className="forge-card" style={{ padding: 16 }}>
                  <div style={{ fontSize: 11, color: 'var(--forge-ink-muted)', fontWeight: 700 }}>GROSS REVENUE</div>
                  <div className="tabular-nums" style={{ fontSize: 20, fontWeight: 900, marginTop: 4 }}>{formatMinorUnits(data.totals.totalIncome)}</div>
                </div>
                <div className="forge-card" style={{ padding: 16 }}>
                  <div style={{ fontSize: 11, color: 'var(--forge-ink-muted)', fontWeight: 700 }}>GROSS PROFIT ({data.margins.grossMarginPct ? `${data.margins.grossMarginPct}%` : 'N/A'})</div>
                  <div className="tabular-nums" style={{ fontSize: 20, fontWeight: 900, marginTop: 4 }}>{formatMinorUnits(data.totals.grossProfit)}</div>
                </div>
                <div className="forge-card" style={{ padding: 16 }}>
                  <div style={{ fontSize: 11, color: 'var(--forge-ink-muted)', fontWeight: 700 }}>OPERATING EBITDA ({data.margins.ebitdaMarginPct ? `${data.margins.ebitdaMarginPct}%` : 'N/A'})</div>
                  <div className="tabular-nums" style={{ fontSize: 20, fontWeight: 900, marginTop: 4 }}>{formatMinorUnits(data.totals.operatingEbitda)}</div>
                </div>
                <div className="forge-card" style={{ padding: 16 }}>
                  <div style={{ fontSize: 11, color: 'var(--forge-ink-muted)', fontWeight: 700 }}>NET PROFIT ({data.margins.netMarginPct ? `${data.margins.netMarginPct}%` : 'N/A'})</div>
                  <div className="tabular-nums" style={{ fontSize: 20, fontWeight: 900, marginTop: 4 }}>{formatMinorUnits(data.totals.netProfit)}</div>
                </div>
              </div>

              <div className="forge-card" style={{ padding: 20 }}>
                <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                  <tbody>
                    <tr style={{ backgroundColor: 'var(--forge-surface-muted)', fontWeight: 800 }}>
                      <td style={{ padding: '10px 8px' }}>1. Operating Revenue (4xxx)</td>
                      <td className="tabular-nums" style={{ padding: '10px 8px', textAlign: 'right' }}>{formatMinorUnits(data.totals.totalIncome)}</td>
                    </tr>
                    {data.sections.income.map((r) => (
                      <tr key={r.accountId} style={{ borderBottom: '1px solid var(--forge-border)', fontSize: 13 }}>
                        <td style={{ padding: '8px 16px' }}>{r.code} — {r.name}</td>
                        <td className="tabular-nums" style={{ padding: '8px', textAlign: 'right' }}>{formatMinorUnits(r.amount)}</td>
                      </tr>
                    ))}
                    <tr style={{ backgroundColor: 'var(--forge-surface-muted)', fontWeight: 800 }}>
                      <td style={{ padding: '10px 8px' }}>2. Cost of Goods Sold (5xxx)</td>
                      <td className="tabular-nums" style={{ padding: '10px 8px', textAlign: 'right' }}>{formatMinorUnits(data.totals.totalCogs)}</td>
                    </tr>
                    {data.sections.cogs.map((r) => (
                      <tr key={r.accountId} style={{ borderBottom: '1px solid var(--forge-border)', fontSize: 13 }}>
                        <td style={{ padding: '8px 16px' }}>{r.code} — {r.name}</td>
                        <td className="tabular-nums" style={{ padding: '8px', textAlign: 'right' }}>{formatMinorUnits(r.amount)}</td>
                      </tr>
                    ))}
                    <tr style={{ backgroundColor: 'var(--forge-surface-muted)', fontWeight: 800 }}>
                      <td style={{ padding: '10px 8px' }}>3. Operating Expenses (6010–6080, 6110, 6990)</td>
                      <td className="tabular-nums" style={{ padding: '10px 8px', textAlign: 'right' }}>{formatMinorUnits(data.totals.totalOperatingExpenses)}</td>
                    </tr>
                    {data.sections.operatingExpenses.map((r) => (
                      <tr key={r.accountId} style={{ borderBottom: '1px solid var(--forge-border)', fontSize: 13 }}>
                        <td style={{ padding: '8px 16px' }}>{r.code} — {r.name}</td>
                        <td className="tabular-nums" style={{ padding: '8px', textAlign: 'right' }}>{formatMinorUnits(r.amount)}</td>
                      </tr>
                    ))}
                    <tr style={{ backgroundColor: 'var(--forge-surface-muted)', fontWeight: 800 }}>
                      <td style={{ padding: '10px 8px' }}>4. Interest & Depreciation (6090, 6100)</td>
                      <td className="tabular-nums" style={{ padding: '10px 8px', textAlign: 'right' }}>{formatMinorUnits(data.totals.totalFinanceAndDepreciation)}</td>
                    </tr>
                    {data.sections.financeAndDepreciation.map((r) => (
                      <tr key={r.accountId} style={{ borderBottom: '1px solid var(--forge-border)', fontSize: 13 }}>
                        <td style={{ padding: '8px 16px' }}>{r.code} — {r.name}</td>
                        <td className="tabular-nums" style={{ padding: '8px', textAlign: 'right' }}>{formatMinorUnits(r.amount)}</td>
                      </tr>
                    ))}
                    <tr style={{ fontWeight: 900, fontSize: 15, borderTop: '2px solid var(--forge-border)' }}>
                      <td style={{ padding: '12px 8px' }}>Net Profit / (Loss)</td>
                      <td className="tabular-nums" style={{ padding: '12px 8px', textAlign: 'right' }}>{formatMinorUnits(data.totals.netProfit)}</td>
                    </tr>
                  </tbody>
                </table>
              </div>

              {data.monthlyBreakdown.length > 0 ? (
                <div className="forge-card" style={{ padding: 20, overflowX: 'auto' }}>
                  <h3 style={{ margin: '0 0 12px', fontSize: 14, fontWeight: 800 }}>Monthly Accrual Breakdown</h3>
                  <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                    <thead>
                      <tr style={{ textAlign: 'left', fontSize: 11, color: 'var(--forge-ink-muted)', borderBottom: '1px solid var(--forge-border)' }}>
                        <th style={{ padding: '6px' }}>Month</th>
                        <th style={{ padding: '6px', textAlign: 'right' }}>Income</th>
                        <th style={{ padding: '6px', textAlign: 'right' }}>COGS</th>
                        <th style={{ padding: '6px', textAlign: 'right' }}>Expenses</th>
                        <th style={{ padding: '6px', textAlign: 'right' }}>Net Profit</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.monthlyBreakdown.map((m) => (
                        <tr key={m.month} style={{ borderBottom: '1px solid var(--forge-border)', fontSize: 13 }}>
                          <td className="tabular-nums" style={{ padding: '8px 6px', fontWeight: 700 }}>{m.month}</td>
                          <td className="tabular-nums" style={{ padding: '8px 6px', textAlign: 'right' }}>{formatMinorUnits(m.income)}</td>
                          <td className="tabular-nums" style={{ padding: '8px 6px', textAlign: 'right' }}>{formatMinorUnits(m.cogs)}</td>
                          <td className="tabular-nums" style={{ padding: '8px 6px', textAlign: 'right' }}>{formatMinorUnits(m.expenses)}</td>
                          <td className="tabular-nums" style={{ padding: '8px 6px', textAlign: 'right', fontWeight: 800 }}>{formatMinorUnits(m.netProfit)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : null}
            </>
          ) : null}
        </div>
      )}
    </OwnerShell>
  );
}
