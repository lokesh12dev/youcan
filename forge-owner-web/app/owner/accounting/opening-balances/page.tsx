'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { AlertTriangle, Plus, Trash2 } from 'lucide-react';
import { AccountDto, accountingApi } from '@/lib/accounting-api';
import { ApiClientError } from '@/lib/api';
import { decimalToPaiseStr, formatMinorUnits } from '@/lib/money';
import { useOwnerApp } from '@/components/owner-provider';
import { AccountingSubNav } from '@/components/accounting/AccountingSubNav';
import { OwnerShell } from '@/components/shell/OwnerShell';
import { DeniedState, ErrorState, FormField, StatusBadge } from '@/components/ui/Primitives';

interface ObRow {
  key: string;
  accountId: string;
  debitInput: string;
  creditInput: string;
}

export default function OpeningBalancesPage() {
  const { authenticated, activeOrgId, activeLegalEntityId, hasPermission, pushToast } =
    useOwnerApp();
  const [accounts, setAccounts] = useState<AccountDto[]>([]);
  const [batchesData, setBatchesData] = useState<Awaited<ReturnType<typeof accountingApi.listOpeningBalances>> | null>(null);
  const [asOfDate, setAsOfDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [notes, setNotes] = useState('Go-live Opening Balances');
  const [autoOffset, setAutoOffset] = useState(true);
  const [acknowledgeOffset, setAcknowledgeOffset] = useState(false);
  const [offsetApprovalReason, setOffsetApprovalReason] = useState('');
  const [rows, setRows] = useState<ObRow[]>([
    { key: '1', accountId: '', debitInput: '', creditInput: '' },
    { key: '2', accountId: '', debitInput: '', creditInput: '' },
  ]);
  const [busy, setBusy] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    if (!authenticated || !activeOrgId) return;
    setErrorText(null);
    try {
      const [accts, ob] = await Promise.all([
        accountingApi.listAccounts(activeOrgId, { legalEntityId: activeLegalEntityId || undefined }),
        accountingApi.listOpeningBalances(activeOrgId, activeLegalEntityId || undefined),
      ]);
      setAccounts(
        accts.accounts.filter(
          (a) =>
            !a.isGroup &&
            a.isActive &&
            ['ASSET', 'LIABILITY', 'EQUITY'].includes(a.accountType),
        ),
      );
      setBatchesData(ob);
    } catch (err: unknown) {
      setErrorText(err instanceof ApiClientError ? err.message : 'Failed loading opening balances.');
    }
  }, [activeLegalEntityId, activeOrgId, authenticated]);

  useEffect(() => {
    if (authenticated && activeOrgId) loadData();
  }, [authenticated, activeOrgId, loadData]);

  async function handlePostOpening(e: React.FormEvent) {
    e.preventDefault();
    if (!activeOrgId || !activeLegalEntityId) return;
    setBusy(true);
    try {
      const lines = rows
        .filter((r) => r.accountId && (r.debitInput || r.creditInput))
        .map((r) => ({
          accountId: r.accountId,
          debitPaiseStr: r.debitInput ? decimalToPaiseStr(r.debitInput) : '0',
          creditPaiseStr: r.creditInput ? decimalToPaiseStr(r.creditInput) : '0',
        }));
      const res = await accountingApi.postOpeningBalances(activeOrgId, {
        legalEntityId: activeLegalEntityId,
        asOfDate,
        notes: notes.trim() || undefined,
        autoBalanceWithOffset: autoOffset,
        acknowledgeUnbalancedOffset: autoOffset ? acknowledgeOffset : undefined,
        offsetApprovalReason:
          autoOffset && acknowledgeOffset && offsetApprovalReason.trim()
            ? offsetApprovalReason.trim()
            : undefined,
        postImmediately: true,
        lines,
      });
      pushToast(
        `Posted opening balance voucher ${res.postedJournal?.voucherNumber ?? ''}.`,
        'success',
      );
      await loadData();
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : 'Posting failed.', 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <OwnerShell title="Opening Balances Migration" breadcrumbLabel="Opening Balances">
      <AccountingSubNav />
      {!hasPermission('ACCOUNTING_READ') ? (
        <DeniedState title="Restricted" description="Requires ACCOUNTING_READ." />
      ) : errorText ? (
        <ErrorState message={errorText} onRetry={loadData} />
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {batchesData?.hasResidualOpeningOffsetWarning ? (
            <div className="forge-card" style={{ padding: 14, borderColor: 'var(--forge-warning)', display: 'flex', gap: 10, alignItems: 'center' }}>
              <AlertTriangle size={18} color="var(--forge-warning)" />
              <div style={{ fontSize: 13 }}>
                <strong>3900 Opening Balance Offset Residual:</strong>{' '}
                <span className="tabular-nums">{formatMinorUnits(batchesData.openingOffsetBalance)}</span> remains in account 3900. Allocate Capital (3010) and Retained Earnings (3100) to bring 3900 to ₹0.00.
              </div>
            </div>
          ) : null}

          {hasPermission('OPENING_BALANCE_POST') ? (
            <form onSubmit={handlePostOpening} className="forge-card" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 14 }}>
              <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>Enter Go-Live Balance Sheet Balances</h3>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
                <FormField label="As Of Date">
                  <input type="date" className="forge-input" value={asOfDate} onChange={(e) => setAsOfDate(e.target.value)} required />
                </FormField>
                <FormField label="Migration Notes">
                  <input className="forge-input" value={notes} onChange={(e) => setNotes(e.target.value)} />
                </FormField>
              </div>

              {rows.map((r, idx) => (
                <div key={r.key} style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr auto', gap: 8, alignItems: 'center' }}>
                  <select
                    className="forge-input"
                    value={r.accountId}
                    onChange={(e) => setRows((p) => p.map((x, i) => (i === idx ? { ...x, accountId: e.target.value } : x)))}
                    required={Boolean(r.debitInput || r.creditInput || idx === 0)}
                  >
                    <option value="">Select Balance Sheet Account...</option>
                    {accounts.map((a) => (
                      <option key={a.id} value={a.id}>{a.code} — {a.name}</option>
                    ))}
                  </select>
                  <input
                    className="forge-input tabular-nums"
                    placeholder="Debit ₹"
                    value={r.debitInput}
                    onChange={(e) => setRows((p) => p.map((x, i) => (i === idx ? { ...x, debitInput: e.target.value, creditInput: '' } : x)))}
                  />
                  <input
                    className="forge-input tabular-nums"
                    placeholder="Credit ₹"
                    value={r.creditInput}
                    onChange={(e) => setRows((p) => p.map((x, i) => (i === idx ? { ...x, creditInput: e.target.value, debitInput: '' } : x)))}
                  />
                  {rows.length > 1 ? (
                    <button type="button" className="forge-btn-secondary" style={{ padding: 8 }} onClick={() => setRows((p) => p.filter((_, i) => i !== idx))}>
                      <Trash2 size={13} />
                    </button>
                  ) : null}
                </div>
              ))}

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
                  <button
                    type="button"
                    className="forge-btn-secondary"
                    style={{ fontSize: 12 }}
                    onClick={() => setRows((p) => [...p, { key: String(Date.now()), accountId: '', debitInput: '', creditInput: '' }])}
                  >
                    <Plus size={13} /> Add Account
                  </button>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12 }}>
                    <input type="checkbox" checked={autoOffset} onChange={(e) => setAutoOffset(e.target.checked)} />
                    Auto-balance residual with 3900 Opening Balance Offset (Suspense)
                  </label>
                </div>

                {autoOffset ? (
                  <div style={{ width: '100%', padding: 12, borderRadius: 12, border: '1px solid var(--forge-warning)', display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, fontWeight: 700 }}>
                      <input
                        type="checkbox"
                        checked={acknowledgeOffset}
                        onChange={(e) => setAcknowledgeOffset(e.target.checked)}
                      />
                      I acknowledge any unbalanced residual is temporary migration suspense (3900) and NOT genuine owner equity
                    </label>
                    <input
                      className="forge-input"
                      value={offsetApprovalReason}
                      onChange={(e) => setOffsetApprovalReason(e.target.value)}
                      placeholder="Migration reconciliation reason (min 10 chars if unbalanced)..."
                    />
                  </div>
                ) : null}

                <button type="submit" disabled={busy} className="forge-btn-primary">
                  {busy ? 'Posting...' : 'Post Opening Balances'}
                </button>
              </div>
            </form>
          ) : null}

          <div className="forge-card" style={{ padding: 20 }}>
            <h3 style={{ margin: '0 0 12px', fontSize: 15, fontWeight: 800 }}>Posted Opening Balance Batches</h3>
            {batchesData?.batches.length ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {batchesData.batches.map((b) => (
                  <div key={b.id} style={{ padding: 12, borderRadius: 10, backgroundColor: 'var(--forge-surface-muted)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                    <div>
                      <div style={{ fontWeight: 800, fontSize: 13 }}>
                        As Of {b.asOfDate} • {b.journalEntry?.voucherNumber ?? 'DRAFT'}
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--forge-ink-muted)' }}>{b.notes ?? 'Opening balance migration'}</div>
                    </div>
                    <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                      <strong className="tabular-nums">{formatMinorUnits(b.totalDebit)}</strong>
                      <StatusBadge status={b.status === 'POSTED' ? 'ACTIVE' : 'SETUP'} label={b.status} />
                      {b.journalEntry ? (
                        <Link href={`/owner/accounting/journals/${b.journalEntry.id}`} className="forge-btn-secondary" style={{ textDecoration: 'none', fontSize: 11 }}>
                          View Voucher
                        </Link>
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div style={{ fontSize: 13, color: 'var(--forge-ink-muted)' }}>No opening balance batches posted yet.</div>
            )}
          </div>
        </div>
      )}
    </OwnerShell>
  );
}
