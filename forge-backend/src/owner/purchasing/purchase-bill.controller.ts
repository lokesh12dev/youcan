import { Body, Controller, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { AuthenticatedUser, CurrentUser, OwnerConsoleOnly, Phase2Only } from '../../auth/decorators';
import { BranchScopeFrom, OrgScopeFrom, RequireOwnerPermissions } from '../rbac/owner-rbac.decorator';
import { OwnerRbacGuard } from '../rbac/owner-rbac.guard';
import { CreatePurchaseBillDto } from './purchase-bill.dto';
import { PurchaseBillService } from './purchase-bill.service';

@Phase2Only()
@OwnerConsoleOnly()
@UseGuards(OwnerRbacGuard)
@OrgScopeFrom('params', 'orgId')
@BranchScopeFrom('params', 'branchId', false)
@Controller('owner/organizations/:orgId/branches/:branchId/purchasing/orders/:orderId/bills')
export class PurchaseBillController {
  constructor(private readonly bills: PurchaseBillService) {}

  @Post()
  @RequireOwnerPermissions('PURCHASING_BILL_POST')
  post(
    @Param('orgId') organizationId: string,
    @Param('branchId') branchId: string,
    @Param('orderId') orderId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: CreatePurchaseBillDto,
  ) {
    return this.bills.post({ organizationId, branchId }, orderId, user.userId, body);
  }

  @Get()
  @RequireOwnerPermissions('PURCHASING_READ', 'DEBT_READ')
  list(
    @Param('orgId') organizationId: string, @Param('branchId') branchId: string,
    @Param('orderId') orderId: string, @Query('after') after?: string,
  ) {
    return this.bills.list({ organizationId, branchId }, orderId, after);
  }
}
