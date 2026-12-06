'use client';

import React from 'react';
import {
  AlertTriangle,
  FileText,
  Inbox,
  Lock,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';
import { formatMinorUnits, MoneyValue } from '@/lib/money';
import { ToastMessage } from '../owner-provider';
import { AuditLogDto } from '@/lib/api';

export function StatusBadge({
  status,
  label,
}: {
  status:
    | 'ACTIVE'
    | 'ALLOWED'
    | 'MOCK_READY'
    | 'SETUP'
    | 'UNCONFIGURED'
    | 'PLANNED'
    | 'PAUSED'
    | 'DISABLED_PHASE1'
    | 'DENIED'
    | 'INACTIVE';
  label?: string;
}) {
  const palette: Record<string, { bg: string; fg: string; border: string }> = {
    ACTIVE: { bg: 'var(--forge-emerald-soft)', fg: 'var(--forge-emerald-ink)', border: 'rgba(7, 131, 72, 0.28)' },
    ALLOWED: { bg: 'var(--forge-emerald-soft)', fg: 'var(--forge-emerald-ink)', border: 'rgba(7, 131, 72, 0.28)' },
    MOCK_READY: { bg: 'var(--forge-emerald-soft)', fg: 'var(--forge-emerald-ink)', border: 'rgba(7, 131, 72, 0.28)' },
    SETUP: { bg: 'var(--forge-surface-muted)', fg: 'var(--forge-warning)', border: 'var(--forge-border)' },
    UNCONFIGURED: { bg: 'var(--forge-surface-muted)', fg: 'var(--forge-ink-muted)', border: 'var(--forge-border)' },
    PLANNED: { bg: 'var(--forge-surface-muted)', fg: 'var(--forge-ink-muted)', border: 'var(--forge-border)' },
    PAUSED: { bg: 'var(--forge-surface-muted)', fg: 'var(--forge-warning)', border: 'var(--forge-border)' },
    DISABLED_PHASE1: { bg: 'var(--forge-surface-muted)', fg: 'var(--forge-ink-muted)', border: 'var(--forge-border)' },
    DENIED: { bg: 'rgba(220, 38, 38, 0.12)', fg: 'var(--forge-danger)', border: 'rgba(220, 38, 38, 0.35)' },
    INACTIVE: { bg: 'rgba(220, 38, 38, 0.12)', fg: 'var(--forge-danger)', border: 'rgba(220, 38, 38, 0.35)' },
  };

  const style = palette[status] ?? palette.UNCONFIGURED;

  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        padding: '3px 9px',
        borderRadius: 999,
        fontSize: 11,
        fontWeight: 700,
        letterSpacing: '0.02em',
        backgroundColor: style.bg,
        color: style.fg,
        border: `1px solid ${style.border}`,
        whiteSpace: 'nowrap',
      }}
    >
      {label ?? status.replace(/_/g, ' ')}
    </span>
  );
}

export function KpiCard({
  label,
  value,
  subtext,
  badge,
}: {
  label: string;
  value: string | number;
  subtext?: string;
  badge?: React.ReactNode;
}) {
  return (
    <div
      className="forge-card"
      style={{
        padding: 18,
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        gap: 10,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--forge-ink-muted)' }}>
          {label}
        </span>
        {badge}
      </div>
      <div className="tabular-nums" style={{ fontSize: 22, fontWeight: 800, color: 'var(--forge-ink)' }}>
        {value}
      </div>
      {subtext ? (
        <div style={{ fontSize: 12, color: 'var(--forge-ink-muted)', lineHeight: 1.4 }}>
          {subtext}
        </div>
      ) : null}
    </div>
  );
}

export function MoneyDisplay({
  value,
  unconfiguredText = 'Not configured',
}: {
  value: MoneyValue | null | undefined;
  unconfiguredText?: string;
}) {
  return (
    <span
      className="tabular-nums"
      style={{
        fontWeight: 700,
        color: value ? 'var(--forge-ink)' : 'var(--forge-ink-muted)',
      }}
    >
      {formatMinorUnits(value, unconfiguredText)}
    </span>
  );
}

export function SearchField({
  value,
  onChange,
  placeholder = 'Search...',
}: {
  value: string;
  onChange: (next: string) => void;
  placeholder?: string;
}) {
  return (
    <div style={{ position: 'relative', minWidth: 200 }}>
      <Search
        size={15}
        style={{
          position: 'absolute',
          left: 11,
          top: '50%',
          transform: 'translateY(-50%)',
          color: 'var(--forge-ink-muted)',
        }}
      />
      <input
        className="forge-input"
        style={{ paddingLeft: 34 }}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
      />
    </div>
  );
}

export function FilterSelect({
  label,
  value,
  onChange,
  options,
}: {
  label?: string;
  value: string;
  onChange: (val: string) => void;
  options: Array<{ value: string; label: string }>;
}) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      {label ? (
        <label style={{ fontSize: 11, fontWeight: 700, color: 'var(--forge-ink-muted)' }}>
          {label}
        </label>
      ) : null}
      <select
        className="forge-select"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      >
        {options.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
    </div>
  );
}

export function DateRangeSelector({
  from,
  to,
  onChange,
  disabled = false,
}: {
  from: string;
  to: string;
  onChange: (range: { from: string; to: string }) => void;
  disabled?: boolean;
}) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
      <input
        type="date"
        className="forge-input"
        style={{ width: 'auto', minWidth: 132 }}
        value={from}
        disabled={disabled}
        onChange={(e) => onChange({ from: e.target.value, to })}
        aria-label="Start date"
      />
      <span style={{ fontSize: 12, color: 'var(--forge-ink-muted)' }}>to</span>
      <input
        type="date"
        className="forge-input"
        style={{ width: 'auto', minWidth: 132 }}
        value={to}
        disabled={disabled}
        onChange={(e) => onChange({ from, to: e.target.value })}
        aria-label="End date"
      />
    </div>
  );
}

export function FormField({
  label,
  hint,
  error,
  children,
}: {
  label: string;
  hint?: string;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <label style={{ fontSize: 12, fontWeight: 700, color: 'var(--forge-ink)' }}>
        {label}
      </label>
      {children}
      {hint ? (
        <span style={{ fontSize: 11, color: 'var(--forge-ink-muted)' }}>{hint}</span>
      ) : null}
      {error ? (
        <span style={{ fontSize: 11, color: 'var(--forge-danger)', fontWeight: 600 }}>
          {error}
        </span>
      ) : null}
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div
      className="forge-card"
      style={{
        padding: 32,
        textAlign: 'center',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: 10,
      }}
    >
      <div
        style={{
          width: 44,
          height: 44,
          borderRadius: 14,
          backgroundColor: 'var(--forge-surface-muted)',
          display: 'grid',
          placeItems: 'center',
        }}
      >
        <Inbox size={20} color="var(--forge-ink-muted)" />
      </div>
      <div style={{ fontSize: 15, fontWeight: 800 }}>{title}</div>
      <div style={{ fontSize: 13, color: 'var(--forge-ink-muted)', maxWidth: 440 }}>
        {description}
      </div>
      {action ? <div style={{ marginTop: 6 }}>{action}</div> : null}
    </div>
  );
}

export function ErrorState({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div
      className="forge-card"
      style={{
        padding: 24,
        borderColor: 'rgba(220,38,38,0.35)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 16,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <AlertTriangle size={20} color="var(--forge-danger)" />
        <div>
          <div style={{ fontWeight: 800, fontSize: 14 }}>Could not load data</div>
          <div style={{ fontSize: 13, color: 'var(--forge-ink-muted)' }}>{message}</div>
        </div>
      </div>
      {onRetry ? (
        <button type="button" className="forge-btn-secondary" onClick={onRetry}>
          Retry
        </button>
      ) : null}
    </div>
  );
}

export function DeniedState({
  title = 'Access Denied',
  description = 'Your current role or branch assignment does not authorize this section.',
}: {
  title?: string;
  description?: string;
}) {
  return (
    <div
      className="forge-card"
      style={{
        padding: 36,
        textAlign: 'center',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: 10,
      }}
    >
      <div
        style={{
          width: 48,
          height: 48,
          borderRadius: 16,
          backgroundColor: 'rgba(220, 38, 38, 0.10)',
          display: 'grid',
          placeItems: 'center',
        }}
      >
        <Lock size={22} color="var(--forge-danger)" />
      </div>
      <div style={{ fontSize: 17, fontWeight: 800 }}>{title}</div>
      <div style={{ fontSize: 13, color: 'var(--forge-ink-muted)', maxWidth: 460 }}>
        {description}
      </div>
    </div>
  );
}

export function DocumentPreviewCard({
  title,
  subtitle,
  scheduledPhase,
}: {
  title: string;
  subtitle: string;
  scheduledPhase: number;
}) {
  return (
    <div
      className="forge-card"
      style={{
        padding: 20,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 14,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <div
          style={{
            width: 42,
            height: 42,
            borderRadius: 12,
            backgroundColor: 'var(--forge-surface-muted)',
            display: 'grid',
            placeItems: 'center',
          }}
        >
          <FileText size={20} color="var(--forge-ink-muted)" />
        </div>
        <div>
          <div style={{ fontSize: 14, fontWeight: 700 }}>{title}</div>
          <div style={{ fontSize: 12, color: 'var(--forge-ink-muted)' }}>{subtitle}</div>
        </div>
      </div>
      <StatusBadge status="PLANNED" label={`Phase ${scheduledPhase}`} />
    </div>
  );
}

export function AuditTimeline({ items }: { items: AuditLogDto[] }) {
  if (items.length === 0) {
    return (
      <EmptyState
        title="No Audit Events Recorded"
        description="Organization, branch, RBAC, and denied authorization attempts will appear chronologically here."
      />
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {items.map((log) => (
        <div
          key={log.id}
          className="forge-card"
          style={{
            padding: 14,
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            gap: 12,
          }}
        >
          <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
            <ShieldCheck
              size={18}
              style={{ marginTop: 2 }}
              color={
                log.outcome === 'DENIED' ? 'var(--forge-danger)' : 'var(--forge-success)'
              }
            />
            <div>
              <div style={{ fontSize: 13, fontWeight: 700 }}>
                {log.action}{' '}
                <span style={{ fontWeight: 500, color: 'var(--forge-ink-muted)' }}>
                  ({log.resourceType})
                </span>
              </div>
              <div style={{ fontSize: 12, color: 'var(--forge-ink-muted)' }}>
                Actor: {log.actor?.name} ({log.actor?.email ?? log.actorUserId})
                {log.branch ? ` • Branch: ${log.branch.name} (${log.branch.code})` : ''}
              </div>
              {log.reason ? (
                <div style={{ fontSize: 12, color: 'var(--forge-danger)', marginTop: 3 }}>
                  {log.reason}
                </div>
              ) : null}
            </div>
          </div>
          <div style={{ textAlign: 'right', display: 'flex', flexDirection: 'column', gap: 4 }}>
            <StatusBadge status={log.outcome} />
            <span className="tabular-nums" style={{ fontSize: 11, color: 'var(--forge-ink-muted)' }}>
              {new Date(log.createdAt).toLocaleString()}
            </span>
          </div>
        </div>
      ))}
    </div>
  );
}

export function ToastViewport({
  toasts,
  onDismiss,
}: {
  toasts: ToastMessage[];
  onDismiss: (id: string) => void;
}) {
  if (toasts.length === 0) return null;
  return (
    <div
      style={{
        position: 'fixed',
        right: 20,
        bottom: 20,
        zIndex: 120,
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
        maxWidth: 360,
      }}
    >
      {toasts.map((t) => (
        <div
          key={t.id}
          className="forge-card"
          style={{
            padding: '12px 14px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            borderColor:
              t.variant === 'error'
                ? 'var(--forge-danger)'
                : t.variant === 'success'
                  ? 'var(--forge-success)'
                  : 'var(--forge-border)',
          }}
        >
          <span style={{ fontSize: 13, fontWeight: 600 }}>{t.title}</span>
          <button
            type="button"
            onClick={() => onDismiss(t.id)}
            style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--forge-ink-muted)' }}
            aria-label="Close notification"
          >
            <X size={14} />
          </button>
        </div>
      ))}
    </div>
  );
}
