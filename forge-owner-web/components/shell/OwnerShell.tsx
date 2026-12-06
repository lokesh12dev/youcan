'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  Bell,
  Building2,
  ChevronRight,
  LogOut,
  Menu,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Sun,
  User,
} from 'lucide-react';
import { DESKTOP_SIDEBAR_DESTINATIONS } from '@/lib/modules';
import { useOwnerApp } from '../owner-provider';
import { DeniedState, StatusBadge, ToastViewport } from '../ui/Primitives';
import { Drawer, Modal } from '../ui/Overlays';

const GROUPS = [
  'Core',
  'Finance',
  'Members & Growth',
  'Operations & Governance',
] as const;

export function OwnerShell({
  title,
  breadcrumbLabel,
  children,
}: {
  title: string;
  breadcrumbLabel?: string;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const {
    authenticated,
    contextData,
    activeWorkspace,
    activeOrgId,
    activeBranchId,
    theme,
    initializing,
    authError,
    featureDisabled,
    toasts,
    setActiveOrgId,
    setActiveBranchId,
    toggleTheme,
    logout,
    dismissToast,
  } = useOwnerApp();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [searchModalOpen, setSearchModalOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');

  const searchResults = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const modules = DESKTOP_SIDEBAR_DESTINATIONS.filter(
      (d) =>
        !q ||
        d.label.toLowerCase().includes(q) ||
        d.summary.toLowerCase().includes(q),
    );
    const branches = (activeWorkspace?.branches ?? []).filter(
      (b) =>
        !q ||
        b.name.toLowerCase().includes(q) ||
        b.code.toLowerCase().includes(q),
    );
    return { modules, branches };
  }, [activeWorkspace, searchTerm]);

  if (initializing) {
    return (
      <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center' }}>
        <div className="forge-card" style={{ padding: 28, fontWeight: 700 }}>
          Loading FORGE Owner Console...
        </div>
      </div>
    );
  }

  if (featureDisabled) {
    return (
      <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 24 }}>
        <div style={{ maxWidth: 520, width: '100%' }}>
          <DeniedState
            title="Owner Console Feature Flag Disabled"
            description="ENABLE_OWNER_CONSOLE / ENABLE_PHASE2_WORKSPACES is currently disabled on this environment to preserve the individual-user pilot."
          />
        </div>
      </div>
    );
  }

  if (!authenticated) {
    return (
      <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 24 }}>
        <div className="forge-card" style={{ padding: 28, maxWidth: 440, width: '100%', textAlign: 'center' }}>
          <h2 style={{ margin: '0 0 8px', fontSize: 18, fontWeight: 800 }}>Authentication Required</h2>
          <p style={{ margin: '0 0 18px', fontSize: 13, color: 'var(--forge-ink-muted)' }}>
            {authError ?? 'Sign in with an authorized gym owner or staff account to open the desktop console.'}
          </p>
          <button
            type="button"
            className="forge-btn-primary"
            onClick={() => router.push('/login')}
          >
            Go to Sign In
          </button>
        </div>
      </div>
    );
  }

  if (!contextData?.hasOwnerAccess || !activeWorkspace) {
    return (
      <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 24 }}>
        <div style={{ maxWidth: 520, width: '100%' }}>
          <DeniedState
            title="No Owner Workspace Assigned"
            description={`Signed in as ${contextData?.userName ?? 'member'} (${contextData?.userRole ?? 'CLIENT'}). Only accounts assigned to an organization role can access the Owner Business OS.`}
          />
          <div style={{ textAlign: 'center', marginTop: 14 }}>
            <button
              type="button"
              className="forge-btn-secondary"
              onClick={() => {
                logout();
                router.push('/login');
              }}
            >
              Sign Out
            </button>
          </div>
        </div>
      </div>
    );
  }

  const sidebarNav = (onSelect?: () => void) => (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {GROUPS.map((group) => {
        const items = DESKTOP_SIDEBAR_DESTINATIONS.filter((d) => d.group === group);
        return (
          <div key={group}>
            {!collapsed ? (
              <div
                style={{
                  fontSize: 10,
                  fontWeight: 800,
                  textTransform: 'uppercase',
                  letterSpacing: '0.06em',
                  color: 'var(--forge-ink-muted)',
                  padding: '0 10px 6px',
                }}
              >
                {group}
              </div>
            ) : null}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
              {items.map((item) => {
                const active =
                  pathname === item.href ||
                  (item.href !== '/owner/overview' &&
                    pathname.startsWith(`${item.href}/`));
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={onSelect}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                      padding: collapsed ? '9px 10px' : '9px 12px',
                      borderRadius: 12,
                      textDecoration: 'none',
                      fontSize: 13,
                      fontWeight: active ? 800 : 600,
                      color: active ? 'var(--forge-on-accent)' : 'var(--forge-ink)',
                      backgroundColor: active ? 'var(--forge-lime)' : 'transparent',
                    }}
                    title={item.label}
                  >
                    <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {collapsed ? item.label.slice(0, 2).toUpperCase() : item.label}
                    </span>
                    {!collapsed && !item.isLive && !item.activeInPhase1 ? (
                      <span
                        style={{
                          fontSize: 10,
                          fontWeight: 700,
                          color: active ? 'var(--forge-on-accent)' : 'var(--forge-ink-muted)',
                          backgroundColor: active
                            ? 'rgba(22,22,22,0.12)'
                            : 'var(--forge-surface-muted)',
                          padding: '2px 6px',
                          borderRadius: 999,
                        }}
                      >
                        P{item.phase}
                      </span>
                    ) : null}
                  </Link>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );

  return (
    <div style={{ display: 'flex', minHeight: '100vh', backgroundColor: 'var(--forge-bg)' }}>
      {/* Collapsible Desktop Left Rail */}
      <aside
        className="desktop-only-sidebar"
        style={{
          width: collapsed ? 72 : 248,
          flexShrink: 0,
          backgroundColor: 'var(--forge-surface)',
          borderRight: '1px solid var(--forge-border)',
          padding: '16px 12px',
          flexDirection: 'column',
          justifyContent: 'space-between',
          transition: 'width 0.18s ease',
        }}
      >
        <div>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '4px 6px 18px',
            }}
          >
            {!collapsed ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
                <div
                  style={{
                    width: 28,
                    height: 28,
                    borderRadius: 8,
                    background: 'linear-gradient(135deg, #AD2720 0%, #9C2019 55%, #45120F 100%)',
                    color: 'var(--forge-on-accent)',
                    border: '1px solid rgba(255, 109, 100, 0.32)',
                    fontWeight: 900,
                    fontSize: 14,
                    display: 'grid',
                    placeItems: 'center',
                  }}
                >
                  F
                </div>
                <div>
                  <div style={{ fontSize: 13, fontWeight: 900, letterSpacing: '0.02em' }}>
                    FORGE OWNER
                  </div>
                  <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--forge-ink-muted)' }}>
                    Business OS • Phases 1–10 Live
                  </div>
                </div>
              </div>
            ) : null}
            <button
              type="button"
              onClick={() => setCollapsed((c) => !c)}
              className="forge-btn-secondary"
              style={{ padding: 6 }}
              aria-label="Toggle sidebar"
            >
              {collapsed ? <PanelLeftOpen size={15} /> : <PanelLeftClose size={15} />}
            </button>
          </div>
          {sidebarNav()}
        </div>

        {!collapsed ? (
          <div
            style={{
              marginTop: 20,
              padding: 12,
              borderRadius: 14,
              backgroundColor: 'var(--forge-surface-muted)',
              fontSize: 11,
              color: 'var(--forge-ink-muted)',
              lineHeight: 1.45,
            }}
          >
            <div style={{ fontWeight: 800, color: 'var(--forge-ink)', marginBottom: 3 }}>
              Postgres Finance &amp; BI OS Active
            </div>
            Phases 1–7, 10 BI &amp; backend HR/Inventory active with zero mock KPIs.
          </div>
        ) : null}
      </aside>

      {/* Main Content Shell */}
      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
        {/* Sticky Top Global Bar */}
        <header
          style={{
            position: 'sticky',
            top: 0,
            zIndex: 40,
            backgroundColor: 'var(--forge-surface)',
            borderBottom: '1px solid var(--forge-border)',
            padding: '10px 20px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            flexWrap: 'wrap',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="forge-btn-secondary mobile-only-nav"
              style={{ padding: 7 }}
              onClick={() => setMobileDrawerOpen(true)}
              aria-label="Open navigation menu"
            >
              <Menu size={16} />
            </button>

            {/* Organization Selector */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <Building2 size={15} color="var(--forge-ink-muted)" />
              <select
                className="forge-select"
                style={{ width: 'auto', minWidth: 165, padding: '6px 10px', fontWeight: 700 }}
                value={activeOrgId}
                onChange={(e) => setActiveOrgId(e.target.value)}
                aria-label="Organization selector"
              >
                {contextData.workspaces.map((ws) => (
                  <option key={ws.organization.id} value={ws.organization.id}>
                    {ws.organization.name}
                  </option>
                ))}
              </select>
            </div>

            {/* Branch Selector */}
            <select
              className="forge-select"
              style={{ width: 'auto', minWidth: 155, padding: '6px 10px' }}
              value={activeBranchId}
              onChange={(e) => setActiveBranchId(e.target.value)}
              aria-label="Branch selector"
            >
              {activeWorkspace.hasAllBranchAccess ? (
                <option value="">All Branches ({activeWorkspace.branches.length})</option>
              ) : null}
              {activeWorkspace.branches.map((br) => (
                <option key={br.id} value={br.id}>
                  {br.name} ({br.code})
                </option>
              ))}
            </select>

            <button
              type="button"
              className="forge-btn-secondary"
              style={{ padding: '6px 12px', color: 'var(--forge-ink-muted)' }}
              onClick={() => setSearchModalOpen(true)}
            >
              <Search size={14} />
              <span>Quick Jump</span>
            </button>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <StatusBadge status="ACTIVE" label={activeWorkspace.roles.join(', ')} />

            <button
              type="button"
              className="forge-btn-secondary"
              style={{ padding: 8 }}
              onClick={toggleTheme}
              aria-label="Toggle color theme"
              title={`Switch to ${theme === 'light' ? 'dark' : 'light'} mode`}
            >
              {theme === 'light' ? <Moon size={15} /> : <Sun size={15} />}
            </button>

            <button
              type="button"
              className="forge-btn-secondary"
              style={{ padding: 8 }}
              onClick={() => setNotifOpen(true)}
              aria-label="Notification center"
            >
              <Bell size={15} />
            </button>

            <button
              type="button"
              className="forge-btn-secondary"
              style={{ padding: '7px 10px' }}
              onClick={() => setProfileOpen(true)}
              aria-label="User profile menu"
            >
              <User size={15} />
              <span>{contextData.userName.split(' ')[0]}</span>
            </button>
          </div>
        </header>

        {/* Breadcrumbs & Page Title */}
        <div style={{ padding: '18px 24px 0', display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: 'var(--forge-ink-muted)' }}>
            <span>{activeWorkspace.organization.name}</span>
            <ChevronRight size={13} />
            <span>Owner Console</span>
            <ChevronRight size={13} />
            <span style={{ color: 'var(--forge-ink)', fontWeight: 700 }}>
              {breadcrumbLabel ?? title}
            </span>
          </div>
          <h1 style={{ margin: 0, fontSize: 22, fontWeight: 800, letterSpacing: '-0.02em' }}>
            {title}
          </h1>
        </div>

        <main style={{ padding: '18px 24px 36px', flex: 1 }}>{children}</main>
      </div>

      {/* Mobile Sidebar Drawer */}
      <Drawer
        open={mobileDrawerOpen}
        title="FORGE Owner Navigation"
        onClose={() => setMobileDrawerOpen(false)}
      >
        {sidebarNav(() => setMobileDrawerOpen(false))}
      </Drawer>

      {/* Global Search Foundation Modal */}
      <Modal
        open={searchModalOpen}
        title="Global Search & Quick Navigation"
        onClose={() => setSearchModalOpen(false)}
      >
        <input
          className="forge-input"
          autoFocus
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          placeholder="Filter Owner modules or branches..."
        />
        <div style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--forge-ink-muted)' }}>
            MODULES
          </div>
          {searchResults.modules.slice(0, 6).map((m) => (
            <Link
              key={m.href}
              href={m.href}
              onClick={() => setSearchModalOpen(false)}
              className="forge-card"
              style={{
                padding: '9px 12px',
                textDecoration: 'none',
                color: 'var(--forge-ink)',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
              }}
            >
              <span style={{ fontWeight: 700, fontSize: 13 }}>{m.label}</span>
              <StatusBadge
                status={m.isLive || m.activeInPhase1 ? 'ACTIVE' : 'PLANNED'}
                label={m.isLive || m.activeInPhase1 ? 'Live' : `Phase ${m.phase}`}
              />
            </Link>
          ))}
          <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--forge-ink-muted)', marginTop: 8 }}>
            AUTHORIZED BRANCHES ({searchResults.branches.length})
          </div>
          {searchResults.branches.map((b) => (
            <button
              key={b.id}
              type="button"
              className="forge-btn-secondary"
              style={{ justifyContent: 'space-between' }}
              onClick={() => {
                setActiveBranchId(b.id);
                setSearchModalOpen(false);
                router.push('/owner/overview');
              }}
            >
              <span>
                {b.name} ({b.code})
              </span>
              <StatusBadge status={b.status} />
            </button>
          ))}
        </div>
      </Modal>

      {/* Notification Center Drawer */}
      <Drawer
        open={notifOpen}
        title="Notification Center"
        onClose={() => setNotifOpen(false)}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div className="forge-card" style={{ padding: 14 }}>
            <div style={{ fontWeight: 700, fontSize: 13 }}>Phase 1 Foundation Active</div>
            <p style={{ margin: '4px 0 0', fontSize: 12, color: 'var(--forge-ink-muted)' }}>
              PostgreSQL 16 + RBAC permissions + Audit logging active. WhatsApp & Instagram automation notifications begin in Phase 6.
            </p>
          </div>
        </div>
      </Drawer>

      {/* User Profile Drawer */}
      <Drawer
        open={profileOpen}
        title="Account & Permissions"
        onClose={() => setProfileOpen(false)}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="forge-card" style={{ padding: 14 }}>
            <div style={{ fontSize: 15, fontWeight: 800 }}>{contextData.userName}</div>
            <div style={{ fontSize: 12, color: 'var(--forge-ink-muted)', marginTop: 2 }}>
              Account Base Role: {contextData.userRole}
            </div>
            <div style={{ fontSize: 12, color: 'var(--forge-ink-muted)', marginTop: 2 }}>
              Org Roles: {activeWorkspace.roles.join(', ')}
            </div>
            <div style={{ fontSize: 12, color: 'var(--forge-ink-muted)', marginTop: 2 }}>
              Branch Scope: {activeWorkspace.hasAllBranchAccess ? 'All Branches' : `${activeWorkspace.branches.length} Selected`}
            </div>
          </div>
          <div className="forge-card" style={{ padding: 14 }}>
            <div style={{ fontSize: 12, fontWeight: 800, marginBottom: 8 }}>
              Effective Permissions ({activeWorkspace.permissions.length})
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {activeWorkspace.permissions.map((p) => (
                <span
                  key={p}
                  style={{
                    fontSize: 10,
                    fontWeight: 700,
                    padding: '3px 7px',
                    borderRadius: 6,
                    backgroundColor: 'var(--forge-surface-muted)',
                  }}
                >
                  {p}
                </span>
              ))}
            </div>
          </div>
          <button
            type="button"
            className="forge-btn-danger"
            style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}
            onClick={() => {
              logout();
              setProfileOpen(false);
              router.push('/login');
            }}
          >
            <LogOut size={15} /> Sign Out
          </button>
        </div>
      </Drawer>

      <ToastViewport toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
