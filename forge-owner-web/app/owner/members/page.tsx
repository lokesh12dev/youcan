'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Plus, ShieldCheck } from 'lucide-react';
import { useOwnerApp } from '@/components/owner-provider';
import { OwnerShell } from '@/components/shell/OwnerShell';
import { FinanceSubNav, useFinanceViewMode } from '@/components/finance/FinanceSubNav';
import { DataTable, TableColumn } from '@/components/ui/DataTable';
import { Drawer, Modal } from '@/components/ui/Overlays';
import { DeniedState, ErrorState, SearchField, StatusBadge } from '@/components/ui/Primitives';
import { ApiClientError } from '@/lib/api';
import { accountingApi } from '@/lib/accounting-api';
import { CustomerListItemDto, financeApi } from '@/lib/finance-api';
import { decimalToPaiseStr, formatMinorUnits } from '@/lib/money';
import { ContractDetailDto, operationsApi } from '@/lib/operations-api';

export default function MembersPlansPage() {
  const {
    authenticated,
    activeOrgId,
    activeBranchId,
    activeLegalEntityId,
    activeWorkspace,
    hasPermission,
    pushToast,
  } = useOwnerApp();
  const { mode, toggleMode } = useFinanceViewMode();
  const branches = useMemo(() => activeWorkspace?.branches ?? [], [activeWorkspace]);

  const [tab, setTab] = useState<'CLIENTS' | 'PLANS' | 'CONTRACTS'>('CLIENTS');
  const [customers, setCustomers] = useState<CustomerListItemDto[]>([]);
  const [plans, setPlans] = useState<Array<Record<string, unknown>>>([]);
  const [contracts, setContracts] = useState<Array<Record<string, unknown>>>([]);
  const [taxCodes, setTaxCodes] = useState<Array<{ id: string; code: string; name: string }>>([]);
  const [q, setQ] = useState('');
  const [loading, setLoading] = useState(true);
  const [errorText, setErrorText] = useState<string | null>(null);

  // Client 360 Drawer + Portal Invite + QR Card
  const [selected360, setSelected360] = useState<Record<string, unknown> | null>(null);
  const [c360Tab, setC360Tab] = useState<'OVERVIEW' | 'INVOICES' | 'PAYMENTS' | 'TIMELINE'>('OVERVIEW');
  const [commDate, setCommDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [commAmt, setCommAmt] = useState('');
  const [commNote, setCommNote] = useState('');
  const [inviteOut, setInviteOut] = useState<{ inviteToken: string; expiresAt: string } | null>(null);
  const [cardOut, setCardOut] = useState<{ qrPayload: string; shortCode: string; qrSvg: string; expiresAt: string } | null>(null);

  // Plan Versioning Modal
  const [verPlanId, setVerPlanId] = useState<string | null>(null);
  const [verPrice, setVerPrice] = useState('');
  const [verSummary, setVerSummary] = useState('');

  // Contract Lifecycle Drawer
  const [contractDetail, setContractDetail] = useState<ContractDetailDto | null>(null);
  const [lcAction, setLcAction] = useState<'RENEW' | 'FREEZE' | 'EXTEND' | 'CHANGE' | 'CANCEL' | 'BENEFICIARY'>('RENEW');
  const [lcBusy, setLcBusy] = useState(false);
  const [rnKind, setRnKind] = useState<'EARLY' | 'ON_EXPIRY' | 'LATE'>('EARLY');
  const [rnPlanId, setRnPlanId] = useState('');
  const [frStart, setFrStart] = useState(() => new Date().toISOString().slice(0, 10));
  const [frEnd, setFrEnd] = useState(() => new Date(Date.now() + 9 * 86400000).toISOString().slice(0, 10));
  const [frFee, setFrFee] = useState('0.00');
  const [frPauseRev, setFrPauseRev] = useState(true);
  const [frReason, setFrReason] = useState('Travel freeze request');
  const [ufDate, setUfDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [exType, setExType] = useState<'COMPLIMENTARY' | 'PAID'>('COMPLIMENTARY');
  const [exDays, setExDays] = useState('7');
  const [exAmt, setExAmt] = useState('500.00');
  const [exReason, setExReason] = useState('Goodwill facility compensation');
  const [chPlanId, setChPlanId] = useState('');
  const [chDate, setChDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [chReason, setChReason] = useState('Member plan upgrade/downgrade');
  const [chPreview, setChPreview] = useState<Awaited<ReturnType<typeof operationsApi.previewPlanChange>> | null>(null);
  const [cnDate, setCnDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [cnAction, setCnAction] = useState<'STOP_IMMEDIATE' | 'END_OF_TERM'>('STOP_IMMEDIATE');
  const [cnCat, setCnCat] = useState('RELOCATION');
  const [cnDetail, setCnDetail] = useState('Relocated out of city');
  const [cnRefund, setCnRefund] = useState('0.00');
  const [cnIssueCn, setCnIssueCn] = useState(false);
  const [benCustId, setBenCustId] = useState('');

  // New Customer Modal
  const [custOpen, setCustOpen] = useState(false);
  const [cName, setCName] = useState('');
  const [cPhone, setCPhone] = useState('');
  const [cEmail, setCEmail] = useState('');
  const [cBranchId, setCBranchId] = useState('');
  const [cConsent, setCConsent] = useState(false);
  const [dupWarnings, setDupWarnings] = useState<Array<{ id: string; customerCode: string; fullName: string; phone: string | null }>>([]);
  const [custBusy, setCustBusy] = useState(false);

  // New Plan Modal
  const [planOpen, setPlanOpen] = useState(false);
  const [pCode, setPCode] = useState('');
  const [pName, setPName] = useState('');
  const [pKind, setPKind] = useState('QUARTERLY');
  const [pDays, setPDays] = useState('90');
  const [pMonths, setPMonths] = useState('3');
  const [pPrice, setPPrice] = useState('');
  const [pRecog, setPRecog] = useState<'MONTHLY_PRORATED' | 'IMMEDIATE' | 'DAILY_PRORATED'>('MONTHLY_PRORATED');
  const [pPartialOk, setPPartialOk] = useState(false);
  const [pTaxMode, setPTaxMode] = useState<'NONE' | 'EXCLUSIVE' | 'INCLUSIVE'>('NONE');
  const [pTaxCodeId, setPTaxCodeId] = useState('');
  const [planBusy, setPlanBusy] = useState(false);

  // New Contract Modal
  const [ctrOpen, setCtrOpen] = useState(false);
  const [ctrCustId, setCtrCustId] = useState('');
  const [ctrPlanId, setCtrPlanId] = useState('');
  const [ctrBranchId, setCtrBranchId] = useState('');
  const [ctrStartDate, setCtrStartDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [ctrBusy, setCtrBusy] = useState(false);

  const entityId = activeLegalEntityId || activeWorkspace?.legalEntities[0]?.id || '';

  const loadAll = useCallback(async () => {
    if (!authenticated || !activeOrgId || !hasPermission('CUSTOMER_READ')) return;
    setLoading(true);
    setErrorText(null);
    try {
      const [custs, pls, ctrs, metaRes] = await Promise.all([
        financeApi.listCustomers(activeOrgId, { branchId: activeBranchId || undefined, q: q.trim() || undefined }),
        hasPermission('BILLING_READ') ? financeApi.listPlans(activeOrgId, entityId || undefined) : Promise.resolve([]),
        hasPermission('BILLING_READ') ? financeApi.listContracts(activeOrgId, { legalEntityId: entityId || undefined, branchId: activeBranchId || undefined }) : Promise.resolve([]),
        hasPermission('ACCOUNTING_READ')
          ? accountingApi.getSettingsAndMetadata(activeOrgId, entityId || undefined)
          : Promise.resolve({ taxCodes: [] as Array<{ id: string; code: string; name: string }> }),
      ]);
      const txs = metaRes.taxCodes;
      setCustomers(custs);
      setPlans(pls);
      setContracts(ctrs);
      setTaxCodes(txs);
      if (!cBranchId) setCBranchId(activeBranchId || branches[0]?.id || '');
      if (!ctrBranchId) setCtrBranchId(activeBranchId || branches[0]?.id || '');
      if (!ctrCustId && custs[0]) setCtrCustId(custs[0].id);
      if (!ctrPlanId && pls[0]) setCtrPlanId(String(pls[0].id));
      if (!pTaxCodeId && txs[0]) setPTaxCodeId(txs[0].id);
    } catch (err: unknown) {
      setErrorText(err instanceof ApiClientError ? err.message : 'Failed to load members & plans.');
    } finally {
      setLoading(false);
    }
  }, [authenticated, activeOrgId, activeBranchId, entityId, hasPermission, q, branches, cBranchId, ctrBranchId, ctrCustId, ctrPlanId, pTaxCodeId]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const checkPhoneDuplicates = async (val: string) => {
    setCPhone(val);
    const digits = val.replace(/[^\d]/g, '');
    if (digits.length >= 6 && activeOrgId) {
      try {
        const res = await financeApi.checkDuplicatePhone(activeOrgId, digits);
        setDupWarnings(res);
      } catch {
        setDupWarnings([]);
      }
    } else {
      setDupWarnings([]);
    }
  };

  const handleCreateCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    setCustBusy(true);
    try {
      const out = await financeApi.createCustomer(activeOrgId, {
        homeBranchId: cBranchId || undefined,
        fullName: cName,
        phone: cPhone || undefined,
        email: cEmail || undefined,
        preferredContact: cConsent ? 'WHATSAPP' : 'NONE',
        communicationConsent: cConsent,
      });
      pushToast(
        out.duplicatePhoneWarnings.length > 0
          ? `Client ${out.customer.customerCode} created (shared household phone warning logged, kept separate).`
          : `Client ${out.customer.customerCode} created.`,
        'success',
      );
      setCustOpen(false);
      setCName('');
      setCPhone('');
      setCEmail('');
      setDupWarnings([]);
      loadAll();
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : 'Failed to create client.', 'error');
    } finally {
      setCustBusy(false);
    }
  };

  const openCustomer360 = async (customerId: string) => {
    try {
      const res = await financeApi.getCustomer360(activeOrgId, customerId);
      setSelected360(res);
      setInviteOut(null);
      setCardOut(null);
      setC360Tab('OVERVIEW');
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : 'Failed to load Client 360.', 'error');
    }
  };

  const openContractLifecycle = async (contractId: string) => {
    try {
      const res = await operationsApi.getContractDetail(activeOrgId, contractId);
      setContractDetail(res);
      setChPreview(null);
      if (plans[0]) {
        setRnPlanId(res.plan?.id ?? String(plans[0].id));
        setChPlanId(String(plans[0].id));
      }
      if (customers[0]) setBenCustId(customers[0].id);
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : 'Failed to load contract lifecycle.', 'error');
    }
  };

  const handleMintInvite = async (customerId: string) => {
    try {
      const res = await operationsApi.createInvitation(activeOrgId, customerId, { expiresInHours: 72 });
      setInviteOut({ inviteToken: res.inviteToken, expiresAt: res.expiresAt });
      pushToast('Single-use FORGE Member Portal invite generated.', 'success');
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : 'Failed to issue invitation.', 'error');
    }
  };

  const handleIssueCardPass = async (customerId: string) => {
    try {
      const res = await operationsApi.issueAccessToken(activeOrgId, customerId, { ttlMinutes: 30 });
      setCardOut({ qrPayload: res.qrPayload, shortCode: res.shortCode, qrSvg: res.qrSvg, expiresAt: res.expiresAt });
      pushToast(`Digital QR pass minted (${res.shortCode}).`, 'success');
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : 'Could not issue pass (check contract status).', 'error');
    }
  };

  const handleCreatePlanVersion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!verPlanId) return;
    try {
      await operationsApi.updatePlanVersion(activeOrgId, verPlanId, {
        pricePaiseStr: decimalToPaiseStr(verPrice),
        changeSummary: verSummary || 'Updated tariff version',
      });
      pushToast('New immutable plan version created (existing contracts preserved).', 'success');
      setVerPlanId(null);
      setVerPrice('');
      setVerSummary('');
      loadAll();
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : 'Failed to update plan version.', 'error');
    }
  };

  const handleAddCommitment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected360) return;
    const overview = selected360.overview as { id: string };
    try {
      await financeApi.addCommitment(activeOrgId, overview.id, {
        promisedDate: commDate,
        promisedAmountPaiseStr: decimalToPaiseStr(commAmt),
        note: commNote,
      });
      pushToast('Collection commitment recorded.', 'success');
      setCommAmt('');
      setCommNote('');
      openCustomer360(overview.id);
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : (err as Error).message, 'error');
    }
  };

  const handleCreatePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!entityId) return;
    setPlanBusy(true);
    try {
      await financeApi.createPlan(activeOrgId, {
        legalEntityId: entityId,
        code: pCode,
        name: pName,
        planKind: pKind,
        durationDays: Number(pDays),
        durationMonths: pMonths ? Number(pMonths) : undefined,
        pricePaiseStr: decimalToPaiseStr(pPrice),
        recognitionPolicy: pRecog,
        allowPartialActivation: pPartialOk,
        taxMode: pTaxMode,
        taxCodeId: pTaxMode !== 'NONE' ? pTaxCodeId : undefined,
      });
      pushToast('Membership plan saved.', 'success');
      setPlanOpen(false);
      setPCode('');
      setPName('');
      setPPrice('');
      loadAll();
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : (err as Error).message, 'error');
    } finally {
      setPlanBusy(false);
    }
  };

  const handleCreateContract = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!entityId) return;
    setCtrBusy(true);
    try {
      await financeApi.createContract(activeOrgId, {
        legalEntityId: entityId,
        branchId: ctrBranchId || activeBranchId || branches[0]?.id,
        customerId: ctrCustId,
        planId: ctrPlanId,
        startDate: ctrStartDate,
        createDraftInvoice: true,
      });
      pushToast('Membership contract & draft invoice created.', 'success');
      setCtrOpen(false);
      loadAll();
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : 'Contract creation failed.', 'error');
    } finally {
      setCtrBusy(false);
    }
  };

  const custCols: TableColumn<CustomerListItemDto>[] = [
    { key: 'code', header: 'Code', render: (c) => <strong>{c.customerCode}</strong> },
    {
      key: 'name',
      header: 'Client Name',
      render: (c) => (
        <div>
          <div style={{ fontWeight: 700 }}>{c.fullName}</div>
          <div style={{ fontSize: 11, color: 'var(--forge-ink-muted)' }}>
            {c.phone ?? 'No phone'}{c.homeBranch ? ` • ${c.homeBranch.name}` : ''}
          </div>
        </div>
      ),
    },
    {
      key: 'mem',
      header: 'Membership',
      render: (c) =>
        c.latestMembership ? (
          <div>
            <div style={{ fontWeight: 600 }}>{c.latestMembership.planName}</div>
            <div style={{ fontSize: 11, color: 'var(--forge-ink-muted)' }}>
              {c.latestMembership.status} • Ends {c.latestMembership.endDate}
            </div>
          </div>
        ) : (
          <span style={{ color: 'var(--forge-ink-muted)' }}>None</span>
        ),
    },
    {
      key: 'ar',
      header: 'Due / Advance',
      align: 'right',
      render: (c) => (
        <div className="tabular-nums">
          <strong>{formatMinorUnits(c.outstandingBalance)}</strong>
          {BigInt(c.unallocatedAdvance.amountPaiseStr ?? '0') > 0n ? (
            <div style={{ fontSize: 11, color: 'var(--forge-ink-muted)' }}>
              Adv: {formatMinorUnits(c.unallocatedAdvance)}
            </div>
          ) : null}
        </div>
      ),
    },
    {
      key: 'act',
      header: '',
      align: 'right',
      render: (c) => (
        <button type="button" className="forge-btn-primary" style={{ padding: '4px 10px', fontSize: 11 }} onClick={() => openCustomer360(c.id)}>
          Client 360
        </button>
      ),
    },
  ];

  return (
    <OwnerShell title="Members Directory & Membership Plans" breadcrumbLabel="Members">
      <FinanceSubNav
        mode={mode}
        onToggleMode={toggleMode}
        rightSlot={
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {hasPermission('CUSTOMER_CREATE') ? (
              <button type="button" className="forge-btn-primary" style={{ fontSize: 12, padding: '7px 12px', display: 'inline-flex', alignItems: 'center', gap: 6 }} onClick={() => setCustOpen(true)}>
                <Plus size={14} /> Add Client
              </button>
            ) : null}
            {hasPermission('PLAN_MANAGE') ? (
              <button type="button" className="forge-btn-secondary" style={{ fontSize: 12, padding: '7px 12px' }} onClick={() => setPlanOpen(true)}>
                + Membership Plan
              </button>
            ) : null}
            {hasPermission('BILLING_WRITE') ? (
              <button type="button" className="forge-btn-secondary" style={{ fontSize: 12, padding: '7px 12px' }} onClick={() => setCtrOpen(true)}>
                + Assign Plan Contract
              </button>
            ) : null}
          </div>
        }
      />

      {!hasPermission('CUSTOMER_READ') ? (
        <DeniedState title="Members Access Denied" description="Requires CUSTOMER_READ permission." />
      ) : errorText ? (
        <ErrorState message={errorText} onRetry={loadAll} />
      ) : loading && customers.length === 0 ? (
        <div className="forge-card" style={{ padding: 28, fontWeight: 700 }}>Loading clients & plans...</div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', gap: 8 }}>
              {(['CLIENTS', 'PLANS', 'CONTRACTS'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTab(t)}
                  className={tab === t ? 'forge-btn-primary' : 'forge-btn-secondary'}
                  style={{ padding: '7px 14px', fontSize: 12 }}
                >
                  {t === 'CLIENTS' ? `Clients (${customers.length})` : t === 'PLANS' ? `Plans (${plans.length})` : `Contracts (${contracts.length})`}
                </button>
              ))}
            </div>
            {tab === 'CLIENTS' ? <SearchField value={q} onChange={setQ} placeholder="Search name, code, phone..." /> : null}
          </div>

          {tab === 'CLIENTS' ? (
            <DataTable
              rows={customers}
              columns={custCols}
              rowKey={(c) => c.id}
              emptyTitle="No gym clients registered yet"
              emptyDescription="Register your first member profile (supports household shared-phone warnings & FORGE Member Privacy Firewall)."
            />
          ) : null}

          {tab === 'PLANS' ? (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 14 }}>
              {plans.map((p) => (
                <div key={String(p.id)} className="forge-card" style={{ padding: 16 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <strong style={{ fontSize: 15 }}>{String(p.name)}</strong>
                    <StatusBadge status="ACTIVE" label={String(p.planKind)} />
                  </div>
                  <div style={{ fontSize: 22, fontWeight: 900, marginTop: 8 }} className="tabular-nums">
                    {formatMinorUnits(p.price as { amountDecimal: string })}
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--forge-ink-muted)', marginTop: 6 }}>
                    {String(p.durationDays)} days • {String(p.recognitionPolicy)} • Partial Activation: {p.allowPartialActivation ? 'Allowed' : 'Strict Paid'}
                  </div>
                  {hasPermission('PLAN_MANAGE') ? (
                    <div style={{ marginTop: 10 }}>
                      <button
                        type="button"
                        className="forge-btn-secondary"
                        style={{ fontSize: 11, padding: '4px 10px' }}
                        onClick={() => {
                          setVerPlanId(String(p.id));
                          setVerPrice((p.price as { amountDecimal: string }).amountDecimal);
                        }}
                      >
                        New Plan Version
                      </button>
                    </div>
                  ) : null}
                </div>
              ))}
            </div>
          ) : null}

          {tab === 'CONTRACTS' ? (
            <div className="forge-card" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
              {contracts.length === 0 ? (
                <div style={{ fontSize: 13, color: 'var(--forge-ink-muted)' }}>No membership contracts issued yet.</div>
              ) : (
                contracts.map((c) => {
                  const cust = c.customer as { fullName: string; customerCode: string };
                  return (
                    <div key={String(c.id)} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: 10, borderRadius: 10, border: '1px solid var(--forge-border)', fontSize: 12, flexWrap: 'wrap', gap: 8 }}>
                      <div>
                        <strong>{String(c.contractNumber)}</strong> — {cust.fullName} • {String(c.planName)}
                        <div style={{ color: 'var(--forge-ink-muted)' }}>
                          {String(c.startDate)} → {String(c.endDate)} • Payment: {String(c.paymentStatus)}
                        </div>
                      </div>
                      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                        <StatusBadge status={c.status === 'ACTIVE' ? 'ACTIVE' : 'SETUP'} label={String(c.status)} />
                        {hasPermission('MEMBERSHIP_LIFECYCLE_READ') ? (
                          <button type="button" className="forge-btn-primary" style={{ fontSize: 11, padding: '4px 10px' }} onClick={() => openContractLifecycle(String(c.id))}>
                            Lifecycle
                          </button>
                        ) : null}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          ) : null}
        </div>
      )}

      <Drawer open={Boolean(selected360)} title="Client 360 Profile" onClose={() => setSelected360(null)}>
        {selected360 ? (() => {
          const ov = selected360.overview as Record<string, unknown>;
          const sum = selected360.summary as Record<string, { amountDecimal: string }>;
          const invs = selected360.invoices as Array<Record<string, unknown>>;
          const pays = selected360.payments as Array<Record<string, unknown>>;
          const timeline = selected360.activityTimeline as Array<{ at: string; title: string; detail: string }>;
          return (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12, fontSize: 12 }}>
              <div className="forge-card" style={{ padding: 12 }}>
                <div style={{ fontWeight: 900, fontSize: 15 }}>{String(ov.fullName)} ({String(ov.customerCode)})</div>
                <div style={{ color: 'var(--forge-ink-muted)', marginTop: 2 }}>{String(ov.phone ?? 'No phone')} • {String(ov.email ?? 'No email')}</div>
                <div style={{ display: 'flex', gap: 6, marginTop: 8, alignItems: 'center', padding: 6, borderRadius: 8, backgroundColor: 'var(--forge-surface-muted)' }}>
                  <ShieldCheck size={14} /> <span>Private workouts, food logs & /space chats firewalled.</span>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <div className="forge-card" style={{ padding: 10 }}>
                  <div style={{ fontSize: 10, fontWeight: 800, color: 'var(--forge-ink-muted)' }}>OUTSTANDING AR</div>
                  <strong style={{ fontSize: 16 }}>{formatMinorUnits(sum.outstandingBalance)}</strong>
                </div>
                <div className="forge-card" style={{ padding: 10 }}>
                  <div style={{ fontSize: 10, fontWeight: 800, color: 'var(--forge-ink-muted)' }}>ADVANCES (2120)</div>
                  <strong style={{ fontSize: 16 }}>{formatMinorUnits(sum.unallocatedAdvance)}</strong>
                </div>
              </div>

              <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                {(['OVERVIEW', 'INVOICES', 'PAYMENTS', 'TIMELINE'] as const).map((st) => (
                  <button key={st} type="button" className={c360Tab === st ? 'forge-btn-primary' : 'forge-btn-secondary'} style={{ padding: '4px 9px', fontSize: 11 }} onClick={() => setC360Tab(st)}>
                    {st}
                  </button>
                ))}
              </div>

              {c360Tab === 'OVERVIEW' ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div className="forge-card" style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <strong>Member App Portal & Digital Card</strong>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      {hasPermission('MEMBERSHIP_LIFECYCLE_WRITE') && !ov.linkedUserId ? (
                        <button type="button" className="forge-btn-primary" style={{ fontSize: 11, padding: '5px 10px' }} onClick={() => handleMintInvite(String(ov.id))}>
                          Issue Portal Invite Token
                        </button>
                      ) : null}
                      {hasPermission('ATTENDANCE_CHECKIN') ? (
                        <button type="button" className="forge-btn-secondary" style={{ fontSize: 11, padding: '5px 10px' }} onClick={() => handleIssueCardPass(String(ov.id))}>
                          Mint QR Entry Pass
                        </button>
                      ) : null}
                    </div>
                    {inviteOut ? (
                      <div style={{ padding: 8, borderRadius: 8, backgroundColor: 'var(--forge-surface-muted)', wordBreak: 'break-all' }}>
                        <div><strong>Invite Token:</strong> <code>{inviteOut.inviteToken}</code></div>
                        <div style={{ fontSize: 10, color: 'var(--forge-ink-muted)' }}>Expires {inviteOut.expiresAt.slice(0, 16)} • Share explicitly with member</div>
                      </div>
                    ) : null}
                    {cardOut ? (
                      <div style={{ padding: 8, borderRadius: 8, border: '1px solid var(--forge-border)', display: 'flex', gap: 12, alignItems: 'center' }}>
                        <img
                          src={`data:image/svg+xml;utf8,${encodeURIComponent(cardOut.qrSvg)}`}
                          alt={`Digital card ${cardOut.shortCode}`}
                          style={{ width: 84, height: 84, flexShrink: 0, borderRadius: 6, backgroundColor: '#ffffff' }}
                        />
                        <div style={{ fontSize: 11, minWidth: 0 }}>
                          <strong>Code: {cardOut.shortCode}</strong>
                          <div style={{ color: 'var(--forge-ink-muted)', wordBreak: 'break-all' }}>{cardOut.qrPayload}</div>
                        </div>
                      </div>
                    ) : null}
                  </div>

                  <form onSubmit={handleAddCommitment} className="forge-card" style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <strong>Log Collection Commitment</strong>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                      <input type="date" className="forge-input" value={commDate} onChange={(e) => setCommDate(e.target.value)} required />
                      <input className="forge-input" placeholder="Amount INR" value={commAmt} onChange={(e) => setCommAmt(e.target.value)} required />
                    </div>
                    <input className="forge-input" placeholder="Promised payment note" value={commNote} onChange={(e) => setCommNote(e.target.value)} required />
                    <button type="submit" className="forge-btn-secondary" style={{ fontSize: 11 }}>Save Commitment</button>
                  </form>
                </div>
              ) : null}

              {c360Tab === 'INVOICES' ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {invs.map((i) => (
                    <div key={String(i.id)} style={{ padding: 8, borderRadius: 8, border: '1px solid var(--forge-border)', display: 'flex', justifyContent: 'space-between' }}>
                      <div><strong>{String(i.invoiceNumber ?? i.draftNumber)}</strong> ({String(i.paymentStatus)})<div style={{ fontSize: 11, color: 'var(--forge-ink-muted)' }}>Due {String(i.dueDate)}</div></div>
                      <strong>{formatMinorUnits(i.outstanding as { amountDecimal: string })}</strong>
                    </div>
                  ))}
                </div>
              ) : null}

              {c360Tab === 'PAYMENTS' ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {pays.map((p) => (
                    <div key={String(p.id)} style={{ padding: 8, borderRadius: 8, border: '1px solid var(--forge-border)', display: 'flex', justifyContent: 'space-between' }}>
                      <div><strong>{String(p.paymentNumber ?? 'PENDING')}</strong> ({String(p.paymentMethod)})<div style={{ fontSize: 11, color: 'var(--forge-ink-muted)' }}>{String(p.paymentDate)} • {String(p.receiptNumber ?? '')}</div></div>
                      <strong>{formatMinorUnits(p.amount as { amountDecimal: string })}</strong>
                    </div>
                  ))}
                </div>
              ) : null}

              {c360Tab === 'TIMELINE' ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {timeline.map((t, idx) => (
                    <div key={idx} style={{ padding: 8, borderRadius: 8, backgroundColor: 'var(--forge-surface-muted)' }}>
                      <strong>{t.title}</strong>
                      <div style={{ color: 'var(--forge-ink-muted)' }}>{t.detail}</div>
                    </div>
                  ))}
                </div>
              ) : null}
            </div>
          );
        })() : null}
      </Drawer>

      <Modal open={custOpen} title="Register Gym Client" onClose={() => setCustOpen(false)}>
        <form onSubmit={handleCreateCustomer} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <label style={{ fontSize: 12, fontWeight: 700 }}>Full Name<input className="forge-input" style={{ marginTop: 4 }} value={cName} onChange={(e) => setCName(e.target.value)} required /></label>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <label style={{ fontSize: 12, fontWeight: 700 }}>Phone<input className="forge-input" style={{ marginTop: 4 }} value={cPhone} onChange={(e) => checkPhoneDuplicates(e.target.value)} placeholder="+919876543210" /></label>
            <label style={{ fontSize: 12, fontWeight: 700 }}>Email<input className="forge-input" style={{ marginTop: 4 }} value={cEmail} onChange={(e) => setCEmail(e.target.value)} /></label>
          </div>
          {dupWarnings.length > 0 ? (
            <div style={{ padding: 10, borderRadius: 10, backgroundColor: 'var(--forge-surface-muted)', border: '1px solid var(--forge-warning)', fontSize: 12 }}>
              <div style={{ display: 'flex', gap: 6, alignItems: 'center', fontWeight: 800, color: 'var(--forge-warning)' }}>
                <AlertTriangle size={14} /> Household / Shared Phone Detected
              </div>
              <div style={{ marginTop: 4 }}>
                Matches: {dupWarnings.map((d) => `${d.fullName} (${d.customerCode})`).join(', ')}. Saving keeps both profiles strictly separate without merging.
              </div>
            </div>
          ) : null}
          <label style={{ fontSize: 12, fontWeight: 700 }}>
            Home Branch
            <select className="forge-select" style={{ marginTop: 4 }} value={cBranchId} onChange={(e) => setCBranchId(e.target.value)}>
              {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          </label>
          <label style={{ fontSize: 12, display: 'flex', gap: 8, alignItems: 'center', fontWeight: 700 }}>
            <input type="checkbox" checked={cConsent} onChange={(e) => setCConsent(e.target.checked)} />
            Member opted in to billing notices
          </label>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
            <button type="button" className="forge-btn-secondary" onClick={() => setCustOpen(false)}>Cancel</button>
            <button type="submit" className="forge-btn-primary" disabled={custBusy}>{custBusy ? 'Saving...' : 'Create Client'}</button>
          </div>
        </form>
      </Modal>

      <Modal open={planOpen} title="Create Membership Plan" onClose={() => setPlanOpen(false)}>
        <form onSubmit={handleCreatePlan} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: 10 }}>
            <label style={{ fontSize: 12, fontWeight: 700 }}>Code<input className="forge-input" style={{ marginTop: 4 }} value={pCode} onChange={(e) => setPCode(e.target.value)} placeholder="QTR-3M" required /></label>
            <label style={{ fontSize: 12, fontWeight: 700 }}>Plan Name<input className="forge-input" style={{ marginTop: 4 }} value={pName} onChange={(e) => setPName(e.target.value)} placeholder="3-Month Transformation" required /></label>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8 }}>
            <label style={{ fontSize: 12, fontWeight: 700 }}>
              Kind
              <select className="forge-select" style={{ marginTop: 4 }} value={pKind} onChange={(e) => setPKind(e.target.value)}>
                <option value="DAY_PASS">Day Pass</option>
                <option value="MONTHLY">Monthly</option>
                <option value="QUARTERLY">Quarterly</option>
                <option value="ANNUAL">Annual</option>
                <option value="PT_PACKAGE">PT Package</option>
                <option value="GROUP_CLASS">Group Class</option>
              </select>
            </label>
            <label style={{ fontSize: 12, fontWeight: 700 }}>Days<input className="forge-input" style={{ marginTop: 4 }} value={pDays} onChange={(e) => setPDays(e.target.value)} required /></label>
            <label style={{ fontSize: 12, fontWeight: 700 }}>Months<input className="forge-input" style={{ marginTop: 4 }} value={pMonths} onChange={(e) => setPMonths(e.target.value)} /></label>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <label style={{ fontSize: 12, fontWeight: 700 }}>Price (INR)<input className="forge-input" style={{ marginTop: 4 }} value={pPrice} onChange={(e) => setPPrice(e.target.value)} placeholder="6000.00" required /></label>
            <label style={{ fontSize: 12, fontWeight: 700 }}>
              Revenue Recognition
              <select className="forge-select" style={{ marginTop: 4 }} value={pRecog} onChange={(e) => setPRecog(e.target.value as typeof pRecog)}>
                <option value="MONTHLY_PRORATED">Monthly Prorated (Deferred 2110)</option>
                <option value="IMMEDIATE">Immediate</option>
                <option value="DAILY_PRORATED">Daily Prorated</option>
              </select>
            </label>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <label style={{ fontSize: 12, fontWeight: 700 }}>
              Tax Mode
              <select className="forge-select" style={{ marginTop: 4 }} value={pTaxMode} onChange={(e) => setPTaxMode(e.target.value as typeof pTaxMode)}>
                <option value="NONE">No Tax (0%)</option>
                <option value="EXCLUSIVE">GST Exclusive</option>
                <option value="INCLUSIVE">GST Inclusive</option>
              </select>
            </label>
            {pTaxMode !== 'NONE' ? (
              <label style={{ fontSize: 12, fontWeight: 700 }}>
                Tax Code
                <select className="forge-select" style={{ marginTop: 4 }} value={pTaxCodeId} onChange={(e) => setPTaxCodeId(e.target.value)}>
                  {taxCodes.map((tc) => <option key={tc.id} value={tc.id}>{tc.code} ({tc.name})</option>)}
                </select>
              </label>
            ) : <div />}
          </div>
          <label style={{ fontSize: 12, display: 'flex', gap: 8, alignItems: 'center', fontWeight: 700 }}>
            <input type="checkbox" checked={pPartialOk} onChange={(e) => setPPartialOk(e.target.checked)} />
            Allow membership activation on partial payment
          </label>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
            <button type="button" className="forge-btn-secondary" onClick={() => setPlanOpen(false)}>Cancel</button>
            <button type="submit" className="forge-btn-primary" disabled={planBusy}>{planBusy ? 'Saving...' : 'Save Plan'}</button>
          </div>
        </form>
      </Modal>

      <Modal open={ctrOpen} title="Assign Membership Plan Contract" onClose={() => setCtrOpen(false)}>
        <form onSubmit={handleCreateContract} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <label style={{ fontSize: 12, fontWeight: 700 }}>
            Client
            <select className="forge-select" style={{ marginTop: 4 }} value={ctrCustId} onChange={(e) => setCtrCustId(e.target.value)} required>
              {customers.map((c) => <option key={c.id} value={c.id}>{c.fullName} ({c.customerCode})</option>)}
            </select>
          </label>
          <label style={{ fontSize: 12, fontWeight: 700 }}>
            Plan
            <select className="forge-select" style={{ marginTop: 4 }} value={ctrPlanId} onChange={(e) => setCtrPlanId(e.target.value)} required>
              {plans.map((p) => <option key={String(p.id)} value={String(p.id)}>{String(p.name)}</option>)}
            </select>
          </label>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <label style={{ fontSize: 12, fontWeight: 700 }}>
              Branch
              <select className="forge-select" style={{ marginTop: 4 }} value={ctrBranchId} onChange={(e) => setCtrBranchId(e.target.value)} required>
                {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
            </label>
            <label style={{ fontSize: 12, fontWeight: 700 }}>Start Date<input type="date" className="forge-input" style={{ marginTop: 4 }} value={ctrStartDate} onChange={(e) => setCtrStartDate(e.target.value)} required /></label>
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
            <button type="button" className="forge-btn-secondary" onClick={() => setCtrOpen(false)}>Cancel</button>
            <button type="submit" className="forge-btn-primary" disabled={ctrBusy}>{ctrBusy ? 'Creating...' : 'Create Contract & Draft Invoice'}</button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(verPlanId)} title="Create Immutable Plan Version" onClose={() => setVerPlanId(null)}>
        <form onSubmit={handleCreatePlanVersion} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <label style={{ fontSize: 12, fontWeight: 700 }}>New Price (INR)<input className="forge-input" style={{ marginTop: 4 }} value={verPrice} onChange={(e) => setVerPrice(e.target.value)} required /></label>
          <label style={{ fontSize: 12, fontWeight: 700 }}>Change Summary<input className="forge-input" style={{ marginTop: 4 }} value={verSummary} onChange={(e) => setVerSummary(e.target.value)} placeholder="Q1 tariff revision" /></label>
          <button type="submit" className="forge-btn-primary">Publish New Version</button>
        </form>
      </Modal>

      <Drawer open={Boolean(contractDetail)} title={contractDetail ? `Contract ${contractDetail.contractNumber}` : 'Contract Lifecycle'} onClose={() => setContractDetail(null)}>
        {contractDetail ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12, fontSize: 12 }}>
            <div className="forge-card" style={{ padding: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong>{contractDetail.customer.fullName} — {contractDetail.planName} (v{contractDetail.versionNumber})</strong>
                <StatusBadge status={contractDetail.status === 'ACTIVE' ? 'ACTIVE' : 'SETUP'} label={contractDetail.status} />
              </div>
              <div style={{ color: 'var(--forge-ink-muted)', marginTop: 4 }}>
                Term: {contractDetail.startDate} → {contractDetail.endDate} (Orig {contractDetail.originalEndDate})
              </div>
              <div style={{ color: 'var(--forge-ink-muted)', marginTop: 2 }}>
                Frozen: {contractDetail.totalFrozenDays}/{contractDetail.maxFreezeDays}d • Extended: {contractDetail.totalExtendedDays}d • Seats: {contractDetail.beneficiaries.length}/{contractDetail.seatLimit}
              </div>
            </div>

            {hasPermission('MEMBERSHIP_LIFECYCLE_WRITE') ? (
              <div className="forge-card" style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                  {(['RENEW', 'FREEZE', 'EXTEND', 'CHANGE', 'CANCEL', 'BENEFICIARY'] as const).map((a) => (
                    <button key={a} type="button" className={lcAction === a ? 'forge-btn-primary' : 'forge-btn-secondary'} style={{ padding: '4px 8px', fontSize: 10 }} onClick={() => setLcAction(a)}>
                      {a}
                    </button>
                  ))}
                </div>

                {lcAction === 'RENEW' ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <select className="forge-select" value={rnKind} onChange={(e) => setRnKind(e.target.value as typeof rnKind)}>
                      <option value="EARLY">Early Renewal (Chains End + 1)</option>
                      <option value="ON_EXPIRY">On Expiry</option>
                      <option value="LATE">Late Renewal (Today)</option>
                    </select>
                    <select className="forge-select" value={rnPlanId} onChange={(e) => setRnPlanId(e.target.value)}>
                      {plans.map((p) => <option key={String(p.id)} value={String(p.id)}>{String(p.name)}</option>)}
                    </select>
                    <button type="button" className="forge-btn-primary" disabled={lcBusy} onClick={async () => {
                      setLcBusy(true);
                      try {
                        const out = await operationsApi.renewContract(activeOrgId, contractDetail.id, { planId: rnPlanId, renewalKind: rnKind });
                        setContractDetail(out.contract);
                        pushToast(`Renewed into ${out.contract.contractNumber}`, 'success');
                        loadAll();
                      } catch (e: unknown) { pushToast((e as Error).message, 'error'); }
                      finally { setLcBusy(false); }
                    }}>Confirm Renewal</button>
                  </div>
                ) : null}

                {lcAction === 'FREEZE' ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {contractDetail.status === 'FROZEN' ? (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                        <input type="date" className="forge-input" value={ufDate} onChange={(e) => setUfDate(e.target.value)} />
                        <button type="button" className="forge-btn-primary" disabled={lcBusy} onClick={async () => {
                          setLcBusy(true);
                          try {
                            const out = await operationsApi.unfreezeContract(activeOrgId, contractDetail.id, { actualEndDate: ufDate });
                            setContractDetail(out.contract);
                            pushToast(`Unfrozen (+${out.unfrozenDaysApplied}d extended once).`, 'success');
                            loadAll();
                          } catch (e: unknown) { pushToast((e as Error).message, 'error'); }
                          finally { setLcBusy(false); }
                        }}>Unfreeze & Shift Dates</button>
                      </div>
                    ) : (
                      <>
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                          <input type="date" className="forge-input" value={frStart} onChange={(e) => setFrStart(e.target.value)} />
                          <input type="date" className="forge-input" value={frEnd} onChange={(e) => setFrEnd(e.target.value)} />
                        </div>
                        <input className="forge-input" value={frFee} onChange={(e) => setFrFee(e.target.value)} placeholder="Freeze fee INR (e.g. 500.00 or 0.00)" />
                        <input className="forge-input" value={frReason} onChange={(e) => setFrReason(e.target.value)} placeholder="Freeze reason" />
                        <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                          <input type="checkbox" checked={frPauseRev} onChange={(e) => setFrPauseRev(e.target.checked)} />
                          Pause future deferred revenue recognition during freeze
                        </label>
                        <button type="button" className="forge-btn-primary" disabled={lcBusy} onClick={async () => {
                          setLcBusy(true);
                          try {
                            const out = await operationsApi.freezeContract(activeOrgId, contractDetail.id, { startDate: frStart, plannedEndDate: frEnd, freezeFeePaiseStr: decimalToPaiseStr(frFee), pauseRevenueRecognition: frPauseRev, reason: frReason });
                            setContractDetail(out.contract);
                            pushToast('Membership frozen cleanly.', 'success');
                            loadAll();
                          } catch (e: unknown) { pushToast((e as Error).message, 'error'); }
                          finally { setLcBusy(false); }
                        }}>Freeze Membership</button>
                      </>
                    )}
                    {contractDetail.freezes.filter((f) => f.status === 'REQUESTED').map((fr) => (
                      <button key={fr.id} type="button" className="forge-btn-secondary" onClick={async () => {
                        const out = await operationsApi.approveFreezeRequest(activeOrgId, fr.id);
                        setContractDetail(out.contract);
                        pushToast('Approved member freeze request.', 'success');
                        loadAll();
                      }}>Approve Member Freeze Request ({fr.startDate} → {fr.plannedEndDate})</button>
                    ))}
                  </div>
                ) : null}

                {lcAction === 'EXTEND' ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <select className="forge-select" value={exType} onChange={(e) => setExType(e.target.value as typeof exType)}>
                      <option value="COMPLIMENTARY">Complimentary Extension (No GL Revenue)</option>
                      <option value="PAID">Paid Extension (Invoice 4xxx/2110)</option>
                    </select>
                    <input className="forge-input" value={exDays} onChange={(e) => setExDays(e.target.value)} placeholder="Days added" />
                    {exType === 'PAID' ? <input className="forge-input" value={exAmt} onChange={(e) => setExAmt(e.target.value)} placeholder="Amount INR" /> : null}
                    <input className="forge-input" value={exReason} onChange={(e) => setExReason(e.target.value)} placeholder="Extension reason" />
                    <button type="button" className="forge-btn-primary" disabled={lcBusy} onClick={async () => {
                      setLcBusy(true);
                      try {
                        const out = await operationsApi.extendContract(activeOrgId, contractDetail.id, { extensionType: exType, daysAdded: Number(exDays), amountPaiseStr: exType === 'PAID' ? decimalToPaiseStr(exAmt) : '0', reason: exReason });
                        setContractDetail(out.contract);
                        pushToast(`Extended by +${exDays} days.`, 'success');
                        loadAll();
                      } catch (e: unknown) { pushToast((e as Error).message, 'error'); }
                      finally { setLcBusy(false); }
                    }}>Apply Extension</button>
                  </div>
                ) : null}

                {lcAction === 'CHANGE' ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <select className="forge-select" value={chPlanId} onChange={(e) => setChPlanId(e.target.value)}>
                      {plans.map((p) => <option key={String(p.id)} value={String(p.id)}>{String(p.name)}</option>)}
                    </select>
                    <input type="date" className="forge-input" value={chDate} onChange={(e) => setChDate(e.target.value)} />
                    <input className="forge-input" value={chReason} onChange={(e) => setChReason(e.target.value)} />
                    <button type="button" className="forge-btn-secondary" onClick={async () => {
                      const prev = await operationsApi.previewPlanChange(activeOrgId, contractDetail.id, { targetPlanId: chPlanId, effectiveDate: chDate, reason: chReason });
                      setChPreview(prev);
                    }}>Preview Proration</button>
                    {chPreview ? (
                      <div style={{ padding: 8, borderRadius: 8, backgroundColor: 'var(--forge-surface-muted)' }}>
                        <strong>{chPreview.changeType}</strong>: Paid Credit {formatMinorUnits(chPreview.previousRemainingCredit)} → New Charge {formatMinorUnits(chPreview.newPlanCharge)} • Net Delta <strong>{formatMinorUnits(chPreview.netDelta)}</strong>
                        <div style={{ marginTop: 6 }}>
                          <button type="button" className="forge-btn-primary" onClick={async () => {
                            const out = await operationsApi.executePlanChange(activeOrgId, contractDetail.id, { targetPlanId: chPlanId, effectiveDate: chDate, reason: chReason });
                            setContractDetail(out.newContract);
                            pushToast(`Plan change completed into ${out.newContract.contractNumber}.`, 'success');
                            loadAll();
                          }}>Confirm {chPreview.changeType}</button>
                        </div>
                      </div>
                    ) : null}
                  </div>
                ) : null}

                {lcAction === 'CANCEL' ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {contractDetail.status === 'SUSPENDED' ? (
                      <button type="button" className="forge-btn-secondary" onClick={async () => {
                        const out = await operationsApi.reactivateContract(activeOrgId, contractDetail.id, 'Hold cleared by manager');
                        setContractDetail(out);
                        loadAll();
                      }}>Reactivate Suspended Contract</button>
                    ) : (
                      <button type="button" className="forge-btn-secondary" onClick={async () => {
                        const out = await operationsApi.suspendContract(activeOrgId, contractDetail.id, 'Administrative payment/conduct hold');
                        setContractDetail(out);
                        loadAll();
                      }}>Suspend Access</button>
                    )}
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                      <input type="date" className="forge-input" value={cnDate} onChange={(e) => setCnDate(e.target.value)} />
                      <select className="forge-select" value={cnAction} onChange={(e) => setCnAction(e.target.value as typeof cnAction)}>
                        <option value="STOP_IMMEDIATE">Stop Immediate</option>
                        <option value="END_OF_TERM">End of Term</option>
                      </select>
                    </div>
                    <input className="forge-input" value={cnCat} onChange={(e) => setCnCat(e.target.value)} placeholder="Category" />
                    <input className="forge-input" value={cnDetail} onChange={(e) => setCnDetail(e.target.value)} placeholder="Cancellation detail" />
                    <input className="forge-input" value={cnRefund} onChange={(e) => setCnRefund(e.target.value)} placeholder="Credit / Refund INR" />
                    <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                      <input type="checkbox" checked={cnIssueCn} onChange={(e) => setCnIssueCn(e.target.checked)} />
                      Issue Credit Note for cancellation adjustment
                    </label>
                    {hasPermission('MEMBERSHIP_CANCEL_APPROVE') ? (
                      <button type="button" className="forge-btn-primary" onClick={async () => {
                        const out = await operationsApi.cancelContract(activeOrgId, contractDetail.id, { cancellationDate: cnDate, accessAction: cnAction, reasonCategory: cnCat, reasonDetail: cnDetail, refundAmountPaiseStr: decimalToPaiseStr(cnRefund), issueCreditNote: cnIssueCn });
                        setContractDetail(out.contract);
                        pushToast('Membership cancelled cleanly.', 'success');
                        loadAll();
                      }}>Confirm Cancellation</button>
                    ) : null}
                  </div>
                ) : null}

                {lcAction === 'BENEFICIARY' ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {contractDetail.beneficiaries.map((b) => (
                      <div key={b.id} style={{ padding: 6, borderRadius: 6, backgroundColor: 'var(--forge-surface-muted)' }}>
                        {b.customer.fullName} ({b.role})
                      </div>
                    ))}
                    <select className="forge-select" value={benCustId} onChange={(e) => setBenCustId(e.target.value)}>
                      {customers.map((c) => <option key={c.id} value={c.id}>{c.fullName}</option>)}
                    </select>
                    <button type="button" className="forge-btn-primary" onClick={async () => {
                      await operationsApi.addBeneficiary(activeOrgId, contractDetail.id, { customerId: benCustId });
                      openContractLifecycle(contractDetail.id);
                      pushToast('Beneficiary seat added.', 'success');
                    }}>Add Beneficiary Seat</button>
                  </div>
                ) : null}
              </div>
            ) : null}

            <div className="forge-card" style={{ padding: 12 }}>
              <strong>Lifecycle Timeline ({contractDetail.events.length})</strong>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 8 }}>
                {contractDetail.events.map((ev) => (
                  <div key={ev.id} style={{ padding: 8, borderRadius: 8, backgroundColor: 'var(--forge-surface-muted)' }}>
                    <strong>{ev.eventType}</strong> ({ev.effectiveDate})
                    <div style={{ color: 'var(--forge-ink-muted)' }}>{ev.description}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        ) : null}
      </Drawer>
    </OwnerShell>
  );
}
