import {
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

export class UpsertBodyMeasurementDto {
  @IsString()
  @Matches(DATE_ONLY, { message: 'measuredOn must be YYYY-MM-DD' })
  measuredOn: string;

  @IsOptional()
  @IsNumber()
  @Min(20)
  @Max(500)
  weightKg?: number | null;

  @IsOptional()
  @IsNumber()
  @Min(1)
  @Max(75)
  bodyFatPct?: number | null;

  @IsOptional()
  @IsNumber()
  @Min(20)
  @Max(250)
  chestCm?: number | null;

  @IsOptional()
  @IsNumber()
  @Min(20)
  @Max(250)
  waistCm?: number | null;

  @IsOptional()
  @IsNumber()
  @Min(20)
  @Max(250)
  hipsCm?: number | null;

  @IsOptional()
  @IsNumber()
  @Min(10)
  @Max(120)
  armCm?: number | null;

  @IsOptional()
  @IsNumber()
  @Min(20)
  @Max(150)
  thighCm?: number | null;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string | null;
}

export const BODY_METRIC_KEYS = [
  'weightKg',
  'bodyFatPct',
  'chestCm',
  'waistCm',
  'hipsCm',
  'armCm',
  'thighCm',
] as const;

export type BodyMetricKey = (typeof BODY_METRIC_KEYS)[number];
