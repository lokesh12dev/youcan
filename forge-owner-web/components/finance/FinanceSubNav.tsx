'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useOwnerApp } from '@/components/owner-provider';

const FINANCE_NAV_LINKS = [
  { href: '/owner/transactions', label: 'Transactions' },
  { href: '/owner/banking', label: 'Banking & Recon' },
  { href: '/owner/debt', label: 'Debt Center' },
  { href: '/owner/expenses', label: 'Expenses & Budgets' },
  { href: '/owner/sales', label: 'Sales & Invoices' },
  { href: '/owner/members', label: 'Members & Plans' },
  { href: '/owner/performance', label: 'Profit Tracker' },
];

export type FinanceViewMode = 'SIMPLE' | 'ACCOUNTANT';

const MODE_KEY = 'forge_finance_view_mode';

export function useFinanceViewMode() {
  const [mode, setMode] = useState<FinanceViewMode>('SIMPLE');

  useEffect(() => {
    if (typeof localStorage !== 'undefined') {
      const saved = localStorage.getItem(MODE_KEY);
      if (saved === 'SIMPLE' || saved === 'ACCOUNTANT') {
        setMode(saved);
      }
    }
  }, []);

  const toggleMode = () => {
    const next: FinanceViewMode = mode === 'SIMPLE' ? 'ACCOUNTANT' : 'SIMPLE';
    setMode(next);
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(MODE_KEY, next);
    }
  };

  return { mode, isAccountantMode: mode === 'ACCOUNTANT', toggleMode };
}

export function FinanceSubNav({
  mode,
  onToggleMode,
  rightSlot,
}: {
  mode: FinanceViewMode;
  onToggleMode: () => void;
  rightSlot?: React.ReactNode;
}) {
  const pathname = usePathname();
  const { activeWorkspace, activeLegalEntityId, setActiveLegalEntityId } =
    useOwnerApp();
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
          {FINANCE_NAV_LINKS.map((link) => {
            const active =
              pathname === link.href || pathname.startsWith(`${link.href}/`);
            return (
              <Link
                key={link.href}
                href={link.href}
                style={{
                  padding: '6px 12px',
                  borderRadius: 999,
                  fontSize: 12,
                  fontWeight: active ? 800 : 600,
                  textDecoration: 'none',
                  border: '1px solid var(--forge-border)',
                  backgroundColor: active
                    ? 'var(--forge-lime)'
                    : 'var(--forge-surface)',
                  color: active ? 'var(--forge-on-accent)' : 'var(--forge-ink)',
                }}
              >
                {link.label}
              </Link>
            );
          })}
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            flexWrap: 'wrap',
          }}
        >
          {entities.length > 1 ? (
            <select
              className="forge-input"
              style={{ width: 'auto', minWidth: 165, padding: '6px 10px', fontSize: 12 }}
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
          ) : null}

          <button
            type="button"
            onClick={onToggleMode}
            className="forge-btn-secondary"
            style={{
              padding: '6px 11px',
              fontSize: 12,
              fontWeight: 700,
              backgroundColor:
                mode === 'ACCOUNTANT'
                  ? 'var(--forge-lime-soft)'
                  : 'var(--forge-surface)',
            }}
            aria-label="Toggle Simple or Accountant view mode"
          >
            {mode === 'SIMPLE' ? 'Simple Mode' : 'Accountant Mode (GL)'}
          </button>
          {rightSlot}
        </div>
      </div>
    </div>
  );
}
