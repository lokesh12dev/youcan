import { Body, Controller, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { AuthenticatedUser, CurrentUser, OwnerConsoleOnly, Phase2Only } from '../../auth/decorators';
import { BranchScopeFrom, OrgScopeFrom, RequireOwnerPermissions } from '../rbac/owner-rbac.decorator';
import { OwnerRbacGuard } from '../rbac/owner-rbac.guard';
import { PurchaseReturnDto } from './purchase-return.dto';
import { PurchaseReturnService } from './purchase-return.service';

@Phase2Only()
@OwnerConsoleOnly()
@UseGuards(OwnerRbacGuard)
@OrgScopeFrom('params', 'orgId')
@BranchScopeFrom('params', 'branchId', false)
@Controller('owner/organizations/:orgId/branches/:branchId/purchasing/receipts/:receiptId/returns')
export class PurchaseReturnController {
  constructor(private readonly returns: PurchaseReturnService) {}

  @Post()
  @RequireOwnerPermissions('PURCHASING_WRITE', 'INVENTORY_WRITE')
  post(
    @Param('orgId') organizationId: string, @Param('branchId') branchId: string, @Param('receiptId') receiptId: string,
    @CurrentUser() user: AuthenticatedUser, @Body() dto: PurchaseReturnDto,
  ) {
    return this.returns.post({ organizationId, branchId, receiptId }, user.userId, dto);
  }

  @Get()
  @RequireOwnerPermissions('PURCHASING_READ')
  list(
    @Param('orgId') organizationId: string, @Param('branchId') branchId: string, @Param('receiptId') receiptId: string,
    @Query('after') after?: string,
  ) {
    return this.returns.list({ organizationId, branchId, receiptId }, after);
  }
}
