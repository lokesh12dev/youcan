import { Body, Controller, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { AuthenticatedUser, CurrentUser, OwnerConsoleOnly, Phase2Only } from '../../auth/decorators';
import { BranchScopeFrom, OrgScopeFrom, RequireOwnerPermissions } from '../rbac/owner-rbac.decorator';
import { OwnerRbacGuard } from '../rbac/owner-rbac.guard';
import { CreateRetailSaleDto } from './retail-sale.dto';
import { RetailSaleService } from './retail-sale.service';

@Phase2Only()
@OwnerConsoleOnly()
@UseGuards(OwnerRbacGuard)
@OrgScopeFrom('params', 'orgId')
@BranchScopeFrom('params', 'branchId', false)
@Controller('owner/organizations/:orgId/branches/:branchId/inventory/warehouses/:warehouseId/retail-sales')
export class RetailSaleController {
  constructor(private readonly sales: RetailSaleService) {}

  @Post()
  @RequireOwnerPermissions('RETAIL_SALE_POST')
  post(
    @Param('orgId') organizationId: string, @Param('branchId') branchId: string, @Param('warehouseId') warehouseId: string,
    @CurrentUser() user: AuthenticatedUser, @Body() dto: CreateRetailSaleDto,
  ) {
    return this.sales.post({ organizationId, branchId, warehouseId }, user.userId, dto);
  }

  @Get()
  @RequireOwnerPermissions('RETAIL_SALE_POST')
  list(
    @Param('orgId') organizationId: string, @Param('branchId') branchId: string,
    @Param('warehouseId') warehouseId: string, @Query('after') after?: string,
  ) {
    return this.sales.list({ organizationId, branchId, warehouseId }, after);
  }
}
