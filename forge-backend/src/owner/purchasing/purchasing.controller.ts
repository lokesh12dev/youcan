import { Body, Controller, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { AuthenticatedUser, CurrentUser, OwnerConsoleOnly, Phase2Only } from '../../auth/decorators';
import { BranchScopeFrom, OrgScopeFrom, RequireOwnerPermissions } from '../rbac/owner-rbac.decorator';
import { OwnerRbacGuard } from '../rbac/owner-rbac.guard';
import { CreatePurchaseRequestDto, DecidePurchaseDto, IssuePurchaseOrderDto, PurchaseListQuery } from './purchasing.dto';
import { PurchasingService } from './purchasing.service';

@Phase2Only()
@OwnerConsoleOnly()
@UseGuards(OwnerRbacGuard)
@OrgScopeFrom('params', 'orgId')
@BranchScopeFrom('params', 'branchId', false)
@Controller('owner/organizations/:orgId/branches/:branchId/purchasing/requests')
export class PurchasingController {
  constructor(private readonly purchasing: PurchasingService) {}

  @Get()
  @RequireOwnerPermissions('PURCHASING_READ')
  list(@Param('orgId') organizationId: string, @Param('branchId') branchId: string, @Query() query: PurchaseListQuery) {
    return this.purchasing.list({ organizationId, branchId }, query);
  }

  @Get(':id')
  @RequireOwnerPermissions('PURCHASING_READ')
  get(@Param('orgId') organizationId: string, @Param('branchId') branchId: string, @Param('id') id: string) {
    return this.purchasing.get({ organizationId, branchId }, id);
  }

  @Post()
  @RequireOwnerPermissions('PURCHASING_WRITE')
  submit(
    @Param('orgId') organizationId: string,
    @Param('branchId') branchId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: CreatePurchaseRequestDto,
  ) {
    return this.purchasing.submit({ organizationId, branchId }, user.userId, body);
  }

  @Post(':id/decision')
  @RequireOwnerPermissions('PURCHASING_APPROVE')
  decide(
    @Param('orgId') organizationId: string,
    @Param('branchId') branchId: string,
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: DecidePurchaseDto,
  ) {
    return this.purchasing.decide({ organizationId, branchId }, user.userId, id, body);
  }

  @Post(':id/order')
  @RequireOwnerPermissions('PURCHASING_WRITE')
  issue(
    @Param('orgId') organizationId: string,
    @Param('branchId') branchId: string,
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: IssuePurchaseOrderDto,
  ) {
    return this.purchasing.issue({ organizationId, branchId }, user.userId, id, body);
  }
}
