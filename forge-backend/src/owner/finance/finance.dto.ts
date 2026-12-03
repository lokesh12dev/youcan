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
import {
  BudgetPeriodType,
  FinancialAccountKind,
  InvoiceType,
  LoanMethod,
  MembershipPlanKind,
  PaymentMethodType,
  PreferredContactChannel,
  RevenueRecognitionPolicy,
  TaxMode,
} from '@prisma/client';

const INT_STR_REGEX = /^\d+$/;
const POSITIVE_INT_STR_REGEX = /^[1-9]\d*$/;
const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

// --- Banking & Reconciliation DTOs ---

export class CreateBankAccountDto {
  @IsString()
  legalEntityId!: string;

  @IsOptional()
  @IsString()
  branchId?: string | null;

  @IsString()
  @MinLength(2)
  @MaxLength(80)
  name!: string;

  @IsEnum(FinancialAccountKind)
  kind!: FinancialAccountKind;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  bankName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(24)
  maskedAccountNumber?: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  ifscCode?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  upiId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  upiPayeeName?: string;

  @IsOptional()
  @IsString()
  existingGlAccountId?: string;

  @IsOptional()
  @IsBoolean()
  isDefaultForReceipts?: boolean;
}

export class UpdateBankAccountDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  bankName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(24)
  maskedAccountNumber?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  upiId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  upiPayeeName?: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @IsBoolean()
  isDefaultForReceipts?: boolean;
}

export class CreateCashTransferDto {
  @IsString()
  legalEntityId!: string;

  @IsString()
  fromAccountId!: string;

  @IsString()
  toAccountId!: string;

  @IsString()
  @Matches(POSITIVE_INT_STR_REGEX)
  amountPaiseStr!: string;

  @IsString()
  @Matches(ISO_DATE_REGEX)
  transferDate!: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  referenceNumber?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  notes?: string;

  @IsString()
  @MinLength(6)
  @MaxLength(100)
  idempotencyKey!: string;
}

export class RecordBankCashEventDto {
  @IsString()
  legalEntityId!: string;

  @IsString()
  financialAccountId!: string;

  @IsOptional()
  @IsString()
  branchId?: string | null;

  @IsString()
  eventKind!: 'OWNER_CONTRIBUTION' | 'OWNER_DRAWING' | 'BANK_FEE' | 'BANK_INTEREST' | 'CASH_DEPOSIT' | 'CASH_WITHDRAWAL';

  @IsString()
  @Matches(POSITIVE_INT_STR_REGEX)
  amountPaiseStr!: string;

  @IsString()
  @Matches(ISO_DATE_REGEX)
  postingDate!: string;

  @IsString()
  @MinLength(3)
  @MaxLength(200)
  description!: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  referenceNumber?: string;

  @IsString()
  @MinLength(6)
  @MaxLength(100)
  idempotencyKey!: string;
}

export class StatementColumnMappingDto {
  @IsString()
  dateCol!: string;

  @IsString()
  descriptionCol!: string;

  @IsOptional()
  @IsString()
  referenceCol?: string;

  @IsOptional()
  @IsString()
  debitCol?: string;

  @IsOptional()
  @IsString()
  creditCol?: string;

  @IsOptional()
  @IsString()
  amountCol?: string;

  @IsOptional()
  @IsString()
  runningBalanceCol?: string;
}

export class ImportBankStatementDto {
  @IsString()
  legalEntityId!: string;

  @IsString()
  financialAccountId!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(120)
  fileName!: string;

  @IsString()
  dateFormat!: 'YYYY-MM-DD' | 'DD/MM/YYYY' | 'DD-MM-YYYY' | 'MM/DD/YYYY';

  @ValidateNested()
  @Type(() => StatementColumnMappingDto)
  mapping!: StatementColumnMappingDto;

  @IsString()
  @MinLength(5)
  csvContent!: string;

  @IsOptional()
  @IsBoolean()
  dryRun?: boolean;
}

export class ReconciliationMatchLinePairDto {
  @IsString()
  statementLineId!: string;

  @IsString()
  journalLineId!: string;

  @IsString()
  @Matches(POSITIVE_INT_STR_REGEX)
  matchedAmountPaiseStr!: string;
}

export class CreateReconciliationMatchDto {
  @IsString()
  legalEntityId!: string;

  @IsString()
  financialAccountId!: string;

  @IsOptional()
  @IsString()
  reconciliationId?: string;

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => ReconciliationMatchLinePairDto)
  pairs!: ReconciliationMatchLinePairDto[];

  @IsOptional()
  @IsString()
  @MaxLength(200)
  matchReason?: string;
}

export class UnmatchReconciliationDto {
  @IsString()
  @MinLength(5)
  @MaxLength(250)
  reason!: string;
}

export class FinalizeReconciliationDto {
  @IsString()
  legalEntityId!: string;

  @IsString()
  financialAccountId!: string;

  @IsString()
  @Matches(ISO_DATE_REGEX)
  statementStartDate!: string;

  @IsString()
  @Matches(ISO_DATE_REGEX)
  statementEndDate!: string;

  @IsString()
  @Matches(/^-?\d+$/)
  statementClosingBalancePaiseStr!: string;
}

// --- Client & Membership DTOs ---

export class CreateCustomerDto {
  @IsOptional()
  @IsString()
  homeBranchId?: string | null;

  @IsString()
  @MinLength(2)
  @MaxLength(120)
  fullName!: string;

  @IsOptional()
  @IsString()
  @MaxLength(24)
  phone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  email?: string;

  @IsOptional()
  @IsString()
  photoAttachmentId?: string;

  @IsOptional()
  @IsString()
  @Matches(ISO_DATE_REGEX)
  joiningDate?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  membershipInterest?: string;

  @IsOptional()
  @IsString()
  assignedTrainerUserId?: string;

  @IsOptional()
  @IsEnum(PreferredContactChannel)
  preferredContact?: PreferredContactChannel;

  @IsOptional()
  @IsBoolean()
  communicationConsent?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;

  @IsOptional()
  @IsString()
  linkedUserId?: string;
}

export class UpdateCustomerDto {
  @IsOptional()
  @IsString()
  homeBranchId?: string | null;

  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  fullName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(24)
  phone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  email?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  membershipInterest?: string;

  @IsOptional()
  @IsString()
  assignedTrainerUserId?: string | null;

  @IsOptional()
  @IsEnum(PreferredContactChannel)
  preferredContact?: PreferredContactChannel;

  @IsOptional()
  @IsBoolean()
  communicationConsent?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;

  @IsOptional()
  @IsString()
  linkedUserId?: string | null;

  @IsOptional()
  @IsString()
  status?: 'ACTIVE' | 'ARCHIVED';
}

export class CreateCommitmentDto {
  @IsOptional()
  @IsString()
  invoiceId?: string;

  @IsOptional()
  @IsString()
  assignedEmployeeId?: string;

  @IsString()
  @Matches(ISO_DATE_REGEX)
  promisedDate!: string;

  @IsString()
  @Matches(POSITIVE_INT_STR_REGEX)
  promisedAmountPaiseStr!: string;

  @IsString()
  @MinLength(3)
  @MaxLength(300)
  note!: string;
}

export class CreateMembershipPlanDto {
  @IsString()
  legalEntityId!: string;

  @IsOptional()
  @IsString()
  branchId?: string | null;

  @IsString()
  @MinLength(2)
  @MaxLength(24)
  code!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name!: string;

  @IsEnum(MembershipPlanKind)
  planKind!: MembershipPlanKind;

  @IsInt()
  @Min(1)
  @Max(3650)
  durationDays!: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(120)
  durationMonths?: number;

  @IsString()
  @Matches(INT_STR_REGEX)
  pricePaiseStr!: string;

  @IsOptional()
  @IsString()
  @Matches(INT_STR_REGEX)
  registrationFeePaiseStr?: string;

  @IsOptional()
  @IsString()
  taxCodeId?: string;

  @IsOptional()
  @IsEnum(TaxMode)
  taxMode?: TaxMode;

  @IsEnum(RevenueRecognitionPolicy)
  recognitionPolicy!: RevenueRecognitionPolicy;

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
  @IsInt()
  @Min(0)
  @Max(1440)
  defaultCheckinCooldownMinutes?: number;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  description?: string;
}

export class CreateMembershipContractDto {
  @IsString()
  legalEntityId!: string;

  @IsString()
  branchId!: string;

  @IsString()
  customerId!: string;

  @IsString()
  planId!: string;

  @IsString()
  @Matches(ISO_DATE_REGEX)
  startDate!: string;

  @IsOptional()
  @IsBoolean()
  createDraftInvoice?: boolean;
}

// --- Invoice, Payment, CreditNote, Refund DTOs ---

export class InvoiceLineInputDto {
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  description!: string;

  @IsOptional()
  @IsString()
  accountId?: string;

  @IsOptional()
  @IsBoolean()
  deferRevenue?: boolean;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(60)
  deferralMonths?: number;

  @IsString()
  @Matches(/^\d+(\.\d{1,4})?$/)
  quantity!: string;

  @IsString()
  @Matches(INT_STR_REGEX)
  unitPricePaiseStr!: string;

  @IsOptional()
  @IsString()
  @Matches(INT_STR_REGEX)
  discountPaiseStr?: string;

  @IsOptional()
  @IsString()
  taxCodeId?: string;

  @IsOptional()
  @IsEnum(TaxMode)
  taxMode?: TaxMode;
}

export class CreateInvoiceDto {
  @IsString()
  legalEntityId!: string;

  @IsString()
  branchId!: string;

  @IsString()
  customerId!: string;

  @IsOptional()
  @IsString()
  membershipContractId?: string;

  @IsEnum(InvoiceType)
  invoiceType!: InvoiceType;

  @IsString()
  @Matches(ISO_DATE_REGEX)
  issueDate!: string;

  @IsOptional()
  @IsString()
  @Matches(ISO_DATE_REGEX)
  serviceStartDate?: string;

  @IsOptional()
  @IsString()
  @Matches(ISO_DATE_REGEX)
  serviceEndDate?: string;

  @IsString()
  @Matches(ISO_DATE_REGEX)
  dueDate!: string;

  @IsOptional()
  @IsString()
  @MaxLength(400)
  notes?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  paymentTerms?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  idempotencyKey?: string;

  @IsOptional()
  @IsBoolean()
  postImmediately?: boolean;

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => InvoiceLineInputDto)
  lines!: InvoiceLineInputDto[];
}

export class PaymentAllocationItemDto {
  @IsString()
  invoiceId!: string;

  @IsString()
  @Matches(POSITIVE_INT_STR_REGEX)
  amountPaiseStr!: string;
}

export class RecordPaymentDto {
  @IsString()
  legalEntityId!: string;

  @IsString()
  branchId!: string;

  @IsString()
  customerId!: string;

  @IsString()
  financialAccountId!: string;

  @IsEnum(PaymentMethodType)
  paymentMethod!: PaymentMethodType;

  @IsString()
  @Matches(ISO_DATE_REGEX)
  paymentDate!: string;

  @IsString()
  @Matches(POSITIVE_INT_STR_REGEX)
  amountPaiseStr!: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  transactionReference?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  notes?: string;

  @IsOptional()
  @IsString()
  attachmentId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  idempotencyKey?: string;

  @IsOptional()
  @IsBoolean()
  verifyImmediately?: boolean;

  @IsOptional()
  @IsString()
  verificationMethod?: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => PaymentAllocationItemDto)
  allocations?: PaymentAllocationItemDto[];
}

export class VerifyPaymentDto {
  @IsString()
  @MinLength(3)
  @MaxLength(60)
  verificationMethod!: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  transactionReference?: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => PaymentAllocationItemDto)
  allocations?: PaymentAllocationItemDto[];
}

export class AllocatePaymentDto {
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => PaymentAllocationItemDto)
  allocations!: PaymentAllocationItemDto[];
}

export class CreateCreditNoteDto {
  @IsString()
  legalEntityId!: string;

  @IsString()
  branchId!: string;

  @IsString()
  customerId!: string;

  @IsOptional()
  @IsString()
  invoiceId?: string;

  @IsString()
  @Matches(ISO_DATE_REGEX)
  issueDate!: string;

  @IsString()
  @MinLength(5)
  @MaxLength(300)
  reason!: string;

  @IsString()
  @Matches(POSITIVE_INT_STR_REGEX)
  subtotalReversalPaiseStr!: string;

  @IsOptional()
  @IsString()
  @Matches(INT_STR_REGEX)
  taxReversalPaiseStr?: string;

  @IsOptional()
  @IsString()
  @Matches(INT_STR_REGEX)
  adjustsDeferredRevenuePaiseStr?: string;

  @IsOptional()
  @IsString()
  @Matches(INT_STR_REGEX)
  adjustsRecognizedRevenuePaiseStr?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  idempotencyKey?: string;

  @IsOptional()
  @IsBoolean()
  postImmediately?: boolean;
}

export class CreateRefundDto {
  @IsString()
  legalEntityId!: string;

  @IsString()
  branchId!: string;

  @IsString()
  customerId!: string;

  @IsOptional()
  @IsString()
  paymentId?: string;

  @IsOptional()
  @IsString()
  creditNoteId?: string;

  @IsString()
  financialAccountId!: string;

  @IsString()
  @Matches(ISO_DATE_REGEX)
  refundDate!: string;

  @IsString()
  @Matches(POSITIVE_INT_STR_REGEX)
  amountPaiseStr!: string;

  @IsEnum(PaymentMethodType)
  method!: PaymentMethodType;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  referenceNumber?: string;

  @IsString()
  @MinLength(5)
  @MaxLength(300)
  reason!: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  idempotencyKey?: string;

  @IsOptional()
  @IsBoolean()
  postImmediately?: boolean;
}

// --- Expenses, Suppliers, Payables, Loans & Budgets DTOs ---

export class CreateSupplierDto {
  @IsString()
  legalEntityId!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name!: string;

  @IsString()
  category!: string;

  @IsOptional()
  @IsString()
  @MaxLength(24)
  phone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  email?: string;

  @IsOptional()
  @IsString()
  @MaxLength(24)
  gstin?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  notes?: string;
}

export class CreateExpenseDto {
  @IsString()
  legalEntityId!: string;

  @IsString()
  branchId!: string;

  @IsString()
  categoryId!: string;

  @IsOptional()
  @IsString()
  supplierId?: string;

  @IsString()
  @MinLength(2)
  @MaxLength(120)
  payeeName!: string;

  @IsBoolean()
  isPaid!: boolean;

  @IsOptional()
  @IsString()
  financialAccountId?: string;

  @IsOptional()
  @IsEnum(PaymentMethodType)
  paymentMethod?: PaymentMethodType;

  @IsString()
  @Matches(ISO_DATE_REGEX)
  expenseDate!: string;

  @IsString()
  @Matches(ISO_DATE_REGEX)
  postingDate!: string;

  @IsOptional()
  @IsString()
  @Matches(ISO_DATE_REGEX)
  dueDate?: string;

  @IsString()
  @MinLength(3)
  @MaxLength(240)
  description!: string;

  @IsString()
  @Matches(POSITIVE_INT_STR_REGEX)
  amountPaiseStr!: string;

  @IsOptional()
  @IsString()
  taxCodeId?: string;

  @IsOptional()
  @IsEnum(TaxMode)
  taxMode?: TaxMode;

  @IsOptional()
  @IsString()
  attachmentId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  notes?: string;

  @IsOptional()
  @IsBoolean()
  submitAndPost?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  idempotencyKey?: string;
}

export class SettlePayableDto {
  @IsString()
  financialAccountId!: string;

  @IsString()
  @Matches(ISO_DATE_REGEX)
  paymentDate!: string;

  @IsString()
  @Matches(POSITIVE_INT_STR_REGEX)
  amountPaiseStr!: string;

  @IsEnum(PaymentMethodType)
  method!: PaymentMethodType;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  referenceNumber?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  notes?: string;

  @IsString()
  @MinLength(6)
  @MaxLength(100)
  idempotencyKey!: string;
}

export class ManualLoanScheduleItemDto {
  @IsString()
  @Matches(ISO_DATE_REGEX)
  dueDate!: string;

  @IsString()
  @Matches(INT_STR_REGEX)
  principalDuePaiseStr!: string;

  @IsString()
  @Matches(INT_STR_REGEX)
  interestDuePaiseStr!: string;
}

export class CreateLoanDto {
  @IsString()
  legalEntityId!: string;

  @IsOptional()
  @IsString()
  branchId?: string | null;

  @IsString()
  disbursementAccountId!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(120)
  lenderName!: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  purpose?: string;

  @IsEnum(LoanMethod)
  method!: LoanMethod;

  @IsString()
  repaymentFrequency!: 'MONTHLY' | 'QUARTERLY' | 'MANUAL';

  @IsString()
  @Matches(POSITIVE_INT_STR_REGEX)
  principalPaiseStr!: string;

  @IsInt()
  @Min(0)
  @Max(10000)
  interestRateBps!: number;

  @IsInt()
  @Min(1)
  @Max(360)
  termMonths!: number;

  @IsString()
  @Matches(ISO_DATE_REGEX)
  startDate!: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ManualLoanScheduleItemDto)
  manualSchedule?: ManualLoanScheduleItemDto[];

  @IsString()
  @MinLength(6)
  @MaxLength(100)
  idempotencyKey!: string;
}

export class RecordLoanRepaymentDto {
  @IsString()
  financialAccountId!: string;

  @IsOptional()
  @IsString()
  installmentId?: string;

  @IsString()
  @Matches(ISO_DATE_REGEX)
  paymentDate!: string;

  @IsString()
  @Matches(INT_STR_REGEX)
  principalPaiseStr!: string;

  @IsString()
  @Matches(INT_STR_REGEX)
  interestPaiseStr!: string;

  @IsOptional()
  @IsString()
  @Matches(INT_STR_REGEX)
  feesPaiseStr?: string;

  @IsEnum(PaymentMethodType)
  method!: PaymentMethodType;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  referenceNumber?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  notes?: string;

  @IsString()
  @MinLength(6)
  @MaxLength(100)
  idempotencyKey!: string;
}

export class BudgetLineInputDto {
  @IsOptional()
  @IsString()
  categoryId?: string;

  @IsOptional()
  @IsString()
  accountId?: string;

  @IsOptional()
  @IsString()
  branchId?: string;

  @IsString()
  @Matches(INT_STR_REGEX)
  budgetAmountPaiseStr!: string;
}

export class CreateBudgetDto {
  @IsString()
  legalEntityId!: string;

  @IsOptional()
  @IsString()
  branchId?: string;

  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name!: string;

  @IsEnum(BudgetPeriodType)
  periodType!: BudgetPeriodType;

  @IsString()
  @Matches(ISO_DATE_REGEX)
  startDate!: string;

  @IsString()
  @Matches(ISO_DATE_REGEX)
  endDate!: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  notes?: string;

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => BudgetLineInputDto)
  lines!: BudgetLineInputDto[];
}

export class UpdateBudgetDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name?: string;

  @IsOptional()
  @IsEnum(BudgetPeriodType)
  periodType?: BudgetPeriodType;

  @IsOptional()
  @IsString()
  branchId?: string | null;

  @IsOptional()
  @IsString()
  @Matches(ISO_DATE_REGEX)
  startDate?: string;

  @IsOptional()
  @IsString()
  @Matches(ISO_DATE_REGEX)
  endDate?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  notes?: string | null;

  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => BudgetLineInputDto)
  lines?: BudgetLineInputDto[];
}

export class ReasonOnlyDto {
  @IsString()
  @MinLength(5)
  @MaxLength(250)
  reason!: string;
}

export class ReversalWithDateDto {
  @IsString()
  @Matches(ISO_DATE_REGEX)
  reversalDate!: string;

  @IsString()
  @MinLength(5)
  @MaxLength(250)
  reason!: string;
}

export class CreateRecurringExpenseDto {
  @IsString()
  legalEntityId!: string;

  @IsString()
  branchId!: string;

  @IsString()
  categoryId!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(120)
  payeeName!: string;

  @IsString()
  @MinLength(3)
  @MaxLength(200)
  description!: string;

  @IsString()
  @Matches(POSITIVE_INT_STR_REGEX)
  amountPaiseStr!: string;

  @IsString()
  frequency!: 'MONTHLY' | 'QUARTERLY' | 'ANNUAL';

  @IsString()
  @Matches(ISO_DATE_REGEX)
  nextDueDate!: string;

  @IsOptional()
  @IsBoolean()
  isPaidByDefault?: boolean;
}

export class RecognizeRevenueDto {
  @IsOptional()
  @IsString()
  legalEntityId?: string;

  @IsOptional()
  @IsString()
  scheduleId?: string;

  @IsOptional()
  @IsString()
  installmentId?: string;

  @IsOptional()
  @IsString()
  @Matches(ISO_DATE_REGEX)
  upToDate?: string;
}

export class InvoiceUpiQrDto {
  @IsOptional()
  @IsString()
  financialAccountId?: string;
}

export class UpsertPaymentProviderDto {
  @IsString()
  legalEntityId!: string;

  @IsString()
  provider!: 'MOCK' | 'RAZORPAY_SANDBOX';

  @IsString()
  mode!: 'SANDBOX_DISABLED' | 'SANDBOX_TEST';

  @IsOptional()
  @IsBoolean()
  liveEnabled?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  defaultUpiId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  defaultPayeeName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  merchantKeyId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  webhookSecret?: string;
}

export class SandboxWebhookTestDto {
  @IsString()
  legalEntityId!: string;

  @IsString()
  provider!: 'MOCK' | 'RAZORPAY_SANDBOX';

  @IsString()
  @MinLength(3)
  @MaxLength(100)
  providerEventId!: string;

  @IsString()
  @MinLength(3)
  @MaxLength(80)
  eventType!: string;

  @IsString()
  @MinLength(16)
  @MaxLength(256)
  signatureHex!: string;

  @IsString()
  @MinLength(2)
  payloadJson!: string;
}
