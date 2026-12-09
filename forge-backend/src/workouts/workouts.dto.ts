import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsISO8601,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';

export const WORKOUT_CATEGORIES = [
  'PUSH',
  'PULL',
  'LEGS',
  'FULL_BODY',
  'CARDIO',
  'REST',
] as const;

export const PLAN_SPLIT_TYPES = [
  'PUSH',
  'PULL',
  'LEGS',
  'FULL_BODY',
  'CARDIO',
  'CUSTOM',
] as const;

export const WORKOUT_STATUSES = [
  'PLANNED',
  'IN_PROGRESS',
  'COMPLETED',
  'REST',
] as const;

export const SET_TYPES = ['WARMUP', 'WORKING', 'DROP', 'FAILURE'] as const;

export class PlanExerciseInputDto {
  @IsOptional()
  @IsString()
  @MaxLength(80)
  exerciseId?: string;

  @IsString()
  @MinLength(1)
  @MaxLength(160)
  exerciseName: string;

  @IsInt()
  @Min(1)
  @Max(20)
  targetSets: number;

  @IsInt()
  @Min(1)
  @Max(200)
  targetReps: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(200)
  targetRepsMax?: number;

  @IsOptional()
  @IsString()
  @Matches(/^\d{1,2}(-\d{1,2}){0,3}$/)
  @MaxLength(20)
  tempo?: string;

  @IsOptional()
  @IsNumber()
  @Min(1)
  @Max(10)
  targetRpe?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(10)
  targetRir?: number;

  @IsInt()
  @Min(0)
  @Max(600)
  restSeconds: number;

  @IsOptional()
  @IsString()
  @MaxLength(400)
  notes?: string;
}

export class UpsertWorkoutPlanDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  clientId?: string;

  @IsString()
  @MinLength(1)
  @MaxLength(120)
  name: string;

  @IsIn([...PLAN_SPLIT_TYPES])
  splitType: (typeof PLAN_SPLIT_TYPES)[number];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(7)
  @IsInt({ each: true })
  @Min(1, { each: true })
  @Max(7, { each: true })
  scheduledWeekdays?: number[];

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;

  @IsArray()
  @ArrayMaxSize(40)
  @ValidateNested({ each: true })
  @Type(() => PlanExerciseInputDto)
  exercises: PlanExerciseInputDto[];
}

export class UpdateWorkoutPlanDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  name?: string;

  @IsOptional()
  @IsIn([...PLAN_SPLIT_TYPES])
  splitType?: (typeof PLAN_SPLIT_TYPES)[number];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(7)
  @IsInt({ each: true })
  @Min(1, { each: true })
  @Max(7, { each: true })
  scheduledWeekdays?: number[];

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(40)
  @ValidateNested({ each: true })
  @Type(() => PlanExerciseInputDto)
  exercises?: PlanExerciseInputDto[];
}

export class WorkoutSetInputDto {
  @IsInt()
  @Min(1)
  @Max(50)
  setNumber: number;

  @IsIn([...SET_TYPES])
  setType: (typeof SET_TYPES)[number];

  @IsNumber()
  @Min(0)
  @Max(1000)
  weightKg: number;

  @IsInt()
  @Min(0)
  @Max(500)
  reps: number;

  @IsOptional()
  @IsNumber()
  @Min(1)
  @Max(10)
  rpe?: number;

  @IsBoolean()
  completed: boolean;

  @IsOptional()
  @IsISO8601()
  completedAt?: string;
}

export class WorkoutExerciseInputDto {
  @IsOptional()
  @IsString()
  @MaxLength(80)
  exerciseId?: string;

  @IsString()
  @MinLength(1)
  @MaxLength(160)
  exerciseName: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(600)
  restSeconds?: number;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;

  @IsArray()
  @ArrayMaxSize(30)
  @ValidateNested({ each: true })
  @Type(() => WorkoutSetInputDto)
  sets: WorkoutSetInputDto[];
}

export class UpsertWorkoutSessionDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  clientId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  planId?: string;

  @IsString()
  @MinLength(1)
  @MaxLength(120)
  title: string;

  @IsIn([...WORKOUT_CATEGORIES])
  category: (typeof WORKOUT_CATEGORIES)[number];

  @IsIn([...WORKOUT_STATUSES])
  status: (typeof WORKOUT_STATUSES)[number];

  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  workoutDate: string;

  @IsOptional()
  @IsISO8601()
  startedAt?: string;

  @IsOptional()
  @IsISO8601()
  completedAt?: string;

  @IsInt()
  @Min(0)
  @Max(86400)
  durationSeconds: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(10000)
  estimatedCaloriesBurned?: number;

  @IsOptional()
  @IsNumber()
  @Min(25)
  @Max(300)
  bodyWeightKg?: number;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;

  @IsArray()
  @ArrayMaxSize(40)
  @ValidateNested({ each: true })
  @Type(() => WorkoutExerciseInputDto)
  exercises: WorkoutExerciseInputDto[];
}

export class UpdateWorkoutSessionDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  title?: string;

  @IsOptional()
  @IsIn([...WORKOUT_CATEGORIES])
  category?: (typeof WORKOUT_CATEGORIES)[number];

  @IsOptional()
  @IsIn([...WORKOUT_STATUSES])
  status?: (typeof WORKOUT_STATUSES)[number];

  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  workoutDate?: string;

  @IsOptional()
  @IsISO8601()
  startedAt?: string;

  @IsOptional()
  @IsISO8601()
  completedAt?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(86400)
  durationSeconds?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(10000)
  estimatedCaloriesBurned?: number;

  @IsOptional()
  @IsNumber()
  @Min(25)
  @Max(300)
  bodyWeightKg?: number;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(40)
  @ValidateNested({ each: true })
  @Type(() => WorkoutExerciseInputDto)
  exercises?: WorkoutExerciseInputDto[];
}
