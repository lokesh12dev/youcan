'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BadgeIndianRupee,
  CalendarClock,
  CheckCircle2,
  FileDown,
  Plus,
  Users,
  WalletCards,
  XCircle,
} from 'lucide-react';
import { useOwnerApp } from '@/components/owner-provider';
import { OwnerShell } from '@/components/shell/OwnerShell';
import { Modal } from '@/components/ui/Overlays';
import {
  DeniedState,
  EmptyState,
  ErrorState,
  KpiCard,
  StatusBadge,
} from '@/components/ui/Primitives';
import { ApiClientError } from '@/lib/api';
import {
  BranchPayrollDetailDto,
  BranchPayrollRunDto,
  hrmsBiApi,
  HrmsSummaryResponse,
} from '@/lib/hrms-bi-api';

function formatInrMinor(minorStr: string | null | undefined): string {
  const n = Number(minorStr || '0') / 100;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  }).format(Number.isFinite(n) ? n : 0);
}

function formatMonthLabel(monthStart?: string | null, month?: string | null): string {
  const raw = month || monthStart || '';
  return raw ? raw.slice(0, 7) : '—';
}

function currentMonthCode(): string {
  return new Date().toISOString().slice(0, 7);
}

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

export default function HrPayrollPage() {
  const {
    authenticated,
    activeOrgId,
    activeBranchId,
    activeWorkspace,
    hasPermission,
    pushToast,
  } = useOwnerApp();

  const branches = useMemo(() => activeWorkspace?.branches ?? [], [activeWorkspace]);
  const [selectedBranchId, setSelectedBranchId] = useState('');
  const effectiveBranchId = useMemo(() => {
    if (selectedBranchId && branches.some((b) => b.id === selectedBranchId)) return selectedBranchId;
    if (activeBranchId && branches.some((b) => b.id === activeBranchId)) return activeBranchId;
    return branches[0]?.id ?? '';
  }, [selectedBranchId, activeBranchId, branches]);

  const [summaryData, setSummaryData] = useState<HrmsSummaryResponse | null>(null);
  const [payrollRuns, setPayrollRuns] = useState<BranchPayrollRunDto[]>([]);
  const [selectedRunDetail, setSelectedRunDetail] = useState<BranchPayrollDetailDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Modals
  const [empModalOpen, setEmpModalOpen] = useState(false);
  const [empCode, setEmpCode] = useState('');
  const [empName, setEmpName] = useState('');
  const [empTitle, setEmpTitle] = useState('Strength & Conditioning Coach');
  const [empHiredOn, setEmpHiredOn] = useState(todayIso());

  const [leaveModalOpen, setLeaveModalOpen] = useState(false);
  const [leaveEmpId, setLeaveEmpId] = useState('');
  const [leaveType, setLeaveType] = useState<'CASUAL' | 'SICK' | 'EARNED' | 'UNPAID'>('CASUAL');
  const [leaveStart, setLeaveStart] = useState(todayIso());
  const [leaveEnd, setLeaveEnd] = useState(todayIso());
  const [leaveDays, setLeaveDays] = useState('1');
  const [leaveReason, setLeaveReason] = useState('');

  const [commModalOpen, setCommModalOpen] = useState(false);
  const [commName, setCommName] = useState('PT Session Incentive');
  const [commTrigger, setCommTrigger] = useState<'PT_SESSION' | 'MEMBERSHIP_SALE' | 'MEMBERSHIP_RENEWAL'>('PT_SESSION');
  const [commFlatInr, setCommFlatInr] = useState('150');
  const [commRatePct, setCommRatePct] = useState('5');

  const [payrollModalOpen, setPayrollModalOpen] = useState(false);
  const [payrollMonth, setPayrollMonth] = useState(currentMonthCode());
  const [payrollGrossInr, setPayrollGrossInr] = useState<Record<string, string>>({});
  const [payrollWithholdInr, setPayrollWithholdInr] = useState<Record<string, string>>({});

  const canReadHr = hasPermission('HR_READ');
  const canWriteHr = hasPermission('HR_WRITE');
  const canReadPayroll = hasPermission('PAYROLL_READ');
  const canPreparePayroll = hasPermission('PAYROLL_PREPARE');
  const canApprovePayroll = hasPermission('PAYROLL_APPROVE');

  const loadAll = useCallback(async () => {
    if (!authenticated || !activeOrgId || !canReadHr) return;
    setLoading(true);
    setErrorText(null);
    try {
      const [sumRes, payRes] = await Promise.all([
        hrmsBiApi.getHrmsSummary(activeOrgId, activeBranchId || undefined),
        effectiveBranchId && canReadPayroll
          ? hrmsBiApi.listBranchPayroll(activeOrgId, effectiveBranchId).catch(() => ({ items: [], nextCursor: null }))
          : Promise.resolve({ items: [], nextCursor: null }),
      ]);
      setSummaryData(sumRes);
      setPayrollRuns(payRes.items ?? []);
      if (sumRes.employees?.[0]?.id && !leaveEmpId) {
        setLeaveEmpId(sumRes.employees[0].id);
      }
      if (payRes.items?.[0]?.id && effectiveBranchId && canReadPayroll) {
        try {
          const detail = await hrmsBiApi.getBranchPayrollDetail(activeOrgId, effectiveBranchId, payRes.items[0].id);
          setSelectedRunDetail(detail);
        } catch {
          setSelectedRunDetail(null);
        }
      } else {
        setSelectedRunDetail(null);
      }
    } catch (err) {
      setErrorText(err instanceof ApiClientError ? err.message : 'Unable to load HR & Payroll data.');
    } finally {
      setLoading(false);
    }
  }, [authenticated, activeOrgId, activeBranchId, effectiveBranchId, canReadHr, canReadPayroll, leaveEmpId]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const branchEmployees = useMemo(() => {
    const all = summaryData?.employees ?? [];
    return effectiveBranchId ? all.filter((e) => e.branchId === effectiveBranchId) : all;
  }, [summaryData, effectiveBranchId]);

  const handleOpenPayrollModal = () => {
    const nextGross: Record<string, string> = {};
    const nextWithhold: Record<string, string> = {};
    for (const emp of branchEmployees) {
      nextGross[emp.id] = '35000';
      nextWithhold[emp.id] = '1800';
    }
    setPayrollGrossInr(nextGross);
    setPayrollWithholdInr(nextWithhold);
    setPayrollModalOpen(true);
  };

  const handleCreateEmployee = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeOrgId || !effectiveBranchId) return;
    setBusy(true);
    try {
      await hrmsBiApi.createEmployee(activeOrgId, effectiveBranchId, {
        code: empCode.trim().toUpperCase(),
        fullName: empName.trim(),
        jobTitle: empTitle.trim(),
        hiredOn: empHiredOn,
      });
      setEmpModalOpen(false);
      setEmpCode('');
      setEmpName('');
      pushToast('Staff member added to branch roster.', 'success');
      await loadAll();
    } catch (err) {
      pushToast(err instanceof ApiClientError ? err.message : 'Failed to create employee.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateLeave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeOrgId || !leaveEmpId) return;
    setBusy(true);
    try {
      await hrmsBiApi.createLeaveRequest(activeOrgId, {
        employeeId: leaveEmpId,
        leaveType,
        startDate: leaveStart,
        endDate: leaveEnd,
        daysCount: Math.max(1, Number(leaveDays) || 1),
        reason: leaveReason.trim() || undefined,
      });
      setLeaveModalOpen(false);
      setLeaveReason('');
      pushToast('Leave request logged for approval.', 'success');
      await loadAll();
    } catch (err) {
      pushToast(err instanceof ApiClientError ? err.message : 'Unable to submit leave request.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleDecideLeave = async (leaveId: string, decision: 'APPROVED' | 'REJECTED') => {
    if (!activeOrgId) return;
    setBusy(true);
    try {
      await hrmsBiApi.decideLeave(activeOrgId, leaveId, { decision });
      pushToast(`Leave ${decision.toLowerCase()}.`, 'success');
      await loadAll();
    } catch (err) {
      pushToast(err instanceof ApiClientError ? err.message : 'Unable to update leave status.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateCommissionRule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeOrgId) return;
    setBusy(true);
    try {
      await hrmsBiApi.createCommissionRule(activeOrgId, {
        branchId: effectiveBranchId || undefined,
        name: commName.trim(),
        triggerType: commTrigger,
        flatPaise: Math.max(0, Math.round(Number(commFlatInr || '0') * 100)),
        rateBps: Math.max(0, Math.round(Number(commRatePct || '0') * 100)),
        effectiveFrom: todayIso(),
      });
      setCommModalOpen(false);
      pushToast('Trainer commission rule saved.', 'success');
      await loadAll();
    } catch (err) {
      pushToast(err instanceof ApiClientError ? err.message : 'Unable to save commission rule.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handlePreparePayroll = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeOrgId || !effectiveBranchId || branchEmployees.length === 0) return;
    const existingForMonth = payrollRuns.find((r) => formatMonthLabel(r.monthStart, r.month) === payrollMonth);
    setBusy(true);
    try {
      const prepared = await hrmsBiApi.preparePayrollRun(activeOrgId, effectiveBranchId, {
        month: payrollMonth,
        ...(existingForMonth ? { expectedRevision: existingForMonth.revision } : {}),
        lines: branchEmployees.map((emp) => ({
          employeeId: emp.id,
          grossMinor: String(Math.max(100, Math.round(Number(payrollGrossInr[emp.id] || '30000') * 100))),
          withholdingMinor: String(Math.max(0, Math.round(Number(payrollWithholdInr[emp.id] || '0') * 100))),
        })),
      });
      setPayrollModalOpen(false);
      pushToast(`Prepared ${payrollMonth} payroll run (rev ${prepared.revision}).`, 'success');
      await loadAll();
    } catch (err) {
      pushToast(err instanceof ApiClientError ? err.message : 'Payroll preparation failed.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleApproveRun = async (run: BranchPayrollRunDto) => {
    if (!activeOrgId || !effectiveBranchId) return;
    setBusy(true);
    try {
      await hrmsBiApi.approvePayrollRun(activeOrgId, effectiveBranchId, run.id, run.revision);
      pushToast(`Approved & posted ${formatMonthLabel(run.monthStart, run.month)} payroll run to GL.`, 'success');
      await loadAll();
    } catch (err) {
      pushToast(err instanceof ApiClientError ? err.message : 'Approval rejected.', 'error');
    } finally {
      setBusy(false);
    }
  };

  if (!canReadHr) {
    return (
      <OwnerShell title="HR and Payroll">
        <DeniedState
          title="HRMS Access Restricted"
          description="Your active role does not hold HR_READ permission."
        />
      </OwnerShell>
    );
  }

  const s = summaryData?.summary;

  return (
    <OwnerShell title="HR, Leave, Commissions & Payroll" breadcrumbLabel="Phase 9 HRMS">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginBottom: 16 }}>
        <select
          className="forge-select"
          style={{ width: 240 }}
          value={effectiveBranchId}
          onChange={(e) => setSelectedBranchId(e.target.value)}
        >
          {branches.map((b) => (
            <option key={b.id} value={b.id}>{b.code} — {b.name}</option>
          ))}
        </select>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {canWriteHr ? (
            <>
              <button type="button" className="forge-btn-secondary" onClick={() => setEmpModalOpen(true)}>
                <Plus size={14} /> Add Staff
              </button>
              <button type="button" className="forge-btn-secondary" onClick={() => setLeaveModalOpen(true)} disabled={(summaryData?.employees.length ?? 0) === 0}>
                <CalendarClock size={14} /> Log Leave
              </button>
              <button type="button" className="forge-btn-secondary" onClick={() => setCommModalOpen(true)}>
                <BadgeIndianRupee size={14} /> Commission Rule
              </button>
            </>
          ) : null}
          {canPreparePayroll && branchEmployees.length > 0 ? (
            <button type="button" className="forge-btn-primary" onClick={handleOpenPayrollModal}>
              <WalletCards size={14} /> Prepare Payroll Run
            </button>
          ) : null}
        </div>
      </div>

      {errorText ? <ErrorState message={errorText} onRetry={() => void loadAll()} /> : null}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 14, marginBottom: 18 }}>
        <KpiCard label="Active Staff" value={`${s?.activeEmployees ?? 0} / ${s?.totalEmployees ?? 0}`} subtext={`${s?.activeTrainers ?? 0} active coaches/trainers`} badge={<Users size={16} />} />
        <KpiCard label="Pending Leaves" value={String(s?.pendingLeaveRequests ?? 0)} subtext="Awaiting manager decision" badge={<CalendarClock size={16} />} />
        <KpiCard label="Monthly Base Payroll" value={s?.monthlyScheduledPayrollFormatted ?? '₹0.00'} subtext="Active staff compensation schedule" badge={<WalletCards size={16} />} />
        <KpiCard label="Commission Rules" value={String(summaryData?.commissionRules.length ?? 0)} subtext="PT & sales incentive structures" badge={<BadgeIndianRupee size={16} />} />
      </div>

      {loading ? (
        <div className="forge-card" style={{ padding: 24, fontSize: 13, color: 'var(--forge-ink-muted)' }}>
          Loading HR roster, leaves, and payroll ledger...
        </div>
      ) : (
        <div style={{ display: 'grid', gap: 16 }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: 16 }}>
            {/* Staff Directory */}
            <div className="forge-card" style={{ padding: 18 }}>
              <h3 style={{ margin: '0 0 10px', fontSize: 15, fontWeight: 800 }}>
                Staff &amp; Coaches ({summaryData?.employees.length ?? 0})
              </h3>
              {(summaryData?.employees.length ?? 0) === 0 ? (
                <EmptyState title="No Staff Yet" description="Add branch trainers, receptionists, and managers to track attendance and payroll." />
              ) : (
                <div style={{ overflowX: 'auto' }}>
                  <table className="forge-table" style={{ width: '100%', fontSize: 12 }}>
                    <thead>
                      <tr>
                        <th align="left">Code</th>
                        <th align="left">Name &amp; Role</th>
                        <th align="right">Base Comp</th>
                        <th align="right">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {summaryData?.employees.map((emp) => (
                        <tr key={emp.id}>
                          <td style={{ fontWeight: 800 }}>{emp.employeeCode}</td>
                          <td>
                            <strong>{emp.fullName}</strong>
                            <div style={{ fontSize: 11, color: 'var(--forge-ink-muted)' }}>
                              {emp.designation} · {emp.department}
                            </div>
                          </td>
                          <td align="right">{emp.grossConfiguredFormatted}</td>
                          <td align="right">
                            <StatusBadge status={emp.status === 'ACTIVE' ? 'ACTIVE' : 'PAUSED'} label={emp.status} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Leaves & Commission Rules */}
            <div style={{ display: 'grid', gap: 16 }}>
              <div className="forge-card" style={{ padding: 18 }}>
                <h3 style={{ margin: '0 0 10px', fontSize: 15, fontWeight: 800 }}>Pending Leave Queue</h3>
                {(summaryData?.pendingLeaves.length ?? 0) === 0 ? (
                  <div style={{ fontSize: 12, color: 'var(--forge-ink-muted)' }}>Zero pending leave requests.</div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {summaryData?.pendingLeaves.map((lv) => (
                      <div key={lv.id} style={{ padding: 10, borderRadius: 10, border: '1px solid var(--forge-border)', backgroundColor: 'var(--forge-surface-muted)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                        <div style={{ fontSize: 12 }}>
                          <strong>{lv.employee?.fullName ?? 'Employee'}</strong> ({lv.leaveType} · {lv.daysCount}d)
                          <div style={{ fontSize: 11, color: 'var(--forge-ink-muted)' }}>
                            {lv.startDate ? lv.startDate.slice(0, 10) : '—'} → {lv.endDate ? lv.endDate.slice(0, 10) : '—'} {lv.reason ? `· ${lv.reason}` : ''}
                          </div>
                        </div>
                        {canWriteHr ? (
                          <div style={{ display: 'flex', gap: 6 }}>
                            <button type="button" className="forge-btn-primary" style={{ padding: '4px 8px', fontSize: 11 }} disabled={busy} onClick={() => void handleDecideLeave(lv.id, 'APPROVED')}>
                              <CheckCircle2 size={12} /> Approve
                            </button>
                            <button type="button" className="forge-btn-secondary" style={{ padding: '4px 8px', fontSize: 11 }} disabled={busy} onClick={() => void handleDecideLeave(lv.id, 'REJECTED')}>
                              <XCircle size={12} /> Reject
                            </button>
                          </div>
                        ) : null}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="forge-card" style={{ padding: 18 }}>
                <h3 style={{ margin: '0 0 10px', fontSize: 15, fontWeight: 800 }}>Trainer Commission Rules</h3>
                {(summaryData?.commissionRules.length ?? 0) === 0 ? (
                  <div style={{ fontSize: 12, color: 'var(--forge-ink-muted)' }}>No active commission rules configured yet.</div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {summaryData?.commissionRules.map((c) => (
                      <div key={c.id} style={{ padding: '8px 10px', borderRadius: 10, backgroundColor: 'var(--forge-surface-muted)', display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
                        <div>
                          <strong>{c.name}</strong>
                          <div style={{ fontSize: 11, color: 'var(--forge-ink-muted)' }}>{c.triggerType} · Eff {c.effectiveFrom}</div>
                        </div>
                        <div style={{ textAlign: 'right', fontWeight: 800 }}>
                          {c.flatFormatted} + {c.ratePct}%
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Payroll Runs & Payslips */}
          <div className="forge-card" style={{ padding: 18 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, flexWrap: 'wrap', gap: 8 }}>
              <div>
                <h3 style={{ margin: 0, fontSize: 15, fontWeight: 800 }}>Branch Payroll Runs &amp; Accounting Accrual</h3>
                <div style={{ fontSize: 11, color: 'var(--forge-ink-muted)', marginTop: 2 }}>
                  {summaryData?.statutoryComplianceNotice}
                </div>
              </div>
              <StatusBadge status={canReadPayroll ? 'ACTIVE' : 'DENIED'} label={canReadPayroll ? 'PAYROLL_READ' : 'Restricted'} />
            </div>

            {!canReadPayroll ? (
              <DeniedState title="Payroll Restricted" description="Your role requires PAYROLL_READ permission to view salary runs and payslips." />
            ) : payrollRuns.length === 0 ? (
              <EmptyState title="No Payroll Runs for Branch" description="Prepare a monthly payroll draft to calculate net pay and post GL accruals upon approval." />
            ) : (
              <div style={{ display: 'grid', gap: 12 }}>
                <div style={{ overflowX: 'auto' }}>
                  <table className="forge-table" style={{ width: '100%', fontSize: 12 }}>
                    <thead>
                      <tr>
                        <th align="left">Month</th>
                        <th align="left">Status</th>
                        <th align="right">Rev</th>
                        <th align="right">Gross</th>
                        <th align="right">Withholding</th>
                        <th align="right">Net Pay</th>
                        <th align="right">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {payrollRuns.map((run) => (
                        <tr key={run.id}>
                          <td style={{ fontWeight: 800 }}>{formatMonthLabel(run.monthStart, run.month)}</td>
                          <td>
                            <StatusBadge status={run.status === 'POSTED' || run.status === 'APPROVED' ? 'ACTIVE' : 'SETUP'} label={run.status} />
                          </td>
                          <td align="right">{run.revision}</td>
                          <td align="right">{formatInrMinor(run.grossMinor)}</td>
                          <td align="right">{formatInrMinor(run.withholdingMinor)}</td>
                          <td align="right" style={{ fontWeight: 800 }}>{formatInrMinor(run.netMinor)}</td>
                          <td align="right" style={{ whiteSpace: 'nowrap' }}>
                            <button
                              type="button"
                              className="forge-btn-secondary"
                              style={{ padding: '3px 7px', fontSize: 10, marginRight: 4 }}
                              onClick={async () => {
                                if (!activeOrgId || !effectiveBranchId) return;
                                const detail = await hrmsBiApi.getBranchPayrollDetail(activeOrgId, effectiveBranchId, run.id);
                                setSelectedRunDetail(detail);
                              }}
                            >
                              Lines
                            </button>
                            {canApprovePayroll && run.status === 'DRAFT' ? (
                              <button
                                type="button"
                                className="forge-btn-primary"
                                style={{ padding: '3px 8px', fontSize: 10 }}
                                disabled={busy}
                                onClick={() => void handleApproveRun(run)}
                              >
                                Approve &amp; Post
                              </button>
                            ) : null}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {selectedRunDetail ? (
                  <div style={{ borderTop: '1px solid var(--forge-border)', paddingTop: 12 }}>
                    <h4 style={{ margin: '0 0 8px', fontSize: 13, fontWeight: 800 }}>
                      Payslip Lines — {formatMonthLabel(selectedRunDetail.monthStart, selectedRunDetail.month)} ({selectedRunDetail.status})
                    </h4>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))', gap: 8 }}>
                      {(selectedRunDetail.lines ?? []).map((line) => {
                        const empNameLabel = line.employee?.fullName ?? line.employeeName ?? 'Staff';
                        const empCodeLabel = line.employee?.code ?? line.employeeCode ?? 'EMP';
                        return (
                        <div key={line.id} style={{ padding: 10, borderRadius: 10, border: '1px solid var(--forge-border)', backgroundColor: 'var(--forge-surface-muted)', fontSize: 12, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                          <div>
                            <strong>{empNameLabel}</strong> ({empCodeLabel})
                            <div style={{ fontSize: 11, color: 'var(--forge-ink-muted)' }}>
                              Gross {formatInrMinor(line.grossMinor)} · Net {formatInrMinor(line.netMinor)}
                            </div>
                          </div>
                          <button
                            type="button"
                            className="forge-btn-secondary"
                            style={{ padding: '4px 8px', fontSize: 10, display: 'inline-flex', alignItems: 'center', gap: 4 }}
                            onClick={() => void hrmsBiApi.downloadPayslipPdf(activeOrgId, effectiveBranchId, selectedRunDetail.id, line.employeeId, `${empCodeLabel}-${formatMonthLabel(selectedRunDetail.monthStart, selectedRunDetail.month)}`)}
                          >
                            <FileDown size={12} /> PDF
                          </button>
                        </div>
                        );
                      })}
                    </div>
                  </div>
                ) : null}
              </div>
            )}
          </div>
        </div>
      )}

      <Modal open={empModalOpen} title="Add Branch Staff / Coach" onClose={() => setEmpModalOpen(false)}>
        <form onSubmit={handleCreateEmployee} style={{ display: 'grid', gap: 10 }}>
          <input className="forge-input" placeholder="Employee Code (e.g. TRN_002)" value={empCode} onChange={(e) => setEmpCode(e.target.value)} required />
          <input className="forge-input" placeholder="Full Name" value={empName} onChange={(e) => setEmpName(e.target.value)} required />
          <input className="forge-input" placeholder="Job Title (e.g. Personal Trainer)" value={empTitle} onChange={(e) => setEmpTitle(e.target.value)} required />
          <input className="forge-input" type="date" value={empHiredOn} onChange={(e) => setEmpHiredOn(e.target.value)} required />
          <button type="submit" className="forge-btn-primary" disabled={busy}>{busy ? 'Saving...' : 'Create Staff Record'}</button>
        </form>
      </Modal>

      <Modal open={leaveModalOpen} title="Log Employee Leave Request" onClose={() => setLeaveModalOpen(false)}>
        <form onSubmit={handleCreateLeave} style={{ display: 'grid', gap: 10 }}>
          <select className="forge-select" value={leaveEmpId} onChange={(e) => setLeaveEmpId(e.target.value)} required>
            {(summaryData?.employees ?? []).map((emp) => (
              <option key={emp.id} value={emp.id}>{emp.employeeCode} — {emp.fullName}</option>
            ))}
          </select>
          <select className="forge-select" value={leaveType} onChange={(e) => setLeaveType(e.target.value as 'CASUAL' | 'SICK' | 'EARNED' | 'UNPAID')}>
            <option value="CASUAL">Casual Leave</option>
            <option value="SICK">Sick Leave</option>
            <option value="EARNED">Earned Leave</option>
            <option value="UNPAID">Unpaid Leave</option>
          </select>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            <input className="forge-input" type="date" value={leaveStart} onChange={(e) => setLeaveStart(e.target.value)} required />
            <input className="forge-input" type="date" value={leaveEnd} onChange={(e) => setLeaveEnd(e.target.value)} required />
          </div>
          <input className="forge-input" type="number" min="1" max="60" placeholder="Days" value={leaveDays} onChange={(e) => setLeaveDays(e.target.value)} required />
          <input className="forge-input" placeholder="Reason (optional)" value={leaveReason} onChange={(e) => setLeaveReason(e.target.value)} />
          <button type="submit" className="forge-btn-primary" disabled={busy}>{busy ? 'Submitting...' : 'Submit Leave'}</button>
        </form>
      </Modal>

      <Modal open={commModalOpen} title="Create Trainer Commission Rule" onClose={() => setCommModalOpen(false)}>
        <form onSubmit={handleCreateCommissionRule} style={{ display: 'grid', gap: 10 }}>
          <input className="forge-input" placeholder="Rule Name" value={commName} onChange={(e) => setCommName(e.target.value)} required />
          <select className="forge-select" value={commTrigger} onChange={(e) => setCommTrigger(e.target.value as 'PT_SESSION' | 'MEMBERSHIP_SALE' | 'MEMBERSHIP_RENEWAL')}>
            <option value="PT_SESSION">PT Session Completed</option>
            <option value="MEMBERSHIP_SALE">New Membership Sale</option>
            <option value="MEMBERSHIP_RENEWAL">Membership Renewal</option>
          </select>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            <input className="forge-input" type="number" min="0" placeholder="Flat Amount (INR)" value={commFlatInr} onChange={(e) => setCommFlatInr(e.target.value)} />
            <input className="forge-input" type="number" min="0" max="50" step="0.5" placeholder="Rate (%)" value={commRatePct} onChange={(e) => setCommRatePct(e.target.value)} />
          </div>
          <button type="submit" className="forge-btn-primary" disabled={busy}>{busy ? 'Saving...' : 'Save Commission Rule'}</button>
        </form>
      </Modal>

      <Modal open={payrollModalOpen} title="Prepare Monthly Branch Payroll" onClose={() => setPayrollModalOpen(false)}>
        <form onSubmit={handlePreparePayroll} style={{ display: 'grid', gap: 10 }}>
          <input className="forge-input" type="month" value={payrollMonth} onChange={(e) => setPayrollMonth(e.target.value)} required />
          <div style={{ display: 'grid', gap: 8, maxHeight: 260, overflowY: 'auto' }}>
            {branchEmployees.map((emp) => (
              <div key={emp.id} style={{ padding: 8, borderRadius: 8, backgroundColor: 'var(--forge-surface-muted)', fontSize: 12 }}>
                <div style={{ fontWeight: 800, marginBottom: 4 }}>{emp.fullName} ({emp.employeeCode})</div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                  <label style={{ fontSize: 11, fontWeight: 700, display: 'grid', gap: 4 }}>
                    Gross Pay (INR)
                    <input
                      className="forge-input"
                      type="number"
                      min="1"
                      placeholder="Gross INR"
                      value={payrollGrossInr[emp.id] ?? '30000'}
                      onChange={(e) => setPayrollGrossInr((p) => ({ ...p, [emp.id]: e.target.value }))}
                    />
                  </label>
                  <label style={{ fontSize: 11, fontWeight: 700, display: 'grid', gap: 4 }}>
                    TDS/PF Withhold (INR)
                    <input
                      className="forge-input"
                      type="number"
                      min="0"
                      placeholder="TDS/PF Withhold INR"
                      value={payrollWithholdInr[emp.id] ?? '0'}
                      onChange={(e) => setPayrollWithholdInr((p) => ({ ...p, [emp.id]: e.target.value }))}
                    />
                  </label>
                </div>
              </div>
            ))}
          </div>
          <button type="submit" className="forge-btn-primary" disabled={busy}>{busy ? 'Preparing...' : 'Prepare Draft Run'}</button>
        </form>
      </Modal>
    </OwnerShell>
  );
}
