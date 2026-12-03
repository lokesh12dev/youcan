'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { QrCode, ShieldAlert, UserCheck, Users } from 'lucide-react';
import { useOwnerApp } from '@/components/owner-provider';
import { OwnerShell } from '@/components/shell/OwnerShell';
import { Modal } from '@/components/ui/Overlays';
import { DeniedState, ErrorState, StatusBadge } from '@/components/ui/Primitives';
import { ApiClientError } from '@/lib/api';
import { CustomerListItemDto, financeApi } from '@/lib/finance-api';
import { AttendanceOverviewDto, operationsApi } from '@/lib/operations-api';

export default function AttendanceAccessPage() {
  const {
    authenticated,
    activeOrgId,
    activeBranchId,
    activeWorkspace,
    hasPermission,
    pushToast,
  } = useOwnerApp();

  const branches = useMemo(() => activeWorkspace?.branches ?? [], [activeWorkspace]);
  const [data, setData] = useState<AttendanceOverviewDto | null>(null);
  const [customers, setCustomers] = useState<CustomerListItemDto[]>([]);
  const [selectedBranchId, setSelectedBranchId] = useState('');
  const [qrInput, setQrInput] = useState('');
  const [manualCustId, setManualCustId] = useState('');
  const [overrideReason, setOverrideReason] = useState('');
  const [lastDecision, setLastDecision] = useState<{
    allowed: boolean;
    accessDecision: string;
    reasonCode: string;
    reasonDetail: string;
    customerName: string;
  } | null>(null);

  const [corrTargetId, setCorrTargetId] = useState<string | null>(null);
  const [corrType, setCorrType] = useState<'CHECKOUT_ADJUSTED' | 'STATUS_VOIDED'>('STATUS_VOIDED');
  const [corrReason, setCorrReason] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    if (!authenticated || !activeOrgId || !hasPermission('ATTENDANCE_READ')) return;
    setLoading(true);
    setErrorText(null);
    try {
      const effBr = activeBranchId || selectedBranchId || undefined;
      const [att, custs] = await Promise.all([
        operationsApi.listAttendance(activeOrgId, effBr),
        hasPermission('CUSTOMER_READ')
          ? financeApi.listCustomers(activeOrgId, { branchId: effBr })
          : Promise.resolve([]),
      ]);
      setData(att);
      setCustomers(custs);
      if (!selectedBranchId && (activeBranchId || branches[0]?.id)) {
        setSelectedBranchId(activeBranchId || branches[0]!.id);
      }
      if (!manualCustId && custs[0]) setManualCustId(custs[0].id);
    } catch (err: unknown) {
      setErrorText(err instanceof ApiClientError ? err.message : 'Failed to load attendance data.');
    } finally {
      setLoading(false);
    }
  }, [authenticated, activeOrgId, activeBranchId, selectedBranchId, branches, manualCustId, hasPermission]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleQrCheckin = async (e: React.FormEvent) => {
    e.preventDefault();
    const br = activeBranchId || selectedBranchId || branches[0]?.id;
    if (!br || !qrInput.trim()) return;
    setBusy(true);
    try {
      const res = await operationsApi.checkInByQr(activeOrgId, {
        branchId: br,
        qrPayload: qrInput.trim(),
      });
      setLastDecision({
        allowed: res.allowed,
        accessDecision: res.accessDecision,
        reasonCode: res.reasonCode,
        reasonDetail: res.reasonDetail,
        customerName: res.customer.fullName,
      });
      pushToast(res.allowed ? `Check-in allowed: ${res.customer.fullName}` : `Access denied: ${res.reasonCode}`, res.allowed ? 'success' : 'error');
      setQrInput('');
      loadAll();
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : 'QR check-in failed.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleManualCheckin = async (e: React.FormEvent) => {
    e.preventDefault();
    const br = activeBranchId || selectedBranchId || branches[0]?.id;
    if (!br || !manualCustId) return;
    setBusy(true);
    try {
      const res = await operationsApi.checkInManual(activeOrgId, {
        branchId: br,
        customerId: manualCustId,
        overrideReason: overrideReason.trim() || undefined,
      });
      setLastDecision({
        allowed: res.allowed,
        accessDecision: res.accessDecision,
        reasonCode: res.reasonCode,
        reasonDetail: res.reasonDetail,
        customerName: res.customer.fullName,
      });
      pushToast(res.allowed ? `Checked in ${res.customer.fullName} (${res.accessDecision})` : `Denied: ${res.reasonCode}`, res.allowed ? 'success' : 'error');
      setOverrideReason('');
      loadAll();
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : 'Manual check-in failed.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleCheckout = async (id: string) => {
    try {
      await operationsApi.checkOut(activeOrgId, id);
      pushToast('Member checked out.', 'success');
      loadAll();
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : 'Check-out failed.', 'error');
    }
  };

  const handleCorrect = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!corrTargetId) return;
    try {
      await operationsApi.correctAttendance(activeOrgId, corrTargetId, {
        correctionType: corrType,
        checkoutAtIso: corrType === 'CHECKOUT_ADJUSTED' ? new Date().toISOString() : undefined,
        reason: corrReason,
      });
      pushToast('Attendance correction recorded with audit trail.', 'success');
      setCorrTargetId(null);
      setCorrReason('');
      loadAll();
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : 'Correction failed.', 'error');
    }
  };

  return (
    <OwnerShell title="Attendance, Access & Live Occupancy" breadcrumbLabel="Attendance">
      {!hasPermission('ATTENDANCE_READ') ? (
        <DeniedState title="Attendance Access Denied" description="Requires ATTENDANCE_READ permission." />
      ) : errorText ? (
        <ErrorState message={errorText} onRetry={loadAll} />
      ) : loading || !data ? (
        <div className="forge-card" style={{ padding: 28, fontWeight: 700 }}>Loading check-in & floor occupancy...</div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {/* Summary Strip */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12 }}>
            <div className="forge-card" style={{ padding: 16 }}>
              <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--forge-ink-muted)' }}>ESTIMATED ON FLOOR</div>
              <div style={{ fontSize: 28, fontWeight: 900, marginTop: 4 }} className="tabular-nums">
                {data.summary.estimatedCurrentOccupancy}
              </div>
              <div style={{ fontSize: 11, color: 'var(--forge-ink-muted)' }}>
                Excludes {data.summary.staleOpenSessions} stale unclosed sessions
              </div>
            </div>
            <div className="forge-card" style={{ padding: 16 }}>
              <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--forge-ink-muted)' }}>CHECK-INS TODAY</div>
              <div style={{ fontSize: 28, fontWeight: 900, marginTop: 4 }} className="tabular-nums">
                {data.summary.allowedToday + data.summary.overridesToday}
              </div>
              <div style={{ fontSize: 11, color: 'var(--forge-ink-muted)' }}>
                {data.summary.overridesToday} manual overrides
              </div>
            </div>
            <div className="forge-card" style={{ padding: 16 }}>
              <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--forge-ink-muted)' }}>DENIED ATTEMPTS</div>
              <div style={{ fontSize: 28, fontWeight: 900, marginTop: 4, color: data.summary.deniedToday > 0 ? 'var(--forge-danger)' : undefined }} className="tabular-nums">
                {data.summary.deniedToday}
              </div>
              <div style={{ fontSize: 11, color: 'var(--forge-ink-muted)' }}>
                Frozen, expired or unpaid blocks logged
              </div>
            </div>
          </div>

          {/* Check-In Terminals */}
          {hasPermission('ATTENDANCE_CHECKIN') ? (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))', gap: 14 }}>
              <form onSubmit={handleQrCheckin} className="forge-card" style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 800, fontSize: 14 }}>
                  <QrCode size={16} /> QR Card / Short Code Reception Check-In
                </div>
                <select className="forge-select" value={activeBranchId || selectedBranchId} onChange={(e) => setSelectedBranchId(e.target.value)} disabled={Boolean(activeBranchId)}>
                  {branches.map((b) => <option key={b.id} value={b.id}>{b.name} ({b.code})</option>)}
                </select>
                <input
                  className="forge-input"
                  value={qrInput}
                  onChange={(e) => setQrInput(e.target.value)}
                  placeholder="Scan FORGE:CARD:V1:... or enter 8-char code"
                  required
                />
                <button type="submit" className="forge-btn-primary" disabled={busy}>
                  {busy ? 'Validating...' : 'Validate & Check In QR'}
                </button>
              </form>

              <form onSubmit={handleManualCheckin} className="forge-card" style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 800, fontSize: 14 }}>
                  <UserCheck size={16} /> Manual Search Check-In {hasPermission('ACCESS_OVERRIDE') ? '& Override' : ''}
                </div>
                <select className="forge-select" value={manualCustId} onChange={(e) => setManualCustId(e.target.value)} required>
                  {customers.map((c) => <option key={c.id} value={c.id}>{c.fullName} ({c.customerCode})</option>)}
                </select>
                {hasPermission('ACCESS_OVERRIDE') ? (
                  <input
                    className="forge-input"
                    value={overrideReason}
                    onChange={(e) => setOverrideReason(e.target.value)}
                    placeholder="Optional access override reason (min 5 chars if denied)"
                  />
                ) : null}
                <button type="submit" className="forge-btn-secondary" disabled={busy || !manualCustId}>
                  {busy ? 'Checking...' : 'Check In Member'}
                </button>
              </form>
            </div>
          ) : null}

          {lastDecision ? (
            <div
              className="forge-card"
              style={{
                padding: 16,
                border: `2px solid ${lastDecision.allowed ? '#80B900' : '#E5534B'}`,
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 12,
                flexWrap: 'wrap',
              }}
            >
              <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                {lastDecision.allowed ? <Users size={18} /> : <ShieldAlert size={18} color="#E5534B" />}
                <div>
                  <strong>{lastDecision.customerName} — {lastDecision.accessDecision}</strong>
                  <div style={{ fontSize: 12, color: 'var(--forge-ink-muted)' }}>{lastDecision.reasonDetail}</div>
                </div>
              </div>
              <StatusBadge status={lastDecision.allowed ? 'ACTIVE' : 'INACTIVE'} label={lastDecision.reasonCode} />
            </div>
          ) : null}

          {/* Branch Occupancy Cards */}
          <div className="forge-card" style={{ padding: 18 }}>
            <div style={{ fontWeight: 800, fontSize: 14, marginBottom: 10 }}>Branch Occupancy & Peak Hours (UTC)</div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))', gap: 10, marginBottom: 14 }}>
              {data.branchOccupancy.map((bo) => (
                <div key={bo.branchId} style={{ padding: 12, borderRadius: 10, border: '1px solid var(--forge-border)' }}>
                  <div style={{ fontWeight: 800, fontSize: 13 }}>{bo.branchName} ({bo.branchCode})</div>
                  <div style={{ fontSize: 22, fontWeight: 900, marginTop: 4 }} className="tabular-nums">
                    {bo.estimatedActiveInside} {bo.maxCapacity ? `/ ${bo.maxCapacity}` : 'active inside'}
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--forge-ink-muted)', marginTop: 4 }}>
                    {bo.utilizationPct !== null ? `${bo.utilizationPct}% capacity` : 'Max capacity not configured'} • Stale: {bo.staleSessionsCount}
                  </div>
                </div>
              ))}
            </div>
            <div style={{ display: 'flex', alignItems: 'flex-end', gap: 4, height: 64, paddingTop: 8 }}>
              {data.peakHoursUtc.map((ph) => {
                const maxH = Math.max(1, ...data.peakHoursUtc.map((x) => x.count));
                const hPct = Math.round((ph.count / maxH) * 100);
                return (
                  <div key={ph.hour} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2 }} title={`${ph.hour}:00 UTC — ${ph.count} check-ins`}>
                    <div style={{ width: '100%', height: Math.max(4, Math.round((hPct / 100) * 44)), backgroundColor: ph.count > 0 ? 'var(--forge-lime)' : 'var(--forge-surface-muted)', borderRadius: 3 }} />
                    <span style={{ fontSize: 9, color: 'var(--forge-ink-muted)' }}>{ph.hour}</span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Live Floor & Recent Events */}
          <div className="forge-card" style={{ padding: 18 }}>
            <div style={{ fontWeight: 800, fontSize: 14, marginBottom: 10 }}>Recent Check-Ins & Access Audits ({data.recentCheckins.length})</div>
            {data.recentCheckins.length === 0 ? (
              <div style={{ fontSize: 13, color: 'var(--forge-ink-muted)' }}>No check-ins recorded in the last 24 hours.</div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {data.recentCheckins.map((rc) => (
                  <div key={rc.id} style={{ padding: 10, borderRadius: 10, border: '1px solid var(--forge-border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, fontSize: 12 }}>
                    <div>
                      <strong>{rc.customer.fullName}</strong> ({rc.customer.customerCode}) • {rc.branch.code} • {rc.checkinMethod}
                      <div style={{ color: 'var(--forge-ink-muted)', marginTop: 2 }}>
                        In: {rc.checkinAt.slice(0, 19).replace('T', ' ')}
                        {rc.checkoutAt ? ` • Out: ${rc.checkoutAt.slice(0, 19).replace('T', ' ')}` : ''}
                        {rc.denialReason ? ` • ${rc.denialReason}` : ''}
                        {rc.overrideReason ? ` • Override: ${rc.overrideReason}` : ''}
                      </div>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <StatusBadge
                        status={rc.accessDecision === 'DENIED' ? 'INACTIVE' : rc.status === 'ACTIVE_SESSION' ? 'ACTIVE' : 'SETUP'}
                        label={`${rc.accessDecision} (${rc.status})`}
                      />
                      {hasPermission('ATTENDANCE_CHECKIN') && rc.status === 'ACTIVE_SESSION' ? (
                        <button type="button" className="forge-btn-secondary" style={{ fontSize: 11, padding: '4px 9px' }} onClick={() => handleCheckout(rc.id)}>
                          Check Out
                        </button>
                      ) : null}
                      {hasPermission('ATTENDANCE_CORRECT') ? (
                        <button type="button" className="forge-btn-secondary" style={{ fontSize: 11, padding: '4px 9px' }} onClick={() => setCorrTargetId(rc.id)}>
                          Correct
                        </button>
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      <Modal open={Boolean(corrTargetId)} title="Append Attendance Correction" onClose={() => setCorrTargetId(null)}>
        <form onSubmit={handleCorrect} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <label style={{ fontSize: 12, fontWeight: 700 }}>
            Correction Type
            <select className="forge-select" style={{ marginTop: 4 }} value={corrType} onChange={(e) => setCorrType(e.target.value as typeof corrType)}>
              <option value="CHECKOUT_ADJUSTED">Mark Checked Out Now</option>
              <option value="STATUS_VOIDED">Void Accidental Check-In</option>
            </select>
          </label>
          <label style={{ fontSize: 12, fontWeight: 700 }}>
            Audit Reason (Min 5 chars)
            <input className="forge-input" style={{ marginTop: 4 }} value={corrReason} onChange={(e) => setCorrReason(e.target.value)} minLength={5} required />
          </label>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <button type="button" className="forge-btn-secondary" onClick={() => setCorrTargetId(null)}>Cancel</button>
            <button type="submit" className="forge-btn-primary">Save Correction</button>
          </div>
        </form>
      </Modal>
    </OwnerShell>
  );
}
