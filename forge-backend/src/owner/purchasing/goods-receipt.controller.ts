import { Body, Controller, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { AuthenticatedUser, CurrentUser, OwnerConsoleOnly, Phase2Only } from '../../auth/decorators';
import { BranchScopeFrom, OrgScopeFrom, RequireOwnerPermissions } from '../rbac/owner-rbac.decorator';
import { OwnerRbacGuard } from '../rbac/owner-rbac.guard';
import { CreateGoodsReceiptDto } from './goods-receipt.dto';
import { GoodsReceiptService } from './goods-receipt.service';

@Phase2Only()
@OwnerConsoleOnly()
@UseGuards(OwnerRbacGuard)
@OrgScopeFrom('params', 'orgId')
@BranchScopeFrom('params', 'branchId', false)
@Controller('owner/organizations/:orgId/branches/:branchId')
export class GoodsReceiptController {
  constructor(private readonly receipts: GoodsReceiptService) {}

  @Post('purchasing/orders/:orderId/receipts')
  @RequireOwnerPermissions('PURCHASING_WRITE', 'INVENTORY_WRITE')
  receive(
    @Param('orgId') organizationId: string,
    @Param('branchId') branchId: string,
    @Param('orderId') orderId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: CreateGoodsReceiptDto,
  ) {
    return this.receipts.receive({ organizationId, branchId }, orderId, user.userId, body);
  }

  @Get('purchasing/orders/:orderId/receipts')
  @RequireOwnerPermissions('PURCHASING_READ')
  list(@Param('orgId') organizationId: string, @Param('branchId') branchId: string, @Param('orderId') orderId: string) {
    return this.receipts.list({ organizationId, branchId }, orderId);
  }

  @Get('inventory/warehouses/:warehouseId/stock')
  @RequireOwnerPermissions('INVENTORY_READ')
  stock(
    @Param('orgId') organizationId: string,
    @Param('branchId') branchId: string,
    @Param('warehouseId') warehouseId: string,
    @Query('after') after?: string,
  ) {
    return this.receipts.stock({ organizationId, branchId }, warehouseId, after);
  }
}
