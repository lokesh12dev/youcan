'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Plus, Power } from 'lucide-react';
import { AccountDto, AccountGroupDto, accountingApi } from '@/lib/accounting-api';
import { ApiClientError } from '@/lib/api';
import { formatMinorUnits } from '@/lib/money';
import { useOwnerApp } from '@/components/owner-provider';
import { AccountingSubNav } from '@/components/accounting/AccountingSubNav';
import { OwnerShell } from '@/components/shell/OwnerShell';
import { DataTable, TableColumn } from '@/components/ui/DataTable';
import { Drawer } from '@/components/ui/Overlays';
import {
  DeniedState,
  ErrorState,
  FilterSelect,
  FormField,
  SearchField,
  StatusBadge,
} from '@/components/ui/Primitives';

export default function ChartOfAccountsPage() {
  const {
    authenticated,
    activeOrgId,
    activeLegalEntityId,
    hasPermission,
    pushToast,
  } = useOwnerApp();

  const [accounts, setAccounts] = useState<AccountDto[]>([]);
  const [groups, setGroups] = useState<AccountGroupDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [typeFilter, setTypeFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [includeInactive, setIncludeInactive] = useState(false);

  // Create drawer
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [newCode, setNewCode] = useState('');
  const [newName, setNewName] = useState('');
  const [newType, setNewType] = useState('ASSET');
  const [newParentId, setNewParentId] = useState('');
  const [newCfCategory, setNewCfCategory] = useState('OPERATING');
  const [newDesc, setNewDesc] = useState('');
  const [isBank, setIsBank] = useState(false);
  const [busy, setBusy] = useState(false);

  const loadAccounts = useCallback(async () => {
    if (!authenticated || !activeOrgId) return;
    setLoading(true);
    setErrorText(null);
    try {
      const res = await accountingApi.listAccounts(activeOrgId, {
        legalEntityId: activeLegalEntityId || undefined,
        type: typeFilter,
        search: search || undefined,
        includeInactive,
      });
      setAccounts(res.accounts);
      setGroups(res.groups);
    } catch (err: unknown) {
      setErrorText(
        err instanceof ApiClientError ? err.message : 'Failed loading Chart of Accounts.',
      );
    } finally {
      setLoading(false);
    }
  }, [activeLegalEntityId, activeOrgId, authenticated, includeInactive, search, typeFilter]);

  useEffect(() => {
    if (authenticated && activeOrgId) {
      loadAccounts();
    }
  }, [authenticated, activeOrgId, loadAccounts]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!activeOrgId || !activeLegalEntityId) return;
    setBusy(true);
    try {
      await accountingApi.createAccount(activeOrgId, {
        legalEntityId: activeLegalEntityId,
        code: newCode.trim(),
        name: newName.trim(),
        accountType: newType,
        parentAccountId: newParentId || undefined,
        cashFlowCategory: isBank ? 'NONE' : newCfCategory,
        isBankAccount: isBank,
        description: newDesc.trim() || undefined,
      });
      setDrawerOpen(false);
      setNewCode('');
      setNewName('');
      setNewDesc('');
      pushToast('Custom sub-account created cleanly.', 'success');
      await loadAccounts();
    } catch (err: unknown) {
      pushToast(
        err instanceof ApiClientError ? err.message : 'Failed to create account.',
        'error',
      );
    } finally {
      setBusy(false);
    }
  }

  async function toggleActive(acct: AccountDto) {
    if (!activeOrgId) return;
    try {
      await accountingApi.updateAccount(activeOrgId, acct.id, {
        isActive: !acct.isActive,
      });
      pushToast(`${acct.code} ${acct.isActive ? 'deactivated' : 'reactivated'}.`, 'success');
      await loadAccounts();
    } catch (err: unknown) {
      pushToast(
        err instanceof ApiClientError ? err.message : 'Update failed.',
        'error',
      );
    }
  }

  const groupMap = new Map(groups.map((g) => [g.id, g.name]));

  const cols: TableColumn<AccountDto>[] = [
    {
      key: 'code',
      header: 'Code',
      render: (a) => (
        <Link
          href={`/owner/accounting/accounts/${a.id}`}
          className="tabular-nums"
          style={{ fontWeight: 800, color: 'inherit' }}
        >
          {a.code}
        </Link>
      ),
    },
    {
      key: 'name',
      header: 'Account Name',
      render: (a) => (
        <div>
          <Link
            href={`/owner/accounting/accounts/${a.id}`}
            style={{ fontWeight: 700, color: 'inherit', textDecoration: 'none' }}
          >
            {a.name}
          </Link>
          <div style={{ fontSize: 11, color: 'var(--forge-ink-muted)' }}>
            {groupMap.get(a.groupId) ?? a.accountType}
            {a.isSystem ? ' • System' : ' • Custom'}
            {a.isContra ? ' • Contra' : ''}
          </div>
        </div>
      ),
    },
    {
      key: 'type',
      header: 'Type / Normal',
      render: (a) => (
        <span style={{ fontSize: 12, fontWeight: 700 }}>
          {a.accountType} ({a.normalBalance === 'DEBIT' ? 'DR' : 'CR'})
        </span>
      ),
    },
    {
      key: 'cf',
      header: 'Cash Flow',
      render: (a) => (
        <span style={{ fontSize: 12, color: 'var(--forge-ink-muted)' }}>
          {a.cashFlowCategory}
        </span>
      ),
    },
    {
      key: 'balance',
      header: 'Posted Balance',
      align: 'right',
      render: (a) => (
        <strong className="tabular-nums">{formatMinorUnits(a.balance)}</strong>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (a) => (
        <StatusBadge status={a.isActive ? 'ACTIVE' : 'INACTIVE'} />
      ),
    },
    {
      key: 'actions',
      header: '',
      align: 'right',
      render: (a) => (
        <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
          <Link
            href={`/owner/accounting/accounts/${a.id}`}
            className="forge-btn-secondary"
            style={{ padding: '4px 9px', fontSize: 11, textDecoration: 'none' }}
          >
            Ledger
          </Link>
          {!a.isSystem && hasPermission('ACCOUNT_UPDATE') ? (
            <button
              type="button"
              className="forge-btn-secondary"
              style={{ padding: '4px 9px', fontSize: 11 }}
              onClick={() => toggleActive(a)}
              title={a.isActive ? 'Deactivate custom account' : 'Activate custom account'}
            >
              <Power size={12} />
            </button>
          ) : null}
        </div>
      ),
    },
  ];

  return (
    <OwnerShell title="Chart of Accounts" breadcrumbLabel="Accounts">
      <AccountingSubNav
        rightSlot={
          hasPermission('ACCOUNT_CREATE') ? (
            <button
              type="button"
              className="forge-btn-primary"
              style={{ fontSize: 12 }}
              onClick={() => setDrawerOpen(true)}
            >
              <Plus size={14} /> Add Custom Sub-Account
            </button>
          ) : null
        }
      />

      {!hasPermission('ACCOUNTING_READ') ? (
        <DeniedState
          title="Chart of Accounts Restricted"
          description="Requires ACCOUNTING_READ permission."
        />
      ) : errorText ? (
        <ErrorState message={errorText} onRetry={loadAccounts} />
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
            <SearchField
              value={search}
              onChange={setSearch}
              placeholder="Search code or account name..."
            />
            <FilterSelect
              label="Category"
              value={typeFilter}
              onChange={setTypeFilter}
              options={[
                { value: 'ALL', label: 'All Categories' },
                { value: 'ASSET', label: '1000 Assets' },
                { value: 'LIABILITY', label: '2000 Liabilities' },
                { value: 'EQUITY', label: '3000 Equity' },
                { value: 'INCOME', label: '4000 Income' },
                { value: 'COGS', label: '5000 COGS' },
                { value: 'EXPENSE', label: '6000 OpEx' },
              ]}
            />
            <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12 }}>
              <input
                type="checkbox"
                checked={includeInactive}
                onChange={(e) => setIncludeInactive(e.target.checked)}
              />
              Show inactive accounts
            </label>
          </div>

          {loading ? (
            <div className="forge-card" style={{ padding: 24 }}>Loading Chart of Accounts...</div>
          ) : (
            <DataTable
              columns={cols}
              rows={accounts}
              rowKey={(a) => a.id}
              emptyTitle="No accounts found"
              emptyDescription="Initialize accounting on Accounting Overview to seed the 46 canonical gym accounts."
            />
          )}
        </div>
      )}

      <Drawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        title="Create Custom Ledger Account"
      >
        <form onSubmit={handleCreate} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <FormField label="Account Code (unique in entity, e.g. 1021)">
            <input
              className="forge-input"
              value={newCode}
              onChange={(e) => setNewCode(e.target.value)}
              placeholder="1021"
              required
            />
          </FormField>
          <FormField label="Account Name">
            <input
              className="forge-input"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="HDFC Current Account - Adyar"
              required
            />
          </FormField>
          <FormField label="Account Type">
            <select
              className="forge-input"
              value={newType}
              onChange={(e) => setNewType(e.target.value)}
            >
              <option value="ASSET">ASSET (Debit Normal)</option>
              <option value="LIABILITY">LIABILITY (Credit Normal)</option>
              <option value="EQUITY">EQUITY (Credit Normal)</option>
              <option value="INCOME">INCOME (Credit Normal)</option>
              <option value="COGS">COGS (Debit Normal)</option>
              <option value="EXPENSE">EXPENSE (Debit Normal)</option>
            </select>
          </FormField>
          <FormField label="Parent Sub-Account (optional)">
            <select
              className="forge-input"
              value={newParentId}
              onChange={(e) => setNewParentId(e.target.value)}
            >
              <option value="">None (Top-level inside group)</option>
              {accounts
                .filter((a) => a.accountType === newType)
                .map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.code} — {a.name}
                  </option>
                ))}
            </select>
          </FormField>
          <FormField label="Cash Flow Category">
            <select
              className="forge-input"
              value={newCfCategory}
              onChange={(e) => setNewCfCategory(e.target.value)}
              disabled={isBank}
            >
              <option value="OPERATING">OPERATING</option>
              <option value="INVESTING">INVESTING</option>
              <option value="FINANCING">FINANCING</option>
              <option value="NONE">NONE</option>
            </select>
          </FormField>
          {newType === 'ASSET' ? (
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12 }}>
              <input
                type="checkbox"
                checked={isBank}
                onChange={(e) => setIsBank(e.target.checked)}
              />
              Include in Cash & Bank Equivalents Pool (for Cash Flow)
            </label>
          ) : null}
          <FormField label="Description">
            <textarea
              className="forge-input"
              rows={2}
              value={newDesc}
              onChange={(e) => setNewDesc(e.target.value)}
            />
          </FormField>
          <button type="submit" disabled={busy} className="forge-btn-primary">
            {busy ? 'Creating...' : 'Create Sub-Account'}
          </button>
        </form>
      </Drawer>
    </OwnerShell>
  );
}
