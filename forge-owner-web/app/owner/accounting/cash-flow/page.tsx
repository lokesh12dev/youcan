'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Download } from 'lucide-react';
import { accountingApi } from '@/lib/accounting-api';
import { ApiClientError } from '@/lib/api';
import { formatMinorUnits } from '@/lib/money';
import { useOwnerApp } from '@/components/owner-provider';
import { AccountingSubNav } from '@/components/accounting/AccountingSubNav';
import { OwnerShell } from '@/components/shell/OwnerShell';
import { DeniedState, ErrorState } from '@/components/ui/Primitives';

export default function CashFlowPage() {
  const { authenticated, activeOrgId, activeLegalEntityId, hasPermission, pushToast } =
    useOwnerApp();
  const [from, setFrom] = useState(() => `${new Date().getUTCFullYear()}-04-01`);
  const [to, setTo] = useState(() => new Date().toISOString().slice(0, 10));
  const [data, setData] = useState<Awaited<ReturnType<typeof accountingApi.getCashFlow>> | null>(null);
  const [errorText, setErrorText] = useState<string | null>(null);

  const loadCf = useCallback(async () => {
    if (!authenticated || !activeOrgId) return;
    setErrorText(null);
    try {
      const res = await accountingApi.getCashFlow(activeOrgId, {
        legalEntityId: activeLegalEntityId || undefined,
        from,
        to,
      });
      setData(res);
    } catch (err: unknown) {
      setErrorText(err instanceof ApiClientError ? err.message : 'Failed loading Cash Flow.');
    }
  }, [activeLegalEntityId, activeOrgId, authenticated, from, to]);

  useEffect(() => {
    if (authenticated && activeOrgId) loadCf();
  }, [authenticated, activeOrgId, loadCf]);

  return (
    <OwnerShell title="Cash Flow Statement" breadcrumbLabel="Cash Flow">
      <AccountingSubNav
        rightSlot={
          hasPermission('REPORT_EXPORT') ? (
            <button
              type="button"
              className="forge-btn-secondary"
              style={{ fontSize: 12 }}
              onClick={() =>
                accountingApi
                  .exportCsv(activeOrgId, 'cash-flow', {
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
            <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
              <input type="date" className="forge-input" style={{ width: 'auto' }} value={from} onChange={(e) => setFrom(e.target.value)} />
              <input type="date" className="forge-input" style={{ width: 'auto' }} value={to} onChange={(e) => setTo(e.target.value)} />
              <button type="button" className="forge-btn-primary" style={{ fontSize: 12 }} onClick={loadCf}>Run Cash Flow</button>
            </div>
            {data ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, fontWeight: 800, color: data.isReconciled ? 'var(--forge-success)' : 'var(--forge-danger)' }}>
                <CheckCircle2 size={16} />
                <span>{data.isReconciled ? 'Reconciled to Closing Cash & Bank' : 'Reconciliation Mismatch'}</span>
              </div>
            ) : null}
          </div>

          {errorText ? <ErrorState message={errorText} onRetry={loadCf} /> : null}

          {data ? (
            <>
              {data.hasUnclassifiedCashLines ? (
                <div className="forge-card" style={{ padding: 14, borderColor: 'var(--forge-warning)', display: 'flex', gap: 10, alignItems: 'center' }}>
                  <AlertTriangle size={18} color="var(--forge-warning)" />
                  <div style={{ fontSize: 12 }}>
                    <strong>Unclassified Cash Lines Detected:</strong> One or more cash entries touched an account with <code>CashFlowCategory = NONE</code>. Review Unclassified section below.
                  </div>
                </div>
              ) : null}

              <div className="forge-card" style={{ padding: 20 }}>
                <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                  <tbody>
                    <tr style={{ backgroundColor: 'var(--forge-surface-muted)', fontWeight: 800 }}>
                      <td style={{ padding: '10px 8px' }}>Opening Cash & Bank Equivalents</td>
                      <td className="tabular-nums" style={{ padding: '10px 8px', textAlign: 'right' }}>{formatMinorUnits(data.openingCash)}</td>
                    </tr>
                    <tr style={{ fontWeight: 800 }}>
                      <td style={{ padding: '12px 8px 6px' }}>Operating Activities</td>
                      <td className="tabular-nums" style={{ padding: '12px 8px 6px', textAlign: 'right' }}>{formatMinorUnits(data.operating.total)}</td>
                    </tr>
                    {data.operating.lines.map((l) => (
                      <tr key={l.code} style={{ borderBottom: '1px solid var(--forge-border)', fontSize: 13 }}>
                        <td style={{ padding: '7px 16px' }}>{l.code} — {l.name}</td>
                        <td className="tabular-nums" style={{ padding: '7px 8px', textAlign: 'right' }}>{formatMinorUnits(l.netCash)}</td>
                      </tr>
                    ))}
                    <tr style={{ fontWeight: 800 }}>
                      <td style={{ padding: '12px 8px 6px' }}>Investing Activities</td>
                      <td className="tabular-nums" style={{ padding: '12px 8px 6px', textAlign: 'right' }}>{formatMinorUnits(data.investing.total)}</td>
                    </tr>
                    {data.investing.lines.map((l) => (
                      <tr key={l.code} style={{ borderBottom: '1px solid var(--forge-border)', fontSize: 13 }}>
                        <td style={{ padding: '7px 16px' }}>{l.code} — {l.name}</td>
                        <td className="tabular-nums" style={{ padding: '7px 8px', textAlign: 'right' }}>{formatMinorUnits(l.netCash)}</td>
                      </tr>
                    ))}
                    <tr style={{ fontWeight: 800 }}>
                      <td style={{ padding: '12px 8px 6px' }}>Financing Activities</td>
                      <td className="tabular-nums" style={{ padding: '12px 8px 6px', textAlign: 'right' }}>{formatMinorUnits(data.financing.total)}</td>
                    </tr>
                    {data.financing.lines.map((l) => (
                      <tr key={l.code} style={{ borderBottom: '1px solid var(--forge-border)', fontSize: 13 }}>
                        <td style={{ padding: '7px 16px' }}>{l.code} — {l.name}</td>
                        <td className="tabular-nums" style={{ padding: '7px 8px', textAlign: 'right' }}>{formatMinorUnits(l.netCash)}</td>
                      </tr>
                    ))}
                    <tr style={{ fontWeight: 900, fontSize: 15, backgroundColor: 'var(--forge-surface-muted)' }}>
                      <td style={{ padding: '10px 8px' }}>Closing Cash & Bank Equivalents</td>
                      <td className="tabular-nums" style={{ padding: '10px 8px', textAlign: 'right' }}>{formatMinorUnits(data.closingCash)}</td>
                    </tr>
                  </tbody>
                </table>
              </div>

              {data.internalTransfersExcludedFromNetCash.length > 0 ? (
                <div className="forge-card" style={{ padding: 16 }}>
                  <h4 style={{ margin: '0 0 8px', fontSize: 13, fontWeight: 800 }}>
                    Intra-Cash Pool Transfers Eliminated ({data.internalTransfersExcludedFromNetCash.length})
                  </h4>
                  <div style={{ fontSize: 12, color: 'var(--forge-ink-muted)', marginBottom: 8 }}>
                    Moving physical cash into Operating Bank does not change total liquidity and is excluded from Operating/Investing/Financing flows.
                  </div>
                  {data.internalTransfersExcludedFromNetCash.map((t) => (
                    <div key={t.journalId} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, padding: '4px 0' }}>
                      <span>{t.voucherNumber} • {t.postingDate} • {t.description}</span>
                      <strong className="tabular-nums">{formatMinorUnits(t.amount)}</strong>
                    </div>
                  ))}
                </div>
              ) : null}
            </>
          ) : null}
        </div>
      )}
    </OwnerShell>
  );
}
