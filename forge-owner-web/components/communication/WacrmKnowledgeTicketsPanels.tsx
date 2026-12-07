'use client';

import React, { useState } from 'react';
import { BookOpen, Plus, ShieldCheck, Ticket, Trash2 } from 'lucide-react';
import { EmptyState, StatusBadge } from '@/components/ui/Primitives';
import { ApiClientError, OrgMembershipDto } from '@/lib/api';
import { communicationApi } from '@/lib/communication-api';

type KnowledgeEntry = Awaited<ReturnType<typeof communicationApi.listKnowledge>>['entries'][number];
type TicketRow = Awaited<ReturnType<typeof communicationApi.listTickets>>['tickets'][number];

export function KnowledgeAiPanel({
  orgId,
  branches,
  entries,
  canManage,
  onRefresh,
  pushToast,
}: {
  orgId: string;
  branches: Array<{ id: string; code: string; name: string }>;
  entries: KnowledgeEntry[];
  canManage: boolean;
  onRefresh: () => void;
  pushToast: (msg: string, tone: 'success' | 'error' | 'info') => void;
}) {
  const [category, setCategory] = useState<'PRICING' | 'TIMINGS' | 'POLICIES' | 'TRIALS' | 'FAQ'>('FAQ');
  const [branchId, setBranchId] = useState('');
  const [title, setTitle] = useState('');
  const [contentText, setContentText] = useState('');
  const [keywordsText, setKeywordsText] = useState('');
  const [busy, setBusy] = useState(false);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !contentText.trim()) return;
    setBusy(true);
    try {
      await communicationApi.upsertKnowledge(orgId, {
        branchId: branchId || undefined,
        category,
        title: title.trim(),
        contentText: contentText.trim(),
        keywords: keywordsText
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        isActive: true,
      });
      setTitle('');
      setContentText('');
      setKeywordsText('');
      pushToast('Knowledge entry saved. Inbox reply drafts will cite it when matched.', 'success');
      onRefresh();
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : 'Unable to save knowledge entry.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div className="forge-card" style={{ padding: 14, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
        <div>
          <h3 style={{ margin: 0, fontSize: 15, fontWeight: 900, display: 'flex', alignItems: 'center', gap: 6 }}>
            <BookOpen size={16} /> Grounded Studio Knowledge Base &amp; Draft Engine
          </h3>
          <div style={{ fontSize: 12, color: 'var(--forge-ink-muted)', marginTop: 3 }}>
            Suggested replies in Inbox draw strictly from verified Knowledge entries, active Membership Plans, and Branch addresses — never unverified defaults.
          </div>
        </div>
        <StatusBadge status="ACTIVE" label={`${entries.length} Grounded Entries`} />
      </div>

      {canManage ? (
        <form onSubmit={handleSave} className="forge-card" style={{ padding: 14, display: 'grid', gap: 10 }}>
          <div style={{ fontSize: 13, fontWeight: 800 }}>Add Verified Knowledge Entry</div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10 }}>
            <label style={{ fontSize: 12, fontWeight: 700 }}>
              Category
              <select
                className="forge-select"
                style={{ marginTop: 4 }}
                value={category}
                onChange={(e) => setCategory(e.target.value as typeof category)}
              >
                <option value="PRICING">PRICING</option>
                <option value="TIMINGS">TIMINGS</option>
                <option value="POLICIES">POLICIES</option>
                <option value="TRIALS">TRIALS</option>
                <option value="FAQ">FAQ</option>
              </select>
            </label>
            <label style={{ fontSize: 12, fontWeight: 700 }}>
              Branch Scope
              <select
                className="forge-select"
                style={{ marginTop: 4 }}
                value={branchId}
                onChange={(e) => setBranchId(e.target.value)}
              >
                <option value="">All Branches</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </label>
            <label style={{ fontSize: 12, fontWeight: 700 }}>
              Trigger Keywords (comma-separated)
              <input
                type="text"
                className="forge-input"
                style={{ marginTop: 4 }}
                value={keywordsText}
                onChange={(e) => setKeywordsText(e.target.value)}
                placeholder="parking, freeze, trial, hours"
              />
            </label>
          </div>
          <label style={{ fontSize: 12, fontWeight: 700 }}>
            Title
            <input
              type="text"
              className="forge-input"
              style={{ marginTop: 4 }}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Weekend Studio Hours & Parking"
              required
            />
          </label>
          <label style={{ fontSize: 12, fontWeight: 700 }}>
            Verified Response Fact
            <textarea
              className="forge-input"
              rows={2}
              style={{ marginTop: 4 }}
              value={contentText}
              onChange={(e) => setContentText(e.target.value)}
              placeholder="Adyar Flagship is open Mon–Sat 5:30 AM–10:30 PM and Sun 6:30 AM–8:30 PM with basement parking."
              required
            />
          </label>
          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <button type="submit" className="forge-btn-primary" disabled={busy} style={{ display: 'inline-flex', gap: 5, alignItems: 'center' }}>
              <Plus size={14} /> {busy ? 'Saving...' : 'Save Knowledge Entry'}
            </button>
          </div>
        </form>
      ) : null}

      {entries.length === 0 ? (
        <EmptyState
          title="No knowledge entries published yet"
          description="Add factual gym timings, freeze policies, parking, or trial rules above so staff can insert verified grounded draft replies in Inbox."
        />
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 10 }}>
          {entries.map((entry) => {
            const branchName = branches.find((b) => b.id === entry.branchId)?.name ?? 'All Branches';
            return (
              <div key={entry.id} className="forge-card" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 6 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                  <StatusBadge status={entry.isActive ? 'ACTIVE' : 'PAUSED'} label={entry.category} />
                  <span style={{ fontSize: 11, color: 'var(--forge-ink-muted)' }}>{branchName}</span>
                </div>
                <strong style={{ fontSize: 13 }}>{entry.title}</strong>
                <div style={{ fontSize: 12, color: 'var(--forge-ink-muted)', lineHeight: 1.45 }}>
                  {entry.contentText}
                </div>
                {canManage ? (
                  <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 4 }}>
                    <button
                      type="button"
                      className="forge-btn-secondary"
                      style={{ padding: '4px 8px', fontSize: 11, display: 'inline-flex', gap: 4, alignItems: 'center' }}
                      onClick={async () => {
                        await communicationApi.deleteKnowledge(orgId, entry.id);
                        pushToast('Knowledge entry deleted.', 'info');
                        onRefresh();
                      }}
                    >
                      <Trash2 size={12} /> Remove
                    </button>
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function SupportTicketsPanel({
  orgId,
  tickets,
  staffMembers,
  canWrite,
  onRefresh,
  pushToast,
}: {
  orgId: string;
  tickets: TicketRow[];
  staffMembers: OrgMembershipDto[];
  canWrite: boolean;
  onRefresh: () => void;
  pushToast: (msg: string, tone: 'success' | 'error' | 'info') => void;
}) {
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'OPEN' | 'IN_PROGRESS' | 'WAITING_MEMBER' | 'RESOLVED'>('ALL');
  const [subject, setSubject] = useState('');
  const [category, setCategory] = useState<'BILLING' | 'MEMBERSHIP' | 'FACILITY' | 'APP_ACCESS' | 'GENERAL'>('GENERAL');
  const [priority, setPriority] = useState<'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT'>('MEDIUM');
  const [busy, setBusy] = useState(false);

  const visible = tickets.filter((t) => statusFilter === 'ALL' || t.status === statusFilter);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!subject.trim()) return;
    setBusy(true);
    try {
      await communicationApi.createTicket(orgId, {
        subject: subject.trim(),
        category,
        priority,
      });
      setSubject('');
      pushToast('Support ticket created with SLA deadline.', 'success');
      onRefresh();
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : 'Unable to create ticket.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div className="forge-card" style={{ padding: 14, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
        <div>
          <h3 style={{ margin: 0, fontSize: 15, fontWeight: 900, display: 'flex', alignItems: 'center', gap: 6 }}>
            <Ticket size={16} /> Member Support &amp; SLA Ticket Desk
          </h3>
          <div style={{ fontSize: 12, color: 'var(--forge-ink-muted)', marginTop: 3 }}>
            Track escalations from Business Inbox threads, billing disputes, freeze requests, and studio facility issues.
          </div>
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {(['ALL', 'OPEN', 'IN_PROGRESS', 'WAITING_MEMBER', 'RESOLVED'] as const).map((st) => (
            <button
              key={st}
              type="button"
              className={statusFilter === st ? 'forge-btn-primary' : 'forge-btn-secondary'}
              style={{ padding: '5px 10px', fontSize: 11 }}
              onClick={() => setStatusFilter(st)}
            >
              {st}
            </button>
          ))}
        </div>
      </div>

      {canWrite ? (
        <form onSubmit={handleCreate} className="forge-card" style={{ padding: 12, display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <input
            type="text"
            className="forge-input"
            style={{ flex: 2, minWidth: 220 }}
            placeholder="New support ticket subject..."
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            required
          />
          <select
            className="forge-select"
            style={{ width: 150 }}
            value={category}
            onChange={(e) => setCategory(e.target.value as typeof category)}
          >
            <option value="GENERAL">GENERAL</option>
            <option value="BILLING">BILLING</option>
            <option value="MEMBERSHIP">MEMBERSHIP</option>
            <option value="FACILITY">FACILITY</option>
            <option value="APP_ACCESS">APP_ACCESS</option>
          </select>
          <select
            className="forge-select"
            style={{ width: 120 }}
            value={priority}
            onChange={(e) => setPriority(e.target.value as typeof priority)}
          >
            <option value="LOW">LOW</option>
            <option value="MEDIUM">MEDIUM</option>
            <option value="HIGH">HIGH</option>
            <option value="URGENT">URGENT</option>
          </select>
          <button type="submit" className="forge-btn-primary" disabled={busy} style={{ padding: '7px 12px', fontSize: 12 }}>
            {busy ? 'Creating...' : '+ New Ticket'}
          </button>
        </form>
      ) : null}

      {visible.length === 0 ? (
        <EmptyState
          title="No support tickets in this view"
          description="Escalate any WhatsApp thread from Business Inbox or log a new ticket above."
        />
      ) : (
        <div className="forge-card" style={{ overflowX: 'auto' }}>
          <table className="forge-table" style={{ fontSize: 12 }}>
            <thead>
              <tr>
                <th>Ticket</th>
                <th>Subject</th>
                <th>Category</th>
                <th>Priority</th>
                <th>Status</th>
                <th>Assignee</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((t) => (
                <tr key={t.id}>
                  <td style={{ fontWeight: 800, fontFamily: 'monospace' }}>{t.ticketNumber}</td>
                  <td>
                    <div style={{ fontWeight: 700 }}>{t.subject}</div>
                    {t.slaDueAt ? (
                      <div style={{ fontSize: 11, color: 'var(--forge-ink-muted)' }}>
                        SLA Due: {new Date(t.slaDueAt).toLocaleString()}
                      </div>
                    ) : null}
                  </td>
                  <td>{t.category}</td>
                  <td>
                    <StatusBadge
                      status={t.priority === 'URGENT' || t.priority === 'HIGH' ? 'DENIED' : 'PLANNED'}
                      label={t.priority}
                    />
                  </td>
                  <td>
                    <StatusBadge
                      status={t.status === 'RESOLVED' || t.status === 'CLOSED' ? 'ACTIVE' : 'PAUSED'}
                      label={t.status}
                    />
                  </td>
                  <td>
                    {canWrite ? (
                      <select
                        className="forge-select"
                        style={{ padding: '3px 6px', fontSize: 11 }}
                        value={t.assignedToUserId ?? ''}
                        onChange={async (e) => {
                          await communicationApi.updateTicket(orgId, t.id, {
                            assignedToUserId: e.target.value,
                          });
                          pushToast(`Assigned ${t.ticketNumber}.`, 'success');
                          onRefresh();
                        }}
                      >
                        <option value="">Unassigned</option>
                        {staffMembers.map((m) => (
                          <option key={m.userId} value={m.userId}>
                            {m.user.name}
                          </option>
                        ))}
                      </select>
                    ) : (
                      staffMembers.find((m) => m.userId === t.assignedToUserId)?.user.name ?? 'Unassigned'
                    )}
                  </td>
                  <td>
                    {canWrite ? (
                      <div style={{ display: 'flex', gap: 5 }}>
                        {t.status === 'OPEN' ? (
                          <button
                            type="button"
                            className="forge-btn-secondary"
                            style={{ padding: '4px 8px', fontSize: 11 }}
                            onClick={async () => {
                              await communicationApi.updateTicket(orgId, t.id, { status: 'IN_PROGRESS' });
                              pushToast(`Marked ${t.ticketNumber} in progress.`, 'info');
                              onRefresh();
                            }}
                          >
                            Start
                          </button>
                        ) : null}
                        {t.status !== 'RESOLVED' && t.status !== 'CLOSED' ? (
                          <button
                            type="button"
                            className="forge-btn-primary"
                            style={{ padding: '4px 8px', fontSize: 11, display: 'inline-flex', gap: 4, alignItems: 'center' }}
                            onClick={async () => {
                              await communicationApi.updateTicket(orgId, t.id, {
                                status: 'RESOLVED',
                                resolutionNote: 'Resolved cleanly via FORGE Desk',
                              });
                              pushToast(`Resolved ${t.ticketNumber}.`, 'success');
                              onRefresh();
                            }}
                          >
                            <ShieldCheck size={12} /> Resolve
                          </button>
                        ) : null}
                      </div>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
