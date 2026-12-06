'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useOwnerApp } from '@/components/owner-provider';

const ACCOUNTING_LINKS = [
  { href: '/owner/accounting', label: 'Overview', exact: true },
  { href: '/owner/accounting/accounts', label: 'Chart of Accounts' },
  { href: '/owner/accounting/journals', label: 'Journals' },
  { href: '/owner/accounting/general-ledger', label: 'General Ledger' },
  { href: '/owner/accounting/trial-balance', label: 'Trial Balance' },
  { href: '/owner/accounting/profit-loss', label: 'Profit & Loss' },
  { href: '/owner/accounting/balance-sheet', label: 'Balance Sheet' },
  { href: '/owner/accounting/cash-flow', label: 'Cash Flow' },
  { href: '/owner/accounting/owner-equity', label: 'Owner Equity' },
  { href: '/owner/accounting/opening-balances', label: 'Opening Balances' },
  { href: '/owner/accounting/fiscal-periods', label: 'Fiscal Periods' },
  { href: '/owner/accounting/reversals', label: 'Reversals' },
  { href: '/owner/accounting/settings', label: 'Settings' },
];

export function AccountingSubNav({
  rightSlot,
}: {
  rightSlot?: React.ReactNode;
}) {
  const pathname = usePathname();
  const { activeWorkspace, activeLegalEntityId, setActiveLegalEntityId } = useOwnerApp();
  const entities = activeWorkspace?.legalEntities ?? [];

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
        marginBottom: 18,
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          flexWrap: 'wrap',
        }}
      >
        <div
          style={{
            display: 'flex',
            gap: 6,
            flexWrap: 'wrap',
            alignItems: 'center',
          }}
        >
          {ACCOUNTING_LINKS.map((link) => {
            const active = link.exact
              ? pathname === link.href
              : pathname === link.href || pathname.startsWith(`${link.href}/`);
            return (
              <Link
                key={link.href}
                href={link.href}
                style={{
                  padding: '6px 11px',
                  borderRadius: 999,
                  fontSize: 12,
                  fontWeight: active ? 800 : 600,
                  textDecoration: 'none',
                  border: '1px solid var(--forge-border)',
                  backgroundColor: active ? 'var(--forge-lime)' : 'var(--forge-surface)',
                  color: active ? 'var(--forge-on-accent)' : 'var(--forge-ink)',
                }}
              >
                {link.label}
              </Link>
            );
          })}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          {entities.length > 1 ? (
            <select
              className="forge-input"
              style={{ width: 'auto', minWidth: 180, padding: '6px 10px', fontSize: 12 }}
              value={activeLegalEntityId}
              onChange={(e) => setActiveLegalEntityId(e.target.value)}
              aria-label="Active Legal Entity"
            >
              {entities.map((le) => (
                <option key={le.id} value={le.id}>
                  {le.legalName}
                </option>
              ))}
            </select>
          ) : entities[0] ? (
            <span
              style={{
                fontSize: 11,
                fontWeight: 700,
                padding: '5px 10px',
                borderRadius: 999,
                backgroundColor: 'var(--forge-surface-muted)',
                color: 'var(--forge-ink-muted)',
              }}
            >
              Entity: {entities[0].legalName}
            </span>
          ) : null}
          {rightSlot}
        </div>
      </div>
    </div>
  );
}
