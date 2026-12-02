import { BranchScopeMode, BranchStatus, OrgRoleKey, TaxMode } from '@prisma/client';
import {
  IsArray,
  IsBoolean,
  IsEmail,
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

export class CreateOrganizationDto {
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  name: string;

  @IsOptional()
  @IsString()
  @MaxLength(150)
  legalBusinessName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  businessAddress?: string;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  brandTagline?: string;

  @IsOptional()
  @IsString()
  @Matches(/^#[0-9A-Fa-f]{6}$/)
  primaryAccentHex?: string;

  @IsOptional()
  @IsString()
  @MaxLength(8)
  baseCurrency?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  timezone?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(12)
  fiscalYearStartMonth?: number;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  taxRegistrationNumber?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  initialBranchName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  initialBranchCode?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  initialBranchAddress?: string;
}

export class UpdateOrganizationDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(150)
  legalBusinessName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  businessAddress?: string;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  brandTagline?: string;

  @IsOptional()
  @IsString()
  @Matches(/^#[0-9A-Fa-f]{6}$/)
  primaryAccentHex?: string;

  @IsOptional()
  @IsString()
  @MaxLength(8)
  baseCurrency?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  timezone?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(12)
  fiscalYearStartMonth?: number;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  taxRegistrationNumber?: string;
}

export class CreateLegalEntityDto {
  @IsString()
  @MinLength(2)
  @MaxLength(140)
  legalName: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  billingAddress?: string;

  @IsOptional()
  @IsString()
  @MaxLength(16)
  stateCode?: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  pan?: string;

  @IsOptional()
  @IsString()
  @MaxLength(24)
  gstin?: string;

  @IsOptional()
  @IsBoolean()
  taxRegistered?: boolean;

  @IsOptional()
  @IsEnum(TaxMode)
  defaultTaxMode?: TaxMode;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(10000)
  defaultTaxRateBps?: number;
}

export class CreateBranchDto {
  @IsString()
  @MinLength(2)
  @MaxLength(24)
  code: string;

  @IsString()
  @MinLength(2)
  @MaxLength(100)
  name: string;

  @IsOptional()
  @IsString()
  legalEntityId?: string;

  @IsOptional()
  @IsString()
  directoryGymId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  address?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  locality?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  city?: string;

  @IsOptional()
  @IsString()
  @MaxLength(16)
  stateCode?: string;

  @IsOptional()
  @IsString()
  @MaxLength(16)
  pinCode?: string;

  @IsOptional()
  @IsString()
  @MaxLength(24)
  phone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  timezone?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(10000)
  maxCapacity?: number;
}

export class UpdateBranchDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  address?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  locality?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  city?: string;

  @IsOptional()
  @IsString()
  @MaxLength(16)
  stateCode?: string;

  @IsOptional()
  @IsString()
  @MaxLength(16)
  pinCode?: string;

  @IsOptional()
  @IsString()
  @MaxLength(24)
  phone?: string;

  @IsOptional()
  @IsEnum(BranchStatus)
  status?: BranchStatus;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(10000)
  maxCapacity?: number;
}

export class AssignRoleMembershipDto {
  @IsOptional()
  @IsString()
  userId?: string;

  @IsOptional()
  @IsEmail()
  email?: string;

  @IsEnum(OrgRoleKey)
  role: OrgRoleKey;

  @IsOptional()
  @IsEnum(BranchScopeMode)
  scopeMode?: BranchScopeMode;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  branchIds?: string[];
}
