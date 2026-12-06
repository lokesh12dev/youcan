'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { CheckCircle2, LogOut, QrCode, RefreshCw, Search, UserPlus } from 'lucide-react';
import { useOwnerApp } from '@/components/owner-provider';
import { OwnerShell } from '@/components/shell/OwnerShell';
import { DeniedState, EmptyState, ErrorState, KpiCard, StatusBadge } from '@/components/ui/Primitives';
import { ApiClientError } from '@/lib/api';
import { crmApi, CrmTrialDto } from '@/lib/crm-api';
import { CustomerListItemDto, financeApi, InvoiceDto } from '@/lib/finance-api';
import { AttendanceOverviewDto, operationsApi } from '@/lib/operations-api';

export default function FrontDeskPage() {
  const { authenticated, activeOrgId, activeBranchId, activeWorkspace, hasPermission, pushToast } = useOwnerApp();
  const [branchId, setBranchId] = useState('');
  const [loading, setLoading] = useState(true);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [attendance, setAttendance] = useState<AttendanceOverviewDto | null>(null);
  const [customers, setCustomers] = useState<CustomerListItemDto[]>([]);
  const [trials, setTrials] = useState<CrmTrialDto[]>([]);
  const [openInvoices, setOpenInvoices] = useState<InvoiceDto[]>([]);

  const [memberSearch, setMemberSearch] = useState('');
  const [qrInput, setQrInput] = useState('');
  const [walkInName, setWalkInName] = useState('');
  const [walkInPhone, setWalkInPhone] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    const branches = activeWorkspace?.branches ?? [];
    if (activeBranchId) {
      setBranchId(activeBranchId);
    } else if (!branchId && branches.length > 0) {
      setBranchId(branches[0].id);
    }
  }, [activeBranchId, activeWorkspace, branchId]);

  const loadDesk = useCallback(async () => {
    if (!authenticated || !activeOrgId || !hasPermission('ATTENDANCE_READ')) return;
    setLoading(true);
    setErrorText(null);
    try {
      const att = await operationsApi.listAttendance(activeOrgId, branchId || undefined);
      setAttendance(att);
      const tasks: Promise<unknown>[] = [];
      if (hasPermission('CUSTOMER_READ')) {
        tasks.push(
          financeApi
            .listCustomers(activeOrgId, { branchId: branchId || undefined })
            .then(setCustomers),
        );
      }
      if (hasPermission('CRM_READ')) {
        tasks.push(
          crmApi
            .listTrials(activeOrgId, { branchId: branchId || undefined })
            .then((r) => setTrials(r.trials)),
        );
      }
      if (hasPermission('BILLING_READ')) {
        tasks.push(
          financeApi
            .listInvoices(activeOrgId, { branchId: branchId || undefined, status: 'POSTED' })
            .then((r) => setOpenInvoices(r.invoices.filter((i) => i.paymentStatus !== 'PAID').slice(0, 8))),
        );
      }
      await Promise.all(tasks);
    } catch (err: unknown) {
      setErrorText(err instanceof ApiClientError ? err.message : 'Unable to load Front Desk.');
    } finally {
      setLoading(false);
    }
  }, [activeOrgId, authenticated, branchId, hasPermission]);

  useEffect(() => {
    void loadDesk();
  }, [loadDesk]);

  const filteredCustomers = useMemo(() => {
    const q = memberSearch.trim().toLowerCase();
    if (!q) return customers.slice(0, 12);
    return customers
      .filter(
        (c) =>
          c.fullName.toLowerCase().includes(q) ||
          c.customerCode.toLowerCase().includes(q) ||
          (c.phone ?? '').includes(q),
      )
      .slice(0, 12);
  }, [customers, memberSearch]);

  const handleQrCheckIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeOrgId || !branchId || !qrInput.trim()) return;
    setBusyId('qr');
    try {
      const res = await operationsApi.checkInByQr(activeOrgId, { branchId, qrPayload: qrInput.trim() });
      pushToast(`${res.customer.fullName}: ${res.accessDecision} (${res.reasonDetail})`, res.allowed ? 'success' : 'error');
      setQrInput('');
      void loadDesk();
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : 'QR validation failed', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleManualCheckIn = async (customerId: string, override = false) => {
    if (!activeOrgId || !branchId) return;
    setBusyId(customerId);
    try {
      const res = await operationsApi.checkInManual(activeOrgId, {
        branchId,
        customerId,
        ...(override ? { overrideReason: 'Front desk staff override' } : {}),
      });
      pushToast(`${res.customer.fullName}: ${res.accessDecision}`, res.allowed ? 'success' : 'error');
      void loadDesk();
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : 'Check-in failed', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleCheckOut = async (checkinId: string) => {
    if (!activeOrgId) return;
    setBusyId(checkinId);
    try {
      await operationsApi.checkOut(activeOrgId, checkinId);
      pushToast('Member checked out from floor', 'success');
      void loadDesk();
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : 'Check-out failed', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleWalkIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeOrgId || !branchId || !walkInName.trim() || !walkInPhone.trim()) return;
    setBusyId('walkin');
    try {
      await crmApi.createLead(activeOrgId, {
        branchId,
        fullName: walkInName.trim(),
        phone: walkInPhone.trim(),
        sourceCode: 'WALK_IN',
        priority: 'HIGH',
      });
      pushToast('Walk-in enquiry added to CRM', 'success');
      setWalkInName('');
      setWalkInPhone('');
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : 'Failed to log walk-in', 'error');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <OwnerShell title="Front Desk Workstation" breadcrumbLabel="Front Desk">
      {!hasPermission('ATTENDANCE_READ') ? (
        <DeniedState
          title="Front Desk Restricted"
          description="Your role does not hold ATTENDANCE_READ permissions."
        />
      ) : errorText ? (
        <ErrorState message={errorText} onRetry={loadDesk} />
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          <div className="forge-card" style={{ padding: 16, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
            <div>
              <div style={{ fontSize: 15, fontWeight: 800 }}>Reception Check-In &amp; Walk-In Desk</div>
              <div style={{ fontSize: 12, color: 'var(--forge-ink-muted)' }}>
                Validate QR passes, check members in/out, welcome scheduled trials, and review unpaid bills.
              </div>
            </div>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <select className="forge-select" value={branchId} onChange={(e) => setBranchId(e.target.value)} style={{ width: 'auto' }}>
                {(activeWorkspace?.branches ?? []).map((b) => (
                  <option key={b.id} value={b.id}>{b.code} — {b.name}</option>
                ))}
              </select>
              <button type="button" className="forge-btn-secondary" onClick={loadDesk}>
                <RefreshCw size={14} /> Refresh
              </button>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 12 }}>
            <KpiCard label="Floor Occupancy" value={String(attendance?.summary.estimatedCurrentOccupancy ?? 0)} subtext="Active non-stale floor sessions" />
            <KpiCard label="Check-Ins Today" value={String(attendance?.summary.totalCheckinEventsToday ?? 0)} subtext={`${attendance?.summary.deniedToday ?? 0} denied · ${attendance?.summary.overridesToday ?? 0} overrides`} />
            <KpiCard label="Scheduled Trials" value={String(trials.filter((t) => ['REQUESTED', 'CONFIRMED'].includes(t.status)).length)} subtext="Guests expected today" />
            <KpiCard label="Open Member Bills" value={String(openInvoices.length)} subtext="Unpaid/Partial posted invoices" />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(330px, 1fr))', gap: 16 }}>
            <section className="forge-card" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
              <h2 style={{ margin: 0, fontSize: 14, fontWeight: 800, display: 'flex', gap: 6, alignItems: 'center' }}>
                <QrCode size={15} /> QR &amp; Member Instant Check-In
              </h2>
              <form onSubmit={handleQrCheckIn} style={{ display: 'flex', gap: 8 }}>
                <input
                  type="text"
                  className="forge-input"
                  placeholder="Scan / paste FORGE QR or code..."
                  value={qrInput}
                  onChange={(e) => setQrInput(e.target.value)}
                />
                <button type="submit" className="forge-btn-primary" disabled={busyId === 'qr' || !hasPermission('ATTENDANCE_WRITE')}>
                  Validate
                </button>
              </form>

              <div style={{ position: 'relative' }}>
                <Search size={14} style={{ position: 'absolute', left: 10, top: 11, color: 'var(--forge-ink-muted)' }} />
                <input
                  type="text"
                  className="forge-input"
                  style={{ paddingLeft: 32 }}
                  placeholder="Search member by name, code, or phone..."
                  value={memberSearch}
                  onChange={(e) => setMemberSearch(e.target.value)}
                />
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 280, overflowY: 'auto' }}>
                {loading && customers.length === 0 ? (
                  <div style={{ fontSize: 12, color: 'var(--forge-ink-muted)' }}>Loading directory...</div>
                ) : filteredCustomers.length === 0 ? (
                  <EmptyState title="No Members Found" description="Adjust search query or add members under Members & Plans." />
                ) : (
                  filteredCustomers.map((c) => (
                    <div
                      key={c.id}
                      style={{
                        padding: 10,
                        borderRadius: 10,
                        border: '1px solid var(--forge-border)',
                        backgroundColor: 'var(--forge-surface-muted)',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: 8,
                      }}
                    >
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: 13, fontWeight: 800 }}>{c.fullName}</div>
                        <div style={{ fontSize: 11, color: 'var(--forge-ink-muted)' }}>{c.customerCode} · {c.phone ?? 'No phone'}</div>
                      </div>
                      <button
                        type="button"
                        className="forge-btn-primary"
                        style={{ padding: '5px 10px', fontSize: 11 }}
                        disabled={busyId === c.id || !hasPermission('ATTENDANCE_WRITE')}
                        onClick={() => void handleManualCheckIn(c.id)}
                      >
                        Check In
                      </button>
                    </div>
                  ))
                )}
              </div>
            </section>

            <section style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div className="forge-card" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
                <h2 style={{ margin: 0, fontSize: 14, fontWeight: 800, display: 'flex', gap: 6, alignItems: 'center' }}>
                  <UserPlus size={15} /> Log Walk-In Enquiry
                </h2>
                <form onSubmit={handleWalkIn} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr auto', gap: 8 }}>
                  <input type="text" className="forge-input" placeholder="Visitor full name" value={walkInName} onChange={(e) => setWalkInName(e.target.value)} required />
                  <input type="text" className="forge-input" placeholder="Phone number" value={walkInPhone} onChange={(e) => setWalkInPhone(e.target.value)} required />
                  <button type="submit" className="forge-btn-primary" disabled={busyId === 'walkin' || !hasPermission('CRM_WRITE')}>
                    Add Lead
                  </button>
                </form>
              </div>

              <div className="forge-card" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <h2 style={{ margin: 0, fontSize: 14, fontWeight: 800 }}>Recent Floor Activity &amp; Unpaid Dues</h2>
                  <Link href="/owner/sales" style={{ fontSize: 12, fontWeight: 700, color: 'var(--forge-accent-glow)' }}>
                    Billing Desk
                  </Link>
                </div>
                {(attendance?.recentCheckins ?? []).slice(0, 6).map((ch) => (
                  <div
                    key={ch.id}
                    style={{
                      padding: 9,
                      borderRadius: 10,
                      border: '1px solid var(--forge-border)',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 8,
                    }}
                  >
                    <div>
                      <div style={{ fontSize: 12, fontWeight: 800 }}>{ch.customer.fullName}</div>
                      <div style={{ fontSize: 11, color: 'var(--forge-ink-muted)' }}>
                        {new Date(ch.checkinAt).toLocaleTimeString()} · <StatusBadge status={ch.accessDecision === 'DENIED' ? 'DENIED' : 'ACTIVE'} label={ch.accessDecision} />
                      </div>
                    </div>
                    {ch.status === 'ACTIVE_SESSION' ? (
                      <button
                        type="button"
                        className="forge-btn-secondary"
                        style={{ padding: '4px 8px', fontSize: 11, display: 'inline-flex', gap: 4, alignItems: 'center' }}
                        onClick={() => void handleCheckOut(ch.id)}
                      >
                        <LogOut size={12} /> Check Out
                      </button>
                    ) : (
                      <CheckCircle2 size={14} style={{ color: 'var(--forge-ink-muted)' }} />
                    )}
                  </div>
                ))}
              </div>
            </section>
          </div>
        </div>
      )}
    </OwnerShell>
  );
}
