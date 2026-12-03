'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Download, ArrowLeftRight, PlusCircle } from 'lucide-react';
import { useOwnerApp } from '@/components/owner-provider';
import { OwnerShell } from '@/components/shell/OwnerShell';
import { FinanceSubNav, useFinanceViewMode } from '@/components/finance/FinanceSubNav';
import { DataTable, TableColumn } from '@/components/ui/DataTable';
import { Drawer, Modal } from '@/components/ui/Overlays';
import {
  DeniedState,
  ErrorState,
  KpiCard,
  SearchField,
  StatusBadge,
} from '@/components/ui/Primitives';
import { ApiClientError } from '@/lib/api';
import {
  BankAccountProfileDto,
  financeApi,
  LedgerTransactionRowDto,
  TransactionsResponse,
} from '@/lib/finance-api';
import { decimalToPaiseStr, formatMinorUnits } from '@/lib/money';

export default function TransactionsPage() {
  const {
    authenticated,
    activeOrgId,
    activeBranchId,
    activeLegalEntityId,
    hasPermission,
    pushToast,
  } = useOwnerApp();
  const { mode, isAccountantMode, toggleMode } = useFinanceViewMode();

  const [accounts, setAccounts] = useState<BankAccountProfileDto[]>([]);
  const [data, setData] = useState<TransactionsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorText, setErrorText] = useState<string | null>(null);

  const [direction, setDirection] = useState<'ALL' | 'IN' | 'OUT' | 'TRANSFER'>('ALL');
  const [financialAccountId, setFinancialAccountId] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [q, setQ] = useState('');
  const [selectedRow, setSelectedRow] = useState<LedgerTransactionRowDto | null>(null);

  // Quick Cash Event Modal
  const [eventOpen, setEventOpen] = useState(false);
  const [eventBusy, setEventBusy] = useState(false);
  const [eventKind, setEventKind] = useState<
    'OWNER_CONTRIBUTION' | 'OWNER_DRAWING' | 'BANK_FEE' | 'BANK_INTEREST' | 'CASH_DEPOSIT' | 'CASH_WITHDRAWAL'
  >('OWNER_CONTRIBUTION');
  const [eventAcctId, setEventAcctId] = useState('');
  const [eventDate, setEventDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [eventAmount, setEventAmount] = useState('');
  const [eventDesc, setEventDesc] = useState('');

  const loadData = useCallback(async () => {
    if (!authenticated || !activeOrgId || !hasPermission('TRANSACTIONS_READ')) return;
    setLoading(true);
    setErrorText(null);
    try {
      const [acctsRes, txRes] = await Promise.all([
        financeApi.listBankAccounts(
          activeOrgId,
          activeLegalEntityId || undefined,
          activeBranchId || undefined,
        ),
        financeApi.listTransactions(activeOrgId, {
          legalEntityId: activeLegalEntityId || undefined,
          financialAccountId: financialAccountId || undefined,
          branchId: activeBranchId || undefined,
          direction,
          from: from || undefined,
          to: to || undefined,
          q: q.trim() || undefined,
          limit: 100,
        }),
      ]);
      setAccounts(acctsRes.accounts);
      setData(txRes);
      if (!eventAcctId && acctsRes.accounts[0]) {
        setEventAcctId(acctsRes.accounts[0].id);
      }
    } catch (err: unknown) {
      setErrorText(
        err instanceof ApiClientError ? err.message : 'Failed to load transactions.',
      );
    } finally {
      setLoading(false);
    }
  }, [
    authenticated,
    activeOrgId,
    activeLegalEntityId,
    activeBranchId,
    financialAccountId,
    direction,
    from,
    to,
    q,
    hasPermission,
    eventAcctId,
  ]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleExportCsv = async () => {
    try {
      await financeApi.exportTransactionsCsv(activeOrgId, {
        legalEntityId: activeLegalEntityId || undefined,
        financialAccountId: financialAccountId || undefined,
        branchId: activeBranchId || undefined,
        direction,
        from: from || undefined,
        to: to || undefined,
        q: q.trim() || undefined,
      });
      pushToast('CSV export downloaded.', 'success');
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : 'CSV export failed.', 'error');
    }
  };

  const handleCreateCashEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeOrgId || !data) return;
    setEventBusy(true);
    try {
      const amountPaiseStr = decimalToPaiseStr(eventAmount);
      await financeApi.recordCashEvent(activeOrgId, {
        legalEntityId: activeLegalEntityId || data.legalEntityId,
        financialAccountId: eventAcctId,
        branchId: activeBranchId || undefined,
        eventKind,
        amountPaiseStr,
        postingDate: eventDate,
        description: eventDesc,
        idempotencyKey: `ui-ce-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      });
      pushToast('Cash/Bank transaction posted cleanly.', 'success');
      setEventOpen(false);
      setEventAmount('');
      setEventDesc('');
      loadData();
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : (err as Error).message, 'error');
    } finally {
      setEventBusy(false);
    }
  };

  const columns: TableColumn<LedgerTransactionRowDto>[] = [
    {
      key: 'date',
      header: 'Date',
      render: (r) => <span className="tabular-nums">{r.postingDate}</span>,
    },
    {
      key: 'dir',
      header: 'Type',
      render: (r) => (
        <StatusBadge
          status={
            r.direction === 'MONEY_IN'
              ? 'ACTIVE'
              : r.direction === 'TRANSFER'
                ? 'SETUP'
                : 'INACTIVE'
          }
          label={r.direction.replace(/_/g, ' ')}
        />
      ),
    },
    {
      key: 'acct',
      header: 'Account',
      render: (r) => (
        <div>
          <div style={{ fontWeight: 700 }}>{r.accountName}</div>
          {isAccountantMode ? (
            <div style={{ fontSize: 11, color: 'var(--forge-ink-muted)' }}>
              GL {r.accountCode} • {r.voucherNumber ?? 'POSTED'}
            </div>
          ) : null}
        </div>
      ),
    },
    {
      key: 'desc',
      header: 'Description',
      render: (r) => (
        <div>
          <div style={{ fontWeight: 600 }}>{r.description}</div>
          <div style={{ fontSize: 11, color: 'var(--forge-ink-muted)' }}>
            {r.sourceType.replace(/_/g, ' ')}
            {r.referenceNumber ? ` • Ref: ${r.referenceNumber}` : ''}
          </div>
        </div>
      ),
    },
    {
      key: 'amt',
      header: 'Amount',
      align: 'right',
      render: (r) => (
        <strong
          className="tabular-nums"
          style={{
            color:
              r.direction === 'MONEY_IN'
                ? 'var(--forge-ink)'
                : r.direction === 'MONEY_OUT'
                  ? 'var(--forge-danger)'
                  : 'var(--forge-ink-muted)',
          }}
        >
          {formatMinorUnits(r.signedAmount)}
        </strong>
      ),
    },
    {
      key: 'recon',
      header: 'Recon',
      render: (r) => (
        <StatusBadge
          status={r.isReconciled ? 'ACTIVE' : 'UNCONFIGURED'}
          label={r.isReconciled ? 'Matched' : 'Unmatched'}
        />
      ),
    },
    {
      key: 'act',
      header: '',
      align: 'right',
      render: (r) => (
        <button
          type="button"
          className="forge-btn-secondary"
          style={{ padding: '4px 9px', fontSize: 11 }}
          onClick={() => setSelectedRow(r)}
        >
          Inspect
        </button>
      ),
    },
  ];

  return (
    <OwnerShell title="Transactions Cashbook" breadcrumbLabel="Transactions">
      <FinanceSubNav
        mode={mode}
        onToggleMode={toggleMode}
        rightSlot={
          <div style={{ display: 'flex', gap: 8 }}>
            {hasPermission('BANK_ACCOUNT_MANAGE') ? (
              <button
                type="button"
                className="forge-btn-primary"
                style={{ fontSize: 12, padding: '7px 12px', display: 'inline-flex', alignItems: 'center', gap: 6 }}
                onClick={() => setEventOpen(true)}
              >
                <PlusCircle size={14} /> Record Cash/Bank Event
              </button>
            ) : null}
            {hasPermission('TRANSACTIONS_READ') ? (
              <button
                type="button"
                className="forge-btn-secondary"
                style={{ fontSize: 12, padding: '7px 12px', display: 'inline-flex', alignItems: 'center', gap: 6 }}
                onClick={handleExportCsv}
              >
                <Download size={14} /> Export CSV
              </button>
            ) : null}
          </div>
        }
      />

      {!hasPermission('TRANSACTIONS_READ') ? (
        <DeniedState
          title="Transactions Access Denied"
          description="Your assigned role does not hold TRANSACTIONS_READ permission."
        />
      ) : errorText ? (
        <ErrorState message={errorText} onRetry={loadData} />
      ) : loading && !data ? (
        <div className="forge-card" style={{ padding: 28, fontWeight: 700 }}>
          Loading live ledger transactions...
        </div>
      ) : data ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 14 }}>
            <KpiCard
              label="Total Money In"
              value={formatMinorUnits(data.summary.totalMoneyIn)}
              subtext="Verified cash & bank inflows matching active filters"
              badge={<StatusBadge status="ACTIVE" label="Live GL" />}
            />
            <KpiCard
              label="Total Money Out"
              value={formatMinorUnits(data.summary.totalMoneyOut)}
              subtext="Paid expenses, vendor settlements, loan repayments & withdrawals"
              badge={<StatusBadge status="SETUP" label="Live GL" />}
            />
            <KpiCard
              label="Net Liquid Movement"
              value={formatMinorUnits(data.summary.netLiquidMovement)}
              subtext={`${data.total} posted cash/bank ledger line(s)`}
              badge={<StatusBadge status="ACTIVE" label="Zero Mock" />}
            />
          </div>

          <div
            className="forge-card"
            style={{
              padding: 14,
              display: 'flex',
              flexWrap: 'wrap',
              gap: 10,
              alignItems: 'center',
            }}
          >
            <SearchField
              value={q}
              onChange={setQ}
              placeholder="Search description, voucher, reference..."
            />
            <select
              className="forge-select"
              style={{ width: 'auto', minWidth: 135 }}
              value={direction}
              onChange={(e) => setDirection(e.target.value as 'ALL' | 'IN' | 'OUT' | 'TRANSFER')}
              aria-label="Filter direction"
            >
              <option value="ALL">All Types</option>
              <option value="IN">Money In</option>
              <option value="OUT">Money Out</option>
              <option value="TRANSFER">Transfers</option>
            </select>
            <select
              className="forge-select"
              style={{ width: 'auto', minWidth: 185 }}
              value={financialAccountId}
              onChange={(e) => setFinancialAccountId(e.target.value)}
              aria-label="Filter bank or cash account"
            >
              <option value="">All Liquid Accounts</option>
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} ({a.glAccountCode})
                </option>
              ))}
            </select>
            <input
              type="date"
              className="forge-input"
              style={{ width: 'auto' }}
              value={from}
              onChange={(e) => setFrom(e.target.value)}
              aria-label="From date"
            />
            <input
              type="date"
              className="forge-input"
              style={{ width: 'auto' }}
              value={to}
              onChange={(e) => setTo(e.target.value)}
              aria-label="To date"
            />
          </div>

          <DataTable
            rows={data.transactions}
            columns={columns}
            rowKey={(r) => r.journalLineId}
            pageSize={12}
            emptyTitle="No matching liquid transactions"
            emptyDescription="Record a customer payment, paid expense, loan disbursement, or internal transfer to populate the live cashbook."
          />
        </div>
      ) : null}

      <Drawer
        open={Boolean(selectedRow)}
        title="Transaction Detail"
        onClose={() => setSelectedRow(null)}
      >
        {selectedRow ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12, fontSize: 13 }}>
            <div className="forge-card" style={{ padding: 14 }}>
              <div style={{ fontSize: 11, color: 'var(--forge-ink-muted)', fontWeight: 700 }}>
                AMOUNT & DIRECTION
              </div>
              <div style={{ fontSize: 22, fontWeight: 900, marginTop: 4 }} className="tabular-nums">
                {formatMinorUnits(selectedRow.signedAmount)}
              </div>
              <div style={{ marginTop: 6 }}>
                <StatusBadge status="ACTIVE" label={selectedRow.direction.replace(/_/g, ' ')} />
              </div>
            </div>
            <div>
              <strong>Posting Date:</strong> {selectedRow.postingDate}
            </div>
            <div>
              <strong>Liquid Account:</strong> {selectedRow.accountName} ({selectedRow.accountCode})
            </div>
            <div>
              <strong>Voucher #:</strong> {selectedRow.voucherNumber ?? '—'}
            </div>
            <div>
              <strong>Source Type:</strong> {selectedRow.sourceType}
            </div>
            <div>
              <strong>Description:</strong> {selectedRow.description}
            </div>
            {selectedRow.referenceNumber ? (
              <div>
                <strong>Reference:</strong> {selectedRow.referenceNumber}
              </div>
            ) : null}
            <div>
              <strong>Reconciled Amount:</strong> {formatMinorUnits(selectedRow.reconciledAmount)}
            </div>
            {isAccountantMode ? (
              <div style={{ padding: 10, borderRadius: 10, backgroundColor: 'var(--forge-surface-muted)', fontSize: 12 }}>
                <div><strong>Journal Entry ID:</strong> {selectedRow.journalEntryId}</div>
                <div><strong>Line Side:</strong> {selectedRow.side}</div>
                {selectedRow.sourceDocumentId ? (
                  <div><strong>Source Doc ID:</strong> {selectedRow.sourceDocumentId}</div>
                ) : null}
              </div>
            ) : null}
          </div>
        ) : null}
      </Drawer>

      <Modal open={eventOpen} title="Record Cash or Bank Event" onClose={() => setEventOpen(false)}>
        <form onSubmit={handleCreateCashEvent} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <label style={{ fontSize: 12, fontWeight: 700 }}>
            Event Kind
            <select
              className="forge-select"
              style={{ marginTop: 4 }}
              value={eventKind}
              onChange={(e) => setEventKind(e.target.value as typeof eventKind)}
            >
              <option value="OWNER_CONTRIBUTION">Owner Capital Injection (DR Bank / CR 3010)</option>
              <option value="OWNER_DRAWING">Owner Drawing / Withdrawal (DR 3030 / CR Bank)</option>
              <option value="BANK_FEE">Bank Service Charge (DR 6080 / CR Bank)</option>
              <option value="BANK_INTEREST">Bank Interest Earned (DR Bank / CR 4200)</option>
              <option value="CASH_DEPOSIT">Deposit Cash into Bank (DR Bank / CR 1010)</option>
              <option value="CASH_WITHDRAWAL">Withdraw Cash from Bank (DR 1010 / CR Bank)</option>
            </select>
          </label>
          <label style={{ fontSize: 12, fontWeight: 700 }}>
            Bank / Cash Account
            <select
              className="forge-select"
              style={{ marginTop: 4 }}
              value={eventAcctId}
              onChange={(e) => setEventAcctId(e.target.value)}
              required
            >
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} ({a.glAccountCode})
                </option>
              ))}
            </select>
          </label>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <label style={{ fontSize: 12, fontWeight: 700 }}>
              Posting Date
              <input
                type="date"
                className="forge-input"
                style={{ marginTop: 4 }}
                value={eventDate}
                onChange={(e) => setEventDate(e.target.value)}
                required
              />
            </label>
            <label style={{ fontSize: 12, fontWeight: 700 }}>
              Amount (INR)
              <input
                type="text"
                className="forge-input"
                style={{ marginTop: 4 }}
                placeholder="e.g. 5000.00"
                value={eventAmount}
                onChange={(e) => setEventAmount(e.target.value)}
                required
              />
            </label>
          </div>
          <label style={{ fontSize: 12, fontWeight: 700 }}>
            Description
            <input
              type="text"
              className="forge-input"
              style={{ marginTop: 4 }}
              placeholder="e.g. Capital deposit or monthly SMS charges"
              value={eventDesc}
              onChange={(e) => setEventDesc(e.target.value)}
              required
              minLength={3}
            />
          </label>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 6 }}>
            <button type="button" className="forge-btn-secondary" onClick={() => setEventOpen(false)}>
              Cancel
            </button>
            <button type="submit" className="forge-btn-primary" disabled={eventBusy}>
              <ArrowLeftRight size={14} style={{ marginRight: 6, verticalAlign: 'middle' }} />
              {eventBusy ? 'Posting...' : 'Post to Ledger'}
            </button>
          </div>
        </form>
      </Modal>
    </OwnerShell>
  );
}
