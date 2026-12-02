import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import { OrgRoleKey } from '@prisma/client';
import { OwnerPermission } from './permissions';

export const REQUIRED_OWNER_PERMISSIONS_KEY = 'requiredOwnerPermissions';
export const ORG_ID_SOURCE_KEY = 'ownerOrgIdSource';
export const BRANCH_ID_SOURCE_KEY = 'ownerBranchIdSource';

export interface ScopeSourceMeta {
  location: 'params' | 'query' | 'body';
  key: string;
  optional?: boolean;
}

export interface OwnerResolvedContext {
  organizationId: string;
  branchId?: string;
  roles: OrgRoleKey[];
  permissions: OwnerPermission[];
  hasAllBranchAccess: boolean;
  allowedBranchIds: string[];
}

export const RequireOwnerPermissions = (...permissions: OwnerPermission[]) =>
  SetMetadata(REQUIRED_OWNER_PERMISSIONS_KEY, permissions);

export const OrgScopeFrom = (
  location: 'params' | 'query' | 'body',
  key = 'orgId',
) => SetMetadata(ORG_ID_SOURCE_KEY, { location, key } satisfies ScopeSourceMeta);

export const BranchScopeFrom = (
  location: 'params' | 'query' | 'body',
  key = 'branchId',
  optional = true,
) =>
  SetMetadata(BRANCH_ID_SOURCE_KEY, {
    location,
    key,
    optional,
  } satisfies ScopeSourceMeta);

export const OwnerContext = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): OwnerResolvedContext => {
    const req = ctx
      .switchToHttp()
      .getRequest<{ ownerContext: OwnerResolvedContext }>();
    return req.ownerContext;
  },
);
