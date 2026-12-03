import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  CrmContactMethodKind,
  CrmPipelineServiceKind,
  Prisma,
} from '@prisma/client';
import { MoneyHelper } from '../../common/money/money.helper';
import { PrismaService } from '../../prisma/prisma.service';
import { AccountingSetupService } from '../accounting/accounting-setup.service';
import { OwnerAuditService } from '../audit/owner-audit.service';
import {
  allocateOperationalNumberTx,
  parseIsoDateStrict,
  resolveEffectiveBranchFilter,
  toMoney,
} from '../finance/finance.helpers';
import { OwnerResolvedContext } from '../rbac/owner-rbac.decorator';
import { CrmAutomationService } from './crm-automation.service';
import { classifyTextAgainstRules } from './crm-classifier.util';
import { CrmContactsService } from './crm-contacts.service';
import { CrmPipelinesService } from './crm-pipelines.service';
import {
  AssignCrmLeadDto,
  BulkAssignLeadsDto,
  CreateCrmActivityDto,
  CreateCrmDealDto,
  CreateCrmLeadDto,
  DisqualifyLeadDto,
  MarkLeadLostDto,
  MoveCrmStageDto,
  UpdateCrmDealDto,
  UpdateCrmLeadDto,
} from './crm.dto';
import {
  computeSlaDeadline,
  normalizeEmailConservative,
  normalizePhoneBundle,
  sanitizeUntrustedText,
} from './crm.helpers';

@Injectable()
export class CrmLeadsDealsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly setupService: AccountingSetupService,
    private readonly auditService: OwnerAuditService,
    private readonly pipelines: CrmPipelinesService,
    private readonly contacts: CrmContactsService,
    private readonly automation: CrmAutomationService,
  ) {}

  private serializeLeadRow(
    lead: Prisma.CrmLeadRecordGetPayload<{
      include: {
        currentStage: true;
        branch: { select: { id: true; code: true; name: true } };
        contact: { select: { id: true; contactCode: true; fullName: true; displayPhone: true } };
        assignedTo: { select: { id: true; name: true; role: true } };
        lostReason: { select: { id: true; code: true; label: true } };
      };
    }>,
    currency: string,
    exponent: number,
    tags: Array<{ code: string; label: string; colorHex: string }> = [],
  ) {
    const nowMs = Date.now();
    return {
      id: lead.id,
      organizationId: lead.organizationId,
      branchId: lead.branchId,
      branch: lead.branch,
      contactId: lead.contactId,
      contact: lead.contact,
      customerId: lead.customerId,
      pipelineId: lead.pipelineId,
      currentStageId: lead.currentStageId,
      currentStage: lead.currentStage,
      assignedToUserId: lead.assignedToUserId,
      assignedTo: lead.assignedTo,
      leadNumber: lead.leadNumber,
      fullName: lead.fullName,
      displayPhone: lead.displayPhone,
      normalizedE164: lead.normalizedE164,
      email: lead.email,
      preferredLanguage: lead.preferredLanguage,
      preferredChannel: lead.preferredChannel,
      originalSource: lead.originalSource,
      latestSource: lead.latestSource,
      sourceReference: lead.sourceReference,
      campaignName: lead.campaignName,
      referralRef: lead.referralRef,
      enquiryAt: lead.enquiryAt.toISOString(),
      membershipInterest: lead.membershipInterest,
      ptInterest: lead.ptInterest,
      preferredLocation: lead.preferredLocation,
      preferredJoiningDate: lead.preferredJoiningDate?.toISOString().slice(0, 10) ?? null,
      budgetNote: lead.budgetNote,
      estimatedValue: toMoney(lead.estimatedValuePaise, currency, exponent),
      status: lead.status,
      priority: lead.priority,
      nextFollowUpAt: lead.nextFollowUpAt?.toISOString() ?? null,
      overdue: Boolean(
        lead.nextFollowUpAt &&
          lead.nextFollowUpAt.getTime() < nowMs &&
          (lead.status === 'OPEN' || lead.status === 'QUALIFIED'),
      ),
      lastContactAt: lead.lastContactAt?.toISOString() ?? null,
      firstAssignedAt: lead.firstAssignedAt?.toISOString() ?? null,
      firstResponseAt: lead.firstResponseAt?.toISOString() ?? null,
      stageEnteredAt: lead.stageEnteredAt.toISOString(),
      qualifiedAt: lead.qualifiedAt?.toISOString() ?? null,
      convertedAt: lead.convertedAt?.toISOString() ?? null,
      lostAt: lead.lostAt?.toISOString() ?? null,
      lostReason: lead.lostReason,
      lostReasonDetail: lead.lostReasonDetail,
      disqualifyReason: lead.disqualifyReason,
      notes: lead.notes,
      reviewRequired: lead.reviewRequired,
      detectedIntent: lead.detectedIntent,
      classificationVersion: lead.classificationVersion,
      isDuplicateDismissed: lead.isDuplicateDismissed,
      version: lead.version,
      tags,
      createdAt: lead.createdAt.toISOString(),
      updatedAt: lead.updatedAt.toISOString(),
    };
  }

  private serializeDealRow(
    deal: Prisma.CrmDealGetPayload<{
      include: {
        currentStage: true;
        branch: { select: { id: true; code: true; name: true } };
        contact: { select: { id: true; contactCode: true; fullName: true; displayPhone: true } };
        assignedTo: { select: { id: true; name: true } };
      };
    }>,
    currency: string,
    exponent: number,
  ) {
    return {
      id: deal.id,
      organizationId: deal.organizationId,
      legalEntityId: deal.legalEntityId,
      branchId: deal.branchId,
      branch: deal.branch,
      contactId: deal.contactId,
      contact: deal.contact,
      leadId: deal.leadId,
      customerId: deal.customerId,
      pipelineId: deal.pipelineId,
      currentStageId: deal.currentStageId,
      currentStage: deal.currentStage,
      assignedToUserId: deal.assignedToUserId,
      assignedTo: deal.assignedTo,
      dealNumber: deal.dealNumber,
      dealName: deal.dealName,
      serviceKind: deal.serviceKind,
      interestedPlanId: deal.interestedPlanId,
      interestedPackageId: deal.interestedPackageId,
      estimatedValue: toMoney(deal.estimatedValuePaise, currency, exponent),
      probabilityPct: deal.probabilityPct,
      expectedCloseDate: deal.expectedCloseDate?.toISOString().slice(0, 10) ?? null,
      priority: deal.priority,
      status: deal.status,
      stageEnteredAt: deal.stageEnteredAt.toISOString(),
      wonAt: deal.wonAt?.toISOString() ?? null,
      lostAt: deal.lostAt?.toISOString() ?? null,
      version: deal.version,
      createdAt: deal.createdAt.toISOString(),
      updatedAt: deal.updatedAt.toISOString(),
    };
  }

  async resolveAutoAssigneeTx(
    tx: Prisma.TransactionClient,
    organizationId: string,
    branchId: string,
    serviceKind?: CrmPipelineServiceKind | null,
    language?: string | null,
  ): Promise<string | null> {
    const rules = await tx.crmAssignmentRule.findMany({
      where: {
        organizationId,
        isActive: true,
        OR: [{ branchId }, { branchId: null }],
      },
      orderBy: [{ branchId: 'desc' }, { priorityOrder: 'asc' }],
    });

    for (const rule of rules) {
      if (rule.serviceKind && serviceKind && rule.serviceKind !== serviceKind) continue;
      if (rule.language && language && rule.language.toLowerCase() !== language.toLowerCase()) continue;

      let eligibleIds: string[] = [];
      try {
        eligibleIds = JSON.parse(rule.eligibleUserIdsJson) as string[];
      } catch {
        eligibleIds = [];
      }
      if (!Array.isArray(eligibleIds) || eligibleIds.length === 0) continue;

      if (rule.strategy === 'WORKLOAD_BASED') {
        const counts = await Promise.all(
          eligibleIds.map(async (uid) => ({
            uid,
            openCount: await tx.crmLeadRecord.count({
              where: { organizationId, assignedToUserId: uid, status: { in: ['OPEN', 'QUALIFIED'] } },
            }),
          })),
        );
        counts.sort((a, b) => a.openCount - b.openCount);
        return counts[0]?.uid ?? null;
      }

      // Atomic round-robin cursor rotation inside transaction
      const idx = rule.roundRobinCursor % eligibleIds.length;
      const chosen = eligibleIds[idx];
      await tx.crmAssignmentRule.update({
        where: { id: rule.id },
        data: { roundRobinCursor: (idx + 1) % eligibleIds.length },
      });
      return chosen;
    }

    return null;
  }

  private async verifyOrgMemberTx(
    tx: Prisma.TransactionClient,
    organizationId: string,
    userId: string,
  ) {
    const member = await tx.orgMembership.findFirst({
      where: { organizationId, userId, isActive: true },
      include: { user: { select: { id: true, name: true, role: true } } },
    });
    if (!member) {
      throw new BadRequestException('Assignee must be an active member of this organization.');
    }
    return member.user;
  }

  private safeIsoDate(val: string): Date {
    try {
      return parseIsoDateStrict(val);
    } catch (err) {
      throw new BadRequestException(err instanceof Error ? err.message : 'Invalid YYYY-MM-DD date.');
    }
  }

  async createLead(
    organizationId: string,
    actorUserId: string,
    dto: CreateCrmLeadDto,
    ownerCtx?: OwnerResolvedContext,
  ) {
    const effBranchId = ownerCtx
      ? resolveEffectiveBranchFilter(ownerCtx, dto.branchId, false)!
      : dto.branchId;

    const { organization, legalEntity } = await this.setupService.resolveEntity(organizationId);
    const defaultPipeline = await this.pipelines.ensureBootstrapped(organizationId);

    const estValuePaise = dto.estimatedValuePaiseStr
      ? MoneyHelper.parseMinorUnitsInput(dto.estimatedValuePaiseStr)
      : 0n;
    const phone = normalizePhoneBundle(dto.phone);
    const emailNorm = normalizeEmailConservative(dto.email);
    const prefJoinDate = dto.preferredJoiningDate
      ? this.safeIsoDate(dto.preferredJoiningDate)
      : null;

    const result = await this.prisma.$transaction(async (tx) => {
      const branch = await tx.branch.findFirst({
        where: { id: effBranchId, organizationId },
      });
      if (!branch) throw new NotFoundException('Branch not found in organization.');

      const pipeline = dto.pipelineId
        ? await tx.crmPipeline.findFirst({
            where: { id: dto.pipelineId, organizationId, isArchived: false },
            include: { stages: { where: { isArchived: false }, orderBy: { displayOrder: 'asc' } } },
          })
        : defaultPipeline;
      if (!pipeline || pipeline.stages.length === 0) {
        throw new NotFoundException('Pipeline or active stage not found.');
      }

      const stage = dto.stageId
        ? pipeline.stages.find((s) => s.id === dto.stageId)
        : pipeline.stages.find((s) => s.code === 'NEW_LEAD') ?? pipeline.stages[0];
      if (!stage) throw new NotFoundException('Initial pipeline stage not found.');

      let assigneeId: string | null = dto.assignedToUserId ?? null;
      if (assigneeId) {
        await this.verifyOrgMemberTx(tx, organizationId, assigneeId);
      } else if (dto.autoAssign) {
        assigneeId = await this.resolveAutoAssigneeTx(
          tx,
          organizationId,
          branch.id,
          pipeline.serviceKind,
          dto.preferredLanguage,
        );
      }

      const dupScan = await this.contacts.findDuplicatesTx(tx, organizationId, {
        phone: dto.phone,
        email: dto.email,
        fullName: dto.fullName,
        excludeContactId: dto.contactId,
      });

      let contactId = dto.contactId;
      if (contactId) {
        const existingContact = await tx.crmContact.findFirst({
          where: { id: contactId, organizationId, status: 'ACTIVE' },
        });
        if (!existingContact) throw new NotFoundException('Provided contactId not found.');
      } else {
        const contactCode = await allocateOperationalNumberTx(
          tx,
          organization.id,
          legalEntity.id,
          'CRM_CONTACT',
          'CON',
        );
        const createdContact = await tx.crmContact.create({
          data: {
            organizationId,
            branchId: branch.id,
            customerId: dto.customerId ?? null,
            contactCode,
            fullName: sanitizeUntrustedText(dto.fullName || dto.phone || dto.email || contactCode, 120),
            displayPhone: phone.displayPhone,
            normalizedPhone: phone.normalizedDigits,
            normalizedE164: phone.normalizedE164,
            email: dto.email?.trim() || null,
            normalizedEmail: emailNorm,
            preferredLanguage: dto.preferredLanguage?.trim() || null,
            preferredChannel: dto.preferredChannel ?? 'NONE',
            sourceChannelOrigin: dto.source ?? 'MANUAL',
            createdByUserId: actorUserId,
          },
        });
        contactId = createdContact.id;

        const methods: Array<{
          kind: CrmContactMethodKind;
          rawValue: string;
          normalizedValue: string;
          isPrimary?: boolean;
        }> = [];
        if (phone.normalizedDigits && phone.displayPhone) {
          methods.push({
            kind: 'PHONE',
            rawValue: phone.displayPhone,
            normalizedValue: phone.normalizedE164 ?? phone.normalizedDigits,
            isPrimary: true,
          });
        }
        if (emailNorm && dto.email) {
          methods.push({
            kind: 'EMAIL',
            rawValue: dto.email.trim(),
            normalizedValue: emailNorm,
            isPrimary: true,
          });
        }
        await this.contacts.upsertContactMethodsTx(tx, organizationId, contactId, methods);

        await tx.crmCommunicationConsent.create({
          data: {
            organizationId,
            contactId,
            customerId: dto.customerId ?? null,
            operationalOptIn: true,
            promotionalOptIn: Boolean(dto.marketingConsent),
            preferredChannel: dto.preferredChannel ?? 'NONE',
            consentSource: 'LEAD_CREATE',
            consentedAt: new Date(),
            updatedByUserId: actorUserId,
          },
        });
      }

      const leadNumber = await allocateOperationalNumberTx(
        tx,
        organization.id,
        legalEntity.id,
        'CRM_LEAD',
        'LD',
      );

      let nextFollowUpAt: Date | null = null;
      if (dto.nextFollowUpAtIso) {
        nextFollowUpAt = new Date(dto.nextFollowUpAtIso);
        if (Number.isNaN(nextFollowUpAt.getTime())) {
          throw new BadRequestException('Invalid nextFollowUpAtIso timestamp.');
        }
      } else {
        const [slaPolicy, bh] = await Promise.all([
          tx.crmSlaPolicy.findFirst({
            where: {
              organizationId,
              isActive: true,
              OR: [{ branchId: branch.id }, { branchId: null }],
            },
            orderBy: [{ branchId: 'desc' }],
          }),
          tx.crmBusinessHoursConfig.findFirst({
            where: { organizationId, OR: [{ branchId: branch.id }, { branchId: null }] },
            orderBy: [{ branchId: 'desc' }],
          }),
        ]);
        const slaMins = slaPolicy?.firstResponseMins ?? stage.slaMinutes ?? 30;
        nextFollowUpAt = computeSlaDeadline(new Date(), slaMins, {
          weeklyHoursJson: bh?.weeklyHoursJson,
          holidaysJson: bh?.holidaysJson,
          timezone: bh?.timezone,
        });
      }

      let detectedIntent: string | null = null;
      let classificationVersion: string | null = null;
      let reviewRequired = false;
      const textForClassify = [dto.membershipInterest, dto.notes].filter(Boolean).join(' ');
      let classificationOut: ReturnType<typeof classifyTextAgainstRules> | null = null;

      if (dto.autoClassify && textForClassify.trim()) {
        const rules = await tx.crmClassificationRule.findMany({
          where: { organizationId, isActive: true },
        });
        classificationOut = classifyTextAgainstRules(
          textForClassify,
          rules.map((r) => ({
            code: r.code,
            name: r.name,
            languageHint: r.languageHint,
            intentCategory: r.intentCategory,
            patterns: JSON.parse(r.patternsJson) as string[],
            suggestedTags: r.suggestedTagsJson ? (JSON.parse(r.suggestedTagsJson) as string[]) : [],
            suggestedAction: r.suggestedAction,
            ruleStrengthPct: r.ruleStrengthPct,
            priorityOrder: r.priorityOrder,
            version: r.version,
          })),
        );
        detectedIntent = classificationOut.detectedIntent;
        classificationVersion = classificationOut.classifierVersion;
        reviewRequired = classificationOut.reviewRequired;
      }

      const now = new Date();
      const lead = await tx.crmLeadRecord.create({
        data: {
          organizationId,
          branchId: branch.id,
          contactId,
          customerId: dto.customerId ?? null,
          pipelineId: pipeline.id,
          currentStageId: stage.id,
          assignedToUserId: assigneeId,
          leadNumber,
          fullName: dto.fullName ? sanitizeUntrustedText(dto.fullName, 120) : null,
          displayPhone: phone.displayPhone,
          normalizedPhone: phone.normalizedDigits,
          normalizedE164: phone.normalizedE164,
          email: dto.email?.trim() || null,
          normalizedEmail: emailNorm,
          preferredLanguage: dto.preferredLanguage?.trim() || null,
          preferredChannel: dto.preferredChannel ?? 'NONE',
          originalSource: dto.source ?? 'MANUAL',
          latestSource: dto.source ?? 'MANUAL',
          sourceReference: dto.sourceReference ? sanitizeUntrustedText(dto.sourceReference, 120) : null,
          campaignName: dto.campaignName ? sanitizeUntrustedText(dto.campaignName, 120) : null,
          referralRef: dto.referralRef ? sanitizeUntrustedText(dto.referralRef, 120) : null,
          membershipInterest: dto.membershipInterest
            ? sanitizeUntrustedText(dto.membershipInterest, 150)
            : null,
          ptInterest: Boolean(dto.ptInterest),
          preferredLocation: dto.preferredLocation
            ? sanitizeUntrustedText(dto.preferredLocation, 120)
            : null,
          preferredJoiningDate: prefJoinDate,
          budgetNote: dto.budgetNote ? sanitizeUntrustedText(dto.budgetNote, 100) : null,
          estimatedValuePaise: estValuePaise,
          priority: dto.priority ?? 'MEDIUM',
          nextFollowUpAt,
          firstAssignedAt: assigneeId ? now : null,
          stageEnteredAt: now,
          notes: dto.notes ? sanitizeUntrustedText(dto.notes, 1000) : null,
          reviewRequired,
          detectedIntent,
          classificationVersion,
          createdByUserId: actorUserId,
        },
        include: {
          currentStage: true,
          branch: { select: { id: true, code: true, name: true } },
          contact: { select: { id: true, contactCode: true, fullName: true, displayPhone: true } },
          assignedTo: { select: { id: true, name: true, role: true } },
          lostReason: { select: { id: true, code: true, label: true } },
        },
      });

      if (dto.tagIds?.length) {
        const validTags = await tx.crmTag.findMany({
          where: { id: { in: dto.tagIds }, organizationId, isArchived: false },
        });
        for (const t of validTags) {
          await tx.crmEntityTag.upsert({
            where: {
              tagId_entityType_entityId: { tagId: t.id, entityType: 'LEAD', entityId: lead.id },
            },
            create: { organizationId, tagId: t.id, entityType: 'LEAD', entityId: lead.id },
            update: {},
          });
        }
      }

      if (classificationOut) {
        await tx.crmClassificationResult.create({
          data: {
            organizationId,
            leadId: lead.id,
            rawText: textForClassify,
            detectedIntent: classificationOut.detectedIntent,
            secondaryIntent: classificationOut.secondaryIntent,
            ruleStrengthLabel: classificationOut.ruleStrengthLabel,
            confidenceScore: classificationOut.confidenceScore,
            matchedRuleCode: classificationOut.matchedRuleCode,
            suggestedTagsJson: JSON.stringify(classificationOut.suggestedTags),
            suggestedAction: classificationOut.suggestedAction,
            suggestedStageCode: classificationOut.suggestedStageCode,
            reviewRequired: classificationOut.reviewRequired,
            classifierVersion: classificationOut.classifierVersion,
            providerKind: 'DETERMINISTIC',
          },
        });
      }

      await tx.crmFollowUpTask.create({
        data: {
          organizationId,
          branchId: branch.id,
          leadId: lead.id,
          contactId,
          taskType: 'CONTACT_NEW_LEAD',
          title: `Contact ${lead.fullName || lead.leadNumber} (${lead.originalSource})`,
          assignedToUserId: assigneeId,
          priority: lead.priority,
          dueAt: nextFollowUpAt ?? new Date(now.getTime() + 30 * 60000),
          slaDueAt: nextFollowUpAt ?? undefined,
          dedupeKey: `initial-contact:${lead.id}`,
          createdByUserId: actorUserId,
        },
      });

      await tx.crmActivity.create({
        data: {
          organizationId,
          contactId,
          leadId: lead.id,
          kind: 'ENQUIRY_INBOUND',
          summary: `Lead created (${lead.leadNumber}) via ${lead.originalSource}`,
          detail: lead.membershipInterest || lead.notes || undefined,
          systemSource: 'MANUAL',
          actorUserId,
          occurredAt: now,
        },
      });

      await this.automation.fireTriggerTx(tx, {
        organizationId,
        branchId: branch.id,
        triggerEvent: 'LEAD_CREATED',
        entityType: 'LEAD',
        entityId: lead.id,
        leadId: lead.id,
        contactId,
        payload: {
          source: lead.originalSource,
          priority: lead.priority,
          assignedToUserId: assigneeId,
          detectedIntent,
        },
        actorUserId,
        dedupeSalt: lead.id,
      });

      return { lead, dupScan };
    });

    await this.auditService.record({
      organizationId,
      branchId: result.lead.branchId,
      actorUserId,
      action: 'CRM_LEAD_CREATED',
      resourceType: 'CRM_LEAD',
      resourceId: result.lead.id,
      metadata: {
        leadNumber: result.lead.leadNumber,
        duplicateMatches: result.dupScan.candidates.length,
      },
    });

    return {
      lead: this.serializeLeadRow(result.lead, organization.baseCurrency, organization.currencyExponent),
      duplicateScan: result.dupScan,
    };
  }

  async listLeads(
    organizationId: string,
    query: {
      branchId?: string;
      pipelineId?: string;
      stageId?: string;
      status?: string;
      priority?: string;
      source?: string;
      assignedToUserId?: string;
      reviewRequired?: string;
      search?: string;
      page?: number;
      limit?: number;
    },
    ownerCtx?: OwnerResolvedContext,
  ) {
    const org = await this.prisma.organization.findUniqueOrThrow({ where: { id: organizationId } });
    const effBranch = ownerCtx
      ? resolveEffectiveBranchFilter(ownerCtx, query.branchId, true)
      : query.branchId;

    const page = Math.max(Number(query.page ?? 1), 1);
    const limit = Math.min(Math.max(Number(query.limit ?? 30), 1), 100);
    const search = query.search?.trim();

    const where: Prisma.CrmLeadRecordWhereInput = {
      organizationId,
      status: query.status
        ? (query.status as Prisma.EnumCrmLeadStatusFilter)
        : { notIn: ['ARCHIVED', 'MERGED'] },
      ...(effBranch
        ? { branchId: effBranch }
        : ownerCtx && !ownerCtx.hasAllBranchAccess
          ? { branchId: { in: ownerCtx.allowedBranchIds } }
          : {}),
      ...(query.pipelineId ? { pipelineId: query.pipelineId } : {}),
      ...(query.stageId ? { currentStageId: query.stageId } : {}),
      ...(query.priority ? { priority: query.priority as Prisma.EnumCrmPriorityFilter } : {}),
      ...(query.source ? { originalSource: query.source as Prisma.EnumCrmSourceCategoryFilter } : {}),
      ...(query.assignedToUserId ? { assignedToUserId: query.assignedToUserId } : {}),
      ...(query.reviewRequired === 'true' ? { reviewRequired: true } : {}),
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

    const [total, items] = await Promise.all([
      this.prisma.crmLeadRecord.count({ where }),
      this.prisma.crmLeadRecord.findMany({
        where,
        include: {
          currentStage: true,
          branch: { select: { id: true, code: true, name: true } },
          contact: { select: { id: true, contactCode: true, fullName: true, displayPhone: true } },
          assignedTo: { select: { id: true, name: true, role: true } },
          lostReason: { select: { id: true, code: true, label: true } },
        },
        orderBy: [{ priority: 'desc' }, { updatedAt: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
    ]);

    const leadIds = items.map((i) => i.id);
    const entityTags = leadIds.length
      ? await this.prisma.crmEntityTag.findMany({
          where: { organizationId, entityType: 'LEAD', entityId: { in: leadIds } },
          include: { tag: { select: { code: true, label: true, colorHex: true } } },
        })
      : [];
    const tagMap = new Map<string, Array<{ code: string; label: string; colorHex: string }>>();
    for (const et of entityTags) {
      const list = tagMap.get(et.entityId) ?? [];
      list.push(et.tag);
      tagMap.set(et.entityId, list);
    }

    return {
      total,
      page,
      limit,
      leads: items.map((l) =>
        this.serializeLeadRow(l, org.baseCurrency, org.currencyExponent, tagMap.get(l.id) ?? []),
      ),
    };
  }

  async getLeadDetail(
    organizationId: string,
    leadId: string,
    ownerCtx?: OwnerResolvedContext,
  ) {
    const org = await this.prisma.organization.findUniqueOrThrow({ where: { id: organizationId } });
    const lead = await this.prisma.crmLeadRecord.findFirst({
      where: { id: leadId, organizationId },
      include: {
        currentStage: true,
        pipeline: {
          include: { stages: { where: { isArchived: false }, orderBy: { displayOrder: 'asc' } } },
        },
        branch: { select: { id: true, code: true, name: true } },
        contact: {
          include: {
            methods: true,
            consents: { take: 1 },
          },
        },
        assignedTo: { select: { id: true, name: true, role: true } },
        lostReason: { select: { id: true, code: true, label: true } },
        stageTransitions: {
          include: {
            fromStage: { select: { id: true, code: true, name: true } },
            toStage: { select: { id: true, code: true, name: true } },
            changedBy: { select: { id: true, name: true } },
          },
          orderBy: { changedAt: 'desc' },
          take: 30,
        },
        activities: {
          include: { actor: { select: { id: true, name: true, role: true } } },
          orderBy: { occurredAt: 'desc' },
          take: 60,
        },
        tasks: {
          include: { assignedTo: { select: { id: true, name: true } } },
          orderBy: { dueAt: 'asc' },
        },
        trialBookings: {
          include: { assignedStaff: { select: { id: true, name: true } } },
          orderBy: { scheduledStartAt: 'desc' },
        },
        deals: {
          include: {
            currentStage: true,
            branch: { select: { id: true, code: true, name: true } },
            contact: { select: { id: true, contactCode: true, fullName: true, displayPhone: true } },
            assignedTo: { select: { id: true, name: true } },
          },
          orderBy: { createdAt: 'desc' },
        },
        quotations: {
          include: { lines: { orderBy: { lineOrder: 'asc' } } },
          orderBy: { createdAt: 'desc' },
        },
        conversions: true,
        classifications: { orderBy: { createdAt: 'desc' }, take: 15 },
        messageDrafts: { orderBy: { createdAt: 'desc' }, take: 20 },
      },
    });
    if (!lead) throw new NotFoundException('Lead not found.');
    if (ownerCtx && !ownerCtx.hasAllBranchAccess) {
      resolveEffectiveBranchFilter(ownerCtx, lead.branchId, false);
    }

    const [entityTags, customValues, dupScan] = await Promise.all([
      this.prisma.crmEntityTag.findMany({
        where: { organizationId, entityType: 'LEAD', entityId: lead.id },
        include: { tag: { select: { id: true, code: true, label: true, colorHex: true } } },
      }),
      this.prisma.crmCustomFieldValue.findMany({
        where: { organizationId, entityType: 'LEAD', entityId: lead.id },
        include: { definition: true },
      }),
      this.contacts.findDuplicatesTx(this.prisma, organizationId, {
        phone: lead.displayPhone,
        email: lead.email,
        fullName: lead.fullName,
        excludeContactId: lead.contactId,
      }),
    ]);

    const cur = org.baseCurrency;
    const exp = org.currencyExponent;

    return {
      lead: this.serializeLeadRow(
        lead,
        cur,
        exp,
        entityTags.map((et) => et.tag),
      ),
      pipeline: lead.pipeline,
      contact: {
        id: lead.contact.id,
        contactCode: lead.contact.contactCode,
        fullName: lead.contact.fullName,
        displayPhone: lead.contact.displayPhone,
        email: lead.contact.email,
        preferredChannel: lead.contact.preferredChannel,
        methods: lead.contact.methods,
        consent: lead.contact.consents[0] ?? null,
      },
      customFields: customValues.map((cv) => ({
        definitionId: cv.definitionId,
        fieldKey: cv.definition.fieldKey,
        label: cv.definition.label,
        fieldType: cv.definition.fieldType,
        value: cv.valueJson ? JSON.parse(cv.valueJson) : null,
      })),
      stageTransitions: lead.stageTransitions,
      activities: lead.activities,
      tasks: lead.tasks,
      trialBookings: lead.trialBookings,
      deals: lead.deals.map((d) => this.serializeDealRow(d, cur, exp)),
      quotations: lead.quotations.map((q) => ({
        id: q.id,
        quotationNumber: q.quotationNumber,
        status: q.status,
        issueDate: q.issueDate.toISOString().slice(0, 10),
        expiryDate: q.expiryDate.toISOString().slice(0, 10),
        grandTotal: toMoney(q.grandTotalPaise, cur, exp),
        convertedInvoiceId: q.convertedInvoiceId,
        linesCount: q.lines.length,
      })),
      conversions: lead.conversions.map((c) => ({
        id: c.id,
        idempotencyKey: c.idempotencyKey,
        customerId: c.customerId,
        membershipContractId: c.membershipContractId,
        ptContractId: c.ptContractId,
        invoiceId: c.invoiceId,
        status: c.status,
        paymentStatus: c.paymentStatus,
        commercialAmount: toMoney(c.commercialAmountPaise, cur, exp),
        convertedAt: c.convertedAt.toISOString(),
      })),
      classifications: lead.classifications,
      messageDrafts: lead.messageDrafts,
      duplicateCandidates: dupScan,
    };
  }

  async updateLead(
    organizationId: string,
    actorUserId: string,
    leadId: string,
    dto: UpdateCrmLeadDto,
    ownerCtx?: OwnerResolvedContext,
  ) {
    const org = await this.prisma.organization.findUniqueOrThrow({ where: { id: organizationId } });
    const updated = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.crmLeadRecord.findFirst({
        where: { id: leadId, organizationId },
      });
      if (!existing) throw new NotFoundException('Lead not found.');
      if (ownerCtx && !ownerCtx.hasAllBranchAccess) {
        resolveEffectiveBranchFilter(ownerCtx, existing.branchId, false);
      }
      if (dto.expectedVersion !== undefined && dto.expectedVersion !== existing.version) {
        throw new ConflictException(
          `Concurrent update conflict: lead version is v${existing.version}, expected v${dto.expectedVersion}.`,
        );
      }
      if (dto.branchId && dto.branchId !== existing.branchId) {
        if (ownerCtx && !ownerCtx.hasAllBranchAccess) {
          resolveEffectiveBranchFilter(ownerCtx, dto.branchId, false);
        }
        const br = await tx.branch.findFirst({ where: { id: dto.branchId, organizationId } });
        if (!br) throw new NotFoundException('Target branch not found.');
      }

      const phone = dto.phone !== undefined ? normalizePhoneBundle(dto.phone) : undefined;
      const emailNorm = dto.email !== undefined ? normalizeEmailConservative(dto.email) : undefined;
      const estValuePaise =
        dto.estimatedValuePaiseStr !== undefined
          ? MoneyHelper.parseMinorUnitsInput(dto.estimatedValuePaiseStr)
          : undefined;
      const prefJoin =
        dto.preferredJoiningDate !== undefined
          ? this.safeIsoDate(dto.preferredJoiningDate)
          : undefined;
      let nextFollow: Date | undefined;
      if (dto.nextFollowUpAtIso !== undefined) {
        nextFollow = new Date(dto.nextFollowUpAtIso);
        if (Number.isNaN(nextFollow.getTime())) {
          throw new BadRequestException('Invalid nextFollowUpAtIso.');
        }
      }

      return tx.crmLeadRecord.update({
        where: { id: existing.id },
        data: {
          ...(dto.branchId ? { branchId: dto.branchId } : {}),
          ...(dto.fullName !== undefined
            ? { fullName: dto.fullName ? sanitizeUntrustedText(dto.fullName, 120) : null }
            : {}),
          ...(phone
            ? {
                displayPhone: phone.displayPhone,
                normalizedPhone: phone.normalizedDigits,
                normalizedE164: phone.normalizedE164,
              }
            : {}),
          ...(dto.email !== undefined
            ? { email: dto.email?.trim() || null, normalizedEmail: emailNorm }
            : {}),
          ...(dto.preferredLanguage !== undefined
            ? { preferredLanguage: dto.preferredLanguage?.trim() || null }
            : {}),
          ...(dto.preferredChannel !== undefined ? { preferredChannel: dto.preferredChannel } : {}),
          ...(dto.membershipInterest !== undefined
            ? {
                membershipInterest: dto.membershipInterest
                  ? sanitizeUntrustedText(dto.membershipInterest, 150)
                  : null,
              }
            : {}),
          ...(dto.ptInterest !== undefined ? { ptInterest: dto.ptInterest } : {}),
          ...(dto.preferredLocation !== undefined
            ? {
                preferredLocation: dto.preferredLocation
                  ? sanitizeUntrustedText(dto.preferredLocation, 120)
                  : null,
              }
            : {}),
          ...(prefJoin !== undefined ? { preferredJoiningDate: prefJoin } : {}),
          ...(dto.budgetNote !== undefined
            ? { budgetNote: dto.budgetNote ? sanitizeUntrustedText(dto.budgetNote, 100) : null }
            : {}),
          ...(estValuePaise !== undefined ? { estimatedValuePaise: estValuePaise } : {}),
          ...(dto.priority !== undefined ? { priority: dto.priority } : {}),
          ...(nextFollow !== undefined ? { nextFollowUpAt: nextFollow } : {}),
          ...(dto.notes !== undefined
            ? { notes: dto.notes ? sanitizeUntrustedText(dto.notes, 1000) : null }
            : {}),
          version: { increment: 1 },
        },
        include: {
          currentStage: true,
          branch: { select: { id: true, code: true, name: true } },
          contact: { select: { id: true, contactCode: true, fullName: true, displayPhone: true } },
          assignedTo: { select: { id: true, name: true, role: true } },
          lostReason: { select: { id: true, code: true, label: true } },
        },
      });
    });

    await this.auditService.record({
      organizationId,
      branchId: updated.branchId,
      actorUserId,
      action: 'CRM_LEAD_UPDATED',
      resourceType: 'CRM_LEAD',
      resourceId: updated.id,
      metadata: { version: updated.version },
    });

    return this.serializeLeadRow(updated, org.baseCurrency, org.currencyExponent);
  }

  async assignLead(
    organizationId: string,
    actorUserId: string,
    leadId: string,
    dto: AssignCrmLeadDto,
    ownerCtx?: OwnerResolvedContext,
  ) {
    const org = await this.prisma.organization.findUniqueOrThrow({ where: { id: organizationId } });
    const res = await this.prisma.$transaction(async (tx) => {
      const lead = await tx.crmLeadRecord.findFirst({ where: { id: leadId, organizationId } });
      if (!lead) throw new NotFoundException('Lead not found.');
      if (ownerCtx && !ownerCtx.hasAllBranchAccess) {
        resolveEffectiveBranchFilter(ownerCtx, lead.branchId, false);
      }
      if (dto.expectedVersion !== undefined && dto.expectedVersion !== lead.version) {
        throw new ConflictException(`Lead version mismatch: v${lead.version}.`);
      }

      const assignee = await this.verifyOrgMemberTx(tx, organizationId, dto.assignedToUserId);
      const now = new Date();
      const updated = await tx.crmLeadRecord.update({
        where: { id: lead.id },
        data: {
          assignedToUserId: assignee.id,
          firstAssignedAt: lead.firstAssignedAt ?? now,
          version: { increment: 1 },
        },
        include: {
          currentStage: true,
          branch: { select: { id: true, code: true, name: true } },
          contact: { select: { id: true, contactCode: true, fullName: true, displayPhone: true } },
          assignedTo: { select: { id: true, name: true, role: true } },
          lostReason: { select: { id: true, code: true, label: true } },
        },
      });

      await tx.crmActivity.create({
        data: {
          organizationId,
          contactId: lead.contactId,
          leadId: lead.id,
          kind: 'ASSIGNMENT',
          summary: `Lead assigned to ${assignee.name}`,
          detail: dto.reason?.trim() || undefined,
          systemSource: 'MANUAL',
          actorUserId,
          occurredAt: now,
        },
      });

      return updated;
    });

    await this.auditService.record({
      organizationId,
      branchId: res.branchId,
      actorUserId,
      action: 'CRM_LEAD_ASSIGNED',
      resourceType: 'CRM_LEAD',
      resourceId: res.id,
      metadata: { assignedToUserId: dto.assignedToUserId },
    });

    return this.serializeLeadRow(res, org.baseCurrency, org.currencyExponent);
  }

  async bulkAssignLeads(
    organizationId: string,
    actorUserId: string,
    dto: BulkAssignLeadsDto,
    ownerCtx?: OwnerResolvedContext,
  ) {
    const res = await this.prisma.$transaction(async (tx) => {
      const assignee = await this.verifyOrgMemberTx(tx, organizationId, dto.assignedToUserId);
      const leads = await tx.crmLeadRecord.findMany({
        where: { id: { in: dto.leadIds }, organizationId, status: { notIn: ['MERGED', 'ARCHIVED'] } },
      });
      if (leads.length !== new Set(dto.leadIds).size) {
        throw new BadRequestException('One or more leads are invalid or inaccessible.');
      }
      for (const l of leads) {
        if (ownerCtx && !ownerCtx.hasAllBranchAccess) {
          resolveEffectiveBranchFilter(ownerCtx, l.branchId, false);
        }
      }

      const now = new Date();
      await tx.crmLeadRecord.updateMany({
        where: { id: { in: leads.map((l) => l.id) }, organizationId },
        data: { assignedToUserId: assignee.id, version: { increment: 1 } },
      });
      await tx.crmActivity.createMany({
        data: leads.map((l) => ({
          organizationId,
          contactId: l.contactId,
          leadId: l.id,
          kind: 'ASSIGNMENT' as const,
          summary: `Bulk assigned to ${assignee.name}`,
          detail: dto.reason?.trim() || undefined,
          systemSource: 'MANUAL',
          actorUserId,
          occurredAt: now,
        })),
      });
      return { updatedCount: leads.length, assignedToUserId: assignee.id, assigneeName: assignee.name };
    });

    await this.auditService.record({
      organizationId,
      actorUserId,
      action: 'CRM_LEADS_BULK_ASSIGNED',
      resourceType: 'CRM_LEAD',
      metadata: res,
    });
    return res;
  }

  async dismissDuplicate(
    organizationId: string,
    actorUserId: string,
    leadId: string,
    ownerCtx?: OwnerResolvedContext,
  ) {
    const lead = await this.prisma.crmLeadRecord.findFirst({
      where: { id: leadId, organizationId },
    });
    if (!lead) throw new NotFoundException('Lead not found.');
    if (ownerCtx && !ownerCtx.hasAllBranchAccess) {
      resolveEffectiveBranchFilter(ownerCtx, lead.branchId, false);
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const row = await tx.crmLeadRecord.update({
        where: { id: lead.id },
        data: { isDuplicateDismissed: true, version: { increment: 1 } },
      });
      await tx.crmActivity.create({
        data: {
          organizationId,
          contactId: lead.contactId,
          leadId: lead.id,
          kind: 'DUPLICATE_REVIEW',
          summary: 'Duplicate warning dismissed as separate profile (e.g. household/shared phone)',
          systemSource: 'MANUAL',
          actorUserId,
        },
      });
      return row;
    });

    return { id: updated.id, isDuplicateDismissed: updated.isDuplicateDismissed, version: updated.version };
  }

  async markLeadLost(
    organizationId: string,
    actorUserId: string,
    leadId: string,
    dto: MarkLeadLostDto,
    ownerCtx?: OwnerResolvedContext,
  ) {
    const reason = await this.prisma.crmLostReason.findFirst({
      where: { id: dto.lostReasonId, organizationId, isArchived: false },
    });
    if (!reason) throw new NotFoundException('Lost reason not found.');

    const lead = await this.prisma.crmLeadRecord.findFirst({ where: { id: leadId, organizationId } });
    if (!lead) throw new NotFoundException('Lead not found.');

    const lostStage = await this.prisma.crmPipelineStage.findFirst({
      where: { organizationId, pipelineId: lead.pipelineId, category: 'LOST', isArchived: false },
      orderBy: { displayOrder: 'asc' },
    });
    if (!lostStage) throw new ConflictException('Pipeline is missing a LOST stage.');

    return this.pipelines.moveLeadStage(
      organizationId,
      actorUserId,
      leadId,
      {
        toStageId: lostStage.id,
        expectedVersion: dto.expectedVersion,
        lostReasonId: reason.id,
        reason: dto.detail ?? reason.label,
      },
      ownerCtx,
    );
  }

  async disqualifyLead(
    organizationId: string,
    actorUserId: string,
    leadId: string,
    dto: DisqualifyLeadDto,
    ownerCtx?: OwnerResolvedContext,
  ) {
    const lead = await this.prisma.crmLeadRecord.findFirst({ where: { id: leadId, organizationId } });
    if (!lead) throw new NotFoundException('Lead not found.');
    if (ownerCtx && !ownerCtx.hasAllBranchAccess) {
      resolveEffectiveBranchFilter(ownerCtx, lead.branchId, false);
    }
    if (lead.status === 'CONVERTED' || lead.status === 'MERGED') {
      throw new ConflictException(`Cannot disqualify lead in status ${lead.status}.`);
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const row = await tx.crmLeadRecord.update({
        where: { id: lead.id },
        data: {
          status: 'DISQUALIFIED',
          disqualifyReason: sanitizeUntrustedText(dto.reason, 300),
          version: { increment: 1 },
        },
      });
      await tx.crmActivity.create({
        data: {
          organizationId,
          contactId: lead.contactId,
          leadId: lead.id,
          kind: 'NOTE',
          summary: 'Lead disqualified',
          detail: dto.reason.trim(),
          systemSource: 'MANUAL',
          actorUserId,
        },
      });
      return row;
    });

    await this.auditService.record({
      organizationId,
      branchId: updated.branchId,
      actorUserId,
      action: 'CRM_LEAD_DISQUALIFIED',
      resourceType: 'CRM_LEAD',
      resourceId: updated.id,
      reason: dto.reason.trim(),
    });
    return { id: updated.id, status: updated.status, disqualifyReason: updated.disqualifyReason, version: updated.version };
  }

  async reopenLead(
    organizationId: string,
    actorUserId: string,
    leadId: string,
    reason?: string,
    ownerCtx?: OwnerResolvedContext,
  ) {
    const lead = await this.prisma.crmLeadRecord.findFirst({ where: { id: leadId, organizationId } });
    if (!lead) throw new NotFoundException('Lead not found.');
    if (ownerCtx && !ownerCtx.hasAllBranchAccess) {
      resolveEffectiveBranchFilter(ownerCtx, lead.branchId, false);
    }
    if (lead.status !== 'LOST' && lead.status !== 'DISQUALIFIED') {
      throw new ConflictException(`Only LOST or DISQUALIFIED leads can be reopened (current: ${lead.status}).`);
    }

    const openStage = await this.prisma.crmPipelineStage.findFirst({
      where: {
        organizationId,
        pipelineId: lead.pipelineId,
        category: 'OPEN',
        isArchived: false,
      },
      orderBy: { displayOrder: 'asc' },
    });
    if (!openStage) throw new ConflictException('Pipeline has no active OPEN stage.');

    const updated = await this.prisma.$transaction(async (tx) => {
      const row = await tx.crmLeadRecord.update({
        where: { id: lead.id },
        data: {
          status: 'OPEN',
          currentStageId: openStage.id,
          stageEnteredAt: new Date(),
          lostAt: null,
          lostReasonId: null,
          lostReasonDetail: null,
          disqualifyReason: null,
          version: { increment: 1 },
        },
      });
      await tx.crmStageTransition.create({
        data: {
          organizationId,
          entityType: 'LEAD',
          leadId: lead.id,
          fromStageId: lead.currentStageId,
          toStageId: openStage.id,
          reason: reason?.trim() || 'Lead reopened',
          changedByUserId: actorUserId,
        },
      });
      await tx.crmActivity.create({
        data: {
          organizationId,
          contactId: lead.contactId,
          leadId: lead.id,
          kind: 'STAGE_CHANGE',
          summary: `Lead reopened into ${openStage.name}`,
          detail: reason?.trim() || undefined,
          systemSource: 'MANUAL',
          actorUserId,
        },
      });
      return row;
    });

    await this.auditService.record({
      organizationId,
      branchId: updated.branchId,
      actorUserId,
      action: 'CRM_LEAD_REOPENED',
      resourceType: 'CRM_LEAD',
      resourceId: updated.id,
    });
    return { id: updated.id, status: updated.status, currentStageId: updated.currentStageId, version: updated.version };
  }

  // =========================================================================
  // DEALS (Estimated Commercial Opportunity — Strictly Separate from GL)
  // =========================================================================

  async createDeal(
    organizationId: string,
    actorUserId: string,
    dto: CreateCrmDealDto,
    ownerCtx?: OwnerResolvedContext,
  ) {
    const effBranchId = ownerCtx
      ? resolveEffectiveBranchFilter(ownerCtx, dto.branchId, false)!
      : dto.branchId;

    const { organization, legalEntity } = await this.setupService.resolveEntity(
      organizationId,
      dto.legalEntityId,
    );
    const defaultPipeline = await this.pipelines.ensureBootstrapped(organizationId);
    const estPaise = MoneyHelper.parseMinorUnitsInput(dto.estimatedValuePaiseStr);
    const closeDate = dto.expectedCloseDate
      ? this.safeIsoDate(dto.expectedCloseDate)
      : null;

    const deal = await this.prisma.$transaction(async (tx) => {
      const branch = await tx.branch.findFirst({
        where: { id: effBranchId, organizationId, legalEntityId: legalEntity.id },
      });
      if (!branch) throw new NotFoundException('Branch not found in legal entity.');

      const contact = await tx.crmContact.findFirst({
        where: { id: dto.contactId, organizationId, status: 'ACTIVE' },
      });
      if (!contact) throw new NotFoundException('Active contact not found.');

      const pipeline = dto.pipelineId
        ? await tx.crmPipeline.findFirst({
            where: { id: dto.pipelineId, organizationId, isArchived: false },
            include: { stages: { where: { isArchived: false }, orderBy: { displayOrder: 'asc' } } },
          })
        : defaultPipeline;
      if (!pipeline || pipeline.stages.length === 0) {
        throw new NotFoundException('Deal pipeline or stage not found.');
      }

      const stage = dto.stageId
        ? pipeline.stages.find((s) => s.id === dto.stageId)
        : pipeline.stages[0];
      if (!stage) throw new NotFoundException('Deal stage not found.');

      if (dto.assignedToUserId) {
        await this.verifyOrgMemberTx(tx, organizationId, dto.assignedToUserId);
      }

      const dealNumber = await allocateOperationalNumberTx(
        tx,
        organization.id,
        legalEntity.id,
        'CRM_DEAL',
        'DL',
      );

      const created = await tx.crmDeal.create({
        data: {
          organizationId,
          legalEntityId: legalEntity.id,
          branchId: branch.id,
          contactId: contact.id,
          leadId: dto.leadId ?? null,
          customerId: dto.customerId ?? contact.customerId ?? null,
          pipelineId: pipeline.id,
          currentStageId: stage.id,
          assignedToUserId: dto.assignedToUserId ?? null,
          dealNumber,
          dealName: sanitizeUntrustedText(dto.dealName, 150),
          serviceKind: dto.serviceKind,
          interestedPlanId: dto.interestedPlanId ?? null,
          interestedPackageId: dto.interestedPackageId ?? null,
          estimatedValuePaise: estPaise,
          currency: organization.baseCurrency,
          probabilityPct: dto.probabilityPct ?? stage.probabilityPct,
          expectedCloseDate: closeDate,
          priority: dto.priority ?? 'MEDIUM',
          createdByUserId: actorUserId,
        },
        include: {
          currentStage: true,
          branch: { select: { id: true, code: true, name: true } },
          contact: { select: { id: true, contactCode: true, fullName: true, displayPhone: true } },
          assignedTo: { select: { id: true, name: true } },
        },
      });

      await tx.crmActivity.create({
        data: {
          organizationId,
          contactId: contact.id,
          leadId: dto.leadId ?? null,
          dealId: created.id,
          kind: 'NOTE',
          summary: `Deal created (${created.dealNumber}): ${created.dealName}`,
          systemSource: 'MANUAL',
          actorUserId,
        },
      });

      return created;
    });

    await this.auditService.record({
      organizationId,
      branchId: deal.branchId,
      actorUserId,
      action: 'CRM_DEAL_CREATED',
      resourceType: 'CRM_DEAL',
      resourceId: deal.id,
      metadata: { dealNumber: deal.dealNumber },
    });

    return this.serializeDealRow(deal, organization.baseCurrency, organization.currencyExponent);
  }

  async listDeals(
    organizationId: string,
    query: { branchId?: string; status?: string; pipelineId?: string; leadId?: string },
    ownerCtx?: OwnerResolvedContext,
  ) {
    const org = await this.prisma.organization.findUniqueOrThrow({ where: { id: organizationId } });
    const effBranch = ownerCtx
      ? resolveEffectiveBranchFilter(ownerCtx, query.branchId, true)
      : query.branchId;

    const deals = await this.prisma.crmDeal.findMany({
      where: {
        organizationId,
        status: query.status ? (query.status as Prisma.EnumCrmDealStatusFilter) : { not: 'ARCHIVED' },
        ...(effBranch
          ? { branchId: effBranch }
          : ownerCtx && !ownerCtx.hasAllBranchAccess
            ? { branchId: { in: ownerCtx.allowedBranchIds } }
            : {}),
        ...(query.pipelineId ? { pipelineId: query.pipelineId } : {}),
        ...(query.leadId ? { leadId: query.leadId } : {}),
      },
      include: {
        currentStage: true,
        branch: { select: { id: true, code: true, name: true } },
        contact: { select: { id: true, contactCode: true, fullName: true, displayPhone: true } },
        assignedTo: { select: { id: true, name: true } },
      },
      orderBy: { updatedAt: 'desc' },
      take: 100,
    });

    return {
      deals: deals.map((d) => this.serializeDealRow(d, org.baseCurrency, org.currencyExponent)),
    };
  }

  async updateDeal(
    organizationId: string,
    actorUserId: string,
    dealId: string,
    dto: UpdateCrmDealDto,
    ownerCtx?: OwnerResolvedContext,
  ) {
    const org = await this.prisma.organization.findUniqueOrThrow({ where: { id: organizationId } });
    const updated = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.crmDeal.findFirst({ where: { id: dealId, organizationId } });
      if (!existing) throw new NotFoundException('Deal not found.');
      if (ownerCtx && !ownerCtx.hasAllBranchAccess) {
        resolveEffectiveBranchFilter(ownerCtx, existing.branchId, false);
      }
      if (dto.expectedVersion !== undefined && dto.expectedVersion !== existing.version) {
        throw new ConflictException(`Deal version mismatch: v${existing.version}.`);
      }
      if (dto.assignedToUserId) {
        await this.verifyOrgMemberTx(tx, organizationId, dto.assignedToUserId);
      }

      return tx.crmDeal.update({
        where: { id: existing.id },
        data: {
          ...(dto.dealName !== undefined ? { dealName: sanitizeUntrustedText(dto.dealName, 150) } : {}),
          ...(dto.estimatedValuePaiseStr !== undefined
            ? {
                estimatedValuePaise: MoneyHelper.parseMinorUnitsInput(dto.estimatedValuePaiseStr),
              }
            : {}),
          ...(dto.probabilityPct !== undefined ? { probabilityPct: dto.probabilityPct } : {}),
          ...(dto.expectedCloseDate !== undefined
            ? { expectedCloseDate: this.safeIsoDate(dto.expectedCloseDate) }
            : {}),
          ...(dto.priority !== undefined ? { priority: dto.priority } : {}),
          ...(dto.assignedToUserId !== undefined ? { assignedToUserId: dto.assignedToUserId } : {}),
          version: { increment: 1 },
        },
        include: {
          currentStage: true,
          branch: { select: { id: true, code: true, name: true } },
          contact: { select: { id: true, contactCode: true, fullName: true, displayPhone: true } },
          assignedTo: { select: { id: true, name: true } },
        },
      });
    });

    await this.auditService.record({
      organizationId,
      branchId: updated.branchId,
      actorUserId,
      action: 'CRM_DEAL_UPDATED',
      resourceType: 'CRM_DEAL',
      resourceId: updated.id,
    });

    return this.serializeDealRow(updated, org.baseCurrency, org.currencyExponent);
  }

  async moveDealStage(
    organizationId: string,
    actorUserId: string,
    dealId: string,
    dto: MoveCrmStageDto,
    ownerCtx?: OwnerResolvedContext,
    options?: { allowDirectWonConversion?: boolean },
  ) {
    const org = await this.prisma.organization.findUniqueOrThrow({ where: { id: organizationId } });
    const res = await this.prisma.$transaction(async (tx) => {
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
          const dupDeal = await tx.crmDeal.findUniqueOrThrow({
            where: { id: dealId },
            include: {
              currentStage: true,
              branch: { select: { id: true, code: true, name: true } },
              contact: { select: { id: true, contactCode: true, fullName: true, displayPhone: true } },
              assignedTo: { select: { id: true, name: true } },
            },
          });
          return {
            idempotentReplay: true,
            deal: this.serializeDealRow(dupDeal, org.baseCurrency, org.currencyExponent),
            transition: dup,
          };
        }
      }

      const locked = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM "CrmDeal"
        WHERE id = ${dealId} AND "organizationId" = ${organizationId}
        FOR UPDATE
      `;
      if (locked.length === 0) throw new NotFoundException('Deal not found.');

      const deal = await tx.crmDeal.findUniqueOrThrow({
        where: { id: dealId },
        include: { currentStage: true },
      });
      if (ownerCtx && !ownerCtx.hasAllBranchAccess) {
        resolveEffectiveBranchFilter(ownerCtx, deal.branchId, false);
      }
      if (dto.expectedVersion !== undefined && dto.expectedVersion !== deal.version) {
        throw new ConflictException(`Deal version mismatch: v${deal.version}.`);
      }

      const toStage = await tx.crmPipelineStage.findFirst({
        where: { id: dto.toStageId, organizationId, isArchived: false },
      });
      if (!toStage || toStage.pipelineId !== deal.pipelineId) {
        throw new BadRequestException('Invalid target stage for this deal pipeline.');
      }
      if (toStage.category === 'WON' && !options?.allowDirectWonConversion) {
        throw new BadRequestException(
          'Cannot mark Deal WON without completing Lead/Quote Conversion workflow.',
        );
      }
      if (toStage.category === 'LOST' && !dto.lostReasonId && !deal.lostReasonId) {
        throw new BadRequestException('Moving deal to Lost requires a lostReasonId.');
      }

      const now = new Date();
      const timePrev = Math.max(0, Math.round((now.getTime() - deal.stageEnteredAt.getTime()) / 1000));
      const updatedDeal = await tx.crmDeal.update({
        where: { id: deal.id },
        data: {
          currentStageId: toStage.id,
          probabilityPct: toStage.probabilityPct,
          stageEnteredAt: now,
          status:
            toStage.category === 'WON'
              ? 'WON'
              : toStage.category === 'LOST'
                ? 'LOST'
                : 'OPEN',
          ...(toStage.category === 'WON' ? { wonAt: now } : {}),
          ...(toStage.category === 'LOST'
            ? {
                lostAt: now,
                lostReasonId: dto.lostReasonId ?? deal.lostReasonId,
                lostReasonDetail: dto.reason?.trim() || deal.lostReasonDetail,
              }
            : {}),
          version: { increment: 1 },
        },
        include: {
          currentStage: true,
          branch: { select: { id: true, code: true, name: true } },
          contact: { select: { id: true, contactCode: true, fullName: true, displayPhone: true } },
          assignedTo: { select: { id: true, name: true } },
        },
      });

      const transition = await tx.crmStageTransition.create({
        data: {
          organizationId,
          entityType: 'DEAL',
          dealId: deal.id,
          fromStageId: deal.currentStageId,
          toStageId: toStage.id,
          timeInPreviousStageSeconds: timePrev,
          reason: dto.reason?.trim() || null,
          idempotencyKey: dto.idempotencyKey ?? null,
          changedByUserId: actorUserId,
          changedAt: now,
        },
      });

      await tx.crmActivity.create({
        data: {
          organizationId,
          contactId: deal.contactId,
          leadId: deal.leadId,
          dealId: deal.id,
          kind: 'STAGE_CHANGE',
          summary: `Deal stage moved: ${deal.currentStage.name} → ${toStage.name}`,
          detail: dto.reason?.trim() || undefined,
          systemSource: 'MANUAL',
          actorUserId,
          occurredAt: now,
        },
      });

      return {
        idempotentReplay: false,
        deal: this.serializeDealRow(updatedDeal, org.baseCurrency, org.currencyExponent),
        transition,
      };
    });

    if (!res.idempotentReplay) {
      await this.auditService.record({
        organizationId,
        branchId: res.deal.branchId,
        actorUserId,
        action: 'CRM_DEAL_STAGE_MOVED',
        resourceType: 'CRM_DEAL',
        resourceId: dealId,
      });
    }
    return res;
  }

  async addActivity(
    organizationId: string,
    actorUserId: string,
    dto: CreateCrmActivityDto,
  ) {
    if (!dto.contactId && !dto.leadId && !dto.dealId && !dto.customerId) {
      throw new BadRequestException('At least one CRM entity ID (leadId/contactId/dealId/customerId) is required.');
    }

    const now = new Date();
    const activity = await this.prisma.$transaction(async (tx) => {
      let resolvedContactId = dto.contactId ?? null;
      if (dto.leadId) {
        const l = await tx.crmLeadRecord.findFirst({ where: { id: dto.leadId, organizationId } });
        if (!l) throw new NotFoundException('Lead not found.');
        if (!resolvedContactId) resolvedContactId = l.contactId;

        await tx.crmLeadRecord.update({
          where: { id: l.id },
          data: {
            lastContactAt: now,
            ...(!l.firstResponseAt && (dto.kind === 'CALL_LOG' || dto.kind === 'MEETING')
              ? { firstResponseAt: now }
              : {}),
          },
        });
      }

      return tx.crmActivity.create({
        data: {
          organizationId,
          contactId: resolvedContactId,
          leadId: dto.leadId ?? null,
          dealId: dto.dealId ?? null,
          customerId: dto.customerId ?? null,
          kind: dto.kind,
          summary: sanitizeUntrustedText(dto.summary, 200),
          detail: dto.detail ? sanitizeUntrustedText(dto.detail, 2000) : null,
          systemSource: 'MANUAL',
          actorUserId,
          occurredAt: now,
        },
        include: { actor: { select: { id: true, name: true, role: true } } },
      });
    });

    return activity;
  }
}
