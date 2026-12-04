import { Body, Controller, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { AuthenticatedUser, CurrentUser, OwnerConsoleOnly, Phase2Only } from '../../auth/decorators';
import {
  BranchScopeFrom, OrgScopeFrom, OwnerContext, OwnerResolvedContext, RequireOwnerPermissions,
} from '../rbac/owner-rbac.decorator';
import { OwnerRbacGuard } from '../rbac/owner-rbac.guard';
import { CreateStockTransferDto } from './stock-transfer.dto';
import { StockTransferService } from './stock-transfer.service';

@Phase2Only()
@OwnerConsoleOnly()
@UseGuards(OwnerRbacGuard)
@OrgScopeFrom('params', 'orgId')
@BranchScopeFrom('params', 'branchId', false)
@Controller('owner/organizations/:orgId/branches/:branchId/inventory/warehouses/:warehouseId')
export class StockTransferController {
  constructor(private readonly transfers: StockTransferService) {}

  @Post('transfers')
  @RequireOwnerPermissions('INVENTORY_WRITE')
  transfer(
    @OwnerContext() scope: OwnerResolvedContext,
    @Param('warehouseId') warehouseId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateStockTransferDto,
  ) {
    return this.transfers.transfer(scope, warehouseId, user.userId, dto);
  }

  @Get('movements')
  @RequireOwnerPermissions('INVENTORY_READ')
  list(
    @Param('orgId') organizationId: string, @Param('branchId') branchId: string,
    @Param('warehouseId') warehouseId: string, @Query('after') after?: string,
  ) {
    return this.transfers.listMovements(organizationId, branchId, warehouseId, after);
  }
}
