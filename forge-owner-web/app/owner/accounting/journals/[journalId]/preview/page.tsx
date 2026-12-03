'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import { accountingApi } from '@/lib/accounting-api';
import { ApiClientError } from '@/lib/api';
import { formatMinorUnits } from '@/lib/money';
import { useOwnerApp } from '@/components/owner-provider';
import { AccountingSubNav } from '@/components/accounting/AccountingSubNav';
import { OwnerShell } from '@/components/shell/OwnerShell';
import { DeniedState, ErrorState } from '@/components/ui/Primitives';

export default function JournalPreviewPage() {
  const params = useParams<{ journalId: string }>();
  const router = useRouter();
  const { authenticated, activeOrgId, hasPermission, pushToast } = useOwnerApp();
  const [data, setData] = useState<Awaited<ReturnType<typeof accountingApi.previewJournal>> | null>(null);
  const [errorText, setErrorText] = useState<string | null>(null);

  const loadPreview = useCallback(async () => {
    if (!authenticated || !activeOrgId || !params.journalId) return;
    try {
      const res = await accountingApi.previewJournal(activeOrgId, params.journalId);
      setData(res);
    } catch (err: unknown) {
      setErrorText(err instanceof ApiClientError ? err.message : 'Preview failed.');
    }
  }, [activeOrgId, authenticated, params.journalId]);

  useEffect(() => {
    if (authenticated && activeOrgId) loadPreview();
  }, [authenticated, activeOrgId, loadPreview]);

  async function handleApproveAndPost() {
    if (!data || !activeOrgId) return;
    try {
      if (data.journal.status === 'DRAFT' || data.journal.status === 'REVIEW') {
        if (hasPermission('JOURNAL_APPROVE')) {
          await accountingApi.approveJournal(activeOrgId, data.journal.id);
        }
      }
      await accountingApi.postJournal(activeOrgId, data.journal.id);
      pushToast('Journal verified & posted to PostgreSQL ledger.', 'success');
      router.push(`/owner/accounting/journals/${data.journal.id}`);
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : 'Could not post yet (check approval requirement).', 'error');
    }
  }

  return (
    <OwnerShell title="Journal Pre-Post Validation Preview" breadcrumbLabel="Preview">
      <AccountingSubNav />
      {!hasPermission('ACCOUNTING_READ') ? (
        <DeniedState title="Restricted" description="Requires ACCOUNTING_READ." />
      ) : errorText ? (
        <ErrorState message={errorText} onRetry={loadPreview} />
      ) : data ? (
        <div className="forge-card" style={{ padding: 24, display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
            <div>
              <h2 style={{ margin: 0, fontSize: 18, fontWeight: 900 }}>{data.journal.draftNumber}</h2>
              <div style={{ fontSize: 13, color: 'var(--forge-ink-muted)' }}>{data.journal.description} • {data.journal.postingDate}</div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 800, color: data.validation.readyToPost ? 'var(--forge-success)' : 'var(--forge-warning)' }}>
              {data.validation.readyToPost ? <CheckCircle2 size={18} /> : <AlertTriangle size={18} />}
              <span>{data.validation.readyToPost ? 'Ready to Post' : 'Action / Approval Needed'}</span>
            </div>
          </div>

          {data.validation.blockers.length > 0 ? (
            <ul style={{ margin: 0, paddingLeft: 18, color: 'var(--forge-danger)', fontSize: 13 }}>
              {data.validation.blockers.map((b) => <li key={b}>{b}</li>)}
            </ul>
          ) : null}

          <div style={{ fontSize: 13 }}>
            Lines: <strong>{data.validation.lineCount}</strong> • Period Status: <strong>{data.validation.periodStatus}</strong> • Variance: <strong className="tabular-nums">{formatMinorUnits(data.validation.variance)}</strong>
          </div>

          <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
            <Link href={`/owner/accounting/journals/${data.journal.id}`} className="forge-btn-secondary" style={{ textDecoration: 'none' }}>
              Open Full Detail
            </Link>
            {data.validation.readyToPost && hasPermission('JOURNAL_POST') ? (
              <button type="button" className="forge-btn-primary" onClick={handleApproveAndPost}>
                Confirm & Post Journal
              </button>
            ) : null}
          </div>
        </div>
      ) : (
        <div className="forge-card" style={{ padding: 24 }}>Running pre-post checks...</div>
      )}
    </OwnerShell>
  );
}
