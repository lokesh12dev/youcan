'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { ArrowLeft, CheckCircle2, Lock, RotateCcw, Send } from 'lucide-react';
import { accountingApi, JournalEntryDto } from '@/lib/accounting-api';
import { ApiClientError } from '@/lib/api';
import { formatMinorUnits } from '@/lib/money';
import { useOwnerApp } from '@/components/owner-provider';
import { AccountingSubNav } from '@/components/accounting/AccountingSubNav';
import { OwnerShell } from '@/components/shell/OwnerShell';
import { Modal } from '@/components/ui/Overlays';
import { DeniedState, ErrorState, FormField, StatusBadge } from '@/components/ui/Primitives';

export default function JournalDetailPage() {
  const params = useParams<{ journalId: string }>();
  const router = useRouter();
  const { authenticated, activeOrgId, hasPermission, pushToast } = useOwnerApp();

  const [journal, setJournal] = useState<JournalEntryDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);

  const [reverseOpen, setReverseOpen] = useState(false);
  const [reversalDate, setReversalDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [reversalReason, setReversalReason] = useState('');

  const loadJournal = useCallback(async () => {
    if (!authenticated || !activeOrgId || !params.journalId) return;
    setLoading(true);
    setErrorText(null);
    try {
      const res = await accountingApi.getJournal(activeOrgId, params.journalId);
      setJournal(res);
    } catch (err: unknown) {
      setErrorText(err instanceof ApiClientError ? err.message : 'Failed loading journal.');
    } finally {
      setLoading(false);
    }
  }, [activeOrgId, authenticated, params.journalId]);

  useEffect(() => {
    if (authenticated && activeOrgId) loadJournal();
  }, [authenticated, activeOrgId, loadJournal]);

  async function runAction(fn: () => Promise<JournalEntryDto>, msg: string) {
    setBusy(true);
    try {
      const updated = await fn();
      setJournal(updated);
      pushToast(msg, 'success');
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : 'Action failed.', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function handleReverse(e: React.FormEvent) {
    e.preventDefault();
    if (!journal || !activeOrgId) return;
    setBusy(true);
    try {
      const res = await accountingApi.reverseJournal(
        activeOrgId,
        journal.id,
        reversalDate,
        reversalReason.trim(),
      );
      setReverseOpen(false);
      pushToast(`Posted reversal ${res.reversalJournal.voucherNumber}.`, 'success');
      router.push(`/owner/accounting/journals/${res.reversalJournal.id}`);
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : 'Reversal failed.', 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <OwnerShell
      title={journal ? journal.voucherNumber ?? journal.draftNumber : 'Journal Voucher'}
      breadcrumbLabel="Journal Detail"
    >
      <AccountingSubNav
        rightSlot={
          <Link href="/owner/accounting/journals" className="forge-btn-secondary" style={{ textDecoration: 'none', fontSize: 12 }}>
            <ArrowLeft size={13} /> All Journals
          </Link>
        }
      />

      {!hasPermission('ACCOUNTING_READ') ? (
        <DeniedState title="Restricted" description="Requires ACCOUNTING_READ." />
      ) : loading ? (
        <div className="forge-card" style={{ padding: 24 }}>Loading voucher...</div>
      ) : errorText ? (
        <ErrorState message={errorText} onRetry={loadJournal} />
      ) : journal ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="forge-card" style={{ padding: 20 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <h2 style={{ margin: 0, fontSize: 18, fontWeight: 900 }}>
                    {journal.voucherNumber ?? journal.draftNumber}
                  </h2>
                  <StatusBadge
                    status={journal.status === 'POSTED' ? 'ACTIVE' : journal.status === 'REJECTED' ? 'DENIED' : 'SETUP'}
                    label={journal.status}
                  />
                  {journal.isDemoData ? <StatusBadge status="MOCK_READY" label="DEMO" /> : null}
                </div>
                <div style={{ fontSize: 13, color: 'var(--forge-ink-muted)', marginTop: 6 }}>
                  {journal.description}
                </div>
                <div style={{ fontSize: 12, color: 'var(--forge-ink-muted)', marginTop: 4 }}>
                  Posting Date: <strong>{journal.postingDate}</strong> • Type: {journal.entryType} • Period: {journal.fiscalPeriod?.name ?? '—'} ({journal.fiscalPeriod?.status ?? '—'})
                </div>
              </div>

              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {journal.status === 'DRAFT' && hasPermission('JOURNAL_CREATE') ? (
                  <button
                    type="button"
                    disabled={busy}
                    className="forge-btn-secondary"
                    style={{ fontSize: 12 }}
                    onClick={() => runAction(() => accountingApi.submitReview(activeOrgId, journal.id), 'Submitted for review.')}
                  >
                    <Send size={13} /> Submit Review
                  </button>
                ) : null}
                {(journal.status === 'REVIEW' || journal.status === 'DRAFT') && hasPermission('JOURNAL_APPROVE') ? (
                  <button
                    type="button"
                    disabled={busy}
                    className="forge-btn-secondary"
                    style={{ fontSize: 12 }}
                    onClick={() => runAction(() => accountingApi.approveJournal(activeOrgId, journal.id), 'Journal approved.')}
                  >
                    <CheckCircle2 size={13} /> Approve
                  </button>
                ) : null}
                {journal.status !== 'POSTED' && journal.status !== 'REJECTED' && hasPermission('JOURNAL_POST') ? (
                  <button
                    type="button"
                    disabled={busy}
                    className="forge-btn-primary"
                    style={{ fontSize: 12 }}
                    onClick={() => runAction(() => accountingApi.postJournal(activeOrgId, journal.id), 'Journal posted to immutable ledger.')}
                  >
                    Post to Ledger
                  </button>
                ) : null}
                {journal.status === 'POSTED' && !journal.reversedBy && hasPermission('JOURNAL_REVERSE') ? (
                  <button
                    type="button"
                    disabled={busy}
                    className="forge-btn-secondary"
                    style={{ fontSize: 12 }}
                    onClick={() => setReverseOpen(true)}
                  >
                    <RotateCcw size={13} /> Reverse Entry
                  </button>
                ) : null}
              </div>
            </div>

            {journal.status === 'POSTED' ? (
              <div style={{ marginTop: 14, padding: '10px 12px', borderRadius: 10, backgroundColor: 'var(--forge-surface-muted)', fontSize: 12, display: 'flex', alignItems: 'center', gap: 8 }}>
                <Lock size={14} />
                <span>
                  Posted journal vouchers are cryptographically and database-level immutable in PostgreSQL. Corrections require a compensating Reversal Journal.
                </span>
              </div>
            ) : null}

            {journal.reversedBy ? (
              <div style={{ marginTop: 10, fontSize: 12, fontWeight: 700 }}>
                Reversed by:{' '}
                <Link
                  href={`/owner/accounting/journals/${journal.reversedBy.reversalJournalId}`}
                  style={{ color: 'inherit' }}
                >
                  View Compensating Reversal Journal ({journal.reversedBy.reason})
                </Link>
              </div>
            ) : null}

            {journal.reversesEntry ? (
              <div style={{ marginTop: 10, fontSize: 12, fontWeight: 700 }}>
                Compensates Original Journal:{' '}
                <Link
                  href={`/owner/accounting/journals/${journal.reversesEntry.originalJournalId}`}
                  style={{ color: 'inherit' }}
                >
                  View Original Entry ({journal.reversesEntry.reason})
                </Link>
              </div>
            ) : null}
          </div>

          <div className="forge-card" style={{ padding: 20, overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 620 }}>
              <thead>
                <tr style={{ textAlign: 'left', fontSize: 11, color: 'var(--forge-ink-muted)', borderBottom: '1px solid var(--forge-border)' }}>
                  <th style={{ padding: '8px 6px' }}>#</th>
                  <th style={{ padding: '8px 6px' }}>Account</th>
                  <th style={{ padding: '8px 6px' }}>Branch</th>
                  <th style={{ padding: '8px 6px' }}>Memo</th>
                  <th style={{ padding: '8px 6px', textAlign: 'right' }}>Debit</th>
                  <th style={{ padding: '8px 6px', textAlign: 'right' }}>Credit</th>
                </tr>
              </thead>
              <tbody>
                {journal.lines.map((l) => (
                  <tr key={l.id} style={{ borderBottom: '1px solid var(--forge-border)' }}>
                    <td style={{ padding: '10px 6px', fontSize: 12 }}>{l.lineOrder}</td>
                    <td style={{ padding: '10px 6px', fontSize: 13, fontWeight: 700 }}>
                      {l.account ? `${l.account.code} — ${l.account.name}` : l.accountId}
                    </td>
                    <td style={{ padding: '10px 6px', fontSize: 12 }}>{l.branch?.name ?? 'Entity'}</td>
                    <td style={{ padding: '10px 6px', fontSize: 12, color: 'var(--forge-ink-muted)' }}>{l.description ?? '—'}</td>
                    <td className="tabular-nums" style={{ padding: '10px 6px', textAlign: 'right', fontWeight: 700 }}>
                      {l.debit.amountPaiseStr !== '0' ? formatMinorUnits(l.debit) : '—'}
                    </td>
                    <td className="tabular-nums" style={{ padding: '10px 6px', textAlign: 'right', fontWeight: 700 }}>
                      {l.credit.amountPaiseStr !== '0' ? formatMinorUnits(l.credit) : '—'}
                    </td>
                  </tr>
                ))}
                <tr style={{ fontWeight: 900, backgroundColor: 'var(--forge-surface-muted)' }}>
                  <td colSpan={4} style={{ padding: '10px 6px' }}>Totals (Debits === Credits)</td>
                  <td className="tabular-nums" style={{ padding: '10px 6px', textAlign: 'right' }}>{formatMinorUnits(journal.totalDebit)}</td>
                  <td className="tabular-nums" style={{ padding: '10px 6px', textAlign: 'right' }}>{formatMinorUnits(journal.totalCredit)}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      <Modal open={reverseOpen} onClose={() => setReverseOpen(false)} title="Post Compensating Reversal Journal">
        <form onSubmit={handleReverse} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <FormField label="Reversal Posting Date">
            <input
              type="date"
              className="forge-input"
              value={reversalDate}
              onChange={(e) => setReversalDate(e.target.value)}
              required
            />
          </FormField>
          <FormField label="Audit Reason (min 5 characters)">
            <textarea
              className="forge-input"
              rows={3}
              value={reversalReason}
              onChange={(e) => setReversalReason(e.target.value)}
              placeholder="Explain why original entry is being reversed..."
              required
            />
          </FormField>
          <button type="submit" disabled={busy || reversalReason.trim().length < 5} className="forge-btn-primary">
            {busy ? 'Reversing...' : 'Confirm & Post Reversal'}
          </button>
        </form>
      </Modal>
    </OwnerShell>
  );
}
