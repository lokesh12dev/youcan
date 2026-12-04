import { Body, Controller, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { AuthenticatedUser, CurrentUser, OwnerConsoleOnly, Phase2Only } from '../../auth/decorators';
import { BranchScopeFrom, OrgScopeFrom, RequireOwnerPermissions } from '../rbac/owner-rbac.decorator';
import { OwnerRbacGuard } from '../rbac/owner-rbac.guard';
import { CreateEmployeeDto, EmployeeShiftDto, StaffAttendanceDto } from './hr.dto';
import { HrService } from './hr.service';

@Phase2Only()
@OwnerConsoleOnly()
@UseGuards(OwnerRbacGuard)
@OrgScopeFrom('params', 'orgId')
@BranchScopeFrom('params', 'branchId', false)
@Controller('owner/organizations/:orgId/branches/:branchId/hr/employees')
export class HrController {
  constructor(private readonly hr: HrService) {}

  @Get()
  @RequireOwnerPermissions('HR_READ')
  employees(@Param('orgId') organizationId: string, @Param('branchId') branchId: string, @Query('after') after?: string) {
    return this.hr.employees({ organizationId, branchId }, after);
  }

  @Post()
  @RequireOwnerPermissions('HR_WRITE')
  create(
    @Param('orgId') organizationId: string, @Param('branchId') branchId: string,
    @CurrentUser() user: AuthenticatedUser, @Body() dto: CreateEmployeeDto,
  ) {
    return this.hr.create({ organizationId, branchId }, user.userId, dto);
  }

  @Get(':id/shifts')
  @RequireOwnerPermissions('HR_READ')
  shifts(
    @Param('orgId') organizationId: string, @Param('branchId') branchId: string,
    @Param('id') id: string, @Query('after') after?: string,
  ) {
    return this.hr.shifts({ organizationId, branchId }, id, after);
  }

  @Post(':id/shifts')
  @RequireOwnerPermissions('HR_WRITE')
  schedule(
    @Param('orgId') organizationId: string, @Param('branchId') branchId: string, @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser, @Body() dto: EmployeeShiftDto,
  ) {
    return this.hr.schedule({ organizationId, branchId }, id, user.userId, dto);
  }

  @Post(':id/shifts/:shiftId/attendance')
  @RequireOwnerPermissions('HR_WRITE')
  attendance(
    @Param('orgId') organizationId: string, @Param('branchId') branchId: string,
    @Param('id') id: string, @Param('shiftId') shiftId: string,
    @CurrentUser() user: AuthenticatedUser, @Body() dto: StaffAttendanceDto,
  ) {
    return this.hr.attendance({ organizationId, branchId }, id, shiftId, user.userId, dto);
  }
}
