import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import {
  AuthenticatedUser,
  CurrentUser,
  OwnerConsoleOnly,
  Phase2Only,
  RateLimit,
  Roles,
} from '../auth/decorators';
import { ForgeIntelligenceService } from './forge-intelligence.service';
import {
  ClientAssistantRequestDto,
  OwnerAssistantRequestDto,
  SmartExerciseSearchDto,
  TrainerProgramDraftDto,
} from './forge-intelligence.types';

@Controller('intelligence')
export class ForgeIntelligenceController {
  constructor(private readonly intelligence: ForgeIntelligenceService) {}

  @Get('capabilities')
  getCapabilities() {
    return this.intelligence.getCapabilities();
  }

  @RateLimit(30, 60)
  @Post('client/assistant')
  askClientAssistant(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: ClientAssistantRequestDto,
  ) {
    return this.intelligence.askClientAssistant(user, dto);
  }

  @RateLimit(60, 60)
  @Post('exercises/smart-search')
  smartSearchExercises(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: SmartExerciseSearchDto,
  ) {
    return this.intelligence.smartSearchExercises(user, dto);
  }

  @Phase2Only()
  @Roles('TRAINER', 'OWNER')
  @RateLimit(20, 60)
  @Post('trainer/program-draft')
  draftTrainerProgram(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: TrainerProgramDraftDto,
  ) {
    return this.intelligence.draftTrainerProgram(user, dto);
  }

  @Phase2Only()
  @Roles('TRAINER', 'OWNER')
  @RateLimit(30, 60)
  @Get('trainer/clients/:clientId/insights')
  getTrainerClientInsights(
    @CurrentUser() user: AuthenticatedUser,
    @Param('clientId') clientId: string,
  ) {
    return this.intelligence.getTrainerClientInsights(user, clientId);
  }

  @Phase2Only()
  @OwnerConsoleOnly()
  @RateLimit(20, 60)
  @Post('owner/:orgId/assistant')
  askOwnerAssistant(
    @CurrentUser() user: AuthenticatedUser,
    @Param('orgId') orgId: string,
    @Body() dto: OwnerAssistantRequestDto,
  ) {
    return this.intelligence.askOwnerAssistant(user, orgId, dto);
  }

  @Phase2Only()
  @OwnerConsoleOnly()
  @RateLimit(30, 60)
  @Post('owner/:orgId/decisions/lead/:leadId')
  scoreLeadDecision(
    @CurrentUser() user: AuthenticatedUser,
    @Param('orgId') orgId: string,
    @Param('leadId') leadId: string,
  ) {
    return this.intelligence.scoreLeadDecision(user, orgId, leadId);
  }
}
