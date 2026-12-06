'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, CheckCircle2, Clock, MessageSquare, RefreshCw, UserCheck } from 'lucide-react';
import { useOwnerApp } from '@/components/owner-provider';
import { OwnerShell } from '@/components/shell/OwnerShell';
import { DeniedState, EmptyState, ErrorState, KpiCard, StatusBadge } from '@/components/ui/Primitives';
import { ApiClientError, ownerApi, OwnerOverviewResponse } from '@/lib/api';
import { communicationApi, ConversationSummaryDto } from '@/lib/communication-api';
import { crmApi, CrmTaskDto, CrmTrialDto } from '@/lib/crm-api';

export default function TodaysWorkPage() {
  const { authenticated, activeOrgId, activeBranchId, hasPermission, pushToast } = useOwnerApp();
  const [loading, setLoading] = useState(true);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [overview, setOverview] = useState<OwnerOverviewResponse | null>(null);
  const [tasks, setTasks] = useState<CrmTaskDto[]>([]);
  const [trials, setTrials] = useState<CrmTrialDto[]>([]);
  const [unreadThreads, setUnreadThreads] = useState<ConversationSummaryDto[]>([]);

  const loadWorkQueue = useCallback(async () => {
    if (!authenticated || !activeOrgId || !hasPermission('DASHBOARD_READ')) return;
    setLoading(true);
    setErrorText(null);
    try {
      const ov = await ownerApi.getOverview(activeOrgId, activeBranchId || undefined);
      setOverview(ov);

      const promises: Promise<unknown>[] = [];
      if (hasPermission('CRM_READ')) {
        promises.push(
          crmApi
            .listTasks(activeOrgId, { branchId: activeBranchId || undefined })
            .then((r) => setTasks(r.tasks.filter((t) => t.status !== 'COMPLETED' && t.status !== 'CANCELLED'))),
          crmApi
            .listTrials(activeOrgId, { branchId: activeBranchId || undefined })
            .then((r) => setTrials(r.trials.filter((t) => ['REQUESTED', 'CONFIRMED', 'RESCHEDULED'].includes(t.status)))),
        );
      }
      if (hasPermission('INBOX_READ')) {
        promises.push(
          communicationApi
            .listConversations(activeOrgId, { view: 'UNREAD', status: 'OPEN', branchId: activeBranchId || undefined })
            .then((r) => setUnreadThreads(r.conversations)),
        );
      }
      await Promise.all(promises);
    } catch (err: unknown) {
      setErrorText(err instanceof ApiClientError ? err.message : "Failed to load Today's Work.");
    } finally {
      setLoading(false);
    }
  }, [activeBranchId, activeOrgId, authenticated, hasPermission]);

  useEffect(() => {
    void loadWorkQueue();
  }, [loadWorkQueue]);

  const completeTask = async (taskId: string) => {
    if (!activeOrgId) return;
    try {
      await crmApi.updateTask(activeOrgId, taskId, { status: 'COMPLETED' });
      pushToast('Follow-up task completed', 'success');
      void loadWorkQueue();
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : 'Unable to complete task', 'error');
    }
  };

  const kpiValue = (key: string) => overview?.kpiSlots.find((s) => s.key === key)?.value ?? '0';

  return (
    <OwnerShell title="Today's Work" breadcrumbLabel="Today's Work">
      {!hasPermission('DASHBOARD_READ') ? (
        <DeniedState
          title="Workspace Access Restricted"
          description="Your role does not hold DASHBOARD_READ permissions."
        />
      ) : errorText ? (
        <ErrorState message={errorText} onRetry={loadWorkQueue} />
      ) : loading || !overview ? (
        <div className="forge-card" style={{ padding: 26, fontWeight: 700 }}>
          Loading daily operational queue...
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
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
                'radial-gradient(600px 160px at 8% 0%, rgba(173, 39, 32, 0.16), transparent 65%), var(--forge-surface)',
            }}
          >
            <div>
              <div style={{ fontSize: 15, fontWeight: 800 }}>
                Daily Operational Execution · {overview.organization.name}
              </div>
              <div style={{ fontSize: 12, color: 'var(--forge-ink-muted)', marginTop: 3 }}>
                Prioritized queue of front-desk arrivals, overdue callbacks, unread customer threads, and billing exceptions.
              </div>
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <Link href="/owner/front-desk" className="forge-btn-primary" style={{ textDecoration: 'none' }}>
                Open Front Desk
              </Link>
              <Link href="/owner/inbox" className="forge-btn-secondary" style={{ textDecoration: 'none' }}>
                Open Inbox ({unreadThreads.length})
              </Link>
              <button type="button" className="forge-btn-secondary" onClick={loadWorkQueue}>
                <RefreshCw size={14} /> Refresh
              </button>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12 }}>
            <KpiCard label="Today Check-Ins" value={kpiValue('daily_checkins')} subtext="Allowed & override entries today" />
            <KpiCard label="PT Sessions Today" value={kpiValue('pt_sessions_today')} subtext="Scheduled & active PT appointments" />
            <KpiCard label="Pending Follow-Ups" value={String(tasks.length)} subtext="Open sales & retention callbacks" />
            <KpiCard label="Unread Inbox Threads" value={String(unreadThreads.length)} subtext="Awaiting staff response" />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 16 }}>
            <section className="forge-card" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <h2 style={{ margin: 0, fontSize: 14, fontWeight: 800, display: 'flex', gap: 6, alignItems: 'center' }}>
                  <Clock size={15} /> Open Follow-Up Tasks ({tasks.length})
                </h2>
                <Link href="/owner/crm" style={{ fontSize: 12, fontWeight: 700, color: 'var(--forge-accent-glow)' }}>
                  CRM Pipeline
                </Link>
              </div>
              {tasks.length === 0 ? (
                <EmptyState title="All Caught Up" description="No open CRM follow-up callbacks pending." />
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {tasks.slice(0, 8).map((t) => (
                    <div
                      key={t.id}
                      style={{
                        padding: 10,
                        borderRadius: 10,
                        border: '1px solid var(--forge-border)',
                        backgroundColor: 'var(--forge-surface-muted)',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: 10,
                      }}
                    >
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: 13, fontWeight: 800 }}>{t.title}</div>
                        <div style={{ fontSize: 11, color: 'var(--forge-ink-muted)' }}>
                          {t.lead?.fullName ?? t.lead?.leadNumber ?? 'General'} · Due {new Date(t.dueAt).toLocaleDateString()}
                          {t.isOverdue ? ' · OVERDUE' : ''}
                        </div>
                      </div>
                      {hasPermission('CRM_WRITE') ? (
                        <button
                          type="button"
                          className="forge-btn-secondary"
                          style={{ padding: '5px 9px', fontSize: 11, display: 'inline-flex', gap: 4, alignItems: 'center', flexShrink: 0 }}
                          onClick={() => void completeTask(t.id)}
                        >
                          <CheckCircle2 size={13} /> Done
                        </button>
                      ) : null}
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="forge-card" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <h2 style={{ margin: 0, fontSize: 14, fontWeight: 800, display: 'flex', gap: 6, alignItems: 'center' }}>
                  <MessageSquare size={15} /> Unread Business Threads ({unreadThreads.length})
                </h2>
                <Link href="/owner/inbox" style={{ fontSize: 12, fontWeight: 700, color: 'var(--forge-accent-glow)' }}>
                  Open Inbox
                </Link>
              </div>
              {unreadThreads.length === 0 ? (
                <EmptyState title="Inbox Zero" description="All customer messages have been read and acknowledged." />
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {unreadThreads.slice(0, 6).map((c) => (
                    <Link
                      key={c.id}
                      href="/owner/inbox"
                      style={{
                        textDecoration: 'none',
                        color: 'var(--forge-ink)',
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
                        <div style={{ fontSize: 13, fontWeight: 800 }}>{c.title}</div>
                        <div style={{ fontSize: 11, color: 'var(--forge-ink-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {c.lastMessagePreview ?? 'New conversation'}
                        </div>
                      </div>
                      <StatusBadge status="ACTIVE" label={`${c.unreadCount} unread`} />
                    </Link>
                  ))}
                </div>
              )}
            </section>
          </div>

          <section className="forge-card" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h2 style={{ margin: 0, fontSize: 14, fontWeight: 800, display: 'flex', gap: 6, alignItems: 'center' }}>
                <UserCheck size={15} /> Pending Priorities &amp; Scheduled Trials ({trials.length})
              </h2>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 10 }}>
              {overview.todaysActions.map((act) => (
                <div
                  key={act.id}
                  style={{
                    padding: 12,
                    borderRadius: 12,
                    border: '1px solid var(--forge-border)',
                    backgroundColor: 'var(--forge-surface-muted)',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 10,
                  }}
                >
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 800 }}>{act.title}</div>
                    <div style={{ fontSize: 11, color: 'var(--forge-ink-muted)', marginTop: 2 }}>{act.detail}</div>
                  </div>
                  <Link href={act.targetRoute} className="forge-btn-primary" style={{ textDecoration: 'none', flexShrink: 0, padding: '6px 10px', fontSize: 11 }}>
                    Go <ArrowRight size={13} />
                  </Link>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}
    </OwnerShell>
  );
}
