import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import {
  OwnerConsoleOnly,
  Phase2Only,
} from '../../auth/decorators';
import {
  BranchScopeFrom,
  OrgScopeFrom,
  OwnerContext,
  OwnerResolvedContext,
  RequireOwnerPermissions,
} from '../rbac/owner-rbac.decorator';
import { OwnerRbacGuard } from '../rbac/owner-rbac.guard';
import { OwnerAuditService } from './owner-audit.service';

@Phase2Only()
@OwnerConsoleOnly()
@UseGuards(OwnerRbacGuard)
@Controller('owner/organizations/:orgId/audit-logs')
export class OwnerAuditController {
  constructor(private readonly audit: OwnerAuditService) {}

  @Get()
  @OrgScopeFrom('params', 'orgId')
  @BranchScopeFrom('query', 'branchId', true)
  @RequireOwnerPermissions('AUDIT_READ')
  async list(
    @OwnerContext() ctx: OwnerResolvedContext,
    @Query('branchId') branchId?: string,
    @Query('action') action?: string,
    @Query('limit') limitRaw?: string,
  ) {
    const limit = limitRaw ? Number(limitRaw) : 50;
    const logs = await this.audit.listLogs({
      organizationId: ctx.organizationId,
      branchId: branchId?.trim() || undefined,
      allowedBranchIds: ctx.hasAllBranchAccess ? null : ctx.allowedBranchIds,
      action: action?.trim() || undefined,
      limit: Number.isFinite(limit) ? limit : 50,
    });
    return {
      organizationId: ctx.organizationId,
      items: logs,
    };
  }
}
