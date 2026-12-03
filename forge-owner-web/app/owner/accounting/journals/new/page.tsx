'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { CheckCircle2, Plus, Trash2 } from 'lucide-react';
import { AccountDto, accountingApi } from '@/lib/accounting-api';
import { ApiClientError } from '@/lib/api';
import { decimalToPaiseStr, formatDecimalWithCommas } from '@/lib/money';
import { useOwnerApp } from '@/components/owner-provider';
import { AccountingSubNav } from '@/components/accounting/AccountingSubNav';
import { OwnerShell } from '@/components/shell/OwnerShell';
import { DeniedState, FormField } from '@/components/ui/Primitives';

interface DraftLineRow {
  key: string;
  accountId: string;
  branchId: string;
  description: string;
  debitInput: string;
  creditInput: string;
}

export default function NewJournalPage() {
  const router = useRouter();
  const {
    authenticated,
    activeOrgId,
    activeWorkspace,
    activeLegalEntityId,
    hasPermission,
    pushToast,
  } = useOwnerApp();

  const [accounts, setAccounts] = useState<AccountDto[]>([]);
  const [postingDate, setPostingDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [entryType, setEntryType] = useState<'STANDARD' | 'ADJUSTMENT'>('STANDARD');
  const [description, setDescription] = useState('');
  const [referenceNumber, setReferenceNumber] = useState('');
  const [lines, setLines] = useState<DraftLineRow[]>([
    { key: '1', accountId: '', branchId: '', description: '', debitInput: '', creditInput: '' },
    { key: '2', accountId: '', branchId: '', description: '', debitInput: '', creditInput: '' },
  ]);
  const [busy, setBusy] = useState(false);

  const loadAccounts = useCallback(async () => {
    if (!authenticated || !activeOrgId) return;
    const res = await accountingApi.listAccounts(activeOrgId, {
      legalEntityId: activeLegalEntityId || undefined,
    });
    const postable = res.accounts.filter((a) => !a.isGroup && a.allowManualPosting && a.isActive);
    setAccounts(postable);
  }, [activeLegalEntityId, activeOrgId, authenticated]);

  useEffect(() => {
    if (authenticated && activeOrgId) loadAccounts();
  }, [authenticated, activeOrgId, loadAccounts]);

  let totalDebit = 0n;
  let totalCredit = 0n;
  let parseError = '';
  for (const l of lines) {
    try {
      totalDebit += BigInt(l.debitInput ? decimalToPaiseStr(l.debitInput) : '0');
      totalCredit += BigInt(l.creditInput ? decimalToPaiseStr(l.creditInput) : '0');
    } catch {
      parseError = 'Invalid decimal number (max 2 decimal places).';
    }
  }
  const balanced = !parseError && totalDebit > 0n && totalDebit === totalCredit;
  const formatBig = (p: bigint) => {
    const whole = p / 100n;
    const frac = ((p < 0n ? -p : p) % 100n).toString().padStart(2, '0');
    return p <= BigInt(Number.MAX_SAFE_INTEGER)
      ? formatDecimalWithCommas(`${whole}.${frac}`)
      : `${whole}.${frac}`;
  };

  function updateLine(idx: number, patch: Partial<DraftLineRow>) {
    setLines((prev) => prev.map((r, i) => (i === idx ? { ...r, ...patch } : r)));
  }

  async function handleSubmit(e: React.FormEvent, goToPreview: boolean) {
    e.preventDefault();
    if (!activeOrgId || !activeLegalEntityId || !balanced) return;
    setBusy(true);
    try {
      const payloadLines = lines.map((l) => ({
        accountId: l.accountId,
        branchId: l.branchId || undefined,
        description: l.description.trim() || undefined,
        debitPaiseStr: l.debitInput ? decimalToPaiseStr(l.debitInput) : '0',
        creditPaiseStr: l.creditInput ? decimalToPaiseStr(l.creditInput) : '0',
      }));
      const created = await accountingApi.createJournal(activeOrgId, {
        legalEntityId: activeLegalEntityId,
        entryType,
        postingDate,
        description: description.trim(),
        referenceNumber: referenceNumber.trim() || undefined,
        lines: payloadLines,
      });
      pushToast(`Journal ${created.draftNumber} saved cleanly.`, 'success');
      router.push(
        goToPreview
          ? `/owner/accounting/journals/${created.id}/preview`
          : `/owner/accounting/journals/${created.id}`,
      );
    } catch (err: unknown) {
      pushToast(
        err instanceof ApiClientError ? err.message : 'Failed creating draft journal.',
        'error',
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <OwnerShell title="New Double-Entry Journal" breadcrumbLabel="New Journal">
      <AccountingSubNav />
      {!hasPermission('JOURNAL_CREATE') ? (
        <DeniedState title="Restricted" description="Requires JOURNAL_CREATE permission." />
      ) : (
        <form onSubmit={(e) => handleSubmit(e, true)} className="forge-card" style={{ padding: 24, display: 'flex', flexDirection: 'column', gap: 18 }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 14 }}>
            <FormField label="Posting Date">
              <input
                type="date"
                className="forge-input"
                value={postingDate}
                onChange={(e) => setPostingDate(e.target.value)}
                required
              />
            </FormField>
            <FormField label="Entry Type">
              <select
                className="forge-input"
                value={entryType}
                onChange={(e) => setEntryType(e.target.value as 'STANDARD' | 'ADJUSTMENT')}
              >
                <option value="STANDARD">STANDARD</option>
                <option value="ADJUSTMENT">ADJUSTMENT</option>
              </select>
            </FormField>
            <FormField label="Reference (optional)">
              <input
                className="forge-input"
                value={referenceNumber}
                onChange={(e) => setReferenceNumber(e.target.value)}
                placeholder="UTR / Inv / Memo #"
              />
            </FormField>
          </div>

          <FormField label="Journal Narration / Description">
            <input
              className="forge-input"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="e.g., Monthly branch electricity accrual"
              required
            />
          </FormField>

          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 680 }}>
              <thead>
                <tr style={{ textAlign: 'left', fontSize: 11, color: 'var(--forge-ink-muted)', borderBottom: '1px solid var(--forge-border)' }}>
                  <th style={{ padding: '8px 6px' }}>Ledger Account</th>
                  <th style={{ padding: '8px 6px' }}>Branch</th>
                  <th style={{ padding: '8px 6px' }}>Line Memo</th>
                  <th style={{ padding: '8px 6px', width: 130 }}>Debit (₹)</th>
                  <th style={{ padding: '8px 6px', width: 130 }}>Credit (₹)</th>
                  <th style={{ padding: '8px 6px', width: 44 }}></th>
                </tr>
              </thead>
              <tbody>
                {lines.map((line, idx) => (
                  <tr key={line.key} style={{ borderBottom: '1px solid var(--forge-border)' }}>
                    <td style={{ padding: '8px 6px' }}>
                      <select
                        className="forge-input"
                        value={line.accountId}
                        onChange={(e) => updateLine(idx, { accountId: e.target.value })}
                        required
                      >
                        <option value="">Select Account...</option>
                        {accounts.map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.code} — {a.name}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td style={{ padding: '8px 6px' }}>
                      <select
                        className="forge-input"
                        value={line.branchId}
                        onChange={(e) => updateLine(idx, { branchId: e.target.value })}
                      >
                        <option value="">Entity-Wide</option>
                        {(activeWorkspace?.branches ?? [])
                          .filter((b) => b.legalEntityId === activeLegalEntityId)
                          .map((b) => (
                            <option key={b.id} value={b.id}>
                              {b.code} — {b.name}
                            </option>
                          ))}
                      </select>
                    </td>
                    <td style={{ padding: '8px 6px' }}>
                      <input
                        className="forge-input"
                        value={line.description}
                        onChange={(e) => updateLine(idx, { description: e.target.value })}
                        placeholder="Line detail..."
                      />
                    </td>
                    <td style={{ padding: '8px 6px' }}>
                      <input
                        className="forge-input tabular-nums"
                        value={line.debitInput}
                        onChange={(e) => updateLine(idx, { debitInput: e.target.value, creditInput: '' })}
                        placeholder="0.00"
                      />
                    </td>
                    <td style={{ padding: '8px 6px' }}>
                      <input
                        className="forge-input tabular-nums"
                        value={line.creditInput}
                        onChange={(e) => updateLine(idx, { creditInput: e.target.value, debitInput: '' })}
                        placeholder="0.00"
                      />
                    </td>
                    <td style={{ padding: '8px 6px' }}>
                      {lines.length > 2 ? (
                        <button
                          type="button"
                          className="forge-btn-secondary"
                          style={{ padding: 6 }}
                          onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))}
                        >
                          <Trash2 size={13} />
                        </button>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
            <button
              type="button"
              className="forge-btn-secondary"
              style={{ fontSize: 12 }}
              onClick={() =>
                setLines((prev) => [
                  ...prev,
                  { key: String(Date.now()), accountId: '', branchId: '', description: '', debitInput: '', creditInput: '' },
                ])
              }
            >
              <Plus size={14} /> Add Line
            </button>

            <div style={{ display: 'flex', alignItems: 'center', gap: 18, fontSize: 13 }}>
              <span>
                Total Debit: <strong className="tabular-nums">₹{formatBig(totalDebit)}</strong>
              </span>
              <span>
                Total Credit: <strong className="tabular-nums">₹{formatBig(totalCredit)}</strong>
              </span>
              <span
                style={{
                  fontWeight: 800,
                  color: balanced ? 'var(--forge-success)' : 'var(--forge-danger)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 5,
                }}
              >
                {balanced ? (
                  <>
                    <CheckCircle2 size={15} /> Balanced
                  </>
                ) : (
                  parseError || `Diff: ₹${formatBig(totalDebit > totalCredit ? totalDebit - totalCredit : totalCredit - totalDebit)}`
                )}
              </span>
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
            <button
              type="button"
              disabled={!balanced || busy}
              className="forge-btn-secondary"
              onClick={(e) => handleSubmit(e, false)}
            >
              Save Draft
            </button>
            <button type="submit" disabled={!balanced || busy} className="forge-btn-primary">
              {busy ? 'Saving...' : 'Save & Validate Preview'}
            </button>
          </div>
        </form>
      )}
    </OwnerShell>
  );
}
