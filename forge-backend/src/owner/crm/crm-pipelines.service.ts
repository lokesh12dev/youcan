import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CrmStageCategory, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { OwnerAuditService } from '../audit/owner-audit.service';
import { resolveEffectiveBranchFilter, toMoney } from '../finance/finance.helpers';
import { OwnerResolvedContext } from '../rbac/owner-rbac.decorator';
import { CrmAutomationService } from './crm-automation.service';
import {
  CreateCrmPipelineDto,
  CreateCrmSavedViewDto,
  CreateCrmSourceDto,
  CreateCrmStageDto,
  MoveCrmStageDto,
  ReorderCrmStagesDto,
  SetCustomFieldValuesDto,
  UpdateCrmStageDto,
  UpsertCrmTagDto,
  UpsertCustomFieldDefDto,
} from './crm.dto';
import { sha256Hex } from './crm.helpers';

const DEFAULT_STAGES: Array<{
  code: string;
  name: string;
  displayOrder: number;
  colorHex: string;
  category: CrmStageCategory;
  probabilityPct: number;
  slaMinutes: number | null;
}> = [
  { code: 'NEW_LEAD', name: 'New Lead', displayOrder: 1, colorHex: '#9CA3AF', category: 'OPEN', probabilityPct: 10, slaMinutes: 30 },
  { code: 'CONTACTED', name: 'Contacted', displayOrder: 2, colorHex: '#60A5FA', category: 'OPEN', probabilityPct: 20, slaMinutes: 120 },
  { code: 'INTERESTED', name: 'Interested', displayOrder: 3, colorHex: '#38BDF8', category: 'OPEN', probabilityPct: 30, slaMinutes: 720 },
  { code: 'QUALIFIED', name: 'Qualified', displayOrder: 4, colorHex: '#818CF8', category: 'OPEN', probabilityPct: 45, slaMinutes: 1440 },
  { code: 'TRIAL_BOOKED', name: 'Trial Booked', displayOrder: 5, colorHex: '#A78BFA', category: 'OPEN', probabilityPct: 60, slaMinutes: 1440 },
  { code: 'TRIAL_COMPLETED', name: 'Trial Completed', displayOrder: 6, colorHex: '#FBBF24', category: 'OPEN', probabilityPct: 70, slaMinutes: 180 },
  { code: 'MEMBERSHIP_OFFERED', name: 'Membership Offered', displayOrder: 7, colorHex: '#FB923C', category: 'OPEN', probabilityPct: 75, slaMinutes: 1440 },
  { code: 'NEGOTIATION', name: 'Negotiation', displayOrder: 8, colorHex: '#F472B6', category: 'OPEN', probabilityPct: 85, slaMinutes: 1440 },
  { code: 'PAYMENT_PENDING', name: 'Payment Pending', displayOrder: 9, colorHex: '#F59E0B', category: 'OPEN', probabilityPct: 92, slaMinutes: 720 },
  { code: 'CONVERTED', name: 'Converted', displayOrder: 10, colorHex: '#D4F95A', category: 'WON', probabilityPct: 100, slaMinutes: null },
  { code: 'LOST', name: 'Lost', displayOrder: 11, colorHex: '#EF4444', category: 'LOST', probabilityPct: 0, slaMinutes: null },
];

const DEFAULT_LOST_REASONS = [
  { code: 'PRICE', label: 'Price / Budget' },
  { code: 'LOCATION', label: 'Location / Commute' },
  { code: 'TIMING', label: 'Timing / Schedule Conflict' },
  { code: 'JOINED_ANOTHER', label: 'Joined Another Gym' },
  { code: 'NOT_INTERESTED', label: 'Not Interested' },
  { code: 'SERVICE_UNAVAILABLE', label: 'Requested Service Unavailable' },
  { code: 'NO_RESPONSE', label: 'No Response After Follow-Ups' },
  { code: 'DUPLICATE_ENQUIRY', label: 'Duplicate Enquiry' },
  { code: 'TRIAL_NOT_SUITABLE', label: 'Trial Experience Not Suitable' },
  { code: 'OTHER', label: 'Other Reason' },
];

const DEFAULT_TAGS = [
  { code: 'HOT_LEAD', label: 'Hot Lead', colorHex: '#DC2626' },
  { code: 'WARM_LEAD', label: 'Warm Lead', colorHex: '#D97706' },
  { code: 'COLD_LEAD', label: 'Cold Lead', colorHex: '#6B7280' },
  { code: 'BEGINNER', label: 'Beginner', colorHex: '#3B82F6' },
  { code: 'PERSONAL_TRAINING', label: 'Personal Training', colorHex: '#8B5CF6' },
  { code: 'CORPORATE', label: 'Corporate', colorHex: '#0F766E' },
  { code: 'STUDENT', label: 'Student', colorHex: '#2563EB' },
  { code: 'TRIAL_REQUESTED', label: 'Trial Requested', colorHex: '#A855F7' },
  { code: 'TRIAL_COMPLETED', label: 'Trial Completed', colorHex: '#22C55E' },
  { code: 'RENEWAL', label: 'Renewal', colorHex: '#EAB308' },
  { code: 'FOLLOW_UP_REQUIRED', label: 'Follow-up Required', colorHex: '#EF4444' },
];

const DEFAULT_SOURCES = [
  { code: 'WALK_IN', name: 'Walk-in Enquiry', category: 'WALK_IN' as const },
  { code: 'WHATSAPP', name: 'WhatsApp Enquiry', category: 'WHATSAPP' as const },
  { code: 'INSTAGRAM', name: 'Instagram DM / Enquiry', category: 'INSTAGRAM' as const },
  { code: 'WEBSITE', name: 'Website Lead Form', category: 'WEBSITE' as const },
  { code: 'PHONE_ENQUIRY', name: 'Phone Call', category: 'PHONE_ENQUIRY' as const },
  { code: 'REFERRAL', name: 'Member Referral', category: 'REFERRAL' as const },
  { code: 'QR_FORM', name: 'QR Enquiry Standee', category: 'QR_FORM' as const },
  { code: 'TRIAL_BOOKING', name: 'Direct Trial Booking', category: 'TRIAL_BOOKING' as const },
  { code: 'CORPORATE_PARTNERSHIP', name: 'Corporate Tie-Up', category: 'CORPORATE_PARTNERSHIP' as const },
  { code: 'MANUAL', name: 'Reception Manual Entry', category: 'MANUAL' as const },
];

const DEFAULT_CLASSIFIER_RULES = [
  {
    code: 'R_TRIAL',
    name: 'Trial / Tour Request',
    languageHint: 'multi',
    intentCategory: 'TRIAL_REQUEST',
    patterns: ['trial', 'free trial', 'day pass', 'visit gym', 'check out gym', 'tour', 'trial kab', 'try pannalama', 'demo class', 'demo session'],
    suggestedTags: ['TRIAL_REQUESTED'],
    suggestedAction: 'Book trial slot & issue temporary visitor pass if eligible',
    ruleStrengthPct: 90,
    priorityOrder: 10,
  },
  {
    code: 'R_PT',
    name: 'Personal Training Enquiry',
    languageHint: 'multi',
    intentCategory: 'PERSONAL_TRAINING',
    patterns: ['personal trainer', 'personal training', 'pt ', 'coach', '1-on-1', '1 on 1', 'one on one', 'trainer available', 'transformation trainer', 'weight loss coach'],
    suggestedTags: ['PERSONAL_TRAINING', 'HOT_LEAD'],
    suggestedAction: 'Assign PT consultation or coach availability slot',
    ruleStrengthPct: 90,
    priorityOrder: 20,
  },
  {
    code: 'R_PRICING',
    name: 'Membership Pricing Enquiry',
    languageHint: 'multi',
    intentCategory: 'MEMBERSHIP_PRICING',
    patterns: ['price', 'fees', 'fee', 'cost', 'rate', 'membership charge', 'how much', '3 month', 'three month', 'monthly fees', 'annual', 'evlo', 'evalavu', 'kattanam', 'kitna', 'kitne'],
    suggestedTags: ['WARM_LEAD'],
    suggestedAction: 'Share approved plan tariff quote & invite for trial',
    ruleStrengthPct: 88,
    priorityOrder: 30,
  },
  {
    code: 'R_HOURS',
    name: 'Opening Hours Enquiry',
    languageHint: 'multi',
    intentCategory: 'OPENING_HOURS',
    patterns: ['timing', 'timings', 'open till', 'opening hours', 'close time', 'morning open', 'sunday open', 'eththanai mani', 'kab khulta'],
    suggestedTags: [],
    suggestedAction: 'Reply with verified branch opening schedule',
    ruleStrengthPct: 85,
    priorityOrder: 40,
  },
  {
    code: 'R_LOCATION',
    name: 'Gym Location / Parking Enquiry',
    languageHint: 'multi',
    intentCategory: 'LOCATION',
    patterns: ['address', 'location', 'where is', 'landmark', 'parking', 'direction', 'map', 'enga irukku', 'kahan hai'],
    suggestedTags: [],
    suggestedAction: 'Send branch address & landmark',
    ruleStrengthPct: 85,
    priorityOrder: 50,
  },
  {
    code: 'R_RENEWAL',
    name: 'Membership Renewal Enquiry',
    languageHint: 'multi',
    intentCategory: 'RENEWAL',
    patterns: ['renew', 'renewal', 'extend membership', 'expiring', 'continu'],
    suggestedTags: ['RENEWAL'],
    suggestedAction: 'Open existing contract renewal quote',
    ruleStrengthPct: 86,
    priorityOrder: 60,
  },
  {
    code: 'R_CANCEL',
    name: 'Cancellation / Stop Request',
    languageHint: 'multi',
    intentCategory: 'CANCELLATION',
    patterns: ['cancel membership', 'stop membership', 'refund request', 'freeze request', 'opt out', 'unsubscribe', 'stop messages'],
    suggestedTags: ['FOLLOW_UP_REQUIRED'],
    suggestedAction: 'Route to Branch Manager & verify opt-out consent',
    ruleStrengthPct: 92,
    priorityOrder: 5,
  },
  {
    code: 'R_GROUP',
    name: 'Group Class / Batch Enquiry',
    languageHint: 'multi',
    intentCategory: 'GROUP_CLASS',
    patterns: ['zumba', 'yoga', 'crossfit', 'spinning', 'pilates', 'group class', 'batch'],
    suggestedTags: [],
    suggestedAction: 'Share group class timetable',
    ruleStrengthPct: 82,
    priorityOrder: 70,
  },
];

@Injectable()
export class CrmPipelinesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: OwnerAuditService,
    private readonly automation: CrmAutomationService,
  ) {}

  /**
   * Lazily and idempotently provisions default Phase 5 CRM config per Organization
   * using pg_advisory_xact_lock so parallel requests never collide.
   */
  async ensureCrmDefaultsTx(tx: Prisma.TransactionClient, organizationId: string) {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('crm-defaults:' || ${organizationId}))`;

    let defaultPipeline = await tx.crmPipeline.findFirst({
      where: { organizationId, isDefault: true, isArchived: false },
      include: { stages: { where: { isArchived: false }, orderBy: { displayOrder: 'asc' } } },
    });

    if (!defaultPipeline) {
      defaultPipeline = await tx.crmPipeline.create({
        data: {
          organizationId,
          code: 'DEFAULT_GYM_SALES',
          name: 'Gym Membership Sales Pipeline',
          serviceKind: 'MEMBERSHIP',
          isDefault: true,
          stages: {
            create: DEFAULT_STAGES.map((s) => ({
              organizationId,
              code: s.code,
              name: s.name,
              displayOrder: s.displayOrder,
              colorHex: s.colorHex,
              category: s.category,
              probabilityPct: s.probabilityPct,
              slaMinutes: s.slaMinutes,
            })),
          },
        },
        include: { stages: { where: { isArchived: false }, orderBy: { displayOrder: 'asc' } } },
      });
    }

    const ptPipeExists = await tx.crmPipeline.findUnique({
      where: { organizationId_code: { organizationId, code: 'PT_SALES' } },
    });
    if (!ptPipeExists) {
      await tx.crmPipeline.create({
        data: {
          organizationId,
          code: 'PT_SALES',
          name: 'Personal Training Sales',
          serviceKind: 'PERSONAL_TRAINING',
          isDefault: false,
          stages: {
            create: DEFAULT_STAGES.map((s) => ({
              organizationId,
              code: s.code,
              name: s.name,
              displayOrder: s.displayOrder,
              colorHex: s.colorHex,
              category: s.category,
              probabilityPct: s.probabilityPct,
              slaMinutes: s.slaMinutes,
            })),
          },
        },
      });
    }

    const reasonCount = await tx.crmLostReason.count({ where: { organizationId } });
    if (reasonCount === 0) {
      await tx.crmLostReason.createMany({
        data: DEFAULT_LOST_REASONS.map((r) => ({
          organizationId,
          code: r.code,
          label: r.label,
          isSystem: true,
        })),
        skipDuplicates: true,
      });
    }

    const tagCount = await tx.crmTag.count({ where: { organizationId } });
    if (tagCount === 0) {
      await tx.crmTag.createMany({
        data: DEFAULT_TAGS.map((t) => ({
          organizationId,
          code: t.code,
          label: t.label,
          colorHex: t.colorHex,
          isSystem: true,
        })),
        skipDuplicates: true,
      });
    }

    const srcCount = await tx.crmLeadSourceConfig.count({ where: { organizationId } });
    if (srcCount === 0) {
      await tx.crmLeadSourceConfig.createMany({
        data: DEFAULT_SOURCES.map((s) => ({
          organizationId,
          code: s.code,
          name: s.name,
          category: s.category,
        })),
        skipDuplicates: true,
      });
    }

    const ruleCount = await tx.crmClassificationRule.count({ where: { organizationId } });
    if (ruleCount === 0) {
      await tx.crmClassificationRule.createMany({
        data: DEFAULT_CLASSIFIER_RULES.map((r) => ({
          organizationId,
          code: r.code,
          name: r.name,
          languageHint: r.languageHint,
          intentCategory: r.intentCategory,
          patternsJson: JSON.stringify(r.patterns),
          suggestedTagsJson: JSON.stringify(r.suggestedTags),
          suggestedAction: r.suggestedAction,
          ruleStrengthPct: r.ruleStrengthPct,
          priorityOrder: r.priorityOrder,
          version: 'det-v1',
        })),
        skipDuplicates: true,
      });
    }

    const slaCount = await tx.crmSlaPolicy.count({ where: { organizationId } });
    if (slaCount === 0) {
      await tx.crmSlaPolicy.create({
        data: {
          organizationId,
          name: 'Default Gym SLA (30m first reply / 24h follow-up)',
          firstResponseMins: 30,
          nextActionHours: 24,
        },
      });
    }

    return defaultPipeline;
  }

  async ensureBootstrapped(organizationId: string) {
    return this.prisma.$transaction((tx) => this.ensureCrmDefaultsTx(tx, organizationId));
  }

  async listPipelinesAndConfig(organizationId: string) {
    await this.ensureBootstrapped(organizationId);
    const [pipelines, lostReasons, tags, sources, customFields, savedViews] = await Promise.all([
      this.prisma.crmPipeline.findMany({
        where: { organizationId, isArchived: false },
        include: {
          stages: {
            where: { isArchived: false },
            orderBy: { displayOrder: 'asc' },
          },
        },
        orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
      }),
      this.prisma.crmLostReason.findMany({
        where: { organizationId, isArchived: false },
        orderBy: { label: 'asc' },
      }),
      this.prisma.crmTag.findMany({
        where: { organizationId, isArchived: false },
        orderBy: { label: 'asc' },
      }),
      this.prisma.crmLeadSourceConfig.findMany({
        where: { organizationId, isArchived: false },
        orderBy: { name: 'asc' },
      }),
      this.prisma.crmCustomFieldDefinition.findMany({
        where: { organizationId, isArchived: false },
        orderBy: [{ targetEntity: 'asc' }, { displayOrder: 'asc' }],
      }),
      this.prisma.crmSavedView.findMany({
        where: { organizationId },
        orderBy: { createdAt: 'desc' },
      }),
    ]);
    return { pipelines, lostReasons, tags, sources, customFields, savedViews };
  }

  async createPipeline(
    organizationId: string,
    actorUserId: string,
    dto: CreateCrmPipelineDto,
  ) {
    await this.ensureBootstrapped(organizationId);
    const created = await this.prisma.crmPipeline.create({
      data: {
        organizationId,
        code: dto.code.trim().toUpperCase(),
        name: dto.name.trim(),
        serviceKind: dto.serviceKind,
        isDefault: dto.isDefault ?? false,
        stages: {
          create: [
            { organizationId, code: 'NEW', name: 'New', displayOrder: 1, category: 'OPEN', probabilityPct: 10 },
            { organizationId, code: 'QUALIFIED', name: 'Qualified', displayOrder: 2, category: 'OPEN', probabilityPct: 50 },
            { organizationId, code: 'CONVERTED', name: 'Converted', displayOrder: 3, category: 'WON', probabilityPct: 100 },
            { organizationId, code: 'LOST', name: 'Lost', displayOrder: 4, category: 'LOST', probabilityPct: 0 },
          ],
        },
      },
      include: { stages: { orderBy: { displayOrder: 'asc' } } },
    });

    await this.auditService.record({
      organizationId,
      actorUserId,
      action: 'CRM_PIPELINE_CREATED',
      resourceType: 'CRM_PIPELINE',
      resourceId: created.id,
      metadata: { code: created.code },
    });
    return created;
  }

  async createStage(
    organizationId: string,
    actorUserId: string,
    pipelineId: string,
    dto: CreateCrmStageDto,
  ) {
    const pipeline = await this.prisma.crmPipeline.findFirst({
      where: { id: pipelineId, organizationId },
    });
    if (!pipeline) throw new NotFoundException('Pipeline not found.');

    const stage = await this.prisma.crmPipelineStage.create({
      data: {
        organizationId,
        pipelineId: pipeline.id,
        code: dto.code.trim().toUpperCase(),
        name: dto.name.trim(),
        displayOrder: dto.displayOrder,
        colorHex: dto.colorHex ?? '#D4F95A',
        category: dto.category,
        probabilityPct: dto.probabilityPct ?? (dto.category === 'WON' ? 100 : dto.category === 'LOST' ? 0 : 25),
        slaMinutes: dto.slaMinutes ?? null,
        requiredFieldsJson: dto.requiredFields ? JSON.stringify(dto.requiredFields) : null,
        allowedFromJson: dto.allowedFromStageIds ? JSON.stringify(dto.allowedFromStageIds) : null,
      },
    });
    await this.auditService.record({
      organizationId,
      actorUserId,
      action: 'CRM_PIPELINE_STAGE_CREATED',
      resourceType: 'CRM_PIPELINE_STAGE',
      resourceId: stage.id,
      metadata: { pipelineId, code: stage.code },
    });
    return stage;
  }

  async updateStage(
    organizationId: string,
    actorUserId: string,
    stageId: string,
    dto: UpdateCrmStageDto,
  ) {
    const stage = await this.prisma.crmPipelineStage.findFirst({
      where: { id: stageId, organizationId },
    });
    if (!stage) throw new NotFoundException('Pipeline stage not found.');

    if (dto.isArchived) {
      const [activeLeadCount, activeDealCount] = await Promise.all([
        this.prisma.crmLeadRecord.count({ where: { currentStageId: stage.id, status: { in: ['OPEN', 'QUALIFIED'] } } }),
        this.prisma.crmDeal.count({ where: { currentStageId: stage.id, status: 'OPEN' } }),
      ]);
      if (activeLeadCount + activeDealCount > 0) {
        throw new ConflictException('Cannot archive a stage that currently holds active open leads or deals.');
      }
    }

    const updated = await this.prisma.crmPipelineStage.update({
      where: { id: stage.id },
      data: {
        ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
        ...(dto.displayOrder !== undefined ? { displayOrder: dto.displayOrder } : {}),
        ...(dto.probabilityPct !== undefined ? { probabilityPct: dto.probabilityPct } : {}),
        ...(dto.slaMinutes !== undefined ? { slaMinutes: dto.slaMinutes } : {}),
        ...(dto.isArchived !== undefined ? { isArchived: dto.isArchived } : {}),
        ...(dto.requiredFields !== undefined ? { requiredFieldsJson: JSON.stringify(dto.requiredFields) } : {}),
        ...(dto.allowedFromStageIds !== undefined ? { allowedFromJson: JSON.stringify(dto.allowedFromStageIds) } : {}),
      },
    });
    await this.auditService.record({
      organizationId,
      actorUserId,
      action: 'CRM_PIPELINE_STAGE_UPDATED',
      resourceType: 'CRM_PIPELINE_STAGE',
      resourceId: stage.id,
      metadata: { isArchived: updated.isArchived },
    });
    return updated;
  }

  async reorderStages(
    organizationId: string,
    pipelineId: string,
    dto: ReorderCrmStagesDto,
  ) {
    const stages = await this.prisma.crmPipelineStage.findMany({
      where: { organizationId, pipelineId },
    });
    const byId = new Set(stages.map((s) => s.id));
    for (const id of dto.stageIds) {
      if (!byId.has(id)) throw new BadRequestException(`Stage ${id} does not belong to pipeline.`);
    }
    await this.prisma.$transaction(
      dto.stageIds.map((id, idx) =>
        this.prisma.crmPipelineStage.update({
          where: { id },
          data: { displayOrder: idx + 1 },
        }),
      ),
    );
    return this.prisma.crmPipelineStage.findMany({
      where: { organizationId, pipelineId, isArchived: false },
      orderBy: { displayOrder: 'asc' },
    });
  }

  /**
   * Returns Kanban board columns with server-side per-stage pagination (default 20 cards/column)
   * so pipelines holding 10k-50k leads never overload the browser.
   */
  async getKanbanBoard(
    organizationId: string,
    query: {
      pipelineId?: string;
      branchId?: string;
      assignedToUserId?: string;
      priority?: string;
      source?: string;
      search?: string;
      perStageLimit?: number;
      mode?: 'LEADS' | 'DEALS';
    },
    ownerCtx?: OwnerResolvedContext,
  ) {
    const defaultPipe = await this.ensureBootstrapped(organizationId);
    const org = await this.prisma.organization.findUniqueOrThrow({ where: { id: organizationId } });
    const effBranch = ownerCtx
      ? resolveEffectiveBranchFilter(ownerCtx, query.branchId, true)
      : query.branchId;

    const pipeline = query.pipelineId
      ? await this.prisma.crmPipeline.findFirst({
          where: { id: query.pipelineId, organizationId },
          include: { stages: { where: { isArchived: false }, orderBy: { displayOrder: 'asc' } } },
        })
      : defaultPipe;

    if (!pipeline) throw new NotFoundException('Pipeline not found.');

    const limit = Math.min(Math.max(Number(query.perStageLimit ?? 20), 5), 50);
    const search = query.search?.trim();

    const baseLeadWhere: Prisma.CrmLeadRecordWhereInput = {
      organizationId,
      pipelineId: pipeline.id,
      status: { notIn: ['ARCHIVED', 'MERGED'] },
      ...(effBranch
        ? { branchId: effBranch }
        : ownerCtx && !ownerCtx.hasAllBranchAccess
          ? { branchId: { in: ownerCtx.allowedBranchIds } }
          : {}),
      ...(query.assignedToUserId ? { assignedToUserId: query.assignedToUserId } : {}),
      ...(query.priority ? { priority: query.priority as Prisma.EnumCrmPriorityFilter } : {}),
      ...(query.source ? { originalSource: query.source as Prisma.EnumCrmSourceCategoryFilter } : {}),
      ...(search
        ? {
            OR: [
              { fullName: { contains: search, mode: 'insensitive' } },
              { leadNumber: { contains: search, mode: 'insensitive' } },
              { displayPhone: { contains: search, mode: 'insensitive' } },
              { email: { contains: search, mode: 'insensitive' } },
              { membershipInterest: { contains: search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const nowMs = Date.now();
    const columns = await Promise.all(
      pipeline.stages.map(async (st) => {
        if (query.mode === 'DEALS') {
          const dealWhere: Prisma.CrmDealWhereInput = {
            organizationId,
            pipelineId: pipeline.id,
            currentStageId: st.id,
            status: { not: 'ARCHIVED' },
            ...(effBranch
              ? { branchId: effBranch }
              : ownerCtx && !ownerCtx.hasAllBranchAccess
                ? { branchId: { in: ownerCtx.allowedBranchIds } }
                : {}),
            ...(query.assignedToUserId ? { assignedToUserId: query.assignedToUserId } : {}),
          };
          const [totalCount, agg, items] = await Promise.all([
            this.prisma.crmDeal.count({ where: dealWhere }),
            this.prisma.crmDeal.aggregate({
              _sum: { estimatedValuePaise: true },
              where: dealWhere,
            }),
            this.prisma.crmDeal.findMany({
              where: dealWhere,
              include: {
                contact: { select: { id: true, fullName: true, displayPhone: true } },
                assignedTo: { select: { id: true, name: true } },
                branch: { select: { id: true, code: true, name: true } },
              },
              orderBy: { updatedAt: 'desc' },
              take: limit,
            }),
          ]);
          return {
            stage: st,
            totalCount,
            totalEstimatedValue: toMoney(agg._sum.estimatedValuePaise ?? 0n, org.baseCurrency, org.currencyExponent),
            cards: items.map((d) => ({
              kind: 'DEAL',
              id: d.id,
              number: d.dealNumber,
              title: d.dealName,
              contactName: d.contact.fullName,
              interest: d.serviceKind,
              estimatedValue: toMoney(d.estimatedValuePaise, org.baseCurrency, org.currencyExponent),
              source: d.serviceKind,
              priority: d.priority,
              assignedTo: d.assignedTo,
              branch: d.branch,
              nextFollowUpAt: d.expectedCloseDate?.toISOString().slice(0, 10) ?? null,
              overdue: false,
              lastActivityAt: d.updatedAt.toISOString(),
              version: d.version,
              status: d.status,
              tags: [] as Array<{ code: string; label: string; colorHex: string }>,
            })),
          };
        }

        const whereSt: Prisma.CrmLeadRecordWhereInput = {
          ...baseLeadWhere,
          currentStageId: st.id,
        };
        const [totalCount, agg, leads] = await Promise.all([
          this.prisma.crmLeadRecord.count({ where: whereSt }),
          this.prisma.crmLeadRecord.aggregate({
            _sum: { estimatedValuePaise: true },
            where: whereSt,
          }),
          this.prisma.crmLeadRecord.findMany({
            where: whereSt,
            include: {
              contact: { select: { id: true, fullName: true } },
              assignedTo: { select: { id: true, name: true } },
              branch: { select: { id: true, code: true, name: true } },
            },
            orderBy: [{ priority: 'desc' }, { updatedAt: 'desc' }],
            take: limit,
          }),
        ]);

        const leadIds = leads.map((l) => l.id);
        const entityTags = leadIds.length
          ? await this.prisma.crmEntityTag.findMany({
              where: { organizationId, entityType: 'LEAD', entityId: { in: leadIds } },
              include: { tag: { select: { code: true, label: true, colorHex: true } } },
            })
          : [];
        const tagsByLead = new Map<string, Array<{ code: string; label: string; colorHex: string }>>();
        for (const et of entityTags) {
          const arr = tagsByLead.get(et.entityId) ?? [];
          arr.push(et.tag);
          tagsByLead.set(et.entityId, arr);
        }

        return {
          stage: st,
          totalCount,
          totalEstimatedValue: toMoney(agg._sum.estimatedValuePaise ?? 0n, org.baseCurrency, org.currencyExponent),
          cards: leads.map((l) => ({
            kind: 'LEAD',
            id: l.id,
            number: l.leadNumber,
            title: l.fullName || l.displayPhone || l.sourceReference || l.leadNumber,
            contactName: l.contact.fullName,
            interest: l.membershipInterest || (l.ptInterest ? 'Personal Training' : 'General Enquiry'),
            estimatedValue: toMoney(l.estimatedValuePaise, org.baseCurrency, org.currencyExponent),
            source: l.originalSource,
            priority: l.priority,
            assignedTo: l.assignedTo,
            branch: l.branch,
            nextFollowUpAt: l.nextFollowUpAt?.toISOString() ?? null,
            overdue: Boolean(l.nextFollowUpAt && l.nextFollowUpAt.getTime() < nowMs && l.status === 'OPEN'),
            lastActivityAt: (l.lastContactAt ?? l.updatedAt).toISOString(),
            version: l.version,
            status: l.status,
            reviewRequired: l.reviewRequired,
            detectedIntent: l.detectedIntent,
            tags: tagsByLead.get(l.id) ?? [],
          })),
        };
      }),
    );

    return { pipeline, columns };
  }

  /**
   * Moves a Lead across Kanban stages with optimistic concurrency (`expectedVersion`),
   * transition allowlists, required fields validation, and strict WON conversion guard.
   */
  async moveLeadStage(
    organizationId: string,
    actorUserId: string,
    leadId: string,
    dto: MoveCrmStageDto,
    ownerCtx?: OwnerResolvedContext,
    options?: { allowDirectWonConversion?: boolean; internalTx?: Prisma.TransactionClient },
  ) {
    const formatLeadSummary = (
      leadRow: Prisma.CrmLeadRecordGetPayload<{ include: { currentStage: true } }>,
      currency: string,
      exponent: number,
    ) => ({
      id: leadRow.id,
      organizationId: leadRow.organizationId,
      branchId: leadRow.branchId,
      contactId: leadRow.contactId,
      customerId: leadRow.customerId,
      pipelineId: leadRow.pipelineId,
      currentStageId: leadRow.currentStageId,
      currentStage: leadRow.currentStage,
      leadNumber: leadRow.leadNumber,
      fullName: leadRow.fullName,
      displayPhone: leadRow.displayPhone,
      email: leadRow.email,
      status: leadRow.status,
      priority: leadRow.priority,
      assignedToUserId: leadRow.assignedToUserId,
      estimatedValue: toMoney(leadRow.estimatedValuePaise, currency, exponent),
      version: leadRow.version,
      stageEnteredAt: leadRow.stageEnteredAt.toISOString(),
      nextFollowUpAt: leadRow.nextFollowUpAt?.toISOString() ?? null,
      convertedAt: leadRow.convertedAt?.toISOString() ?? null,
      lostAt: leadRow.lostAt?.toISOString() ?? null,
    });

    const runMove = async (tx: Prisma.TransactionClient) => {
      const org = await tx.organization.findUniqueOrThrow({ where: { id: organizationId } });
      if (dto.idempotencyKey) {
        const dup = await tx.crmStageTransition.findUnique({
          where: {
            organizationId_idempotencyKey: {
              organizationId,
              idempotencyKey: dto.idempotencyKey,
            },
          },
        });
        if (dup) {
          const dupLead = await tx.crmLeadRecord.findUniqueOrThrow({
            where: { id: leadId },
            include: { currentStage: true },
          });
          return {
            idempotentReplay: true,
            lead: formatLeadSummary(dupLead, org.baseCurrency, org.currencyExponent),
            transition: dup,
          };
        }
      }

      const locked = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM "CrmLeadRecord"
        WHERE id = ${leadId} AND "organizationId" = ${organizationId}
        FOR UPDATE
      `;
      if (locked.length === 0) throw new NotFoundException('Lead not found.');

      const lead = await tx.crmLeadRecord.findUniqueOrThrow({
        where: { id: leadId },
        include: { currentStage: true },
      });

      if (ownerCtx) resolveEffectiveBranchFilter(ownerCtx, lead.branchId, false);
      if (lead.status === 'ARCHIVED' || lead.status === 'MERGED') {
        throw new ConflictException(`Cannot transition lead in status ${lead.status}.`);
      }

      if (dto.expectedVersion !== undefined && dto.expectedVersion !== lead.version) {
        throw new ConflictException(
          `Concurrent update conflict: lead version is v${lead.version}, expected v${dto.expectedVersion}. Refresh board.`,
        );
      }

      const toStage = await tx.crmPipelineStage.findFirst({
        where: { id: dto.toStageId, organizationId, isArchived: false },
      });
      if (!toStage) throw new NotFoundException('Target pipeline stage not found or archived.');
      if (toStage.pipelineId !== lead.pipelineId) {
        throw new BadRequestException('Target stage belongs to a different pipeline.');
      }
      if (toStage.id === lead.currentStageId) {
        throw new ConflictException('Lead is already in this stage.');
      }

      // Guard against dragging directly into WON/Converted without running validated Conversion Workflow
      if (toStage.category === 'WON' && !options?.allowDirectWonConversion) {
        throw new BadRequestException(
          'Cannot bypass conversion workflow: moving to Converted requires completing the guided Lead Conversion flow (Customer -> Plan/PT -> Invoice).',
        );
      }

      if (toStage.allowedFromJson) {
        try {
          const allowedFrom = JSON.parse(toStage.allowedFromJson) as string[];
          if (Array.isArray(allowedFrom) && allowedFrom.length > 0 && !allowedFrom.includes(lead.currentStageId)) {
            throw new BadRequestException(
              `Transition from ${lead.currentStage.name} to ${toStage.name} is disallowed by stage policy.`,
            );
          }
        } catch (err) {
          if (err instanceof BadRequestException) throw err;
        }
      }

      if (toStage.requiredFieldsJson) {
        try {
          const reqFields = JSON.parse(toStage.requiredFieldsJson) as string[];
          for (const rf of reqFields) {
            const val = (lead as Record<string, unknown>)[rf];
            if (val === null || val === undefined || String(val).trim() === '') {
              throw new BadRequestException(
                `Stage "${toStage.name}" requires field "${rf}" before moving card.`,
              );
            }
          }
        } catch (err) {
          if (err instanceof BadRequestException) throw err;
        }
      }

      if (toStage.category === 'LOST' && !dto.lostReasonId && !lead.lostReasonId) {
        throw new BadRequestException('Marking lead Lost requires selecting a valid Lost Reason.');
      }

      const now = new Date();
      const timeInPrevSecs = Math.max(
        0,
        Math.round((now.getTime() - lead.stageEnteredAt.getTime()) / 1000),
      );

      let nextStatus = lead.status;
      if (toStage.category === 'WON') {
        nextStatus = 'CONVERTED';
      } else if (toStage.category === 'LOST') {
        nextStatus = 'LOST';
      } else if (toStage.code === 'QUALIFIED') {
        nextStatus = 'QUALIFIED';
      } else if (lead.status === 'LOST' && toStage.category === 'OPEN') {
        nextStatus = 'OPEN';
      }

      const updatedLead = await tx.crmLeadRecord.update({
        where: { id: lead.id },
        data: {
          currentStageId: toStage.id,
          stageEnteredAt: now,
          status: nextStatus,
          ...(toStage.code === 'QUALIFIED' && !lead.qualifiedAt ? { qualifiedAt: now } : {}),
          ...(toStage.category === 'WON' && !lead.convertedAt ? { convertedAt: now } : {}),
          ...(toStage.category === 'LOST'
            ? {
                lostAt: now,
                lostReasonId: dto.lostReasonId ?? lead.lostReasonId,
                lostReasonDetail: dto.reason?.trim() || lead.lostReasonDetail,
              }
            : {}),
          version: { increment: 1 },
        },
        include: { currentStage: true },
      });

      const transition = await tx.crmStageTransition.create({
        data: {
          organizationId,
          entityType: 'LEAD',
          leadId: lead.id,
          fromStageId: lead.currentStageId,
          toStageId: toStage.id,
          timeInPreviousStageSeconds: timeInPrevSecs,
          reason: dto.reason?.trim() || null,
          idempotencyKey: dto.idempotencyKey ?? null,
          changedByUserId: actorUserId,
          changedAt: now,
        },
      });

      await tx.crmActivity.create({
        data: {
          organizationId,
          contactId: lead.contactId,
          leadId: lead.id,
          customerId: lead.customerId,
          kind: 'STAGE_CHANGE',
          summary: `Stage moved: ${lead.currentStage.name} → ${toStage.name}`,
          detail: dto.reason?.trim() || undefined,
          previousValueJson: JSON.stringify({ stageId: lead.currentStageId, stage: lead.currentStage.code }),
          newValueJson: JSON.stringify({ stageId: toStage.id, stage: toStage.code }),
          systemSource: 'MANUAL',
          actorUserId,
          occurredAt: now,
        },
      });

      await this.automation.fireTriggerTx(tx, {
        organizationId,
        branchId: lead.branchId,
        triggerEvent: 'STAGE_CHANGED',
        entityType: 'LEAD',
        entityId: lead.id,
        leadId: lead.id,
        contactId: lead.contactId,
        customerId: lead.customerId,
        payload: {
          fromStageCode: lead.currentStage.code,
          toStageCode: toStage.code,
          status: nextStatus,
          assignedToUserId: lead.assignedToUserId,
        },
        actorUserId,
        dedupeSalt: `${toStage.id}:${updatedLead.version}`,
      });

      return {
        idempotentReplay: false,
        lead: formatLeadSummary(updatedLead, org.baseCurrency, org.currencyExponent),
        transition,
      };
    };

    const res = options?.internalTx
      ? await runMove(options.internalTx)
      : await this.prisma.$transaction(runMove);

    if (!res.idempotentReplay) {
      await this.auditService.record({
        organizationId,
        branchId: res.lead.branchId,
        actorUserId,
        action: 'CRM_LEAD_STAGE_MOVED',
        resourceType: 'CRM_LEAD',
        resourceId: leadId,
        metadata: {
          fromStageId: res.transition.fromStageId,
          toStageId: res.transition.toStageId,
          version: res.lead.version,
        },
      });
    }
    return res;
  }

  // Tags, Custom Fields, Saved Views & Lead Source configs
  async upsertTag(organizationId: string, dto: UpsertCrmTagDto) {
    return this.prisma.crmTag.upsert({
      where: { organizationId_code: { organizationId, code: dto.code.trim().toUpperCase() } },
      create: {
        organizationId,
        code: dto.code.trim().toUpperCase(),
        label: dto.label.trim(),
        colorHex: dto.colorHex ?? '#E6E6E2',
      },
      update: {
        label: dto.label.trim(),
        ...(dto.colorHex ? { colorHex: dto.colorHex } : {}),
        isArchived: false,
      },
    });
  }

  async attachTagToLead(organizationId: string, leadId: string, tagId: string) {
    const [lead, tag] = await Promise.all([
      this.prisma.crmLeadRecord.findFirst({ where: { id: leadId, organizationId } }),
      this.prisma.crmTag.findFirst({ where: { id: tagId, organizationId, isArchived: false } }),
    ]);
    if (!lead || !tag) throw new NotFoundException('Lead or active tag not found.');
    return this.prisma.crmEntityTag.upsert({
      where: { tagId_entityType_entityId: { tagId: tag.id, entityType: 'LEAD', entityId: lead.id } },
      create: { organizationId, tagId: tag.id, entityType: 'LEAD', entityId: lead.id },
      update: {},
      include: { tag: true },
    });
  }

  async upsertCustomField(organizationId: string, dto: UpsertCustomFieldDefDto) {
    return this.prisma.crmCustomFieldDefinition.upsert({
      where: {
        organizationId_targetEntity_fieldKey: {
          organizationId,
          targetEntity: dto.targetEntity,
          fieldKey: dto.fieldKey.trim().toLowerCase(),
        },
      },
      create: {
        organizationId,
        targetEntity: dto.targetEntity,
        fieldKey: dto.fieldKey.trim().toLowerCase(),
        label: dto.label.trim(),
        fieldType: dto.fieldType,
        optionsJson: dto.options ? JSON.stringify(dto.options) : null,
        isRequired: dto.isRequired ?? false,
        displayOrder: dto.displayOrder ?? 100,
      },
      update: {
        label: dto.label.trim(),
        fieldType: dto.fieldType,
        ...(dto.options !== undefined ? { optionsJson: JSON.stringify(dto.options) } : {}),
        ...(dto.isRequired !== undefined ? { isRequired: dto.isRequired } : {}),
        ...(dto.displayOrder !== undefined ? { displayOrder: dto.displayOrder } : {}),
        isArchived: false,
      },
    });
  }

  async setCustomFieldValues(organizationId: string, dto: SetCustomFieldValuesDto) {
    const defIds = dto.values.map((v) => v.definitionId);
    const defs = await this.prisma.crmCustomFieldDefinition.findMany({
      where: { id: { in: defIds }, organizationId, targetEntity: dto.entityType, isArchived: false },
    });
    if (defs.length !== new Set(defIds).size) {
      throw new BadRequestException('One or more custom field definitions are invalid for this entity.');
    }
    const defMap = new Map(defs.map((d) => [d.id, d]));

    const ops = dto.values.map((entry) => {
      const def = defMap.get(entry.definitionId)!;
      if (def.isRequired && (entry.value === null || entry.value === undefined || entry.value === '')) {
        throw new BadRequestException(`Custom field "${def.label}" is required.`);
      }
      if (def.fieldType === 'NUMBER' && entry.value !== null && entry.value !== undefined && Number.isNaN(Number(entry.value))) {
        throw new BadRequestException(`Custom field "${def.label}" must be numeric.`);
      }
      return this.prisma.crmCustomFieldValue.upsert({
        where: { definitionId_entityId: { definitionId: def.id, entityId: dto.entityId } },
        create: {
          organizationId,
          definitionId: def.id,
          entityType: dto.entityType,
          entityId: dto.entityId,
          valueJson: JSON.stringify(entry.value ?? null),
        },
        update: {
          valueJson: JSON.stringify(entry.value ?? null),
        },
      });
    });
    return this.prisma.$transaction(ops);
  }

  async createSavedView(
    organizationId: string,
    ownerUserId: string,
    dto: CreateCrmSavedViewDto,
  ) {
    try {
      JSON.parse(dto.filtersJson);
    } catch {
      throw new BadRequestException('filtersJson must be valid JSON.');
    }
    return this.prisma.crmSavedView.create({
      data: {
        organizationId,
        targetEntity: dto.targetEntity,
        name: dto.name.trim(),
        slug: sha256Hex(dto.name.trim().toLowerCase()).slice(0, 12),
        filtersJson: dto.filtersJson,
        columnsJson: dto.columnsJson ?? null,
        isShared: dto.isShared ?? true,
        ownerUserId,
      },
    });
  }

  async createLeadSource(organizationId: string, dto: CreateCrmSourceDto) {
    if (dto.branchId) {
      const br = await this.prisma.branch.findFirst({ where: { id: dto.branchId, organizationId } });
      if (!br) throw new NotFoundException('Branch not found.');
    }
    return this.prisma.crmLeadSourceConfig.upsert({
      where: { organizationId_code: { organizationId, code: dto.code.trim().toUpperCase() } },
      create: {
        organizationId,
        branchId: dto.branchId ?? null,
        code: dto.code.trim().toUpperCase(),
        name: dto.name.trim(),
        category: dto.category,
        defaultCampaign: dto.defaultCampaign?.trim() || null,
      },
      update: {
        name: dto.name.trim(),
        category: dto.category,
        ...(dto.defaultCampaign !== undefined ? { defaultCampaign: dto.defaultCampaign?.trim() || null } : {}),
        isArchived: false,
      },
    });
  }
}
