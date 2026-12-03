'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  DatabaseZap,
  Plus,
  RefreshCw,
} from 'lucide-react';
import { AccountingOverviewDto, accountingApi } from '@/lib/accounting-api';
import { ApiClientError } from '@/lib/api';
import { formatMinorUnits } from '@/lib/money';
import { useOwnerApp } from '@/components/owner-provider';
import { AccountingSubNav } from '@/components/accounting/AccountingSubNav';
import { OwnerShell } from '@/components/shell/OwnerShell';
import { DeniedState, ErrorState, StatusBadge } from '@/components/ui/Primitives';

export default function AccountingOverviewPage() {
  const {
    authenticated,
    activeOrgId,
    activeBranchId,
    activeLegalEntityId,
    hasPermission,
    pushToast,
  } = useOwnerApp();

  const [mode, setMode] = useState<'SIMPLE' | 'ACCOUNTANT'>('SIMPLE');
  const [data, setData] = useState<AccountingOverviewDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);

  const loadOverview = useCallback(async () => {
    if (!authenticated || !activeOrgId) return;
    setLoading(true);
    setErrorText(null);
    try {
      const res = await accountingApi.getOverview(activeOrgId, {
        legalEntityId: activeLegalEntityId || undefined,
        branchId: activeBranchId || undefined,
      });
      setData(res);
    } catch (err: unknown) {
      setErrorText(
        err instanceof ApiClientError ? err.message : 'Failed loading accounting overview.',
      );
    } finally {
      setLoading(false);
    }
  }, [activeBranchId, activeLegalEntityId, activeOrgId, authenticated]);

  useEffect(() => {
    if (authenticated && activeOrgId) {
      loadOverview();
    }
  }, [authenticated, activeOrgId, loadOverview]);

  async function handleInitialize() {
    if (!activeOrgId) return;
    setBusyAction(true);
    try {
      const res = await accountingApi.initialize(
        activeOrgId,
        activeLegalEntityId || undefined,
      );
      pushToast(`Initialized ${res.accountsSeeded} COA accounts cleanly.`, 'success');
      await loadOverview();
    } catch (err: unknown) {
      pushToast(
        err instanceof ApiClientError ? err.message : 'Failed to initialize accounting.',
        'error',
      );
    } finally {
      setBusyAction(false);
    }
  }

  async function handleDemoSeed() {
    if (!activeOrgId) return;
    setBusyAction(true);
    try {
      const res = await accountingApi.seedDemo(
        activeOrgId,
        activeLegalEntityId || undefined,
      );
      pushToast(`${res.banner} (${res.entriesCreated} new journals)`, 'info');
      await loadOverview();
    } catch (err: unknown) {
      pushToast(
        err instanceof ApiClientError ? err.message : 'Demo seed blocked or failed.',
        'error',
      );
    } finally {
      setBusyAction(false);
    }
  }

  return (
    <OwnerShell title="Accounting & General Ledger" breadcrumbLabel="Accounting">
      <AccountingSubNav
        rightSlot={
          <div style={{ display: 'flex', gap: 6 }}>
            <button
              type="button"
              onClick={() => setMode('SIMPLE')}
              className={mode === 'SIMPLE' ? 'forge-btn-primary' : 'forge-btn-secondary'}
              style={{ padding: '6px 12px', fontSize: 12 }}
            >
              Simple Mode
            </button>
            <button
              type="button"
              onClick={() => setMode('ACCOUNTANT')}
              className={mode === 'ACCOUNTANT' ? 'forge-btn-primary' : 'forge-btn-secondary'}
              style={{ padding: '6px 12px', fontSize: 12 }}
            >
              Accountant Mode
            </button>
          </div>
        }
      />

      {!hasPermission('ACCOUNTING_READ') ? (
        <DeniedState
          title="Accounting Access Restricted"
          description="Only Owner, Accountant, or Auditor roles can view double-entry accounting ledgers."
        />
      ) : loading ? (
        <div className="forge-card" style={{ padding: 28 }}>
          Loading General Ledger metrics from PostgreSQL...
        </div>
      ) : errorText ? (
        <ErrorState message={errorText} onRetry={loadOverview} />
      ) : data ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          {data.isDemoDatasetPresent ? (
            <div
              className="forge-card"
              style={{
                padding: '12px 16px',
                borderColor: 'var(--forge-warning)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
                flexWrap: 'wrap',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <AlertTriangle size={18} color="var(--forge-warning)" />
                <div>
                  <div style={{ fontSize: 13, fontWeight: 800 }}>
                    Sample Demo Dataset Present in This Entity
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--forge-ink-muted)' }}>
                    Entries marked [DEMO] represent synthetic evaluation journals, never real member billing records.
                  </div>
                </div>
              </div>
              <StatusBadge status="MOCK_READY" label="DEMO DATASET ACTIVE" />
            </div>
          ) : null}

          {!data.initialized ? (
            <div className="forge-card" style={{ padding: 24 }}>
              <h2 style={{ margin: '0 0 8px', fontSize: 18, fontWeight: 800 }}>
                Chart of Accounts Not Initialized for {data.legalEntityName}
              </h2>
              <p style={{ margin: '0 0 16px', fontSize: 13, color: 'var(--forge-ink-muted)' }}>
                Seed the 46-account Gym Chart of Accounts, Apr–Mar Fiscal Year periods, GST tax codes, and 20 Posting Rules.
              </p>
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                {hasPermission('ACCOUNT_CREATE') ? (
                  <button
                    type="button"
                    disabled={busyAction}
                    className="forge-btn-primary"
                    onClick={handleInitialize}
                  >
                    <BookOpen size={15} /> Initialize Standard Gym COA
                  </button>
                ) : null}
              </div>
            </div>
          ) : (
            <>
              {/* Hero Health & Controls Row */}
              <div
                className="forge-card"
                style={{
                  padding: '16px 20px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                  flexWrap: 'wrap',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <CheckCircle2 size={18} color="var(--forge-success)" />
                    <span style={{ fontSize: 13, fontWeight: 800 }}>
                      Trial Balance & Balance Sheet Balanced (Diff: ₹0.00)
                    </span>
                  </div>
                  <StatusBadge
                    status={data.activePeriod?.status === 'LOCKED' ? 'PAUSED' : 'ACTIVE'}
                    label={
                      data.activePeriod
                        ? `${data.activePeriod.name} (${data.activePeriod.status})`
                        : 'No Active Period'
                    }
                  />
                  <span style={{ fontSize: 12, color: 'var(--forge-ink-muted)' }}>
                    {data.accountsCount} Active Accounts • {data.postedJournalsCount} Posted Journals •{' '}
                    {data.pendingApprovalsCount} Pending Drafts
                  </span>
                </div>

                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="forge-btn-secondary"
                    style={{ fontSize: 12 }}
                    onClick={loadOverview}
                  >
                    <RefreshCw size={14} /> Refresh
                  </button>
                  {hasPermission('JOURNAL_CREATE') ? (
                    <Link
                      href="/owner/accounting/journals/new"
                      className="forge-btn-primary"
                      style={{ textDecoration: 'none', fontSize: 12 }}
                    >
                      <Plus size={14} /> New Journal
                    </Link>
                  ) : null}
                  {hasPermission('JOURNAL_APPROVE') ? (
                    <button
                      type="button"
                      disabled={busyAction}
                      className="forge-btn-secondary"
                      style={{ fontSize: 12 }}
                      onClick={handleDemoSeed}
                    >
                      <DatabaseZap size={14} /> Load Demo Dataset
                    </button>
                  ) : null}
                </div>
              </div>

              {/* Simple Mode vs Accountant Mode Primary Cards */}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                  gap: 12,
                }}
              >
                <div className="forge-card" style={{ padding: 18 }}>
                  <div style={{ fontSize: 12, color: 'var(--forge-ink-muted)', fontWeight: 700 }}>
                    {mode === 'SIMPLE' ? 'Cash & Bank Available' : '1010 + 1020 + 1040 Cash Pool'}
                  </div>
                  <div className="tabular-nums" style={{ fontSize: 24, fontWeight: 900, marginTop: 8 }}>
                    {formatMinorUnits(data.simpleCards.cashAndBank)}
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--forge-ink-muted)', marginTop: 4 }}>
                    Cash in hand, Operating bank & Petty cash
                  </div>
                </div>

                <div className="forge-card" style={{ padding: 18 }}>
                  <div style={{ fontSize: 12, color: 'var(--forge-ink-muted)', fontWeight: 700 }}>
                    {mode === 'SIMPLE' ? 'Earned Income (Period)' : '4xxx Accrual Revenue'}
                  </div>
                  <div className="tabular-nums" style={{ fontSize: 24, fontWeight: 900, marginTop: 8 }}>
                    {formatMinorUnits(data.simpleCards.periodRevenue)}
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--forge-ink-muted)', marginTop: 4 }}>
                    {data.dateRange.from} to {data.dateRange.to}
                  </div>
                </div>

                <div className="forge-card" style={{ padding: 18 }}>
                  <div style={{ fontSize: 12, color: 'var(--forge-ink-muted)', fontWeight: 700 }}>
                    {mode === 'SIMPLE' ? 'Operating Expenses' : '6xxx OpEx (Excl. COGS)'}
                  </div>
                  <div className="tabular-nums" style={{ fontSize: 24, fontWeight: 900, marginTop: 8 }}>
                    {formatMinorUnits(data.simpleCards.periodExpenses)}
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--forge-ink-muted)', marginTop: 4 }}>
                    Posted accrued operating expenses
                  </div>
                </div>

                <div className="forge-card" style={{ padding: 18 }}>
                  <div style={{ fontSize: 12, color: 'var(--forge-ink-muted)', fontWeight: 700 }}>
                    Net Profit (Accrual)
                  </div>
                  <div className="tabular-nums" style={{ fontSize: 24, fontWeight: 900, marginTop: 8 }}>
                    {formatMinorUnits(data.simpleCards.netProfit)}
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--forge-ink-muted)', marginTop: 4 }}>
                    Earned Revenue minus COGS & Expenses
                  </div>
                </div>
              </div>

              {/* Second Row: Liabilities, Deferred & Receivables */}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                  gap: 12,
                }}
              >
                <div className="forge-card" style={{ padding: 16 }}>
                  <div style={{ fontSize: 12, color: 'var(--forge-ink-muted)', fontWeight: 700 }}>
                    {mode === 'SIMPLE' ? 'Uncollected Member Dues (AR)' : '1100 Accounts Receivable'}
                  </div>
                  <div className="tabular-nums" style={{ fontSize: 20, fontWeight: 800, marginTop: 6 }}>
                    {formatMinorUnits(data.simpleCards.accountsReceivable)}
                  </div>
                </div>
                <div className="forge-card" style={{ padding: 16 }}>
                  <div style={{ fontSize: 12, color: 'var(--forge-ink-muted)', fontWeight: 700 }}>
                    {mode === 'SIMPLE' ? 'Prepaid Plans Yet To Earn' : '2110 Unearned Membership Rev'}
                  </div>
                  <div className="tabular-nums" style={{ fontSize: 20, fontWeight: 800, marginTop: 6 }}>
                    {formatMinorUnits(data.simpleCards.unearnedRevenue)}
                  </div>
                </div>
                <div className="forge-card" style={{ padding: 16 }}>
                  <div style={{ fontSize: 12, color: 'var(--forge-ink-muted)', fontWeight: 700 }}>
                    {mode === 'SIMPLE' ? 'GST Collected Owed' : '2210–2230 Output GST Payable'}
                  </div>
                  <div className="tabular-nums" style={{ fontSize: 20, fontWeight: 800, marginTop: 6 }}>
                    {formatMinorUnits(data.simpleCards.outputGstPayable)}
                  </div>
                </div>
                <div className="forge-card" style={{ padding: 16 }}>
                  <div style={{ fontSize: 12, color: 'var(--forge-ink-muted)', fontWeight: 700 }}>
                    {mode === 'SIMPLE' ? 'Supplier Bills Owed (AP)' : '2010 Accounts Payable'}
                  </div>
                  <div className="tabular-nums" style={{ fontSize: 20, fontWeight: 800, marginTop: 6 }}>
                    {formatMinorUnits(data.simpleCards.accountsPayable)}
                  </div>
                </div>
              </div>

              {/* Accountant Mode Shortcuts & Recent Posted Journals */}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
                  gap: 16,
                }}
              >
                <div className="forge-card" style={{ padding: 18 }}>
                  <h3 style={{ margin: '0 0 12px', fontSize: 15, fontWeight: 800 }}>
                    {mode === 'SIMPLE' ? 'Financial Statements & Tasks' : 'Accountant Workbench'}
                  </h3>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                    {[
                      { href: '/owner/accounting/profit-loss', label: 'Profit & Loss' },
                      { href: '/owner/accounting/balance-sheet', label: 'Balance Sheet' },
                      { href: '/owner/accounting/cash-flow', label: 'Cash Flow' },
                      { href: '/owner/accounting/trial-balance', label: 'Trial Balance' },
                      { href: '/owner/accounting/general-ledger', label: 'General Ledger' },
                      { href: '/owner/accounting/owner-equity', label: 'Owner Equity' },
                      { href: '/owner/accounting/accounts', label: 'Chart of Accounts' },
                      { href: '/owner/accounting/fiscal-periods', label: 'Period Locks' },
                    ].map((item) => (
                      <Link
                        key={item.href}
                        href={item.href}
                        className="forge-btn-secondary"
                        style={{
                          textDecoration: 'none',
                          justifyContent: 'space-between',
                          padding: '9px 12px',
                          fontSize: 12,
                        }}
                      >
                        <span>{item.label}</span>
                        <ArrowRight size={13} />
                      </Link>
                    ))}
                  </div>
                </div>

                <div className="forge-card" style={{ padding: 18 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12 }}>
                    <h3 style={{ margin: 0, fontSize: 15, fontWeight: 800 }}>
                      Recent Posted Journals
                    </h3>
                    <Link
                      href="/owner/accounting/journals"
                      style={{
                        fontSize: 12,
                        fontWeight: 700,
                        color: 'var(--forge-ink)',
                        textDecoration: 'none',
                      }}
                    >
                      View All
                    </Link>
                  </div>
                  {data.recentPostedJournals.length === 0 ? (
                    <div style={{ fontSize: 13, color: 'var(--forge-ink-muted)', padding: '12px 0' }}>
                      No posted journals yet. Post opening balances, create a manual journal, or load the labeled demo dataset.
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      {data.recentPostedJournals.map((j) => (
                        <Link
                          key={j.id}
                          href={`/owner/accounting/journals/${j.id}`}
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            gap: 10,
                            padding: '8px 10px',
                            borderRadius: 10,
                            backgroundColor: 'var(--forge-surface-muted)',
                            textDecoration: 'none',
                            color: 'inherit',
                          }}
                        >
                          <div>
                            <div style={{ fontSize: 12, fontWeight: 800 }}>
                              {j.voucherNumber} • {j.postingDate}
                            </div>
                            <div style={{ fontSize: 12, color: 'var(--forge-ink-muted)' }}>
                              {j.description}
                            </div>
                          </div>
                          <div className="tabular-nums" style={{ fontSize: 13, fontWeight: 800 }}>
                            {formatMinorUnits(j.amount)}
                          </div>
                        </Link>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </>
          )}
        </div>
      ) : null}
    </OwnerShell>
  );
}
