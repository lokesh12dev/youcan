'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Download } from 'lucide-react';
import { AccountDto, accountingApi } from '@/lib/accounting-api';
import { ApiClientError } from '@/lib/api';
import { formatMinorUnits } from '@/lib/money';
import { useOwnerApp } from '@/components/owner-provider';
import { AccountingSubNav } from '@/components/accounting/AccountingSubNav';
import { OwnerShell } from '@/components/shell/OwnerShell';
import { DataTable, TableColumn } from '@/components/ui/DataTable';
import { DeniedState, ErrorState } from '@/components/ui/Primitives';

export default function GeneralLedgerPage() {
  const { authenticated, activeOrgId, activeBranchId, activeLegalEntityId, hasPermission, pushToast } =
    useOwnerApp();

  const [accounts, setAccounts] = useState<AccountDto[]>([]);
  const [selectedAccountId, setSelectedAccountId] = useState('');
  const [from, setFrom] = useState(() => `${new Date().getUTCFullYear()}-04-01`);
  const [to, setTo] = useState(() => new Date().toISOString().slice(0, 10));
  const [gl, setGl] = useState<Awaited<ReturnType<typeof accountingApi.getAccountLedger>> | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);

  useEffect(() => {
    if (!authenticated || !activeOrgId) return;
    accountingApi
      .listAccounts(activeOrgId, { legalEntityId: activeLegalEntityId || undefined, includeInactive: true })
      .then((res) => {
        setAccounts(res.accounts);
        if (!selectedAccountId && res.accounts.length > 0) {
          const def = res.accounts.find((a) => a.code === '1020') ?? res.accounts[0];
          setSelectedAccountId(def.id);
        }
      })
      .catch(() => undefined);
  }, [activeLegalEntityId, activeOrgId, authenticated, selectedAccountId]);

  const loadLedger = useCallback(async () => {
    if (!authenticated || !activeOrgId || !selectedAccountId) return;
    setLoading(true);
    setErrorText(null);
    try {
      const res = await accountingApi.getAccountLedger(activeOrgId, selectedAccountId, {
        legalEntityId: activeLegalEntityId || undefined,
        branchId: activeBranchId || undefined,
        from,
        to,
      });
      setGl(res);
    } catch (err: unknown) {
      setErrorText(err instanceof ApiClientError ? err.message : 'Failed loading GL.');
    } finally {
      setLoading(false);
    }
  }, [activeBranchId, activeLegalEntityId, activeOrgId, authenticated, from, selectedAccountId, to]);

  useEffect(() => {
    if (selectedAccountId) loadLedger();
  }, [loadLedger, selectedAccountId]);

  type Row = NonNullable<typeof gl>['entries'][number];
  const cols: TableColumn<Row>[] = [
    { key: 'date', header: 'Date', render: (r) => <span className="tabular-nums">{r.postingDate}</span> },
    {
      key: 'voucher',
      header: 'Voucher',
      render: (r) => (
        <Link href={`/owner/accounting/journals/${r.journalId}`} style={{ fontWeight: 700, color: 'inherit' }}>
          {r.voucherNumber ?? '—'}
        </Link>
      ),
    },
    { key: 'desc', header: 'Narration', render: (r) => r.description },
    { key: 'dr', header: 'Debit', align: 'right', render: (r) => <span className="tabular-nums">{r.debit.amountPaiseStr !== '0' ? formatMinorUnits(r.debit) : '—'}</span> },
    { key: 'cr', header: 'Credit', align: 'right', render: (r) => <span className="tabular-nums">{r.credit.amountPaiseStr !== '0' ? formatMinorUnits(r.credit) : '—'}</span> },
    { key: 'bal', header: 'Running Balance', align: 'right', render: (r) => <strong className="tabular-nums">{formatMinorUnits(r.runningBalance)}</strong> },
  ];

  return (
    <OwnerShell title="General Ledger" breadcrumbLabel="General Ledger">
      <AccountingSubNav
        rightSlot={
          selectedAccountId && hasPermission('REPORT_EXPORT') ? (
            <button
              type="button"
              className="forge-btn-secondary"
              style={{ fontSize: 12 }}
              onClick={() =>
                accountingApi
                  .exportCsv(activeOrgId, 'general-ledger', {
                    legalEntityId: activeLegalEntityId || undefined,
                    accountId: selectedAccountId,
                    from,
                    to,
                    branchId: activeBranchId || undefined,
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
          <div className="forge-card" style={{ padding: 14, display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
            <select
              className="forge-input"
              style={{ width: 'auto', minWidth: 260 }}
              value={selectedAccountId}
              onChange={(e) => setSelectedAccountId(e.target.value)}
            >
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.code} — {a.name}
                </option>
              ))}
            </select>
            <input type="date" className="forge-input" style={{ width: 'auto' }} value={from} onChange={(e) => setFrom(e.target.value)} />
            <input type="date" className="forge-input" style={{ width: 'auto' }} value={to} onChange={(e) => setTo(e.target.value)} />
            <button type="button" className="forge-btn-primary" style={{ fontSize: 12 }} onClick={loadLedger}>
              Run GL
            </button>
          </div>

          {errorText ? <ErrorState message={errorText} onRetry={loadLedger} /> : null}

          {gl ? (
            <>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 12 }}>
                <div className="forge-card" style={{ padding: 14 }}>
                  <div style={{ fontSize: 11, color: 'var(--forge-ink-muted)', fontWeight: 700 }}>OPENING BALANCE</div>
                  <div className="tabular-nums" style={{ fontSize: 18, fontWeight: 800, marginTop: 4 }}>{formatMinorUnits(gl.openingBalance)}</div>
                </div>
                <div className="forge-card" style={{ padding: 14 }}>
                  <div style={{ fontSize: 11, color: 'var(--forge-ink-muted)', fontWeight: 700 }}>PERIOD DEBIT</div>
                  <div className="tabular-nums" style={{ fontSize: 18, fontWeight: 800, marginTop: 4 }}>{formatMinorUnits(gl.periodTotalDebit)}</div>
                </div>
                <div className="forge-card" style={{ padding: 14 }}>
                  <div style={{ fontSize: 11, color: 'var(--forge-ink-muted)', fontWeight: 700 }}>PERIOD CREDIT</div>
                  <div className="tabular-nums" style={{ fontSize: 18, fontWeight: 800, marginTop: 4 }}>{formatMinorUnits(gl.periodTotalCredit)}</div>
                </div>
                <div className="forge-card" style={{ padding: 14 }}>
                  <div style={{ fontSize: 11, color: 'var(--forge-ink-muted)', fontWeight: 700 }}>CLOSING BALANCE</div>
                  <div className="tabular-nums" style={{ fontSize: 18, fontWeight: 900, marginTop: 4 }}>{formatMinorUnits(gl.closingBalance)}</div>
                </div>
              </div>

              {loading ? (
                <div className="forge-card" style={{ padding: 24 }}>Running general ledger...</div>
              ) : (
                <DataTable
                  columns={cols}
                  rows={gl.entries}
                  rowKey={(r) => r.lineId}
                  emptyTitle="No posted transactions"
                  emptyDescription="Select another account or widen the date range."
                />
              )}
            </>
          ) : null}
        </div>
      )}
    </OwnerShell>
  );
}
