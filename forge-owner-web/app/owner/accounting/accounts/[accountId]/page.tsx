'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { ArrowLeft, Download } from 'lucide-react';
import { accountingApi } from '@/lib/accounting-api';
import { ApiClientError } from '@/lib/api';
import { formatMinorUnits } from '@/lib/money';
import { useOwnerApp } from '@/components/owner-provider';
import { AccountingSubNav } from '@/components/accounting/AccountingSubNav';
import { OwnerShell } from '@/components/shell/OwnerShell';
import { DataTable, TableColumn } from '@/components/ui/DataTable';
import { DeniedState, ErrorState } from '@/components/ui/Primitives';

interface LedgerRow {
  lineId: string;
  journalId: string;
  voucherNumber: string | null;
  postingDate: string;
  entryType: string;
  description: string;
  branchName: string | null;
  debit: { amountPaiseStr: string; amountDecimal: string; currency?: string };
  credit: { amountPaiseStr: string; amountDecimal: string; currency?: string };
  runningBalance: { amountPaiseStr: string; amountDecimal: string; currency?: string };
}

export default function AccountDetailsPage() {
  const params = useParams<{ accountId: string }>();
  const { authenticated, activeOrgId, activeLegalEntityId, hasPermission, pushToast } =
    useOwnerApp();
  const [data, setData] = useState<Awaited<ReturnType<typeof accountingApi.getAccountLedger>> | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorText, setErrorText] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    if (!authenticated || !activeOrgId || !params.accountId) return;
    setLoading(true);
    setErrorText(null);
    try {
      const res = await accountingApi.getAccountLedger(activeOrgId, params.accountId, {
        legalEntityId: activeLegalEntityId || undefined,
      });
      setData(res);
    } catch (err: unknown) {
      setErrorText(
        err instanceof ApiClientError ? err.message : 'Failed loading account ledger.',
      );
    } finally {
      setLoading(false);
    }
  }, [activeLegalEntityId, activeOrgId, authenticated, params.accountId]);

  useEffect(() => {
    if (authenticated && activeOrgId) loadData();
  }, [authenticated, activeOrgId, loadData]);

  const cols: TableColumn<LedgerRow>[] = [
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
    { key: 'desc', header: 'Description', render: (r) => r.description },
    { key: 'branch', header: 'Branch', render: (r) => r.branchName ?? 'Entity' },
    { key: 'dr', header: 'Debit', align: 'right', render: (r) => <span className="tabular-nums">{r.debit.amountPaiseStr !== '0' ? formatMinorUnits(r.debit) : '—'}</span> },
    { key: 'cr', header: 'Credit', align: 'right', render: (r) => <span className="tabular-nums">{r.credit.amountPaiseStr !== '0' ? formatMinorUnits(r.credit) : '—'}</span> },
    { key: 'bal', header: 'Running Balance', align: 'right', render: (r) => <strong className="tabular-nums">{formatMinorUnits(r.runningBalance)}</strong> },
  ];

  return (
    <OwnerShell
      title={data ? `${data.account.code} — ${data.account.name}` : 'Account Ledger'}
      breadcrumbLabel="Account Ledger"
    >
      <AccountingSubNav
        rightSlot={
          <div style={{ display: 'flex', gap: 8 }}>
            <Link href="/owner/accounting/accounts" className="forge-btn-secondary" style={{ textDecoration: 'none', fontSize: 12 }}>
              <ArrowLeft size={13} /> All Accounts
            </Link>
            {data && hasPermission('REPORT_EXPORT') ? (
              <button
                type="button"
                className="forge-btn-secondary"
                style={{ fontSize: 12 }}
                onClick={() =>
                  accountingApi
                    .exportCsv(activeOrgId, 'general-ledger', {
                      legalEntityId: activeLegalEntityId || undefined,
                      accountId: data.account.id,
                    })
                    .catch((e) => pushToast(String(e), 'error'))
                }
              >
                <Download size={13} /> Export CSV
              </button>
            ) : null}
          </div>
        }
      />

      {!hasPermission('ACCOUNTING_READ') ? (
        <DeniedState title="Restricted" description="Requires ACCOUNTING_READ permission." />
      ) : errorText ? (
        <ErrorState message={errorText} onRetry={loadData} />
      ) : data ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12 }}>
            <div className="forge-card" style={{ padding: 16 }}>
              <div style={{ fontSize: 11, color: 'var(--forge-ink-muted)', fontWeight: 700 }}>ACCOUNT TYPE & NORMAL</div>
              <div style={{ fontSize: 16, fontWeight: 800, marginTop: 6 }}>{data.account.accountType} ({data.account.normalBalance})</div>
            </div>
            <div className="forge-card" style={{ padding: 16 }}>
              <div style={{ fontSize: 11, color: 'var(--forge-ink-muted)', fontWeight: 700 }}>TOTAL DEBITS</div>
              <div className="tabular-nums" style={{ fontSize: 18, fontWeight: 800, marginTop: 6 }}>{formatMinorUnits(data.periodTotalDebit)}</div>
            </div>
            <div className="forge-card" style={{ padding: 16 }}>
              <div style={{ fontSize: 11, color: 'var(--forge-ink-muted)', fontWeight: 700 }}>TOTAL CREDITS</div>
              <div className="tabular-nums" style={{ fontSize: 18, fontWeight: 800, marginTop: 6 }}>{formatMinorUnits(data.periodTotalCredit)}</div>
            </div>
            <div className="forge-card" style={{ padding: 16 }}>
              <div style={{ fontSize: 11, color: 'var(--forge-ink-muted)', fontWeight: 700 }}>CLOSING BALANCE</div>
              <div className="tabular-nums" style={{ fontSize: 18, fontWeight: 900, marginTop: 6 }}>{formatMinorUnits(data.closingBalance)}</div>
            </div>
          </div>

          {loading ? (
            <div className="forge-card" style={{ padding: 24 }}>Loading ledger entries...</div>
          ) : (
            <DataTable
              columns={cols}
              rows={data.entries}
              rowKey={(r) => r.lineId}
              emptyTitle="No posted movements"
              emptyDescription="Only POSTED journal entries appear in this account ledger."
            />
          )}
        </div>
      ) : (
        <div className="forge-card" style={{ padding: 24 }}>Loading account ledger...</div>
      )}
    </OwnerShell>
  );
}
