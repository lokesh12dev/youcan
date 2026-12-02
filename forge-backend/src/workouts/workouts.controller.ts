import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { AuthenticatedUser, CurrentUser } from '../auth/decorators';
import {
  UpdateWorkoutPlanDto,
  UpdateWorkoutSessionDto,
  UpsertWorkoutPlanDto,
  UpsertWorkoutSessionDto,
} from './workouts.dto';
import { WorkoutsService } from './workouts.service';

@Controller('workouts')
export class WorkoutsController {
  constructor(private readonly workoutsService: WorkoutsService) {}

  @Get('plans')
  listPlans(@CurrentUser() user: AuthenticatedUser) {
    return this.workoutsService.listPlans(user.userId);
  }

  @Post('plans')
  upsertPlan(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpsertWorkoutPlanDto,
  ) {
    return this.workoutsService.upsertPlan(user.userId, dto);
  }

  @Patch('plans/:id')
  updatePlan(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: UpdateWorkoutPlanDto,
  ) {
    return this.workoutsService.updatePlan(user.userId, id, dto);
  }

  @Delete('plans/:id')
  deletePlan(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    return this.workoutsService.deletePlan(user.userId, id);
  }

  @Get('sessions')
  listSessions(
    @CurrentUser() user: AuthenticatedUser,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    return this.workoutsService.listSessions(user.userId, from, to);
  }

  @Get('sessions/:id')
  getSession(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    return this.workoutsService.getSession(user.userId, id);
  }

  @Post('sessions')
  upsertSession(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpsertWorkoutSessionDto,
  ) {
    return this.workoutsService.upsertSession(user.userId, dto);
  }

  @Patch('sessions/:id')
  updateSession(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: UpdateWorkoutSessionDto,
  ) {
    return this.workoutsService.updateSession(user.userId, id, dto);
  }

  @Delete('sessions/:id')
  deleteSession(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    return this.workoutsService.deleteSession(user.userId, id);
  }

  @Get('prs')
  getPersonalRecords(
    @CurrentUser() user: AuthenticatedUser,
    @Query('exercise') exercise?: string,
  ) {
    return this.workoutsService.getPersonalRecords(user.userId, exercise);
  }
}
