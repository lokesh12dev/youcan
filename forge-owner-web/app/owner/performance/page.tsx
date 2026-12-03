'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useOwnerApp } from '@/components/owner-provider';
import { OwnerShell } from '@/components/shell/OwnerShell';
import { FinanceSubNav, useFinanceViewMode } from '@/components/finance/FinanceSubNav';
import { DeniedState, ErrorState, KpiCard, StatusBadge } from '@/components/ui/Primitives';
import { ApiClientError } from '@/lib/api';
import { financeApi, ProfitTrackerResponse } from '@/lib/finance-api';
import { formatMinorUnits } from '@/lib/money';

export default function ProfitTrackerPage() {
  const {
    authenticated,
    activeOrgId,
    activeBranchId,
    activeLegalEntityId,
    hasPermission,
  } = useOwnerApp();
  const { mode, toggleMode } = useFinanceViewMode();

  const [from, setFrom] = useState('2026-04-01');
  const [to, setTo] = useState(() => new Date().toISOString().slice(0, 10));
  const [compareFrom, setCompareFrom] = useState('');
  const [compareTo, setCompareTo] = useState('');
  const [data, setData] = useState<ProfitTrackerResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorText, setErrorText] = useState<string | null>(null);

  const loadProfit = useCallback(async () => {
    if (!authenticated || !activeOrgId || !hasPermission('ACCOUNTING_READ')) return;
    setLoading(true);
    setErrorText(null);
    try {
      const res = await financeApi.getProfitTracker(activeOrgId, {
        legalEntityId: activeLegalEntityId || undefined,
        branchId: activeBranchId || undefined,
        from: from || undefined,
        to: to || undefined,
        compareFrom: compareFrom || undefined,
        compareTo: compareTo || undefined,
      });
      setData(res);
    } catch (err: unknown) {
      setErrorText(err instanceof ApiClientError ? err.message : 'Failed to load Profit Tracker.');
    } finally {
      setLoading(false);
    }
  }, [authenticated, activeOrgId, activeLegalEntityId, activeBranchId, from, to, compareFrom, compareTo, hasPermission]);

  useEffect(() => {
    loadProfit();
  }, [loadProfit]);

  return (
    <OwnerShell title="Profit Tracker & Margins" breadcrumbLabel="Profit Tracker">
      <FinanceSubNav mode={mode} onToggleMode={toggleMode} />

      {!hasPermission('ACCOUNTING_READ') ? (
        <DeniedState title="Profit Tracker Access Denied" description="Requires ACCOUNTING_READ permission." />
      ) : errorText ? (
        <ErrorState message={errorText} onRetry={loadProfit} />
      ) : loading && !data ? (
        <div className="forge-card" style={{ padding: 28, fontWeight: 700 }}>
          Calculating live accrual P&L margins...
        </div>
      ) : data ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          <div className="forge-card" style={{ padding: 14, display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
            <label style={{ fontSize: 12, fontWeight: 700 }}>
              From <input type="date" className="forge-input" style={{ width: 'auto', marginLeft: 4 }} value={from} onChange={(e) => setFrom(e.target.value)} />
            </label>
            <label style={{ fontSize: 12, fontWeight: 700 }}>
              To <input type="date" className="forge-input" style={{ width: 'auto', marginLeft: 4 }} value={to} onChange={(e) => setTo(e.target.value)} />
            </label>
            <label style={{ fontSize: 12, fontWeight: 700 }}>
              Compare From <input type="date" className="forge-input" style={{ width: 'auto', marginLeft: 4 }} value={compareFrom} onChange={(e) => setCompareFrom(e.target.value)} />
            </label>
            <label style={{ fontSize: 12, fontWeight: 700 }}>
              Compare To <input type="date" className="forge-input" style={{ width: 'auto', marginLeft: 4 }} value={compareTo} onChange={(e) => setCompareTo(e.target.value)} />
            </label>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 14 }}>
            <KpiCard
              label="Recognized Revenue"
              value={formatMinorUnits(data.recognizedRevenue)}
              subtext={
                data.priorComparison?.revenueVariancePct
                  ? `vs prior period: ${data.priorComparison.revenueVariancePct}%`
                  : `${data.period.from} to ${data.period.to}`
              }
              badge={<StatusBadge status="ACTIVE" label="Accrual 4xxx" />}
            />
            <KpiCard
              label="Gross Profit"
              value={formatMinorUnits(data.grossProfit)}
              subtext={`Gross Margin: ${data.grossMarginPct !== null ? `${data.grossMarginPct}%` : 'N/A (0 revenue)'} • COGS ${formatMinorUnits(data.cogs)}`}
            />
            <KpiCard
              label="Operating EBITDA"
              value={formatMinorUnits(data.ebitda)}
              subtext={`Operating Expenses: ${formatMinorUnits(data.operatingExpenses)}`}
            />
            <KpiCard
              label="Net Profit"
              value={formatMinorUnits(data.netProfit)}
              subtext={`Net Margin: ${data.netMarginPct !== null ? `${data.netMarginPct}%` : 'N/A (0 revenue)'} • Int & Depr: ${formatMinorUnits(data.interestAndDepreciation)}`}
              badge={<StatusBadge status="ACTIVE" label="True P&L" />}
            />
          </div>

          <div className="forge-card" style={{ padding: 18 }}>
            <div style={{ fontSize: 14, fontWeight: 800, marginBottom: 8 }}>
              Cash vs Accrual Reality Check (Why Profit ≠ Cash Collected)
            </div>
            <p style={{ margin: '0 0 12px', fontSize: 12, color: 'var(--forge-ink-muted)', lineHeight: 1.5 }}>
              {data.nonProfitBalanceSheetContext.explanation}
            </p>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
              <div style={{ padding: 12, borderRadius: 10, backgroundColor: 'var(--forge-surface-muted)' }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--forge-ink-muted)' }}>CASH COLLECTED (PERIOD)</div>
                <div style={{ fontSize: 18, fontWeight: 900, marginTop: 4 }}>{formatMinorUnits(data.nonProfitBalanceSheetContext.periodReceiptsIntoLiquid)}</div>
              </div>
              <div style={{ padding: 12, borderRadius: 10, backgroundColor: 'var(--forge-surface-muted)' }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--forge-ink-muted)' }}>UNEARNED REVENUE LIABILITY (2110)</div>
                <div style={{ fontSize: 18, fontWeight: 900, marginTop: 4 }}>{formatMinorUnits(data.nonProfitBalanceSheetContext.unearnedDeferredRevenue)}</div>
              </div>
              <div style={{ padding: 12, borderRadius: 10, backgroundColor: 'var(--forge-surface-muted)' }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--forge-ink-muted)' }}>OUTSTANDING LOAN LIABILITY (2510)</div>
                <div style={{ fontSize: 18, fontWeight: 900, marginTop: 4 }}>{formatMinorUnits(data.nonProfitBalanceSheetContext.outstandingLoanLiability)}</div>
              </div>
            </div>
          </div>

          {data.monthlySeries.length > 0 ? (
            <div className="forge-card" style={{ padding: 18 }}>
              <div style={{ fontSize: 14, fontWeight: 800, marginBottom: 10 }}>Monthly Revenue, Expenses & Net Margin</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {data.monthlySeries.map((m) => (
                  <div key={m.month} style={{ display: 'grid', gridTemplateColumns: '100px 1fr 1fr 1fr 110px', gap: 10, padding: '8px 10px', borderRadius: 8, backgroundColor: 'var(--forge-surface-muted)', fontSize: 12, alignItems: 'center' }}>
                    <strong>{m.month}</strong>
                    <span className="tabular-nums">Rev: {formatMinorUnits(m.recognizedRevenue)}</span>
                    <span className="tabular-nums">Exp+COGS: {formatMinorUnits(m.expenses)}</span>
                    <strong className="tabular-nums">Net: {formatMinorUnits(m.netProfit)}</strong>
                    <span className="tabular-nums" style={{ textAlign: 'right' }}>{m.netMarginPct !== null ? `${m.netMarginPct}% margin` : '—'}</span>
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          {data.branchComparison.length > 0 ? (
            <div className="forge-card" style={{ padding: 18 }}>
              <div style={{ fontSize: 14, fontWeight: 800, marginBottom: 10 }}>Branch Profitability Comparison</div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10 }}>
                {data.branchComparison.map((b) => (
                  <div key={b.branchId} style={{ padding: 12, borderRadius: 10, border: '1px solid var(--forge-border)', fontSize: 12 }}>
                    <div style={{ fontWeight: 800 }}>{b.branchName} ({b.branchCode})</div>
                    <div style={{ marginTop: 4 }}>Revenue: <strong>{formatMinorUnits(b.recognizedRevenue)}</strong></div>
                    <div>Net Profit: <strong>{formatMinorUnits(b.netProfit)}</strong> ({b.netMarginPct !== null ? `${b.netMarginPct}%` : 'N/A'})</div>
                  </div>
                ))}
              </div>
            </div>
          ) : null}
        </div>
      ) : null}
    </OwnerShell>
  );
}
