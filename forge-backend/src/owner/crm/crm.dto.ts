import { Type } from 'class-transformer';
import {
  Allow,
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsObject,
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
  CrmActivityKind,
  CrmAssignmentStrategy,
  CrmContactMethodKind,
  CrmContactType,
  CrmCustomFieldType,
  CrmInboundChannel,
  CrmPipelineServiceKind,
  CrmPriority,
  CrmStageCategory,
  CrmTaskStatus,
  CrmTaskType,
  CrmTrialStatus,
  CrmTrialType,
  CrmSourceCategory,
  PreferredContactChannel,
  TaxMode,
} from '@prisma/client';

const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const INT_STR_REGEX = /^\d+$/;

export class CreateCrmContactDto {
  @IsOptional()
  @IsString()
  branchId?: string;

  @IsOptional()
  @IsString()
  customerId?: string;

  @IsOptional()
  @IsEnum(CrmContactType)
  contactType?: CrmContactType;

  @IsString()
  @MinLength(1)
  @MaxLength(120)
  fullName!: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  phone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  email?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  companyName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  preferredLanguage?: string;

  @IsOptional()
  @IsEnum(PreferredContactChannel)
  preferredChannel?: PreferredContactChannel;

  @IsOptional()
  @IsEnum(CrmSourceCategory)
  sourceChannelOrigin?: CrmSourceCategory;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;
}

export class UpdateCrmContactDto {
  @IsOptional()
  @IsString()
  branchId?: string;

  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  fullName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  phone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  email?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  companyName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  preferredLanguage?: string;

  @IsOptional()
  @IsEnum(PreferredContactChannel)
  preferredChannel?: PreferredContactChannel;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;

  @IsOptional()
  @IsInt()
  expectedVersion?: number;
}

export class AddCrmContactMethodDto {
  @IsEnum(CrmContactMethodKind)
  kind!: CrmContactMethodKind;

  @IsString()
  @MinLength(2)
  @MaxLength(120)
  rawValue!: string;

  @IsOptional()
  @IsBoolean()
  isPrimary?: boolean;

  @IsOptional()
  @IsBoolean()
  isVerified?: boolean;
}

export class LinkCrmContactRelationshipDto {
  @IsString()
  relatedContactId!: string;

  @IsIn(['SPOUSE', 'PARENT', 'CHILD', 'CORPORATE_HR', 'REFERRER', 'FRIEND', 'OTHER'])
  relationLabel!: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  notes?: string;
}

export class MergeCrmEntitiesDto {
  @IsString()
  primaryId!: string;

  @IsString()
  secondaryId!: string;

  @IsString()
  @MinLength(3)
  @MaxLength(300)
  reason!: string;
}

export class CreateCrmLeadDto {
  @IsString()
  branchId!: string;

  @IsOptional()
  @IsString()
  contactId?: string;

  @IsOptional()
  @IsString()
  customerId?: string;

  @IsOptional()
  @IsString()
  pipelineId?: string;

  @IsOptional()
  @IsString()
  stageId?: string;

  @IsOptional()
  @IsString()
  assignedToUserId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  fullName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  phone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  email?: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  preferredLanguage?: string;

  @IsOptional()
  @IsEnum(PreferredContactChannel)
  preferredChannel?: PreferredContactChannel;

  @IsOptional()
  @IsEnum(CrmSourceCategory)
  source?: CrmSourceCategory;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  sourceReference?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  campaignName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  referralRef?: string;

  @IsOptional()
  @IsString()
  @MaxLength(150)
  membershipInterest?: string;

  @IsOptional()
  @IsBoolean()
  ptInterest?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  preferredLocation?: string;

  @IsOptional()
  @IsString()
  @Matches(ISO_DATE_REGEX)
  preferredJoiningDate?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  budgetNote?: string;

  @IsOptional()
  @IsString()
  @Matches(INT_STR_REGEX)
  estimatedValuePaiseStr?: string;

  @IsOptional()
  @IsEnum(CrmPriority)
  priority?: CrmPriority;

  @IsOptional()
  @IsString()
  nextFollowUpAtIso?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  tagIds?: string[];

  @IsOptional()
  @IsBoolean()
  autoClassify?: boolean;

  @IsOptional()
  @IsBoolean()
  autoAssign?: boolean;

  @IsOptional()
  @IsBoolean()
  marketingConsent?: boolean;
}

export class UpdateCrmLeadDto {
  @IsOptional()
  @IsString()
  branchId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  fullName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  phone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  email?: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  preferredLanguage?: string;

  @IsOptional()
  @IsEnum(PreferredContactChannel)
  preferredChannel?: PreferredContactChannel;

  @IsOptional()
  @IsString()
  @MaxLength(150)
  membershipInterest?: string;

  @IsOptional()
  @IsBoolean()
  ptInterest?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  preferredLocation?: string;

  @IsOptional()
  @IsString()
  @Matches(ISO_DATE_REGEX)
  preferredJoiningDate?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  budgetNote?: string;

  @IsOptional()
  @IsString()
  @Matches(INT_STR_REGEX)
  estimatedValuePaiseStr?: string;

  @IsOptional()
  @IsEnum(CrmPriority)
  priority?: CrmPriority;

  @IsOptional()
  @IsString()
  nextFollowUpAtIso?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;

  @IsOptional()
  @IsInt()
  expectedVersion?: number;
}

export class AssignCrmLeadDto {
  @IsString()
  assignedToUserId!: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  reason?: string;

  @IsOptional()
  @IsInt()
  expectedVersion?: number;
}

export class MoveCrmStageDto {
  @IsString()
  toStageId!: string;

  @IsOptional()
  @IsInt()
  expectedVersion?: number;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  reason?: string;

  @IsOptional()
  @IsString()
  lostReasonId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  idempotencyKey?: string;
}

export class BulkAssignLeadsDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @IsString({ each: true })
  leadIds!: string[];

  @IsString()
  assignedToUserId!: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  reason?: string;
}

export class MarkLeadLostDto {
  @IsString()
  lostReasonId!: string;

  @IsOptional()
  @IsString()
  @MaxLength(400)
  detail?: string;

  @IsOptional()
  @IsInt()
  expectedVersion?: number;
}

export class DisqualifyLeadDto {
  @IsString()
  @MinLength(3)
  @MaxLength(300)
  reason!: string;
}

export class CreateCrmPipelineDto {
  @IsString()
  @MinLength(2)
  @MaxLength(40)
  code!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(80)
  name!: string;

  @IsEnum(CrmPipelineServiceKind)
  serviceKind!: CrmPipelineServiceKind;

  @IsOptional()
  @IsBoolean()
  isDefault?: boolean;
}

export class CreateCrmStageDto {
  @IsString()
  @MinLength(2)
  @MaxLength(40)
  code!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(80)
  name!: string;

  @IsInt()
  @Min(1)
  @Max(100)
  displayOrder!: number;

  @IsOptional()
  @IsString()
  @MaxLength(16)
  colorHex?: string;

  @IsEnum(CrmStageCategory)
  category!: CrmStageCategory;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100)
  probabilityPct?: number;

  @IsOptional()
  @IsInt()
  @Min(5)
  @Max(43200)
  slaMinutes?: number;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  requiredFields?: string[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  allowedFromStageIds?: string[];
}

export class UpdateCrmStageDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  name?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100)
  displayOrder?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100)
  probabilityPct?: number;

  @IsOptional()
  @IsInt()
  @Min(5)
  @Max(43200)
  slaMinutes?: number;

  @IsOptional()
  @IsBoolean()
  isArchived?: boolean;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  requiredFields?: string[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  allowedFromStageIds?: string[];
}

export class ReorderCrmStagesDto {
  @IsArray()
  @ArrayMinSize(1)
  @IsString({ each: true })
  stageIds!: string[];
}

export class CreateCrmDealDto {
  @IsOptional()
  @IsString()
  legalEntityId?: string;

  @IsString()
  branchId!: string;

  @IsString()
  contactId!: string;

  @IsOptional()
  @IsString()
  leadId?: string;

  @IsOptional()
  @IsString()
  customerId?: string;

  @IsOptional()
  @IsString()
  pipelineId?: string;

  @IsOptional()
  @IsString()
  stageId?: string;

  @IsString()
  @MinLength(2)
  @MaxLength(150)
  dealName!: string;

  @IsEnum(CrmPipelineServiceKind)
  serviceKind!: CrmPipelineServiceKind;

  @IsOptional()
  @IsString()
  interestedPlanId?: string;

  @IsOptional()
  @IsString()
  interestedPackageId?: string;

  @IsString()
  @Matches(INT_STR_REGEX)
  estimatedValuePaiseStr!: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100)
  probabilityPct?: number;

  @IsOptional()
  @IsString()
  @Matches(ISO_DATE_REGEX)
  expectedCloseDate?: string;

  @IsOptional()
  @IsEnum(CrmPriority)
  priority?: CrmPriority;

  @IsOptional()
  @IsString()
  assignedToUserId?: string;
}

export class UpdateCrmDealDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(150)
  dealName?: string;

  @IsOptional()
  @IsString()
  @Matches(INT_STR_REGEX)
  estimatedValuePaiseStr?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100)
  probabilityPct?: number;

  @IsOptional()
  @IsString()
  @Matches(ISO_DATE_REGEX)
  expectedCloseDate?: string;

  @IsOptional()
  @IsEnum(CrmPriority)
  priority?: CrmPriority;

  @IsOptional()
  @IsString()
  assignedToUserId?: string;

  @IsOptional()
  @IsInt()
  expectedVersion?: number;
}

export class CreateCrmActivityDto {
  @IsOptional()
  @IsString()
  contactId?: string;

  @IsOptional()
  @IsString()
  leadId?: string;

  @IsOptional()
  @IsString()
  dealId?: string;

  @IsOptional()
  @IsString()
  customerId?: string;

  @IsEnum(CrmActivityKind)
  kind!: CrmActivityKind;

  @IsString()
  @MinLength(2)
  @MaxLength(200)
  summary!: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  detail?: string;
}

export class CreateCrmTaskDto {
  @IsString()
  branchId!: string;

  @IsOptional()
  @IsString()
  leadId?: string;

  @IsOptional()
  @IsString()
  dealId?: string;

  @IsOptional()
  @IsString()
  contactId?: string;

  @IsOptional()
  @IsString()
  customerId?: string;

  @IsEnum(CrmTaskType)
  taskType!: CrmTaskType;

  @IsString()
  @MinLength(2)
  @MaxLength(160)
  title!: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  description?: string;

  @IsOptional()
  @IsString()
  assignedToUserId?: string;

  @IsOptional()
  @IsEnum(CrmPriority)
  priority?: CrmPriority;

  @IsString()
  dueAtIso!: string;

  @IsOptional()
  @IsString()
  remindAtIso?: string;
}

export class UpdateCrmTaskDto {
  @IsOptional()
  @IsEnum(CrmTaskStatus)
  status?: CrmTaskStatus;

  @IsOptional()
  @IsString()
  assignedToUserId?: string;

  @IsOptional()
  @IsString()
  dueAtIso?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  completionNotes?: string;
}

export class CreateCrmTrialDto {
  @IsOptional()
  @IsString()
  legalEntityId?: string;

  @IsString()
  branchId!: string;

  @IsString()
  leadId!: string;

  @IsEnum(CrmTrialType)
  trialType!: CrmTrialType;

  @IsOptional()
  @IsString()
  assignedStaffUserId?: string;

  @IsString()
  scheduledStartIso!: string;

  @IsInt()
  @Min(15)
  @Max(240)
  durationMinutes!: number;

  @IsOptional()
  @IsString()
  @Matches(INT_STR_REGEX)
  paidTrialFeePaiseStr?: string;

  @IsOptional()
  @IsBoolean()
  issueTemporaryPass?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;
}

export class UpdateCrmTrialStatusDto {
  @IsEnum(CrmTrialStatus)
  status!: CrmTrialStatus;

  @IsOptional()
  @IsString()
  scheduledStartIso?: string;

  @IsOptional()
  @IsInt()
  @Min(15)
  @Max(240)
  durationMinutes?: number;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;

  @IsOptional()
  @IsBoolean()
  advanceLeadStage?: boolean;
}

export class QuotationLineInputDto {
  @IsIn(['MEMBERSHIP_PLAN', 'PT_PACKAGE', 'GROUP_CLASS', 'CUSTOM_SERVICE'])
  itemType!: string;

  @IsOptional()
  @IsString()
  membershipPlanId?: string;

  @IsOptional()
  @IsString()
  trainingPackageId?: string;

  @IsString()
  @MinLength(2)
  @MaxLength(200)
  description!: string;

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

export class CreateCrmQuotationDto {
  @IsOptional()
  @IsString()
  legalEntityId?: string;

  @IsString()
  branchId!: string;

  @IsOptional()
  @IsString()
  leadId?: string;

  @IsOptional()
  @IsString()
  dealId?: string;

  @IsString()
  contactId!: string;

  @IsOptional()
  @IsString()
  customerId?: string;

  @IsString()
  @Matches(ISO_DATE_REGEX)
  issueDate!: string;

  @IsString()
  @Matches(ISO_DATE_REGEX)
  expiryDate!: string;

  @IsOptional()
  @IsEnum(TaxMode)
  taxMode?: TaxMode;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  terms?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(30)
  @ValidateNested({ each: true })
  @Type(() => QuotationLineInputDto)
  lines!: QuotationLineInputDto[];
}

export class ConvertCrmLeadDto {
  @IsString()
  @MinLength(6)
  @MaxLength(100)
  idempotencyKey!: string;

  @IsOptional()
  @IsString()
  legalEntityId?: string;

  @IsOptional()
  @IsString()
  branchId?: string;

  @IsOptional()
  @IsString()
  dealId?: string;

  @IsOptional()
  @IsString()
  quotationId?: string;

  @IsOptional()
  @IsString()
  existingCustomerId?: string;

  @IsIn(['MEMBERSHIP', 'PT_PACKAGE', 'INVOICE_ONLY'])
  conversionKind!: 'MEMBERSHIP' | 'PT_PACKAGE' | 'INVOICE_ONLY';

  @IsOptional()
  @IsString()
  membershipPlanId?: string;

  @IsOptional()
  @IsString()
  trainingPackageId?: string;

  @IsOptional()
  @IsString()
  assignedTrainerUserId?: string;

  @IsString()
  @Matches(ISO_DATE_REGEX)
  startDate!: string;

  @IsOptional()
  @IsBoolean()
  postInvoice?: boolean;

  @IsOptional()
  @IsString()
  financialAccountId?: string;

  @IsOptional()
  @IsString()
  @Matches(INT_STR_REGEX)
  initialPaymentPaiseStr?: string;

  @IsOptional()
  @IsIn(['UPI', 'CASH', 'BANK_TRANSFER', 'CARD'])
  initialPaymentMethod?: 'UPI' | 'CASH' | 'BANK_TRANSFER' | 'CARD';
}

export class SimulateInboundEnquiryDto {
  @IsEnum(CrmInboundChannel)
  channel!: CrmInboundChannel;

  @IsOptional()
  @IsString()
  branchId?: string;

  @IsString()
  @MinLength(2)
  @MaxLength(100)
  channelAccountId!: string;

  @IsString()
  @MinLength(3)
  @MaxLength(120)
  providerEventId!: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  providerMessageId?: string;

  @IsString()
  @MinLength(2)
  @MaxLength(120)
  senderRawId!: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  senderDisplayName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  messageType?: string;

  @IsString()
  @MinLength(1)
  @MaxLength(2000)
  bodyText!: string;

  @IsOptional()
  @IsString()
  eventTimestampIso?: string;
}

export class ClassifyTextDto {
  @IsString()
  @MinLength(1)
  @MaxLength(2000)
  text!: string;

  @IsOptional()
  @IsString()
  leadId?: string;
}

export class UpdateCrmConsentDto {
  @IsOptional()
  @IsString()
  contactId?: string;

  @IsOptional()
  @IsString()
  customerId?: string;

  @IsOptional()
  @IsBoolean()
  operationalOptIn?: boolean;

  @IsOptional()
  @IsBoolean()
  membershipRemindersOptIn?: boolean;

  @IsOptional()
  @IsBoolean()
  paymentNoticesOptIn?: boolean;

  @IsOptional()
  @IsBoolean()
  trialFollowUpOptIn?: boolean;

  @IsOptional()
  @IsBoolean()
  promotionalOptIn?: boolean;

  @IsOptional()
  @IsEnum(PreferredContactChannel)
  preferredChannel?: PreferredContactChannel;

  @IsOptional()
  @IsBoolean()
  globalOptOut?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  consentSource?: string;
}

export class UpsertCrmTagDto {
  @IsString()
  @MinLength(2)
  @MaxLength(40)
  code!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(60)
  label!: string;

  @IsOptional()
  @IsString()
  @MaxLength(16)
  colorHex?: string;
}

export class UpsertCustomFieldDefDto {
  @IsIn(['LEAD', 'CONTACT', 'DEAL'])
  targetEntity!: 'LEAD' | 'CONTACT' | 'DEAL';

  @IsString()
  @Matches(/^[a-z][a-z0-9_]{1,40}$/)
  fieldKey!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(80)
  label!: string;

  @IsEnum(CrmCustomFieldType)
  fieldType!: CrmCustomFieldType;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  options?: string[];

  @IsOptional()
  @IsBoolean()
  isRequired?: boolean;

  @IsOptional()
  @IsInt()
  displayOrder?: number;
}

export class SetCustomFieldValuesDto {
  @IsIn(['LEAD', 'CONTACT', 'DEAL'])
  entityType!: 'LEAD' | 'CONTACT' | 'DEAL';

  @IsString()
  entityId!: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CustomFieldValueEntryDto)
  values!: CustomFieldValueEntryDto[];
}

export class CustomFieldValueEntryDto {
  @IsString()
  definitionId!: string;

  @Allow()
  @IsOptional()
  value?: unknown;
}

export class CreateCrmSavedViewDto {
  @IsIn(['LEAD', 'CONTACT', 'DEAL', 'TASK'])
  targetEntity!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(80)
  name!: string;

  @IsString()
  filtersJson!: string;

  @IsOptional()
  @IsString()
  columnsJson?: string;

  @IsOptional()
  @IsBoolean()
  isShared?: boolean;
}

export class UpsertAssignmentRuleDto {
  @IsOptional()
  @IsString()
  branchId?: string;

  @IsString()
  @MinLength(2)
  @MaxLength(80)
  name!: string;

  @IsEnum(CrmAssignmentStrategy)
  strategy!: CrmAssignmentStrategy;

  @IsOptional()
  @IsEnum(CrmPipelineServiceKind)
  serviceKind?: CrmPipelineServiceKind;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  language?: string;

  @IsArray()
  @ArrayMinSize(1)
  @IsString({ each: true })
  eligibleUserIds!: string[];
}

export class UpsertCrmAutomationRuleDto {
  @IsOptional()
  @IsString()
  branchId?: string;

  @IsString()
  @MinLength(2)
  @MaxLength(80)
  name!: string;

  @IsString()
  triggerEvent!: string;

  @IsOptional()
  @IsObject()
  conditions?: Record<string, unknown>;

  @IsArray()
  @ArrayMinSize(1)
  @IsObject({ each: true })
  actions!: Array<Record<string, unknown>>;

  @IsOptional()
  @IsObject()
  stopConditions?: Record<string, unknown>;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class CreateCrmSourceDto {
  @IsOptional()
  @IsString()
  branchId?: string;

  @IsString()
  @MinLength(2)
  @MaxLength(40)
  code!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(80)
  name!: string;

  @IsEnum(CrmSourceCategory)
  category!: CrmSourceCategory;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  defaultCampaign?: string;
}

export class UpsertClassificationRuleDto {
  @IsString()
  @MinLength(2)
  @MaxLength(40)
  code!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(80)
  name!: string;

  @IsOptional()
  @IsString()
  languageHint?: string;

  @IsString()
  intentCategory!: string;

  @IsArray()
  @ArrayMinSize(1)
  @IsString({ each: true })
  patterns!: string[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  suggestedTags?: string[];

  @IsOptional()
  @IsString()
  suggestedAction?: string;

  @IsOptional()
  @IsInt()
  @Min(10)
  @Max(100)
  ruleStrengthPct?: number;
}

export class UpsertSlaPolicyDto {
  @IsOptional()
  @IsString()
  branchId?: string;

  @IsString()
  @MinLength(2)
  @MaxLength(80)
  name!: string;

  @IsOptional()
  @IsString()
  stageId?: string;

  @IsOptional()
  @IsEnum(CrmPriority)
  priority?: CrmPriority;

  @IsInt()
  @Min(5)
  @Max(10080)
  firstResponseMins!: number;

  @IsInt()
  @Min(1)
  @Max(720)
  nextActionHours!: number;

  @IsOptional()
  @IsBoolean()
  escalateToManager?: boolean;
}

export class UpsertBusinessHoursDto {
  @IsOptional()
  @IsString()
  branchId?: string;

  @IsOptional()
  @IsString()
  timezone?: string;

  @IsObject()
  weeklyHours!: Record<string, { start: string; end: string; closed?: boolean }>;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  holidays?: string[];
}

export class ImportCrmCsvDto {
  @IsString()
  branchId!: string;

  @IsString()
  @MaxLength(120)
  fileName!: string;

  @IsString()
  csvText!: string;

  @IsOptional()
  @IsEnum(CrmSourceCategory)
  sourceCategory?: CrmSourceCategory;

  @IsOptional()
  @IsString()
  assignedToUserId?: string;

  @IsOptional()
  @IsObject()
  columnMap?: Record<string, string>;

  @IsOptional()
  @IsBoolean()
  dryRun?: boolean;
}
