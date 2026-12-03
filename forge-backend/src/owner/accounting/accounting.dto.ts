import {
  AccountingDocType,
  AccountType,
  CashFlowCategory,
  JournalEntryType,
  TaxMode,
} from '@prisma/client';
import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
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
  ValidateNested,
} from 'class-validator';

const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const INT_STR_REGEX = /^-?\d+$/;

export class InitializeAccountingDto {
  @IsOptional()
  @IsString()
  legalEntityId?: string;
}

export class CreateAccountDto {
  @IsString()
  legalEntityId!: string;

  @IsOptional()
  @IsString()
  groupId?: string;

  @IsOptional()
  @IsString()
  parentAccountId?: string;

  @IsString()
  @MinLength(2)
  @MaxLength(24)
  code!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  description?: string;

  @IsEnum(AccountType)
  accountType!: AccountType;

  @IsOptional()
  @IsString()
  subType?: string;

  @IsOptional()
  @IsEnum(CashFlowCategory)
  cashFlowCategory?: CashFlowCategory;

  @IsOptional()
  @IsBoolean()
  isGroup?: boolean;

  @IsOptional()
  @IsBoolean()
  isCashAccount?: boolean;

  @IsOptional()
  @IsBoolean()
  isBankAccount?: boolean;

  @IsOptional()
  @IsBoolean()
  isContra?: boolean;

  @IsOptional()
  @IsBoolean()
  allowManualPosting?: boolean;
}

export class UpdateAccountDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  description?: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @IsBoolean()
  allowManualPosting?: boolean;

  @IsOptional()
  @IsEnum(CashFlowCategory)
  cashFlowCategory?: CashFlowCategory;

  @IsOptional()
  @IsString()
  parentAccountId?: string | null;
}

export class CreateFiscalYearDto {
  @IsString()
  legalEntityId!: string;

  @IsString()
  @MinLength(3)
  @MaxLength(24)
  code!: string;

  @IsString()
  @MinLength(3)
  @MaxLength(80)
  name!: string;

  @IsString()
  @Matches(ISO_DATE_REGEX, { message: 'startDate must be YYYY-MM-DD' })
  startDate!: string;

  @IsString()
  @Matches(ISO_DATE_REGEX, { message: 'endDate must be YYYY-MM-DD' })
  endDate!: string;
}

export class PeriodActionReasonDto {
  @IsString()
  @MinLength(10)
  @MaxLength(400)
  reason!: string;
}

export class JournalLineInputDto {
  @IsString()
  accountId!: string;

  @IsOptional()
  @IsString()
  branchId?: string | null;

  @IsOptional()
  @IsString()
  costCenterId?: string | null;

  @IsOptional()
  @IsString()
  taxCodeId?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(240)
  description?: string;

  @IsString()
  @Matches(INT_STR_REGEX, { message: 'debitPaiseStr must be an exact integer string' })
  debitPaiseStr!: string;

  @IsString()
  @Matches(INT_STR_REGEX, { message: 'creditPaiseStr must be an exact integer string' })
  creditPaiseStr!: string;

  @IsOptional()
  @IsString()
  @Matches(INT_STR_REGEX)
  taxableBasePaiseStr?: string;

  @IsOptional()
  @IsString()
  @Matches(INT_STR_REGEX)
  taxPaiseStr?: string;
}

export class CreateJournalDto {
  @IsString()
  legalEntityId!: string;

  @IsOptional()
  @IsString()
  branchId?: string | null;

  @IsOptional()
  @IsEnum(JournalEntryType)
  entryType?: JournalEntryType;

  @IsString()
  @Matches(ISO_DATE_REGEX, { message: 'postingDate must be YYYY-MM-DD' })
  postingDate!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(300)
  description!: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  referenceNumber?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  idempotencyKey?: string;

  @IsArray()
  @ArrayMinSize(2)
  @ValidateNested({ each: true })
  @Type(() => JournalLineInputDto)
  lines!: JournalLineInputDto[];
}

export class UpdateJournalDto {
  @IsOptional()
  @IsString()
  branchId?: string | null;

  @IsOptional()
  @IsString()
  @Matches(ISO_DATE_REGEX, { message: 'postingDate must be YYYY-MM-DD' })
  postingDate?: string;

  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(300)
  description?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  referenceNumber?: string | null;

  @IsOptional()
  @IsArray()
  @ArrayMinSize(2)
  @ValidateNested({ each: true })
  @Type(() => JournalLineInputDto)
  lines?: JournalLineInputDto[];
}

export class ReverseJournalDto {
  @IsString()
  @Matches(ISO_DATE_REGEX, { message: 'reversalDate must be YYYY-MM-DD' })
  reversalDate!: string;

  @IsString()
  @MinLength(5)
  @MaxLength(300)
  reason!: string;
}

export class RejectJournalDto {
  @IsString()
  @MinLength(5)
  @MaxLength(300)
  reason!: string;
}

export class OpeningBalanceLineInputDto {
  @IsString()
  accountId!: string;

  @IsOptional()
  @IsString()
  branchId?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  description?: string;

  @IsString()
  @Matches(INT_STR_REGEX)
  debitPaiseStr!: string;

  @IsString()
  @Matches(INT_STR_REGEX)
  creditPaiseStr!: string;
}

export class CreateOpeningBalanceDto {
  @IsString()
  legalEntityId!: string;

  @IsString()
  @Matches(ISO_DATE_REGEX, { message: 'asOfDate must be YYYY-MM-DD' })
  asOfDate!: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  notes?: string;

  @IsOptional()
  @IsBoolean()
  autoBalanceWithOffset?: boolean;

  @IsOptional()
  @IsBoolean()
  acknowledgeUnbalancedOffset?: boolean;

  @IsOptional()
  @IsString()
  @MinLength(10)
  @MaxLength(300)
  offsetApprovalReason?: string;

  @IsOptional()
  @IsBoolean()
  postImmediately?: boolean;

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => OpeningBalanceLineInputDto)
  lines!: OpeningBalanceLineInputDto[];
}

export class UpdateAccountingSettingsDto {
  @IsString()
  legalEntityId!: string;

  @IsOptional()
  @IsBoolean()
  requireJournalApproval?: boolean;

  @IsOptional()
  @IsBoolean()
  preventSelfApproval?: boolean;

  @IsOptional()
  @IsBoolean()
  allowSoftCloseOverride?: boolean;
}

export class CreateTaxCodeDto {
  @IsString()
  legalEntityId!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(32)
  code!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(100)
  name!: string;

  @IsEnum(TaxMode)
  taxMode!: TaxMode;

  @IsInt()
  @Min(0)
  @Max(5000)
  rateBps!: number;

  @IsOptional()
  @IsBoolean()
  isIntraStateSplit?: boolean;
}

export type ReportExportKind =
  | 'general-ledger'
  | 'trial-balance'
  | 'profit-and-loss'
  | 'balance-sheet'
  | 'cash-flow'
  | 'owner-equity';

export const ALLOWED_DOC_TYPES: AccountingDocType[] = [
  'JOURNAL_VOUCHER',
  'OPENING_BALANCE',
  'REVERSAL',
  'ADJUSTMENT',
  'SYSTEM_POSTING',
  'YEAR_END_CLOSE',
];
