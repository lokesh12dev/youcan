import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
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

export class FoodServingDto {
  @IsString()
  @MinLength(1)
  @MaxLength(60)
  label: string;

  @IsOptional()
  @IsString()
  @MaxLength(24)
  unit?: string;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.1)
  @Max(100)
  quantity?: number;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(1)
  @Max(5000)
  gramsEquivalent: number;

  @IsOptional()
  @IsBoolean()
  isDefault?: boolean;
}

export class CreateFoodItemDto {
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name: string;

  @IsString()
  @MinLength(2)
  @MaxLength(48)
  category: string;

  @IsOptional()
  @IsString()
  @MaxLength(240)
  description?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  tamilName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  brand?: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  barcode?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  aliases?: string[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  dietTags?: string[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  allergens?: string[];

  @IsNumber({ maxDecimalPlaces: 1 })
  @Min(0)
  @Max(1000)
  caloriesPer100: number;

  @IsNumber({ maxDecimalPlaces: 1 })
  @Min(0)
  @Max(100)
  proteinPer100: number;

  @IsNumber({ maxDecimalPlaces: 1 })
  @Min(0)
  @Max(100)
  carbsPer100: number;

  @IsNumber({ maxDecimalPlaces: 1 })
  @Min(0)
  @Max(100)
  fatsPer100: number;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 1 })
  @Min(0)
  @Max(100)
  fiberPer100?: number;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(8)
  @ValidateNested({ each: true })
  @Type(() => FoodServingDto)
  servings?: FoodServingDto[];
}

export class UpdateFoodItemDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name?: string;

  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(48)
  category?: string;

  @IsOptional()
  @IsString()
  @MaxLength(240)
  description?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  tamilName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  brand?: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  barcode?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  aliases?: string[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  dietTags?: string[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  allergens?: string[];

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 1 })
  @Min(0)
  @Max(1000)
  caloriesPer100?: number;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 1 })
  @Min(0)
  @Max(100)
  proteinPer100?: number;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 1 })
  @Min(0)
  @Max(100)
  carbsPer100?: number;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 1 })
  @Min(0)
  @Max(100)
  fatsPer100?: number;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 1 })
  @Min(0)
  @Max(100)
  fiberPer100?: number;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(8)
  @ValidateNested({ each: true })
  @Type(() => FoodServingDto)
  servings?: FoodServingDto[];
}

export class LogFoodDto {
  @IsOptional()
  @IsString()
  @MaxLength(80)
  clientId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  foodId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  servingId?: string;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.1)
  @Max(50)
  quantity?: number;

  @IsString()
  @MinLength(1)
  @MaxLength(32)
  mealType: string;

  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  loggedDate?: string;

  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(160)
  itemName?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(20000)
  calories?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(2000)
  proteinGrams?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(2000)
  carbsGrams?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(2000)
  fatsGrams?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(2000)
  fiberGrams?: number;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;
}

/**
 * Logs a serving of a recipe as a single consolidated diary entry. The server
 * recomputes the snapshot, so logging 2 of 4 servings records half the recipe.
 */
export class LogRecipeDto {
  @IsOptional()
  @IsString()
  @MaxLength(80)
  clientId?: string;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.25)
  @Max(20)
  servings: number;

  @IsString()
  @MinLength(1)
  @MaxLength(32)
  mealType: string;

  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  loggedDate?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;
}

export class UpdateTargetDto {
  @IsInt()
  @Min(800)
  @Max(10000)
  dailyCalories: number;

  @IsInt()
  @Min(20)
  @Max(600)
  proteinGrams: number;

  @IsInt()
  @Min(0)
  @Max(1200)
  carbsGrams: number;

  @IsInt()
  @Min(10)
  @Max(400)
  fatsGrams: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(200)
  fiberGrams?: number;

  @IsOptional()
  @IsInt()
  @Min(500)
  @Max(10000)
  waterMl?: number;

  @IsOptional()
  @IsString()
  @MaxLength(240)
  note?: string;
}

export class CalculateTargetDto {
  @IsIn(['MALE', 'FEMALE'])
  sex: 'MALE' | 'FEMALE';

  @IsInt()
  @Min(14)
  @Max(100)
  age: number;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 1 })
  @Min(120)
  @Max(230)
  heightCm?: number;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 1 })
  @Min(30)
  @Max(300)
  weightKg?: number;

  @IsIn(['SEDENTARY', 'LIGHT', 'MODERATE', 'ACTIVE', 'ATHLETE'])
  activityLevel: 'SEDENTARY' | 'LIGHT' | 'MODERATE' | 'ACTIVE' | 'ATHLETE';

  @IsIn(['LOSE', 'MAINTAIN', 'GAIN'])
  goal: 'LOSE' | 'MAINTAIN' | 'GAIN';
}

export class CreateRecipeDto {
  @IsString()
  @MinLength(3)
  @MaxLength(120)
  title: string;

  @IsString()
  @MinLength(2)
  @MaxLength(32)
  mealType: string;

  @IsOptional()
  @IsString()
  @MaxLength(400)
  description?: string;

  @IsInt()
  @Min(1)
  @Max(20)
  servings: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(600)
  prepMinutes?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(600)
  cookMinutes?: number;

  @IsString()
  @MinLength(1)
  @MaxLength(4000)
  instructions: string;

  @IsOptional()
  @IsString()
  @MaxLength(400)
  storage?: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  difficulty?: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(30)
  @ValidateNested({ each: true })
  @Type(() => RecipeIngredientDto)
  ingredients: RecipeIngredientDto[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(16)
  @IsString({ each: true })
  tags?: string[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(16)
  @IsString({ each: true })
  allergens?: string[];
}

export class RecipeIngredientDto {
  @IsString()
  @MaxLength(64)
  foodId: string;

  @IsNumber({ maxDecimalPlaces: 1 })
  @Min(1)
  @Max(3000)
  grams: number;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  label?: string;
}

export class MealPresetItemDto {
  @IsString()
  @MinLength(1)
  @MaxLength(160)
  itemName: string;

  @IsInt()
  @Min(0)
  @Max(20000)
  calories: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(2000)
  proteinGrams?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(2000)
  carbsGrams?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(2000)
  fatsGrams?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(1000)
  fiberGrams?: number;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.1)
  @Max(50)
  quantity?: number;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  servingLabel?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  source?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;
}

export class CreateMealPresetDto {
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  name: string;

  @IsString()
  @MinLength(1)
  @MaxLength(32)
  mealType: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => MealPresetItemDto)
  items: MealPresetItemDto[];
}

/**
 * Logs a diet plan's meals to the food diary for a specific date.
 * Each meal in the plan becomes a diary entry with macros derived
 * from the plan's daily totals and the meal's stated calories/protein.
 */
export class LogDietPlanDto {
  @IsOptional()
  @IsString()
  @MaxLength(80)
  clientId?: string;

  @IsString()
  @MinLength(1)
  @MaxLength(32)
  mealType: string;

  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  loggedDate?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;
}
