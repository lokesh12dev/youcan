import {
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

export type IntelligenceProviderMode = 'GEMINI' | 'DETERMINISTIC_FALLBACK';
export type IntelligenceProvenance =
  | 'VERIFIED_DATA'
  | 'AI_ESTIMATE'
  | 'RECOMMENDATION';

export interface ForgeIntelligenceEnvelope<T> {
  mode: string;
  provider: IntelligenceProviderMode;
  model: string;
  language: 'en' | 'ta';
  provenance: IntelligenceProvenance;
  requiresUserConfirmation: boolean;
  disclaimer: string;
  quotaRemaining: number;
  cached: boolean;
  generatedAt: string;
  data: T;
}

export class ClientAssistantRequestDto {
  @IsString()
  @MinLength(2)
  @MaxLength(1200)
  message: string;

  @IsOptional()
  @IsIn(['en', 'ta'])
  language?: 'en' | 'ta';

  @IsOptional()
  @IsArray()
  history?: Array<{ role: 'user' | 'assistant'; content: string }>;
}

export class SmartExerciseSearchDto {
  @IsString()
  @MinLength(2)
  @MaxLength(240)
  query: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  equipmentFilter?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(40)
  limit?: number;
}

export class TrainerProgramDraftDto {
  @IsString()
  @MinLength(1)
  clientId: string;

  @IsString()
  @MinLength(2)
  @MaxLength(160)
  goal: string;

  @IsInt()
  @Min(1)
  @Max(7)
  daysPerWeek: number;

  @IsOptional()
  @IsString()
  @MaxLength(240)
  equipmentAvailable?: string;

  @IsOptional()
  @IsString()
  @MaxLength(400)
  injuryOrLimitationNotes?: string;
}

export class OwnerAssistantRequestDto {
  @IsString()
  @MinLength(2)
  @MaxLength(1200)
  question: string;

  @IsOptional()
  @IsString()
  branchId?: string;
}

export interface LeadDecisionResult {
  leadId: string;
  classification:
    | 'HOT_FOLLOW_UP'
    | 'NURTURE_TRIAL'
    | 'RENEWAL_AT_RISK'
    | 'LOW_PRIORITY';
  score: number;
  confidence: number;
  recommendedNextAction: string;
  evidenceFactors: string[];
}
