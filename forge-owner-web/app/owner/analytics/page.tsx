'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { BarChart3, Download, Send, Sparkles } from 'lucide-react';
import { useOwnerApp } from '@/components/owner-provider';
import { OwnerShell } from '@/components/shell/OwnerShell';
import { DeniedState, ErrorState, KpiCard, StatusBadge } from '@/components/ui/Primitives';
import { ApiClientError } from '@/lib/api';
import {
  ExecutiveBiResponse,
  hrmsBiApi,
  OwnerAssistantEnvelope,
} from '@/lib/hrms-bi-api';

export default function ExecutiveAnalyticsPage() {
  const { authenticated, activeOrgId, activeBranchId, hasPermission, pushToast } = useOwnerApp();
  const [days, setDays] = useState<number>(30);
  const [report, setReport] = useState<ExecutiveBiResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorText, setErrorText] = useState<string | null>(null);

  // Read-only Owner AI Executive Assistant
  const [question, setQuestion] = useState('Summarize branch cash flow, receivables risk, and renewal priorities.');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiResponse, setAiResponse] = useState<OwnerAssistantEnvelope | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);

  const loadBi = useCallback(async () => {
    if (!authenticated || !activeOrgId || !hasPermission('REPORTS_READ')) return;
    setLoading(true);
    setErrorText(null);
    try {
      const res = await hrmsBiApi.getExecutiveBi(activeOrgId, activeBranchId || undefined, days);
      setReport(res);
    } catch (err) {
      setErrorText(err instanceof ApiClientError ? err.message : 'Failed to load Executive BI report.');
    } finally {
      setLoading(false);
    }
  }, [authenticated, activeOrgId, activeBranchId, days, hasPermission]);

  useEffect(() => {
    loadBi();
  }, [loadBi]);

  const handleAskCopilot = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeOrgId || !question.trim()) return;
    setAiLoading(true);
    setAiError(null);
    try {
      const res = await hrmsBiApi.askOwnerAssistant(activeOrgId, {
        question: question.trim(),
        branchId: activeBranchId || undefined,
      });
      setAiResponse(res);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Executive AI Assistant unavailable.';
      setAiError(msg);
      pushToast(msg, 'error');
    } finally {
      setAiLoading(false);
    }
  };

  if (!hasPermission('REPORTS_READ')) {
    return (
      <OwnerShell title="BI & AI Analytics">
        <DeniedState
          title="Executive Analytics Restricted"
          description="Your active role does not hold REPORTS_READ permission."
        />
      </OwnerShell>
    );
  }

  const csvUrl = activeOrgId
    ? `/api/proxy/owner/organizations/${activeOrgId}/analytics/executive/export.csv?days=${days}${activeBranchId ? `&branchId=${encodeURIComponent(activeBranchId)}` : ''}`
    : '#';

  return (
    <OwnerShell title="BI & AI Analytics" breadcrumbLabel="Phase 10 BI & AI">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginBottom: 16 }}>
        <p style={{ margin: 0, fontSize: 13, color: 'var(--forge-ink-muted)' }}>
          Phase 10 cross-domain Business Intelligence grounded exclusively in verified PostgreSQL records.
        </p>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          {([7, 30, 90] as const).map((w) => (
            <button
              key={w}
              type="button"
              className={days === w ? 'forge-btn-primary' : 'forge-btn-secondary'}
              onClick={() => setDays(w)}
            >
              {w} Days
            </button>
          ))}
          {hasPermission('REPORT_EXPORT') ? (
            <a className="forge-btn-secondary" href={csvUrl} download={`forge-bi-${days}d.csv`}>
              <Download size={14} /> Export CSV
            </a>
          ) : null}
        </div>
      </div>

      {errorText ? <ErrorState message={errorText} onRetry={loadBi} /> : null}

      {loading ? (
        <div className="forge-card" style={{ padding: 24, fontSize: 13, color: 'var(--forge-ink-muted)' }}>
          Computing verified multi-domain KPIs...
        </div>
      ) : report ? (
        <>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(215px, 1fr))', gap: 14, marginBottom: 20 }}>
            <KpiCard
              label={`Cash Collected (${report.windowDays}d)`}
              value={report.financial.cashCollectedFormatted}
              subtext={`${report.financial.postedPaymentsCount} posted payments`}
              badge={<BarChart3 size={16} />}
            />
            <KpiCard
              label="Operating Margin"
              value={`${report.financial.profitMarginPct}%`}
              subtext={`Net Cash: ${report.financial.netOperatingCashFormatted} · Exp: ${report.financial.postedExpensesFormatted}`}
            />
            <KpiCard
              label="Outstanding Receivables"
              value={report.financial.outstandingReceivablesFormatted}
              subtext={`${report.financial.unpaidInvoicesCount} unpaid/partial invoices`}
            />
            <KpiCard
              label="Active Memberships & Retention"
              value={`${report.membership.activeMemberships} (${report.membership.retentionRatePct}%)`}
              subtext={`+${report.membership.newMembershipsInWindow} new · ${report.membership.expiredMembershipsInWindow} expired`}
            />
            <KpiCard
              label="CRM Lead Conversion"
              value={`${report.sales.leadConversionPct}%`}
              subtext={`${report.sales.convertedLeadsInWindow} / ${report.sales.leadsInWindow} leads converted`}
            />
            <KpiCard
              label="Operations & Staff"
              value={`${report.operations.memberCheckinsInWindow} Check-ins`}
              subtext={`Inv: ${report.operations.inventoryValuationFormatted} · ${report.operations.openEquipmentTickets} open tickets · ${report.operations.activeStaffCount} staff`}
            />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 16 }}>
            {/* Read-only Owner AI Copilot */}
            <div className="forge-card" style={{ padding: 18 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 800, fontSize: 15 }}>
                  <Sparkles size={16} /> FORGE Executive AI Copilot
                </div>
                <StatusBadge status="ACTIVE" label="READ-ONLY" />
              </div>
              <p style={{ margin: '0 0 12px', fontSize: 12, color: 'var(--forge-ink-muted)' }}>
                Analyzes verified branch metrics via the shared FORGE Intelligence Layer. AI never posts accounting journals, executes payroll, or sends external customer messages.
              </p>
              <form onSubmit={handleAskCopilot} style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
                <input
                  className="forge-input"
                  value={question}
                  onChange={(e) => setQuestion(e.target.value)}
                  placeholder="Ask about branch revenue, receivables, low stock, or renewals..."
                />
                <button type="submit" className="forge-btn-primary" disabled={aiLoading}>
                  <Send size={14} /> {aiLoading ? '...' : 'Ask'}
                </button>
              </form>
              {aiError ? (
                <div style={{ padding: 10, marginBottom: 10, borderRadius: 10, border: '1px solid var(--forge-danger)', backgroundColor: 'rgba(198, 40, 40, 0.14)', color: 'var(--forge-danger)', fontSize: 12, fontWeight: 600 }}>
                  {aiError}
                </div>
              ) : null}
              {aiResponse ? (
                <div style={{ padding: 12, borderRadius: 10, backgroundColor: 'var(--forge-surface-muted)', fontSize: 13 }}>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 6 }}>
                    <StatusBadge status="ACTIVE" label={aiResponse.provenance} />
                    <span style={{ fontSize: 11, color: 'var(--forge-ink-muted)' }}>
                      {aiResponse.provider} · {aiResponse.model}
                    </span>
                  </div>
                  <div style={{ whiteSpace: 'pre-wrap', lineHeight: 1.5 }}>{aiResponse.data.answer}</div>
                  <div style={{ marginTop: 8, fontSize: 11, color: 'var(--forge-ink-muted)' }}>
                    {aiResponse.disclaimer}
                  </div>
                </div>
              ) : null}
            </div>

            {/* KPI Formula Transparency */}
            <div className="forge-card" style={{ padding: 18 }}>
              <div style={{ fontWeight: 800, fontSize: 15, marginBottom: 10 }}>
                KPI Calculation Definitions
              </div>
              <div style={{ display: 'grid', gap: 10 }}>
                {report.kpiDefinitions.map((def) => (
                  <div
                    key={def.kpi}
                    style={{
                      padding: 10,
                      borderRadius: 10,
                      backgroundColor: 'var(--forge-surface-muted)',
                      fontSize: 12,
                    }}
                  >
                    <div style={{ fontWeight: 800 }}>{def.kpi}</div>
                    <div style={{ color: 'var(--forge-ink-muted)', marginTop: 2 }}>{def.formula}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </>
      ) : null}
    </OwnerShell>
  );
}
