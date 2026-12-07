'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { PauseCircle, RefreshCw } from 'lucide-react';
import { useOwnerApp } from '@/components/owner-provider';
import { OwnerShell } from '@/components/shell/OwnerShell';
import { DeniedState, ErrorState, StatusBadge } from '@/components/ui/Primitives';
import { ApiClientError, OrgMembershipDto, ownerApi } from '@/lib/api';
import {
  AutomationWorkflowDto,
  CampaignDto,
  ChannelsOverviewDto,
  communicationApi,
  MessageTemplateDto,
} from '@/lib/communication-api';
import { InboxWorkspacePanel } from '@/components/communication/InboxWorkspacePanel';
import { ChannelsPanel, TemplatesPanel } from '@/components/communication/ChannelsTemplatesPanels';
import {
  CampaignsPanel,
  QueueConsentSlaPanel,
  WorkflowsPanel,
} from '@/components/communication/CampaignsWorkflowsQueuePanels';
import {
  KnowledgeAiPanel,
  SupportTicketsPanel,
} from '@/components/communication/WacrmKnowledgeTicketsPanels';

type InboxSection =
  | 'INBOX'
  | 'CHANNELS'
  | 'TEMPLATES'
  | 'CAMPAIGNS'
  | 'WORKFLOWS'
  | 'KNOWLEDGE'
  | 'TICKETS'
  | 'QUEUE_SLA';

export default function BusinessInboxPage() {
  const {
    authenticated,
    activeOrgId,
    activeBranchId,
    activeWorkspace,
    hasPermission,
    pushToast,
  } = useOwnerApp();

  const branches = useMemo(() => activeWorkspace?.branches ?? [], [activeWorkspace]);
  const [section, setSection] = useState<InboxSection>('INBOX');
  const [loading, setLoading] = useState(true);
  const [errorText, setErrorText] = useState<string | null>(null);

  const [channelsOverview, setChannelsOverview] = useState<ChannelsOverviewDto | null>(null);
  const [templates, setTemplates] = useState<MessageTemplateDto[]>([]);
  const [variables, setVariables] = useState<Array<{ key: string; description: string; example: string; scope: string }>>([]);
  const [campaigns, setCampaigns] = useState<CampaignDto[]>([]);
  const [workflowsData, setWorkflowsData] = useState<{
    workflows: AutomationWorkflowDto[];
    executions: Parameters<typeof WorkflowsPanel>[0]['executions'];
  }>({ workflows: [], executions: [] });
  const [queueData, setQueueData] = useState<Awaited<ReturnType<typeof communicationApi.listQueue>> | null>(null);
  const [consentData, setConsentData] = useState<Awaited<ReturnType<typeof communicationApi.listConsent>> | null>(null);
  const [analyticsData, setAnalyticsData] = useState<Awaited<ReturnType<typeof communicationApi.getAnalytics>> | null>(null);
  const [staffMembers, setStaffMembers] = useState<OrgMembershipDto[]>([]);
  const [knowledgeEntries, setKnowledgeEntries] = useState<
    Awaited<ReturnType<typeof communicationApi.listKnowledge>>['entries']
  >([]);
  const [supportTickets, setSupportTickets] = useState<
    Awaited<ReturnType<typeof communicationApi.listTickets>>['tickets']
  >([]);
  const [lastPollAt, setLastPollAt] = useState<string>(new Date().toISOString());

  const loadAll = useCallback(async () => {
    if (!authenticated || !activeOrgId || !hasPermission('INBOX_READ')) return;
    setLoading(true);
    setErrorText(null);
    try {
      const [ch, tpl, cmp, qd, cs, kb, tkt] = await Promise.all([
        communicationApi.listChannels(activeOrgId),
        communicationApi.listTemplates(activeOrgId),
        communicationApi.listCampaigns(activeOrgId, activeBranchId || undefined),
        communicationApi.listQueue(activeOrgId, activeBranchId || undefined),
        communicationApi.listConsent(activeOrgId),
        communicationApi.listKnowledge(activeOrgId, activeBranchId || undefined).catch(() => ({ entries: [] })),
        communicationApi.listTickets(activeOrgId).catch(() => ({ tickets: [] })),
      ]);
      setChannelsOverview(ch);
      setTemplates(tpl.templates);
      setVariables(tpl.variableRegistry);
      setCampaigns(cmp.campaigns);
      setQueueData(qd);
      setConsentData(cs);
      setKnowledgeEntries(kb.entries);
      setSupportTickets(tkt.tickets);

      if (hasPermission('AUTOMATION_READ')) {
        const wf = await communicationApi.listWorkflows(activeOrgId, activeBranchId || undefined);
        setWorkflowsData(wf);
      }
      if (hasPermission('COMM_REPORT_READ')) {
        const an = await communicationApi.getAnalytics(activeOrgId, activeBranchId || undefined);
        setAnalyticsData(an);
      }
      if (hasPermission('ORG_READ')) {
        const mbs = await ownerApi.listMemberships(activeOrgId);
        setStaffMembers(mbs);
      }
    } catch (err: unknown) {
      setErrorText(err instanceof ApiClientError ? err.message : 'Unable to load Business Inbox.');
    } finally {
      setLoading(false);
    }
  }, [authenticated, activeOrgId, activeBranchId, hasPermission]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  // Lightweight incremental /events/since polling for live Inbox updates
  useEffect(() => {
    if (!authenticated || !activeOrgId || !hasPermission('INBOX_READ')) return;
    const timer = setInterval(async () => {
      try {
        const poll = await communicationApi.pollEventsSince(activeOrgId, lastPollAt);
        if (poll.events.length > 0) {
          setLastPollAt(poll.serverTime);
          void loadAll();
        }
      } catch {
        // silent reconnect on next interval
      }
    }, 8000);
    return () => clearInterval(timer);
  }, [authenticated, activeOrgId, lastPollAt, hasPermission, loadAll]);

  return (
    <OwnerShell
      title="Business Inbox & Communication Automation"
      breadcrumbLabel="Business Inbox"
    >
      {!authenticated ? null : !hasPermission('INBOX_READ') ? (
        <DeniedState
          title="Business Inbox Access Denied"
          description="Your organization role does not include INBOX_READ permission. Private Member-Trainer coaching chats remain strictly separate."
        />
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              {channelsOverview ? (
                <StatusBadge
                  status={channelsOverview.runtimeFlags.openWaLiveEnabled ? 'ACTIVE' : 'PAUSED'}
                  label={
                    channelsOverview.runtimeFlags.openWaLiveEnabled
                      ? 'OpenWA Live'
                      : 'Sandbox Mock + Standby OpenWA'
                  }
                />
              ) : null}
              <StatusBadge status="PLANNED" label="Instagram DM: Phase 7" />
            </div>
            <button
              type="button"
              className="forge-btn-secondary"
              style={{ padding: '6px 10px', fontSize: 12, display: 'inline-flex', gap: 5, alignItems: 'center' }}
              onClick={() => void loadAll()}
            >
              <RefreshCw size={13} /> Sync Workspace
            </button>
          </div>
          {channelsOverview?.policy.globalPauseActive ? (
            <div
              className="forge-card"
              style={{
                padding: '10px 14px',
                borderColor: 'var(--forge-danger)',
                backgroundColor: 'rgba(220, 38, 38, 0.08)',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 10,
                flexWrap: 'wrap',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, fontWeight: 800, color: 'var(--forge-danger)' }}>
                <PauseCircle size={16} /> Global Emergency Communication Pause ACTIVE —{' '}
                {channelsOverview.policy.pauseReason ?? 'All external outbound WhatsApp dispatch is halted.'}
              </div>
              {hasPermission('EMERGENCY_PAUSE_MANAGE') ? (
                <button
                  type="button"
                  className="forge-btn-primary"
                  style={{ padding: '5px 10px', fontSize: 11 }}
                  onClick={async () => {
                    await communicationApi.setEmergencyPause(activeOrgId, false);
                    pushToast('Global outbound messaging resumed.', 'success');
                    void loadAll();
                  }}
                >
                  Lift Emergency Pause
                </button>
              ) : null}
            </div>
          ) : null}

          {/* Consolidated Sub-Workspace Pills */}
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {(
              [
                ['INBOX', 'Inbox'],
                ['CHANNELS', 'Channels & OpenWA'],
                ['TEMPLATES', `Templates (${templates.length})`],
                ['CAMPAIGNS', `Campaigns (${campaigns.length})`],
                ['WORKFLOWS', `Automation (${workflowsData.workflows.length})`],
                ['KNOWLEDGE', `Knowledge & AI (${knowledgeEntries.length})`],
                ['TICKETS', `Tickets (${supportTickets.length})`],
                ['QUEUE_SLA', `Queue, Consent & SLA (${queueData?.jobs.length ?? 0})`],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                className={section === id ? 'forge-btn-primary' : 'forge-btn-secondary'}
                style={{ padding: '7px 12px', fontSize: 12 }}
                onClick={() => setSection(id)}
              >
                {label}
              </button>
            ))}
          </div>

          {errorText ? <ErrorState message={errorText} onRetry={() => void loadAll()} /> : null}

          {loading && !channelsOverview ? (
            <div className="forge-card" style={{ padding: 24, fontSize: 13 }}>
              Loading FORGE Business Communication &amp; Automation Workspace...
            </div>
          ) : null}

          {section === 'INBOX' ? (
            <InboxWorkspacePanel
              orgId={activeOrgId}
              branches={branches}
              channels={channelsOverview?.accounts ?? []}
              templates={templates}
              staffMembers={staffMembers}
              canWrite={hasPermission('INBOX_WRITE')}
              canAssign={hasPermission('INBOX_ASSIGN')}
              canResolve={hasPermission('INBOX_RESOLVE')}
              canSendFinancial={hasPermission('INVOICE_WHATSAPP_SEND')}
              pushToast={pushToast}
              onTicketCreated={() => void loadAll()}
            />
          ) : null}

          {section === 'CHANNELS' ? (
            <ChannelsPanel
              orgId={activeOrgId}
              branches={branches}
              overview={channelsOverview}
              canManageChannels={hasPermission('CHANNEL_CONFIG_WRITE')}
              canPauseEmergency={hasPermission('EMERGENCY_PAUSE_MANAGE')}
              canSessionControl={hasPermission('SESSION_CONNECT')}
              onRefresh={() => void loadAll()}
              pushToast={pushToast}
            />
          ) : null}

          {section === 'TEMPLATES' ? (
            <TemplatesPanel
              orgId={activeOrgId}
              templates={templates}
              variables={variables}
              canManage={hasPermission('TEMPLATE_MANAGE')}
              canApprove={hasPermission('TEMPLATE_APPROVE')}
              onRefresh={() => void loadAll()}
              pushToast={pushToast}
            />
          ) : null}

          {section === 'CAMPAIGNS' ? (
            <CampaignsPanel
              orgId={activeOrgId}
              branches={branches}
              channels={channelsOverview?.accounts ?? []}
              templates={templates}
              campaigns={campaigns}
              canCreate={hasPermission('CAMPAIGN_CREATE')}
              canApprove={hasPermission('CAMPAIGN_APPROVE')}
              canExecute={hasPermission('CAMPAIGN_EXECUTE')}
              canCancel={hasPermission('CAMPAIGN_CANCEL')}
              onRefresh={() => void loadAll()}
              pushToast={pushToast}
            />
          ) : null}

          {section === 'WORKFLOWS' ? (
            <WorkflowsPanel
              orgId={activeOrgId}
              workflows={workflowsData.workflows}
              executions={workflowsData.executions}
              canApprove={hasPermission('AUTOMATION_APPROVE')}
              onRefresh={() => void loadAll()}
              pushToast={pushToast}
            />
          ) : null}

          {section === 'KNOWLEDGE' ? (
            <KnowledgeAiPanel
              orgId={activeOrgId}
              branches={branches}
              entries={knowledgeEntries}
              canManage={hasPermission('INBOX_WRITE')}
              onRefresh={() => void loadAll()}
              pushToast={pushToast}
            />
          ) : null}

          {section === 'TICKETS' ? (
            <SupportTicketsPanel
              orgId={activeOrgId}
              tickets={supportTickets}
              staffMembers={staffMembers}
              canWrite={hasPermission('INBOX_WRITE')}
              onRefresh={() => void loadAll()}
              pushToast={pushToast}
            />
          ) : null}

          {section === 'QUEUE_SLA' ? (
            <QueueConsentSlaPanel
              orgId={activeOrgId}
              queueData={queueData}
              consentData={consentData}
              analytics={analyticsData}
              canRetry={hasPermission('DELIVERY_RETRY')}
              canConsentManage={hasPermission('COMMUNICATION_CONSENT_MANAGE')}
              onRefresh={() => void loadAll()}
              pushToast={pushToast}
            />
          ) : null}
        </div>
      )}
    </OwnerShell>
  );
}
