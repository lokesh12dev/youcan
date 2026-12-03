'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { accountingApi } from '@/lib/accounting-api';
import { ApiClientError } from '@/lib/api';
import { formatMinorUnits } from '@/lib/money';
import { useOwnerApp } from '@/components/owner-provider';
import { AccountingSubNav } from '@/components/accounting/AccountingSubNav';
import { OwnerShell } from '@/components/shell/OwnerShell';
import { DataTable, TableColumn } from '@/components/ui/DataTable';
import { DeniedState, ErrorState } from '@/components/ui/Primitives';

export default function ReversalHistoryPage() {
  const { authenticated, activeOrgId, activeLegalEntityId, hasPermission } = useOwnerApp();
  const [data, setData] = useState<Awaited<ReturnType<typeof accountingApi.listReversals>> | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorText, setErrorText] = useState<string | null>(null);

  const loadReversals = useCallback(async () => {
    if (!authenticated || !activeOrgId) return;
    setLoading(true);
    setErrorText(null);
    try {
      const res = await accountingApi.listReversals(
        activeOrgId,
        activeLegalEntityId || undefined,
      );
      setData(res);
    } catch (err: unknown) {
      setErrorText(err instanceof ApiClientError ? err.message : 'Failed loading reversals.');
    } finally {
      setLoading(false);
    }
  }, [activeLegalEntityId, activeOrgId, authenticated]);

  useEffect(() => {
    if (authenticated && activeOrgId) loadReversals();
  }, [authenticated, activeOrgId, loadReversals]);

  type Row = NonNullable<typeof data>['reversals'][number];
  const cols: TableColumn<Row>[] = [
    {
      key: 'orig',
      header: 'Original Voucher',
      render: (r) => (
        <Link href={`/owner/accounting/journals/${r.originalJournal.id}`} style={{ fontWeight: 800, color: 'inherit' }}>
          {r.originalJournal.voucherNumber ?? r.originalJournal.id}
        </Link>
      ),
    },
    {
      key: 'rev',
      header: 'Compensating Reversal',
      render: (r) => (
        <Link href={`/owner/accounting/journals/${r.reversalJournal.id}`} style={{ fontWeight: 800, color: 'inherit' }}>
          {r.reversalJournal.voucherNumber ?? r.reversalJournal.id}
        </Link>
      ),
    },
    { key: 'date', header: 'Reversal Date', render: (r) => <span className="tabular-nums">{r.reversalJournal.postingDate}</span> },
    { key: 'reason', header: 'Audit Reason', render: (r) => r.reason },
    { key: 'amt', header: 'Amount', align: 'right', render: (r) => <strong className="tabular-nums">{formatMinorUnits(r.originalJournal.amount)}</strong> },
  ];

  return (
    <OwnerShell title="Journal Reversal Audit History" breadcrumbLabel="Reversals">
      <AccountingSubNav />
      {!hasPermission('ACCOUNTING_READ') ? (
        <DeniedState title="Restricted" description="Requires ACCOUNTING_READ." />
      ) : errorText ? (
        <ErrorState message={errorText} onRetry={loadReversals} />
      ) : (
        loading ? (
          <div className="forge-card" style={{ padding: 24 }}>Loading reversals...</div>
        ) : (
          <DataTable
            columns={cols}
            rows={data?.reversals ?? []}
            rowKey={(r) => r.id}
            emptyTitle="No journal reversals recorded"
            emptyDescription="When posted entries are corrected via reversal, both original and compensating vouchers appear here."
          />
        )
      )}
    </OwnerShell>
  );
}
