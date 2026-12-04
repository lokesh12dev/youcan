'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { CalendarCheck, FileDown, MessageSquare, Plus, QrCode } from 'lucide-react';
import { useOwnerApp } from '@/components/owner-provider';
import { OwnerShell } from '@/components/shell/OwnerShell';
import { FinanceSubNav, useFinanceViewMode } from '@/components/finance/FinanceSubNav';
import { SendToWhatsappModal, SendWhatsappDocTarget } from '@/components/communication/SendToWhatsappModal';
import { DataTable, TableColumn } from '@/components/ui/DataTable';
import { Drawer, Modal } from '@/components/ui/Overlays';
import { DeniedState, ErrorState, StatusBadge } from '@/components/ui/Primitives';
import { ApiClientError } from '@/lib/api';
import { accountingApi } from '@/lib/accounting-api';
import {
  BankAccountProfileDto,
  CustomerListItemDto,
  financeApi,
  InvoiceDto,
  PaymentDto,
} from '@/lib/finance-api';
import { decimalToPaiseStr, formatMinorUnits } from '@/lib/money';

export default function SalesBillingPage() {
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
  const entityId = activeLegalEntityId || activeWorkspace?.legalEntities[0]?.id || '';

  const [tab, setTab] = useState<'INVOICES' | 'PAYMENTS' | 'REV_REC' | 'CREDIT_NOTES' | 'REFUNDS' | 'PROVIDERS'>('INVOICES');
  const [invoices, setInvoices] = useState<InvoiceDto[]>([]);
  const [payments, setPayments] = useState<PaymentDto[]>([]);
  const [schedules, setSchedules] = useState<Array<Record<string, unknown>>>([]);
  const [creditNotes, setCreditNotes] = useState<Array<Record<string, unknown>>>([]);
  const [refunds, setRefunds] = useState<Array<Record<string, unknown>>>([]);
  const [customers, setCustomers] = useState<CustomerListItemDto[]>([]);
  const [banks, setBanks] = useState<BankAccountProfileDto[]>([]);
  const [taxCodes, setTaxCodes] = useState<Array<{ id: string; code: string; name: string; rateBps: number }>>([]);
  const [loading, setLoading] = useState(true);
  const [errorText, setErrorText] = useState<string | null>(null);

  // Invoice detail drawer + UPI QR preview
  const [activeInv, setActiveInv] = useState<Record<string, unknown> | null>(null);
  const [waDocTarget, setWaDocTarget] = useState<SendWhatsappDocTarget | null>(null);
  const [upiPreview, setUpiPreview] = useState<{
    invoiceNumber: string;
    paymentStatus: string;
    amount: { amountDecimal: string };
    upiUri: string;
    qrSvg: string;
    notice: string;
  } | null>(null);

  // Create Invoice Modal
  const [invOpen, setInvOpen] = useState(false);
  const [invBranchId, setInvBranchId] = useState('');
  const [invCustId, setInvCustId] = useState('');
  const [invDate, setInvDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [invDueDate, setInvDueDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [invDesc, setInvDesc] = useState('3-Month Membership');
  const [invQty, setInvQty] = useState('1');
  const [invPrice, setInvPrice] = useState('');
  const [invDisc, setInvDisc] = useState('0');
  const [invTaxMode, setInvTaxMode] = useState<'NONE' | 'EXCLUSIVE' | 'INCLUSIVE'>('NONE');
  const [invTaxCodeId, setInvTaxCodeId] = useState('');
  const [invDefer, setInvDefer] = useState(true);
  const [invMonths, setInvMonths] = useState('3');
  const [invPostNow, setInvPostNow] = useState(true);
  const [invBusy, setInvBusy] = useState(false);

  // Record Payment Modal
  const [payOpen, setPayOpen] = useState(false);
  const [payBranchId, setPayBranchId] = useState('');
  const [payCustId, setPayCustId] = useState('');
  const [payAcctId, setPayAcctId] = useState('');
  const [payMethod, setPayMethod] = useState<'UPI' | 'CASH' | 'BANK_TRANSFER' | 'CARD'>('UPI');
  const [payDate, setPayDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [payAmt, setPayAmt] = useState('');
  const [payRef, setPayRef] = useState('');
  const [payAllocInvId, setPayAllocInvId] = useState('');
  const [payAllocAmt, setPayAllocAmt] = useState('');
  const [payVerifyNow, setPayVerifyNow] = useState(true);
  const [payBusy, setPayBusy] = useState(false);

  // Allocate Advance Modal
  const [allocPayment, setAllocPayment] = useState<PaymentDto | null>(null);
  const [allocTargetInvId, setAllocTargetInvId] = useState('');
  const [allocAmtInput, setAllocAmtInput] = useState('');

  // Revenue Rec up-to date
  const [recUpTo, setRecUpTo] = useState(() => new Date().toISOString().slice(0, 10));
  const [recBusy, setRecBusy] = useState(false);

  // Credit Note Modal
  const [cnOpen, setCnOpen] = useState(false);
  const [cnInvId, setCnInvId] = useState('');
  const [cnDate, setCnDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [cnSubAmt, setCnSubAmt] = useState('');
  const [cnDefAmt, setCnDefAmt] = useState('');
  const [cnReason, setCnReason] = useState('');

  // Refund Modal
  const [refOpen, setRefOpen] = useState(false);
  const [refPayId, setRefPayId] = useState('');
  const [refAcctId, setRefAcctId] = useState('');
  const [refAmt, setRefAmt] = useState('');
  const [refDate, setRefDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [refReason, setRefReason] = useState('');

  // UPI / Provider Config
  const [upiVpaInput, setUpiVpaInput] = useState('');
  const [upiNameInput, setUpiNameInput] = useState('');

  const loadAll = useCallback(async () => {
    if (!authenticated || !activeOrgId || !hasPermission('BILLING_READ')) return;
    setLoading(true);
    setErrorText(null);
    try {
      const [invRes, payRes, schedRes, cnRes, refRes, custRes, bkRes, metaRes] = await Promise.all([
        financeApi.listInvoices(activeOrgId, { legalEntityId: entityId || undefined, branchId: activeBranchId || undefined }),
        financeApi.listPayments(activeOrgId, { legalEntityId: entityId || undefined, branchId: activeBranchId || undefined }),
        financeApi.listRevenueSchedules(activeOrgId, entityId || undefined),
        financeApi.listCreditNotes(activeOrgId, entityId || undefined),
        financeApi.listRefunds(activeOrgId, entityId || undefined),
        hasPermission('CUSTOMER_READ') ? financeApi.listCustomers(activeOrgId, { branchId: activeBranchId || undefined }) : Promise.resolve([]),
        hasPermission('TRANSACTIONS_READ') ? financeApi.listBankAccounts(activeOrgId, entityId || undefined) : Promise.resolve({ accounts: [] as BankAccountProfileDto[] }),
        hasPermission('ACCOUNTING_READ')
          ? accountingApi.getSettingsAndMetadata(activeOrgId, entityId || undefined)
          : Promise.resolve({ taxCodes: [] as Array<{ id: string; code: string; name: string; rateBps: number }> }),
      ]);
      const txs = metaRes.taxCodes;
      setInvoices(invRes.invoices);
      setPayments(payRes.payments);
      setSchedules(schedRes);
      setCreditNotes(cnRes);
      setRefunds(refRes);
      setCustomers(custRes);
      setBanks(bkRes.accounts);
      setTaxCodes(txs);

      if (!invBranchId) setInvBranchId(activeBranchId || branches[0]?.id || '');
      if (!payBranchId) setPayBranchId(activeBranchId || branches[0]?.id || '');
      if (!invCustId && custRes[0]) setInvCustId(custRes[0].id);
      if (!payCustId && custRes[0]) setPayCustId(custRes[0].id);
      const defBank = bkRes.accounts.find((b) => b.glAccountCode === '1020')?.id ?? bkRes.accounts[0]?.id ?? '';
      if (!payAcctId && defBank) setPayAcctId(defBank);
      if (!refAcctId && defBank) setRefAcctId(defBank);
      if (!invTaxCodeId && txs[0]) setInvTaxCodeId(txs[0].id);
    } catch (err: unknown) {
      setErrorText(err instanceof ApiClientError ? err.message : 'Failed to load billing workspace.');
    } finally {
      setLoading(false);
    }
  }, [
    authenticated,
    activeOrgId,
    entityId,
    activeBranchId,
    hasPermission,
    branches,
    invBranchId,
    payBranchId,
    invCustId,
    payCustId,
    payAcctId,
    refAcctId,
    invTaxCodeId,
  ]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleCreateInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!entityId) return;
    setInvBusy(true);
    try {
      await financeApi.createInvoice(activeOrgId, {
        legalEntityId: entityId,
        branchId: invBranchId || activeBranchId || branches[0]?.id,
        customerId: invCustId,
        invoiceType: 'MEMBERSHIP',
        issueDate: invDate,
        serviceStartDate: invDate,
        dueDate: invDueDate,
        postImmediately: invPostNow && hasPermission('INVOICE_POST'),
        idempotencyKey: `ui-inv-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        lines: [
          {
            description: invDesc,
            quantity: invQty,
            unitPricePaiseStr: decimalToPaiseStr(invPrice),
            discountPaiseStr: decimalToPaiseStr(invDisc || '0'),
            taxMode: invTaxMode,
            taxCodeId: invTaxMode !== 'NONE' ? invTaxCodeId : undefined,
            deferRevenue: invDefer,
            deferralMonths: invDefer ? Number(invMonths) : undefined,
          },
        ],
      });
      pushToast(invPostNow ? 'Invoice posted cleanly into AR (1100).' : 'Invoice draft created.', 'success');
      setInvOpen(false);
      setInvPrice('');
      loadAll();
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : (err as Error).message, 'error');
    } finally {
      setInvBusy(false);
    }
  };

  const openInvoiceDetail = async (id: string) => {
    try {
      const full = await financeApi.getInvoice(activeOrgId, id);
      setActiveInv(full);
      setUpiPreview(null);
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : 'Failed to load invoice detail.', 'error');
    }
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!entityId) return;
    setPayBusy(true);
    try {
      const allocations = payAllocInvId
        ? [
            {
              invoiceId: payAllocInvId,
              amountPaiseStr: decimalToPaiseStr(payAllocAmt || payAmt),
            },
          ]
        : undefined;
      await financeApi.recordPayment(activeOrgId, {
        legalEntityId: entityId,
        branchId: payBranchId || activeBranchId || branches[0]?.id,
        customerId: payCustId,
        financialAccountId: payAcctId,
        paymentMethod: payMethod,
        paymentDate: payDate,
        amountPaiseStr: decimalToPaiseStr(payAmt),
        transactionReference: payRef || undefined,
        verifyImmediately: payVerifyNow && hasPermission('PAYMENT_VERIFY'),
        verificationMethod: payVerifyNow ? `${payMethod}_CONFIRMED` : undefined,
        allocations,
        idempotencyKey: `ui-pay-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      });
      pushToast(
        payVerifyNow ? 'Payment verified, posted & official receipt issued.' : 'Pending payment saved (awaiting verification).',
        'success',
      );
      setPayOpen(false);
      setPayAmt('');
      setPayAllocAmt('');
      setPayRef('');
      loadAll();
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : (err as Error).message, 'error');
    } finally {
      setPayBusy(false);
    }
  };

  const handleRecognizeDue = async () => {
    if (!entityId) return;
    setRecBusy(true);
    try {
      const out = await financeApi.recognizeRevenue(activeOrgId, {
        legalEntityId: entityId,
        upToDate: recUpTo,
      });
      pushToast(`Recognized ${out.recognizedCount} deferred installment(s) up to ${out.upToDate}.`, 'success');
      loadAll();
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : 'Revenue recognition failed.', 'error');
    } finally {
      setRecBusy(false);
    }
  };

  const invCols: TableColumn<InvoiceDto>[] = [
    { key: 'num', header: 'Invoice #', render: (i) => <strong>{i.invoiceNumber ?? i.draftNumber}</strong> },
    { key: 'date', header: 'Issue / Due', render: (i) => <span className="tabular-nums">{i.issueDate} / {i.dueDate}</span> },
    { key: 'cust', header: 'Client', render: (i) => `${i.customer.fullName} (${i.customer.customerCode})` },
    { key: 'tot', header: 'Grand Total', align: 'right', render: (i) => <strong className="tabular-nums">{formatMinorUnits(i.grandTotal)}</strong> },
    { key: 'out', header: 'Balance Due', align: 'right', render: (i) => <strong className="tabular-nums">{formatMinorUnits(i.outstanding)}</strong> },
    {
      key: 'st',
      header: 'Status',
      render: (i) => (
        <StatusBadge
          status={i.paymentStatus === 'PAID' ? 'ACTIVE' : i.status === 'CANCELLED' ? 'INACTIVE' : 'SETUP'}
          label={`${i.status} • ${i.paymentStatus}`}
        />
      ),
    },
    {
      key: 'act',
      header: '',
      align: 'right',
      render: (i) => (
        <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
          {hasPermission('INVOICE_WHATSAPP_SEND') ? (
            <button
              type="button"
              className="forge-btn-secondary"
              style={{ padding: '4px 8px', fontSize: 11, display: 'inline-flex', gap: 4, alignItems: 'center' }}
              onClick={() =>
                setWaDocTarget({
                  documentType: 'INVOICE',
                  documentId: i.id,
                  documentNumber: i.invoiceNumber ?? i.draftNumber,
                })
              }
            >
              <MessageSquare size={11} /> WhatsApp
            </button>
          ) : null}
          <button type="button" className="forge-btn-primary" style={{ padding: '4px 10px', fontSize: 11 }} onClick={() => openInvoiceDetail(i.id)}>
            Open
          </button>
        </div>
      ),
    },
  ];

  const payCols: TableColumn<PaymentDto>[] = [
    { key: 'num', header: 'Payment / Receipt', render: (p) => <div><strong>{p.paymentNumber ?? 'PENDING'}</strong>{p.receipt ? <div style={{ fontSize: 11, color: 'var(--forge-ink-muted)' }}>{p.receipt.receiptNumber}</div> : null}</div> },
    { key: 'date', header: 'Date', render: (p) => <span className="tabular-nums">{p.paymentDate}</span> },
    { key: 'cust', header: 'Client', render: (p) => `${p.customer.fullName}` },
    { key: 'mtd', header: 'Method / Account', render: (p) => `${p.paymentMethod} → ${p.financialAccount.name}` },
    { key: 'amt', header: 'Amount', align: 'right', render: (p) => <strong className="tabular-nums">{formatMinorUnits(p.amount)}</strong> },
    { key: 'adv', header: 'Advance Rem', align: 'right', render: (p) => <span className="tabular-nums">{formatMinorUnits(p.unallocatedAdvance)}</span> },
    {
      key: 'act',
      header: '',
      align: 'right',
      render: (p) => (
        <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
          {p.status === 'PENDING' && hasPermission('PAYMENT_VERIFY') ? (
            <button
              type="button"
              className="forge-btn-primary"
              style={{ padding: '4px 8px', fontSize: 11 }}
              onClick={async () => {
                await financeApi.verifyPayment(activeOrgId, p.id, { verificationMethod: `${p.paymentMethod}_MANUAL_CHECK` });
                pushToast('Payment verified & receipt generated.', 'success');
                loadAll();
              }}
            >
              Verify
            </button>
          ) : null}
          {p.status === 'POSTED' && BigInt(p.unallocatedAdvance.amountPaiseStr ?? '0') > 0n && hasPermission('PAYMENT_ALLOCATE') ? (
            <button
              type="button"
              className="forge-btn-secondary"
              style={{ padding: '4px 8px', fontSize: 11 }}
              onClick={() => {
                setAllocPayment(p);
                setAllocAmtInput(p.unallocatedAdvance.amountDecimal);
                const firstOpen = invoices.find((inv) => inv.customer.id === p.customer.id && inv.status === 'POSTED' && BigInt(inv.outstanding.amountPaiseStr ?? '0') > 0n);
                setAllocTargetInvId(firstOpen?.id ?? '');
              }}
            >
              Allocate
            </button>
          ) : null}
          {p.receipt ? (
            <>
              <button
                type="button"
                className="forge-btn-secondary"
                style={{ padding: '4px 8px', fontSize: 11 }}
                onClick={() => financeApi.downloadReceiptPdf(activeOrgId, p.id, `${p.receipt!.receiptNumber}.pdf`)}
              >
                Receipt PDF
              </button>
              {hasPermission('INVOICE_WHATSAPP_SEND') ? (
                <button
                  type="button"
                  className="forge-btn-secondary"
                  style={{ padding: '4px 8px', fontSize: 11, display: 'inline-flex', gap: 4, alignItems: 'center' }}
                  onClick={() =>
                    setWaDocTarget({
                      documentType: 'PAYMENT_RECEIPT',
                      documentId: p.id,
                      documentNumber: p.receipt!.receiptNumber,
                    })
                  }
                >
                  <MessageSquare size={11} /> Send Receipt
                </button>
              ) : null}
            </>
          ) : null}
        </div>
      ),
    },
  ];

  const openCustInvoices = invoices.filter(
    (inv) => inv.customer.id === payCustId && inv.status === 'POSTED' && BigInt(inv.outstanding.amountPaiseStr ?? '0') > 0n,
  );

  return (
    <OwnerShell title="Sales, Invoices & Collections" breadcrumbLabel="Sales & Invoices">
      <FinanceSubNav
        mode={mode}
        onToggleMode={toggleMode}
        rightSlot={
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {hasPermission('INVOICE_CREATE') ? (
              <button type="button" className="forge-btn-primary" style={{ fontSize: 12, padding: '7px 12px', display: 'inline-flex', alignItems: 'center', gap: 6 }} onClick={() => setInvOpen(true)}>
                <Plus size={14} /> New Invoice
              </button>
            ) : null}
            {hasPermission('PAYMENT_RECORD') ? (
              <button type="button" className="forge-btn-secondary" style={{ fontSize: 12, padding: '7px 12px' }} onClick={() => setPayOpen(true)}>
                + Record Payment
              </button>
            ) : null}
          </div>
        }
      />

      {!hasPermission('BILLING_READ') ? (
        <DeniedState title="Billing Access Denied" description="Requires BILLING_READ permission." />
      ) : errorText ? (
        <ErrorState message={errorText} onRetry={loadAll} />
      ) : loading && invoices.length === 0 ? (
        <div className="forge-card" style={{ padding: 28, fontWeight: 700 }}>Loading invoices, payments & revenue schedules...</div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {(['INVOICES', 'PAYMENTS', 'REV_REC', 'CREDIT_NOTES', 'REFUNDS', 'PROVIDERS'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTab(t)}
                className={tab === t ? 'forge-btn-primary' : 'forge-btn-secondary'}
                style={{ padding: '7px 13px', fontSize: 12 }}
              >
                {t === 'INVOICES'
                  ? `Invoices (${invoices.length})`
                  : t === 'PAYMENTS'
                    ? `Payments & Receipts (${payments.length})`
                    : t === 'REV_REC'
                      ? `Deferred Schedules (${schedules.length})`
                      : t === 'CREDIT_NOTES'
                        ? `Credit Notes (${creditNotes.length})`
                        : t === 'REFUNDS'
                          ? `Refunds (${refunds.length})`
                          : 'UPI & Sandbox Config'}
              </button>
            ))}
          </div>

          {tab === 'INVOICES' ? (
            <DataTable rows={invoices} columns={invCols} rowKey={(i) => i.id} emptyTitle="No invoices created" emptyDescription="Create a GST-inclusive, tax-exclusive, or no-tax invoice with optional deferred recognition." />
          ) : null}

          {tab === 'PAYMENTS' ? (
            <DataTable rows={payments} columns={payCols} rowKey={(p) => p.id} emptyTitle="No customer payments recorded" emptyDescription="Record verified or pending Cash, UPI, Card, or Bank payments." />
          ) : null}

          {tab === 'REV_REC' ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div className="forge-card" style={{ padding: 14, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                <div style={{ fontSize: 13 }}>
                  Release due deferred membership revenue ({isAccountantMode ? 'DR 2110 → CR 4010/4020' : 'Unearned → Earned'}) cleanly up to:
                </div>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <input type="date" className="forge-input" style={{ width: 'auto' }} value={recUpTo} onChange={(e) => setRecUpTo(e.target.value)} />
                  {hasPermission('REVENUE_RECOG_RUN') ? (
                    <button type="button" className="forge-btn-primary" disabled={recBusy} onClick={handleRecognizeDue}>
                      <CalendarCheck size={14} style={{ marginRight: 6, verticalAlign: 'middle' }} />
                      {recBusy ? 'Recognizing...' : 'Run Due Recognition'}
                    </button>
                  ) : null}
                </div>
              </div>
              {schedules.map((s) => {
                const inv = s.invoice as { invoiceNumber?: string; draftNumber: string; customer: { fullName: string } };
                const insts = s.installments as Array<Record<string, unknown>>;
                return (
                  <div key={String(s.id)} className="forge-card" style={{ padding: 16 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                      <strong>{inv.invoiceNumber ?? inv.draftNumber} — {inv.customer.fullName}</strong>
                      <StatusBadge status={s.status === 'COMPLETED' ? 'ACTIVE' : 'SETUP'} label={`${String(s.status)} • Earned ${formatMinorUnits(s.recognized as { amountDecimal: string })} / ${formatMinorUnits(s.totalRecognizable as { amountDecimal: string })}`} />
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 8 }}>
                      {insts.map((inst) => (
                        <div key={String(inst.id)} style={{ padding: 8, borderRadius: 8, backgroundColor: 'var(--forge-surface-muted)', fontSize: 12 }}>
                          <strong>P{String(inst.periodNumber)} ({String(inst.recognitionDate)})</strong>
                          <div>{formatMinorUnits(inst.amount as { amountDecimal: string })} • {String(inst.status)}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : null}

          {tab === 'CREDIT_NOTES' ? (
            <div className="forge-card" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong>Credit Notes</strong>
                {hasPermission('CREDIT_NOTE_APPROVE') ? (
                  <button type="button" className="forge-btn-primary" style={{ fontSize: 12 }} onClick={() => setCnOpen(true)}>+ Issue Credit Note</button>
                ) : null}
              </div>
              {creditNotes.map((cn) => (
                <div key={String(cn.id)} style={{ padding: 10, borderRadius: 8, border: '1px solid var(--forge-border)', fontSize: 12, display: 'flex', justifyContent: 'space-between' }}>
                  <div><strong>{String(cn.creditNoteNumber ?? 'DRAFT')}</strong> — {String(cn.reason)}</div>
                  <strong>{formatMinorUnits(cn.totalAmount as { amountDecimal: string })}</strong>
                </div>
              ))}
            </div>
          ) : null}

          {tab === 'REFUNDS' ? (
            <div className="forge-card" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong>Customer Refunds</strong>
                {hasPermission('REFUND_APPROVE') ? (
                  <button type="button" className="forge-btn-primary" style={{ fontSize: 12 }} onClick={() => setRefOpen(true)}>+ Issue Refund</button>
                ) : null}
              </div>
              {refunds.map((r) => (
                <div key={String(r.id)} style={{ padding: 10, borderRadius: 8, border: '1px solid var(--forge-border)', fontSize: 12, display: 'flex', justifyContent: 'space-between' }}>
                  <div><strong>{String(r.refundNumber ?? 'DRAFT')}</strong> — {String(r.reason)} ({String(r.refundDate)})</div>
                  <strong>{formatMinorUnits(r.amount as { amountDecimal: string })}</strong>
                </div>
              ))}
            </div>
          ) : null}

          {tab === 'PROVIDERS' ? (
            <div className="forge-card" style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ fontSize: 15, fontWeight: 800 }}>UPI Payment Request & Gateway Sandbox Settings</div>
              <div style={{ fontSize: 12, color: 'var(--forge-ink-muted)' }}>
                Live automated payment gateway webhooks and live WhatsApp sends remain paused until Phase 6. Configure your entity default merchant UPI ID here for official `upi://pay` invoice QR generation.
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr auto', gap: 10, alignItems: 'end' }}>
                <label style={{ fontSize: 12, fontWeight: 700 }}>Default UPI VPA<input className="forge-input" style={{ marginTop: 4 }} value={upiVpaInput} onChange={(e) => setUpiVpaInput(e.target.value)} placeholder="forgegym@okicici" /></label>
                <label style={{ fontSize: 12, fontWeight: 700 }}>Payee Name<input className="forge-input" style={{ marginTop: 4 }} value={upiNameInput} onChange={(e) => setUpiNameInput(e.target.value)} placeholder="Forge Fitness Pvt Ltd" /></label>
                <button
                  type="button"
                  className="forge-btn-primary"
                  onClick={async () => {
                    if (!entityId) return;
                    await financeApi.upsertPaymentProvider(activeOrgId, {
                      legalEntityId: entityId,
                      provider: 'MOCK',
                      mode: 'SANDBOX_TEST',
                      liveEnabled: false,
                      defaultUpiId: upiVpaInput,
                      defaultPayeeName: upiNameInput,
                    });
                    pushToast('UPI VPA & sandbox settings saved.', 'success');
                  }}
                >
                  Save UPI Config
                </button>
              </div>
            </div>
          ) : null}
        </div>
      )}

      <Drawer open={Boolean(activeInv)} title={`Invoice ${String(activeInv?.invoiceNumber ?? activeInv?.draftNumber ?? '')}`} onClose={() => setActiveInv(null)}>
        {activeInv ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12, fontSize: 12 }}>
            <div className="forge-card" style={{ padding: 12 }}>
              <div><strong>Status:</strong> {String(activeInv.status)} / {String(activeInv.paymentStatus)}</div>
              <div><strong>Grand Total:</strong> {formatMinorUnits(activeInv.grandTotal as { amountDecimal: string })}</div>
              <div><strong>Balance Due:</strong> <strong>{formatMinorUnits(activeInv.outstanding as { amountDecimal: string })}</strong></div>
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {activeInv.status === 'DRAFT' && hasPermission('INVOICE_POST') ? (
                <button type="button" className="forge-btn-primary" onClick={async () => {
                  await financeApi.postInvoice(activeOrgId, String(activeInv.id));
                  pushToast('Invoice posted to GL.', 'success');
                  openInvoiceDetail(String(activeInv.id));
                  loadAll();
                }}>Post Invoice</button>
              ) : null}
              <button type="button" className="forge-btn-secondary" style={{ display: 'inline-flex', gap: 5, alignItems: 'center' }} onClick={() => financeApi.downloadInvoicePdf(activeOrgId, String(activeInv.id), `${String(activeInv.invoiceNumber ?? activeInv.draftNumber)}.pdf`)}>
                <FileDown size={14} /> PDF
              </button>
              <button type="button" className="forge-btn-secondary" style={{ display: 'inline-flex', gap: 5, alignItems: 'center' }} onClick={async () => {
                try {
                  const qr = await financeApi.generateUpiQr(activeOrgId, String(activeInv.id));
                  setUpiPreview(qr);
                } catch (err: unknown) {
                  pushToast(err instanceof ApiClientError ? err.message : 'UPI QR error', 'error');
                }
              }}>
                <QrCode size={14} /> UPI QR
              </button>
              <button
                type="button"
                className="forge-btn-primary"
                style={{ display: 'inline-flex', gap: 5, alignItems: 'center' }}
                onClick={() =>
                  setWaDocTarget({
                    documentType: 'INVOICE',
                    documentId: String(activeInv.id),
                    documentNumber: String(activeInv.invoiceNumber ?? activeInv.draftNumber),
                  })
                }
              >
                <MessageSquare size={14} /> Send to WhatsApp
              </button>
            </div>
            {upiPreview ? (
              <div className="forge-card" style={{ padding: 12, textAlign: 'center' }}>
                <div style={{ fontWeight: 800, marginBottom: 6 }}>Scan to Pay {formatMinorUnits(upiPreview.amount)}</div>
                <div dangerouslySetInnerHTML={{ __html: upiPreview.qrSvg }} style={{ display: 'inline-block', padding: 6, backgroundColor: '#ffffff', borderRadius: 10 }} />
                <div style={{ fontSize: 10, wordBreak: 'break-all', marginTop: 6, color: 'var(--forge-ink-muted)' }}>{upiPreview.upiUri}</div>
                <div style={{ fontSize: 11, fontWeight: 700, marginTop: 6, color: 'var(--forge-warning)' }}>{upiPreview.notice}</div>
              </div>
            ) : null}
          </div>
        ) : null}
      </Drawer>

      <Modal open={invOpen} title="Create Member Invoice" onClose={() => setInvOpen(false)}>
        <form onSubmit={handleCreateInvoice} style={{ display: 'flex', flexDirection: 'column', gap: 11 }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <label style={{ fontSize: 12, fontWeight: 700 }}>
              Client
              <select className="forge-select" style={{ marginTop: 4 }} value={invCustId} onChange={(e) => setInvCustId(e.target.value)} required>
                {customers.map((c) => <option key={c.id} value={c.id}>{c.fullName} ({c.customerCode})</option>)}
              </select>
            </label>
            <label style={{ fontSize: 12, fontWeight: 700 }}>
              Branch
              <select className="forge-select" style={{ marginTop: 4 }} value={invBranchId} onChange={(e) => setInvBranchId(e.target.value)} required>
                {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
            </label>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <label style={{ fontSize: 12, fontWeight: 700 }}>Issue Date<input type="date" className="forge-input" style={{ marginTop: 4 }} value={invDate} onChange={(e) => setInvDate(e.target.value)} required /></label>
            <label style={{ fontSize: 12, fontWeight: 700 }}>Due Date<input type="date" className="forge-input" style={{ marginTop: 4 }} value={invDueDate} onChange={(e) => setInvDueDate(e.target.value)} required /></label>
          </div>
          <label style={{ fontSize: 12, fontWeight: 700 }}>Line Item Description<input className="forge-input" style={{ marginTop: 4 }} value={invDesc} onChange={(e) => setInvDesc(e.target.value)} required /></label>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8 }}>
            <label style={{ fontSize: 12, fontWeight: 700 }}>Qty<input className="forge-input" style={{ marginTop: 4 }} value={invQty} onChange={(e) => setInvQty(e.target.value)} required /></label>
            <label style={{ fontSize: 12, fontWeight: 700 }}>Unit Price (INR)<input className="forge-input" style={{ marginTop: 4 }} value={invPrice} onChange={(e) => setInvPrice(e.target.value)} placeholder="6000.00" required /></label>
            <label style={{ fontSize: 12, fontWeight: 700 }}>Discount<input className="forge-input" style={{ marginTop: 4 }} value={invDisc} onChange={(e) => setInvDisc(e.target.value)} /></label>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <label style={{ fontSize: 12, fontWeight: 700 }}>
              GST Mode
              <select className="forge-select" style={{ marginTop: 4 }} value={invTaxMode} onChange={(e) => setInvTaxMode(e.target.value as typeof invTaxMode)}>
                <option value="NONE">No Tax (0%)</option>
                <option value="EXCLUSIVE">GST Exclusive</option>
                <option value="INCLUSIVE">GST Inclusive</option>
              </select>
            </label>
            {invTaxMode !== 'NONE' ? (
              <label style={{ fontSize: 12, fontWeight: 700 }}>
                Tax Code
                <select className="forge-select" style={{ marginTop: 4 }} value={invTaxCodeId} onChange={(e) => setInvTaxCodeId(e.target.value)}>
                  {taxCodes.map((tc) => <option key={tc.id} value={tc.id}>{tc.code}</option>)}
                </select>
              </label>
            ) : <div />}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, alignItems: 'center' }}>
            <label style={{ fontSize: 12, display: 'flex', gap: 8, alignItems: 'center', fontWeight: 700 }}>
              <input type="checkbox" checked={invDefer} onChange={(e) => setInvDefer(e.target.checked)} />
              Defer Revenue (2110)
            </label>
            {invDefer ? (
              <label style={{ fontSize: 12, fontWeight: 700 }}>Months<input className="forge-input" style={{ marginTop: 4 }} value={invMonths} onChange={(e) => setInvMonths(e.target.value)} /></label>
            ) : <div />}
          </div>
          {hasPermission('INVOICE_POST') ? (
            <label style={{ fontSize: 12, display: 'flex', gap: 8, alignItems: 'center', fontWeight: 700 }}>
              <input type="checkbox" checked={invPostNow} onChange={(e) => setInvPostNow(e.target.checked)} />
              Post invoice immediately to GL (1100 AR)
            </label>
          ) : null}
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
            <button type="button" className="forge-btn-secondary" onClick={() => setInvOpen(false)}>Cancel</button>
            <button type="submit" className="forge-btn-primary" disabled={invBusy}>{invBusy ? 'Saving...' : 'Create Invoice'}</button>
          </div>
        </form>
      </Modal>

      <Modal open={payOpen} title="Record Customer Payment" onClose={() => setPayOpen(false)}>
        <form onSubmit={handleRecordPayment} style={{ display: 'flex', flexDirection: 'column', gap: 11 }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <label style={{ fontSize: 12, fontWeight: 700 }}>
              Client
              <select className="forge-select" style={{ marginTop: 4 }} value={payCustId} onChange={(e) => setPayCustId(e.target.value)} required>
                {customers.map((c) => <option key={c.id} value={c.id}>{c.fullName}</option>)}
              </select>
            </label>
            <label style={{ fontSize: 12, fontWeight: 700 }}>
              Deposit Account
              <select className="forge-select" style={{ marginTop: 4 }} value={payAcctId} onChange={(e) => setPayAcctId(e.target.value)} required>
                {banks.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
            </label>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8 }}>
            <label style={{ fontSize: 12, fontWeight: 700 }}>
              Method
              <select className="forge-select" style={{ marginTop: 4 }} value={payMethod} onChange={(e) => setPayMethod(e.target.value as typeof payMethod)}>
                <option value="UPI">UPI</option>
                <option value="CASH">Cash</option>
                <option value="BANK_TRANSFER">Bank Transfer</option>
                <option value="CARD">Card</option>
              </select>
            </label>
            <label style={{ fontSize: 12, fontWeight: 700 }}>Amount (INR)<input className="forge-input" style={{ marginTop: 4 }} value={payAmt} onChange={(e) => setPayAmt(e.target.value)} placeholder="4000.00" required /></label>
            <label style={{ fontSize: 12, fontWeight: 700 }}>Date<input type="date" className="forge-input" style={{ marginTop: 4 }} value={payDate} onChange={(e) => setPayDate(e.target.value)} required /></label>
          </div>
          <label style={{ fontSize: 12, fontWeight: 700 }}>
            Apply to Open Invoice (Leave blank to hold as Customer Advance 2120)
            <select className="forge-select" style={{ marginTop: 4 }} value={payAllocInvId} onChange={(e) => setPayAllocInvId(e.target.value)}>
              <option value="">Hold as Unallocated Advance (2120)</option>
              {openCustInvoices.map((inv) => (
                <option key={inv.id} value={inv.id}>{inv.invoiceNumber ?? inv.draftNumber} — Due {formatMinorUnits(inv.outstanding)}</option>
              ))}
            </select>
          </label>
          {payAllocInvId ? (
            <label style={{ fontSize: 12, fontWeight: 700 }}>Allocation Amount (INR)<input className="forge-input" style={{ marginTop: 4 }} value={payAllocAmt} onChange={(e) => setPayAllocAmt(e.target.value)} placeholder={payAmt} /></label>
          ) : null}
          <label style={{ fontSize: 12, fontWeight: 700 }}>Reference / UTR<input className="forge-input" style={{ marginTop: 4 }} value={payRef} onChange={(e) => setPayRef(e.target.value)} placeholder="UTR..." /></label>
          {hasPermission('PAYMENT_VERIFY') ? (
            <label style={{ fontSize: 12, display: 'flex', gap: 8, alignItems: 'center', fontWeight: 700 }}>
              <input type="checkbox" checked={payVerifyNow} onChange={(e) => setPayVerifyNow(e.target.checked)} />
              Verify payment & post receipt now
            </label>
          ) : null}
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
            <button type="button" className="forge-btn-secondary" onClick={() => setPayOpen(false)}>Cancel</button>
            <button type="submit" className="forge-btn-primary" disabled={payBusy}>{payBusy ? 'Recording...' : 'Record Payment'}</button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(allocPayment)} title="Allocate Customer Advance to Invoice" onClose={() => setAllocPayment(null)}>
        {allocPayment ? (
          <form onSubmit={async (e) => {
            e.preventDefault();
            await financeApi.allocatePayment(activeOrgId, allocPayment.id, [{ invoiceId: allocTargetInvId, amountPaiseStr: decimalToPaiseStr(allocAmtInput) }]);
            pushToast('Customer advance applied to invoice AR cleanly.', 'success');
            setAllocPayment(null);
            loadAll();
          }} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <label style={{ fontSize: 12, fontWeight: 700 }}>
              Target Invoice
              <select className="forge-select" style={{ marginTop: 4 }} value={allocTargetInvId} onChange={(e) => setAllocTargetInvId(e.target.value)} required>
                {invoices.filter((i) => i.customer.id === allocPayment.customer.id && i.status === 'POSTED' && BigInt(i.outstanding.amountPaiseStr ?? '0') > 0n).map((i) => (
                  <option key={i.id} value={i.id}>{i.invoiceNumber ?? i.draftNumber} — Due {formatMinorUnits(i.outstanding)}</option>
                ))}
              </select>
            </label>
            <label style={{ fontSize: 12, fontWeight: 700 }}>Amount (INR)<input className="forge-input" style={{ marginTop: 4 }} value={allocAmtInput} onChange={(e) => setAllocAmtInput(e.target.value)} required /></label>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
              <button type="button" className="forge-btn-secondary" onClick={() => setAllocPayment(null)}>Cancel</button>
              <button type="submit" className="forge-btn-primary">Confirm Allocation</button>
            </div>
          </form>
        ) : null}
      </Modal>

      <Modal open={cnOpen} title="Issue Credit Note" onClose={() => setCnOpen(false)}>
        <form onSubmit={async (e) => {
          e.preventDefault();
          const inv = invoices.find((i) => i.id === cnInvId);
          if (!inv || !entityId) return;
          await financeApi.createCreditNote(activeOrgId, {
            legalEntityId: entityId,
            branchId: inv.branch.id,
            customerId: inv.customer.id,
            invoiceId: inv.id,
            issueDate: cnDate,
            reason: cnReason,
            subtotalReversalPaiseStr: decimalToPaiseStr(cnSubAmt),
            adjustsDeferredRevenuePaiseStr: decimalToPaiseStr(cnDefAmt || '0'),
            postImmediately: true,
          });
          pushToast('Credit note posted & deferred schedule adjusted.', 'success');
          setCnOpen(false);
          loadAll();
        }} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <label style={{ fontSize: 12, fontWeight: 700 }}>
            Source Invoice
            <select className="forge-select" style={{ marginTop: 4 }} value={cnInvId} onChange={(e) => setCnInvId(e.target.value)} required>
              <option value="">Select posted invoice...</option>
              {invoices.filter((i) => i.status === 'POSTED').map((i) => <option key={i.id} value={i.id}>{i.invoiceNumber} — {i.customer.fullName}</option>)}
            </select>
          </label>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <label style={{ fontSize: 12, fontWeight: 700 }}>Reversal Total (INR)<input className="forge-input" style={{ marginTop: 4 }} value={cnSubAmt} onChange={(e) => setCnSubAmt(e.target.value)} required /></label>
            <label style={{ fontSize: 12, fontWeight: 700 }}>Deferred Slice (2110)<input className="forge-input" style={{ marginTop: 4 }} value={cnDefAmt} onChange={(e) => setCnDefAmt(e.target.value)} placeholder="0.00" /></label>
          </div>
          <label style={{ fontSize: 12, fontWeight: 700 }}>Issue Date<input type="date" className="forge-input" style={{ marginTop: 4 }} value={cnDate} onChange={(e) => setCnDate(e.target.value)} required /></label>
          <label style={{ fontSize: 12, fontWeight: 700 }}>Reason<input className="forge-input" style={{ marginTop: 4 }} value={cnReason} onChange={(e) => setCnReason(e.target.value)} required minLength={5} /></label>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
            <button type="button" className="forge-btn-secondary" onClick={() => setCnOpen(false)}>Cancel</button>
            <button type="submit" className="forge-btn-primary">Post Credit Note</button>
          </div>
        </form>
      </Modal>

      <Modal open={refOpen} title="Issue Customer Refund" onClose={() => setRefOpen(false)}>
        <form onSubmit={async (e) => {
          e.preventDefault();
          const pay = payments.find((p) => p.id === refPayId);
          if (!pay || !entityId) return;
          await financeApi.createRefund(activeOrgId, {
            legalEntityId: entityId,
            branchId: pay.branch.id,
            customerId: pay.customer.id,
            paymentId: pay.id,
            financialAccountId: refAcctId,
            refundDate: refDate,
            amountPaiseStr: decimalToPaiseStr(refAmt),
            method: 'BANK_TRANSFER',
            reason: refReason,
            postImmediately: true,
          });
          pushToast('Customer refund posted.', 'success');
          setRefOpen(false);
          loadAll();
        }} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <label style={{ fontSize: 12, fontWeight: 700 }}>
            Refundable Advance Payment
            <select className="forge-select" style={{ marginTop: 4 }} value={refPayId} onChange={(e) => setRefPayId(e.target.value)} required>
              <option value="">Select payment with unallocated advance...</option>
              {payments.filter((p) => p.status === 'POSTED' && BigInt(p.unallocatedAdvance.amountPaiseStr ?? '0') > 0n).map((p) => (
                <option key={p.id} value={p.id}>{p.paymentNumber} — {p.customer.fullName} (Rem {formatMinorUnits(p.unallocatedAdvance)})</option>
              ))}
            </select>
          </label>
          <label style={{ fontSize: 12, fontWeight: 700 }}>
            Pay Out From Account
            <select className="forge-select" style={{ marginTop: 4 }} value={refAcctId} onChange={(e) => setRefAcctId(e.target.value)} required>
              {banks.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          </label>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <label style={{ fontSize: 12, fontWeight: 700 }}>Refund Amount (INR)<input className="forge-input" style={{ marginTop: 4 }} value={refAmt} onChange={(e) => setRefAmt(e.target.value)} required /></label>
            <label style={{ fontSize: 12, fontWeight: 700 }}>Date<input type="date" className="forge-input" style={{ marginTop: 4 }} value={refDate} onChange={(e) => setRefDate(e.target.value)} required /></label>
          </div>
          <label style={{ fontSize: 12, fontWeight: 700 }}>Reason<input className="forge-input" style={{ marginTop: 4 }} value={refReason} onChange={(e) => setRefReason(e.target.value)} required minLength={5} /></label>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
            <button type="button" className="forge-btn-secondary" onClick={() => setRefOpen(false)}>Cancel</button>
            <button type="submit" className="forge-btn-primary">Post Refund</button>
          </div>
        </form>
      </Modal>

      <SendToWhatsappModal
        open={Boolean(waDocTarget)}
        orgId={activeOrgId}
        target={waDocTarget}
        onClose={() => setWaDocTarget(null)}
        pushToast={pushToast}
      />
    </OwnerShell>
  );
}
