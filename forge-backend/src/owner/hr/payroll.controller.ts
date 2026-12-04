import { Body, Controller, Get, Header, Param, Post, Query, StreamableFile, UseGuards } from '@nestjs/common';
import { AuthenticatedUser, CurrentUser, OwnerConsoleOnly, Phase2Only } from '../../auth/decorators';
import { BranchScopeFrom, OrgScopeFrom, RequireOwnerPermissions } from '../rbac/owner-rbac.decorator';
import { OwnerRbacGuard } from '../rbac/owner-rbac.guard';
import { PostPayrollDto, PreparePayrollDto } from './payroll.dto';
import { PayrollService } from './payroll.service';

@Phase2Only()
@OwnerConsoleOnly()
@UseGuards(OwnerRbacGuard)
@OrgScopeFrom('params', 'orgId')
@BranchScopeFrom('params', 'branchId', false)
@Controller('owner/organizations/:orgId/branches/:branchId/hr/payroll')
export class PayrollController {
  constructor(private readonly payroll: PayrollService) {}

  @Header('Cache-Control', 'no-store')
  @Get()
  @RequireOwnerPermissions('PAYROLL_READ')
  list(@Param('orgId') organizationId: string, @Param('branchId') branchId: string, @Query('before') before?: string) {
    return this.payroll.periods({ organizationId, branchId }, before);
  }

  @Header('Cache-Control', 'no-store')
  @Post()
  @RequireOwnerPermissions('PAYROLL_PREPARE')
  prepare(
    @Param('orgId') organizationId: string, @Param('branchId') branchId: string,
    @CurrentUser() user: AuthenticatedUser, @Body() dto: PreparePayrollDto,
  ) {
    return this.payroll.prepare({ organizationId, branchId }, user.userId, dto);
  }

  @Header('Cache-Control', 'no-store')
  @Get(':id')
  @RequireOwnerPermissions('PAYROLL_READ')
  details(@Param('orgId') organizationId: string, @Param('branchId') branchId: string, @Param('id') id: string) {
    return this.payroll.details({ organizationId, branchId }, id);
  }

  @Header('Cache-Control', 'no-store')
  @Post(':id/approve')
  @RequireOwnerPermissions('PAYROLL_APPROVE')
  approve(
    @Param('orgId') organizationId: string, @Param('branchId') branchId: string, @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser, @Body() dto: PostPayrollDto,
  ) {
    return this.payroll.approve({ organizationId, branchId }, id, user.userId, dto.expectedRevision);
  }

  @Header('Cache-Control', 'no-store')
  @Get(':id/payslips/:employeeId')
  @RequireOwnerPermissions('PAYROLL_READ')
  async payslip(
    @Param('orgId') organizationId: string, @Param('branchId') branchId: string,
    @Param('id') id: string, @Param('employeeId') employeeId: string,
  ) {
    const { filename, content } = await this.payroll.payslip({ organizationId, branchId }, id, employeeId);
    return new StreamableFile(content, { type: 'application/pdf', disposition: `attachment; filename="${filename}"` });
  }
}
