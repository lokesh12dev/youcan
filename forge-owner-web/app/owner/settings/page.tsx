'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Plus, Shield, Trash2 } from 'lucide-react';
import {
  ApiClientError,
  AuditLogDto,
  MessagingChannelDto,
  OrgMembershipDto,
  ownerApi,
} from '@/lib/api';
import { useOwnerApp } from '@/components/owner-provider';
import { OwnerShell } from '@/components/shell/OwnerShell';
import { DataTable, TableColumn } from '@/components/ui/DataTable';
import { ConfirmDialog, Modal } from '@/components/ui/Overlays';
import {
  AuditTimeline,
  DeniedState,
  ErrorState,
  FormField,
  StatusBadge,
} from '@/components/ui/Primitives';

type SettingsTab = 'ORG' | 'BRANCHES' | 'RBAC' | 'CHANNELS' | 'AUDIT';

export default function SettingsPage() {
  const {
    authenticated,
    activeWorkspace,
    activeOrgId,
    hasPermission,
    refreshContext,
    pushToast,
  } = useOwnerApp();

  const [tab, setTab] = useState<SettingsTab>('ORG');
  const [memberships, setMemberships] = useState<OrgMembershipDto[]>([]);
  const [matrix, setMatrix] = useState<Array<{ role: string; permissions: string[] }>>([]);
  const [channels, setChannels] = useState<MessagingChannelDto[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogDto[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);

  // Org Edit state
  const [orgName, setOrgName] = useState('');
  const [legalName, setLegalName] = useState('');
  const [orgAddress, setOrgAddress] = useState('');
  const [savingOrg, setSavingOrg] = useState(false);

  // Branch Modal
  const [branchModalOpen, setBranchModalOpen] = useState(false);
  const [branchCode, setBranchCode] = useState('');
  const [branchName, setBranchName] = useState('');
  const [branchCity, setBranchCity] = useState('Chennai');
  const [branchCapacity, setBranchCapacity] = useState('100');

  // Role Assign Modal & Revoke Confirm
  const [roleModalOpen, setRoleModalOpen] = useState(false);
  const [targetEmail, setTargetEmail] = useState('');
  const [targetRole, setTargetRole] = useState('BRANCH_MANAGER');
  const [scopeMode, setScopeMode] = useState<'ALL_BRANCHES' | 'SELECTED_BRANCHES'>('SELECTED_BRANCHES');
  const [selectedBranchIds, setSelectedBranchIds] = useState<string[]>([]);
  const [revokeTarget, setRevokeTarget] = useState<OrgMembershipDto | null>(null);

  useEffect(() => {
    if (activeWorkspace) {
      setOrgName(activeWorkspace.organization.name);
      setLegalName(activeWorkspace.organization.legalBusinessName ?? '');
      setOrgAddress(activeWorkspace.organization.businessAddress ?? '');
      if (activeWorkspace.branches[0] && selectedBranchIds.length === 0) {
        setSelectedBranchIds([activeWorkspace.branches[0].id]);
      }
    }
  }, [activeWorkspace, selectedBranchIds.length]);

  const loadSettingsData = useCallback(async () => {
    if (!authenticated || !activeOrgId) return;
    setLoading(true);
    setErrorText(null);
    try {
      const [mems, rbac] = await Promise.all([
        ownerApi.listMemberships(activeOrgId),
        ownerApi.getRbacMatrix(),
      ]);
      setMemberships(mems);
      setMatrix(rbac.roles);

      if (hasPermission('CHANNEL_CONFIG_READ')) {
        const ch = await ownerApi.listChannels(activeOrgId);
        setChannels(ch.channels);
      }
      if (hasPermission('AUDIT_READ')) {
        const aud = await ownerApi.listAuditLogs(activeOrgId);
        setAuditLogs(aud.items);
      }
    } catch (err: unknown) {
      setErrorText(
        err instanceof ApiClientError ? err.message : 'Failed loading settings.',
      );
    } finally {
      setLoading(false);
    }
  }, [activeOrgId, hasPermission, authenticated]);

  useEffect(() => {
    if (authenticated && activeOrgId) {
      loadSettingsData();
    }
  }, [loadSettingsData, authenticated, activeOrgId]);

  async function saveOrgProfile(e: React.FormEvent) {
    e.preventDefault();
    if (!authenticated || !activeOrgId) return;
    setSavingOrg(true);
    try {
      await ownerApi.updateOrganization(activeOrgId, {
        name: orgName,
        legalBusinessName: legalName,
        businessAddress: orgAddress,
      });
      await refreshContext();
      pushToast('Organization profile saved to PostgreSQL.', 'success');
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : 'Failed saving organization', 'error');
    } finally {
      setSavingOrg(false);
    }
  }

  async function handleCreateBranch(e: React.FormEvent) {
    e.preventDefault();
    if (!authenticated || !activeOrgId) return;
    try {
      await ownerApi.createBranch(activeOrgId, {
        code: branchCode,
        name: branchName,
        city: branchCity,
        maxCapacity: Number(branchCapacity) || undefined,
      });
      setBranchModalOpen(false);
      setBranchCode('');
      setBranchName('');
      await refreshContext();
      await loadSettingsData();
      pushToast('New branch created & audit-logged.', 'success');
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : 'Branch creation failed', 'error');
    }
  }

  async function handleAssignRole(e: React.FormEvent) {
    e.preventDefault();
    if (!authenticated || !activeOrgId) return;
    try {
      await ownerApi.assignMembership(activeOrgId, {
        email: targetEmail.trim(),
        role: targetRole,
        scopeMode,
        branchIds: scopeMode === 'SELECTED_BRANCHES' ? selectedBranchIds : undefined,
      });
      setRoleModalOpen(false);
      setTargetEmail('');
      await loadSettingsData();
      pushToast('Role assignment saved cleanly.', 'success');
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : 'Role assignment failed', 'error');
    }
  }

  async function confirmRevoke() {
    if (!authenticated || !activeOrgId || !revokeTarget) return;
    try {
      await ownerApi.revokeMembership(activeOrgId, revokeTarget.id);
      setRevokeTarget(null);
      await loadSettingsData();
      pushToast('Role membership revoked cleanly.', 'success');
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : 'Revoke failed', 'error');
    }
  }

  async function runMockProbe(branchId: string, channelType: string) {
    if (!authenticated || !activeOrgId) return;
    try {
      const res = await ownerApi.runMockProbe(activeOrgId, {
        branchId,
        channelType,
      });
      pushToast(`Mock probe: ${res.result.deliveryState}`, 'info');
      await loadSettingsData();
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : 'Mock probe failed', 'error');
    }
  }

  async function toggleChannelPause(ch: MessagingChannelDto) {
    if (!authenticated || !activeOrgId) return;
    try {
      await ownerApi.updateChannel(activeOrgId, ch.branchId, ch.channelType, {
        messagingPaused: !ch.messagingPaused,
      });
      await loadSettingsData();
      pushToast(
        `${ch.channelType} ${!ch.messagingPaused ? 'paused' : 'set to mock ready'} cleanly.`,
        'success',
      );
    } catch (err: unknown) {
      pushToast(err instanceof ApiClientError ? err.message : 'Update failed', 'error');
    }
  }

  const membershipCols: TableColumn<OrgMembershipDto>[] = [
    {
      key: 'user',
      header: 'Team Member',
      render: (m) => (
        <div>
          <div style={{ fontWeight: 700 }}>{m.user.name}</div>
          <div style={{ fontSize: 11, color: 'var(--forge-ink-muted)' }}>{m.user.email}</div>
        </div>
      ),
    },
    { key: 'role', header: 'Role', render: (m) => <StatusBadge status="ACTIVE" label={m.role} /> },
    {
      key: 'scope',
      header: 'Branch Scope',
      render: (m) =>
        m.scopeMode === 'ALL_BRANCHES'
          ? 'All Branches'
          : m.branchScopes.map((s) => `${s.branch.name} (${s.branch.code})`).join(', ') || 'None',
    },
    {
      key: 'actions',
      header: 'Action',
      align: 'right',
      render: (m) =>
        hasPermission('ROLE_REVOKE') ? (
          <button
            type="button"
            className="forge-btn-danger"
            style={{ padding: '5px 8px' }}
            onClick={() => setRevokeTarget(m)}
            aria-label={`Revoke ${m.user.name}`}
          >
            <Trash2 size={13} />
          </button>
        ) : (
          '—'
        ),
    },
  ];

  return (
    <OwnerShell title="Organization, Branches & Governance Settings" breadcrumbLabel="Settings">
      {!hasPermission('ORG_READ') ? (
        <DeniedState />
      ) : errorText ? (
        <ErrorState message={errorText} onRetry={loadSettingsData} />
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          {/* Tab Strip */}
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {(
              [
                ['ORG', 'Organization & Legal'],
                ['BRANCHES', 'Branches'],
                ['RBAC', 'Team & 9-Role RBAC'],
                ['CHANNELS', 'OpenWA / IG Boundary'],
                ['AUDIT', 'Immutable Audit Trail'],
              ] as Array<[SettingsTab, string]>
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                className={tab === key ? 'forge-btn-primary' : 'forge-btn-secondary'}
                onClick={() => setTab(key)}
              >
                {label}
              </button>
            ))}
          </div>

          {loading ? (
            <div className="forge-card" style={{ padding: 24 }}>
              Syncing with PostgreSQL...
            </div>
          ) : null}

          {tab === 'ORG' && activeWorkspace ? (
            <div className="forge-card" style={{ padding: 22, maxWidth: 680 }}>
              <h2 style={{ margin: '0 0 14px', fontSize: 16, fontWeight: 800 }}>
                Organization & Fiscal Identity
              </h2>
              <form onSubmit={saveOrgProfile} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <FormField label="Brand Name">
                  <input
                    className="forge-input"
                    value={orgName}
                    onChange={(e) => setOrgName(e.target.value)}
                    disabled={!hasPermission('ORG_UPDATE')}
                    required
                  />
                </FormField>
                <FormField label="Legal Business Name">
                  <input
                    className="forge-input"
                    value={legalName}
                    onChange={(e) => setLegalName(e.target.value)}
                    disabled={!hasPermission('ORG_UPDATE')}
                  />
                </FormField>
                <FormField label="Registered Address">
                  <input
                    className="forge-input"
                    value={orgAddress}
                    onChange={(e) => setOrgAddress(e.target.value)}
                    disabled={!hasPermission('ORG_UPDATE')}
                  />
                </FormField>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10 }}>
                  <FormField label="Currency">
                    <input className="forge-input" value={activeWorkspace.organization.baseCurrency} disabled />
                  </FormField>
                  <FormField label="Timezone">
                    <input className="forge-input" value={activeWorkspace.organization.timezone} disabled />
                  </FormField>
                  <FormField label="FY Start Month">
                    <input
                      className="forge-input tabular-nums"
                      value={`Month ${activeWorkspace.organization.fiscalYearStartMonth}`}
                      disabled
                    />
                  </FormField>
                </div>
                {hasPermission('ORG_UPDATE') ? (
                  <div>
                    <button type="submit" className="forge-btn-primary" disabled={savingOrg}>
                      {savingOrg ? 'Saving...' : 'Save Organization Profile'}
                    </button>
                  </div>
                ) : null}
              </form>
            </div>
          ) : null}

          {tab === 'BRANCHES' && activeWorkspace ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <h2 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>
                  Branches ({activeWorkspace.branches.length})
                </h2>
                {hasPermission('BRANCH_CREATE') ? (
                  <button
                    type="button"
                    className="forge-btn-primary"
                    onClick={() => setBranchModalOpen(true)}
                  >
                    <Plus size={14} /> Add Branch
                  </button>
                ) : null}
              </div>
              <DataTable
                rows={activeWorkspace.branches}
                rowKey={(b) => b.id}
                columns={[
                  { key: 'code', header: 'Code', render: (b) => <strong className="tabular-nums">{b.code}</strong> },
                  { key: 'name', header: 'Name', render: (b) => b.name },
                  { key: 'city', header: 'City', render: (b) => b.city ?? '—' },
                  {
                    key: 'cap',
                    header: 'Capacity',
                    align: 'right',
                    render: (b) => b.maxCapacity ?? 'Unset',
                  },
                  { key: 'status', header: 'Status', render: (b) => <StatusBadge status={b.status} /> },
                ]}
              />
            </div>
          ) : null}

          {tab === 'RBAC' ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <h2 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>Assigned Roles & Scopes</h2>
                {hasPermission('ROLE_ASSIGN') ? (
                  <button
                    type="button"
                    className="forge-btn-primary"
                    onClick={() => setRoleModalOpen(true)}
                  >
                    <Shield size={14} /> Assign Role
                  </button>
                ) : null}
              </div>

              <DataTable rows={memberships} columns={membershipCols} rowKey={(m) => m.id} />

              <div className="forge-card" style={{ padding: 18 }}>
                <h3 style={{ margin: '0 0 12px', fontSize: 14, fontWeight: 800 }}>
                  Canonical 9-Role Permission Matrix
                </h3>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {matrix.map((row) => (
                    <div
                      key={row.role}
                      style={{
                        padding: 10,
                        borderRadius: 12,
                        backgroundColor: 'var(--forge-surface-muted)',
                        fontSize: 12,
                      }}
                    >
                      <strong>{row.role}:</strong>{' '}
                      <span style={{ color: 'var(--forge-ink-muted)' }}>
                        {row.permissions.length > 0
                          ? row.permissions.join(', ')
                          : 'Zero Owner Admin Permissions (Self Fitness Profile Only)'}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ) : null}

          {tab === 'CHANNELS' ? (
            !hasPermission('CHANNEL_CONFIG_READ') ? (
              <DeniedState />
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div className="forge-card" style={{ padding: 16 }}>
                  <div style={{ fontWeight: 800, fontSize: 14 }}>
                    Phase 1 Messaging Boundary (Live WhatsApp & Instagram Disabled)
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--forge-ink-muted)', marginTop: 3 }}>
                    OpenWA v0.34.0 (whatsapp-web.js / Baileys abstraction) and Meta Instagram Graph connectors operate strictly in mock contract mode during Phase 1.
                  </div>
                </div>
                {channels.map((ch) => (
                  <div
                    key={ch.id}
                    className="forge-card"
                    style={{
                      padding: 16,
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 12,
                      flexWrap: 'wrap',
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: 800, fontSize: 14 }}>
                        {ch.channelType} • {ch.branch?.name ?? ch.branchId}
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--forge-ink-muted)' }}>
                        Engine: {ch.engine} • Mode: {ch.providerMode} • Quiet Hours: {ch.quietHoursStart}–{ch.quietHoursEnd}
                      </div>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <StatusBadge
                        status={
                          ch.messagingPaused
                            ? 'PAUSED'
                            : ch.status === 'MOCK_READY'
                              ? 'MOCK_READY'
                              : 'DISABLED_PHASE1'
                        }
                      />
                      {hasPermission('CHANNEL_CONFIG_WRITE') ? (
                        <>
                          <button
                            type="button"
                            className="forge-btn-secondary"
                            onClick={() => toggleChannelPause(ch)}
                          >
                            {ch.messagingPaused ? 'Set Mock Ready' : 'Pause'}
                          </button>
                          <button
                            type="button"
                            className="forge-btn-primary"
                            onClick={() => runMockProbe(ch.branchId, ch.channelType)}
                          >
                            Mock Probe
                          </button>
                        </>
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>
            )
          ) : null}

          {tab === 'AUDIT' ? (
            !hasPermission('AUDIT_READ') ? (
              <DeniedState />
            ) : (
              <AuditTimeline items={auditLogs} />
            )
          ) : null}
        </div>
      )}

      {/* Create Branch Modal */}
      <Modal
        open={branchModalOpen}
        title="Add New Branch"
        onClose={() => setBranchModalOpen(false)}
      >
        <form onSubmit={handleCreateBranch} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <FormField label="Branch Code" hint="Unique short uppercase identifier (e.g. VEL-03)">
            <input
              className="forge-input"
              value={branchCode}
              onChange={(e) => setBranchCode(e.target.value)}
              required
            />
          </FormField>
          <FormField label="Branch Name">
            <input
              className="forge-input"
              value={branchName}
              onChange={(e) => setBranchName(e.target.value)}
              required
            />
          </FormField>
          <FormField label="City">
            <input
              className="forge-input"
              value={branchCity}
              onChange={(e) => setBranchCity(e.target.value)}
            />
          </FormField>
          <FormField label="Max Floor Capacity">
            <input
              type="number"
              className="forge-input"
              value={branchCapacity}
              onChange={(e) => setBranchCapacity(e.target.value)}
            />
          </FormField>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
            <button type="button" className="forge-btn-secondary" onClick={() => setBranchModalOpen(false)}>
              Cancel
            </button>
            <button type="submit" className="forge-btn-primary">
              Create Branch
            </button>
          </div>
        </form>
      </Modal>

      {/* Assign Role Modal */}
      <Modal
        open={roleModalOpen}
        title="Assign Staff Role"
        onClose={() => setRoleModalOpen(false)}
      >
        <form onSubmit={handleAssignRole} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <FormField label="Existing User Email">
            <input
              type="email"
              className="forge-input"
              value={targetEmail}
              onChange={(e) => setTargetEmail(e.target.value)}
              placeholder="trainer@forgefitness.app"
              required
            />
          </FormField>
          <FormField label="Role">
            <select
              className="forge-select"
              value={targetRole}
              onChange={(e) => setTargetRole(e.target.value)}
            >
              {[
                'BRANCH_MANAGER',
                'ACCOUNTANT',
                'SALES_RECEPTION',
                'TRAINER',
                'INVENTORY_MANAGER',
                'HR_MANAGER',
                'AUDITOR',
                'OWNER',
              ].map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </FormField>
          <FormField label="Branch Access Scope">
            <select
              className="forge-select"
              value={scopeMode}
              onChange={(e) => setScopeMode(e.target.value as 'ALL_BRANCHES' | 'SELECTED_BRANCHES')}
            >
              <option value="SELECTED_BRANCHES">Selected Branches Only</option>
              <option value="ALL_BRANCHES">All Organization Branches</option>
            </select>
          </FormField>
          {scopeMode === 'SELECTED_BRANCHES' && activeWorkspace ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {activeWorkspace.branches.map((b) => (
                <label key={b.id} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
                  <input
                    type="checkbox"
                    checked={selectedBranchIds.includes(b.id)}
                    onChange={(e) =>
                      setSelectedBranchIds((prev) =>
                        e.target.checked ? [...prev, b.id] : prev.filter((x) => x !== b.id),
                      )
                    }
                  />
                  {b.name} ({b.code})
                </label>
              ))}
            </div>
          ) : null}
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
            <button type="button" className="forge-btn-secondary" onClick={() => setRoleModalOpen(false)}>
              Cancel
            </button>
            <button type="submit" className="forge-btn-primary">
              Assign Role
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(revokeTarget)}
        title="Revoke Staff Role"
        description={`Revoke ${revokeTarget?.role ?? ''} access from ${revokeTarget?.user.name ?? ''}?`}
        confirmLabel="Revoke Access"
        danger
        onCancel={() => setRevokeTarget(null)}
        onConfirm={confirmRevoke}
      />
    </OwnerShell>
  );
}
