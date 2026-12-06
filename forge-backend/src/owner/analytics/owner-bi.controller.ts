import { Controller, Get, Header, Query, UseGuards } from '@nestjs/common';
import { OwnerConsoleOnly, Phase2Only } from '../../auth/decorators';
import {
  BranchScopeFrom,
  OrgScopeFrom,
  OwnerContext,
  OwnerResolvedContext,
  RequireOwnerPermissions,
} from '../rbac/owner-rbac.decorator';
import { OwnerRbacGuard } from '../rbac/owner-rbac.guard';
import { OwnerBiService } from './owner-bi.service';

@Phase2Only()
@OwnerConsoleOnly()
@UseGuards(OwnerRbacGuard)
@Controller('owner/organizations/:orgId/analytics')
export class OwnerBiController {
  constructor(private readonly bi: OwnerBiService) {}

  @Get('executive')
  @OrgScopeFrom('params', 'orgId')
  @BranchScopeFrom('query', 'branchId', true)
  @RequireOwnerPermissions('REPORTS_READ')
  getExecutiveReport(
    @OwnerContext() ctx: OwnerResolvedContext,
    @Query('branchId') branchId?: string,
    @Query('days') days?: string,
  ) {
    const windowDays = days ? Number(days) || 30 : 30;
    return this.bi.getExecutiveBiReport(
      ctx.organizationId,
      branchId?.trim() || undefined,
      windowDays,
    );
  }

  @Get('executive/export.csv')
  @OrgScopeFrom('params', 'orgId')
  @BranchScopeFrom('query', 'branchId', true)
  @RequireOwnerPermissions('REPORT_EXPORT')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  exportExecutiveCsv(
    @OwnerContext() ctx: OwnerResolvedContext,
    @Query('branchId') branchId?: string,
    @Query('days') days?: string,
  ) {
    const windowDays = days ? Number(days) || 30 : 30;
    return this.bi.exportBiCsv(
      ctx.organizationId,
      branchId?.trim() || undefined,
      windowDays,
    );
  }
}
