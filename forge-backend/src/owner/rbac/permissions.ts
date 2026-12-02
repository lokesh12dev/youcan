import { OrgRoleKey } from '@prisma/client';

export const OWNER_PERMISSIONS = [
  'ORG_READ',
  'ORG_UPDATE',
  'BRANCH_CREATE',
  'BRANCH_READ',
  'BRANCH_UPDATE',
  'ROLE_ASSIGN',
  'ROLE_REVOKE',
  'AUDIT_READ',
  'DASHBOARD_READ',
  'ACCOUNTING_READ',
  'ACCOUNTING_WRITE',
  'TRANSACTIONS_READ',
  'MEMBERS_READ',
  'BILLING_READ',
  'BILLING_WRITE',
  'CRM_READ',
  'CRM_WRITE',
  'INBOX_READ',
  'INBOX_WRITE',
  'AUTOMATION_READ',
  'AUTOMATION_WRITE',
  'PURCHASING_READ',
  'PURCHASING_WRITE',
  'INVENTORY_READ',
  'INVENTORY_WRITE',
  'EQUIPMENT_READ',
  'EQUIPMENT_WRITE',
  'HR_READ',
  'HR_WRITE',
  'PAYROLL_APPROVE',
  'REPORTS_READ',
  'CHANNEL_CONFIG_READ',
  'CHANNEL_CONFIG_WRITE',
  'SETTINGS_READ',
  'SETTINGS_WRITE',
] as const;

export type OwnerPermission = (typeof OWNER_PERMISSIONS)[number];

export const ALL_ORG_ROLES: OrgRoleKey[] = [
  OrgRoleKey.OWNER,
  OrgRoleKey.BRANCH_MANAGER,
  OrgRoleKey.ACCOUNTANT,
  OrgRoleKey.SALES_RECEPTION,
  OrgRoleKey.TRAINER,
  OrgRoleKey.INVENTORY_MANAGER,
  OrgRoleKey.HR_MANAGER,
  OrgRoleKey.AUDITOR,
  OrgRoleKey.MEMBER,
];

/**
 * Canonical 9-role server-enforced permission matrix.
 * Privacy rule: NO Owner OS permission grants access to member workout, food,
 * camera form sessions, or private /space trainer coaching conversations.
 */
export const ROLE_PERMISSION_MATRIX: Record<OrgRoleKey, readonly OwnerPermission[]> = {
  OWNER: [...OWNER_PERMISSIONS],
  BRANCH_MANAGER: [
    'ORG_READ',
    'BRANCH_READ',
    'BRANCH_UPDATE',
    'AUDIT_READ',
    'DASHBOARD_READ',
    'REPORTS_READ',
    'MEMBERS_READ',
    'BILLING_READ',
    'BILLING_WRITE',
    'CRM_READ',
    'CRM_WRITE',
    'INBOX_READ',
    'INBOX_WRITE',
    'AUTOMATION_READ',
    'PURCHASING_READ',
    'INVENTORY_READ',
    'EQUIPMENT_READ',
    'EQUIPMENT_WRITE',
    'HR_READ',
    'CHANNEL_CONFIG_READ',
    'SETTINGS_READ',
  ],
  ACCOUNTANT: [
    'ORG_READ',
    'BRANCH_READ',
    'AUDIT_READ',
    'DASHBOARD_READ',
    'ACCOUNTING_READ',
    'ACCOUNTING_WRITE',
    'TRANSACTIONS_READ',
    'BILLING_READ',
    'PURCHASING_READ',
    'INVENTORY_READ',
    'HR_READ',
    'REPORTS_READ',
    'SETTINGS_READ',
  ],
  SALES_RECEPTION: [
    'ORG_READ',
    'BRANCH_READ',
    'DASHBOARD_READ',
    'MEMBERS_READ',
    'BILLING_READ',
    'BILLING_WRITE',
    'CRM_READ',
    'CRM_WRITE',
    'INBOX_READ',
    'INBOX_WRITE',
    'INVENTORY_READ',
  ],
  TRAINER: [
    // Explicitly excluded from accounting, billing, role assignment, audit logs, and CRM leads.
    'ORG_READ',
    'BRANCH_READ',
  ],
  INVENTORY_MANAGER: [
    'ORG_READ',
    'BRANCH_READ',
    'AUDIT_READ',
    'PURCHASING_READ',
    'PURCHASING_WRITE',
    'INVENTORY_READ',
    'INVENTORY_WRITE',
    'EQUIPMENT_READ',
    'EQUIPMENT_WRITE',
  ],
  HR_MANAGER: [
    'ORG_READ',
    'BRANCH_READ',
    'AUDIT_READ',
    'HR_READ',
    'HR_WRITE',
    'REPORTS_READ',
  ],
  AUDITOR: [
    'ORG_READ',
    'BRANCH_READ',
    'AUDIT_READ',
    'DASHBOARD_READ',
    'ACCOUNTING_READ',
    'TRANSACTIONS_READ',
    'BILLING_READ',
    'PURCHASING_READ',
    'INVENTORY_READ',
    'EQUIPMENT_READ',
    'HR_READ',
    'REPORTS_READ',
    'SETTINGS_READ',
  ],
  MEMBER: [],
};

export function evaluateEffectivePermissions(roles: Iterable<OrgRoleKey>): OwnerPermission[] {
  const perms = new Set<OwnerPermission>();
  for (const role of roles) {
    const list = ROLE_PERMISSION_MATRIX[role] ?? [];
    for (const p of list) {
      perms.add(p);
    }
  }
  return Array.from(perms);
}
