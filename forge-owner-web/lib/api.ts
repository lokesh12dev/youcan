export class ApiClientError extends Error {
  constructor(
    public readonly statusCode: number,
    message: string,
    public readonly payload?: Record<string, unknown> | null,
  ) {
    super(message);
    this.name = 'ApiClientError';
  }
}

export interface LegalEntityDto {
  id: string;
  organizationId: string;
  legalName: string;
  billingAddress: string | null;
  stateCode: string | null;
  pan: string | null;
  gstin: string | null;
  taxRegistered: boolean;
  defaultTaxMode: 'NONE' | 'EXCLUSIVE' | 'INCLUSIVE';
  defaultTaxRateBps: number;
  isDefault: boolean;
}

export interface BranchDto {
  id: string;
  organizationId: string;
  legalEntityId: string;
  directoryGymId?: string | null;
  code: string;
  name: string;
  address: string | null;
  locality: string | null;
  city: string | null;
  stateCode: string | null;
  pinCode: string | null;
  phone: string | null;
  timezone: string;
  status: 'ACTIVE' | 'SETUP' | 'INACTIVE';
  maxCapacity: number | null;
}

export interface OrganizationDto {
  id: string;
  name: string;
  slug: string;
  legalBusinessName: string | null;
  businessAddress: string | null;
  brandTagline: string | null;
  primaryAccentHex: string;
  baseCurrency: string;
  currencyExponent: number;
  timezone: string;
  fiscalYearStartMonth: number;
  taxRegistrationNumber: string | null;
}

export interface OwnerWorkspaceDto {
  organization: OrganizationDto;
  roles: string[];
  permissions: string[];
  hasAllBranchAccess: boolean;
  legalEntities: LegalEntityDto[];
  branches: BranchDto[];
}

export interface OwnerContextResponse {
  userId: string;
  userName: string;
  userRole: string;
  hasOwnerAccess: boolean;
  workspaces: OwnerWorkspaceDto[];
}

export interface OverviewMetricSlotDto {
  key: string;
  label: string;
  category: 'FINANCE' | 'MEMBERS' | 'CRM' | 'OPERATIONS' | 'HRMS';
  status: 'LIVE' | 'UNCONFIGURED';
  scheduledPhase: number;
  value: number | string | null;
  currency?: string;
  note: string;
}

export interface OwnerOverviewResponse {
  phase: number;
  organization: OrganizationDto;
  branchScope: string;
  actorRoles: string[];
  liveFoundationMetrics: {
    activeBranchesCount: number;
    totalVisibleBranchesCount: number;
    legalEntitiesCount: number;
    staffRolesAssignedCount: number;
    auditEventsCount: number;
    directoryGymsBenchmarkCount: number;
  };
  branches: Array<{
    id: string;
    code: string;
    name: string;
    city: string | null;
    locality: string | null;
    status: string;
    maxCapacity: number | null;
  }>;
  kpiSlots: OverviewMetricSlotDto[];
  todaysActions: Array<{
    id: string;
    title: string;
    detail: string;
    severity: 'INFO' | 'ACTION';
    targetRoute: string;
  }>;
  dateRange?: { from: string; to: string };
  charts?: {
    cashflowBars: Array<{ label: string; inflows: number; outflows: number }>;
    leadFunnel: Array<{ stage: string; count: number }>;
    branchBreakdown: Array<{
      branchId: string;
      code: string;
      name: string;
      activeContracts: number;
      capacity: number;
    }>;
  };
}

export interface OrgMembershipDto {
  id: string;
  organizationId: string;
  userId: string;
  role: string;
  scopeMode: 'ALL_BRANCHES' | 'SELECTED_BRANCHES';
  isActive: boolean;
  createdAt: string;
  user: {
    id: string;
    name: string;
    email: string | null;
    role: string;
  };
  branchScopes: Array<{
    branchId: string;
    branch: { id: string; code: string; name: string };
  }>;
}

export interface MessagingChannelDto {
  id: string;
  organizationId: string;
  branchId: string;
  channelType: 'WHATSAPP_OPENWA' | 'INSTAGRAM_META';
  providerMode: 'MOCK' | 'OPENWA' | 'META_GRAPH';
  engine: 'WWJS' | 'BAILEYS' | 'MOCK';
  liveEnabled: boolean;
  messagingPaused: boolean;
  consentRequired: boolean;
  enforceOptOut: boolean;
  quietHoursStart: string;
  quietHoursEnd: string;
  sessionAlias: string | null;
  status: string;
  notes: string | null;
  branch?: { id: string; code: string; name: string };
}

export interface AuditLogDto {
  id: string;
  organizationId: string | null;
  branchId: string | null;
  actorUserId: string;
  action: string;
  resourceType: string;
  resourceId: string | null;
  outcome: 'ALLOWED' | 'DENIED';
  reason: string | null;
  metadataJson: string | null;
  createdAt: string;
  actor: { id: string; name: string; email: string | null; role: string };
  branch: { id: string; code: string; name: string } | null;
}

/**
 * All requests go cleanly through same-origin Next.js BFF Route Handlers (/api/auth/* & /api/proxy/*)
 * backed by an HttpOnly SameSite=Lax cookie so JWTs never touch browser JavaScript or localStorage.
 */
export async function bffRequest<T>(
  path: string,
  options: {
    method?: string;
    body?: unknown;
    directPath?: boolean;
  } = {},
): Promise<T> {
  const normalized = path.replace(/^\/+/, '');
  const target = options.directPath ? `/${normalized}` : `/api/proxy/${normalized}`;
  const res = await fetch(target, {
    method: options.method ?? 'GET',
    credentials: 'same-origin',
    headers: {
      'X-Forge-CSRF': '1',
      ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    cache: 'no-store',
  });

  const text = await res.text();
  let parsed: Record<string, unknown> | null = null;
  try {
    parsed = text ? (JSON.parse(text) as Record<string, unknown>) : null;
  } catch {
    parsed = null;
  }

  if (!res.ok) {
    const rawMsg = parsed?.message;
    const msg = Array.isArray(rawMsg)
      ? String(rawMsg[0])
      : typeof rawMsg === 'string'
        ? rawMsg
        : `Request failed with HTTP ${res.status}`;
    throw new ApiClientError(res.status, msg, parsed);
  }

  return parsed as T;
}

export async function downloadBffFile(path: string, fallbackName: string) {
  const normalized = path.replace(/^\/+/, '');
  const res = await fetch(`/api/proxy/${normalized}`, {
    method: 'GET',
    credentials: 'same-origin',
    cache: 'no-store',
  });
  if (!res.ok) {
    const text = await res.text();
    let msg = `Download failed (${res.status})`;
    try {
      const p = JSON.parse(text) as { message?: string };
      if (p?.message) msg = p.message;
    } catch {
      // ignore
    }
    throw new ApiClientError(res.status, msg);
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fallbackName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

export const ownerApi = {
  login(identifier: string, password: string) {
    return bffRequest<{
      authenticated: boolean;
      user: { id: string; name: string; role: string; email: string | null } | null;
    }>('/api/auth/login', {
      method: 'POST',
      body: { identifier, password },
      directPath: true,
    });
  },
  logout() {
    return bffRequest<{ authenticated: boolean }>('/api/auth/logout', {
      method: 'POST',
      directPath: true,
    });
  },
  getContext() {
    return bffRequest<OwnerContextResponse>('/api/auth/session', {
      directPath: true,
    });
  },
  getOverview(orgId: string, branchId?: string, from?: string, to?: string) {
    const params = new URLSearchParams();
    if (branchId) params.set('branchId', branchId);
    if (from) params.set('from', from);
    if (to) params.set('to', to);
    const qs = params.toString() ? `?${params.toString()}` : '';
    return bffRequest<OwnerOverviewResponse>(`/owner/organizations/${orgId}/overview${qs}`);
  },
  getRbacMatrix() {
    return bffRequest<{ roles: Array<{ role: string; permissions: string[] }> }>(
      '/owner/rbac/matrix',
    );
  },
  createOrganization(body: Record<string, unknown>) {
    return bffRequest('/owner/organizations', { method: 'POST', body });
  },
  updateOrganization(orgId: string, body: Record<string, unknown>) {
    return bffRequest<OrganizationDto>(`/owner/organizations/${orgId}`, {
      method: 'PATCH',
      body,
    });
  },
  createLegalEntity(orgId: string, body: Record<string, unknown>) {
    return bffRequest<LegalEntityDto>(`/owner/organizations/${orgId}/legal-entities`, {
      method: 'POST',
      body,
    });
  },
  createBranch(orgId: string, body: Record<string, unknown>) {
    return bffRequest<BranchDto>(`/owner/organizations/${orgId}/branches`, {
      method: 'POST',
      body,
    });
  },
  updateBranch(orgId: string, branchId: string, body: Record<string, unknown>) {
    return bffRequest<BranchDto>(`/owner/organizations/${orgId}/branches/${branchId}`, {
      method: 'PATCH',
      body,
    });
  },
  listMemberships(orgId: string) {
    return bffRequest<OrgMembershipDto[]>(`/owner/organizations/${orgId}/memberships`);
  },
  assignMembership(orgId: string, body: Record<string, unknown>) {
    return bffRequest<OrgMembershipDto>(`/owner/organizations/${orgId}/memberships`, {
      method: 'POST',
      body,
    });
  },
  revokeMembership(orgId: string, membershipId: string) {
    return bffRequest(`/owner/organizations/${orgId}/memberships/${membershipId}`, {
      method: 'DELETE',
    });
  },
  listChannels(orgId: string) {
    return bffRequest<{
      runtimeFlags: { openWaLiveEnabled: boolean; instagramLiveEnabled: boolean };
      capabilityAbstractions: Record<string, Record<string, unknown>>;
      channels: MessagingChannelDto[];
    }>(`/owner/organizations/${orgId}/messaging/channels`);
  },
  updateChannel(
    orgId: string,
    branchId: string,
    channelType: string,
    body: Record<string, unknown>,
  ) {
    return bffRequest<MessagingChannelDto>(
      `/owner/organizations/${orgId}/messaging/channels/${branchId}/${channelType}`,
      { method: 'PATCH', body },
    );
  },
  runMockProbe(
    orgId: string,
    body: {
      branchId: string;
      channelType: string;
      simulateOptOut?: boolean;
      simulateMissingConsent?: boolean;
    },
  ) {
    return bffRequest<{
      provider: string;
      liveDispatchActive: boolean;
      result: { accepted: boolean; deliveryState: string; detail: string; externalMessageId?: string };
    }>(`/owner/organizations/${orgId}/messaging/mock-probe`, {
      method: 'POST',
      body,
    });
  },
  listAuditLogs(orgId: string, branchId?: string) {
    const qs = branchId ? `?branchId=${encodeURIComponent(branchId)}&limit=50` : '?limit=50';
    return bffRequest<{ items: AuditLogDto[] }>(
      `/owner/organizations/${orgId}/audit-logs${qs}`,
    );
  },
};
