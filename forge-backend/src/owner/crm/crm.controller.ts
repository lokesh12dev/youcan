import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import {
  AuthenticatedUser,
  CurrentUser,
  OwnerConsoleOnly,
  Phase2Only,
} from '../../auth/decorators';
import {
  OrgScopeFrom,
  OwnerContext,
  OwnerResolvedContext,
  RequireOwnerPermissions,
} from '../rbac/owner-rbac.decorator';
import { OwnerRbacGuard } from '../rbac/owner-rbac.guard';
import { CrmAutomationService } from './crm-automation.service';
import { CrmCommsClassificationService } from './crm-comms-classification.service';
import { CrmContactsService } from './crm-contacts.service';
import { CrmLeadsDealsService } from './crm-leads-deals.service';
import { CrmPipelinesService } from './crm-pipelines.service';
import { CrmQuotesConversionService } from './crm-quotes-conversion.service';
import { CrmReportsService } from './crm-reports.service';
import { CrmTasksTrialsService } from './crm-tasks-trials.service';
import {
  AddCrmContactMethodDto,
  AssignCrmLeadDto,
  BulkAssignLeadsDto,
  ClassifyTextDto,
  ConvertCrmLeadDto,
  CreateCrmActivityDto,
  CreateCrmContactDto,
  CreateCrmDealDto,
  CreateCrmLeadDto,
  CreateCrmPipelineDto,
  CreateCrmQuotationDto,
  CreateCrmSavedViewDto,
  CreateCrmSourceDto,
  CreateCrmStageDto,
  CreateCrmTaskDto,
  CreateCrmTrialDto,
  DisqualifyLeadDto,
  ImportCrmCsvDto,
  LinkCrmContactRelationshipDto,
  MarkLeadLostDto,
  MergeCrmEntitiesDto,
  MoveCrmStageDto,
  ReorderCrmStagesDto,
  SetCustomFieldValuesDto,
  SimulateInboundEnquiryDto,
  UpdateCrmConsentDto,
  UpdateCrmContactDto,
  UpdateCrmDealDto,
  UpdateCrmLeadDto,
  UpdateCrmStageDto,
  UpdateCrmTaskDto,
  UpdateCrmTrialStatusDto,
  UpsertAssignmentRuleDto,
  UpsertBusinessHoursDto,
  UpsertClassificationRuleDto,
  UpsertCrmAutomationRuleDto,
  UpsertCrmTagDto,
  UpsertCustomFieldDefDto,
  UpsertSlaPolicyDto,
} from './crm.dto';

@Phase2Only()
@OwnerConsoleOnly()
@UseGuards(OwnerRbacGuard)
@OrgScopeFrom('params', 'orgId')
@Controller('owner/organizations/:orgId/crm')
export class CrmController {
  constructor(
    private readonly pipelines: CrmPipelinesService,
    private readonly contacts: CrmContactsService,
    private readonly leadsDeals: CrmLeadsDealsService,
    private readonly tasksTrials: CrmTasksTrialsService,
    private readonly quotesConversion: CrmQuotesConversionService,
    private readonly commsClassification: CrmCommsClassificationService,
    private readonly automation: CrmAutomationService,
    private readonly reports: CrmReportsService,
  ) {}

  // =========================================================================
  // 5A — Contacts, Relationships, Duplicate Review, Merge, Consent & CSV
  // =========================================================================

  @Get('contacts/duplicates-check')
  @RequireOwnerPermissions('CRM_READ')
  checkDuplicates(
    @Param('orgId') orgId: string,
    @Query('phone') phone?: string,
    @Query('email') email?: string,
    @Query('fullName') fullName?: string,
  ) {
    return this.contacts.checkDuplicates(orgId, { phone, email, fullName });
  }

  @Get('contacts')
  @RequireOwnerPermissions('CRM_READ')
  listContacts(
    @Param('orgId') orgId: string,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Query('branchId') branchId?: string,
    @Query('search') search?: string,
    @Query('status') status?: string,
    @Query('limit') limit?: string,
  ) {
    return this.contacts.listContacts(
      orgId,
      { branchId, search, status, limit: limit ? Number(limit) : undefined },
      ctx,
    );
  }

  @Post('contacts')
  @RequireOwnerPermissions('CRM_WRITE')
  createContact(
    @Param('orgId') orgId: string,
    @CurrentUser() user: AuthenticatedUser,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Body() dto: CreateCrmContactDto,
  ) {
    return this.contacts.createContact(orgId, user.userId, dto, ctx);
  }

  @Get('contacts/:contactId')
  @RequireOwnerPermissions('CRM_READ')
  getContact360(
    @Param('orgId') orgId: string,
    @Param('contactId') contactId: string,
    @OwnerContext() ctx: OwnerResolvedContext,
  ) {
    return this.contacts.getContact360(orgId, contactId, ctx);
  }

  @Patch('contacts/:contactId')
  @RequireOwnerPermissions('CRM_WRITE')
  updateContact(
    @Param('orgId') orgId: string,
    @Param('contactId') contactId: string,
    @CurrentUser() user: AuthenticatedUser,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Body() dto: UpdateCrmContactDto,
  ) {
    return this.contacts.updateContact(orgId, user.userId, contactId, dto, ctx);
  }

  @Post('contacts/:contactId/methods')
  @RequireOwnerPermissions('CRM_WRITE')
  addContactMethod(
    @Param('orgId') orgId: string,
    @Param('contactId') contactId: string,
    @Body() dto: AddCrmContactMethodDto,
  ) {
    return this.contacts.addContactMethod(orgId, contactId, dto);
  }

  @Post('contacts/:contactId/relationships')
  @RequireOwnerPermissions('CRM_WRITE')
  linkRelationship(
    @Param('orgId') orgId: string,
    @Param('contactId') contactId: string,
    @Body() dto: LinkCrmContactRelationshipDto,
  ) {
    return this.contacts.linkRelationship(orgId, contactId, dto);
  }

  @Post('contacts/merge')
  @RequireOwnerPermissions('LEAD_MERGE')
  mergeContacts(
    @Param('orgId') orgId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: MergeCrmEntitiesDto,
  ) {
    return this.contacts.mergeContacts(orgId, user.userId, dto);
  }

  @Post('leads/merge')
  @RequireOwnerPermissions('LEAD_MERGE')
  mergeLeads(
    @Param('orgId') orgId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: MergeCrmEntitiesDto,
  ) {
    return this.contacts.mergeLeads(orgId, user.userId, dto);
  }

  @Post('consent')
  @RequireOwnerPermissions('COMMUNICATION_CONSENT_MANAGE')
  updateConsent(
    @Param('orgId') orgId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdateCrmConsentDto,
  ) {
    return this.contacts.updateConsent(orgId, user.userId, dto);
  }

  @Post('import/csv')
  @RequireOwnerPermissions('CRM_IMPORT')
  importCsv(
    @Param('orgId') orgId: string,
    @CurrentUser() user: AuthenticatedUser,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Body() dto: ImportCrmCsvDto,
  ) {
    return this.contacts.importCsv(orgId, user.userId, dto, ctx);
  }

  @Get('export/leads.csv')
  @RequireOwnerPermissions('CRM_EXPORT')
  async exportLeadsCsv(
    @Param('orgId') orgId: string,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Res() res: Response,
    @Query('branchId') branchId?: string,
    @Query('status') status?: string,
  ) {
    const csv = await this.contacts.exportLeadsCsv(orgId, { branchId, status }, ctx);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="forge-crm-leads.csv"');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(csv);
  }

  // =========================================================================
  // 5B — Pipelines, Kanban Board, Tags, Custom Fields, Sources, Saved Views
  // =========================================================================

  @Get('config')
  @RequireOwnerPermissions('CRM_READ')
  getConfig(@Param('orgId') orgId: string) {
    return this.pipelines.listPipelinesAndConfig(orgId);
  }

  @Post('pipelines')
  @RequireOwnerPermissions('PIPELINE_CONFIGURE')
  createPipeline(
    @Param('orgId') orgId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateCrmPipelineDto,
  ) {
    return this.pipelines.createPipeline(orgId, user.userId, dto);
  }

  @Post('pipelines/:pipelineId/stages')
  @RequireOwnerPermissions('PIPELINE_CONFIGURE')
  createStage(
    @Param('orgId') orgId: string,
    @Param('pipelineId') pipelineId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateCrmStageDto,
  ) {
    return this.pipelines.createStage(orgId, user.userId, pipelineId, dto);
  }

  @Patch('stages/:stageId')
  @RequireOwnerPermissions('PIPELINE_CONFIGURE')
  updateStage(
    @Param('orgId') orgId: string,
    @Param('stageId') stageId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdateCrmStageDto,
  ) {
    return this.pipelines.updateStage(orgId, user.userId, stageId, dto);
  }

  @Post('pipelines/:pipelineId/reorder')
  @RequireOwnerPermissions('PIPELINE_CONFIGURE')
  reorderStages(
    @Param('orgId') orgId: string,
    @Param('pipelineId') pipelineId: string,
    @Body() dto: ReorderCrmStagesDto,
  ) {
    return this.pipelines.reorderStages(orgId, pipelineId, dto);
  }

  @Get('board')
  @RequireOwnerPermissions('CRM_READ')
  getKanbanBoard(
    @Param('orgId') orgId: string,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Query('pipelineId') pipelineId?: string,
    @Query('branchId') branchId?: string,
    @Query('assignedToUserId') assignedToUserId?: string,
    @Query('priority') priority?: string,
    @Query('source') source?: string,
    @Query('search') search?: string,
    @Query('perStageLimit') perStageLimit?: string,
    @Query('mode') mode?: 'LEADS' | 'DEALS',
  ) {
    return this.pipelines.getKanbanBoard(
      orgId,
      {
        pipelineId,
        branchId,
        assignedToUserId,
        priority,
        source,
        search,
        perStageLimit: perStageLimit ? Number(perStageLimit) : undefined,
        mode,
      },
      ctx,
    );
  }

  @Post('tags')
  @RequireOwnerPermissions('CRM_WRITE')
  upsertTag(@Param('orgId') orgId: string, @Body() dto: UpsertCrmTagDto) {
    return this.pipelines.upsertTag(orgId, dto);
  }

  @Post('leads/:leadId/tags/:tagId')
  @RequireOwnerPermissions('LEAD_EDIT')
  attachTagToLead(
    @Param('orgId') orgId: string,
    @Param('leadId') leadId: string,
    @Param('tagId') tagId: string,
  ) {
    return this.pipelines.attachTagToLead(orgId, leadId, tagId);
  }

  @Post('custom-fields')
  @RequireOwnerPermissions('PIPELINE_CONFIGURE')
  upsertCustomField(@Param('orgId') orgId: string, @Body() dto: UpsertCustomFieldDefDto) {
    return this.pipelines.upsertCustomField(orgId, dto);
  }

  @Put('custom-fields/values')
  @RequireOwnerPermissions('CRM_WRITE')
  setCustomFieldValues(@Param('orgId') orgId: string, @Body() dto: SetCustomFieldValuesDto) {
    return this.pipelines.setCustomFieldValues(orgId, dto);
  }

  @Post('saved-views')
  @RequireOwnerPermissions('CRM_WRITE')
  createSavedView(
    @Param('orgId') orgId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateCrmSavedViewDto,
  ) {
    return this.pipelines.createSavedView(orgId, user.userId, dto);
  }

  @Post('sources')
  @RequireOwnerPermissions('PIPELINE_CONFIGURE')
  createLeadSource(@Param('orgId') orgId: string, @Body() dto: CreateCrmSourceDto) {
    return this.pipelines.createLeadSource(orgId, dto);
  }

  // =========================================================================
  // 5A/5B — Leads & Deals CRUD, Stage Progression & Activities
  // =========================================================================

  @Get('leads')
  @RequireOwnerPermissions('CRM_READ')
  listLeads(
    @Param('orgId') orgId: string,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Query('branchId') branchId?: string,
    @Query('pipelineId') pipelineId?: string,
    @Query('stageId') stageId?: string,
    @Query('status') status?: string,
    @Query('priority') priority?: string,
    @Query('source') source?: string,
    @Query('assignedToUserId') assignedToUserId?: string,
    @Query('reviewRequired') reviewRequired?: string,
    @Query('search') search?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.leadsDeals.listLeads(
      orgId,
      {
        branchId,
        pipelineId,
        stageId,
        status,
        priority,
        source,
        assignedToUserId,
        reviewRequired,
        search,
        page: page ? Number(page) : undefined,
        limit: limit ? Number(limit) : undefined,
      },
      ctx,
    );
  }

  @Post('leads')
  @RequireOwnerPermissions('LEAD_CREATE')
  createLead(
    @Param('orgId') orgId: string,
    @CurrentUser() user: AuthenticatedUser,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Body() dto: CreateCrmLeadDto,
  ) {
    return this.leadsDeals.createLead(orgId, user.userId, dto, ctx);
  }

  @Get('leads/:leadId')
  @RequireOwnerPermissions('CRM_READ')
  getLeadDetail(
    @Param('orgId') orgId: string,
    @Param('leadId') leadId: string,
    @OwnerContext() ctx: OwnerResolvedContext,
  ) {
    return this.leadsDeals.getLeadDetail(orgId, leadId, ctx);
  }

  @Patch('leads/:leadId')
  @RequireOwnerPermissions('LEAD_EDIT')
  updateLead(
    @Param('orgId') orgId: string,
    @Param('leadId') leadId: string,
    @CurrentUser() user: AuthenticatedUser,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Body() dto: UpdateCrmLeadDto,
  ) {
    return this.leadsDeals.updateLead(orgId, user.userId, leadId, dto, ctx);
  }

  @Post('leads/:leadId/assign')
  @RequireOwnerPermissions('LEAD_ASSIGN')
  assignLead(
    @Param('orgId') orgId: string,
    @Param('leadId') leadId: string,
    @CurrentUser() user: AuthenticatedUser,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Body() dto: AssignCrmLeadDto,
  ) {
    return this.leadsDeals.assignLead(orgId, user.userId, leadId, dto, ctx);
  }

  @Post('leads/bulk-assign')
  @RequireOwnerPermissions('LEAD_ASSIGN')
  bulkAssignLeads(
    @Param('orgId') orgId: string,
    @CurrentUser() user: AuthenticatedUser,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Body() dto: BulkAssignLeadsDto,
  ) {
    return this.leadsDeals.bulkAssignLeads(orgId, user.userId, dto, ctx);
  }

  @Post('leads/:leadId/dismiss-duplicate')
  @RequireOwnerPermissions('LEAD_EDIT')
  dismissDuplicate(
    @Param('orgId') orgId: string,
    @Param('leadId') leadId: string,
    @CurrentUser() user: AuthenticatedUser,
    @OwnerContext() ctx: OwnerResolvedContext,
  ) {
    return this.leadsDeals.dismissDuplicate(orgId, user.userId, leadId, ctx);
  }

  @Post('leads/:leadId/move-stage')
  @RequireOwnerPermissions('STAGE_TRANSITION')
  moveLeadStage(
    @Param('orgId') orgId: string,
    @Param('leadId') leadId: string,
    @CurrentUser() user: AuthenticatedUser,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Body() dto: MoveCrmStageDto,
  ) {
    return this.pipelines.moveLeadStage(orgId, user.userId, leadId, dto, ctx);
  }

  @Post('leads/:leadId/lost')
  @RequireOwnerPermissions('STAGE_TRANSITION')
  markLeadLost(
    @Param('orgId') orgId: string,
    @Param('leadId') leadId: string,
    @CurrentUser() user: AuthenticatedUser,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Body() dto: MarkLeadLostDto,
  ) {
    return this.leadsDeals.markLeadLost(orgId, user.userId, leadId, dto, ctx);
  }

  @Post('leads/:leadId/disqualify')
  @RequireOwnerPermissions('LEAD_EDIT')
  disqualifyLead(
    @Param('orgId') orgId: string,
    @Param('leadId') leadId: string,
    @CurrentUser() user: AuthenticatedUser,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Body() dto: DisqualifyLeadDto,
  ) {
    return this.leadsDeals.disqualifyLead(orgId, user.userId, leadId, dto, ctx);
  }

  @Post('leads/:leadId/reopen')
  @RequireOwnerPermissions('STAGE_TRANSITION')
  reopenLead(
    @Param('orgId') orgId: string,
    @Param('leadId') leadId: string,
    @CurrentUser() user: AuthenticatedUser,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Body('reason') reason?: string,
  ) {
    return this.leadsDeals.reopenLead(orgId, user.userId, leadId, reason, ctx);
  }

  @Get('deals')
  @RequireOwnerPermissions('CRM_READ')
  listDeals(
    @Param('orgId') orgId: string,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Query('branchId') branchId?: string,
    @Query('status') status?: string,
    @Query('pipelineId') pipelineId?: string,
    @Query('leadId') leadId?: string,
  ) {
    return this.leadsDeals.listDeals(orgId, { branchId, status, pipelineId, leadId }, ctx);
  }

  @Post('deals')
  @RequireOwnerPermissions('DEAL_CREATE')
  createDeal(
    @Param('orgId') orgId: string,
    @CurrentUser() user: AuthenticatedUser,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Body() dto: CreateCrmDealDto,
  ) {
    return this.leadsDeals.createDeal(orgId, user.userId, dto, ctx);
  }

  @Patch('deals/:dealId')
  @RequireOwnerPermissions('DEAL_EDIT')
  updateDeal(
    @Param('orgId') orgId: string,
    @Param('dealId') dealId: string,
    @CurrentUser() user: AuthenticatedUser,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Body() dto: UpdateCrmDealDto,
  ) {
    return this.leadsDeals.updateDeal(orgId, user.userId, dealId, dto, ctx);
  }

  @Post('deals/:dealId/move-stage')
  @RequireOwnerPermissions('STAGE_TRANSITION')
  moveDealStage(
    @Param('orgId') orgId: string,
    @Param('dealId') dealId: string,
    @CurrentUser() user: AuthenticatedUser,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Body() dto: MoveCrmStageDto,
  ) {
    return this.leadsDeals.moveDealStage(orgId, user.userId, dealId, dto, ctx);
  }

  @Post('activities')
  @RequireOwnerPermissions('CRM_WRITE')
  addActivity(
    @Param('orgId') orgId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateCrmActivityDto,
  ) {
    return this.leadsDeals.addActivity(orgId, user.userId, dto);
  }

  // =========================================================================
  // 5C — Follow-Up Tasks, SLA Policies, Assignment Rules & Trial Bookings
  // =========================================================================

  @Get('tasks')
  @RequireOwnerPermissions('CRM_READ')
  listTasks(
    @Param('orgId') orgId: string,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Query('branchId') branchId?: string,
    @Query('assignedToUserId') assignedToUserId?: string,
    @Query('status') status?: string,
    @Query('leadId') leadId?: string,
    @Query('queue') queue?: 'OVERDUE' | 'TODAY' | 'UPCOMING' | 'ALL',
  ) {
    return this.tasksTrials.listTasks(
      orgId,
      { branchId, assignedToUserId, status, leadId, queue },
      ctx,
    );
  }

  @Post('tasks')
  @RequireOwnerPermissions('TASK_MANAGE')
  createTask(
    @Param('orgId') orgId: string,
    @CurrentUser() user: AuthenticatedUser,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Body() dto: CreateCrmTaskDto,
  ) {
    return this.tasksTrials.createTask(orgId, user.userId, dto, ctx);
  }

  @Patch('tasks/:taskId')
  @RequireOwnerPermissions('TASK_MANAGE')
  updateTask(
    @Param('orgId') orgId: string,
    @Param('taskId') taskId: string,
    @CurrentUser() user: AuthenticatedUser,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Body() dto: UpdateCrmTaskDto,
  ) {
    return this.tasksTrials.updateTask(orgId, user.userId, taskId, dto, ctx);
  }

  @Post('sla/evaluate')
  @RequireOwnerPermissions('TASK_MANAGE')
  evaluateSla(
    @Param('orgId') orgId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Query('branchId') branchId?: string,
  ) {
    return this.tasksTrials.evaluateSlaBreaches(orgId, user.userId, branchId);
  }

  @Get('routing-sla')
  @RequireOwnerPermissions('CRM_READ')
  getRoutingAndSlaConfig(@Param('orgId') orgId: string) {
    return this.tasksTrials.getSlaAndRoutingConfig(orgId);
  }

  @Post('sla-policies')
  @RequireOwnerPermissions('PIPELINE_CONFIGURE')
  upsertSlaPolicy(
    @Param('orgId') orgId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpsertSlaPolicyDto,
  ) {
    return this.tasksTrials.upsertSlaPolicy(orgId, user.userId, dto);
  }

  @Put('business-hours')
  @RequireOwnerPermissions('PIPELINE_CONFIGURE')
  upsertBusinessHours(@Param('orgId') orgId: string, @Body() dto: UpsertBusinessHoursDto) {
    return this.tasksTrials.upsertBusinessHours(orgId, dto);
  }

  @Post('assignment-rules')
  @RequireOwnerPermissions('PIPELINE_CONFIGURE')
  upsertAssignmentRule(
    @Param('orgId') orgId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpsertAssignmentRuleDto,
  ) {
    return this.tasksTrials.upsertAssignmentRule(orgId, user.userId, dto);
  }

  @Get('trials')
  @RequireOwnerPermissions('CRM_READ')
  listTrials(
    @Param('orgId') orgId: string,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Query('branchId') branchId?: string,
    @Query('status') status?: string,
    @Query('fromIso') fromIso?: string,
    @Query('toIso') toIso?: string,
    @Query('leadId') leadId?: string,
  ) {
    return this.tasksTrials.listTrialBookings(
      orgId,
      { branchId, status, fromIso, toIso, leadId },
      ctx,
    );
  }

  @Post('trials')
  @RequireOwnerPermissions('TRIAL_MANAGE')
  createTrial(
    @Param('orgId') orgId: string,
    @CurrentUser() user: AuthenticatedUser,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Body() dto: CreateCrmTrialDto,
  ) {
    return this.tasksTrials.createTrialBooking(orgId, user.userId, dto, ctx);
  }

  @Patch('trials/:trialId/status')
  @RequireOwnerPermissions('TRIAL_MANAGE')
  updateTrialStatus(
    @Param('orgId') orgId: string,
    @Param('trialId') trialId: string,
    @CurrentUser() user: AuthenticatedUser,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Body() dto: UpdateCrmTrialStatusDto,
  ) {
    return this.tasksTrials.updateTrialStatus(orgId, user.userId, trialId, dto, ctx);
  }

  // =========================================================================
  // 5D — Non-Posting Quotations, PDF Export & Guided Idempotent Conversion
  // =========================================================================

  @Get('quotations')
  @RequireOwnerPermissions('CRM_READ')
  listQuotations(
    @Param('orgId') orgId: string,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Query('branchId') branchId?: string,
    @Query('leadId') leadId?: string,
    @Query('status') status?: string,
  ) {
    return this.quotesConversion.listQuotations(orgId, { branchId, leadId, status }, ctx);
  }

  @Post('quotations')
  @RequireOwnerPermissions('QUOTATION_CREATE')
  createQuotation(
    @Param('orgId') orgId: string,
    @CurrentUser() user: AuthenticatedUser,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Body() dto: CreateCrmQuotationDto,
  ) {
    return this.quotesConversion.createQuotation(orgId, user.userId, dto, ctx);
  }

  @Post('quotations/:quotationId/approve')
  @RequireOwnerPermissions('QUOTATION_APPROVE')
  approveQuotation(
    @Param('orgId') orgId: string,
    @Param('quotationId') quotationId: string,
    @CurrentUser() user: AuthenticatedUser,
    @OwnerContext() ctx: OwnerResolvedContext,
  ) {
    return this.quotesConversion.transitionQuotationStatus(
      orgId,
      user.userId,
      quotationId,
      'APPROVE',
      ctx,
    );
  }

  @Post('quotations/:quotationId/accept')
  @RequireOwnerPermissions('QUOTATION_CREATE')
  acceptQuotation(
    @Param('orgId') orgId: string,
    @Param('quotationId') quotationId: string,
    @CurrentUser() user: AuthenticatedUser,
    @OwnerContext() ctx: OwnerResolvedContext,
  ) {
    return this.quotesConversion.transitionQuotationStatus(
      orgId,
      user.userId,
      quotationId,
      'ACCEPT',
      ctx,
    );
  }

  @Post('quotations/:quotationId/reject')
  @RequireOwnerPermissions('QUOTATION_CREATE')
  rejectQuotation(
    @Param('orgId') orgId: string,
    @Param('quotationId') quotationId: string,
    @CurrentUser() user: AuthenticatedUser,
    @OwnerContext() ctx: OwnerResolvedContext,
  ) {
    return this.quotesConversion.transitionQuotationStatus(
      orgId,
      user.userId,
      quotationId,
      'REJECT',
      ctx,
    );
  }

  @Post('quotations/:quotationId/expire')
  @RequireOwnerPermissions('QUOTATION_CREATE')
  expireQuotation(
    @Param('orgId') orgId: string,
    @Param('quotationId') quotationId: string,
    @CurrentUser() user: AuthenticatedUser,
    @OwnerContext() ctx: OwnerResolvedContext,
  ) {
    return this.quotesConversion.transitionQuotationStatus(
      orgId,
      user.userId,
      quotationId,
      'EXPIRE',
      ctx,
    );
  }

  @Get('quotations/:quotationId/pdf')
  @RequireOwnerPermissions('CRM_READ')
  async getQuotationPdf(
    @Param('orgId') orgId: string,
    @Param('quotationId') quotationId: string,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Res() res: Response,
  ) {
    const { filename, buffer } = await this.quotesConversion.getQuotationPdf(
      orgId,
      quotationId,
      ctx,
    );
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(buffer);
  }

  @Post('leads/:leadId/convert')
  @HttpCode(200)
  @RequireOwnerPermissions('LEAD_CONVERT')
  convertLead(
    @Param('orgId') orgId: string,
    @Param('leadId') leadId: string,
    @CurrentUser() user: AuthenticatedUser,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Body() dto: ConvertCrmLeadDto,
  ) {
    return this.quotesConversion.convertLead(orgId, user.userId, leadId, dto, ctx);
  }

  // =========================================================================
  // 5E — Deterministic Classification, Simulated Inbound Events & Automations
  // =========================================================================

  @Post('classify')
  @HttpCode(200)
  @RequireOwnerPermissions('CRM_WRITE')
  classifyText(
    @Param('orgId') orgId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: ClassifyTextDto,
  ) {
    return this.commsClassification.classifyText(orgId, user.userId, dto);
  }

  @Get('classification/review-queue')
  @RequireOwnerPermissions('CRM_READ')
  listClassificationQueue(
    @Param('orgId') orgId: string,
    @Query('onlyReviewRequired') onlyReviewRequired?: string,
  ) {
    return this.commsClassification.listReviewQueue(orgId, onlyReviewRequired !== 'false');
  }

  @Post('classification/:classificationId/override')
  @RequireOwnerPermissions('CRM_WRITE')
  overrideClassification(
    @Param('orgId') orgId: string,
    @Param('classificationId') classificationId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body('detectedIntent') detectedIntent: string,
  ) {
    return this.commsClassification.overrideClassification(
      orgId,
      user.userId,
      classificationId,
      detectedIntent,
    );
  }

  @Get('classification/rules')
  @RequireOwnerPermissions('CRM_READ')
  listClassificationRules(@Param('orgId') orgId: string) {
    return this.commsClassification.listClassificationRules(orgId);
  }

  @Post('classification/rules')
  @RequireOwnerPermissions('CLASSIFICATION_RULE_MANAGE')
  upsertClassificationRule(
    @Param('orgId') orgId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpsertClassificationRuleDto,
  ) {
    return this.commsClassification.upsertClassificationRule(orgId, user.userId, dto);
  }

  @Post('comms/simulate-inbound')
  @RequireOwnerPermissions('CRM_WRITE')
  simulateInboundEvent(
    @Param('orgId') orgId: string,
    @CurrentUser() user: AuthenticatedUser,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Body() dto: SimulateInboundEnquiryDto,
  ) {
    return this.commsClassification.simulateInboundEvent(orgId, user.userId, dto, ctx);
  }

  @Get('comms/inbox')
  @RequireOwnerPermissions('CRM_READ')
  listSimulatedComms(
    @Param('orgId') orgId: string,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Query('branchId') branchId?: string,
    @Query('leadId') leadId?: string,
  ) {
    return this.commsClassification.listInboundEventsAndDrafts(orgId, { branchId, leadId }, ctx);
  }

  @Patch('comms/drafts/:draftId')
  @RequireOwnerPermissions('CRM_WRITE')
  updateDraft(
    @Param('orgId') orgId: string,
    @Param('draftId') draftId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body('status') status: 'APPROVED_FOR_PHASE6' | 'DISCARDED',
    @Body('draftBody') draftBody?: string,
  ) {
    return this.commsClassification.updateDraftStatus(
      orgId,
      user.userId,
      draftId,
      status,
      draftBody,
    );
  }

  @Get('automations')
  @RequireOwnerPermissions('CRM_READ')
  listAutomationRules(
    @Param('orgId') orgId: string,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Query('branchId') branchId?: string,
  ) {
    return this.automation.listRules(orgId, ctx, branchId);
  }

  @Post('automations')
  @RequireOwnerPermissions('AUTOMATION_RULE_MANAGE')
  upsertAutomationRule(
    @Param('orgId') orgId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpsertCrmAutomationRuleDto,
  ) {
    return this.automation.upsertRule(orgId, user.userId, dto);
  }

  // =========================================================================
  // 5F — CRM Analytics & Pipeline Forecast (Strictly Isolated from GL Revenue)
  // =========================================================================

  @Get('reports/summary')
  @RequireOwnerPermissions('CRM_REPORT_READ')
  getSummaryReports(
    @Param('orgId') orgId: string,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Query('branchId') branchId?: string,
    @Query('pipelineId') pipelineId?: string,
  ) {
    return this.reports.getSummaryReports(orgId, { branchId, pipelineId }, ctx);
  }
}
