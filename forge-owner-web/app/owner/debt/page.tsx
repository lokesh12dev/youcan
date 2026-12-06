'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Landmark, Plus } from 'lucide-react';
import { useOwnerApp } from '@/components/owner-provider';
import { OwnerShell } from '@/components/shell/OwnerShell';
import { FinanceSubNav, useFinanceViewMode } from '@/components/finance/FinanceSubNav';
import { DataTable, TableColumn } from '@/components/ui/DataTable';
import { Drawer, Modal } from '@/components/ui/Overlays';
import { DeniedState, ErrorState, KpiCard, StatusBadge } from '@/components/ui/Primitives';
import { ApiClientError } from '@/lib/api';
import {
  BankAccountProfileDto,
  DebtOverviewResponse,
  financeApi,
  LoanDto,
  PayableItemDto,
  ReceivableItemDto,
} from '@/lib/finance-api';
import { decimalToPaiseStr, formatMinorUnits } from '@/lib/money';

export default function DebtCenterPage() {
  const {
    authenticated,
    activeOrgId,
    activeBranchId,
    activeLegalEntityId,
    hasPermission,
    pushToast,
  } = useOwnerApp();
  const { mode, isAccountantMode, toggleMode } = useFinanceViewMode();

  const [tab, setTab] = useState<'OVERVIEW' | 'AR' | 'AP' | 'LOANS'>('OVERVIEW');
  const [asOfDate, setAsOfDate] = useState('');
  const [overview, setOverview] = useState<DebtOverviewResponse | null>(null);
  const [receivables, setReceivables] = useState<ReceivableItemDto[]>([]);
  const [payables, setPayables] = useState<PayableItemDto[]>([]);
  const [loans, setLoans] = useState<LoanDto[]>([]);
  const [banks, setBanks] = useState<BankAccountProfileDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorText, setErrorText] = useState<string | null>(null);

  // Settle Payable Modal
  const [settleItem, setSettleItem] = useState<PayableItemDto | null>(null);
  const [settleAmt, setSettleAmt] = useState('');
  const [settleAcctId, setSettleAcctId] = useState('');
  const [settleDate, setSettleDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [settleBusy, setSettleBusy] = useState(false);

  // New Loan Modal
  const [loanOpen, setLoanOpen] = useState(false);
  const [lenderName, setLenderName] = useState('');
  const [loanPrincipal, setLoanPrincipal] = useState('');
  const [loanRatePct, setLoanRatePct] = useState('12');
  const [loanTerm, setLoanTerm] = useState('12');
  const [loanMethod, setLoanMethod] = useState<'REDUCING_BALANCE' | 'FIXED_FLAT'>('REDUCING_BALANCE');
  const [loanStartDate, setLoanStartDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [loanAcctId, setLoanAcctId] = useState('');
  const [loanBusy, setLoanBusy] = useState(false);

  // Loan Detail & Repayment Drawer
  const [activeLoan, setActiveLoan] = useState<LoanDto | null>(null);
  const [repPrincipal, setRepPrincipal] = useState('');
  const [repInterest, setRepInterest] = useState('');
  const [repFees, setRepFees] = useState('0');
  const [repDate, setRepDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [repAcctId, setRepAcctId] = useState('');
  const [repBusy, setRepBusy] = useState(false);

  const loadDebt = useCallback(async () => {
    if (!authenticated || !activeOrgId || !hasPermission('DEBT_READ')) return;
    setLoading(true);
    setErrorText(null);
    try {
      const params = {
        legalEntityId: activeLegalEntityId || undefined,
        branchId: activeBranchId || undefined,
        asOf: asOfDate || undefined,
      };
      const [ov, ar, ap, lns, bk] = await Promise.all([
        financeApi.getDebtOverview(activeOrgId, params),
        financeApi.listReceivables(activeOrgId, params),
        financeApi.listPayables(activeOrgId, params),
        financeApi.listLoans(activeOrgId, activeLegalEntityId || undefined, asOfDate || undefined),
        hasPermission('TRANSACTIONS_READ')
          ? financeApi.listBankAccounts(activeOrgId, activeLegalEntityId || undefined)
          : Promise.resolve({ accounts: [] as BankAccountProfileDto[] }),
      ]);
      setOverview(ov);
      setReceivables(ar.items);
      setPayables(ap.items);
      setLoans(lns.items);
      setBanks(bk.accounts);
      const defAcct = bk.accounts.find((a) => a.glAccountCode === '1020')?.id ?? bk.accounts[0]?.id ?? '';
      if (!settleAcctId && defAcct) setSettleAcctId(defAcct);
      if (!loanAcctId && defAcct) setLoanAcctId(defAcct);
      if (!repAcctId && defAcct) setRepAcctId(defAcct);
    } catch (err: unknown) {
      setErrorText(err instanceof ApiClientError ? err.message : 'Failed to load Debt Center.');
    } finally {
      setLoading(false);
    }
  }, [
    authenticated,
    activeOrgId,
    activeLegalEntityId,
    activeBranchId,
    asOfDate,
    hasPermission,
    settleAcctId,
    loanAcctId,
    repAcctId,
  ]);

  useEffect(() => {
    loadDebt();
  }, [loadDebt]);

  const handleSettlePayable = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settleItem) return;
    setSettleBusy(true);
    try {
      await financeApi.settlePayable(activeOrgId, settleItem.id, {
        financialAccountId: settleAcctId,
        paymentDate: settleDate,
        amountPaiseStr: decimalToPaiseStr(settleAmt),
        method: 'BANK_TRANSFER',
        idempotencyKey: `ui-stl-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      });
      pushToast('Payable settled cleanly (DR 2010 AP / CR Bank).', 'success');
      setSettleItem(null);
      setSettleAmt('');
      loadDebt();
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : (err as Error).message, 'error');
    } finally {
      setSettleBusy(false);
    }
  };

  const handleCreateLoan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!overview) return;
    setLoanBusy(true);
    try {
      await financeApi.createLoan(activeOrgId, {
        legalEntityId: overview.legalEntityId,
        branchId: activeBranchId || undefined,
        disbursementAccountId: loanAcctId,
        lenderName,
        method: loanMethod,
        repaymentFrequency: 'MONTHLY',
        principalPaiseStr: decimalToPaiseStr(loanPrincipal),
        interestRateBps: Math.round(Number(loanRatePct) * 100),
        termMonths: Number(loanTerm),
        startDate: loanStartDate,
        idempotencyKey: `ui-ln-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      });
      pushToast('Loan disbursed cleanly (DR Bank / CR 2510 Liability, zero P&L inflation).', 'success');
      setLoanOpen(false);
      setLenderName('');
      setLoanPrincipal('');
      loadDebt();
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : (err as Error).message, 'error');
    } finally {
      setLoanBusy(false);
    }
  };

  const openLoanDetail = async (loanId: string) => {
    try {
      const full = await financeApi.getLoan(activeOrgId, loanId);
      setActiveLoan(full);
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : 'Failed to load loan details.', 'error');
    }
  };

  const handleRepayLoan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeLoan) return;
    setRepBusy(true);
    try {
      await financeApi.recordLoanRepayment(activeOrgId, activeLoan.id, {
        financialAccountId: repAcctId,
        paymentDate: repDate,
        principalPaiseStr: decimalToPaiseStr(repPrincipal || '0'),
        interestPaiseStr: decimalToPaiseStr(repInterest || '0'),
        feesPaiseStr: decimalToPaiseStr(repFees || '0'),
        method: 'BANK_TRANSFER',
        idempotencyKey: `ui-lnr-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      });
      pushToast('Loan repayment posted (DR 2510 Principal + DR 6090 Interest / CR Bank).', 'success');
      setRepPrincipal('');
      setRepInterest('');
      await openLoanDetail(activeLoan.id);
      loadDebt();
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : (err as Error).message, 'error');
    } finally {
      setRepBusy(false);
    }
  };

  const arCols: TableColumn<ReceivableItemDto>[] = [
    { key: 'inv', header: 'Invoice #', render: (r) => <strong>{r.invoiceNumber}</strong> },
    { key: 'cust', header: 'Member / Client', render: (r) => `${r.customer.fullName} (${r.customer.customerCode})` },
    { key: 'due', header: 'Due Date', render: (r) => <span className="tabular-nums">{r.dueDate}</span> },
    {
      key: 'bkt',
      header: 'Aging',
      render: (r) => (
        <StatusBadge
          status={r.daysOverdue > 0 ? 'INACTIVE' : 'ACTIVE'}
          label={r.daysOverdue > 0 ? `${r.daysOverdue}d overdue (${r.agingBucket.replace(/_/g, ' ')})` : 'Current'}
        />
      ),
    },
    { key: 'out', header: 'Outstanding', align: 'right', render: (r) => <strong className="tabular-nums">{formatMinorUnits(r.outstanding)}</strong> },
  ];

  const apCols: TableColumn<PayableItemDto>[] = [
    { key: 'doc', header: 'Payable #', render: (p) => <strong>{p.documentNumber}</strong> },
    { key: 'vendor', header: 'Payee / Vendor', render: (p) => `${p.vendorName} (${p.vendorType})` },
    { key: 'due', header: 'Due Date', render: (p) => <span className="tabular-nums">{p.dueDate}</span> },
    { key: 'out', header: 'Outstanding', align: 'right', render: (p) => <strong className="tabular-nums">{formatMinorUnits(p.outstanding)}</strong> },
    {
      key: 'act',
      header: '',
      align: 'right',
      render: (p) =>
        hasPermission('EXPENSE_POST') ? (
          <button
            type="button"
            className="forge-btn-primary"
            style={{ padding: '4px 10px', fontSize: 11 }}
            onClick={() => {
              setSettleItem(p);
              setSettleAmt(p.outstanding.amountDecimal);
            }}
          >
            Settle
          </button>
        ) : null,
    },
  ];

  const loanCols: TableColumn<LoanDto>[] = [
    { key: 'num', header: 'Loan #', render: (l) => <strong>{l.loanNumber}</strong> },
    { key: 'lender', header: 'Lender', render: (l) => l.lenderName },
    { key: 'rate', header: 'Rate / Term', render: (l) => `${l.interestRatePct} • ${l.termMonths}m (${l.method})` },
    { key: 'prin', header: 'Principal', align: 'right', render: (l) => <span className="tabular-nums">{formatMinorUnits(l.principal)}</span> },
    { key: 'out', header: 'Outstanding', align: 'right', render: (l) => <strong className="tabular-nums">{formatMinorUnits(l.outstandingPrincipal)}</strong> },
    { key: 'st', header: 'Status', render: (l) => <StatusBadge status={l.status === 'ACTIVE' ? 'SETUP' : 'ACTIVE'} label={l.status} /> },
    {
      key: 'act',
      header: '',
      align: 'right',
      render: (l) => (
        <button type="button" className="forge-btn-secondary" style={{ padding: '4px 10px', fontSize: 11 }} onClick={() => openLoanDetail(l.id)}>
          Schedule & Repay
        </button>
      ),
    },
  ];

  return (
    <OwnerShell title="Debt Center (AR, AP & Loans)" breadcrumbLabel="Debt Center">
      <FinanceSubNav
        mode={mode}
        onToggleMode={toggleMode}
        rightSlot={
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <input
              type="date"
              className="forge-input"
              style={{ width: 'auto', fontSize: 12, padding: '6px 9px' }}
              value={asOfDate}
              onChange={(e) => setAsOfDate(e.target.value)}
              title="Point-in-time historical As-Of aging date"
              aria-label="As-of aging date"
            />
            {hasPermission('LOAN_MANAGE') ? (
              <button
                type="button"
                className="forge-btn-primary"
                style={{ fontSize: 12, padding: '7px 12px', display: 'inline-flex', alignItems: 'center', gap: 6 }}
                onClick={() => setLoanOpen(true)}
              >
                <Plus size={14} /> Record Loan
              </button>
            ) : null}
          </div>
        }
      />

      {!hasPermission('DEBT_READ') ? (
        <DeniedState title="Debt Center Access Denied" description="Requires DEBT_READ permission." />
      ) : errorText ? (
        <ErrorState message={errorText} onRetry={loadDebt} />
      ) : loading && !overview ? (
        <div className="forge-card" style={{ padding: 28, fontWeight: 700 }}>
          Loading AR, AP & Loan ledgers...
        </div>
      ) : overview ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {(['OVERVIEW', 'AR', 'AP', 'LOANS'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTab(t)}
                className={tab === t ? 'forge-btn-primary' : 'forge-btn-secondary'}
                style={{ padding: '7px 14px', fontSize: 12 }}
              >
                {t === 'OVERVIEW'
                  ? 'Overview & Control Recon'
                  : t === 'AR'
                    ? `Receivables (${receivables.length})`
                    : t === 'AP'
                      ? `Payables (${payables.length})`
                      : `Loans (${loans.length})`}
              </button>
            ))}
          </div>

          {tab === 'OVERVIEW' ? (
            <>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 14 }}>
                <KpiCard
                  label="Members Owe You (AR)"
                  value={formatMinorUnits(overview.receivables.totalOutstanding)}
                  subtext={`${overview.receivables.openCount} open invoices • Overdue ${formatMinorUnits(overview.receivables.overdueTotal)}`}
                  badge={<StatusBadge status={overview.controlReconciliation.accountsReceivable1100.isReconciled ? 'ACTIVE' : 'DENIED'} label={overview.controlReconciliation.accountsReceivable1100.isReconciled ? '1100 Matched' : 'Recon Diff'} />}
                />
                <KpiCard
                  label="You Owe Vendors (AP)"
                  value={formatMinorUnits(overview.payables.totalOutstanding)}
                  subtext={`${overview.payables.openCount} open payables • Overdue ${formatMinorUnits(overview.payables.overdueTotal)}`}
                  badge={<StatusBadge status={overview.controlReconciliation.accountsPayable2010.isReconciled ? 'ACTIVE' : 'DENIED'} label={overview.controlReconciliation.accountsPayable2010.isReconciled ? '2010 Matched' : 'Recon Diff'} />}
                />
                <KpiCard
                  label="Active Loan Principal"
                  value={formatMinorUnits(overview.loans.totalOutstandingPrincipal)}
                  subtext={`${overview.loans.activeLoanCount} active loan(s) • Non-revenue liability`}
                  badge={<StatusBadge status={overview.controlReconciliation.loansPayable2510.isReconciled ? 'ACTIVE' : 'DENIED'} label={overview.controlReconciliation.loansPayable2510.isReconciled ? '2510 Matched' : 'Recon Diff'} />}
                />
                <KpiCard
                  label="Customer Advances (2120)"
                  value={formatMinorUnits(overview.customerAdvanceCredits2120)}
                  subtext="Unallocated prepayments awaiting invoice allocation or refund"
                />
              </div>

              <div className="forge-card" style={{ padding: 18 }}>
                <div style={{ fontSize: 15, fontWeight: 800, marginBottom: 12 }}>
                  Subledger vs GL Control Reconciliation (As Of {overview.asOfDate})
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))', gap: 12 }}>
                  {[
                    { name: isAccountantMode ? '1100 Accounts Receivable' : 'Receivables (AR)', row: overview.controlReconciliation.accountsReceivable1100 },
                    { name: isAccountantMode ? '2010 Accounts Payable' : 'Payables (AP)', row: overview.controlReconciliation.accountsPayable2010 },
                    { name: isAccountantMode ? '2510 Equipment Loans Payable' : 'Loan Principal', row: overview.controlReconciliation.loansPayable2510 },
                  ].map((item) => (
                    <div key={item.name} style={{ padding: 12, borderRadius: 12, border: '1px solid var(--forge-border)' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                        <strong style={{ fontSize: 13 }}>{item.name}</strong>
                        <StatusBadge status={item.row.isReconciled ? 'ACTIVE' : 'DENIED'} label={item.row.isReconciled ? 'Reconciled' : 'Drift'} />
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--forge-ink-muted)' }}>Subledger: <strong style={{ color: 'var(--forge-ink)' }}>{formatMinorUnits(item.row.subledgerTotal)}</strong></div>
                      <div style={{ fontSize: 12, color: 'var(--forge-ink-muted)' }}>GL Control: <strong style={{ color: 'var(--forge-ink)' }}>{formatMinorUnits(item.row.glBalance)}</strong></div>
                      <div style={{ fontSize: 12, color: 'var(--forge-ink-muted)' }}>Difference: <strong>{formatMinorUnits(item.row.difference)}</strong></div>
                    </div>
                  ))}
                </div>
              </div>
            </>
          ) : null}

          {tab === 'AR' ? (
            <DataTable
              rows={receivables}
              columns={arCols}
              rowKey={(r) => r.invoiceId}
              emptyTitle="No open receivables"
              emptyDescription="Posted unpaid or partially paid invoices appear here automatically."
            />
          ) : null}

          {tab === 'AP' ? (
            <DataTable
              rows={payables}
              columns={apCols}
              rowKey={(p) => p.id}
              emptyTitle="No open payables"
              emptyDescription="Unpaid expenses automatically create tracked vendor payables here."
            />
          ) : null}

          {tab === 'LOANS' ? (
            <DataTable
              rows={loans}
              columns={loanCols}
              rowKey={(l) => l.id}
              emptyTitle="No loans recorded"
              emptyDescription="Track equipment financing and business loans with exact principal/interest splits."
            />
          ) : null}
        </div>
      ) : null}

      <Modal open={Boolean(settleItem)} title={`Settle Payable ${settleItem?.documentNumber ?? ''}`} onClose={() => setSettleItem(null)}>
        <form onSubmit={handleSettlePayable} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <label style={{ fontSize: 12, fontWeight: 700 }}>
            Pay From Bank/Cash Account
            <select className="forge-select" style={{ marginTop: 4 }} value={settleAcctId} onChange={(e) => setSettleAcctId(e.target.value)} required>
              {banks.map((b) => <option key={b.id} value={b.id}>{b.name} ({b.glAccountCode})</option>)}
            </select>
          </label>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <label style={{ fontSize: 12, fontWeight: 700 }}>Amount (INR)<input className="forge-input" style={{ marginTop: 4 }} value={settleAmt} onChange={(e) => setSettleAmt(e.target.value)} required /></label>
            <label style={{ fontSize: 12, fontWeight: 700 }}>Date<input type="date" className="forge-input" style={{ marginTop: 4 }} value={settleDate} onChange={(e) => setSettleDate(e.target.value)} required /></label>
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
            <button type="button" className="forge-btn-secondary" onClick={() => setSettleItem(null)}>Cancel</button>
            <button type="submit" className="forge-btn-primary" disabled={settleBusy}>{settleBusy ? 'Settling...' : 'Confirm Settlement'}</button>
          </div>
        </form>
      </Modal>

      <Modal open={loanOpen} title="Record Loan & Disbursement" onClose={() => setLoanOpen(false)}>
        <form onSubmit={handleCreateLoan} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <label style={{ fontSize: 12, fontWeight: 700 }}>Lender Name<input className="forge-input" style={{ marginTop: 4 }} value={lenderName} onChange={(e) => setLenderName(e.target.value)} placeholder="e.g. HDFC Equipment Finance" required /></label>
          <label style={{ fontSize: 12, fontWeight: 700 }}>
            Disbursement Account
            <select className="forge-select" style={{ marginTop: 4 }} value={loanAcctId} onChange={(e) => setLoanAcctId(e.target.value)} required>
              {banks.map((b) => <option key={b.id} value={b.id}>{b.name} ({b.glAccountCode})</option>)}
            </select>
          </label>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <label style={{ fontSize: 12, fontWeight: 700 }}>Principal (INR)<input className="forge-input" style={{ marginTop: 4 }} value={loanPrincipal} onChange={(e) => setLoanPrincipal(e.target.value)} placeholder="10000.00" required /></label>
            <label style={{ fontSize: 12, fontWeight: 700 }}>Start Date<input type="date" className="forge-input" style={{ marginTop: 4 }} value={loanStartDate} onChange={(e) => setLoanStartDate(e.target.value)} required /></label>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1.45fr 1fr 1fr', gap: 10 }}>
            <label style={{ fontSize: 12, fontWeight: 700 }}>
              Method
              <select className="forge-select" style={{ marginTop: 4 }} value={loanMethod} onChange={(e) => setLoanMethod(e.target.value as typeof loanMethod)}>
                <option value="REDUCING_BALANCE">Reducing Balance</option>
                <option value="FIXED_FLAT">Fixed Flat</option>
              </select>
            </label>
            <label style={{ fontSize: 12, fontWeight: 700 }}>Interest % p.a.<input className="forge-input" style={{ marginTop: 4 }} value={loanRatePct} onChange={(e) => setLoanRatePct(e.target.value)} required /></label>
            <label style={{ fontSize: 12, fontWeight: 700 }}>Term (Months)<input className="forge-input" style={{ marginTop: 4 }} value={loanTerm} onChange={(e) => setLoanTerm(e.target.value)} required /></label>
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
            <button type="button" className="forge-btn-secondary" onClick={() => setLoanOpen(false)}>Cancel</button>
            <button type="submit" className="forge-btn-primary" disabled={loanBusy}><Landmark size={14} style={{ marginRight: 6, verticalAlign: 'middle' }} />{loanBusy ? 'Disbursing...' : 'Disburse & Generate Schedule'}</button>
          </div>
        </form>
      </Modal>

      <Drawer open={Boolean(activeLoan)} title={`Loan ${activeLoan?.loanNumber ?? ''}`} onClose={() => setActiveLoan(null)}>
        {activeLoan ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14, fontSize: 12 }}>
            <div className="forge-card" style={{ padding: 12 }}>
              <div style={{ fontWeight: 800, fontSize: 14 }}>{activeLoan.lenderName}</div>
              <div>Outstanding Principal: <strong>{formatMinorUnits(activeLoan.outstandingPrincipal)}</strong></div>
              <div>Interest Paid to Date: <strong>{formatMinorUnits(activeLoan.interestPaid)}</strong></div>
            </div>

            {activeLoan.status === 'ACTIVE' && hasPermission('LOAN_MANAGE') ? (
              <form onSubmit={handleRepayLoan} className="forge-card" style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div style={{ fontWeight: 800 }}>Record Loan Repayment</div>
                <label style={{ fontSize: 11, fontWeight: 700, display: 'grid', gap: 4 }}>
                  Repayment Bank / Cash Account
                  <select className="forge-select" value={repAcctId} onChange={(e) => setRepAcctId(e.target.value)} required>
                    {banks.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                  </select>
                </label>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                  <label style={{ fontSize: 11, fontWeight: 700, display: 'grid', gap: 4 }}>
                    Principal (INR)
                    <input className="forge-input" placeholder="Principal INR" value={repPrincipal} onChange={(e) => setRepPrincipal(e.target.value)} />
                  </label>
                  <label style={{ fontSize: 11, fontWeight: 700, display: 'grid', gap: 4 }}>
                    Interest (INR)
                    <input className="forge-input" placeholder="Interest INR" value={repInterest} onChange={(e) => setRepInterest(e.target.value)} />
                  </label>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                  <label style={{ fontSize: 11, fontWeight: 700, display: 'grid', gap: 4 }}>
                    Fees (INR)
                    <input className="forge-input" placeholder="Fees INR" value={repFees} onChange={(e) => setRepFees(e.target.value)} />
                  </label>
                  <label style={{ fontSize: 11, fontWeight: 700, display: 'grid', gap: 4 }}>
                    Payment Date
                    <input type="date" className="forge-input" value={repDate} onChange={(e) => setRepDate(e.target.value)} required />
                  </label>
                </div>
                <button type="submit" className="forge-btn-primary" disabled={repBusy}>
                  {repBusy ? 'Posting...' : 'Post Repayment'}
                </button>
              </form>
            ) : null}

            <div style={{ fontWeight: 800 }}>Amortization Schedule</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {activeLoan.installments.map((inst) => (
                <div key={inst.id} style={{ padding: 8, borderRadius: 8, border: '1px solid var(--forge-border)', display: 'flex', justifyContent: 'space-between' }}>
                  <div>
                    <strong>#{inst.installmentNumber}</strong> • {inst.dueDate}
                    <div style={{ fontSize: 11, color: 'var(--forge-ink-muted)' }}>
                      P: {formatMinorUnits(inst.principalDue)} | I: {formatMinorUnits(inst.interestDue)}
                    </div>
                  </div>
                  <StatusBadge status={inst.status === 'PAID' ? 'ACTIVE' : 'SETUP'} label={inst.status} />
                </div>
              ))}
            </div>
          </div>
        ) : null}
      </Drawer>
    </OwnerShell>
  );
}
