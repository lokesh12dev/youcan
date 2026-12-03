'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Plus } from 'lucide-react';
import { accountingApi, JournalEntryDto } from '@/lib/accounting-api';
import { ApiClientError } from '@/lib/api';
import { formatMinorUnits } from '@/lib/money';
import { useOwnerApp } from '@/components/owner-provider';
import { AccountingSubNav } from '@/components/accounting/AccountingSubNav';
import { OwnerShell } from '@/components/shell/OwnerShell';
import { DataTable, TableColumn } from '@/components/ui/DataTable';
import {
  DeniedState,
  ErrorState,
  FilterSelect,
  SearchField,
  StatusBadge,
} from '@/components/ui/Primitives';

export default function JournalsListPage() {
  const {
    authenticated,
    activeOrgId,
    activeBranchId,
    activeLegalEntityId,
    hasPermission,
  } = useOwnerApp();

  const [journals, setJournals] = useState<JournalEntryDto[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [errorText, setErrorText] = useState<string | null>(null);

  const loadJournals = useCallback(
    async (cursor?: string) => {
      if (!authenticated || !activeOrgId) return;
      if (!cursor) setLoading(true);
      setErrorText(null);
      try {
        const res = await accountingApi.listJournals(activeOrgId, {
          legalEntityId: activeLegalEntityId || undefined,
          branchId: activeBranchId || undefined,
          status: statusFilter,
          search: search || undefined,
          cursor,
          limit: 50,
        });
        setJournals((prev) => (cursor ? [...prev, ...res.journals] : res.journals));
        setNextCursor(res.nextCursor);
      } catch (err: unknown) {
        setErrorText(
          err instanceof ApiClientError ? err.message : 'Failed loading journals.',
        );
      } finally {
        setLoading(false);
      }
    },
    [activeBranchId, activeLegalEntityId, activeOrgId, authenticated, search, statusFilter],
  );

  useEffect(() => {
    if (authenticated && activeOrgId) {
      loadJournals();
    }
  }, [authenticated, activeOrgId, loadJournals]);

  const cols: TableColumn<JournalEntryDto>[] = [
    {
      key: 'voucher',
      header: 'Voucher / Draft',
      render: (j) => (
        <Link
          href={`/owner/accounting/journals/${j.id}`}
          style={{ fontWeight: 800, color: 'inherit' }}
        >
          {j.voucherNumber ?? j.draftNumber}
        </Link>
      ),
    },
    { key: 'date', header: 'Posting Date', render: (j) => <span className="tabular-nums">{j.postingDate}</span> },
    {
      key: 'desc',
      header: 'Narration & Type',
      render: (j) => (
        <div>
          <div style={{ fontWeight: 700 }}>{j.description}</div>
          <div style={{ fontSize: 11, color: 'var(--forge-ink-muted)' }}>
            {j.entryType} • {j.lines.length} lines
            {j.isDemoData ? ' • [DEMO DATA]' : ''}
          </div>
        </div>
      ),
    },
    {
      key: 'amount',
      header: 'Debit = Credit',
      align: 'right',
      render: (j) => <strong className="tabular-nums">{formatMinorUnits(j.totalDebit)}</strong>,
    },
    {
      key: 'status',
      header: 'Status',
      render: (j) => (
        <StatusBadge
          status={
            j.status === 'POSTED'
              ? 'ACTIVE'
              : j.status === 'REJECTED'
                ? 'DENIED'
                : 'SETUP'
          }
          label={j.reversedBy ? `${j.status} (REVERSED)` : j.status}
        />
      ),
    },
    {
      key: 'actions',
      header: '',
      align: 'right',
      render: (j) => (
        <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
          {j.status !== 'POSTED' ? (
            <Link
              href={`/owner/accounting/journals/${j.id}/preview`}
              className="forge-btn-secondary"
              style={{ padding: '4px 9px', fontSize: 11, textDecoration: 'none' }}
            >
              Preview
            </Link>
          ) : null}
          <Link
            href={`/owner/accounting/journals/${j.id}`}
            className="forge-btn-secondary"
            style={{ padding: '4px 9px', fontSize: 11, textDecoration: 'none' }}
          >
            Open
          </Link>
        </div>
      ),
    },
  ];

  return (
    <OwnerShell title="Double-Entry Journal Register" breadcrumbLabel="Journals">
      <AccountingSubNav
        rightSlot={
          hasPermission('JOURNAL_CREATE') ? (
            <Link
              href="/owner/accounting/journals/new"
              className="forge-btn-primary"
              style={{ textDecoration: 'none', fontSize: 12 }}
            >
              <Plus size={14} /> New Manual Journal
            </Link>
          ) : null
        }
      />

      {!hasPermission('ACCOUNTING_READ') ? (
        <DeniedState title="Journals Restricted" description="Requires ACCOUNTING_READ." />
      ) : errorText ? (
        <ErrorState message={errorText} onRetry={() => loadJournals()} />
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
            <SearchField value={search} onChange={setSearch} placeholder="Search voucher or description..." />
            <FilterSelect
              label="Status"
              value={statusFilter}
              onChange={setStatusFilter}
              options={[
                { value: 'ALL', label: 'All Statuses' },
                { value: 'POSTED', label: 'POSTED' },
                { value: 'DRAFT', label: 'DRAFT' },
                { value: 'REVIEW', label: 'IN REVIEW' },
                { value: 'APPROVED', label: 'APPROVED' },
                { value: 'REJECTED', label: 'REJECTED' },
              ]}
            />
          </div>

          {loading ? (
            <div className="forge-card" style={{ padding: 24 }}>Loading journals...</div>
          ) : (
            <DataTable
              columns={cols}
              rows={journals}
              rowKey={(j) => j.id}
              emptyTitle="No journal entries found"
              emptyDescription="Create a draft journal entry or seed the demo dataset."
            />
          )}

          {nextCursor ? (
            <button
              type="button"
              className="forge-btn-secondary"
              style={{ alignSelf: 'center' }}
              onClick={() => loadJournals(nextCursor)}
            >
              Load More Entries
            </button>
          ) : null}
        </div>
      )}
    </OwnerShell>
  );
}
