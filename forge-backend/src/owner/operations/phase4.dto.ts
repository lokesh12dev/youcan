import {
  CancellationAccessAction,
  CheckinMethod,
  ExtensionType,
  PaymentMethodType,
  ReminderChannel,
  ReminderEventType,
  RenewalKind,
  RevenueRecognitionPolicy,
  TaxMode,
} from '@prisma/client';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const INT_STR_REGEX = /^\d+$/;
const POS_INT_STR_REGEX = /^[1-9]\d*$/;

export class UpdateMembershipPlanVersionDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(3650)
  durationDays?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(120)
  durationMonths?: number;

  @IsOptional()
  @IsString()
  @Matches(INT_STR_REGEX)
  pricePaiseStr?: string;

  @IsOptional()
  @IsString()
  @Matches(INT_STR_REGEX)
  registrationFeePaiseStr?: string;

  @IsOptional()
  @IsEnum(RevenueRecognitionPolicy)
  recognitionPolicy?: RevenueRecognitionPolicy;

  @IsOptional()
  @IsBoolean()
  allowPartialActivation?: boolean;

  @IsOptional()
  @IsBoolean()
  freezeAllowed?: boolean;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(365)
  maxFreezeDaysPerTerm?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(90)
  minFreezeDays?: number;

  @IsOptional()
  @IsString()
  @Matches(INT_STR_REGEX)
  defaultFreezeFeePaiseStr?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(90)
  gracePeriodDays?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(50)
  beneficiaryLimit?: number;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  changeSummary?: string;
}

export class UpsertPlanBranchOverrideDto {
  @IsString()
  branchId!: string;

  @IsOptional()
  @IsString()
  @Matches(INT_STR_REGEX)
  priceOverridePaiseStr?: string | null;

  @IsOptional()
  @IsBoolean()
  isEnabled?: boolean;
}

export class RenewMembershipDto {
  @IsOptional()
  @IsString()
  planId?: string;

  @IsEnum(RenewalKind)
  renewalKind!: RenewalKind;

  @IsOptional()
  @IsString()
  @Matches(ISO_DATE_REGEX)
  startDate?: string;

  @IsOptional()
  @IsBoolean()
  postInvoiceImmediately?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  idempotencyKey?: string;
}

export class FreezeMembershipDto {
  @IsString()
  @Matches(ISO_DATE_REGEX)
  startDate!: string;

  @IsString()
  @Matches(ISO_DATE_REGEX)
  plannedEndDate!: string;

  @IsString()
  @MinLength(3)
  @MaxLength(300)
  reason!: string;

  @IsOptional()
  @IsBoolean()
  pauseRevenueRecognition?: boolean;

  @IsOptional()
  @IsString()
  @Matches(INT_STR_REGEX)
  freezeFeePaiseStr?: string;

  @IsOptional()
  @IsBoolean()
  postFeeInvoiceImmediately?: boolean;
}

export class UnfreezeMembershipDto {
  @IsString()
  @Matches(ISO_DATE_REGEX)
  actualEndDate!: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  note?: string;
}

export class ExtendMembershipDto {
  @IsEnum(ExtensionType)
  extensionType!: ExtensionType;

  @IsInt()
  @Min(1)
  @Max(365)
  daysAdded!: number;

  @IsOptional()
  @IsString()
  @Matches(INT_STR_REGEX)
  amountPaiseStr?: string;

  @IsOptional()
  @IsBoolean()
  postInvoiceImmediately?: boolean;

  @IsString()
  @MinLength(3)
  @MaxLength(300)
  reason!: string;
}

export class PlanChangeDto {
  @IsString()
  targetPlanId!: string;

  @IsString()
  @Matches(ISO_DATE_REGEX)
  effectiveDate!: string;

  @IsString()
  @MinLength(3)
  @MaxLength(300)
  reason!: string;

  @IsOptional()
  @IsBoolean()
  postFinancialAdjustmentImmediately?: boolean;
}

export class SuspendMembershipDto {
  @IsString()
  @MinLength(3)
  @MaxLength(300)
  reason!: string;
}

export class ReactivateMembershipDto {
  @IsString()
  @MinLength(3)
  @MaxLength(300)
  reason!: string;
}

export class CancelMembershipDto {
  @IsString()
  @Matches(ISO_DATE_REGEX)
  cancellationDate!: string;

  @IsEnum(CancellationAccessAction)
  accessAction!: CancellationAccessAction;

  @IsString()
  @MinLength(2)
  @MaxLength(60)
  reasonCategory!: string;

  @IsString()
  @MinLength(3)
  @MaxLength(300)
  reasonDetail!: string;

  @IsOptional()
  @IsString()
  @Matches(INT_STR_REGEX)
  refundAmountPaiseStr?: string;

  @IsOptional()
  @IsBoolean()
  issueCreditNote?: boolean;

  @IsOptional()
  @IsString()
  refundBankAccountId?: string;

  @IsOptional()
  @IsEnum(PaymentMethodType)
  refundMethod?: PaymentMethodType;
}

export class AddBeneficiaryDto {
  @IsString()
  customerId!: string;

  @IsOptional()
  @IsString()
  role?: 'FAMILY_MEMBER' | 'CORPORATE_SEAT';
}

export class CreateMembershipInvitationDto {
  @IsOptional()
  @IsString()
  branchId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  invitedContact?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(720)
  expiresInHours?: number;
}

export class IssueAccessTokenDto {
  @IsOptional()
  @IsString()
  branchId?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(1440)
  ttlMinutes?: number;
}

export class QrCheckinDto {
  @IsString()
  branchId!: string;

  @IsString()
  @MinLength(8)
  qrPayload!: string;
}

export class ManualCheckinDto {
  @IsString()
  branchId!: string;

  @IsString()
  customerId!: string;

  @IsOptional()
  @IsEnum(CheckinMethod)
  method?: CheckinMethod;

  @IsOptional()
  @IsString()
  ptAppointmentId?: string;

  @IsOptional()
  @IsString()
  overrideReason?: string;
}

export class CorrectAttendanceDto {
  @IsString()
  correctionType!: 'CHECKOUT_ADJUSTED' | 'STATUS_VOIDED' | 'CONTRACT_REBOUND';

  @IsOptional()
  @IsString()
  checkoutAtIso?: string;

  @IsOptional()
  @IsString()
  contractId?: string;

  @IsString()
  @MinLength(5)
  @MaxLength(300)
  reason!: string;
}

export class AssignTrainerDto {
  @IsString()
  customerId!: string;

  @IsString()
  trainerUserId!: string;

  @IsOptional()
  @IsString()
  branchId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  notes?: string;
}

export class SetTrainerAvailabilityDto {
  @IsString()
  branchId!: string;

  @IsString()
  trainerUserId!: string;

  @IsInt()
  @Min(0)
  @Max(6)
  dayOfWeek!: number;

  @IsInt()
  @Min(0)
  @Max(1439)
  startTimeMinutes!: number;

  @IsInt()
  @Min(1)
  @Max(1440)
  endTimeMinutes!: number;
}

export class CreateTrainingPackageDto {
  @IsString()
  legalEntityId!: string;

  @IsOptional()
  @IsString()
  branchId?: string;

  @IsString()
  @MinLength(2)
  @MaxLength(24)
  code!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name!: string;

  @IsInt()
  @Min(1)
  @Max(500)
  totalSessions!: number;

  @IsInt()
  @Min(1)
  @Max(1095)
  validityDays!: number;

  @IsString()
  @Matches(POS_INT_STR_REGEX)
  pricePaiseStr!: string;

  @IsOptional()
  @IsString()
  taxCodeId?: string;

  @IsOptional()
  @IsEnum(TaxMode)
  taxMode?: TaxMode;

  @IsOptional()
  @IsString()
  @Matches(INT_STR_REGEX)
  commissionPerSessionPaiseStr?: string;

  @IsOptional()
  @IsBoolean()
  allowPackageFreeze?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  description?: string;
}

export class PurchasePtPackageDto {
  @IsString()
  legalEntityId!: string;

  @IsString()
  branchId!: string;

  @IsString()
  customerId!: string;

  @IsString()
  packageId!: string;

  @IsOptional()
  @IsString()
  assignedTrainerUserId?: string;

  @IsString()
  @Matches(ISO_DATE_REGEX)
  startDate!: string;

  @IsOptional()
  @IsBoolean()
  postInvoiceImmediately?: boolean;
}

export class CreatePtAppointmentDto {
  @IsString()
  branchId!: string;

  @IsString()
  customerId!: string;

  @IsString()
  trainerUserId!: string;

  @IsOptional()
  @IsString()
  packageContractId?: string;

  @IsString()
  scheduledStartIso!: string;

  @IsString()
  scheduledEndIso!: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  notes?: string;
}

export class CompletePtSessionDto {
  @IsString()
  outcome!: 'COMPLETED' | 'NO_SHOW';

  @IsOptional()
  @IsBoolean()
  chargeNoShow?: boolean;

  @IsOptional()
  @IsString()
  @Matches(ISO_DATE_REGEX)
  recognitionDate?: string;

  @IsOptional()
  @IsString()
  @MaxLength(250)
  note?: string;
}

export class CancelPtAppointmentDto {
  @IsString()
  cancelledBy!: 'MEMBER' | 'TRAINER';

  @IsString()
  @MinLength(3)
  @MaxLength(300)
  reason!: string;
}

export class ReschedulePtAppointmentDto {
  @IsString()
  scheduledStartIso!: string;

  @IsString()
  scheduledEndIso!: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  reason?: string;
}

export class UpsertReminderRuleDto {
  @IsOptional()
  @IsString()
  branchId?: string;

  @IsEnum(ReminderEventType)
  eventType!: ReminderEventType;

  @IsEnum(ReminderChannel)
  channel!: ReminderChannel;

  @IsInt()
  @Min(0)
  @Max(90)
  leadDays!: number;

  @IsBoolean()
  isEnabled!: boolean;

  @IsString()
  @MinLength(5)
  @MaxLength(500)
  templateBody!: string;
}

export class EvaluateRemindersDto {
  @IsOptional()
  @IsString()
  @Matches(ISO_DATE_REGEX)
  asOfDate?: string;

  @IsOptional()
  @IsString()
  branchId?: string;
}

export class AcceptMembershipInvitationDto {
  @IsString()
  @MinLength(12)
  @MaxLength(200)
  token!: string;
}

export class MemberFreezeRequestDto {
  @IsString()
  @Matches(ISO_DATE_REGEX)
  startDate!: string;

  @IsString()
  @Matches(ISO_DATE_REGEX)
  plannedEndDate!: string;

  @IsString()
  @MinLength(3)
  @MaxLength(250)
  reason!: string;
}

export class MemberRenewalRequestDto {
  @IsOptional()
  @IsString()
  planId?: string;
}
