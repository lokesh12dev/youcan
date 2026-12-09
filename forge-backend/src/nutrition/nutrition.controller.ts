import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min } from 'class-validator';
import { AuthenticatedUser, CurrentUser } from '../auth/decorators';
import {
  CalculateTargetDto,
  CreateFoodItemDto,
  CreateMealPresetDto,
  CreateRecipeDto,
  LogDietPlanDto,
  LogFoodDto,
  LogRecipeDto,
  UpdateFoodItemDto,
  UpdateTargetDto,
} from './nutrition.dto';
import { NutritionService } from './nutrition.service';

class LogWaterDto {
  @IsOptional()
  @IsString()
  @MaxLength(80)
  clientId?: string;

  @IsInt()
  @Min(25)
  @Max(5000)
  amountMl: number;

  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  loggedDate?: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  intakeType?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  bottlePreset?: string;
}

@Controller('nutrition')
export class NutritionController {
  constructor(private readonly nutrition: NutritionService) {}

  @Get('foods')
  searchFoods(
    @CurrentUser() user: AuthenticatedUser,
    @Query('q') q?: string,
    @Query('category') category?: string,
    @Query('tag') tag?: string,
    @Query('mine') mine?: string,
    @Query('limit') limit?: string,
    @Query('offset') offset?: string,
  ) {
    const parsedLimit = Number(limit ?? '30');
    const parsedOffset = Number(offset ?? '0');
    return this.nutrition.searchFoods(user, {
      q,
      category,
      tag,
      mine: mine === 'true',
      limit: Number.isFinite(parsedLimit) ? Math.min(Math.max(Math.trunc(parsedLimit), 1), 50) : 30,
      offset: Number.isFinite(parsedOffset) ? Math.min(Math.max(Math.trunc(parsedOffset), 0), 2000) : 0,
    });
  }

  @Get('categories')
  categories(@CurrentUser() user: AuthenticatedUser) {
    return this.nutrition.categories(user);
  }

  @Get('favorites')
  favourites(@CurrentUser() user: AuthenticatedUser) {
    return this.nutrition.listFavourites(user);
  }

  @Post('favorites/:foodId')
  addFavourite(@CurrentUser() user: AuthenticatedUser, @Param('foodId') foodId: string) {
    return this.nutrition.addFavourite(user, foodId);
  }

  @Delete('favorites/:foodId')
  removeFavourite(@CurrentUser() user: AuthenticatedUser, @Param('foodId') foodId: string) {
    return this.nutrition.removeFavourite(user, foodId);
  }

  @Get('foods/:id')
  food(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.nutrition.getFood(user, id);
  }

  @Post('foods')
  createFood(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateFoodItemDto) {
    return this.nutrition.createFood(user, dto);
  }

  @Patch('foods/:id')
  updateFood(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: UpdateFoodItemDto,
  ) {
    return this.nutrition.updateFood(user, id, dto);
  }

  @Delete('foods/:id')
  deleteFood(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.nutrition.deleteFood(user, id);
  }

  @Get('day')
  day(@CurrentUser() user: AuthenticatedUser, @Query('date') date?: string) {
    return this.nutrition.getDay(user, date);
  }

  @Post('logs')
  logFood(@CurrentUser() user: AuthenticatedUser, @Body() dto: LogFoodDto) {
    return this.nutrition.logFood(user, dto);
  }

  @Patch('logs/:id')
  updateLog(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: LogFoodDto,
  ) {
    return this.nutrition.updateLog(user, id, dto);
  }

  @Delete('logs/:id')
  deleteLog(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.nutrition.deleteLog(user, id);
  }

  @Get('water')
  water(@CurrentUser() user: AuthenticatedUser, @Query('date') date?: string) {
    return this.nutrition.getWater(user, date);
  }

  @Post('water')
  logWater(@CurrentUser() user: AuthenticatedUser, @Body() dto: LogWaterDto) {
    return this.nutrition.addWater(user, dto.amountMl, dto.clientId, dto.loggedDate, dto.intakeType, dto.bottlePreset);
  }

  @Delete('water/:id')
  deleteWater(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.nutrition.deleteWater(user, id);
  }

  @Get('targets')
  targets(@CurrentUser() user: AuthenticatedUser) {
    return this.nutrition.getTarget(user);
  }

  @Put('targets')
  setTarget(@CurrentUser() user: AuthenticatedUser, @Body() dto: UpdateTargetDto) {
    return this.nutrition.setTarget(user, dto);
  }

  @Post('targets/calculate')
  calculateTarget(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CalculateTargetDto,
  ) {
    return this.nutrition.calculateTarget(user, dto);
  }

  @Get('analytics')
  analytics(@CurrentUser() user: AuthenticatedUser, @Query('days') days?: string) {
    return this.nutrition.analytics(user, Number(days ?? '7'));
  }

  @Get('recipes')
  recipes(@CurrentUser() user: AuthenticatedUser, @Query('mealType') mealType?: string) {
    return this.nutrition.listRecipes(user, mealType);
  }

  @Get('recipes/:id')
  recipe(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.nutrition.getRecipe(user, id);
  }

  @Post('recipes/:id/log')
  logRecipe(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: LogRecipeDto,
  ) {
    return this.nutrition.logRecipe(user, id, dto);
  }

  @Post('recipes')
  createRecipe(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateRecipeDto) {
    return this.nutrition.createRecipe(user, dto);
  }

  @Get('meal-presets')
  mealPresets(@CurrentUser() user: AuthenticatedUser) {
    return this.nutrition.listMealPresets(user);
  }

  @Post('meal-presets')
  createMealPreset(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateMealPresetDto,
  ) {
    return this.nutrition.createMealPreset(user, dto);
  }

  @Delete('meal-presets/:id')
  deleteMealPreset(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    return this.nutrition.deleteMealPreset(user, id);
  }

  @Get('diet-plans')
  dietPlans(
    @CurrentUser() user: AuthenticatedUser,
    @Query('goal') goal?: string,
    @Query('dietType') dietType?: string,
  ) {
    return this.nutrition.listDietPlans(user, goal, dietType);
  }

  @Get('diet-plans/:id')
  dietPlan(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.nutrition.getDietPlan(user, id);
  }

  @Post('diet-plans/:id/assign')
  assignDietPlan(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.nutrition.assignDietPlan(user, id);
  }

  @Post('diet-plans/:id/log-to-diary')
  async logToDiary(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') planId: string,
    @Body() dto: LogDietPlanDto,
  ) {
    return this.nutrition.logDietPlanToDiary(user, planId, dto);
  }
}
