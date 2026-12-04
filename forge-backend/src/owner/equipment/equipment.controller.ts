import { Body, Controller, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { AuthenticatedUser, CurrentUser, OwnerConsoleOnly, Phase2Only } from '../../auth/decorators';
import { BranchScopeFrom, OrgScopeFrom, RequireOwnerPermissions } from '../rbac/owner-rbac.decorator';
import { OwnerRbacGuard } from '../rbac/owner-rbac.guard';
import { CapitalizeEquipmentDto, CreateEquipmentDto, DepreciateEquipmentDto, DisposeEquipmentDto, EquipmentMaintenanceDto } from './equipment.dto';
import { EquipmentService } from './equipment.service';

@Phase2Only()
@OwnerConsoleOnly()
@UseGuards(OwnerRbacGuard)
@OrgScopeFrom('params', 'orgId')
@BranchScopeFrom('params', 'branchId', false)
@Controller('owner/organizations/:orgId/branches/:branchId/equipment')
export class EquipmentController {
  constructor(private readonly equipment: EquipmentService) {}

  @Get()
  @RequireOwnerPermissions('EQUIPMENT_READ')
  list(@Param('orgId') organizationId: string, @Param('branchId') branchId: string, @Query('after') after?: string) {
    return this.equipment.list({ organizationId, branchId }, after);
  }

  @Post()
  @RequireOwnerPermissions('EQUIPMENT_WRITE')
  register(
    @Param('orgId') organizationId: string, @Param('branchId') branchId: string,
    @CurrentUser() user: AuthenticatedUser, @Body() dto: CreateEquipmentDto,
  ) {
    return this.equipment.register({ organizationId, branchId }, user.userId, dto);
  }

  @Get(':id/maintenance')
  @RequireOwnerPermissions('EQUIPMENT_READ')
  listMaintenance(
    @Param('orgId') organizationId: string, @Param('branchId') branchId: string,
    @Param('id') id: string, @Query('after') after?: string,
  ) {
    return this.equipment.listMaintenance({ organizationId, branchId }, id, after);
  }

  @Post(':id/maintenance')
  @RequireOwnerPermissions('EQUIPMENT_WRITE')
  maintain(
    @Param('orgId') organizationId: string, @Param('branchId') branchId: string, @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser, @Body() dto: EquipmentMaintenanceDto,
  ) {
    return this.equipment.recordMaintenance({ organizationId, branchId }, id, user.userId, dto);
  }

  @Get(':id/financials')
  @RequireOwnerPermissions('EQUIPMENT_FINANCE')
  financials(@Param('orgId') organizationId: string, @Param('branchId') branchId: string, @Param('id') id: string) {
    return this.equipment.financials({ organizationId, branchId }, id);
  }

  @Post(':id/capitalization')
  @RequireOwnerPermissions('EQUIPMENT_FINANCE')
  capitalize(
    @Param('orgId') organizationId: string, @Param('branchId') branchId: string, @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser, @Body() dto: CapitalizeEquipmentDto,
  ) {
    return this.equipment.post({ organizationId, branchId }, id, user.userId, { kind: 'CAPITALIZATION', dto });
  }

  @Post(':id/depreciation')
  @RequireOwnerPermissions('EQUIPMENT_FINANCE')
  depreciate(
    @Param('orgId') organizationId: string, @Param('branchId') branchId: string, @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser, @Body() dto: DepreciateEquipmentDto,
  ) {
    return this.equipment.post({ organizationId, branchId }, id, user.userId, { kind: 'DEPRECIATION', dto });
  }

  @Post(':id/disposal')
  @RequireOwnerPermissions('EQUIPMENT_FINANCE')
  dispose(
    @Param('orgId') organizationId: string, @Param('branchId') branchId: string, @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser, @Body() dto: DisposeEquipmentDto,
  ) {
    return this.equipment.post({ organizationId, branchId }, id, user.userId, { kind: 'DISPOSAL', dto });
  }
}
