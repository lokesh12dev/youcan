'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { ArrowLeftRight, CheckCircle2, Plus, Upload } from 'lucide-react';
import { useOwnerApp } from '@/components/owner-provider';
import { OwnerShell } from '@/components/shell/OwnerShell';
import { FinanceSubNav, useFinanceViewMode } from '@/components/finance/FinanceSubNav';
import { DataTable, TableColumn } from '@/components/ui/DataTable';
import { Modal } from '@/components/ui/Overlays';
import { DeniedState, ErrorState, KpiCard, StatusBadge } from '@/components/ui/Primitives';
import { ApiClientError } from '@/lib/api';
import {
  BankAccountProfileDto,
  BankAccountsResponse,
  CashTransferDto,
  financeApi,
  ReconWorkspaceResponse,
} from '@/lib/finance-api';
import { decimalToPaiseStr, formatMinorUnits } from '@/lib/money';

export default function BankingPage() {
  const {
    authenticated,
    activeOrgId,
    activeBranchId,
    activeLegalEntityId,
    hasPermission,
    pushToast,
  } = useOwnerApp();
  const { mode, isAccountantMode, toggleMode } = useFinanceViewMode();

  const [tab, setTab] = useState<'ACCOUNTS' | 'TRANSFERS' | 'IMPORT' | 'RECONCILE'>('ACCOUNTS');
  const [accountsRes, setAccountsRes] = useState<BankAccountsResponse | null>(null);
  const [transfers, setTransfers] = useState<CashTransferDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorText, setErrorText] = useState<string | null>(null);

  // Add Bank Account modal
  const [acctOpen, setAcctOpen] = useState(false);
  const [acctName, setAcctName] = useState('');
  const [acctKind, setAcctKind] = useState<'CURRENT' | 'SAVINGS' | 'CASH_COUNTER' | 'PETTY_CASH'>('CURRENT');
  const [bankName, setBankName] = useState('');
  const [maskedNo, setMaskedNo] = useState('');
  const [upiId, setUpiId] = useState('');
  const [acctBusy, setAcctBusy] = useState(false);

  // Transfer modal
  const [trfOpen, setTrfOpen] = useState(false);
  const [fromId, setFromId] = useState('');
  const [toId, setToId] = useState('');
  const [trfAmount, setTrfAmount] = useState('');
  const [trfDate, setTrfDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [trfRef, setTrfRef] = useState('');
  const [trfNotes, setTrfNotes] = useState('');
  const [trfBusy, setTrfBusy] = useState(false);

  // Statement Import
  const [impAcctId, setImpAcctId] = useState('');
  const [impFileName, setImpFileName] = useState('statement.csv');
  const [impDateFmt, setImpDateFmt] = useState<'YYYY-MM-DD' | 'DD/MM/YYYY' | 'DD-MM-YYYY' | 'MM/DD/YYYY'>('YYYY-MM-DD');
  const [dateCol, setDateCol] = useState('Date');
  const [descCol, setDescCol] = useState('Description');
  const [refCol, setRefCol] = useState('Reference');
  const [debitCol, setDebitCol] = useState('Debit');
  const [creditCol, setCreditCol] = useState('Credit');
  const [amountCol, setAmountCol] = useState('');
  const [csvContent, setCsvContent] = useState(
    'Date,Description,Reference,Debit,Credit\n2026-04-10,UPI Receipt Member,UTR4001,,4000.00\n2026-04-11,Floor Rent Transfer,RENT01,500.00,',
  );
  const [dryRunResult, setDryRunResult] = useState<Record<string, unknown> | null>(null);
  const [impBusy, setImpBusy] = useState(false);

  // Reconciliation Workspace
  const [reconAcctId, setReconAcctId] = useState('');
  const [reconData, setReconData] = useState<ReconWorkspaceResponse | null>(null);
  const [selectedStmtIds, setSelectedStmtIds] = useState<string[]>([]);
  const [selectedJrnlIds, setSelectedJrnlIds] = useState<string[]>([]);
  const [finOpen, setFinOpen] = useState(false);
  const [finStart, setFinStart] = useState('2026-04-01');
  const [finEnd, setFinEnd] = useState(() => new Date().toISOString().slice(0, 10));
  const [finStmtBalance, setFinStmtBalance] = useState('');
  const [reconBusy, setReconBusy] = useState(false);

  const loadBanking = useCallback(async () => {
    if (!authenticated || !activeOrgId || !hasPermission('TRANSACTIONS_READ')) return;
    setLoading(true);
    setErrorText(null);
    try {
      const [aRes, tRes] = await Promise.all([
        financeApi.listBankAccounts(activeOrgId, activeLegalEntityId || undefined, activeBranchId || undefined),
        financeApi.listTransfers(activeOrgId, activeLegalEntityId || undefined),
      ]);
      setAccountsRes(aRes);
      setTransfers(tRes);
      if (aRes.accounts.length > 0) {
        if (!fromId) setFromId(aRes.accounts[0].id);
        if (!toId && aRes.accounts.length > 1) setToId(aRes.accounts[1].id);
        if (!impAcctId) setImpAcctId(aRes.accounts.find((a) => a.glAccountCode === '1020')?.id ?? aRes.accounts[0].id);
        if (!reconAcctId) setReconAcctId(aRes.accounts.find((a) => a.glAccountCode === '1020')?.id ?? aRes.accounts[0].id);
      }
    } catch (err: unknown) {
      setErrorText(err instanceof ApiClientError ? err.message : 'Failed to load banking setup.');
    } finally {
      setLoading(false);
    }
  }, [authenticated, activeOrgId, activeLegalEntityId, activeBranchId, hasPermission, fromId, toId, impAcctId, reconAcctId]);

  const loadReconWorkspace = useCallback(async () => {
    if (!authenticated || !activeOrgId || !reconAcctId || tab !== 'RECONCILE') return;
    try {
      const ws = await financeApi.getReconWorkspace(
        activeOrgId,
        reconAcctId,
        activeLegalEntityId || accountsRes?.legalEntityId,
      );
      setReconData(ws);
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : 'Failed to load reconciliation workspace.', 'error');
    }
  }, [authenticated, activeOrgId, reconAcctId, tab, activeLegalEntityId, accountsRes?.legalEntityId, pushToast]);

  useEffect(() => {
    loadBanking();
  }, [loadBanking]);

  useEffect(() => {
    loadReconWorkspace();
  }, [loadReconWorkspace]);

  const handleCreateAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accountsRes) return;
    setAcctBusy(true);
    try {
      await financeApi.createBankAccount(activeOrgId, {
        legalEntityId: accountsRes.legalEntityId,
        branchId: activeBranchId || undefined,
        name: acctName,
        kind: acctKind,
        bankName: bankName || undefined,
        maskedAccountNumber: maskedNo || undefined,
        upiId: upiId || undefined,
      });
      pushToast('Bank/cash account profile created with isolated 10xx GL sub-account.', 'success');
      setAcctOpen(false);
      setAcctName('');
      setBankName('');
      setMaskedNo('');
      setUpiId('');
      loadBanking();
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : 'Create account failed.', 'error');
    } finally {
      setAcctBusy(false);
    }
  };

  const handleTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accountsRes) return;
    setTrfBusy(true);
    try {
      await financeApi.createTransfer(activeOrgId, {
        legalEntityId: accountsRes.legalEntityId,
        fromAccountId: fromId,
        toAccountId: toId,
        amountPaiseStr: decimalToPaiseStr(trfAmount),
        transferDate: trfDate,
        referenceNumber: trfRef || undefined,
        notes: trfNotes || undefined,
        idempotencyKey: `ui-trf-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      });
      pushToast('Internal cash transfer posted (zero P&L profit impact).', 'success');
      setTrfOpen(false);
      setTrfAmount('');
      setTrfRef('');
      setTrfNotes('');
      loadBanking();
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : (err as Error).message, 'error');
    } finally {
      setTrfBusy(false);
    }
  };

  const handleCsvFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    setImpFileName(f.name);
    f.text().then((txt) => setCsvContent(txt));
  };

  const handleImportCsv = async (dryRun: boolean) => {
    if (!accountsRes || !impAcctId) return;
    setImpBusy(true);
    try {
      const out = await financeApi.importStatementCsv(activeOrgId, {
        legalEntityId: accountsRes.legalEntityId,
        financialAccountId: impAcctId,
        fileName: impFileName || 'statement.csv',
        dateFormat: impDateFmt,
        mapping: {
          dateCol,
          descriptionCol: descCol,
          referenceCol: refCol || undefined,
          debitCol: amountCol ? undefined : debitCol || undefined,
          creditCol: amountCol ? undefined : creditCol || undefined,
          amountCol: amountCol || undefined,
        },
        csvContent,
        dryRun,
      });
      setDryRunResult(out);
      if (!dryRun) {
        pushToast(`Imported ${String(out.importedCount ?? 0)} bank statement line(s).`, 'success');
        loadBanking();
      } else {
        pushToast('Dry-run statement validation complete.', 'info');
      }
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : 'Statement import failed.', 'error');
    } finally {
      setImpBusy(false);
    }
  };

  const handleManualMatch = async () => {
    if (!reconData || !accountsRes) return;
    if (selectedStmtIds.length === 0 || selectedJrnlIds.length === 0) {
      pushToast('Select at least 1 statement line and 1 ledger line to match.', 'error');
      return;
    }
    setReconBusy(true);
    try {
      const pairs: Array<{ statementLineId: string; journalLineId: string; matchedAmountPaiseStr: string }> = [];
      if (selectedStmtIds.length === 1 && selectedJrnlIds.length >= 1) {
        const s = reconData.statementLines.find((x) => x.id === selectedStmtIds[0]);
        const jRows = reconData.journalLines.filter((j) => selectedJrnlIds.includes(j.id));
        const sRem = BigInt(s?.remaining.amountPaiseStr ?? '0');
        let left = sRem;
        for (const j of jRows) {
          const jRem = BigInt(j.remaining.amountPaiseStr ?? '0');
          const amt = left < jRem ? left : jRem;
          if (amt > 0n) {
            pairs.push({ statementLineId: s!.id, journalLineId: j.id, matchedAmountPaiseStr: amt.toString() });
            left -= amt;
          }
        }
      } else if (selectedJrnlIds.length === 1 && selectedStmtIds.length > 1) {
        const j = reconData.journalLines.find((x) => x.id === selectedJrnlIds[0]);
        const sRows = reconData.statementLines.filter((s) => selectedStmtIds.includes(s.id));
        const jRem = BigInt(j?.remaining.amountPaiseStr ?? '0');
        let left = jRem;
        for (const s of sRows) {
          const sRem = BigInt(s.remaining.amountPaiseStr ?? '0');
          const amt = left < sRem ? left : sRem;
          if (amt > 0n) {
            pairs.push({ statementLineId: s.id, journalLineId: j!.id, matchedAmountPaiseStr: amt.toString() });
            left -= amt;
          }
        }
      } else {
        throw new Error('Select 1-to-1, 1-to-many, or many-to-1 lines per match confirmation.');
      }

      if (pairs.length === 0) {
        throw new Error('Selected lines have zero remaining unmatched balance.');
      }
      await financeApi.createReconMatch(activeOrgId, {
        legalEntityId: accountsRes.legalEntityId,
        financialAccountId: reconAcctId,
        pairs,
        matchReason: 'Operator confirmed match in Reconciliation Workspace',
      });
      pushToast('Reconciliation match recorded cleanly.', 'success');
      setSelectedStmtIds([]);
      setSelectedJrnlIds([]);
      loadReconWorkspace();
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : (err as Error).message, 'error');
    } finally {
      setReconBusy(false);
    }
  };

  const handleAcceptSuggestion = async (s: ReconWorkspaceResponse['suggestions'][number]) => {
    if (!accountsRes) return;
    setReconBusy(true);
    try {
      await financeApi.createReconMatch(activeOrgId, {
        legalEntityId: accountsRes.legalEntityId,
        financialAccountId: reconAcctId,
        pairs: [
          {
            statementLineId: s.statementLineId,
            journalLineId: s.journalLineId,
            matchedAmountPaiseStr: s.suggestedAmount.amountPaiseStr,
          },
        ],
        matchReason: s.reason,
      });
      pushToast('Suggested match confirmed.', 'success');
      loadReconWorkspace();
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : 'Match failed.', 'error');
    } finally {
      setReconBusy(false);
    }
  };

  const handleUnmatch = async (matchId: string) => {
    setReconBusy(true);
    try {
      await financeApi.unmatchReconMatch(activeOrgId, matchId, 'Unmatched by operator for re-verification');
      pushToast('Match unmatched cleanly (audit log retained).', 'success');
      loadReconWorkspace();
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : 'Unmatch failed.', 'error');
    } finally {
      setReconBusy(false);
    }
  };

  const handleFinalize = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accountsRes || !reconAcctId) return;
    setReconBusy(true);
    try {
      const res = await financeApi.finalizeRecon(activeOrgId, {
        legalEntityId: accountsRes.legalEntityId,
        financialAccountId: reconAcctId,
        statementStartDate: finStart,
        statementEndDate: finEnd,
        statementClosingBalancePaiseStr: decimalToPaiseStr(finStmtBalance),
      });
      pushToast(
        `Reconciliation finalized (Diff: ${formatMinorUnits(res.difference as { amountDecimal: string; currency?: string })}).`,
        'success',
      );
      setFinOpen(false);
      loadReconWorkspace();
      loadBanking();
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : (err as Error).message, 'error');
    } finally {
      setReconBusy(false);
    }
  };

  const trfCols: TableColumn<CashTransferDto>[] = [
    { key: 'num', header: 'Transfer #', render: (t) => <strong>{t.transferNumber}</strong> },
    { key: 'date', header: 'Date', render: (t) => <span className="tabular-nums">{t.transferDate}</span> },
    { key: 'from', header: 'From', render: (t) => `${t.fromAccountName} (${t.fromGlCode})` },
    { key: 'to', header: 'To', render: (t) => `${t.toAccountName} (${t.toGlCode})` },
    { key: 'amt', header: 'Amount', align: 'right', render: (t) => <strong className="tabular-nums">{formatMinorUnits(t.amount)}</strong> },
    { key: 'st', header: 'P&L Impact', render: () => <StatusBadge status="ACTIVE" label="Zero Profit Effect" /> },
  ];

  const toggleId = (list: string[], id: string, setter: (v: string[]) => void) => {
    setter(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  };

  return (
    <OwnerShell title="Banking & Statement Reconciliation" breadcrumbLabel="Banking">
      <FinanceSubNav
        mode={mode}
        onToggleMode={toggleMode}
        rightSlot={
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {hasPermission('BANK_TRANSFER') ? (
              <button
                type="button"
                className="forge-btn-primary"
                style={{ fontSize: 12, padding: '7px 12px', display: 'inline-flex', alignItems: 'center', gap: 6 }}
                onClick={() => setTrfOpen(true)}
              >
                <ArrowLeftRight size={14} /> Transfer Money
              </button>
            ) : null}
            {hasPermission('BANK_ACCOUNT_MANAGE') ? (
              <button
                type="button"
                className="forge-btn-secondary"
                style={{ fontSize: 12, padding: '7px 12px', display: 'inline-flex', alignItems: 'center', gap: 6 }}
                onClick={() => setAcctOpen(true)}
              >
                <Plus size={14} /> Add Account
              </button>
            ) : null}
          </div>
        }
      />

      {!hasPermission('TRANSACTIONS_READ') ? (
        <DeniedState
          title="Banking Access Denied"
          description="Your role does not hold TRANSACTIONS_READ permission."
        />
      ) : errorText ? (
        <ErrorState message={errorText} onRetry={loadBanking} />
      ) : loading && !accountsRes ? (
        <div className="forge-card" style={{ padding: 28, fontWeight: 700 }}>
          Loading bank & cash accounts...
        </div>
      ) : accountsRes ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {(['ACCOUNTS', 'TRANSFERS', 'IMPORT', 'RECONCILE'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTab(t)}
                className={tab === t ? 'forge-btn-primary' : 'forge-btn-secondary'}
                style={{ padding: '7px 14px', fontSize: 12 }}
              >
                {t === 'ACCOUNTS'
                  ? 'Accounts & Balances'
                  : t === 'TRANSFERS'
                    ? 'Internal Transfers'
                    : t === 'IMPORT'
                      ? 'CSV Statement Import'
                      : 'Reconciliation Workspace'}
              </button>
            ))}
          </div>

          {tab === 'ACCOUNTS' ? (
            <>
              <div className="forge-card" style={{ padding: 18, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
                <div>
                  <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--forge-ink-muted)' }}>
                    CONSOLIDATED LIQUID CASH + BANK BALANCE (LIVE GL)
                  </div>
                  <div style={{ fontSize: 28, fontWeight: 900, marginTop: 4 }} className="tabular-nums">
                    {formatMinorUnits(accountsRes.consolidatedLiquidBalance)}
                  </div>
                </div>
                <StatusBadge status="ACTIVE" label="Derived strictly from POSTED GL" />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 14 }}>
                {accountsRes.accounts.map((a: BankAccountProfileDto) => (
                  <KpiCard
                    key={a.id}
                    label={`${a.name}${isAccountantMode ? ` (${a.glAccountCode})` : ''}`}
                    value={formatMinorUnits(a.glBalance)}
                    subtext={[
                      a.kind.replace(/_/g, ' '),
                      a.upiId ? `UPI: ${a.upiId}` : null,
                      a.lastReconciledDate ? `Last recon: ${a.lastReconciledDate}` : 'Not yet reconciled',
                      a.unmatchedStatementLines > 0 ? `${a.unmatchedStatementLines} unmatched stmt line(s)` : null,
                    ]
                      .filter(Boolean)
                      .join(' • ')}
                    badge={
                      <StatusBadge
                        status={a.isDefaultForReceipts ? 'ACTIVE' : 'SETUP'}
                        label={a.isDefaultForReceipts ? 'Default Receipts' : a.glAccountCode}
                      />
                    }
                  />
                ))}
              </div>
            </>
          ) : null}

          {tab === 'TRANSFERS' ? (
            <DataTable
              rows={transfers}
              columns={trfCols}
              rowKey={(r) => r.id}
              emptyTitle="No internal transfers yet"
              emptyDescription="Move funds between Cash in Hand and Bank accounts with zero Profit & Loss distortion."
            />
          ) : null}

          {tab === 'IMPORT' ? (
            <div className="forge-card" style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ fontSize: 15, fontWeight: 800 }}>Import Bank Statement CSV</div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 10 }}>
                <label style={{ fontSize: 12, fontWeight: 700 }}>
                  Target Bank Account
                  <select className="forge-select" style={{ marginTop: 4 }} value={impAcctId} onChange={(e) => setImpAcctId(e.target.value)}>
                    {accountsRes.accounts.map((a) => (
                      <option key={a.id} value={a.id}>{a.name} ({a.glAccountCode})</option>
                    ))}
                  </select>
                </label>
                <label style={{ fontSize: 12, fontWeight: 700 }}>
                  Date Format
                  <select className="forge-select" style={{ marginTop: 4 }} value={impDateFmt} onChange={(e) => setImpDateFmt(e.target.value as typeof impDateFmt)}>
                    <option value="YYYY-MM-DD">YYYY-MM-DD</option>
                    <option value="DD/MM/YYYY">DD/MM/YYYY</option>
                    <option value="DD-MM-YYYY">DD-MM-YYYY</option>
                    <option value="MM/DD/YYYY">MM/DD/YYYY</option>
                  </select>
                </label>
                <label style={{ fontSize: 12, fontWeight: 700 }}>
                  Upload CSV File (Optional)
                  <input type="file" accept=".csv,text/csv" className="forge-input" style={{ marginTop: 4, padding: 6 }} onChange={handleCsvFileUpload} />
                </label>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 10 }}>
                <label style={{ fontSize: 12, fontWeight: 700 }}>Date Col<input className="forge-input" style={{ marginTop: 4 }} value={dateCol} onChange={(e) => setDateCol(e.target.value)} /></label>
                <label style={{ fontSize: 12, fontWeight: 700 }}>Desc Col<input className="forge-input" style={{ marginTop: 4 }} value={descCol} onChange={(e) => setDescCol(e.target.value)} /></label>
                <label style={{ fontSize: 12, fontWeight: 700 }}>Ref Col<input className="forge-input" style={{ marginTop: 4 }} value={refCol} onChange={(e) => setRefCol(e.target.value)} /></label>
                <label style={{ fontSize: 12, fontWeight: 700 }}>Debit Col<input className="forge-input" style={{ marginTop: 4 }} value={debitCol} onChange={(e) => setDebitCol(e.target.value)} /></label>
                <label style={{ fontSize: 12, fontWeight: 700 }}>Credit Col<input className="forge-input" style={{ marginTop: 4 }} value={creditCol} onChange={(e) => setCreditCol(e.target.value)} /></label>
                <label style={{ fontSize: 12, fontWeight: 700 }}>OR Signed Amount Col<input className="forge-input" style={{ marginTop: 4 }} value={amountCol} placeholder="Optional" onChange={(e) => setAmountCol(e.target.value)} /></label>
              </div>

              <label style={{ fontSize: 12, fontWeight: 700 }}>
                CSV Content
                <textarea className="forge-input" rows={5} style={{ marginTop: 4, fontFamily: 'monospace', fontSize: 12 }} value={csvContent} onChange={(e) => setCsvContent(e.target.value)} />
              </label>

              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                <button type="button" className="forge-btn-secondary" disabled={impBusy || !hasPermission('BANK_STATEMENT_IMPORT')} onClick={() => handleImportCsv(true)}>
                  Dry-Run Preview
                </button>
                <button type="button" className="forge-btn-primary" disabled={impBusy || !hasPermission('BANK_STATEMENT_IMPORT')} onClick={() => handleImportCsv(false)}>
                  <Upload size={14} style={{ marginRight: 6, verticalAlign: 'middle' }} /> Commit Statement Import
                </button>
              </div>

              {dryRunResult ? (
                <pre style={{ padding: 12, borderRadius: 10, backgroundColor: 'var(--forge-surface-muted)', fontSize: 12, overflowX: 'auto' }}>
                  {JSON.stringify(dryRunResult, null, 2)}
                </pre>
              ) : null}
            </div>
          ) : null}

          {tab === 'RECONCILE' ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div className="forge-card" style={{ padding: 14, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
                <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                  <select className="forge-select" style={{ width: 'auto', minWidth: 220 }} value={reconAcctId} onChange={(e) => setReconAcctId(e.target.value)}>
                    {accountsRes.accounts.map((a) => (
                      <option key={a.id} value={a.id}>{a.name} ({a.glAccountCode})</option>
                    ))}
                  </select>
                  {reconData ? (
                    <span style={{ fontSize: 13, fontWeight: 700 }}>
                      GL Balance: {formatMinorUnits(reconData.account.glBalance)}
                    </span>
                  ) : null}
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  {hasPermission('BANK_RECONCILE') ? (
                    <>
                      <button type="button" className="forge-btn-primary" disabled={reconBusy} onClick={handleManualMatch}>
                        Match Selected ({selectedStmtIds.length} Stmt ↔ {selectedJrnlIds.length} GL)
                      </button>
                      <button type="button" className="forge-btn-secondary" onClick={() => setFinOpen(true)}>
                        <CheckCircle2 size={14} style={{ marginRight: 6, verticalAlign: 'middle' }} /> Finalize Period
                      </button>
                    </>
                  ) : null}
                </div>
              </div>

              {reconData && reconData.suggestions.length > 0 ? (
                <div className="forge-card" style={{ padding: 14 }}>
                  <div style={{ fontSize: 13, fontWeight: 800, marginBottom: 8 }}>
                    Human-Confirmed Match Suggestions ({reconData.suggestions.length})
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {reconData.suggestions.slice(0, 6).map((s, idx) => (
                      <div key={idx} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, padding: '8px 10px', borderRadius: 10, backgroundColor: 'var(--forge-surface-muted)', fontSize: 12 }}>
                        <div>
                          <StatusBadge status={s.confidence === 'HIGH' ? 'ACTIVE' : 'SETUP'} label={s.confidence} />{' '}
                          <strong>{formatMinorUnits(s.suggestedAmount)}</strong> — {s.reason}
                        </div>
                        {hasPermission('BANK_RECONCILE') ? (
                          <button type="button" className="forge-btn-primary" style={{ padding: '4px 10px', fontSize: 11 }} disabled={reconBusy} onClick={() => handleAcceptSuggestion(s)}>
                            Confirm Match
                          </button>
                        ) : null}
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}

              {reconData ? (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: 14 }}>
                  <div className="forge-card" style={{ padding: 14 }}>
                    <div style={{ fontSize: 14, fontWeight: 800, marginBottom: 10 }}>
                      Bank Statement Lines ({reconData.statementLines.length})
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 380, overflowY: 'auto' }}>
                      {reconData.statementLines.map((s) => (
                        <label
                          key={s.id}
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            gap: 8,
                            padding: 9,
                            borderRadius: 10,
                            border: '1px solid var(--forge-border)',
                            backgroundColor: selectedStmtIds.includes(s.id) ? 'var(--forge-lime-soft)' : 'transparent',
                            cursor: 'pointer',
                            fontSize: 12,
                          }}
                        >
                          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                            <input type="checkbox" checked={selectedStmtIds.includes(s.id)} onChange={() => toggleId(selectedStmtIds, s.id, setSelectedStmtIds)} />
                            <div>
                              <div style={{ fontWeight: 700 }}>{s.description}</div>
                              <div style={{ fontSize: 11, color: 'var(--forge-ink-muted)' }}>
                                {s.txnDate}{s.referenceNumber ? ` • Ref ${s.referenceNumber}` : ''} • Rem {formatMinorUnits(s.remaining)}
                              </div>
                            </div>
                          </div>
                          <div style={{ textAlign: 'right' }}>
                            <div className="tabular-nums" style={{ fontWeight: 800 }}>{formatMinorUnits(s.amount)}</div>
                            <StatusBadge status={s.status === 'MATCHED' ? 'ACTIVE' : 'SETUP'} label={s.status} />
                          </div>
                        </label>
                      ))}
                    </div>
                  </div>

                  <div className="forge-card" style={{ padding: 14 }}>
                    <div style={{ fontSize: 14, fontWeight: 800, marginBottom: 10 }}>
                      Ledger Journal Lines ({reconData.journalLines.length})
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 380, overflowY: 'auto' }}>
                      {reconData.journalLines.map((j) => (
                        <label
                          key={j.id}
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            gap: 8,
                            padding: 9,
                            borderRadius: 10,
                            border: '1px solid var(--forge-border)',
                            backgroundColor: selectedJrnlIds.includes(j.id) ? 'var(--forge-lime-soft)' : 'transparent',
                            cursor: 'pointer',
                            fontSize: 12,
                          }}
                        >
                          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                            <input type="checkbox" checked={selectedJrnlIds.includes(j.id)} onChange={() => toggleId(selectedJrnlIds, j.id, setSelectedJrnlIds)} />
                            <div>
                              <div style={{ fontWeight: 700 }}>{j.description}</div>
                              <div style={{ fontSize: 11, color: 'var(--forge-ink-muted)' }}>
                                {j.postingDate} • {j.voucherNumber ?? 'GL'}{j.referenceNumber ? ` • ${j.referenceNumber}` : ''} • Rem {formatMinorUnits(j.remaining)}
                              </div>
                            </div>
                          </div>
                          <div style={{ textAlign: 'right' }}>
                            <div className="tabular-nums" style={{ fontWeight: 800 }}>{formatMinorUnits(j.amount)}</div>
                            <StatusBadge status={j.status === 'MATCHED' ? 'ACTIVE' : 'SETUP'} label={j.status} />
                          </div>
                        </label>
                      ))}
                    </div>
                  </div>
                </div>
              ) : null}

              {reconData && reconData.activeMatches.length > 0 ? (
                <div className="forge-card" style={{ padding: 14 }}>
                  <div style={{ fontSize: 14, fontWeight: 800, marginBottom: 10 }}>Active Matches & Audited Unmatch</div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {reconData.activeMatches.map((m) => (
                      <div key={m.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12, padding: '8px 10px', borderRadius: 10, border: '1px solid var(--forge-border)' }}>
                        <div>
                          <strong>{formatMinorUnits(m.matchedAmount)}</strong> • {m.matchType} • Stmt {m.statementDate} ({m.statementDescription}) ↔ {m.voucherNumber}
                        </div>
                        {hasPermission('BANK_RECONCILE') ? (
                          <button type="button" className="forge-btn-secondary" style={{ padding: '4px 10px', fontSize: 11 }} onClick={() => handleUnmatch(m.id)}>
                            Unmatch
                          </button>
                        ) : null}
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}

      <Modal open={acctOpen} title="Add Bank or Cash Account" onClose={() => setAcctOpen(false)}>
        <form onSubmit={handleCreateAccount} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <label style={{ fontSize: 12, fontWeight: 700 }}>Account Display Name<input className="forge-input" style={{ marginTop: 4 }} value={acctName} onChange={(e) => setAcctName(e.target.value)} placeholder="e.g. HDFC Savings Reserve" required /></label>
          <label style={{ fontSize: 12, fontWeight: 700 }}>
            Kind
            <select className="forge-select" style={{ marginTop: 4 }} value={acctKind} onChange={(e) => setAcctKind(e.target.value as typeof acctKind)}>
              <option value="CURRENT">Current Bank Account</option>
              <option value="SAVINGS">Savings Bank Account</option>
              <option value="CASH_COUNTER">Cash Counter</option>
              <option value="PETTY_CASH">Petty Cash Float</option>
            </select>
          </label>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <label style={{ fontSize: 12, fontWeight: 700 }}>Bank Name<input className="forge-input" style={{ marginTop: 4 }} value={bankName} onChange={(e) => setBankName(e.target.value)} /></label>
            <label style={{ fontSize: 12, fontWeight: 700 }}>Masked Acct #<input className="forge-input" style={{ marginTop: 4 }} value={maskedNo} onChange={(e) => setMaskedNo(e.target.value)} placeholder="XXXX4321" /></label>
          </div>
          <label style={{ fontSize: 12, fontWeight: 700 }}>Merchant UPI VPA (Optional)<input className="forge-input" style={{ marginTop: 4 }} value={upiId} onChange={(e) => setUpiId(e.target.value)} placeholder="forgegym@hdfcbank" /></label>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 6 }}>
            <button type="button" className="forge-btn-secondary" onClick={() => setAcctOpen(false)}>Cancel</button>
            <button type="submit" className="forge-btn-primary" disabled={acctBusy}>{acctBusy ? 'Creating...' : 'Create Account'}</button>
          </div>
        </form>
      </Modal>

      <Modal open={trfOpen} title="Transfer Funds Between Accounts" onClose={() => setTrfOpen(false)}>
        <form onSubmit={handleTransfer} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <label style={{ fontSize: 12, fontWeight: 700 }}>
            From Account
            <select className="forge-select" style={{ marginTop: 4 }} value={fromId} onChange={(e) => setFromId(e.target.value)} required>
              {accountsRes?.accounts.map((a) => (
                <option key={a.id} value={a.id}>{a.name} ({formatMinorUnits(a.glBalance)})</option>
              ))}
            </select>
          </label>
          <label style={{ fontSize: 12, fontWeight: 700 }}>
            To Account
            <select className="forge-select" style={{ marginTop: 4 }} value={toId} onChange={(e) => setToId(e.target.value)} required>
              {accountsRes?.accounts.map((a) => (
                <option key={a.id} value={a.id}>{a.name} ({formatMinorUnits(a.glBalance)})</option>
              ))}
            </select>
          </label>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <label style={{ fontSize: 12, fontWeight: 700 }}>Amount (INR)<input className="forge-input" style={{ marginTop: 4 }} value={trfAmount} onChange={(e) => setTrfAmount(e.target.value)} placeholder="1000.00" required /></label>
            <label style={{ fontSize: 12, fontWeight: 700 }}>Date<input type="date" className="forge-input" style={{ marginTop: 4 }} value={trfDate} onChange={(e) => setTrfDate(e.target.value)} required /></label>
          </div>
          <label style={{ fontSize: 12, fontWeight: 700 }}>Reference / Notes<input className="forge-input" style={{ marginTop: 4 }} value={trfNotes} onChange={(e) => setTrfNotes(e.target.value)} placeholder="Cash deposit or sweep" /></label>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
            <button type="button" className="forge-btn-secondary" onClick={() => setTrfOpen(false)}>Cancel</button>
            <button type="submit" className="forge-btn-primary" disabled={trfBusy}>{trfBusy ? 'Transferring...' : 'Execute Internal Transfer'}</button>
          </div>
        </form>
      </Modal>

      <Modal open={finOpen} title="Finalize Bank Reconciliation" onClose={() => setFinOpen(false)}>
        <form onSubmit={handleFinalize} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <label style={{ fontSize: 12, fontWeight: 700 }}>Period Start<input type="date" className="forge-input" style={{ marginTop: 4 }} value={finStart} onChange={(e) => setFinStart(e.target.value)} required /></label>
            <label style={{ fontSize: 12, fontWeight: 700 }}>Period End<input type="date" className="forge-input" style={{ marginTop: 4 }} value={finEnd} onChange={(e) => setFinEnd(e.target.value)} required /></label>
          </div>
          <label style={{ fontSize: 12, fontWeight: 700 }}>Bank Statement Closing Balance (INR)<input className="forge-input" style={{ marginTop: 4 }} value={finStmtBalance} onChange={(e) => setFinStmtBalance(e.target.value)} placeholder="e.g. 5500.00" required /></label>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
            <button type="button" className="forge-btn-secondary" onClick={() => setFinOpen(false)}>Cancel</button>
            <button type="submit" className="forge-btn-primary" disabled={reconBusy}>{reconBusy ? 'Finalizing...' : 'Finalize Reconciliation'}</button>
          </div>
        </form>
      </Modal>
    </OwnerShell>
  );
}
