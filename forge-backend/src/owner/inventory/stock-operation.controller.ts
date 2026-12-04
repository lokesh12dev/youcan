import { Body, Controller, Param, Post, UseGuards } from '@nestjs/common';
import { AuthenticatedUser, CurrentUser, OwnerConsoleOnly, Phase2Only } from '../../auth/decorators';
import { BranchScopeFrom, OrgScopeFrom, RequireOwnerPermissions } from '../rbac/owner-rbac.decorator';
import { OwnerRbacGuard } from '../rbac/owner-rbac.guard';
import { StockCountDto, StockIssueDto } from './stock-operation.dto';
import { StockOperationService } from './stock-operation.service';

@Phase2Only()
@OwnerConsoleOnly()
@UseGuards(OwnerRbacGuard)
@OrgScopeFrom('params', 'orgId')
@BranchScopeFrom('params', 'branchId', false)
@Controller('owner/organizations/:orgId/branches/:branchId/inventory/warehouses/:warehouseId')
export class StockOperationController {
  constructor(private readonly operations: StockOperationService) {}

  @Post('issues')
  @RequireOwnerPermissions('INVENTORY_WRITE')
  issue(
    @Param('orgId') organizationId: string, @Param('branchId') branchId: string, @Param('warehouseId') warehouseId: string,
    @CurrentUser() user: AuthenticatedUser, @Body() dto: StockIssueDto,
  ) {
    return this.operations.post({ organizationId, branchId, warehouseId }, user.userId, { kind: 'ISSUE', dto });
  }

  @Post('counts')
  @RequireOwnerPermissions('INVENTORY_RECONCILE')
  count(
    @Param('orgId') organizationId: string, @Param('branchId') branchId: string, @Param('warehouseId') warehouseId: string,
    @CurrentUser() user: AuthenticatedUser, @Body() dto: StockCountDto,
  ) {
    return this.operations.post({ organizationId, branchId, warehouseId }, user.userId, { kind: 'COUNT', dto });
  }
}
