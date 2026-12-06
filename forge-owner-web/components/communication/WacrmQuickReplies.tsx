'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { Plus, Tag, Trash2, Zap } from 'lucide-react';

export interface WacrmQuickReply {
  id: string;
  shortcut: string;
  title: string;
  category: 'SALES' | 'SUPPORT' | 'BILLING' | 'CUSTOM';
  contentText: string;
  isSystem?: boolean;
}

export const DEFAULT_WACRM_QUICK_REPLIES: WacrmQuickReply[] = [
  {
    id: 'qr_pricing',
    shortcut: '/pricing',
    title: 'Membership & PT Pricing',
    category: 'SALES',
    contentText:
      'Vanakkam {{MemberName}}! At {{GymName}} ({{BranchName}}), memberships start at ₹1,499/mo, 3M Transformation ₹3,999, and 12M Pro ₹11,999 with coach check-ins. Shall I book a complimentary tour?',
    isSystem: true,
  },
  {
    id: 'qr_trial',
    shortcut: '/trial',
    title: 'Free Trial Slot',
    category: 'SALES',
    contentText:
      'Vanakkam {{MemberName}}! We would love to host you for a complimentary gym + AI form assessment at {{BranchName}}. Which slot suits you — Morning (6–10 AM) or Evening (5–9 PM)?',
    isSystem: true,
  },
  {
    id: 'qr_hours',
    shortcut: '/hours',
    title: 'Branch Hours & Facilities',
    category: 'SUPPORT',
    contentText:
      '{{BranchName}} is open Mon–Sat 5:30 AM – 10:30 PM and Sun 6:30 AM – 8:30 PM. Climate-controlled strength floor, functional turf, and locker showers are included.',
    isSystem: true,
  },
  {
    id: 'qr_pt',
    shortcut: '/pt',
    title: '1-on-1 Coaching Details',
    category: 'SALES',
    contentText:
      'Hi {{MemberName}}, our 1-on-1 Personal Training includes custom workout splits, weekly body-composition check-ins, and nutrition review in the FORGE app. Want our coach to call you?',
    isSystem: true,
  },
  {
    id: 'qr_dues',
    shortcut: '/dues',
    title: 'Invoice & Renewal Reminder',
    category: 'BILLING',
    contentText:
      'Vanakkam {{MemberName}}, gentle reminder from {{GymName}} ({{BranchName}}) regarding your pending invoice/renewal. Reply if you would like a fresh PDF invoice copy sent right here.',
    isSystem: true,
  },
  {
    id: 'qr_tamil',
    shortcut: '/tamil',
    title: 'Tamil Welcome Greeting',
    category: 'SALES',
    contentText:
      'வணக்கம் {{MemberName}}! FORGE Fitness ({{BranchName}}) உங்களை வரவேற்கிறது. இலவச ட்ரையல் மற்றும் உறுப்பினர் விவரங்களுக்கு உங்கள் விருப்பமான நேரத்தை சொல்லுங்கள்!',
    isSystem: true,
  },
];

export const PRESET_INBOX_TAGS: Array<{ code: string; label: string; colorHex: string }> = [
  { code: 'HOT_LEAD', label: 'Hot Lead', colorHex: '#AD2720' },
  { code: 'TRIAL_BOOKED', label: 'Trial Booked', colorHex: '#078348' },
  { code: 'PT_INTEREST', label: 'PT Interest', colorHex: '#7561C8' },
  { code: 'RENEWAL_DUE', label: 'Renewal Due', colorHex: '#C99B43' },
  { code: 'VIP_MEMBER', label: 'VIP Member', colorHex: '#9C2019' },
  { code: 'FOLLOW_UP', label: 'Follow Up', colorHex: '#52525B' },
];

export function parseTagsJson(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.map((v) => String(v).trim()).filter(Boolean)
      : [];
  } catch {
    return [];
  }
}

export function interpolateQuickReply(
  template: string,
  vars: { memberName: string; branchName: string; gymName?: string },
): string {
  return template
    .replace(/\{\{\s*MemberName\s*\}\}/g, vars.memberName)
    .replace(/\{\{\s*BranchName\s*\}\}/g, vars.branchName)
    .replace(/\{\{\s*GymName\s*\}\}/g, vars.gymName ?? 'FORGE Fitness');
}

export function useOrgQuickReplies(orgId: string) {
  const storageKey = `forge_wacrm_quick_replies_${orgId || 'default'}`;
  const [customReplies, setCustomReplies] = useState<WacrmQuickReply[]>([]);

  useEffect(() => {
    if (typeof window === 'undefined' || !orgId) return;
    try {
      const saved = window.localStorage.getItem(storageKey);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) setCustomReplies(parsed);
      } else {
        setCustomReplies([]);
      }
    } catch {
      setCustomReplies([]);
    }
  }, [orgId, storageKey]);

  const replies = useMemo(
    () => [...customReplies, ...DEFAULT_WACRM_QUICK_REPLIES],
    [customReplies],
  );

  const addCustomReply = (input: { shortcut: string; title: string; contentText: string }) => {
    const cleanShortcut = input.shortcut.trim().startsWith('/')
      ? input.shortcut.trim().toLowerCase()
      : `/${input.shortcut.trim().toLowerCase()}`;
    const item: WacrmQuickReply = {
      id: `qr_custom_${Date.now()}`,
      shortcut: cleanShortcut.replace(/\s+/g, '-'),
      title: input.title.trim(),
      category: 'CUSTOM',
      contentText: input.contentText.trim(),
      isSystem: false,
    };
    const next = [item, ...customReplies];
    setCustomReplies(next);
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(storageKey, JSON.stringify(next));
    }
  };

  const removeCustomReply = (id: string) => {
    const next = customReplies.filter((r) => r.id !== id);
    setCustomReplies(next);
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(storageKey, JSON.stringify(next));
    }
  };

  return { replies, addCustomReply, removeCustomReply };
}

/** Quick-reply ribbon & slash-command bar adapted from WACRM quick-reply workflow. */
export function WacrmQuickReplyStrip({
  replies,
  composerText,
  onSelectReply,
  onAddReply,
  onDeleteReply,
}: {
  replies: WacrmQuickReply[];
  composerText: string;
  onSelectReply: (reply: WacrmQuickReply) => void;
  onAddReply: (input: { shortcut: string; title: string; contentText: string }) => void;
  onDeleteReply: (id: string) => void;
}) {
  const [manageOpen, setManageOpen] = useState(false);
  const [shortcut, setShortcut] = useState('');
  const [title, setTitle] = useState('');
  const [contentText, setContentText] = useState('');

  const slashQuery = composerText.startsWith('/') ? composerText.trim().toLowerCase() : '';
  const slashMatches = useMemo(() => {
    if (!slashQuery) return [];
    return replies.filter(
      (r) =>
        r.shortcut.toLowerCase().includes(slashQuery) ||
        r.title.toLowerCase().includes(slashQuery.slice(1)),
    );
  }, [replies, slashQuery]);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!shortcut.trim() || !title.trim() || !contentText.trim()) return;
    onAddReply({ shortcut, title, contentText });
    setShortcut('');
    setTitle('');
    setContentText('');
    setManageOpen(false);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      {slashQuery && slashMatches.length > 0 ? (
        <div
          style={{
            borderRadius: 10,
            border: '1px solid rgba(156, 32, 25, 0.45)',
            backgroundColor: 'var(--forge-surface)',
            padding: 8,
            display: 'flex',
            flexDirection: 'column',
            gap: 4,
            maxHeight: 170,
            overflowY: 'auto',
          }}
        >
          <div style={{ fontSize: 10, fontWeight: 800, color: 'var(--forge-accent-glow)', textTransform: 'uppercase', letterSpacing: 0.6 }}>
            Slash Quick Replies ({slashMatches.length})
          </div>
          {slashMatches.map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => onSelectReply(r)}
              style={{
                textAlign: 'left',
                padding: '6px 8px',
                borderRadius: 8,
                border: '1px solid var(--forge-border)',
                backgroundColor: 'var(--forge-surface-muted)',
                cursor: 'pointer',
                color: 'var(--forge-ink)',
                display: 'flex',
                justifyContent: 'space-between',
                gap: 8,
                fontSize: 11,
              }}
            >
              <span>
                <strong style={{ color: 'var(--forge-accent-glow)' }}>{r.shortcut}</strong> · {r.title}
              </span>
              <span style={{ color: 'var(--forge-ink-muted)', maxWidth: 220, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {r.contentText}
              </span>
            </button>
          ))}
        </div>
      ) : null}

      <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
        <span style={{ fontSize: 10, fontWeight: 800, color: 'var(--forge-ink-muted)', display: 'inline-flex', alignItems: 'center', gap: 3 }}>
          <Zap size={11} style={{ color: 'var(--forge-accent-glow)' }} /> Quick Replies (<code style={{ fontSize: 10 }}>/</code>):
        </span>
        {replies.slice(0, 6).map((r) => (
          <span key={r.id} style={{ display: 'inline-flex', alignItems: 'center', gap: 2 }}>
            <button
              type="button"
              className="forge-btn-secondary"
              style={{ padding: '3px 8px', fontSize: 10 }}
              onClick={() => onSelectReply(r)}
              title={r.contentText}
            >
              {r.shortcut}
            </button>
            {!r.isSystem ? (
              <button
                type="button"
                onClick={() => onDeleteReply(r.id)}
                style={{ background: 'none', border: 'none', color: 'var(--forge-ink-muted)', cursor: 'pointer', padding: 2 }}
                title="Delete custom snippet"
              >
                <Trash2 size={10} />
              </button>
            ) : null}
          </span>
        ))}
        <button
          type="button"
          className="forge-btn-secondary"
          style={{ padding: '3px 7px', fontSize: 10, display: 'inline-flex', alignItems: 'center', gap: 3 }}
          onClick={() => setManageOpen((v) => !v)}
        >
          <Plus size={10} /> Snippet
        </button>
      </div>

      {manageOpen ? (
        <form
          onSubmit={handleSave}
          style={{
            padding: 10,
            borderRadius: 10,
            border: '1px solid var(--forge-border)',
            backgroundColor: 'var(--forge-surface-muted)',
            display: 'grid',
            gap: 6,
          }}
        >
          <div style={{ display: 'grid', gridTemplateColumns: '110px 1fr', gap: 6 }}>
            <input
              className="forge-input"
              style={{ fontSize: 11, padding: '5px 8px' }}
              placeholder="/offer"
              value={shortcut}
              onChange={(e) => setShortcut(e.target.value)}
              required
            />
            <input
              className="forge-input"
              style={{ fontSize: 11, padding: '5px 8px' }}
              placeholder="Title (e.g. Summer Transformation)"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              required
            />
          </div>
          <textarea
            className="forge-input"
            rows={2}
            style={{ fontSize: 11, resize: 'none' }}
            placeholder="Supports {{MemberName}}, {{BranchName}}, {{GymName}}..."
            value={contentText}
            onChange={(e) => setContentText(e.target.value)}
            required
          />
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6 }}>
            <button type="button" className="forge-btn-secondary" style={{ fontSize: 10, padding: '4px 8px' }} onClick={() => setManageOpen(false)}>
              Cancel
            </button>
            <button type="submit" className="forge-btn-primary" style={{ fontSize: 10, padding: '4px 10px' }}>
              Save Snippet
            </button>
          </div>
        </form>
      ) : null}
    </div>
  );
}

/** 1-tap Conversation & CRM Lead Tag selector strip for the Inbox right context panel. */
export function ConversationTagBar({
  activeTags,
  canEdit,
  busy,
  hasLinkedLead,
  onToggleTag,
}: {
  activeTags: string[];
  canEdit: boolean;
  busy: boolean;
  hasLinkedLead: boolean;
  onToggleTag: (tagCode: string) => void;
}) {
  const [customTag, setCustomTag] = useState('');

  const handleAddCustom = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = customTag.trim().toUpperCase().replace(/[^A-Z0-9_]+/g, '_');
    if (cleaned.length < 2) return;
    onToggleTag(cleaned);
    setCustomTag('');
  };

  return (
    <div style={{ borderTop: '1px solid var(--forge-border)', paddingTop: 10 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
        <h4 style={{ margin: 0, fontSize: 13, fontWeight: 800, display: 'flex', alignItems: 'center', gap: 5 }}>
          <Tag size={13} /> Triage Tags
        </h4>
        <span style={{ fontSize: 10, color: 'var(--forge-ink-muted)' }}>
          {hasLinkedLead ? 'Syncs to CRM Lead' : 'Thread Only'}
        </span>
      </div>
      <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
        {PRESET_INBOX_TAGS.map((preset) => {
          const active = activeTags.includes(preset.code);
          return (
            <button
              key={preset.code}
              type="button"
              disabled={!canEdit || busy}
              onClick={() => onToggleTag(preset.code)}
              style={{
                padding: '3px 8px',
                borderRadius: 999,
                fontSize: 10,
                fontWeight: 700,
                cursor: canEdit ? 'pointer' : 'default',
                border: active ? `1px solid ${preset.colorHex}` : '1px solid var(--forge-border)',
                backgroundColor: active ? preset.colorHex : 'var(--forge-surface-muted)',
                color: active ? '#ffffff' : 'var(--forge-ink-muted)',
              }}
            >
              {preset.label}
            </button>
          );
        })}
        {activeTags
          .filter((t) => !PRESET_INBOX_TAGS.some((p) => p.code === t))
          .map((t) => (
            <button
              key={t}
              type="button"
              disabled={!canEdit || busy}
              onClick={() => onToggleTag(t)}
              style={{
                padding: '3px 8px',
                borderRadius: 999,
                fontSize: 10,
                fontWeight: 700,
                cursor: canEdit ? 'pointer' : 'default',
                border: '1px solid var(--forge-accent)',
                backgroundColor: 'var(--forge-lime-soft)',
                color: '#ffffff',
              }}
            >
              {t} ×
            </button>
          ))}
      </div>
      {canEdit ? (
        <form onSubmit={handleAddCustom} style={{ display: 'flex', gap: 5, marginTop: 7 }}>
          <input
            className="forge-input"
            style={{ fontSize: 11, padding: '4px 8px', flex: 1 }}
            placeholder="Add tag (e.g. CORP_INQUIRY)"
            value={customTag}
            onChange={(e) => setCustomTag(e.target.value)}
          />
          <button type="submit" className="forge-btn-secondary" disabled={busy || customTag.trim().length < 2} style={{ fontSize: 10, padding: '4px 8px' }}>
            + Tag
          </button>
        </form>
      ) : null}
    </div>
  );
}
