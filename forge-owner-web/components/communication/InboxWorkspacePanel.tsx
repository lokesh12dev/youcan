'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  CheckCircle2,
  FileDown,
  Lock,
  MessageSquare,
  Paperclip,
  Plus,
  RefreshCw,
  Reply,
  Search,
  Send,
  Sparkles,
  Ticket,
  UserCheck,
} from 'lucide-react';
import { Modal } from '@/components/ui/Overlays';
import { EmptyState, StatusBadge } from '@/components/ui/Primitives';
import { ApiClientError, OrgMembershipDto } from '@/lib/api';
import {
  ChannelAccountDto,
  communicationApi,
  ConversationDetailDto,
  ConversationSummaryDto,
  MessageTemplateDto,
} from '@/lib/communication-api';
import { crmApi } from '@/lib/crm-api';
import { SendToWhatsappModal, SendWhatsappDocTarget } from './SendToWhatsappModal';
import {
  ConversationTagBar,
  interpolateQuickReply,
  parseTagsJson,
  PRESET_INBOX_TAGS,
  useOrgQuickReplies,
  WacrmQuickReply,
  WacrmQuickReplyStrip,
} from './WacrmQuickReplies';

function stateBadgeStatus(state: string): 'ACTIVE' | 'SETUP' | 'PAUSED' | 'DENIED' | 'UNCONFIGURED' {
  if (state === 'DELIVERED' || state === 'READ' || state === 'SENT' || state === 'PROVIDER_ACCEPTED') return 'ACTIVE';
  if (state === 'FAILED' || state === 'SUPPRESSED' || state === 'CANCELLED') return 'DENIED';
  if (state === 'UNKNOWN') return 'PAUSED';
  if (state === 'QUEUED' || state === 'SENDING') return 'SETUP';
  return 'UNCONFIGURED';
}

export function InboxWorkspacePanel({
  orgId,
  branches,
  channels,
  templates,
  staffMembers,
  canWrite,
  canAssign,
  canResolve,
  canSendFinancial,
  pushToast,
  onTicketCreated,
}: {
  orgId: string;
  branches: Array<{ id: string; code: string; name: string }>;
  channels: ChannelAccountDto[];
  templates: MessageTemplateDto[];
  staffMembers: OrgMembershipDto[];
  canWrite: boolean;
  canAssign: boolean;
  canResolve: boolean;
  canSendFinancial: boolean;
  pushToast: (msg: string, tone: 'success' | 'error' | 'info') => void;
  onTicketCreated?: () => void;
}) {
  const [viewFilter, setViewFilter] = useState<'ALL' | 'UNREAD' | 'UNASSIGNED' | 'MINE' | 'REVIEW'>('ALL');
  const [channelFilter, setChannelFilter] = useState<'ALL' | 'WHATSAPP_OPENWA' | 'INSTAGRAM_META'>('ALL');
  const [statusFilter, setStatusFilter] = useState<'OPEN' | 'RESOLVED' | ''>('OPEN');
  const [branchFilter, setBranchFilter] = useState('');
  const [searchText, setSearchText] = useState('');
  const [conversations, setConversations] = useState<ConversationSummaryDto[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [selectedId, setSelectedId] = useState<string>('');
  const [detail, setDetail] = useState<ConversationDetailDto | null>(null);
  const [loadingList, setLoadingList] = useState(true);
  const [loadingDetail, setLoadingDetail] = useState(false);

  // Mobile responsive column switcher
  const [mobilePane, setMobilePane] = useState<'LIST' | 'THREAD' | 'CONTEXT'>('LIST');

  // Composer state
  const [composerText, setComposerText] = useState('');
  const [internalNoteMode, setInternalNoteMode] = useState(false);
  const [replyToId, setReplyToId] = useState<string | null>(null);
  const [stagedAtt, setStagedAtt] = useState<{ id: string; name: string; mimeType: string } | null>(null);
  const [sending, setSending] = useState(false);
  const [selectedTemplateId, setSelectedTemplateId] = useState('');

  // Simulate inbound QA modal
  const [simOpen, setSimOpen] = useState(false);
  const [simPhone, setSimPhone] = useState('919840088123@c.us');
  const [simName, setSimName] = useState('Surya Prakash');
  const [simBody, setSimBody] = useState('Hi, what is the fee for three months?');
  const [simBranchId, setSimBranchId] = useState('');
  const [tagSaving, setTagSaving] = useState(false);

  const {
    replies: quickReplies,
    addCustomReply,
    removeCustomReply,
  } = useOrgQuickReplies(orgId);
  const [simBusy, setSimBusy] = useState(false);

  // Send Financial Doc from Inbox context
  const [docModalTarget, setDocModalTarget] = useState<SendWhatsappDocTarget | null>(null);

  const loadConversations = useCallback(async () => {
    if (!orgId) return;
    setLoadingList(true);
    try {
      const res = await communicationApi.listConversations(orgId, {
        view: viewFilter,
        status: statusFilter || undefined,
        branchId: branchFilter || undefined,
        channelType: channelFilter === 'ALL' ? undefined : channelFilter,
        search: searchText.trim() || undefined,
      } as Parameters<typeof communicationApi.listConversations>[1]);
      const convRows = Array.isArray(res?.conversations) ? res.conversations : [];
      setConversations(convRows);
      setCounts(res?.counts ?? {});
      if (!selectedId && convRows[0]) {
        setSelectedId(convRows[0].id);
      }
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : 'Failed to load inbox threads.', 'error');
    } finally {
      setLoadingList(false);
    }
  }, [orgId, viewFilter, channelFilter, statusFilter, branchFilter, searchText, selectedId, pushToast]);

  const loadDetail = useCallback(
    async (convId: string) => {
      if (!orgId || !convId) {
        setDetail(null);
        return;
      }
      setLoadingDetail(true);
      try {
        const res = await communicationApi.getConversation(orgId, convId);
        setDetail(res);
      } catch (err: unknown) {
        pushToast(err instanceof ApiClientError ? err.message : 'Unable to open conversation.', 'error');
      } finally {
        setLoadingDetail(false);
      }
    },
    [orgId, pushToast],
  );

  useEffect(() => {
    void loadConversations();
  }, [loadConversations]);

  useEffect(() => {
    if (selectedId) {
      void loadDetail(selectedId);
    } else {
      setDetail(null);
    }
  }, [selectedId, loadDetail]);

  const handleSelectThread = (id: string) => {
    setSelectedId(id);
    setReplyToId(null);
    setStagedAtt(null);
    setMobilePane('THREAD');
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedId || (!composerText.trim() && !stagedAtt)) return;
    setSending(true);
    try {
      await communicationApi.sendMessage(orgId, selectedId, {
        bodyText: composerText.trim() || undefined,
        isInternalNote: internalNoteMode,
        replyToMessageId: !internalNoteMode ? replyToId ?? undefined : undefined,
        attachmentId: !internalNoteMode ? stagedAtt?.id ?? undefined : undefined,
      });
      if (!internalNoteMode) {
        await communicationApi.processQueue(orgId, 10);
      }
      setComposerText('');
      setReplyToId(null);
      setStagedAtt(null);
      setSelectedTemplateId('');
      pushToast(internalNoteMode ? 'Internal staff note saved.' : 'Reply queued & dispatched via provider.', 'success');
      await Promise.all([loadDetail(selectedId), loadConversations()]);
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : 'Send failed.', 'error');
    } finally {
      setSending(false);
    }
  };

  const handleFileAttach = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !selectedId) return;
    if (file.size > 5 * 1024 * 1024) {
      pushToast('Attachments must be under 5 MiB.', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const b64 = String(reader.result || '');
        const up = await communicationApi.uploadAttachment(orgId, selectedId, {
          filename: file.name,
          mimeType: file.type || 'application/octet-stream',
          contentBase64: b64,
        });
        setStagedAtt({ id: up.attachment.id, name: up.attachment.originalFilename, mimeType: up.attachment.mimeType });
        pushToast(`Attached ${up.attachment.originalFilename} in private storage.`, 'success');
      } catch (err: unknown) {
        pushToast(err instanceof ApiClientError ? err.message : 'Attachment rejected.', 'error');
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleApplyTemplate = (tplId: string) => {
    setSelectedTemplateId(tplId);
    const tpl = templates.find((t) => t.id === tplId);
    if (!tpl?.versions[0]) return;
    let body = tpl.versions[0].bodyText;
    const contactName = detail?.conversation.contact?.fullName || detail?.conversation.title || 'Member';
    const branchName = detail?.conversation.branch?.name || branches[0]?.name || 'FORGE Fitness';
    body = body
      .replace(/\{\{\s*MemberName\s*\}\}/g, contactName)
      .replace(/\{\{\s*BranchName\s*\}\}/g, branchName)
      .replace(/\{\{\s*GymName\s*\}\}/g, 'FORGE Fitness');
    setComposerText(body);
    setInternalNoteMode(false);
  };

  const handleSimulateInbound = async (e: React.FormEvent) => {
    e.preventDefault();
    const defCh = channels.find((c) => c.providerMode === 'MOCK') ?? channels[0];
    if (!defCh) {
      pushToast('No channel account configured.', 'error');
      return;
    }
    setSimBusy(true);
    try {
      const res = await communicationApi.simulateInbound(orgId, {
        channelAccountId: defCh.id,
        branchId: simBranchId || branches[0]?.id,
        providerEventId: `sim-${Date.now()}`,
        senderRawId: simPhone.trim(),
        senderDisplayName: simName.trim() || undefined,
        bodyText: simBody.trim(),
      });
      setSimOpen(false);
      pushToast('Simulated WhatsApp inbound ingested & classified.', 'success');
      setSelectedId(res.conversationId);
      setMobilePane('THREAD');
      await Promise.all([loadConversations(), loadDetail(res.conversationId)]);
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : 'Simulation failed.', 'error');
    } finally {
      setSimBusy(false);
    }
  };

  const activeConv = detail?.conversation;

  const handleSelectQuickReply = (qr: WacrmQuickReply) => {
    const contactName = activeConv?.contact?.fullName || activeConv?.title || 'Member';
    const branchName = activeConv?.branch?.name || branches[0]?.name || 'FORGE Fitness';
    setComposerText(interpolateQuickReply(qr.contentText, { memberName: contactName, branchName }));
    setInternalNoteMode(false);
  };

  const handleToggleTag = async (tagCode: string) => {
    if (!activeConv || !canResolve) return;
    const current = parseTagsJson(activeConv.tagsJson);
    const exists = current.includes(tagCode);
    const next = exists ? current.filter((t) => t !== tagCode) : [...current, tagCode];
    setTagSaving(true);
    try {
      await communicationApi.updateConversation(orgId, activeConv.id, { tags: next });
      if (!exists && activeConv.lead?.id) {
        const preset = PRESET_INBOX_TAGS.find((p) => p.code === tagCode);
        try {
          const crmTag = await crmApi.upsertTag(orgId, {
            code: tagCode,
            label: preset?.label ?? tagCode.replace(/_/g, ' '),
            colorHex: preset?.colorHex ?? '#9C2019',
          });
          await crmApi.attachTagToLead(orgId, activeConv.lead.id, crmTag.id);
        } catch {
          // CRM tag sync is best-effort alongside thread tagging
        }
      }
      pushToast(exists ? `Removed tag ${tagCode}` : `Applied tag ${tagCode}`, 'success');
      await Promise.all([loadDetail(activeConv.id), loadConversations()]);
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : 'Unable to update conversation tags.', 'error');
    } finally {
      setTagSaving(false);
    }
  };

  return (
    <div>
      {/* Mobile Column Switcher */}
      <div className="forge-inbox-mobile-bar">
        {(['LIST', 'THREAD', 'CONTEXT'] as const).map((pane) => (
          <button
            key={pane}
            type="button"
            className={mobilePane === pane ? 'forge-btn-primary' : 'forge-btn-secondary'}
            style={{ padding: '6px 10px', fontSize: 11, flex: 1 }}
            onClick={() => setMobilePane(pane)}
          >
            {pane === 'LIST' ? `Threads (${conversations.length})` : pane === 'THREAD' ? 'Conversation' : 'CRM & Bills'}
          </button>
        ))}
      </div>

      <div className="forge-inbox-grid">
        {/* Column 1: Conversations List */}
        <section
          className={`forge-card ${mobilePane !== 'LIST' ? 'forge-inbox-col-hidden-mobile' : ''}`}
          style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 10, height: 'min(545px, calc(100vh - 220px))', minHeight: 440, minWidth: 0, overflow: 'hidden' }}
        >
          <div style={{ display: 'flex', gap: 6, alignItems: 'center', minWidth: 0 }}>
            <div style={{ position: 'relative', flex: 1, minWidth: 0 }}>
              <Search size={13} style={{ position: 'absolute', left: 9, top: 10, color: 'var(--forge-ink-muted)' }} />
              <input
                type="text"
                className="forge-input"
                style={{ paddingLeft: 28, fontSize: 12 }}
                placeholder="Search customer, JID, message..."
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
              />
            </div>
            {canWrite ? (
              <button
                type="button"
                className="forge-btn-primary"
                style={{ padding: '7px 10px', fontSize: 11, whiteSpace: 'nowrap', display: 'inline-flex', gap: 4, alignItems: 'center' }}
                onClick={() => setSimOpen(true)}
                title="Simulate Inbound WhatsApp (Sandbox)"
              >
                <Plus size={13} /> Sim WA
              </button>
            ) : null}
          </div>

          <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
            {(
              [
                ['ALL', `All (${counts?.open ?? conversations.length})`],
                ['UNREAD', `Unread (${counts?.unread ?? 0})`],
                ['UNASSIGNED', `Unassigned (${counts?.unassigned ?? 0})`],
                ['MINE', 'Mine'],
                ['REVIEW', `Opt-Out (${counts?.optOutReview ?? 0})`],
              ] as const
            ).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                className={viewFilter === k ? 'forge-btn-primary' : 'forge-btn-secondary'}
                style={{ padding: '4px 8px', fontSize: 11 }}
                onClick={() => setViewFilter(k)}
              >
                {lbl}
              </button>
            ))}
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, minWidth: 0 }}>
            <select
              className="forge-select"
              style={{ fontSize: 11, padding: '5px 8px', flex: '1 1 110px', width: 'auto', minWidth: 0, whiteSpace: 'nowrap' }}
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'OPEN' | 'RESOLVED' | '')}
            >
              <option value="OPEN">Open Threads</option>
              <option value="RESOLVED">Resolved</option>
              <option value="">All Statuses</option>
            </select>
            <select
              className="forge-select"
              style={{ fontSize: 11, padding: '5px 8px', flex: '1 1 110px', width: 'auto', minWidth: 0, whiteSpace: 'nowrap' }}
              value={channelFilter}
              onChange={(e) => setChannelFilter(e.target.value as 'ALL' | 'WHATSAPP_OPENWA' | 'INSTAGRAM_META')}
            >
              <option value="ALL">All Channels</option>
              <option value="WHATSAPP_OPENWA">WhatsApp</option>
              <option value="INSTAGRAM_META">Instagram</option>
            </select>
            <select
              className="forge-select"
              style={{ fontSize: 11, padding: '5px 8px', flex: '1 1 120px', width: 'auto', minWidth: 0, whiteSpace: 'nowrap' }}
              value={branchFilter}
              onChange={(e) => setBranchFilter(e.target.value)}
            >
              <option value="">All Branches</option>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>{b.code} — {b.name}</option>
              ))}
            </select>
          </div>

          <div style={{ overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 6, flex: 1, minWidth: 0 }}>
            {loadingList && conversations.length === 0 ? (
              <div style={{ padding: 20, fontSize: 12, color: 'var(--forge-ink-muted)' }}>Loading Business Inbox...</div>
            ) : conversations.length === 0 ? (
              <EmptyState title="No Conversations" description="Simulate an inbound WhatsApp message or connect OpenWA to view customer conversations." />
            ) : (
              conversations.map((c) => {
                const isSel = c.id === selectedId;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => handleSelectThread(c.id)}
                    style={{
                      textAlign: 'left',
                      padding: 10,
                      borderRadius: 10,
                      cursor: 'pointer',
                      width: '100%',
                      minWidth: 0,
                      overflow: 'hidden',
                      color: 'var(--forge-ink)',
                      border: isSel ? '2px solid var(--forge-accent)' : '1px solid var(--forge-border)',
                      backgroundColor: isSel ? 'var(--forge-surface-muted)' : 'var(--forge-surface)',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                      <strong style={{ fontSize: 13, color: 'var(--forge-ink)' }}>{c.contact?.fullName || c.title}</strong>
                      {c.unreadCount > 0 ? (
                        <span
                          style={{
                            padding: '1px 7px',
                            borderRadius: 999,
                            backgroundColor: 'var(--forge-accent)',
                            color: 'var(--forge-on-accent)',
                            fontSize: 10,
                            fontWeight: 900,
                          }}
                        >
                          {c.unreadCount}
                        </span>
                      ) : null}
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--forge-ink-muted)', marginTop: 2 }}>
                      {c.contact?.senderLid ? `LID: ${c.contact.senderLid}` : c.contact?.displayPhone || c.externalThreadId}
                    </div>
                    <div
                      style={{
                        fontSize: 12,
                        marginTop: 5,
                        color: 'var(--forge-ink)',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {c.lastMessagePreview || 'No messages yet'}
                    </div>
                    <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginTop: 6 }}>
                      <StatusBadge
                        status={c.isSimulated ? 'PAUSED' : 'ACTIVE'}
                        label={c.isSimulated ? 'MOCK WA' : 'OPENWA'}
                      />
                      {c.categoryTag ? <StatusBadge status="SETUP" label={c.categoryTag} /> : null}
                      {c.requiresOptOutReview ? <StatusBadge status="DENIED" label="OPT-OUT REVIEW" /> : null}
                      {parseTagsJson(c.tagsJson)
                        .slice(0, 3)
                        .map((tag) => (
                          <span
                            key={tag}
                            style={{
                              padding: '2px 7px',
                              borderRadius: 999,
                              fontSize: 10,
                              fontWeight: 700,
                              backgroundColor: 'var(--forge-lime-soft)',
                              color: '#ffffff',
                              border: '1px solid rgba(255, 109, 100, 0.25)',
                            }}
                          >
                            {tag}
                          </span>
                        ))}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </section>

        {/* Column 2: Active Message Thread */}
        <section
          className={`forge-card ${mobilePane !== 'THREAD' ? 'forge-inbox-col-hidden-mobile' : ''}`}
          style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 8, height: 'min(545px, calc(100vh - 220px))', minHeight: 440, minWidth: 0, overflow: 'hidden' }}
        >
          {!activeConv ? (
            <EmptyState
              title="Select a Business Conversation"
              description="Choose a WhatsApp customer or prospect thread on the left to reply, add internal notes, or dispatch documents."
            />
          ) : (
            <>
              <div
                style={{
                  borderBottom: '1px solid var(--forge-border)',
                  paddingBottom: 10,
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: 8,
                }}
              >
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <h3 style={{ margin: 0, fontSize: 16, fontWeight: 900 }}>
                      {activeConv.contact?.fullName || activeConv.title}
                    </h3>
                    <StatusBadge
                      status={activeConv.status === 'RESOLVED' ? 'ACTIVE' : 'SETUP'}
                      label={activeConv.status}
                    />
                    {detail?.activeSuppression ? (
                      <StatusBadge status="DENIED" label="STOP SUPPRESSED" />
                    ) : null}
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--forge-ink-muted)', marginTop: 2 }}>
                    {activeConv.channelAccount.displayName} • Branch: {activeConv.branch?.name ?? 'Org Default'} •{' '}
                    {activeConv.contact?.senderLid ?? activeConv.contact?.displayPhone ?? activeConv.externalThreadId}
                  </div>
                </div>

                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                  {canAssign ? (
                    <select
                      className="forge-select"
                      style={{ fontSize: 11, padding: '4px 8px', width: 140 }}
                      value={activeConv.assignedToUserId ?? ''}
                      onChange={async (e) => {
                        await communicationApi.assignConversation(orgId, activeConv.id, e.target.value || null);
                        pushToast('Conversation assignee updated.', 'success');
                        void loadDetail(activeConv.id);
                        void loadConversations();
                      }}
                    >
                      <option value="">Unassigned</option>
                      {staffMembers.map((m) => (
                        <option key={m.userId} value={m.userId}>{m.user.name}</option>
                      ))}
                    </select>
                  ) : null}

                  {canResolve ? (
                    <button
                      type="button"
                      className="forge-btn-secondary"
                      style={{ padding: '5px 9px', fontSize: 11, display: 'inline-flex', alignItems: 'center', gap: 4 }}
                      onClick={async () => {
                        const next = activeConv.status === 'RESOLVED' ? 'OPEN' : 'RESOLVED';
                        await communicationApi.updateConversation(orgId, activeConv.id, { status: next });
                        pushToast(`Marked thread ${next}.`, 'success');
                        void Promise.all([loadDetail(activeConv.id), loadConversations()]);
                      }}
                    >
                      <CheckCircle2 size={13} /> {activeConv.status === 'RESOLVED' ? 'Reopen' : 'Resolve'}
                    </button>
                  ) : null}

                  <button
                    type="button"
                    className="forge-btn-secondary"
                    style={{ padding: '5px 8px', fontSize: 11 }}
                    onClick={() => void loadDetail(activeConv.id)}
                    aria-label="Refresh conversation"
                  >
                    <RefreshCw size={13} />
                  </button>
                </div>
              </div>

              {/* Scrollable Messages */}
              <div
                style={{
                  flex: 1,
                  overflowY: 'auto',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                  paddingRight: 4,
                }}
              >
                {loadingDetail ? (
                  <div style={{ fontSize: 12, color: 'var(--forge-ink-muted)' }}>Refreshing messages...</div>
                ) : null}
                {(detail?.messages ?? []).map((m) => {
                  const isOut = m.direction === 'OUTBOUND';
                  return (
                    <div
                      key={m.id}
                      style={{
                        alignSelf: m.isInternalNote ? 'stretch' : isOut ? 'flex-end' : 'flex-start',
                        maxWidth: m.isInternalNote ? '100%' : '86%',
                        padding: 10,
                        borderRadius: 12,
                        border: m.isInternalNote
                          ? '1px dashed var(--forge-warning)'
                          : isOut
                            ? '1px solid rgba(255, 109, 100, 0.28)'
                            : '1px solid var(--forge-border)',
                        backgroundColor: m.isInternalNote
                          ? 'rgba(201, 155, 67, 0.12)'
                          : isOut
                            ? 'rgba(156, 32, 25, 0.2)'
                            : 'var(--forge-bg)',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, fontSize: 10, color: 'var(--forge-ink-muted)' }}>
                        <strong>
                          {m.isInternalNote ? (
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                              <Lock size={11} /> INTERNAL TEAM NOTE ({m.sender?.name ?? 'Staff'})
                            </span>
                          ) : isOut ? (
                            m.sender?.name || 'Staff Reply'
                          ) : (
                            m.senderDisplay || activeConv.title
                          )}
                        </strong>
                        <span>{new Date(m.occurredAt).toLocaleString()}</span>
                      </div>

                      {m.replyTo ? (
                        <div
                          style={{
                            marginTop: 4,
                            padding: '4px 8px',
                            borderLeft: '3px solid var(--forge-accent)',
                            fontSize: 11,
                            color: 'var(--forge-ink-muted)',
                            backgroundColor: 'var(--forge-surface)',
                            borderRadius: 4,
                          }}
                        >
                          Replying to: {m.replyTo.bodyText.slice(0, 80)}
                        </div>
                      ) : null}

                      <div style={{ fontSize: 13, marginTop: 4, whiteSpace: 'pre-wrap', lineHeight: 1.45 }}>
                        {m.bodyText}
                      </div>

                      {m.attachments.length > 0 ? (
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 6 }}>
                          {m.attachments.map((att) => (
                            <button
                              key={att.id}
                              type="button"
                              className="forge-btn-secondary"
                              style={{ padding: '4px 8px', fontSize: 11, display: 'inline-flex', gap: 4, alignItems: 'center' }}
                              onClick={() => void communicationApi.downloadAttachment(orgId, att.id, att.originalFilename)}
                            >
                              <FileDown size={12} /> {att.originalFilename} ({Math.max(1, Math.round(att.sizeBytes / 1024))} KB)
                            </button>
                          ))}
                        </div>
                      ) : null}

                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginTop: 6 }}>
                        {!m.isInternalNote ? (
                          <div style={{ display: 'flex', gap: 4, alignItems: 'center', flexWrap: 'wrap' }}>
                            <StatusBadge status={stateBadgeStatus(m.state)} label={m.state} />
                            {m.isSimulated ? <StatusBadge status="UNCONFIGURED" label="Simulated Sandbox" /> : null}
                            {isOut && m.isSimulated && m.state === 'PROVIDER_ACCEPTED' && canWrite ? (
                              <button
                                type="button"
                                className="forge-btn-secondary"
                                style={{ padding: '2px 6px', fontSize: 10 }}
                                onClick={async () => {
                                  await communicationApi.simulateAck(orgId, m.id, 'DELIVERED');
                                  void loadDetail(activeConv.id);
                                }}
                              >
                                Sim Ack: Delivered
                              </button>
                            ) : null}
                          </div>
                        ) : (
                          <span style={{ fontSize: 10, color: 'var(--forge-warning)', fontWeight: 700 }}>
                            Not sent to customer
                          </span>
                        )}

                        {!m.isInternalNote && canWrite ? (
                          <button
                            type="button"
                            className="forge-btn-secondary"
                            style={{ padding: '2px 7px', fontSize: 10, display: 'inline-flex', gap: 3, alignItems: 'center' }}
                            onClick={() => {
                              setReplyToId(m.id);
                              setInternalNoteMode(false);
                            }}
                          >
                            <Reply size={11} /> Quote
                          </button>
                        ) : null}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Suggested Factual Draft Insert */}
              {activeConv.lead?.messageDrafts?.[0] ? (
                <div
                  style={{
                    padding: '7px 10px',
                    borderRadius: 10,
                    backgroundColor: 'var(--forge-surface-muted)',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 8,
                    fontSize: 11,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flex: 1, minWidth: 0 }}>
                    <Sparkles size={13} />
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      Suggested Draft: {activeConv.lead.messageDrafts[0].draftBody}
                    </span>
                  </div>
                  <button
                    type="button"
                    className="forge-btn-secondary"
                    style={{ padding: '4px 8px', fontSize: 10, whiteSpace: 'nowrap' }}
                    onClick={() => {
                      setComposerText(activeConv.lead!.messageDrafts[0].draftBody);
                      setInternalNoteMode(false);
                    }}
                  >
                    Insert Draft
                  </button>
                </div>
              ) : null}

              {/* Sticky Bottom Composer */}
              <form
                onSubmit={handleSend}
                style={{
                  borderTop: '1px solid var(--forge-border)',
                  paddingTop: 10,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 7,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button
                      type="button"
                      className={!internalNoteMode ? 'forge-btn-primary' : 'forge-btn-secondary'}
                      style={{ padding: '4px 9px', fontSize: 11, display: 'inline-flex', gap: 4, alignItems: 'center' }}
                      onClick={() => setInternalNoteMode(false)}
                    >
                      <MessageSquare size={12} /> WhatsApp Reply
                    </button>
                    <button
                      type="button"
                      className={internalNoteMode ? 'forge-btn-primary' : 'forge-btn-secondary'}
                      style={{ padding: '4px 9px', fontSize: 11, display: 'inline-flex', gap: 4, alignItems: 'center' }}
                      onClick={() => setInternalNoteMode(true)}
                    >
                      <Lock size={12} /> Internal Note
                    </button>
                  </div>

                  <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                    {!internalNoteMode ? (
                      <>
                        <button
                          type="button"
                          className="forge-btn-secondary"
                          style={{ padding: '4px 8px', fontSize: 11, display: 'inline-flex', gap: 4, alignItems: 'center' }}
                          onClick={async () => {
                            try {
                              const sug = await communicationApi.suggestGroundedReply(orgId, activeConv.id);
                              setComposerText(sug.draftText);
                              setInternalNoteMode(false);
                              pushToast(
                                sug.isStrictlyGrounded
                                  ? `Grounded draft ready (${sug.groundedSources.length} verified sources cited).`
                                  : 'Draft ready (no matching KB/plan — please customize details).',
                                'info',
                              );
                            } catch (err: unknown) {
                              pushToast(err instanceof ApiClientError ? err.message : 'Unable to suggest reply.', 'error');
                            }
                          }}
                        >
                          <Sparkles size={12} /> Grounded Draft
                        </button>
                        <select
                          className="forge-select"
                          style={{ fontSize: 11, padding: '4px 8px', maxWidth: 165 }}
                          value={selectedTemplateId}
                          onChange={(e) => handleApplyTemplate(e.target.value)}
                        >
                          <option value="">Insert Template...</option>
                          {templates
                            .filter((t) => t.status === 'APPROVED')
                            .map((t) => (
                              <option key={t.id} value={t.id}>
                                [{t.language}] {t.name}
                              </option>
                            ))}
                        </select>
                        <label
                          className="forge-btn-secondary"
                          style={{ padding: '4px 8px', fontSize: 11, cursor: 'pointer', display: 'inline-flex', gap: 4, alignItems: 'center' }}
                        >
                          <Paperclip size={12} /> File
                          <input type="file" style={{ display: 'none' }} accept=".png,.jpg,.jpeg,.webp,.pdf" onChange={handleFileAttach} />
                        </label>
                      </>
                    ) : null}
                  </div>
                </div>

                {!internalNoteMode && canWrite ? (
                  <WacrmQuickReplyStrip
                    replies={quickReplies}
                    composerText={composerText}
                    onSelectReply={handleSelectQuickReply}
                    onAddReply={addCustomReply}
                    onDeleteReply={removeCustomReply}
                  />
                ) : null}

                {replyToId ? (
                  <div style={{ fontSize: 11, color: 'var(--forge-ink-muted)', display: 'flex', justifyContent: 'space-between' }}>
                    <span>Quoting message ID {replyToId.slice(-6)}</span>
                    <button type="button" onClick={() => setReplyToId(null)} style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 11 }}>
                      Clear quote
                    </button>
                  </div>
                ) : null}
                {stagedAtt ? (
                  <div style={{ fontSize: 11, fontWeight: 700, display: 'flex', justifyContent: 'space-between' }}>
                    <span>Attached: {stagedAtt.name}</span>
                    <button type="button" onClick={() => setStagedAtt(null)} style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 11 }}>
                      Remove
                    </button>
                  </div>
                ) : null}

                <div style={{ display: 'flex', gap: 8 }}>
                  <textarea
                    className="forge-input"
                    rows={2}
                    style={{ resize: 'none', flex: 1, fontSize: 12 }}
                    placeholder={
                      internalNoteMode
                        ? 'Write private internal staff note (never sent externally)...'
                        : 'Type WhatsApp reply, type / for quick replies, or pick an EN/TA template...'
                    }
                    value={composerText}
                    onChange={(e) => setComposerText(e.target.value)}
                    disabled={!canWrite}
                  />
                  <button
                    type="submit"
                    className="forge-btn-primary"
                    disabled={!canWrite || sending || (!composerText.trim() && !stagedAtt)}
                    style={{ padding: '0 14px', display: 'inline-flex', gap: 6, alignItems: 'center', whiteSpace: 'nowrap' }}
                  >
                    <Send size={14} /> {sending ? 'Sending...' : internalNoteMode ? 'Save Note' : 'Send'}
                  </button>
                </div>
              </form>
            </>
          )}
        </section>

        {/* Column 3: Right Context Panel (CRM, Member & Invoices) */}
        <section
          className={`forge-card ${mobilePane !== 'CONTEXT' ? 'forge-inbox-col-hidden-mobile' : ''}`}
          style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 12, height: 'min(545px, calc(100vh - 220px))', minHeight: 440, overflowY: 'auto', minWidth: 0 }}
        >
          {!activeConv ? (
            <EmptyState title="Context Rail" description="CRM lead, membership status, and invoice quick-send actions appear here." />
          ) : (
            <>
              <div>
                <h4 style={{ margin: '0 0 6px', fontSize: 13, fontWeight: 800 }}>Contact &amp; Consent</h4>
                <div style={{ fontSize: 12, lineHeight: 1.5 }}>
                  <div><strong>{activeConv.contact?.fullName ?? activeConv.title}</strong></div>
                  <div style={{ color: 'var(--forge-ink-muted)' }}>
                    {activeConv.contact?.senderLid ?? activeConv.contact?.displayPhone ?? activeConv.externalThreadId}
                  </div>
                  <div style={{ marginTop: 4 }}>
                    <StatusBadge
                      status={detail?.activeSuppression ? 'DENIED' : 'ACTIVE'}
                      label={detail?.activeSuppression ? `Blocked: ${detail.activeSuppression.reason}` : 'Operational Consent Active'}
                    />
                  </div>
                </div>
              </div>

              <ConversationTagBar
                activeTags={parseTagsJson(activeConv.tagsJson)}
                canEdit={canResolve}
                busy={tagSaving}
                hasLinkedLead={Boolean(activeConv.lead?.id)}
                onToggleTag={(code) => void handleToggleTag(code)}
              />

              {activeConv.lead ? (
                <div style={{ borderTop: '1px solid var(--forge-border)', paddingTop: 10 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <h4 style={{ margin: 0, fontSize: 13, fontWeight: 800 }}>Linked CRM Lead</h4>
                    <Link href="/owner/crm" style={{ fontSize: 11, fontWeight: 700, textDecoration: 'underline', color: 'var(--forge-accent-glow)' }}>
                      Open CRM
                    </Link>
                  </div>
                  <div style={{ fontSize: 12, marginTop: 6, display: 'flex', flexDirection: 'column', gap: 4 }}>
                    <div><strong>{activeConv.lead.leadNumber}</strong> • {activeConv.lead.currentStage?.name ?? activeConv.lead.status}</div>
                    <div>Intent: <strong>{activeConv.lead.detectedIntent ?? 'UNCLASSIFIED'}</strong></div>
                    <div>Tasks open: <strong>{activeConv.lead.tasks.length}</strong></div>
                  </div>
                  {activeConv.lead.quotations.length > 0 ? (
                    <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 6 }}>
                      {activeConv.lead.quotations.map((q) => (
                        <div key={q.id} style={{ padding: 8, borderRadius: 8, backgroundColor: 'var(--forge-surface-muted)', fontSize: 11 }}>
                          <div style={{ fontWeight: 800 }}>{q.quotationNumber} ({q.status})</div>
                          <div>Est. {q.grandTotal?.amountDecimal ?? '0.00'} • Exp {q.expiryDate}</div>
                          {canSendFinancial ? (
                            <button
                              type="button"
                              className="forge-btn-secondary"
                              style={{ marginTop: 5, padding: '3px 7px', fontSize: 10 }}
                              onClick={() =>
                                setDocModalTarget({
                                  documentType: 'QUOTATION',
                                  documentId: q.id,
                                  documentNumber: q.quotationNumber,
                                })
                              }
                            >
                              Send Quote PDF to WhatsApp
                            </button>
                          ) : null}
                        </div>
                      ))}
                    </div>
                  ) : null}
                </div>
              ) : null}

              {detail?.customerContext ? (
                <div style={{ borderTop: '1px solid var(--forge-border)', paddingTop: 10 }}>
                  <h4 style={{ margin: '0 0 6px', fontSize: 13, fontWeight: 800, display: 'flex', alignItems: 'center', gap: 5 }}>
                    <UserCheck size={14} /> Member Profile
                  </h4>
                  <div style={{ fontSize: 12 }}>
                    <div><strong>{detail.customerContext.fullName}</strong> ({detail.customerContext.customerCode})</div>
                    {detail.customerContext.memberships.map((m) => (
                      <div key={m.id} style={{ marginTop: 4, padding: 7, borderRadius: 8, backgroundColor: 'var(--forge-surface-muted)', fontSize: 11 }}>
                        <strong>{m.planNameSnapshot}</strong> ({m.status})
                        <div style={{ color: 'var(--forge-ink-muted)' }}>{m.startDate.slice(0, 10)} → {m.endDate.slice(0, 10)}</div>
                      </div>
                    ))}
                  </div>

                  {detail.customerContext.financialAuthorized && detail.customerContext.invoices ? (
                    <div style={{ marginTop: 10 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, fontWeight: 800 }}>
                        <span>Invoices</span>
                        <span>Due: {detail.customerContext.outstandingTotal?.amountDecimal ?? '0.00'}</span>
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 6 }}>
                        {detail.customerContext.invoices.map((inv) => (
                          <div key={inv.id} style={{ padding: 8, borderRadius: 8, backgroundColor: 'var(--forge-surface-muted)', fontSize: 11 }}>
                            <div style={{ fontWeight: 800 }}>{inv.invoiceNumber} — {inv.paymentStatus}</div>
                            <div>Total {inv.grandTotal.amountDecimal} • Bal {inv.outstanding.amountDecimal}</div>
                            {canSendFinancial ? (
                              <button
                                type="button"
                                className="forge-btn-primary"
                                style={{ marginTop: 5, padding: '3px 7px', fontSize: 10 }}
                                onClick={() =>
                                  setDocModalTarget({
                                    documentType: 'INVOICE',
                                    documentId: inv.id,
                                    documentNumber: inv.invoiceNumber,
                                  })
                                }
                              >
                                Send Invoice PDF
                              </button>
                            ) : null}
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : null}
                </div>
              ) : null}

              {canWrite ? (
                <div style={{ borderTop: '1px solid var(--forge-border)', paddingTop: 10 }}>
                  <div style={{ fontSize: 12, fontWeight: 800, marginBottom: 6 }}>CRM, Tickets &amp; Front Desk Actions</div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {!activeConv.lead ? (
                      <button
                        type="button"
                        className="forge-btn-primary"
                        style={{ padding: '7px 10px', fontSize: 11, width: '100%' }}
                        onClick={async () => {
                          const phone = activeConv.contact?.displayPhone || activeConv.externalThreadId?.replace(/@.*/, '') || '9840000000';
                          try {
                            const created = await crmApi.createLead(orgId, {
                              branchId: activeConv.branchId || branches[0]?.id,
                              fullName: activeConv.contact?.fullName || activeConv.title,
                              phone,
                              sourceCode: activeConv.channelAccount?.channelType === 'INSTAGRAM_META' ? 'INSTAGRAM' : 'WHATSAPP',
                              priority: 'HIGH',
                            });
                            pushToast(`Created CRM Lead ${created.lead.leadNumber}`, 'success');
                            await loadDetail(activeConv.id);
                          } catch (err: unknown) {
                            pushToast(err instanceof ApiClientError ? err.message : 'Unable to create lead from conversation.', 'error');
                          }
                        }}
                      >
                        + Create Lead from Thread
                      </button>
                    ) : null}
                    <button
                      type="button"
                      className="forge-btn-secondary"
                      style={{ padding: '6px 10px', fontSize: 11, width: '100%', display: 'inline-flex', justifyContent: 'center', gap: 5, alignItems: 'center' }}
                      onClick={async () => {
                        try {
                          await communicationApi.createTicket(orgId, {
                            conversationId: activeConv.id,
                            branchId: activeConv.branchId || branches[0]?.id,
                            subject: `${activeConv.title}: ${activeConv.lastMessagePreview?.slice(0, 70) || 'Support Follow-Up'}`,
                            category: 'GENERAL',
                            priority: 'MEDIUM',
                          });
                          pushToast('Support ticket created & linked to this thread.', 'success');
                          onTicketCreated?.();
                        } catch (err: unknown) {
                          pushToast(err instanceof ApiClientError ? err.message : 'Unable to create support ticket.', 'error');
                        }
                      }}
                    >
                      <Ticket size={12} /> + Escalate Support Ticket
                    </button>
                    <Link
                      href="/owner/front-desk"
                      className="forge-btn-secondary"
                      style={{ textDecoration: 'none', textAlign: 'center', fontSize: 11, padding: '6px 10px' }}
                    >
                      Open Front Desk &amp; Trials
                    </Link>
                  </div>
                </div>
              ) : null}
            </>
          )}
        </section>
      </div>

      {/* Simulate Inbound Sandbox Modal */}
      <Modal open={simOpen} title="Simulate Inbound WhatsApp (Sandbox)" onClose={() => setSimOpen(false)}>
        <form onSubmit={handleSimulateInbound} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <label style={{ fontSize: 12, fontWeight: 700 }}>
            Sender WhatsApp JID / Phone / @lid
            <input type="text" className="forge-input" style={{ marginTop: 4 }} value={simPhone} onChange={(e) => setSimPhone(e.target.value)} required />
          </label>
          <label style={{ fontSize: 12, fontWeight: 700 }}>
            Sender Display Name
            <input type="text" className="forge-input" style={{ marginTop: 4 }} value={simName} onChange={(e) => setSimName(e.target.value)} />
          </label>
          <label style={{ fontSize: 12, fontWeight: 700 }}>
            Branch Route
            <select className="forge-select" style={{ marginTop: 4 }} value={simBranchId} onChange={(e) => setSimBranchId(e.target.value)}>
              {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          </label>
          <label style={{ fontSize: 12, fontWeight: 700 }}>
            Incoming Message Text
            <textarea className="forge-input" rows={3} style={{ marginTop: 4 }} value={simBody} onChange={(e) => setSimBody(e.target.value)} required />
          </label>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <button type="button" className="forge-btn-secondary" onClick={() => setSimOpen(false)}>Cancel</button>
            <button type="submit" className="forge-btn-primary" disabled={simBusy}>
              {simBusy ? 'Ingesting...' : 'Simulate Inbound'}
            </button>
          </div>
        </form>
      </Modal>

      <SendToWhatsappModal
        open={Boolean(docModalTarget)}
        orgId={orgId}
        target={docModalTarget}
        onClose={() => setDocModalTarget(null)}
        pushToast={pushToast}
      />
    </div>
  );
}
