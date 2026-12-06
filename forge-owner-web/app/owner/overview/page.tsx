'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, RefreshCw } from 'lucide-react';
import { formatMinorUnits } from '@/lib/money';
import { ApiClientError, ownerApi, OwnerOverviewResponse } from '@/lib/api';
import { useOwnerApp } from '@/components/owner-provider';
import { OwnerShell } from '@/components/shell/OwnerShell';
import { DataTable, TableColumn } from '@/components/ui/DataTable';
import {
  DateRangeSelector,
  DeniedState,
  ErrorState,
  FilterSelect,
  KpiCard,
  SearchField,
  StatusBadge,
} from '@/components/ui/Primitives';

export default function OverviewPage() {
  const { authenticated, activeOrgId, activeBranchId, hasPermission } = useOwnerApp();
  const [data, setData] = useState<OwnerOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [branchQuery, setBranchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [dateRange, setDateRange] = useState({ from: '2026-12-01', to: '2026-12-31' });

  const loadOverview = useCallback(async () => {
    if (!authenticated || !activeOrgId) return;
    setLoading(true);
    setErrorText(null);
    try {
      const res = await ownerApi.getOverview(
        activeOrgId,
        activeBranchId || undefined,
        dateRange.from,
        dateRange.to,
      );
      setData(res);
    } catch (err: unknown) {
      setErrorText(
        err instanceof ApiClientError ? err.message : 'Failed to load owner dashboard.',
      );
    } finally {
      setLoading(false);
    }
  }, [activeBranchId, activeOrgId, authenticated, dateRange.from, dateRange.to]);

  useEffect(() => {
    if (authenticated && activeOrgId) {
      loadOverview();
    }
  }, [loadOverview, authenticated, activeOrgId]);

  const filteredKpis = useMemo(() => {
    if (!data) return [];
    if (categoryFilter === 'ALL') return data.kpiSlots;
    return data.kpiSlots.filter((s) => s.category === categoryFilter);
  }, [categoryFilter, data]);

  const filteredBranches = useMemo(() => {
    if (!data) return [];
    const q = branchQuery.trim().toLowerCase();
    return data.branches.filter(
      (b) =>
        !q ||
        b.name.toLowerCase().includes(q) ||
        b.code.toLowerCase().includes(q) ||
        (b.locality ?? '').toLowerCase().includes(q),
    );
  }, [branchQuery, data]);

  const branchCols: TableColumn<OwnerOverviewResponse['branches'][number]>[] = [
    { key: 'code', header: 'Code', render: (b) => <strong className="tabular-nums">{b.code}</strong> },
    { key: 'name', header: 'Branch Name', render: (b) => b.name },
    {
      key: 'loc',
      header: 'Location',
      render: (b) => [b.locality, b.city].filter(Boolean).join(', ') || '—',
    },
    {
      key: 'cap',
      header: 'Capacity',
      align: 'right',
      render: (b) => (b.maxCapacity ? `${b.maxCapacity}` : 'Unset'),
    },
    {
      key: 'status',
      header: 'Status',
      render: (b) => (
        <StatusBadge
          status={b.status === 'ACTIVE' ? 'ACTIVE' : b.status === 'SETUP' ? 'SETUP' : 'INACTIVE'}
        />
      ),
    },
  ];

  return (
    <OwnerShell title="Executive Overview" breadcrumbLabel="Overview">
      {!hasPermission('DASHBOARD_READ') ? (
        <DeniedState
          title="Dashboard Access Denied"
          description="Your assigned role does not hold DASHBOARD_READ permissions."
        />
      ) : errorText ? (
        <ErrorState message={errorText} onRetry={loadOverview} />
      ) : loading || !data ? (
        <div className="forge-card" style={{ padding: 28, fontWeight: 700 }}>
          Loading live PostgreSQL organization metrics...
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          {/* Honest Foundation Status Strip */}
          <div
            className="forge-card"
            style={{
              padding: 18,
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: 12,
              background:
                'radial-gradient(650px 180px at 8% 0%, rgba(173, 39, 32, 0.16), transparent 65%), var(--forge-surface)',
            }}
          >
            <div>
              <div style={{ fontSize: 15, fontWeight: 800 }}>
                FORGE Owner OS — Multi-Branch Command Center
              </div>
              <div style={{ fontSize: 12, color: 'var(--forge-ink-muted)', marginTop: 3 }}>
                Live PostgreSQL telemetry ({data.dateRange?.from ?? dateRange.from} →{' '}
                {data.dateRange?.to ?? dateRange.to}) · {data.organization.baseCurrency} · FY starts month{' '}
                {data.organization.fiscalYearStartMonth}
              </div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <DateRangeSelector from={dateRange.from} to={dateRange.to} onChange={setDateRange} />
              <Link href="/owner/today" className="forge-btn-primary" style={{ textDecoration: 'none' }}>
                Today&apos;s Work
              </Link>
              <Link href="/owner/front-desk" className="forge-btn-secondary" style={{ textDecoration: 'none' }}>
                Front Desk
              </Link>
              <button type="button" className="forge-btn-secondary" onClick={loadOverview}>
                <RefreshCw size={14} /> Refresh
              </button>
            </div>
          </div>

          {/* Real Authoritative PostgreSQL Foundation Metrics */}
          <section>
            <h2 style={{ fontSize: 14, fontWeight: 800, margin: '0 0 10px' }}>
              Authoritative Phase 1 Counts
            </h2>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
                gap: 14,
              }}
            >
              <KpiCard
                label="Active Branches"
                value={data.liveFoundationMetrics.activeBranchesCount}
                subtext={`${data.liveFoundationMetrics.totalVisibleBranchesCount} visible in your current scope`}
                badge={<StatusBadge status="ACTIVE" label="Live" />}
              />
              <KpiCard
                label="Legal Entities"
                value={data.liveFoundationMetrics.legalEntitiesCount}
                subtext="Configured tax & billing entities"
                badge={<StatusBadge status="ACTIVE" label="Live" />}
              />
              <KpiCard
                label="Staff Role Assignments"
                value={data.liveFoundationMetrics.staffRolesAssignedCount}
                subtext="Active multi-branch RBAC memberships"
                badge={<StatusBadge status="ACTIVE" label="Live" />}
              />
              <KpiCard
                label="Audit Trail Events"
                value={data.liveFoundationMetrics.auditEventsCount}
                subtext="Immutable governance & security events"
                badge={<StatusBadge status="ACTIVE" label="Live" />}
              />
              <KpiCard
                label="Chennai Directory Reference"
                value={data.liveFoundationMetrics.directoryGymsBenchmarkCount}
                subtext="Seeded public gym records in PostgreSQL"
                badge={<StatusBadge status="ACTIVE" label="Directory" />}
              />
            </div>
          </section>

          {/* Planned Phase 2-7 KPIs (Strictly Honest Unconfigured States) */}
          <section>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
                flexWrap: 'wrap',
                marginBottom: 10,
              }}
            >
              <h2 style={{ fontSize: 14, fontWeight: 800, margin: 0 }}>
                Business, Finance &amp; Operations KPIs
              </h2>
              <FilterSelect
                value={categoryFilter}
                onChange={setCategoryFilter}
                options={[
                  { value: 'ALL', label: 'All Categories' },
                  { value: 'FINANCE', label: 'Finance & Debt' },
                  { value: 'MEMBERS', label: 'Memberships' },
                  { value: 'CRM', label: 'CRM & Leads' },
                  { value: 'OPERATIONS', label: 'Inventory' },
                  { value: 'HRMS', label: 'HR & Payroll' },
                ]}
              />
            </div>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                gap: 14,
              }}
            >
              {filteredKpis.map((slot) => {
                const isLive = slot.status === 'LIVE' && slot.value !== null;
                const displayVal = isLive
                  ? slot.currency
                    ? formatMinorUnits(String(slot.value), '0.00', slot.currency)
                    : String(slot.value)
                  : 'Not configured';
                return (
                  <KpiCard
                    key={slot.key}
                    label={slot.label}
                    value={displayVal}
                    subtext={slot.note}
                    badge={
                      isLive ? (
                        <StatusBadge status="ACTIVE" label="Live" />
                      ) : (
                        <StatusBadge status="UNCONFIGURED" label={`Phase ${slot.scheduledPhase}`} />
                      )
                    }
                  />
                );
              })}
            </div>
          </section>

          {/* Interactive Revenue/Cashflow, Funnel & Branch Charts */}
          <section
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))',
              gap: 14,
            }}
          >
            <div className="forge-card" style={{ padding: 16 }}>
              <div style={{ fontSize: 13, fontWeight: 800, marginBottom: 4 }}>
                Window Cash Flow (Inflows vs Outflows)
              </div>
              <div style={{ fontSize: 11, color: 'var(--forge-ink-muted)', marginBottom: 12 }}>
                Posted payments &amp; expenses for {data.dateRange?.from ?? dateRange.from} → {data.dateRange?.to ?? dateRange.to}
              </div>
              {(data.charts?.cashflowBars.length ?? 0) === 0 ? (
                <div style={{ fontSize: 12, color: 'var(--forge-ink-muted)', padding: '18px 0' }}>
                  No posted payments or expenses recorded in this date window.
                </div>
              ) : (
                (() => {
                  const bars = data.charts!.cashflowBars;
                  const maxVal = Math.max(1, ...bars.flatMap((b) => [b.inflows, b.outflows]));
                  return (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      {bars.map((b) => (
                        <div key={b.label} style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11 }}>
                            <span style={{ fontWeight: 700 }}>{b.label}</span>
                            <span className="tabular-nums" style={{ color: 'var(--forge-ink-muted)' }}>
                              +{b.inflows.toFixed(0)} / -{b.outflows.toFixed(0)} {data.organization.baseCurrency}
                            </span>
                          </div>
                          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 4 }}>
                            <div style={{ height: 7, borderRadius: 99, backgroundColor: 'var(--forge-surface-muted)', overflow: 'hidden' }}>
                              <div style={{ height: '100%', width: `${Math.min(100, (b.inflows / maxVal) * 100)}%`, backgroundColor: '#16A34A' }} />
                            </div>
                            <div style={{ height: 7, borderRadius: 99, backgroundColor: 'var(--forge-surface-muted)', overflow: 'hidden' }}>
                              <div style={{ height: '100%', width: `${Math.min(100, (b.outflows / maxVal) * 100)}%`, backgroundColor: 'var(--forge-accent)' }} />
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  );
                })()
              )}
            </div>

            <div className="forge-card" style={{ padding: 16 }}>
              <div style={{ fontSize: 13, fontWeight: 800, marginBottom: 4 }}>
                CRM Lead Pipeline &amp; Branch Contracts
              </div>
              <div style={{ fontSize: 11, color: 'var(--forge-ink-muted)', marginBottom: 12 }}>
                Live distribution across pipeline statuses &amp; branch active memberships
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {(data.charts?.leadFunnel ?? []).map((f) => {
                  const totalLeads = Math.max(1, ...(data.charts?.leadFunnel ?? []).map((x) => x.count));
                  return (
                    <div key={f.stage}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, marginBottom: 2 }}>
                        <span style={{ fontWeight: 700 }}>{f.stage}</span>
                        <span className="tabular-nums">{f.count}</span>
                      </div>
                      <div style={{ height: 7, borderRadius: 99, backgroundColor: 'var(--forge-surface-muted)', overflow: 'hidden' }}>
                        <div style={{ height: '100%', width: `${(f.count / totalLeads) * 100}%`, backgroundColor: 'var(--forge-accent)' }} />
                      </div>
                    </div>
                  );
                })}
                {(data.charts?.branchBreakdown ?? []).length > 0 ? (
                  <div style={{ borderTop: '1px solid var(--forge-border)', paddingTop: 10, marginTop: 4, display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {data.charts!.branchBreakdown.map((br) => (
                      <div key={br.branchId} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
                        <span><strong>{br.code}</strong> · {br.name}</span>
                        <span className="tabular-nums" style={{ fontWeight: 700 }}>
                          {br.activeContracts} active{br.capacity ? ` / ${br.capacity} cap` : ''}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : null}
              </div>
            </div>
          </section>

          {/* Two-Column Split: Visible Branches Table + Today's Actions */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
              gap: 18,
              alignItems: 'start',
            }}
          >
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                <h2 style={{ fontSize: 14, fontWeight: 800, margin: 0 }}>
                  Authorized Branches
                </h2>
                <SearchField
                  value={branchQuery}
                  onChange={setBranchQuery}
                  placeholder="Filter branches..."
                />
              </div>
              <DataTable
                rows={filteredBranches}
                columns={branchCols}
                rowKey={(b) => b.id}
                pageSize={5}
                emptyTitle="No matching branches"
                emptyDescription="Adjust branch search filters or create a branch under Settings."
              />
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <h2 style={{ fontSize: 14, fontWeight: 800, margin: 0 }}>Today&apos;s Readiness Actions</h2>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {data.todaysActions.map((act) => (
                  <div
                    key={act.id}
                    className="forge-card"
                    style={{
                      padding: 16,
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 12,
                    }}
                  >
                    <div>
                      <div style={{ fontSize: 13, fontWeight: 800 }}>{act.title}</div>
                      <div style={{ fontSize: 12, color: 'var(--forge-ink-muted)', marginTop: 3 }}>
                        {act.detail}
                      </div>
                    </div>
                    <Link
                      href={act.targetRoute}
                      className="forge-btn-primary"
                      style={{ textDecoration: 'none', flexShrink: 0 }}
                    >
                      Open <ArrowRight size={14} />
                    </Link>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </OwnerShell>
  );
}
