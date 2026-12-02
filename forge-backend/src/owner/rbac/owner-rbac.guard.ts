import {
  BadRequestException,
  CanActivate,
  ExecutionContext,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthenticatedUser } from '../../auth/decorators';
import { OwnerAccessService } from './owner-access.service';
import {
  BRANCH_ID_SOURCE_KEY,
  ORG_ID_SOURCE_KEY,
  OwnerResolvedContext,
  REQUIRED_OWNER_PERMISSIONS_KEY,
  ScopeSourceMeta,
} from './owner-rbac.decorator';
import { OwnerPermission } from './permissions';

@Injectable()
export class OwnerRbacGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly accessService: OwnerAccessService,
  ) {}

  private extractField(
    req: {
      params?: Record<string, string>;
      query?: Record<string, unknown>;
      body?: Record<string, unknown>;
    },
    source?: ScopeSourceMeta,
  ): string | undefined {
    if (!source) return undefined;
    const bag = req[source.location];
    if (!bag) return undefined;
    const raw = bag[source.key];
    return typeof raw === 'string' && raw.trim().length > 0
      ? raw.trim()
      : undefined;
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const requiredPerms =
      this.reflector.getAllAndOverride<OwnerPermission[]>(
        REQUIRED_OWNER_PERMISSIONS_KEY,
        [context.getHandler(), context.getClass()],
      ) ?? [];

    const orgSource = this.reflector.getAllAndOverride<ScopeSourceMeta>(
      ORG_ID_SOURCE_KEY,
      [context.getHandler(), context.getClass()],
    );
    const branchSource = this.reflector.getAllAndOverride<ScopeSourceMeta>(
      BRANCH_ID_SOURCE_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (!orgSource && requiredPerms.length === 0) {
      return true;
    }

    const req = context.switchToHttp().getRequest<{
      user?: AuthenticatedUser;
      params?: Record<string, string>;
      query?: Record<string, unknown>;
      body?: Record<string, unknown>;
      ip?: string;
      method?: string;
      route?: { path?: string };
      ownerContext?: OwnerResolvedContext;
    }>();

    const user = req.user;
    if (!user) return false;

    const orgId =
      this.extractField(req, orgSource) ?? req.params?.orgId?.trim();
    if (!orgId) {
      throw new BadRequestException('Organization identifier is required.');
    }

    const branchId =
      this.extractField(req, branchSource) ??
      req.params?.branchId?.trim() ??
      (typeof req.query?.branchId === 'string'
        ? req.query.branchId.trim() || undefined
        : undefined);

    if (branchSource && !branchSource.optional && !branchId) {
      throw new BadRequestException('Branch identifier is required.');
    }

    const resolved = await this.accessService.resolveAccess({
      userId: user.userId,
      organizationId: orgId,
      branchId,
      requiredPermissions: requiredPerms,
      actionLabel: `${req.method || 'GET'} ${req.route?.path || 'owner'}`,
      resourceType: 'OWNER_API',
      resourceId: branchId ?? orgId,
      ipAddress: req.ip,
    });

    req.ownerContext = resolved;
    return true;
  }
}
