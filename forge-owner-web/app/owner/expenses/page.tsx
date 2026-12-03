'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { FileUp, Plus, Repeat } from 'lucide-react';
import { useOwnerApp } from '@/components/owner-provider';
import { OwnerShell } from '@/components/shell/OwnerShell';
import { FinanceSubNav, useFinanceViewMode } from '@/components/finance/FinanceSubNav';
import { DataTable, TableColumn } from '@/components/ui/DataTable';
import { Modal } from '@/components/ui/Overlays';
import { DeniedState, ErrorState, StatusBadge } from '@/components/ui/Primitives';
import { ApiClientError } from '@/lib/api';
import { accountingApi } from '@/lib/accounting-api';
import {
  BankAccountProfileDto,
  BudgetDto,
  ExpenseCategoryDto,
  ExpenseDto,
  financeApi,
  uploadFinanceAttachment,
} from '@/lib/finance-api';
import { decimalToPaiseStr, formatMinorUnits } from '@/lib/money';

export default function ExpensesBudgetsPage() {
  const {
    authenticated,
    activeOrgId,
    activeBranchId,
    activeLegalEntityId,
    activeWorkspace,
    hasPermission,
    pushToast,
  } = useOwnerApp();
  const { mode, isAccountantMode, toggleMode } = useFinanceViewMode();

  const branches = useMemo(() => activeWorkspace?.branches ?? [], [activeWorkspace]);
  const [tab, setTab] = useState<'EXPENSES' | 'RECURRING' | 'BUDGETS' | 'SUPPLIERS'>('EXPENSES');
  const [categories, setCategories] = useState<ExpenseCategoryDto[]>([]);
  const [expenses, setExpenses] = useState<ExpenseDto[]>([]);
  const [budgets, setBudgets] = useState<BudgetDto[]>([]);
  const [recurring, setRecurring] = useState<Array<Record<string, unknown>>>([]);
  const [suppliers, setSuppliers] = useState<Array<{ id: string; name: string; category: string; phone: string | null; email: string | null }>>([]);
  const [banks, setBanks] = useState<BankAccountProfileDto[]>([]);
  const [taxCodes, setTaxCodes] = useState<Array<{ id: string; code: string; name: string; rateBps: number }>>([]);
  const [resolvedEntityId, setResolvedEntityId] = useState('');
  const [loading, setLoading] = useState(true);
  const [errorText, setErrorText] = useState<string | null>(null);

  // Create Expense Modal
  const [expOpen, setExpOpen] = useState(false);
  const [expBranchId, setExpBranchId] = useState('');
  const [expCatId, setExpCatId] = useState('');
  const [expPayee, setExpPayee] = useState('');
  const [expDesc, setExpDesc] = useState('');
  const [expAmt, setExpAmt] = useState('');
  const [expDate, setExpDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [expIsPaid, setExpIsPaid] = useState(true);
  const [expBankId, setExpBankId] = useState('');
  const [expTaxMode, setExpTaxMode] = useState<'NONE' | 'EXCLUSIVE' | 'INCLUSIVE'>('NONE');
  const [expTaxCodeId, setExpTaxCodeId] = useState('');
  const [expAttachmentId, setExpAttachmentId] = useState<string | undefined>(undefined);
  const [expAttachmentLabel, setExpAttachmentLabel] = useState('');
  const [expPostNow, setExpPostNow] = useState(true);
  const [expBusy, setExpBusy] = useState(false);

  // Create / Edit Budget Modal
  const [budOpen, setBudOpen] = useState(false);
  const [editingBudgetId, setEditingBudgetId] = useState<string | null>(null);
  const [budName, setBudName] = useState('');
  const [budPeriod, setBudPeriod] = useState<'MONTHLY' | 'QUARTERLY' | 'ANNUAL'>('MONTHLY');
  const [budBranchId, setBudBranchId] = useState('');
  const [budStart, setBudStart] = useState('2026-04-01');
  const [budEnd, setBudEnd] = useState('2026-04-30');
  const [budCatId, setBudCatId] = useState('');
  const [budAmt, setBudAmt] = useState('');
  const [budShowArchived, setBudShowArchived] = useState(false);
  const [budBusy, setBudBusy] = useState(false);

  // Add Supplier Modal
  const [supOpen, setSupOpen] = useState(false);
  const [supName, setSupName] = useState('');
  const [supCat, setSupCat] = useState('LANDLORD');
  const [supPhone, setSupPhone] = useState('');
  const [supBusy, setSupBusy] = useState(false);

  const loadAll = useCallback(async () => {
    if (!authenticated || !activeOrgId || !hasPermission('DEBT_READ')) return;
    setLoading(true);
    setErrorText(null);
    try {
      const entityHint = activeLegalEntityId || activeWorkspace?.legalEntities[0]?.id || undefined;
      const [cats, exps, buds, recs, sups, bk, metaRes] = await Promise.all([
        financeApi.listExpenseCategories(activeOrgId, entityHint),
        financeApi.listExpenses(activeOrgId, {
          legalEntityId: entityHint,
          branchId: activeBranchId || undefined,
        }),
        financeApi.listBudgets(activeOrgId, entityHint),
        financeApi.listRecurringTemplates(activeOrgId, entityHint),
        financeApi.listSuppliers(activeOrgId, entityHint),
        hasPermission('TRANSACTIONS_READ')
          ? financeApi.listBankAccounts(activeOrgId, entityHint)
          : Promise.resolve({ accounts: [] as BankAccountProfileDto[], legalEntityId: entityHint ?? '' }),
        hasPermission('ACCOUNTING_READ')
          ? accountingApi.getSettingsAndMetadata(activeOrgId, entityHint)
          : Promise.resolve({ taxCodes: [] as Array<{ id: string; code: string; name: string; rateBps: number }> }),
      ]);
      const txs = metaRes.taxCodes;
      setCategories(cats);
      setExpenses(exps.expenses);
      setBudgets(buds.budgets);
      setRecurring(recs);
      setSuppliers(sups);
      setBanks(bk.accounts);
      setTaxCodes(txs);
      const effEntity = buds.budgets[0] ? entityHint : bk.legalEntityId || entityHint || '';
      if (effEntity) setResolvedEntityId(effEntity);

      if (!expBranchId) setExpBranchId(activeBranchId || branches[0]?.id || '');
      const firstAllowedCat = cats.find(
        (c) => !c.classification.endsWith('BLOCKED'),
      );
      if (!expCatId && firstAllowedCat) setExpCatId(firstAllowedCat.id);
      if (!budCatId && firstAllowedCat) setBudCatId(firstAllowedCat.id);
      const defBank = bk.accounts.find((b) => b.glAccountCode === '1020')?.id ?? bk.accounts[0]?.id ?? '';
      if (!expBankId && defBank) setExpBankId(defBank);
      if (!expTaxCodeId && txs[0]) setExpTaxCodeId(txs[0].id);
    } catch (err: unknown) {
      setErrorText(err instanceof ApiClientError ? err.message : 'Failed to load expenses.');
    } finally {
      setLoading(false);
    }
  }, [
    authenticated,
    activeOrgId,
    activeLegalEntityId,
    activeBranchId,
    activeWorkspace?.legalEntities,
    hasPermission,
    branches,
    expBranchId,
    expCatId,
    budCatId,
    expBankId,
    expTaxCodeId,
  ]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleReceiptUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !activeOrgId) return;
    try {
      const uploaded = await uploadFinanceAttachment(
        activeOrgId,
        file,
        resolvedEntityId || activeLegalEntityId || undefined,
      );
      setExpAttachmentId(uploaded.id);
      setExpAttachmentLabel(`${uploaded.originalFileName} (${Math.round(uploaded.sizeBytes / 1024)} KB)`);
      pushToast('Receipt uploaded securely to private vault.', 'success');
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : 'Upload failed.', 'error');
    }
  };

  const handleCreateExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    const entityId = resolvedEntityId || activeLegalEntityId || activeWorkspace?.legalEntities[0]?.id;
    if (!entityId) return;
    setExpBusy(true);
    try {
      await financeApi.createExpense(activeOrgId, {
        legalEntityId: entityId,
        branchId: expBranchId || activeBranchId || branches[0]?.id,
        categoryId: expCatId,
        payeeName: expPayee,
        isPaid: expIsPaid,
        financialAccountId: expIsPaid ? expBankId : undefined,
        paymentMethod: expIsPaid ? 'BANK_TRANSFER' : undefined,
        expenseDate: expDate,
        postingDate: expDate,
        dueDate: expDate,
        description: expDesc,
        amountPaiseStr: decimalToPaiseStr(expAmt),
        taxMode: expTaxMode,
        taxCodeId: expTaxMode !== 'NONE' ? expTaxCodeId : undefined,
        attachmentId: expAttachmentId,
        submitAndPost: expPostNow && hasPermission('EXPENSE_POST'),
        idempotencyKey: `ui-exp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      });
      pushToast(
        expPostNow
          ? 'Expense posted into accounting ledger.'
          : 'Expense draft saved cleanly.',
        'success',
      );
      setExpOpen(false);
      setExpPayee('');
      setExpDesc('');
      setExpAmt('');
      setExpAttachmentId(undefined);
      setExpAttachmentLabel('');
      loadAll();
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : (err as Error).message, 'error');
    } finally {
      setExpBusy(false);
    }
  };

  const handlePostExistingExpense = async (expenseId: string) => {
    try {
      await financeApi.postExpense(activeOrgId, expenseId);
      pushToast('Expense approved & posted to GL.', 'success');
      loadAll();
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : 'Posting failed.', 'error');
    }
  };

  const openNewBudgetModal = () => {
    setEditingBudgetId(null);
    setBudName('');
    setBudPeriod('MONTHLY');
    setBudBranchId('');
    setBudAmt('');
    setBudOpen(true);
  };

  const openEditBudgetModal = (b: BudgetDto) => {
    setEditingBudgetId(b.id);
    setBudName(b.name);
    setBudPeriod((b.periodType as typeof budPeriod) || 'MONTHLY');
    setBudBranchId(b.branch?.id ?? '');
    setBudStart(b.startDate);
    setBudEnd(b.endDate);
    const firstLine = b.lines[0];
    if (firstLine?.category?.id) setBudCatId(firstLine.category.id);
    setBudAmt(firstLine ? firstLine.budgetAmount.amountDecimal : '');
    setBudOpen(true);
  };

  const handleSaveBudget = async (e: React.FormEvent) => {
    e.preventDefault();
    const entityId = resolvedEntityId || activeLegalEntityId || activeWorkspace?.legalEntities[0]?.id;
    if (!entityId) return;
    setBudBusy(true);
    try {
      const payload = {
        ...(editingBudgetId ? {} : { legalEntityId: entityId }),
        name: budName,
        periodType: budPeriod,
        branchId: budBranchId || null,
        startDate: budStart,
        endDate: budEnd,
        lines: [{ categoryId: budCatId, budgetAmountPaiseStr: decimalToPaiseStr(budAmt) }],
      };
      if (editingBudgetId) {
        await financeApi.updateBudget(activeOrgId, editingBudgetId, payload);
        pushToast('Budget updated (read-only vs GL actuals).', 'success');
      } else {
        await financeApi.createBudget(activeOrgId, payload);
        pushToast('Budget saved (read-only vs GL actuals).', 'success');
      }
      setBudOpen(false);
      setEditingBudgetId(null);
      setBudName('');
      setBudAmt('');
      loadAll();
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : (err as Error).message, 'error');
    } finally {
      setBudBusy(false);
    }
  };

  const handleArchiveBudget = async (b: BudgetDto) => {
    try {
      await financeApi.archiveBudget(activeOrgId, b.id, 'Archived by owner from Expenses & Budgets console');
      pushToast(`Budget "${b.name}" archived.`, 'success');
      loadAll();
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : 'Failed to archive budget.', 'error');
    }
  };

  const handleCreateSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    const entityId = resolvedEntityId || activeLegalEntityId || activeWorkspace?.legalEntities[0]?.id;
    if (!entityId) return;
    setSupBusy(true);
    try {
      await financeApi.createSupplier(activeOrgId, {
        legalEntityId: entityId,
        name: supName,
        category: supCat,
        phone: supPhone || undefined,
      });
      pushToast('Supplier added.', 'success');
      setSupOpen(false);
      setSupName('');
      setSupPhone('');
      loadAll();
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : 'Failed to create supplier.', 'error');
    } finally {
      setSupBusy(false);
    }
  };

  const expCols: TableColumn<ExpenseDto>[] = [
    { key: 'num', header: 'Expense #', render: (e) => <strong>{e.expenseNumber ?? e.draftNumber}</strong> },
    { key: 'date', header: 'Date', render: (e) => <span className="tabular-nums">{e.postingDate}</span> },
    {
      key: 'cat',
      header: 'Category',
      render: (e) => (
        <div>
          <div style={{ fontWeight: 700 }}>{e.category.name}</div>
          {isAccountantMode ? (
            <div style={{ fontSize: 11, color: 'var(--forge-ink-muted)' }}>
              GL {e.account.code} • {e.payeeName}
            </div>
          ) : (
            <div style={{ fontSize: 11, color: 'var(--forge-ink-muted)' }}>{e.payeeName}</div>
          )}
        </div>
      ),
    },
    { key: 'desc', header: 'Description', render: (e) => e.description },
    {
      key: 'paid',
      header: 'Settlement',
      render: (e) => (
        <StatusBadge
          status={e.isPaid ? 'ACTIVE' : e.payableDocument?.status === 'PAID' ? 'ACTIVE' : 'SETUP'}
          label={e.isPaid ? `Paid (${e.financialAccount?.name ?? 'Cash'})` : `AP: ${e.payableDocument?.status ?? 'UNPAID'}`}
        />
      ),
    },
    { key: 'amt', header: 'Total', align: 'right', render: (e) => <strong className="tabular-nums">{formatMinorUnits(e.totalAmount)}</strong> },
    {
      key: 'st',
      header: 'Status',
      render: (e) => (
        <StatusBadge
          status={e.status === 'POSTED' ? 'ACTIVE' : e.status === 'REVERSED' || e.status === 'REJECTED' ? 'INACTIVE' : 'SETUP'}
          label={e.status}
        />
      ),
    },
    {
      key: 'act',
      header: '',
      align: 'right',
      render: (e) => (
        <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
          {e.attachment ? (
            <a
              href={`/api/proxy/owner/organizations/${activeOrgId}/finance/attachments/${e.attachment.id}`}
              target="_blank"
              rel="noreferrer"
              className="forge-btn-secondary"
              style={{ padding: '4px 8px', fontSize: 11, textDecoration: 'none' }}
            >
              Receipt
            </a>
          ) : null}
          {(e.status === 'DRAFT' || e.status === 'SUBMITTED') && hasPermission('EXPENSE_POST') ? (
            <button
              type="button"
              className="forge-btn-primary"
              style={{ padding: '4px 9px', fontSize: 11 }}
              onClick={() => handlePostExistingExpense(e.id)}
            >
              Approve & Post
            </button>
          ) : null}
        </div>
      ),
    },
  ];

  const selectedCat = categories.find((c) => c.id === expCatId);
  const selectedCatBlocked = selectedCat?.classification.endsWith('BLOCKED') ?? false;

  return (
    <OwnerShell title="Expenses, Receipts & Budgets" breadcrumbLabel="Expenses">
      <FinanceSubNav
        mode={mode}
        onToggleMode={toggleMode}
        rightSlot={
          <div style={{ display: 'flex', gap: 8 }}>
            {hasPermission('EXPENSE_SUBMIT') ? (
              <button
                type="button"
                className="forge-btn-primary"
                style={{ fontSize: 12, padding: '7px 12px', display: 'inline-flex', alignItems: 'center', gap: 6 }}
                onClick={() => setExpOpen(true)}
              >
                <Plus size={14} /> Add Expense
              </button>
            ) : null}
            {hasPermission('BUDGET_MANAGE') ? (
              <button
                type="button"
                className="forge-btn-secondary"
                style={{ fontSize: 12, padding: '7px 12px' }}
                onClick={openNewBudgetModal}
              >
                + New Budget
              </button>
            ) : null}
          </div>
        }
      />

      {!hasPermission('DEBT_READ') ? (
        <DeniedState title="Expenses Access Denied" description="Requires DEBT_READ permission." />
      ) : errorText ? (
        <ErrorState message={errorText} onRetry={loadAll} />
      ) : loading && expenses.length === 0 ? (
        <div className="forge-card" style={{ padding: 28, fontWeight: 700 }}>Loading expenses & budgets...</div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {(['EXPENSES', 'BUDGETS', 'RECURRING', 'SUPPLIERS'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTab(t)}
                className={tab === t ? 'forge-btn-primary' : 'forge-btn-secondary'}
                style={{ padding: '7px 14px', fontSize: 12 }}
              >
                {t === 'EXPENSES'
                  ? `Expenses (${expenses.length})`
                  : t === 'BUDGETS'
                    ? `Budgets (${budgets.length})`
                    : t === 'RECURRING'
                      ? `Recurring (${recurring.length})`
                      : `Suppliers (${suppliers.length})`}
              </button>
            ))}
          </div>

          {tab === 'EXPENSES' ? (
            <DataTable
              rows={expenses}
              columns={expCols}
              rowKey={(e) => e.id}
              emptyTitle="No expenses recorded"
              emptyDescription="Record paid gym rent, utilities, trainer payouts, or unpaid vendor bills with private receipt uploads."
            />
          ) : null}

          {tab === 'BUDGETS' ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <span style={{ fontSize: 12, color: 'var(--forge-ink-muted)' }}>
                  Read-only limits compared live against posted GL expense actuals.
                </span>
                <label style={{ fontSize: 12, fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <input type="checkbox" checked={budShowArchived} onChange={(e) => setBudShowArchived(e.target.checked)} />
                  Show archived budgets
                </label>
              </div>
              {budgets.filter((b) => budShowArchived || b.status !== 'ARCHIVED').length === 0 ? (
                <div className="forge-card" style={{ padding: 24, color: 'var(--forge-ink-muted)', fontSize: 13 }}>
                  No {budShowArchived ? '' : 'active '}budgets created yet. Budgets never post accounting entries and track live variance vs GL actuals.
                </div>
              ) : (
                budgets
                  .filter((b) => budShowArchived || b.status !== 'ARCHIVED')
                  .map((b) => (
                  <div key={b.id} className="forge-card" style={{ padding: 18 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10, flexWrap: 'wrap', gap: 8 }}>
                      <div>
                        <strong style={{ fontSize: 15 }}>{b.name}</strong>
                        <div style={{ fontSize: 12, color: 'var(--forge-ink-muted)' }}>
                          {b.periodType} • {b.startDate} to {b.endDate} {b.branch ? `• ${b.branch.name}` : '• All Branches'}
                        </div>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        {b.status === 'ARCHIVED' ? (
                          <StatusBadge status="INACTIVE" label="Archived" />
                        ) : (
                          <StatusBadge status={b.overBudget ? 'INACTIVE' : 'ACTIVE'} label={b.overBudget ? 'Over Budget' : `${b.utilizationPct ?? '0'}% Utilized`} />
                        )}
                        {hasPermission('BUDGET_MANAGE') && b.status === 'ACTIVE' ? (
                          <>
                            <button type="button" className="forge-btn-secondary" style={{ fontSize: 11, padding: '5px 10px' }} onClick={() => openEditBudgetModal(b)}>
                              Edit
                            </button>
                            <button type="button" className="forge-btn-secondary" style={{ fontSize: 11, padding: '5px 10px' }} onClick={() => handleArchiveBudget(b)}>
                              Archive
                            </button>
                          </>
                        ) : null}
                      </div>
                    </div>
                    <div style={{ fontSize: 13, marginBottom: 10 }}>
                      Budget: <strong>{formatMinorUnits(b.totalBudget)}</strong> • Actual GL: <strong>{formatMinorUnits(b.totalActual)}</strong> • Remaining Variance: <strong>{formatMinorUnits(b.totalVariance)}</strong>
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                      {b.lines.map((l) => (
                        <div key={l.id} style={{ display: 'flex', justifyContent: 'space-between', padding: 8, borderRadius: 8, backgroundColor: 'var(--forge-surface-muted)', fontSize: 12 }}>
                          <span>{l.category?.name ?? l.account?.name ?? 'Account Line'}</span>
                          <span className="tabular-nums">
                            {formatMinorUnits(l.actualAmount)} / {formatMinorUnits(l.budgetAmount)} ({l.utilizationPct ?? '0'}%)
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                ))
              )}
            </div>
          ) : null}

          {tab === 'RECURRING' ? (
            <div className="forge-card" style={{ padding: 18 }}>
              <div style={{ fontSize: 14, fontWeight: 800, marginBottom: 10 }}>Recurring Expense Templates</div>
              {recurring.length === 0 ? (
                <div style={{ fontSize: 13, color: 'var(--forge-ink-muted)' }}>No recurring templates configured yet.</div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {recurring.map((r) => (
                    <div key={String(r.id)} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: 10, borderRadius: 10, border: '1px solid var(--forge-border)', fontSize: 13 }}>
                      <div>
                        <strong>{String(r.payeeName)}</strong> — {String(r.description)} ({String(r.frequency)}, Next due {String(r.nextDueDate)})
                      </div>
                      <button
                        type="button"
                        className="forge-btn-secondary"
                        style={{ padding: '4px 10px', fontSize: 11 }}
                        onClick={async () => {
                          await financeApi.generateRecurringDraft(activeOrgId, String(r.id));
                          pushToast('Recurring draft expense created.', 'success');
                          loadAll();
                        }}
                      >
                        <Repeat size={12} style={{ marginRight: 4, verticalAlign: 'middle' }} /> Generate Draft
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : null}

          {tab === 'SUPPLIERS' ? (
            <div className="forge-card" style={{ padding: 18 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                <div style={{ fontSize: 14, fontWeight: 800 }}>Operational Suppliers & Landlords</div>
                {hasPermission('EXPENSE_SUBMIT') ? (
                  <button type="button" className="forge-btn-secondary" style={{ fontSize: 12 }} onClick={() => setSupOpen(true)}>
                    + Add Supplier
                  </button>
                ) : null}
              </div>
              {suppliers.length === 0 ? (
                <div style={{ fontSize: 13, color: 'var(--forge-ink-muted)' }}>No suppliers recorded yet.</div>
              ) : (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10 }}>
                  {suppliers.map((s) => (
                    <div key={s.id} style={{ padding: 12, borderRadius: 10, border: '1px solid var(--forge-border)', fontSize: 12 }}>
                      <div style={{ fontWeight: 800, fontSize: 13 }}>{s.name}</div>
                      <div style={{ color: 'var(--forge-ink-muted)' }}>{s.category}{s.phone ? ` • ${s.phone}` : ''}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : null}
        </div>
      )}

      <Modal open={expOpen} title="Add Operating Expense" onClose={() => setExpOpen(false)}>
        <form onSubmit={handleCreateExpense} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <label style={{ fontSize: 12, fontWeight: 700 }}>
              Branch
              <select className="forge-select" style={{ marginTop: 4 }} value={expBranchId} onChange={(e) => setExpBranchId(e.target.value)} required>
                {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
            </label>
            <label style={{ fontSize: 12, fontWeight: 700 }}>
              Date
              <input type="date" className="forge-input" style={{ marginTop: 4 }} value={expDate} onChange={(e) => setExpDate(e.target.value)} required />
            </label>
          </div>
          <label style={{ fontSize: 12, fontWeight: 700 }}>
            Expense Category
            <select className="forge-select" style={{ marginTop: 4 }} value={expCatId} onChange={(e) => setExpCatId(e.target.value)} required>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}{isAccountantMode ? ` (${c.defaultAccount.code})` : ''}{c.classification.endsWith('BLOCKED') ? ' [Blocked]' : ''}
                </option>
              ))}
            </select>
          </label>
          {selectedCatBlocked ? (
            <div style={{ padding: 10, borderRadius: 10, backgroundColor: 'rgba(220,38,38,0.1)', color: 'var(--forge-danger)', fontSize: 12, fontWeight: 700 }}>
              This category cannot be expensed to OpEx directly (use Asset Purchases, Inventory, or Debt Center Loans).
            </div>
          ) : null}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <label style={{ fontSize: 12, fontWeight: 700 }}>Payee / Vendor Name<input className="forge-input" style={{ marginTop: 4 }} value={expPayee} onChange={(e) => setExpPayee(e.target.value)} placeholder="e.g. Prestige Properties" required /></label>
            <label style={{ fontSize: 12, fontWeight: 700 }}>Amount (INR)<input className="forge-input" style={{ marginTop: 4 }} value={expAmt} onChange={(e) => setExpAmt(e.target.value)} placeholder="500.00" required /></label>
          </div>
          <label style={{ fontSize: 12, fontWeight: 700 }}>Description<input className="forge-input" style={{ marginTop: 4 }} value={expDesc} onChange={(e) => setExpDesc(e.target.value)} placeholder="Monthly rent or electricity" required minLength={3} /></label>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <label style={{ fontSize: 12, fontWeight: 700 }}>
              Payment Status
              <select className="forge-select" style={{ marginTop: 4 }} value={expIsPaid ? 'PAID' : 'UNPAID'} onChange={(e) => setExpIsPaid(e.target.value === 'PAID')}>
                <option value="PAID">Paid Immediately</option>
                <option value="UNPAID">Unpaid (Create Vendor Payable)</option>
              </select>
            </label>
            {expIsPaid ? (
              <label style={{ fontSize: 12, fontWeight: 700 }}>
                Paid From
                <select className="forge-select" style={{ marginTop: 4 }} value={expBankId} onChange={(e) => setExpBankId(e.target.value)} required>
                  {banks.map((b) => <option key={b.id} value={b.id}>{b.name} ({b.glAccountCode})</option>)}
                </select>
              </label>
            ) : (
              <label style={{ fontSize: 12, fontWeight: 700 }}>
                Tax Mode
                <select className="forge-select" style={{ marginTop: 4 }} value={expTaxMode} onChange={(e) => setExpTaxMode(e.target.value as typeof expTaxMode)}>
                  <option value="NONE">No GST</option>
                  <option value="EXCLUSIVE">GST Exclusive</option>
                  <option value="INCLUSIVE">GST Inclusive</option>
                </select>
              </label>
            )}
          </div>
          {!expIsPaid && expTaxMode !== 'NONE' && taxCodes.length > 0 ? (
            <label style={{ fontSize: 12, fontWeight: 700 }}>
              GST Tax Code
              <select className="forge-select" style={{ marginTop: 4 }} value={expTaxCodeId} onChange={(e) => setExpTaxCodeId(e.target.value)}>
                {taxCodes.map((tc) => (
                  <option key={tc.id} value={tc.id}>
                    {tc.code} — {tc.name} ({(tc.rateBps / 100).toFixed(2)}%)
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          <label style={{ fontSize: 12, fontWeight: 700, display: 'block' }}>
            Upload Private Receipt (JPG/PNG/WEBP/PDF)
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 4 }}>
              <FileUp size={15} />
              <input type="file" accept=".jpg,.jpeg,.png,.webp,.pdf" onChange={handleReceiptUpload} style={{ fontSize: 12 }} />
            </div>
            {expAttachmentLabel ? <div style={{ fontSize: 11, color: 'var(--forge-ink-muted)', marginTop: 4 }}>Attached: {expAttachmentLabel}</div> : null}
          </label>
          {hasPermission('EXPENSE_POST') ? (
            <label style={{ fontSize: 12, display: 'flex', gap: 8, alignItems: 'center', fontWeight: 700 }}>
              <input type="checkbox" checked={expPostNow} onChange={(e) => setExpPostNow(e.target.checked)} />
              Approve & post directly to General Ledger
            </label>
          ) : null}
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
            <button type="button" className="forge-btn-secondary" onClick={() => setExpOpen(false)}>Cancel</button>
            <button type="submit" className="forge-btn-primary" disabled={expBusy || selectedCatBlocked}>{expBusy ? 'Saving...' : 'Save Expense'}</button>
          </div>
        </form>
      </Modal>

      <Modal open={budOpen} title={editingBudgetId ? 'Edit Read-Only Expense Budget' : 'Create Read-Only Expense Budget'} onClose={() => { setBudOpen(false); setEditingBudgetId(null); }}>
        <form onSubmit={handleSaveBudget} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <label style={{ fontSize: 12, fontWeight: 700 }}>Budget Name<input className="forge-input" style={{ marginTop: 4 }} value={budName} onChange={(e) => setBudName(e.target.value)} placeholder="April 2026 Floor Rent Budget" required /></label>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8 }}>
            <label style={{ fontSize: 12, fontWeight: 700 }}>
              Period
              <select className="forge-select" style={{ marginTop: 4 }} value={budPeriod} onChange={(e) => setBudPeriod(e.target.value as typeof budPeriod)}>
                <option value="MONTHLY">Monthly</option>
                <option value="QUARTERLY">Quarterly</option>
                <option value="ANNUAL">Annual</option>
              </select>
            </label>
            <label style={{ fontSize: 12, fontWeight: 700 }}>Start<input type="date" className="forge-input" style={{ marginTop: 4 }} value={budStart} onChange={(e) => setBudStart(e.target.value)} required /></label>
            <label style={{ fontSize: 12, fontWeight: 700 }}>End<input type="date" className="forge-input" style={{ marginTop: 4 }} value={budEnd} onChange={(e) => setBudEnd(e.target.value)} required /></label>
          </div>
          <label style={{ fontSize: 12, fontWeight: 700 }}>
            Branch Scope (Optional)
            <select className="forge-select" style={{ marginTop: 4 }} value={budBranchId} onChange={(e) => setBudBranchId(e.target.value)}>
              <option value="">All Branches</option>
              {branches.map((br) => (
                <option key={br.id} value={br.id}>{br.name}</option>
              ))}
            </select>
          </label>
          <label style={{ fontSize: 12, fontWeight: 700 }}>
            Category
            <select className="forge-select" style={{ marginTop: 4 }} value={budCatId} onChange={(e) => setBudCatId(e.target.value)} required>
              {categories.filter((c) => !c.classification.endsWith('BLOCKED')).map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </label>
          <label style={{ fontSize: 12, fontWeight: 700 }}>Budget Limit (INR)<input className="forge-input" style={{ marginTop: 4 }} value={budAmt} onChange={(e) => setBudAmt(e.target.value)} placeholder="25000.00" required /></label>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
            <button type="button" className="forge-btn-secondary" onClick={() => { setBudOpen(false); setEditingBudgetId(null); }}>Cancel</button>
            <button type="submit" className="forge-btn-primary" disabled={budBusy}>{budBusy ? 'Saving...' : editingBudgetId ? 'Update Budget' : 'Create Budget'}</button>
          </div>
        </form>
      </Modal>

      <Modal open={supOpen} title="Add Supplier" onClose={() => setSupOpen(false)}>
        <form onSubmit={handleCreateSupplier} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <label style={{ fontSize: 12, fontWeight: 700 }}>Supplier Name<input className="forge-input" style={{ marginTop: 4 }} value={supName} onChange={(e) => setSupName(e.target.value)} required /></label>
          <label style={{ fontSize: 12, fontWeight: 700 }}>Category<input className="forge-input" style={{ marginTop: 4 }} value={supCat} onChange={(e) => setSupCat(e.target.value)} required /></label>
          <label style={{ fontSize: 12, fontWeight: 700 }}>Phone<input className="forge-input" style={{ marginTop: 4 }} value={supPhone} onChange={(e) => setSupPhone(e.target.value)} /></label>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
            <button type="button" className="forge-btn-secondary" onClick={() => setSupOpen(false)}>Cancel</button>
            <button type="submit" className="forge-btn-primary" disabled={supBusy}>{supBusy ? 'Saving...' : 'Save Supplier'}</button>
          </div>
        </form>
      </Modal>
    </OwnerShell>
  );
}
