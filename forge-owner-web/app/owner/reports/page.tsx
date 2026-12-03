'use client';

import React from 'react';
import Link from 'next/link';
import { ArrowRight, BarChart3, Download } from 'lucide-react';
import { accountingApi } from '@/lib/accounting-api';
import { ApiClientError } from '@/lib/api';
import { useOwnerApp } from '@/components/owner-provider';
import { OwnerShell } from '@/components/shell/OwnerShell';
import { DeniedState, StatusBadge } from '@/components/ui/Primitives';

const LIVE_REPORTS = [
  {
    key: 'profit-and-loss',
    href: '/owner/accounting/profit-loss',
    title: 'Profit & Loss (Income Statement)',
    desc: 'Accrual Revenue, COGS, Gross Profit, Operating EBITDA, Depreciation, Interest & Net Profit with Branch filter and prior-period comparison.',
    perm: 'REPORTS_READ',
  },
  {
    key: 'balance-sheet',
    href: '/owner/accounting/balance-sheet',
    title: 'Balance Sheet',
    desc: 'Assets (net of contra accumulated depreciation), Liabilities incl. Unearned Revenue, Owner Equity & Unclosed Current Earnings proof.',
    perm: 'ACCOUNTING_READ',
  },
  {
    key: 'cash-flow',
    href: '/owner/accounting/cash-flow',
    title: 'Cash Flow Statement',
    desc: 'Operating, Investing & Financing cash movements excluding intra-cash transfers and explicitly warning on unclassified cash lines.',
    perm: 'ACCOUNTING_READ',
  },
  {
    key: 'trial-balance',
    href: '/owner/accounting/trial-balance',
    title: 'Trial Balance',
    desc: 'Opening, Period Debit/Credit, and Closing balances across every ledger account with exact ₹0.00 variance verification.',
    perm: 'ACCOUNTING_READ',
  },
  {
    key: 'general-ledger',
    href: '/owner/accounting/general-ledger',
    title: 'General Ledger',
    desc: 'Chronological per-account transaction ledger with opening balance and deterministic BigInt running balance.',
    perm: 'ACCOUNTING_READ',
  },
  {
    key: 'owner-equity',
    href: '/owner/accounting/owner-equity',
    title: "Statement of Owner's Equity",
    desc: 'Reconciles Opening Equity + Contributions - Drawings + Net Profit to closing Balance Sheet equity.',
    perm: 'ACCOUNTING_READ',
  },
];

export default function ReportsHubPage() {
  const { activeOrgId, activeLegalEntityId, hasPermission, pushToast } = useOwnerApp();

  async function handleExport(reportKey: string) {
    if (!activeOrgId) return;
    if (reportKey === 'general-ledger') {
      pushToast('Select an account inside General Ledger before exporting CSV.', 'info');
      return;
    }
    try {
      await accountingApi.exportCsv(activeOrgId, reportKey, {
        legalEntityId: activeLegalEntityId || undefined,
      });
      pushToast(`Downloaded ${reportKey}.csv cleanly.`, 'success');
    } catch (err: unknown) {
      pushToast(
        err instanceof ApiClientError ? err.message : 'Export failed.',
        'error',
      );
    }
  }

  return (
    <OwnerShell title="Financial & Operational Reports" breadcrumbLabel="Reports">
      {!hasPermission('REPORTS_READ') ? (
        <DeniedState
          title="Reports Restricted"
          description="Your assigned role does not include REPORTS_READ permissions."
        />
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          <div className="forge-card" style={{ padding: 20 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <BarChart3 size={20} />
              <div>
                <div style={{ fontSize: 16, fontWeight: 800 }}>
                  Phase 2 Audited Double-Entry Financial Statements
                </div>
                <div style={{ fontSize: 12, color: 'var(--forge-ink-muted)' }}>
                  Every number below queries posted PostgreSQL journal lines cleanly via lossless minor-unit BigInt aggregation.
                </div>
              </div>
            </div>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))',
              gap: 14,
            }}
          >
            {LIVE_REPORTS.map((r) => {
              const allowed = hasPermission(r.perm);
              return (
                <div
                  key={r.key}
                  className="forge-card"
                  style={{
                    padding: 20,
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    gap: 14,
                  }}
                >
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                      <StatusBadge status={allowed ? 'ACTIVE' : 'PLANNED'} label={allowed ? 'LIVE • P2' : 'RESTRICTED'} />
                    </div>
                    <h3 style={{ margin: '0 0 6px', fontSize: 15, fontWeight: 800 }}>{r.title}</h3>
                    <p style={{ margin: 0, fontSize: 12, color: 'var(--forge-ink-muted)', lineHeight: 1.5 }}>
                      {r.desc}
                    </p>
                  </div>

                  {allowed ? (
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      <Link
                        href={r.href}
                        className="forge-btn-primary"
                        style={{ textDecoration: 'none', fontSize: 12 }}
                      >
                        Open Statement <ArrowRight size={13} />
                      </Link>
                      {hasPermission('REPORT_EXPORT') && r.key !== 'general-ledger' ? (
                        <button
                          type="button"
                          className="forge-btn-secondary"
                          style={{ fontSize: 12 }}
                          onClick={() => handleExport(r.key)}
                        >
                          <Download size={13} /> CSV
                        </button>
                      ) : null}
                    </div>
                  ) : (
                    <div style={{ fontSize: 12, color: 'var(--forge-ink-muted)' }}>
                      Restricted by role scope (requires {r.perm}).
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </OwnerShell>
  );
}
