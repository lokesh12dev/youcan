import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  HttpCode,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  AuthenticatedUser,
  CurrentUser,
  OwnerConsoleOnly,
  Phase2Only,
} from '../../auth/decorators';
import {
  OrgScopeFrom,
  OwnerContext,
  OwnerResolvedContext,
  RequireOwnerPermissions,
} from '../rbac/owner-rbac.decorator';
import { OwnerRbacGuard } from '../rbac/owner-rbac.guard';
import { AttendanceAccessService } from './attendance-access.service';
import { MembershipAccessService } from './membership-access.service';
import {
  AddBeneficiaryDto,
  AssignTrainerDto,
  CancelMembershipDto,
  CancelPtAppointmentDto,
  CompletePtSessionDto,
  CorrectAttendanceDto,
  CreateMembershipInvitationDto,
  CreatePtAppointmentDto,
  CreateTrainingPackageDto,
  EvaluateRemindersDto,
  ExtendMembershipDto,
  FreezeMembershipDto,
  IssueAccessTokenDto,
  ManualCheckinDto,
  PlanChangeDto,
  PurchasePtPackageDto,
  QrCheckinDto,
  ReactivateMembershipDto,
  RenewMembershipDto,
  ReschedulePtAppointmentDto,
  SetTrainerAvailabilityDto,
  SuspendMembershipDto,
  UnfreezeMembershipDto,
  UpdateMembershipPlanVersionDto,
  UpsertPlanBranchOverrideDto,
  UpsertReminderRuleDto,
} from './phase4.dto';
import { PtOperationsService } from './pt-operations.service';
import { RemindersService } from './reminders.service';

@Phase2Only()
@OwnerConsoleOnly()
@UseGuards(OwnerRbacGuard)
@OrgScopeFrom('params', 'orgId')
@Controller('owner/organizations/:orgId')
export class OperationsController {
  constructor(
    private readonly membershipAccess: MembershipAccessService,
    private readonly attendanceService: AttendanceAccessService,
    private readonly ptService: PtOperationsService,
    private readonly remindersService: RemindersService,
  ) {}

  // =========================================================================
  // 4A — Membership Plan Versioning, Branch Overrides & Contract Lifecycle
  // =========================================================================

  @Get('membership-plans/:planId/versions')
  @RequireOwnerPermissions('MEMBERSHIP_LIFECYCLE_READ')
  listPlanVersions(@Param('orgId') orgId: string, @Param('planId') planId: string) {
    return this.membershipAccess.listPlanVersionsAndOverrides(orgId, planId);
  }

  @Post('membership-plans/:planId/versions')
  @RequireOwnerPermissions('PLAN_MANAGE')
  updatePlanVersion(
    @Param('orgId') orgId: string,
    @Param('planId') planId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdateMembershipPlanVersionDto,
  ) {
    return this.membershipAccess.updatePlanVersion(orgId, user.userId, planId, dto);
  }

  @Post('membership-plans/:planId/branches')
  @RequireOwnerPermissions('PLAN_MANAGE')
  upsertPlanBranchOverride(
    @Param('orgId') orgId: string,
    @Param('planId') planId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpsertPlanBranchOverrideDto,
  ) {
    return this.membershipAccess.upsertPlanBranchOverride(orgId, user.userId, planId, dto);
  }

  @Get('membership-contracts/:contractId')
  @RequireOwnerPermissions('MEMBERSHIP_LIFECYCLE_READ')
  getContractDetail(@Param('orgId') orgId: string, @Param('contractId') contractId: string) {
    return this.membershipAccess.getContractDetail(orgId, contractId);
  }

  @Post('membership-contracts/:contractId/renew')
  @RequireOwnerPermissions('MEMBERSHIP_LIFECYCLE_WRITE')
  renewContract(
    @Param('orgId') orgId: string,
    @Param('contractId') contractId: string,
    @CurrentUser() user: AuthenticatedUser,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Body() dto: RenewMembershipDto,
  ) {
    return this.membershipAccess.renewContract(orgId, user.userId, contractId, dto, ctx);
  }

  @Post('membership-contracts/:contractId/freeze')
  @RequireOwnerPermissions('MEMBERSHIP_LIFECYCLE_WRITE')
  freezeContract(
    @Param('orgId') orgId: string,
    @Param('contractId') contractId: string,
    @CurrentUser() user: AuthenticatedUser,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Body() dto: FreezeMembershipDto,
  ) {
    return this.membershipAccess.freezeContract(orgId, user.userId, contractId, dto, ctx);
  }

  @Post('membership-freezes/:freezeId/approve')
  @RequireOwnerPermissions('MEMBERSHIP_FREEZE_APPROVE')
  approveFreezeRequest(
    @Param('orgId') orgId: string,
    @Param('freezeId') freezeId: string,
    @CurrentUser() user: AuthenticatedUser,
    @OwnerContext() ctx: OwnerResolvedContext,
  ) {
    return this.membershipAccess.approveFreezeRequest(orgId, user.userId, freezeId, ctx);
  }

  @Post('membership-contracts/:contractId/unfreeze')
  @RequireOwnerPermissions('MEMBERSHIP_LIFECYCLE_WRITE')
  unfreezeContract(
    @Param('orgId') orgId: string,
    @Param('contractId') contractId: string,
    @CurrentUser() user: AuthenticatedUser,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Body() dto: UnfreezeMembershipDto,
  ) {
    return this.membershipAccess.unfreezeContract(orgId, user.userId, contractId, dto, ctx);
  }

  @Post('membership-contracts/:contractId/extend')
  @RequireOwnerPermissions('MEMBERSHIP_LIFECYCLE_WRITE')
  extendContract(
    @Param('orgId') orgId: string,
    @Param('contractId') contractId: string,
    @CurrentUser() user: AuthenticatedUser,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Body() dto: ExtendMembershipDto,
  ) {
    return this.membershipAccess.extendContract(orgId, user.userId, contractId, dto, ctx);
  }

  @Post('membership-contracts/:contractId/plan-change/preview')
  @HttpCode(200)
  @RequireOwnerPermissions('MEMBERSHIP_LIFECYCLE_READ')
  previewPlanChange(
    @Param('orgId') orgId: string,
    @Param('contractId') contractId: string,
    @Body() dto: PlanChangeDto,
  ) {
    return this.membershipAccess.previewPlanChange(orgId, contractId, dto);
  }

  @Post('membership-contracts/:contractId/plan-change')
  @RequireOwnerPermissions('MEMBERSHIP_LIFECYCLE_WRITE')
  executePlanChange(
    @Param('orgId') orgId: string,
    @Param('contractId') contractId: string,
    @CurrentUser() user: AuthenticatedUser,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Body() dto: PlanChangeDto,
  ) {
    return this.membershipAccess.executePlanChange(orgId, user.userId, contractId, dto, ctx);
  }

  @Post('membership-contracts/:contractId/suspend')
  @RequireOwnerPermissions('MEMBERSHIP_LIFECYCLE_WRITE')
  suspendContract(
    @Param('orgId') orgId: string,
    @Param('contractId') contractId: string,
    @CurrentUser() user: AuthenticatedUser,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Body() dto: SuspendMembershipDto,
  ) {
    return this.membershipAccess.suspendContract(orgId, user.userId, contractId, dto, ctx);
  }

  @Post('membership-contracts/:contractId/reactivate')
  @RequireOwnerPermissions('MEMBERSHIP_LIFECYCLE_WRITE')
  reactivateContract(
    @Param('orgId') orgId: string,
    @Param('contractId') contractId: string,
    @CurrentUser() user: AuthenticatedUser,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Body() dto: ReactivateMembershipDto,
  ) {
    return this.membershipAccess.reactivateContract(orgId, user.userId, contractId, dto, ctx);
  }

  @Post('membership-contracts/:contractId/cancel')
  @RequireOwnerPermissions('MEMBERSHIP_CANCEL_APPROVE')
  cancelContract(
    @Param('orgId') orgId: string,
    @Param('contractId') contractId: string,
    @CurrentUser() user: AuthenticatedUser,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Body() dto: CancelMembershipDto,
  ) {
    return this.membershipAccess.cancelContract(orgId, user.userId, contractId, dto, ctx);
  }

  @Post('membership-contracts/:contractId/beneficiaries')
  @RequireOwnerPermissions('MEMBERSHIP_LIFECYCLE_WRITE')
  addBeneficiary(
    @Param('orgId') orgId: string,
    @Param('contractId') contractId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: AddBeneficiaryDto,
  ) {
    return this.membershipAccess.addBeneficiary(orgId, user.userId, contractId, dto);
  }

  @Delete('membership-contracts/:contractId/beneficiaries/:beneficiaryId')
  @RequireOwnerPermissions('MEMBERSHIP_LIFECYCLE_WRITE')
  removeBeneficiary(
    @Param('orgId') orgId: string,
    @Param('contractId') contractId: string,
    @Param('beneficiaryId') beneficiaryId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.membershipAccess.removeBeneficiary(
      orgId,
      user.userId,
      contractId,
      beneficiaryId,
    );
  }

  @Post('customers/:customerId/invitations')
  @RequireOwnerPermissions('MEMBERSHIP_LIFECYCLE_WRITE')
  createPortalInvitation(
    @Param('orgId') orgId: string,
    @Param('customerId') customerId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateMembershipInvitationDto,
  ) {
    return this.membershipAccess.createMemberPortalInvitation(
      orgId,
      user.userId,
      customerId,
      dto,
    );
  }

  // =========================================================================
  // 4B — Attendance, Digital Access Card QR & Live Floor Occupancy
  // =========================================================================

  @Post('customers/:customerId/access-token')
  @RequireOwnerPermissions('ATTENDANCE_CHECKIN')
  issueAccessToken(
    @Param('orgId') orgId: string,
    @Param('customerId') customerId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: IssueAccessTokenDto,
  ) {
    return this.attendanceService.issueAccessToken(
      orgId,
      user.userId,
      customerId,
      dto,
    );
  }

  @Get('attendance')
  @RequireOwnerPermissions('ATTENDANCE_READ')
  listAttendanceAndOccupancy(
    @Param('orgId') orgId: string,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Query('branchId') branchId?: string,
    @Query('date') date?: string,
  ) {
    return this.attendanceService.listAttendanceAndOccupancy(
      orgId,
      { branchId, date },
      ctx,
    );
  }

  @Post('attendance/check-in/qr')
  @RequireOwnerPermissions('ATTENDANCE_CHECKIN')
  checkInByQr(
    @Param('orgId') orgId: string,
    @CurrentUser() user: AuthenticatedUser,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Body() dto: QrCheckinDto,
  ) {
    return this.attendanceService.checkInByQr(orgId, user.userId, dto, ctx);
  }

  @Post('attendance/check-in/manual')
  @RequireOwnerPermissions('ATTENDANCE_CHECKIN')
  checkInManual(
    @Param('orgId') orgId: string,
    @CurrentUser() user: AuthenticatedUser,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Body() dto: ManualCheckinDto,
  ) {
    if (dto.overrideReason && !ctx.permissions.includes('ACCESS_OVERRIDE')) {
      throw new ForbiddenException(
        'ACCESS_OVERRIDE permission is required to override denied access.',
      );
    }
    return this.attendanceService.checkInManual(orgId, user.userId, dto, ctx);
  }

  @Post('attendance/:checkinId/checkout')
  @RequireOwnerPermissions('ATTENDANCE_CHECKIN')
  checkOut(
    @Param('orgId') orgId: string,
    @Param('checkinId') checkinId: string,
    @CurrentUser() user: AuthenticatedUser,
    @OwnerContext() ctx: OwnerResolvedContext,
  ) {
    return this.attendanceService.checkOut(orgId, user.userId, checkinId, ctx);
  }

  @Post('attendance/:checkinId/correct')
  @RequireOwnerPermissions('ATTENDANCE_CORRECT')
  correctAttendance(
    @Param('orgId') orgId: string,
    @Param('checkinId') checkinId: string,
    @CurrentUser() user: AuthenticatedUser,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Body() dto: CorrectAttendanceDto,
  ) {
    return this.attendanceService.correctAttendance(
      orgId,
      user.userId,
      checkinId,
      dto,
      ctx,
    );
  }

  // =========================================================================
  // 4C — Personal Training Operations, Session Ledger & Scheduling
  // =========================================================================

  @Get('pt/trainers')
  @RequireOwnerPermissions('TRAINER_READ')
  listTrainers(
    @Param('orgId') orgId: string,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Query('branchId') branchId?: string,
  ) {
    return this.ptService.listTrainersAndAssignments(orgId, branchId, ctx);
  }

  @Post('pt/trainers/assign')
  @RequireOwnerPermissions('TRAINER_ASSIGN')
  assignTrainer(
    @Param('orgId') orgId: string,
    @CurrentUser() user: AuthenticatedUser,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Body() dto: AssignTrainerDto,
  ) {
    return this.ptService.assignTrainer(orgId, user.userId, dto, ctx);
  }

  @Post('pt/trainers/availability')
  @RequireOwnerPermissions('PT_SCHEDULE_WRITE')
  setTrainerAvailability(
    @Param('orgId') orgId: string,
    @CurrentUser() user: AuthenticatedUser,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Body() dto: SetTrainerAvailabilityDto,
  ) {
    return this.ptService.setTrainerAvailability(orgId, user.userId, dto, ctx);
  }

  @Get('pt/packages')
  @RequireOwnerPermissions('PT_SCHEDULE_READ')
  listTrainingPackages(
    @Param('orgId') orgId: string,
    @Query('legalEntityId') legalEntityId?: string,
  ) {
    return this.ptService.listTrainingPackages(orgId, legalEntityId);
  }

  @Post('pt/packages')
  @RequireOwnerPermissions('PT_PACKAGE_MANAGE')
  createTrainingPackage(
    @Param('orgId') orgId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateTrainingPackageDto,
  ) {
    return this.ptService.createTrainingPackage(orgId, user.userId, dto);
  }

  @Post('pt/packages/purchase')
  @RequireOwnerPermissions('PT_PACKAGE_MANAGE')
  purchasePtPackage(
    @Param('orgId') orgId: string,
    @CurrentUser() user: AuthenticatedUser,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Body() dto: PurchasePtPackageDto,
  ) {
    return this.ptService.purchasePtPackage(orgId, user.userId, dto, ctx);
  }

  @Get('pt/contracts/:contractId/ledger')
  @RequireOwnerPermissions('PT_SCHEDULE_READ')
  getPtContractLedger(
    @Param('orgId') orgId: string,
    @Param('contractId') contractId: string,
  ) {
    return this.ptService.getPtContractLedger(orgId, contractId);
  }

  @Get('pt/schedule')
  @RequireOwnerPermissions('PT_SCHEDULE_READ')
  listPtSchedule(
    @Param('orgId') orgId: string,
    @CurrentUser() user: AuthenticatedUser,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Query('branchId') branchId?: string,
    @Query('trainerUserId') trainerUserId?: string,
  ) {
    return this.ptService.listPtContractsAndSchedule(
      orgId,
      user.userId,
      { branchId, trainerUserId },
      ctx,
    );
  }

  @Post('pt/appointments')
  @RequireOwnerPermissions('PT_SCHEDULE_WRITE')
  bookPtAppointment(
    @Param('orgId') orgId: string,
    @CurrentUser() user: AuthenticatedUser,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Body() dto: CreatePtAppointmentDto,
  ) {
    return this.ptService.createAppointment(orgId, user.userId, dto, ctx);
  }

  @Post('pt/appointments/:appointmentId/complete')
  @RequireOwnerPermissions('PT_SESSION_COMPLETE')
  completePtAppointment(
    @Param('orgId') orgId: string,
    @Param('appointmentId') appointmentId: string,
    @CurrentUser() user: AuthenticatedUser,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Body() dto: CompletePtSessionDto,
  ) {
    return this.ptService.completeAppointment(
      orgId,
      user.userId,
      appointmentId,
      dto,
      ctx,
    );
  }

  @Post('pt/appointments/:appointmentId/cancel')
  @RequireOwnerPermissions('PT_SCHEDULE_WRITE')
  cancelPtAppointment(
    @Param('orgId') orgId: string,
    @Param('appointmentId') appointmentId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CancelPtAppointmentDto,
  ) {
    return this.ptService.cancelAppointment(orgId, user.userId, appointmentId, dto);
  }

  @Post('pt/appointments/:appointmentId/reschedule')
  @RequireOwnerPermissions('PT_SCHEDULE_WRITE')
  reschedulePtAppointment(
    @Param('orgId') orgId: string,
    @Param('appointmentId') appointmentId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: ReschedulePtAppointmentDto,
  ) {
    return this.ptService.rescheduleAppointment(orgId, user.userId, appointmentId, dto);
  }

  // =========================================================================
  // 4E — Reminder Automation Preparation (MockMessagingProvider Only)
  // =========================================================================

  @Get('reminders')
  @RequireOwnerPermissions('REMINDERS_READ')
  listReminders(
    @Param('orgId') orgId: string,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Query('branchId') branchId?: string,
  ) {
    return this.remindersService.listRulesAndIntents(orgId, branchId, ctx);
  }

  @Post('reminders/rules')
  @RequireOwnerPermissions('REMINDERS_MANAGE')
  upsertReminderRule(
    @Param('orgId') orgId: string,
    @CurrentUser() user: AuthenticatedUser,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Body() dto: UpsertReminderRuleDto,
  ) {
    return this.remindersService.upsertRule(orgId, user.userId, dto, ctx);
  }

  @Post('reminders/evaluate')
  @RequireOwnerPermissions('REMINDERS_MANAGE')
  evaluateReminders(
    @Param('orgId') orgId: string,
    @CurrentUser() user: AuthenticatedUser,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Body() dto: EvaluateRemindersDto,
  ) {
    return this.remindersService.evaluateReminders(orgId, user.userId, dto, ctx);
  }

  @Post('reminders/intents/:intentId/dispatch')
  @RequireOwnerPermissions('REMINDERS_MANAGE')
  dispatchReminderIntent(
    @Param('orgId') orgId: string,
    @Param('intentId') intentId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.remindersService.dispatchIntent(orgId, user.userId, intentId);
  }
}
