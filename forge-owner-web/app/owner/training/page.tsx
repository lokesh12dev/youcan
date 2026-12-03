'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Calendar, CheckCircle2, Dumbbell, Plus, ShieldCheck } from 'lucide-react';
import { useOwnerApp } from '@/components/owner-provider';
import { OwnerShell } from '@/components/shell/OwnerShell';
import { Drawer, Modal } from '@/components/ui/Overlays';
import { DeniedState, ErrorState, StatusBadge } from '@/components/ui/Primitives';
import { ApiClientError } from '@/lib/api';
import { CustomerListItemDto, financeApi } from '@/lib/finance-api';
import { decimalToPaiseStr, formatMinorUnits } from '@/lib/money';
import { operationsApi } from '@/lib/operations-api';

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export default function PersonalTrainingPage() {
  const {
    authenticated,
    activeOrgId,
    activeBranchId,
    activeLegalEntityId,
    activeWorkspace,
    hasPermission,
    pushToast,
  } = useOwnerApp();

  const branches = useMemo(() => activeWorkspace?.branches ?? [], [activeWorkspace]);
  const entityId = activeLegalEntityId || activeWorkspace?.legalEntities[0]?.id || '';
  const canReadTrainers = hasPermission('TRAINER_READ');
  const canReadSchedule = hasPermission('PT_SCHEDULE_READ');

  const [tab, setTab] = useState<'SCHEDULE' | 'PACKAGES' | 'TRAINERS'>('SCHEDULE');
  const [trainersData, setTrainersData] = useState<Awaited<ReturnType<typeof operationsApi.listTrainers>> | null>(null);
  const [packages, setPackages] = useState<Array<Record<string, unknown>>>([]);
  const [scheduleData, setScheduleData] = useState<Awaited<ReturnType<typeof operationsApi.listPtSchedule>> | null>(null);
  const [customers, setCustomers] = useState<CustomerListItemDto[]>([]);
  const [selectedLedger, setSelectedLedger] = useState<Record<string, unknown> | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorText, setErrorText] = useState<string | null>(null);

  // Create PT Package Modal
  const [pkgOpen, setPkgOpen] = useState(false);
  const [pkgCode, setPkgCode] = useState('');
  const [pkgName, setPkgName] = useState('');
  const [pkgSessions, setPkgSessions] = useState('10');
  const [pkgDays, setPkgDays] = useState('90');
  const [pkgPrice, setPkgPrice] = useState('10000.00');

  // Purchase PT Package Modal
  const [buyOpen, setBuyOpen] = useState(false);
  const [buyCustId, setBuyCustId] = useState('');
  const [buyPkgId, setBuyPkgId] = useState('');
  const [buyBranchId, setBuyBranchId] = useState('');
  const [buyTrainerId, setBuyTrainerId] = useState('');
  const [buyDate, setBuyDate] = useState(() => new Date().toISOString().slice(0, 10));

  // Book Appointment Modal
  const [bookOpen, setBookOpen] = useState(false);
  const [bkCustId, setBkCustId] = useState('');
  const [bkTrainerId, setBkTrainerId] = useState('');
  const [bkBranchId, setBkBranchId] = useState('');
  const [bkContractId, setBkContractId] = useState('');
  const [bkStartIso, setBkStartIso] = useState('2026-12-10T09:00');
  const [bkEndIso, setBkEndIso] = useState('2026-12-10T10:00');

  // Assign Trainer & Availability
  const [assignCustId, setAssignCustId] = useState('');
  const [assignTrainerId, setAssignTrainerId] = useState('');
  const [availDow, setAvailDow] = useState('1');
  const [availTrainerId, setAvailTrainerId] = useState('');
  const [availStartMin, setAvailStartMin] = useState('360');
  const [availEndMin, setAvailEndMin] = useState('720');

  const loadAll = useCallback(async () => {
    if (!authenticated || !activeOrgId || !canReadSchedule) return;
    setLoading(true);
    setErrorText(null);
    try {
      const br = activeBranchId || undefined;
      const [tr, pkgs, sch, custs] = await Promise.all([
        canReadTrainers ? operationsApi.listTrainers(activeOrgId, br) : Promise.resolve(null),
        operationsApi.listPtPackages(activeOrgId, entityId || undefined),
        operationsApi.listPtSchedule(activeOrgId, br),
        hasPermission('CUSTOMER_READ') ? financeApi.listCustomers(activeOrgId, { branchId: br }) : Promise.resolve([]),
      ]);
      setTrainersData(tr);
      setPackages(pkgs);
      setScheduleData(sch);
      setCustomers(custs);

      if (!buyBranchId && (activeBranchId || branches[0]?.id)) setBuyBranchId(activeBranchId || branches[0]!.id);
      if (!bkBranchId && (activeBranchId || branches[0]?.id)) setBkBranchId(activeBranchId || branches[0]!.id);
      if (!buyCustId && custs[0]) setBuyCustId(custs[0].id);
      if (!bkCustId && custs[0]) setBkCustId(custs[0].id);
      if (!assignCustId && custs[0]) setAssignCustId(custs[0].id);
      if (!buyPkgId && pkgs[0]) setBuyPkgId(String(pkgs[0].id));
      if (tr?.trainers[0]) {
        if (!buyTrainerId) setBuyTrainerId(tr.trainers[0].userId);
        if (!bkTrainerId) setBkTrainerId(tr.trainers[0].userId);
        if (!assignTrainerId) setAssignTrainerId(tr.trainers[0].userId);
        if (!availTrainerId) setAvailTrainerId(tr.trainers[0].userId);
      }
      if (!bkContractId && sch.packageContracts[0]) setBkContractId(sch.packageContracts[0].id);
    } catch (err: unknown) {
      setErrorText(err instanceof ApiClientError ? err.message : 'Failed to load Personal Training module.');
    } finally {
      setLoading(false);
    }
  }, [authenticated, activeOrgId, activeBranchId, entityId, canReadSchedule, canReadTrainers, hasPermission, branches, buyBranchId, bkBranchId, buyCustId, bkCustId, assignCustId, buyPkgId, buyTrainerId, bkTrainerId, assignTrainerId, availTrainerId, bkContractId]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleCreatePkg = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await operationsApi.createPtPackage(activeOrgId, {
        legalEntityId: entityId,
        code: pkgCode,
        name: pkgName,
        totalSessions: Number(pkgSessions),
        validityDays: Number(pkgDays),
        pricePaiseStr: decimalToPaiseStr(pkgPrice),
      });
      pushToast('PT Package created.', 'success');
      setPkgOpen(false);
      setPkgCode('');
      setPkgName('');
      loadAll();
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : 'Failed to create PT package.', 'error');
    }
  };

  const handlePurchasePkg = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await operationsApi.purchasePtPackage(activeOrgId, {
        legalEntityId: entityId,
        branchId: buyBranchId || branches[0]?.id,
        customerId: buyCustId,
        packageId: buyPkgId,
        assignedTrainerUserId: buyTrainerId || undefined,
        startDate: buyDate,
        postInvoiceImmediately: true,
      });
      pushToast('PT Package assigned and deferred revenue invoice posted to 2110.', 'success');
      setBuyOpen(false);
      loadAll();
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : 'PT purchase failed.', 'error');
    }
  };

  const handleBookAppt = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await operationsApi.bookPtAppointment(activeOrgId, {
        branchId: bkBranchId || branches[0]?.id,
        customerId: bkCustId,
        trainerUserId: bkTrainerId,
        packageContractId: bkContractId || undefined,
        scheduledStartIso: `${bkStartIso}:00.000Z`,
        scheduledEndIso: `${bkEndIso}:00.000Z`,
      });
      pushToast('PT session booked and reserved in ledger.', 'success');
      setBookOpen(false);
      loadAll();
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : 'Booking conflict or error.', 'error');
    }
  };

  const handleCompleteAppt = async (id: string, outcome: 'COMPLETED' | 'NO_SHOW', chargeNoShow = false) => {
    try {
      await operationsApi.completePtAppointment(activeOrgId, id, { outcome, chargeNoShow });
      pushToast(
        outcome === 'COMPLETED' || chargeNoShow
          ? 'Session finalized & pro-rata PT revenue recognized (DR 2110 -> CR 4020).'
          : 'No-show recorded & reserved credit released.',
        'success',
      );
      loadAll();
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : 'Session update failed.', 'error');
    }
  };

  const handleAssignTrainer = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await operationsApi.assignTrainer(activeOrgId, {
        customerId: assignCustId,
        trainerUserId: assignTrainerId,
        branchId: activeBranchId || branches[0]?.id,
      });
      pushToast('Primary trainer assigned.', 'success');
      loadAll();
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : 'Assignment failed.', 'error');
    }
  };

  const handleAddAvailability = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await operationsApi.setTrainerAvailability(activeOrgId, {
        branchId: activeBranchId || branches[0]?.id,
        trainerUserId: availTrainerId,
        dayOfWeek: Number(availDow),
        startTimeMinutes: Number(availStartMin),
        endTimeMinutes: Number(availEndMin),
      });
      pushToast('Trainer weekly availability saved.', 'success');
      loadAll();
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : 'Failed to save availability.', 'error');
    }
  };

  const openLedgerDrawer = async (contractId: string) => {
    try {
      const l = await operationsApi.getPtContractLedger(activeOrgId, contractId);
      setSelectedLedger(l);
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : 'Failed to fetch ledger.', 'error');
    }
  };

  return (
    <OwnerShell title="Personal Training & Coach Operations" breadcrumbLabel="Personal Training">
      {!canReadSchedule ? (
        <DeniedState title="PT Access Denied" description="Requires PT_SCHEDULE_READ permission." />
      ) : errorText ? (
        <ErrorState message={errorText} onRetry={loadAll} />
      ) : loading || !scheduleData ? (
        <div className="forge-card" style={{ padding: 28, fontWeight: 700 }}>Loading personal training schedule & packages...</div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {(['SCHEDULE', 'PACKAGES', 'TRAINERS'] as const).map((t) => (
                <button key={t} type="button" className={tab === t ? 'forge-btn-primary' : 'forge-btn-secondary'} style={{ fontSize: 12, padding: '7px 14px' }} onClick={() => setTab(t)}>
                  {t === 'SCHEDULE' ? `Schedule (${scheduleData.appointments.length})` : t === 'PACKAGES' ? `PT Packages & Contracts (${scheduleData.packageContracts.length})` : 'Trainers & Availability'}
                </button>
              ))}
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {hasPermission('PT_SCHEDULE_WRITE') ? (
                <button type="button" className="forge-btn-primary" style={{ fontSize: 12, padding: '7px 12px', display: 'inline-flex', alignItems: 'center', gap: 6 }} onClick={() => setBookOpen(true)}>
                  <Calendar size={14} /> Book PT Session
                </button>
              ) : null}
              {hasPermission('PT_PACKAGE_MANAGE') ? (
                <>
                  <button type="button" className="forge-btn-secondary" style={{ fontSize: 12, padding: '7px 12px' }} onClick={() => setBuyOpen(true)}>
                    Assign Package
                  </button>
                  <button type="button" className="forge-btn-secondary" style={{ fontSize: 12, padding: '7px 12px', display: 'inline-flex', alignItems: 'center', gap: 4 }} onClick={() => setPkgOpen(true)}>
                    <Plus size={14} /> New Package
                  </button>
                </>
              ) : null}
            </div>
          </div>

          <div style={{ padding: 10, borderRadius: 10, backgroundColor: 'var(--forge-surface-muted)', fontSize: 12, display: 'flex', gap: 8, alignItems: 'center' }}>
            <ShieldCheck size={15} />
            <span>Trainer roster views remain operationally scoped; PT package sales stay deferred in Unearned Revenue (2110) until sessions complete (4020).</span>
          </div>

          {tab === 'SCHEDULE' ? (
            <div className="forge-card" style={{ padding: 18 }}>
              <div style={{ fontWeight: 800, fontSize: 14, marginBottom: 10 }}>PT Appointments</div>
              {scheduleData.appointments.length === 0 ? (
                <div style={{ fontSize: 13, color: 'var(--forge-ink-muted)' }}>No PT appointments scheduled yet.</div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {scheduleData.appointments.map((a) => (
                    <div key={a.id} style={{ padding: 12, borderRadius: 10, border: '1px solid var(--forge-border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, fontSize: 12 }}>
                      <div>
                        <strong>{a.customer.fullName}</strong> with <strong>{a.trainer.name}</strong> • {a.branch.code}
                        <div style={{ color: 'var(--forge-ink-muted)', marginTop: 2 }}>
                          {a.scheduledStartAt.slice(0, 16).replace('T', ' ')} → {a.scheduledEndAt.slice(11, 16)} UTC
                          {a.packageContract ? ` • Pkg ${a.packageContract.contractNumber}` : ''}
                        </div>
                      </div>
                      <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                        <StatusBadge status={a.status === 'COMPLETED' ? 'ACTIVE' : a.status === 'SCHEDULED' ? 'SETUP' : 'INACTIVE'} label={a.status} />
                        {hasPermission('PT_SESSION_COMPLETE') && (a.status === 'SCHEDULED' || a.status === 'CHECKED_IN') ? (
                          <>
                            <button type="button" className="forge-btn-primary" style={{ fontSize: 11, padding: '4px 10px', display: 'inline-flex', alignItems: 'center', gap: 4 }} onClick={() => handleCompleteAppt(a.id, 'COMPLETED')}>
                              <CheckCircle2 size={13} /> Complete
                            </button>
                            <button type="button" className="forge-btn-secondary" style={{ fontSize: 11, padding: '4px 10px' }} onClick={() => handleCompleteAppt(a.id, 'NO_SHOW', true)}>
                              Charge No-Show
                            </button>
                          </>
                        ) : null}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : null}

          {tab === 'PACKAGES' ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
                {packages.map((p) => (
                  <div key={String(p.id)} className="forge-card" style={{ padding: 16 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <strong>{String(p.name)}</strong>
                      <StatusBadge status="ACTIVE" label={`${String(p.totalSessions)} Sessions`} />
                    </div>
                    <div style={{ fontSize: 20, fontWeight: 900, marginTop: 6 }} className="tabular-nums">
                      {formatMinorUnits(p.price as { amountDecimal: string })}
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--forge-ink-muted)', marginTop: 4 }}>
                      Valid {String(p.validityDays)} days • Code {String(p.code)}
                    </div>
                  </div>
                ))}
              </div>

              <div className="forge-card" style={{ padding: 18 }}>
                <div style={{ fontWeight: 800, fontSize: 14, marginBottom: 10 }}>Member PT Package Contracts</div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {scheduleData.packageContracts.map((pc) => (
                    <div key={pc.id} style={{ padding: 12, borderRadius: 10, border: '1px solid var(--forge-border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, fontSize: 12 }}>
                      <div>
                        <strong>{pc.contractNumber}</strong> — {pc.customer.fullName} ({pc.packageName})
                        <div style={{ color: 'var(--forge-ink-muted)', marginTop: 2 }}>
                          Available: <strong>{pc.availableSessions}</strong> (Remaining {pc.remainingSessions} • Reserved {pc.reservedSessions}) • Exp {pc.expiryDate}
                          {pc.recognizedRevenue ? ` • Earned GL: ${formatMinorUnits(pc.recognizedRevenue)}` : ''}
                        </div>
                      </div>
                      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                        <StatusBadge status={pc.status === 'ACTIVE' ? 'ACTIVE' : 'SETUP'} label={pc.status} />
                        <button type="button" className="forge-btn-secondary" style={{ fontSize: 11, padding: '4px 10px' }} onClick={() => openLedgerDrawer(pc.id)}>
                          Session Ledger
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ) : null}

          {tab === 'TRAINERS' && trainersData ? (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 14 }}>
              <div className="forge-card" style={{ padding: 16 }}>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center', fontWeight: 800, fontSize: 14, marginBottom: 10 }}>
                  <Dumbbell size={16} /> Coaches ({trainersData.trainers.length})
                </div>
                {trainersData.trainers.map((t) => (
                  <div key={t.userId} style={{ padding: 10, borderBottom: '1px solid var(--forge-border)', fontSize: 12 }}>
                    <strong>{t.name}</strong> ({t.email ?? t.userId})
                    <div style={{ color: 'var(--forge-ink-muted)' }}>Active assigned clients: {t.activeAssignedClients}</div>
                  </div>
                ))}
                {hasPermission('TRAINER_ASSIGN') ? (
                  <form onSubmit={handleAssignTrainer} style={{ marginTop: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <div style={{ fontSize: 12, fontWeight: 800 }}>Assign Primary Coach</div>
                    <select className="forge-select" value={assignCustId} onChange={(e) => setAssignCustId(e.target.value)} required>
                      {customers.map((c) => <option key={c.id} value={c.id}>{c.fullName}</option>)}
                    </select>
                    <select className="forge-select" value={assignTrainerId} onChange={(e) => setAssignTrainerId(e.target.value)} required>
                      {trainersData.trainers.map((t) => <option key={t.userId} value={t.userId}>{t.name}</option>)}
                    </select>
                    <button type="submit" className="forge-btn-primary" style={{ fontSize: 12 }}>Save Assignment</button>
                  </form>
                ) : null}
              </div>

              <div className="forge-card" style={{ padding: 16 }}>
                <div style={{ fontWeight: 800, fontSize: 14, marginBottom: 10 }}>Weekly Availability Windows</div>
                {trainersData.availability.map((av) => (
                  <div key={av.id} style={{ padding: 8, borderRadius: 8, backgroundColor: 'var(--forge-surface-muted)', marginBottom: 6, fontSize: 12 }}>
                    <strong>{av.trainer.name}</strong> • {DAYS[av.dayOfWeek]} {Math.floor(av.startTimeMinutes / 60)}:{String(av.startTimeMinutes % 60).padStart(2, '0')}–{Math.floor(av.endTimeMinutes / 60)}:{String(av.endTimeMinutes % 60).padStart(2, '0')} ({av.branch.code})
                  </div>
                ))}
                {hasPermission('PT_SCHEDULE_WRITE') ? (
                  <form onSubmit={handleAddAvailability} style={{ marginTop: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <select className="forge-select" value={availTrainerId} onChange={(e) => setAvailTrainerId(e.target.value)} required>
                      {trainersData.trainers.map((t) => <option key={t.userId} value={t.userId}>{t.name}</option>)}
                    </select>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 6 }}>
                      <select className="forge-select" value={availDow} onChange={(e) => setAvailDow(e.target.value)}>
                        {DAYS.map((d, i) => <option key={d} value={i}>{d}</option>)}
                      </select>
                      <input className="forge-input" value={availStartMin} onChange={(e) => setAvailStartMin(e.target.value)} placeholder="360" />
                      <input className="forge-input" value={availEndMin} onChange={(e) => setAvailEndMin(e.target.value)} placeholder="720" />
                    </div>
                    <button type="submit" className="forge-btn-secondary" style={{ fontSize: 12 }}>Add Slot (UTC Mins)</button>
                  </form>
                ) : null}
              </div>
            </div>
          ) : null}
        </div>
      )}

      <Drawer open={Boolean(selectedLedger)} title="PT Package Session Ledger" onClose={() => setSelectedLedger(null)}>
        {selectedLedger ? (() => {
          const entries = (selectedLedger.ledgerEntries as Array<Record<string, unknown>>) ?? [];
          return (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, fontSize: 12 }}>
              <div className="forge-card" style={{ padding: 12 }}>
                <strong>{String(selectedLedger.contractNumber)} — {String(selectedLedger.packageName)}</strong>
                <div style={{ color: 'var(--forge-ink-muted)', marginTop: 4 }}>
                  Remaining: {String(selectedLedger.remainingTotalSessions)} • Reserved: {String(selectedLedger.reservedSessions)} • Available: {String(selectedLedger.availableSessions)}
                </div>
                <div style={{ marginTop: 4 }}>
                  Earned: <strong>{formatMinorUnits(selectedLedger.recognizedRevenue as { amountDecimal: string })}</strong> • Deferred: <strong>{formatMinorUnits(selectedLedger.remainingDeferredLiability as { amountDecimal: string })}</strong>
                </div>
              </div>
              {entries.map((e) => (
                <div key={String(e.id)} style={{ padding: 10, borderRadius: 8, border: '1px solid var(--forge-border)' }}>
                  <strong>{String(e.entryType)}</strong> ({Number(e.sessionsDelta) >= 0 ? `+${String(e.sessionsDelta)}` : String(e.sessionsDelta)} sess / res {String(e.reservedDelta)})
                  <div style={{ color: 'var(--forge-ink-muted)' }}>{String(e.note)}</div>
                </div>
              ))}
            </div>
          );
        })() : null}
      </Drawer>

      <Modal open={pkgOpen} title="Create PT Package Template" onClose={() => setPkgOpen(false)}>
        <form onSubmit={handleCreatePkg} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <input className="forge-input" value={pkgCode} onChange={(e) => setPkgCode(e.target.value)} placeholder="Code (e.g. PT-10)" required />
          <input className="forge-input" value={pkgName} onChange={(e) => setPkgName(e.target.value)} placeholder="10-Session Transformation Pack" required />
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8 }}>
            <input className="forge-input" value={pkgSessions} onChange={(e) => setPkgSessions(e.target.value)} placeholder="Sessions" required />
            <input className="forge-input" value={pkgDays} onChange={(e) => setPkgDays(e.target.value)} placeholder="Validity Days" required />
            <input className="forge-input" value={pkgPrice} onChange={(e) => setPkgPrice(e.target.value)} placeholder="Price INR" required />
          </div>
          <button type="submit" className="forge-btn-primary">Create Package</button>
        </form>
      </Modal>

      <Modal open={buyOpen} title="Assign PT Package & Deferred Invoice" onClose={() => setBuyOpen(false)}>
        <form onSubmit={handlePurchasePkg} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <select className="forge-select" value={buyCustId} onChange={(e) => setBuyCustId(e.target.value)} required>
            {customers.map((c) => <option key={c.id} value={c.id}>{c.fullName}</option>)}
          </select>
          <select className="forge-select" value={buyPkgId} onChange={(e) => setBuyPkgId(e.target.value)} required>
            {packages.map((p) => <option key={String(p.id)} value={String(p.id)}>{String(p.name)}</option>)}
          </select>
          <select className="forge-select" value={buyBranchId} onChange={(e) => setBuyBranchId(e.target.value)} required>
            {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
          <input type="date" className="forge-input" value={buyDate} onChange={(e) => setBuyDate(e.target.value)} required />
          <button type="submit" className="forge-btn-primary">Purchase Package (2110 Liability)</button>
        </form>
      </Modal>

      <Modal open={bookOpen} title="Book PT Training Session" onClose={() => setBookOpen(false)}>
        <form onSubmit={handleBookAppt} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <select className="forge-select" value={bkCustId} onChange={(e) => setBkCustId(e.target.value)} required>
            {customers.map((c) => <option key={c.id} value={c.id}>{c.fullName}</option>)}
          </select>
          <select className="forge-select" value={bkTrainerId} onChange={(e) => setBkTrainerId(e.target.value)} required>
            {trainersData?.trainers.map((t) => <option key={t.userId} value={t.userId}>{t.name}</option>)}
          </select>
          <select className="forge-select" value={bkContractId} onChange={(e) => setBkContractId(e.target.value)}>
            <option value="">No Package Linked</option>
            {scheduleData?.packageContracts.map((pc) => <option key={pc.id} value={pc.id}>{pc.contractNumber} ({pc.availableSessions} avail)</option>)}
          </select>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            <input type="datetime-local" className="forge-input" value={bkStartIso} onChange={(e) => setBkStartIso(e.target.value)} required />
            <input type="datetime-local" className="forge-input" value={bkEndIso} onChange={(e) => setBkEndIso(e.target.value)} required />
          </div>
          <button type="submit" className="forge-btn-primary">Book Session</button>
        </form>
      </Modal>
    </OwnerShell>
  );
}
