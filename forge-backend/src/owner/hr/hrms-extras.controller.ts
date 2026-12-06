import {
  BadRequestException,
  Body,
  Controller,
  Get,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { IsDateString, IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min, MinLength } from 'class-validator';
import {
  AuthenticatedUser,
  CurrentUser,
  OwnerConsoleOnly,
  Phase2Only,
} from '../../auth/decorators';
import { PrismaService } from '../../prisma/prisma.service';
import { OwnerAuditService } from '../audit/owner-audit.service';
import {
  BranchScopeFrom,
  OrgScopeFrom,
  OwnerContext,
  OwnerResolvedContext,
  RequireOwnerPermissions,
} from '../rbac/owner-rbac.decorator';
import { OwnerRbacGuard } from '../rbac/owner-rbac.guard';

export class CreateLeaveRequestDto {
  @IsString()
  employeeId: string;

  @IsIn(['CASUAL', 'SICK', 'EARNED', 'UNPAID'])
  leaveType: string;

  @IsDateString()
  startDate: string;

  @IsDateString()
  endDate: string;

  @IsInt()
  @Min(1)
  @Max(60)
  daysCount: number;

  @IsOptional()
  @IsString()
  @MaxLength(400)
  reason?: string;
}

export class DecideLeaveDto {
  @IsIn(['APPROVED', 'REJECTED'])
  decision: 'APPROVED' | 'REJECTED';

  @IsOptional()
  @IsString()
  @MaxLength(300)
  notes?: string;
}

export class CreateCommissionRuleDto {
  @IsOptional()
  @IsString()
  branchId?: string;

  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name: string;

  @IsIn(['PT_SESSION', 'MEMBERSHIP_SALE', 'MEMBERSHIP_RENEWAL'])
  triggerType: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  flatPaise?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(5000)
  rateBps?: number;

  @IsDateString()
  effectiveFrom: string;
}

@Phase2Only()
@OwnerConsoleOnly()
@UseGuards(OwnerRbacGuard)
@Controller('owner/organizations/:orgId/hrms')
export class HrmsExtrasController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: OwnerAuditService,
  ) {}

  @Get('summary')
  @OrgScopeFrom('params', 'orgId')
  @BranchScopeFrom('query', 'branchId', true)
  @RequireOwnerPermissions('HR_READ')
  async getSummary(
    @OwnerContext() ctx: OwnerResolvedContext,
    @Query('branchId') branchId?: string,
  ) {
    const scope = branchId?.trim()
      ? { organizationId: ctx.organizationId, branchId: branchId.trim() }
      : { organizationId: ctx.organizationId };

    const [employees, pendingLeaves, payrollRuns, commissionRules] = await Promise.all([
      this.prisma.employee.findMany({
        where: scope,
        orderBy: { createdAt: 'desc' },
        take: 100,
      }),
      this.prisma.leaveRequest.findMany({
        where: { organizationId: ctx.organizationId, status: 'PENDING' },
        include: { employee: { select: { fullName: true, code: true } } },
        orderBy: { createdAt: 'desc' },
        take: 50,
      }),
      this.prisma.payrollRun.findMany({
        where: scope,
        orderBy: { monthStart: 'desc' },
        take: 24,
      }),
      this.prisma.trainerCommissionRule.findMany({
        where: { organizationId: ctx.organizationId, isActive: true },
        orderBy: { effectiveFrom: 'desc' },
        take: 50,
      }),
    ]);

    const fmt = (minor: bigint) => `₹${(Number(minor) / 100).toFixed(2)}`;
    const activeTrainers = employees.filter((e) =>
      e.jobTitle.toLowerCase().includes('trainer') || e.jobTitle.toLowerCase().includes('coach'),
    ).length;

    return {
      summary: {
        totalEmployees: employees.length,
        activeEmployees: employees.length,
        activeTrainers,
        pendingLeaveRequests: pendingLeaves.length,
        monthlyScheduledPayrollPaise: (payrollRuns[0]?.grossMinor ?? 0n).toString(),
        monthlyScheduledPayrollFormatted: fmt(payrollRuns[0]?.grossMinor ?? 0n),
      },
      employees: employees.map((e) => ({
        id: e.id,
        employeeCode: e.code,
        fullName: e.fullName,
        department: 'Operations',
        designation: e.jobTitle,
        employmentType: 'FULL_TIME',
        status: 'ACTIVE',
        branchId: e.branchId,
        joiningDate: e.hiredOn.toISOString().slice(0, 10),
        grossConfiguredFormatted: 'Configured per shift/run',
      })),
      pendingLeaves: pendingLeaves.map((l) => ({
        id: l.id,
        employeeId: l.employeeId,
        leaveType: l.leaveType,
        startDate: l.startDate.toISOString().slice(0, 10),
        endDate: l.endDate.toISOString().slice(0, 10),
        daysCount: l.daysCount,
        status: l.status,
        reason: l.reason,
        employee: { fullName: l.employee.fullName, employeeCode: l.employee.code },
      })),
      payrollRuns: payrollRuns.map((r) => ({
        id: r.id,
        periodCode: r.monthStart.toISOString().slice(0, 7),
        status: r.status,
        branchId: r.branchId,
        totalGrossFormatted: fmt(r.grossMinor),
        totalCommissionsFormatted: fmt(0n),
        totalDeductionsFormatted: fmt(r.withholdingMinor),
        totalNetFormatted: fmt(r.netMinor),
        approvedAt: r.postedAt?.toISOString() ?? null,
      })),
      commissionRules: commissionRules.map((c) => ({
        id: c.id,
        name: c.name,
        triggerType: c.triggerType,
        flatFormatted: fmt(c.flatPaise),
        ratePct: Number((c.rateBps / 100).toFixed(2)),
        effectiveFrom: c.effectiveFrom.toISOString().slice(0, 10),
      })),
      statutoryComplianceNotice:
        'Organization-configured payroll & leave records; verify statutory India PF/ESI/PT compliance with your CA before payout.',
    };
  }

  @Post('leaves')
  @OrgScopeFrom('params', 'orgId')
  @RequireOwnerPermissions('HR_WRITE')
  async createLeave(
    @OwnerContext() ctx: OwnerResolvedContext,
    @Body() dto: CreateLeaveRequestDto,
  ) {
    const emp = await this.prisma.employee.findFirst({
      where: { id: dto.employeeId, organizationId: ctx.organizationId },
    });
    if (!emp) {
      throw new NotFoundException('Employee not found in this organization.');
    }
    const start = new Date(dto.startDate);
    const end = new Date(dto.endDate);
    if (end < start) {
      throw new BadRequestException('Leave endDate must be on or after startDate.');
    }
    return this.prisma.leaveRequest.create({
      data: {
        organizationId: ctx.organizationId,
        employeeId: emp.id,
        leaveType: dto.leaveType,
        startDate: start,
        endDate: end,
        daysCount: dto.daysCount,
        reason: dto.reason?.trim() ?? null,
      },
    });
  }

  @Patch('leaves/:leaveId/decision')
  @OrgScopeFrom('params', 'orgId')
  @RequireOwnerPermissions('HR_WRITE')
  async decideLeave(
    @OwnerContext() ctx: OwnerResolvedContext,
    @CurrentUser() user: AuthenticatedUser,
    @Param('leaveId') leaveId: string,
    @Body() dto: DecideLeaveDto,
  ) {
    const leave = await this.prisma.leaveRequest.findFirst({
      where: { id: leaveId, organizationId: ctx.organizationId },
    });
    if (!leave) {
      throw new NotFoundException('Leave request not found.');
    }
    const updated = await this.prisma.leaveRequest.update({
      where: { id: leave.id },
      data: {
        status: dto.decision,
        decidedByUserId: user.userId,
        decisionNotes: dto.notes?.trim() ?? null,
        decidedAt: new Date(),
      },
    });
    await this.audit.record({
      organizationId: ctx.organizationId,
      actorUserId: user.userId,
      action: `HR_LEAVE_${dto.decision}`,
      resourceType: 'LeaveRequest',
      resourceId: leave.id,
      outcome: 'ALLOWED',
    });
    return updated;
  }

  @Post('commission-rules')
  @OrgScopeFrom('params', 'orgId')
  @BranchScopeFrom('body', 'branchId', true)
  @RequireOwnerPermissions('HR_WRITE')
  async createCommissionRule(
    @OwnerContext() ctx: OwnerResolvedContext,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateCommissionRuleDto,
  ) {
    const rule = await this.prisma.trainerCommissionRule.create({
      data: {
        organizationId: ctx.organizationId,
        branchId: dto.branchId?.trim() || null,
        name: dto.name.trim(),
        triggerType: dto.triggerType,
        flatPaise: BigInt(dto.flatPaise ?? 0),
        rateBps: dto.rateBps ?? 0,
        effectiveFrom: new Date(dto.effectiveFrom),
        createdByUserId: user.userId,
      },
    });
    return { ...rule, flatPaise: rule.flatPaise.toString() };
  }

  @Get('payroll/runs/:runId/lines')
  @OrgScopeFrom('params', 'orgId')
  @RequireOwnerPermissions('PAYROLL_READ')
  async getPayrollRunLines(
    @OwnerContext() ctx: OwnerResolvedContext,
    @Param('runId') runId: string,
  ) {
    const run = await this.prisma.payrollRun.findFirst({
      where: { id: runId, organizationId: ctx.organizationId },
      include: { lines: true },
    });
    if (!run) {
      throw new NotFoundException('Payroll run not found.');
    }
    const fmt = (minor: bigint) => `₹${(Number(minor) / 100).toFixed(2)}`;
    return {
      runId: run.id,
      periodCode: run.monthStart.toISOString().slice(0, 7),
      status: run.status,
      totalGrossFormatted: fmt(run.grossMinor),
      totalCommissionsFormatted: fmt(0n),
      totalDeductionsFormatted: fmt(run.withholdingMinor),
      totalNetFormatted: fmt(run.netMinor),
      lines: run.lines.map((l) => ({
        id: l.id,
        payslipNumber: `${run.monthStart.toISOString().slice(0, 7)}-${l.employeeCode}`,
        employeeCode: l.employeeCode,
        fullName: l.employeeName,
        department: 'Operations',
        designation: 'Staff',
        workingDays: 26,
        unpaidLeaveDays: 0,
        baseEarnedFormatted: fmt(l.grossMinor),
        allowancesFormatted: fmt(0n),
        overtimeFormatted: fmt(0n),
        commissionFormatted: fmt(0n),
        statutoryDeductionsFormatted: fmt(l.withholdingMinor),
        netPayFormatted: fmt(l.netMinor),
      })),
    };
  }
}
