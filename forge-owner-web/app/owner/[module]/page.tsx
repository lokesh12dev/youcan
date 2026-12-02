'use client';

import React from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { Layers } from 'lucide-react';
import { DESKTOP_SIDEBAR_DESTINATIONS } from '@/lib/modules';
import { useOwnerApp } from '@/components/owner-provider';
import { OwnerShell } from '@/components/shell/OwnerShell';
import {
  DeniedState,
  DocumentPreviewCard,
  StatusBadge,
} from '@/components/ui/Primitives';

export default function PlannedModulePage() {
  const params = useParams<{ module: string }>();
  const { hasPermission } = useOwnerApp();

  const meta = DESKTOP_SIDEBAR_DESTINATIONS.find((d) => d.slug === params.module);

  if (!meta) {
    return (
      <OwnerShell title="Module Not Found" breadcrumbLabel="Not Found">
        <div className="forge-card" style={{ padding: 28 }}>
          <h2 style={{ margin: '0 0 8px' }}>Unknown Owner Destination</h2>
          <Link href="/owner/overview" className="forge-btn-primary" style={{ textDecoration: 'none' }}>
            Return to Overview
          </Link>
        </div>
      </OwnerShell>
    );
  }

  const permitted =
    !meta.requiredPermission || hasPermission(meta.requiredPermission);

  return (
    <OwnerShell title={meta.label} breadcrumbLabel={meta.label}>
      {!permitted ? (
        <DeniedState
          title={`${meta.label} Restricted`}
          description={`Requires ${meta.requiredPermission} authorization in your active organization scope.`}
        />
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18, maxWidth: 820 }}>
          <div className="forge-card" style={{ padding: 24 }}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
                marginBottom: 12,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <div
                  style={{
                    width: 40,
                    height: 40,
                    borderRadius: 12,
                    backgroundColor: 'var(--forge-surface-muted)',
                    display: 'grid',
                    placeItems: 'center',
                  }}
                >
                  <Layers size={20} />
                </div>
                <div>
                  <div style={{ fontSize: 16, fontWeight: 800 }}>
                    {meta.label} — Scheduled Phase {meta.phase}
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--forge-ink-muted)' }}>
                    Honest Architecture Boundary Container
                  </div>
                </div>
              </div>
              <StatusBadge status="PLANNED" label={`Planned • Phase ${meta.phase}`} />
            </div>

            <p style={{ margin: '0 0 16px', fontSize: 13, color: 'var(--forge-ink-muted)', lineHeight: 1.55 }}>
              {meta.summary}
            </p>

            <div style={{ fontSize: 12, fontWeight: 800, marginBottom: 8 }}>
              Documented Implementation Boundaries:
            </div>
            <ul style={{ margin: '0 0 18px', paddingLeft: 18, fontSize: 13, color: 'var(--forge-ink-muted)', lineHeight: 1.6 }}>
              {meta.plannedBoundaries.map((b) => (
                <li key={b}>{b}</li>
              ))}
            </ul>

            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <Link href="/owner/overview" className="forge-btn-primary" style={{ textDecoration: 'none' }}>
                Back to Overview
              </Link>
              <Link href="/owner/settings" className="forge-btn-secondary" style={{ textDecoration: 'none' }}>
                Configure Organization & RBAC
              </Link>
            </div>
          </div>

          {(meta.slug === 'sales' || meta.slug === 'accounting' || meta.slug === 'hr-payroll') ? (
            <DocumentPreviewCard
              title={`${meta.label} Document & PDF Export Container`}
              subtitle="Signed S3/MinIO invoice, GST return, and payslip preview container activates cleanly in Phases 2–7."
              scheduledPhase={meta.phase}
            />
          ) : null}
        </div>
      )}
    </OwnerShell>
  );
}
