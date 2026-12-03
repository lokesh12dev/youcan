import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CrmPriority, Prisma } from '@prisma/client';
import * as crypto from 'crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { AccountingSetupService } from '../accounting/accounting-setup.service';
import { OwnerAuditService } from '../audit/owner-audit.service';
import { resolveEffectiveBranchFilter } from '../finance/finance.helpers';
import { OwnerResolvedContext } from '../rbac/owner-rbac.decorator';
import { CrmAutomationService } from './crm-automation.service';
import { CrmPipelinesService } from './crm-pipelines.service';
import {
  CreateCrmTaskDto,
  CreateCrmTrialDto,
  UpdateCrmTaskDto,
  UpdateCrmTrialStatusDto,
  UpsertAssignmentRuleDto,
  UpsertBusinessHoursDto,
  UpsertSlaPolicyDto,
} from './crm.dto';
import { computeSlaDeadline, sanitizeUntrustedText } from './crm.helpers';

@Injectable()
export class CrmTasksTrialsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly setupService: AccountingSetupService,
    private readonly auditService: OwnerAuditService,
    private readonly pipelines: CrmPipelinesService,
    private readonly automation: CrmAutomationService,
  ) {}

  private parseIsoTimestamp(val: string, fieldName: string): Date {
    const dt = new Date(val);
    if (Number.isNaN(dt.getTime())) {
      throw new BadRequestException(`Invalid ISO timestamp for ${fieldName}.`);
    }
    return dt;
  }

  private async verifyOrgUser(organizationId: string, userId: string) {
    const member = await this.prisma.orgMembership.findFirst({
      where: { organizationId, userId, isActive: true },
      include: { user: { select: { id: true, name: true, role: true } } },
    });
    if (!member) throw new BadRequestException('Assigned staff user is not active in this organization.');
    return member.user;
  }

  async createTask(
    organizationId: string,
    actorUserId: string,
    dto: CreateCrmTaskDto,
    ownerCtx?: OwnerResolvedContext,
  ) {
    const effBranch = ownerCtx
      ? resolveEffectiveBranchFilter(ownerCtx, dto.branchId, false)!
      : dto.branchId;
    const dueAt = this.parseIsoTimestamp(dto.dueAtIso, 'dueAtIso');
    const remindAt = dto.remindAtIso ? this.parseIsoTimestamp(dto.remindAtIso, 'remindAtIso') : null;

    if (dto.assignedToUserId) {
      await this.verifyOrgUser(organizationId, dto.assignedToUserId);
    }

    const task = await this.prisma.$transaction(async (tx) => {
      const br = await tx.branch.findFirst({ where: { id: effBranch, organizationId } });
      if (!br) throw new NotFoundException('Branch not found.');

      let contactId = dto.contactId ?? null;
      let customerId = dto.customerId ?? null;

      if (dto.leadId) {
        const lead = await tx.crmLeadRecord.findFirst({ where: { id: dto.leadId, organizationId } });
        if (!lead) throw new NotFoundException('Lead not found.');
        contactId = contactId ?? lead.contactId;
        customerId = customerId ?? lead.customerId;
      }

      const [slaPolicy, bh] = await Promise.all([
        tx.crmSlaPolicy.findFirst({
          where: {
            organizationId,
            isActive: true,
            OR: [{ branchId: effBranch }, { branchId: null }],
          },
          orderBy: { branchId: 'desc' },
        }),
        tx.crmBusinessHoursConfig.findFirst({
          where: { organizationId, OR: [{ branchId: effBranch }, { branchId: null }] },
          orderBy: { branchId: 'desc' },
        }),
      ]);

      const slaMinutes = (slaPolicy?.nextActionHours ?? 24) * 60;
      const slaDueAt = computeSlaDeadline(new Date(), slaMinutes, {
        weeklyHoursJson: bh?.weeklyHoursJson,
        holidaysJson: bh?.holidaysJson,
        timezone: bh?.timezone,
      });

      const created = await tx.crmFollowUpTask.create({
        data: {
          organizationId,
          branchId: effBranch,
          leadId: dto.leadId ?? null,
          dealId: dto.dealId ?? null,
          contactId,
          customerId,
          taskType: dto.taskType,
          title: sanitizeUntrustedText(dto.title, 160),
          description: dto.description ? sanitizeUntrustedText(dto.description, 1000) : null,
          assignedToUserId: dto.assignedToUserId ?? null,
          priority: dto.priority ?? 'MEDIUM',
          dueAt,
          remindAt,
          slaDueAt,
          createdByUserId: actorUserId,
        },
        include: {
          branch: { select: { id: true, code: true, name: true } },
          lead: { select: { id: true, leadNumber: true, fullName: true } },
          assignedTo: { select: { id: true, name: true } },
        },
      });

      if (dto.leadId) {
        await tx.crmLeadRecord.update({
          where: { id: dto.leadId },
          data: { nextFollowUpAt: dueAt },
        });
      }

      await tx.crmActivity.create({
        data: {
          organizationId,
          contactId,
          leadId: dto.leadId ?? null,
          dealId: dto.dealId ?? null,
          customerId,
          kind: 'TASK_EVENT',
          summary: `Follow-up scheduled: ${created.title}`,
          detail: `Due ${dueAt.toISOString()}`,
          systemSource: 'MANUAL',
          actorUserId,
        },
      });

      return created;
    });

    await this.auditService.record({
      organizationId,
      branchId: effBranch,
      actorUserId,
      action: 'CRM_TASK_CREATED',
      resourceType: 'CRM_TASK',
      resourceId: task.id,
      metadata: { taskType: task.taskType, leadId: task.leadId },
    });

    return task;
  }

  async listTasks(
    organizationId: string,
    query: {
      branchId?: string;
      assignedToUserId?: string;
      status?: string;
      leadId?: string;
      queue?: 'OVERDUE' | 'TODAY' | 'UPCOMING' | 'ALL';
    },
    ownerCtx?: OwnerResolvedContext,
  ) {
    const effBranch = ownerCtx
      ? resolveEffectiveBranchFilter(ownerCtx, query.branchId, true)
      : query.branchId;

    const now = new Date();
    const startOfToday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    const endOfToday = new Date(startOfToday.getTime() + 86400000 - 1);

    let dueFilter: Prisma.DateTimeFilter | undefined;
    let statusFilter: Prisma.EnumCrmTaskStatusFilter | undefined = query.status
      ? (query.status as Prisma.EnumCrmTaskStatusFilter)
      : undefined;

    if (query.queue === 'OVERDUE') {
      dueFilter = { lt: now };
      statusFilter = { in: ['OPEN', 'IN_PROGRESS', 'WAITING'] };
    } else if (query.queue === 'TODAY') {
      dueFilter = { gte: startOfToday, lte: endOfToday };
      statusFilter = { in: ['OPEN', 'IN_PROGRESS', 'WAITING'] };
    } else if (query.queue === 'UPCOMING') {
      dueFilter = { gt: endOfToday };
      statusFilter = { in: ['OPEN', 'IN_PROGRESS', 'WAITING'] };
    }

    const tasks = await this.prisma.crmFollowUpTask.findMany({
      where: {
        organizationId,
        ...(effBranch
          ? { branchId: effBranch }
          : ownerCtx && !ownerCtx.hasAllBranchAccess
            ? { branchId: { in: ownerCtx.allowedBranchIds } }
            : {}),
        ...(query.assignedToUserId ? { assignedToUserId: query.assignedToUserId } : {}),
        ...(query.leadId ? { leadId: query.leadId } : {}),
        ...(statusFilter ? { status: statusFilter } : {}),
        ...(dueFilter ? { dueAt: dueFilter } : {}),
      },
      include: {
        branch: { select: { id: true, code: true, name: true } },
        lead: {
          select: {
            id: true,
            leadNumber: true,
            fullName: true,
            displayPhone: true,
            status: true,
            currentStage: { select: { name: true, code: true } },
          },
        },
        assignedTo: { select: { id: true, name: true } },
      },
      orderBy: [{ dueAt: 'asc' }, { priority: 'desc' }],
      take: 150,
    });

    const nowMs = now.getTime();
    return {
      tasks: tasks.map((t) => ({
        ...t,
        isOverdue:
          t.dueAt.getTime() < nowMs &&
          (t.status === 'OPEN' || t.status === 'IN_PROGRESS' || t.status === 'WAITING'),
        slaBreached: Boolean(
          t.slaBreachedAt ||
            (t.slaDueAt &&
              t.slaDueAt.getTime() < nowMs &&
              (t.status === 'OPEN' || t.status === 'IN_PROGRESS' || t.status === 'WAITING')),
        ),
      })),
    };
  }

  async updateTask(
    organizationId: string,
    actorUserId: string,
    taskId: string,
    dto: UpdateCrmTaskDto,
    ownerCtx?: OwnerResolvedContext,
  ) {
    const existing = await this.prisma.crmFollowUpTask.findFirst({
      where: { id: taskId, organizationId },
    });
    if (!existing) throw new NotFoundException('Follow-up task not found.');
    if (ownerCtx && !ownerCtx.hasAllBranchAccess) {
      resolveEffectiveBranchFilter(ownerCtx, existing.branchId, false);
    }

    if (dto.assignedToUserId) {
      await this.verifyOrgUser(organizationId, dto.assignedToUserId);
    }

    const dueAt = dto.dueAtIso ? this.parseIsoTimestamp(dto.dueAtIso, 'dueAtIso') : undefined;
    const now = new Date();
    const isCompleting = dto.status === 'COMPLETED' && existing.status !== 'COMPLETED';

    const updated = await this.prisma.$transaction(async (tx) => {
      const row = await tx.crmFollowUpTask.update({
        where: { id: existing.id },
        data: {
          ...(dto.status !== undefined ? { status: dto.status } : {}),
          ...(dto.assignedToUserId !== undefined ? { assignedToUserId: dto.assignedToUserId } : {}),
          ...(dueAt ? { dueAt } : {}),
          ...(dto.completionNotes !== undefined
            ? { completionNotes: sanitizeUntrustedText(dto.completionNotes, 500) }
            : {}),
          ...(isCompleting ? { completedAt: now, completedByUserId: actorUserId } : {}),
        },
        include: {
          branch: { select: { id: true, code: true, name: true } },
          lead: { select: { id: true, leadNumber: true, fullName: true } },
          assignedTo: { select: { id: true, name: true } },
        },
      });

      if (existing.leadId) {
        if (isCompleting) {
          const nextOpen = await tx.crmFollowUpTask.findFirst({
            where: {
              organizationId,
              leadId: existing.leadId,
              status: { in: ['OPEN', 'IN_PROGRESS', 'WAITING'] },
            },
            orderBy: { dueAt: 'asc' },
          });
          await tx.crmLeadRecord.update({
            where: { id: existing.leadId },
            data: {
              nextFollowUpAt: nextOpen?.dueAt ?? null,
              lastContactAt: now,
            },
          });
        } else if (dueAt) {
          await tx.crmLeadRecord.update({
            where: { id: existing.leadId },
            data: { nextFollowUpAt: dueAt },
          });
        }
      }

      await tx.crmActivity.create({
        data: {
          organizationId,
          contactId: existing.contactId,
          leadId: existing.leadId,
          dealId: existing.dealId,
          customerId: existing.customerId,
          kind: 'TASK_EVENT',
          summary: `Task ${row.status}: ${row.title}`,
          detail: dto.completionNotes?.trim() || undefined,
          systemSource: 'MANUAL',
          actorUserId,
          occurredAt: now,
        },
      });

      return row;
    });

    await this.auditService.record({
      organizationId,
      branchId: updated.branchId,
      actorUserId,
      action: 'CRM_TASK_UPDATED',
      resourceType: 'CRM_TASK',
      resourceId: updated.id,
      metadata: { status: updated.status },
    });

    return updated;
  }

  async evaluateSlaBreaches(organizationId: string, actorUserId: string, branchId?: string) {
    const now = new Date();
    const breachingTasks = await this.prisma.crmFollowUpTask.findMany({
      where: {
        organizationId,
        ...(branchId ? { branchId } : {}),
        status: { in: ['OPEN', 'IN_PROGRESS', 'WAITING'] },
        slaDueAt: { lt: now },
        escalatedAt: null,
      },
      take: 100,
    });

    let escalatedCount = 0;
    for (const t of breachingTasks) {
      await this.prisma.$transaction(async (tx) => {
        await tx.crmFollowUpTask.update({
          where: { id: t.id },
          data: { slaBreachedAt: t.slaBreachedAt ?? now, escalatedAt: now },
        });
        await tx.crmActivity.create({
          data: {
            organizationId,
            contactId: t.contactId,
            leadId: t.leadId,
            kind: 'SYSTEM_AUTOMATION',
            summary: `SLA breached & escalated: ${t.title}`,
            detail: `SLA deadline ${t.slaDueAt?.toISOString()} exceeded; flagged for Branch Manager review.`,
            systemSource: 'SYSTEM',
            actorUserId,
            dedupeKey: `sla-escalate:${t.id}`,
          },
        });
      });
      escalatedCount += 1;
    }

    return { checkedAt: now.toISOString(), escalatedCount };
  }

  // =========================================================================
  // SLA POLICIES, BUSINESS HOURS & STAFF ASSIGNMENT RULES
  // =========================================================================

  async getSlaAndRoutingConfig(organizationId: string) {
    const [slaPolicies, businessHours, assignmentRules] = await Promise.all([
      this.prisma.crmSlaPolicy.findMany({
        where: { organizationId },
        include: { branch: { select: { id: true, code: true, name: true } }, stage: { select: { id: true, name: true } } },
        orderBy: [{ branchId: 'asc' }, { firstResponseMins: 'asc' }],
      }),
      this.prisma.crmBusinessHoursConfig.findMany({
        where: { organizationId },
        include: { branch: { select: { id: true, code: true, name: true } } },
      }),
      this.prisma.crmAssignmentRule.findMany({
        where: { organizationId },
        include: { branch: { select: { id: true, code: true, name: true } } },
        orderBy: { priorityOrder: 'asc' },
      }),
    ]);

    return { slaPolicies, businessHours, assignmentRules };
  }

  async upsertSlaPolicy(organizationId: string, actorUserId: string, dto: UpsertSlaPolicyDto) {
    if (dto.branchId) {
      const br = await this.prisma.branch.findFirst({ where: { id: dto.branchId, organizationId } });
      if (!br) throw new NotFoundException('Branch not found.');
    }
    const existing = await this.prisma.crmSlaPolicy.findFirst({
      where: { organizationId, name: dto.name.trim(), branchId: dto.branchId ?? null },
    });
    const policy = existing
      ? await this.prisma.crmSlaPolicy.update({
          where: { id: existing.id },
          data: {
            stageId: dto.stageId ?? existing.stageId,
            priority: (dto.priority as CrmPriority | undefined) ?? existing.priority,
            firstResponseMins: dto.firstResponseMins,
            nextActionHours: dto.nextActionHours,
            escalateToManager: dto.escalateToManager ?? existing.escalateToManager,
            isActive: true,
          },
        })
      : await this.prisma.crmSlaPolicy.create({
          data: {
            organizationId,
            branchId: dto.branchId ?? null,
            name: dto.name.trim(),
            stageId: dto.stageId ?? null,
            priority: dto.priority ?? null,
            firstResponseMins: dto.firstResponseMins,
            nextActionHours: dto.nextActionHours,
            escalateToManager: dto.escalateToManager ?? true,
          },
        });

    await this.auditService.record({
      organizationId,
      branchId: dto.branchId ?? null,
      actorUserId,
      action: 'CRM_SLA_POLICY_UPSERTED',
      resourceType: 'CRM_SLA_POLICY',
      resourceId: policy.id,
    });
    return policy;
  }

  async upsertBusinessHours(organizationId: string, dto: UpsertBusinessHoursDto) {
    if (dto.branchId) {
      const br = await this.prisma.branch.findFirst({ where: { id: dto.branchId, organizationId } });
      if (!br) throw new NotFoundException('Branch not found.');
    }

    const existing = await this.prisma.crmBusinessHoursConfig.findFirst({
      where: { organizationId, branchId: dto.branchId ?? null },
    });
    if (existing) {
      return this.prisma.crmBusinessHoursConfig.update({
        where: { id: existing.id },
        data: {
          timezone: dto.timezone?.trim() || existing.timezone,
          weeklyHoursJson: JSON.stringify(dto.weeklyHours),
          holidaysJson: dto.holidays ? JSON.stringify(dto.holidays) : null,
        },
      });
    }
    return this.prisma.crmBusinessHoursConfig.create({
      data: {
        organizationId,
        branchId: dto.branchId ?? null,
        timezone: dto.timezone?.trim() || 'Asia/Kolkata',
        weeklyHoursJson: JSON.stringify(dto.weeklyHours),
        holidaysJson: dto.holidays ? JSON.stringify(dto.holidays) : null,
      },
    });
  }

  async upsertAssignmentRule(organizationId: string, actorUserId: string, dto: UpsertAssignmentRuleDto) {
    for (const uid of dto.eligibleUserIds) {
      await this.verifyOrgUser(organizationId, uid);
    }
    const existing = await this.prisma.crmAssignmentRule.findFirst({
      where: { organizationId, name: dto.name.trim(), branchId: dto.branchId ?? null },
    });
    const rule = existing
      ? await this.prisma.crmAssignmentRule.update({
          where: { id: existing.id },
          data: {
            strategy: dto.strategy,
            serviceKind: dto.serviceKind ?? null,
            language: dto.language?.trim() || null,
            eligibleUserIdsJson: JSON.stringify(dto.eligibleUserIds),
            isActive: true,
            version: { increment: 1 },
          },
        })
      : await this.prisma.crmAssignmentRule.create({
          data: {
            organizationId,
            branchId: dto.branchId ?? null,
            name: dto.name.trim(),
            strategy: dto.strategy,
            serviceKind: dto.serviceKind ?? null,
            language: dto.language?.trim() || null,
            eligibleUserIdsJson: JSON.stringify(dto.eligibleUserIds),
          },
        });

    await this.auditService.record({
      organizationId,
      branchId: dto.branchId ?? null,
      actorUserId,
      action: 'CRM_ASSIGNMENT_RULE_UPSERTED',
      resourceType: 'CRM_ASSIGNMENT_RULE',
      resourceId: rule.id,
    });
    return rule;
  }

  // =========================================================================
  // TRIAL BOOKING & MANAGEMENT
  // =========================================================================

  private async checkStaffSlotConflictsTx(
    tx: Prisma.TransactionClient,
    organizationId: string,
    staffUserId: string,
    startAt: Date,
    endAt: Date,
    excludeTrialId?: string,
  ) {
    const [overlappingTrial, overlappingPt] = await Promise.all([
      tx.crmTrialBooking.findFirst({
        where: {
          organizationId,
          assignedStaffUserId: staffUserId,
          status: { in: ['REQUESTED', 'CONFIRMED', 'RESCHEDULED'] },
          ...(excludeTrialId ? { id: { not: excludeTrialId } } : {}),
          scheduledStartAt: { lt: endAt },
          scheduledEndAt: { gt: startAt },
        },
        select: { id: true, scheduledStartAt: true, scheduledEndAt: true },
      }),
      tx.trainingAppointment.findFirst({
        where: {
          organizationId,
          trainerUserId: staffUserId,
          status: 'SCHEDULED',
          scheduledStartAt: { lt: endAt },
          scheduledEndAt: { gt: startAt },
        },
        select: { id: true, scheduledStartAt: true, scheduledEndAt: true },
      }),
    ]);

    if (overlappingTrial || overlappingPt) {
      throw new ConflictException(
        'Selected staff member already has a conflicting Trial or PT session during that time slot.',
      );
    }
  }

  async createTrialBooking(
    organizationId: string,
    actorUserId: string,
    dto: CreateCrmTrialDto,
    ownerCtx?: OwnerResolvedContext,
  ) {
    const effBranch = ownerCtx
      ? resolveEffectiveBranchFilter(ownerCtx, dto.branchId, false)!
      : dto.branchId;
    const startAt = this.parseIsoTimestamp(dto.scheduledStartIso, 'scheduledStartIso');
    const endAt = new Date(startAt.getTime() + dto.durationMinutes * 60000);
    const { legalEntity } = await this.setupService.resolveEntity(organizationId, dto.legalEntityId);

    if (dto.assignedStaffUserId) {
      await this.verifyOrgUser(organizationId, dto.assignedStaffUserId);
    }

    const trial = await this.prisma.$transaction(async (tx) => {
      const [branch, lead] = await Promise.all([
        tx.branch.findFirst({ where: { id: effBranch, organizationId, legalEntityId: legalEntity.id } }),
        tx.crmLeadRecord.findFirst({
          where: { id: dto.leadId, organizationId },
          include: { currentStage: true },
        }),
      ]);
      if (!branch) throw new NotFoundException('Branch not found.');
      if (!lead) throw new NotFoundException('Lead not found.');

      if (dto.assignedStaffUserId) {
        await this.checkStaffSlotConflictsTx(
          tx,
          organizationId,
          dto.assignedStaffUserId,
          startAt,
          endAt,
        );
      }

      const passCode = dto.issueTemporaryPass
        ? `TRIAL-${crypto.randomBytes(3).toString('hex').toUpperCase()}`
        : null;

      const created = await tx.crmTrialBooking.create({
        data: {
          organizationId,
          legalEntityId: legalEntity.id,
          branchId: branch.id,
          leadId: lead.id,
          contactId: lead.contactId,
          customerId: lead.customerId,
          trialType: dto.trialType,
          assignedStaffUserId: dto.assignedStaffUserId ?? null,
          scheduledStartAt: startAt,
          scheduledEndAt: endAt,
          durationMinutes: dto.durationMinutes,
          status: 'CONFIRMED',
          notes: dto.notes ? sanitizeUntrustedText(dto.notes, 500) : null,
          temporaryPassCode: passCode,
          passExpiresAt: passCode ? new Date(endAt.getTime() + 4 * 3600 * 1000) : null,
          createdByUserId: actorUserId,
        },
        include: {
          branch: { select: { id: true, code: true, name: true } },
          lead: { select: { id: true, leadNumber: true, fullName: true, displayPhone: true } },
          assignedStaff: { select: { id: true, name: true } },
        },
      });

      const trialStage = await tx.crmPipelineStage.findFirst({
        where: { organizationId, pipelineId: lead.pipelineId, code: 'TRIAL_BOOKED', isArchived: false },
      });
      if (trialStage && lead.currentStageId !== trialStage.id && lead.currentStage.category === 'OPEN') {
        await this.pipelines.moveLeadStage(
          organizationId,
          actorUserId,
          lead.id,
          { toStageId: trialStage.id, reason: `Trial booked (${dto.trialType})` },
          ownerCtx,
          { internalTx: tx },
        );
      }

      await tx.crmFollowUpTask.create({
        data: {
          organizationId,
          branchId: branch.id,
          leadId: lead.id,
          contactId: lead.contactId,
          taskType: 'CONFIRM_TRIAL',
          title: `Host & confirm ${dto.trialType.replace(/_/g, ' ')} for ${lead.fullName || lead.leadNumber}`,
          assignedToUserId: dto.assignedStaffUserId ?? lead.assignedToUserId,
          priority: 'HIGH',
          dueAt: startAt,
          dedupeKey: `trial-confirm:${created.id}`,
          createdByUserId: actorUserId,
        },
      });

      await tx.crmActivity.create({
        data: {
          organizationId,
          contactId: lead.contactId,
          leadId: lead.id,
          kind: 'TRIAL_EVENT',
          summary: `Trial booked: ${dto.trialType} on ${startAt.toISOString().slice(0, 16)}`,
          detail: passCode ? `Temporary visitor pass: ${passCode}` : undefined,
          systemSource: 'MANUAL',
          actorUserId,
        },
      });

      await this.automation.fireTriggerTx(tx, {
        organizationId,
        branchId: branch.id,
        triggerEvent: 'TRIAL_BOOKED',
        entityType: 'TRIAL',
        entityId: created.id,
        leadId: lead.id,
        contactId: lead.contactId,
        payload: {
          trialType: dto.trialType,
          scheduledStartAt: startAt.toISOString(),
        },
        actorUserId,
        dedupeSalt: created.id,
      });

      return created;
    });

    await this.auditService.record({
      organizationId,
      branchId: effBranch,
      actorUserId,
      action: 'CRM_TRIAL_BOOKED',
      resourceType: 'CRM_TRIAL_BOOKING',
      resourceId: trial.id,
      metadata: { leadId: trial.leadId, trialType: trial.trialType },
    });

    return trial;
  }

  async listTrialBookings(
    organizationId: string,
    query: { branchId?: string; status?: string; fromIso?: string; toIso?: string; leadId?: string },
    ownerCtx?: OwnerResolvedContext,
  ) {
    const effBranch = ownerCtx
      ? resolveEffectiveBranchFilter(ownerCtx, query.branchId, true)
      : query.branchId;

    const trials = await this.prisma.crmTrialBooking.findMany({
      where: {
        organizationId,
        ...(effBranch
          ? { branchId: effBranch }
          : ownerCtx && !ownerCtx.hasAllBranchAccess
            ? { branchId: { in: ownerCtx.allowedBranchIds } }
            : {}),
        ...(query.status ? { status: query.status as Prisma.EnumCrmTrialStatusFilter } : {}),
        ...(query.leadId ? { leadId: query.leadId } : {}),
        ...(query.fromIso || query.toIso
          ? {
              scheduledStartAt: {
                ...(query.fromIso ? { gte: new Date(query.fromIso) } : {}),
                ...(query.toIso ? { lte: new Date(query.toIso) } : {}),
              },
            }
          : {}),
      },
      include: {
        branch: { select: { id: true, code: true, name: true } },
        lead: { select: { id: true, leadNumber: true, fullName: true, displayPhone: true } },
        assignedStaff: { select: { id: true, name: true } },
      },
      orderBy: { scheduledStartAt: 'asc' },
      take: 150,
    });
    return { trials };
  }

  async updateTrialStatus(
    organizationId: string,
    actorUserId: string,
    trialId: string,
    dto: UpdateCrmTrialStatusDto,
    ownerCtx?: OwnerResolvedContext,
  ) {
    const existing = await this.prisma.crmTrialBooking.findFirst({
      where: { id: trialId, organizationId },
      include: { lead: { include: { currentStage: true } } },
    });
    if (!existing) throw new NotFoundException('Trial booking not found.');
    if (ownerCtx && !ownerCtx.hasAllBranchAccess) {
      resolveEffectiveBranchFilter(ownerCtx, existing.branchId, false);
    }

    const now = new Date();
    const res = await this.prisma.$transaction(async (tx) => {
      let nextStart = existing.scheduledStartAt;
      let nextEnd = existing.scheduledEndAt;
      let nextDur = existing.durationMinutes;

      if (dto.scheduledStartIso) {
        nextStart = this.parseIsoTimestamp(dto.scheduledStartIso, 'scheduledStartIso');
        nextDur = dto.durationMinutes ?? existing.durationMinutes;
        nextEnd = new Date(nextStart.getTime() + nextDur * 60000);
        if (existing.assignedStaffUserId) {
          await this.checkStaffSlotConflictsTx(
            tx,
            organizationId,
            existing.assignedStaffUserId,
            nextStart,
            nextEnd,
            existing.id,
          );
        }
      }

      const updated = await tx.crmTrialBooking.update({
        where: { id: existing.id },
        data: {
          status: dto.status,
          scheduledStartAt: nextStart,
          scheduledEndAt: nextEnd,
          durationMinutes: nextDur,
          ...(dto.notes !== undefined ? { notes: sanitizeUntrustedText(dto.notes, 500) } : {}),
          ...(dto.status === 'COMPLETED' ? { completedAt: now } : {}),
          ...(dto.status === 'CANCELLED' ? { cancelledAt: now } : {}),
        },
        include: {
          branch: { select: { id: true, code: true, name: true } },
          lead: { select: { id: true, leadNumber: true, fullName: true } },
          assignedStaff: { select: { id: true, name: true } },
        },
      });

      if (dto.status === 'COMPLETED') {
        if (dto.advanceLeadStage !== false && existing.lead.currentStage.category === 'OPEN') {
          const completedStage = await tx.crmPipelineStage.findFirst({
            where: {
              organizationId,
              pipelineId: existing.lead.pipelineId,
              code: 'TRIAL_COMPLETED',
              isArchived: false,
            },
          });
          if (completedStage && existing.lead.currentStageId !== completedStage.id) {
            await this.pipelines.moveLeadStage(
              organizationId,
              actorUserId,
              existing.leadId,
              { toStageId: completedStage.id, reason: 'Trial session completed' },
              ownerCtx,
              { internalTx: tx },
            );
          }
        }

        await tx.crmFollowUpTask.upsert({
          where: { organizationId_dedupeKey: { organizationId, dedupeKey: `post-trial:${existing.id}` } },
          create: {
            organizationId,
            branchId: existing.branchId,
            leadId: existing.leadId,
            contactId: existing.contactId,
            taskType: 'FOLLOW_UP_AFTER_TRIAL',
            title: `Send post-trial offer to ${existing.lead.fullName || existing.lead.leadNumber}`,
            assignedToUserId: existing.lead.assignedToUserId,
            priority: 'HIGH',
            dueAt: new Date(now.getTime() + 4 * 3600 * 1000),
            dedupeKey: `post-trial:${existing.id}`,
            createdByUserId: actorUserId,
          },
          update: {},
        });

        await this.automation.fireTriggerTx(tx, {
          organizationId,
          branchId: existing.branchId,
          triggerEvent: 'TRIAL_COMPLETED',
          entityType: 'TRIAL',
          entityId: existing.id,
          leadId: existing.leadId,
          contactId: existing.contactId,
          payload: { trialType: existing.trialType },
          actorUserId,
          dedupeSalt: existing.id,
        });
      }

      if (dto.status === 'NO_SHOW') {
        await tx.crmFollowUpTask.upsert({
          where: { organizationId_dedupeKey: { organizationId, dedupeKey: `noshow-trial:${existing.id}` } },
          create: {
            organizationId,
            branchId: existing.branchId,
            leadId: existing.leadId,
            contactId: existing.contactId,
            taskType: 'CALL_CUSTOMER',
            title: `Re-engage NO-SHOW trial for ${existing.lead.fullName || existing.lead.leadNumber}`,
            assignedToUserId: existing.lead.assignedToUserId,
            priority: 'HIGH',
            dueAt: new Date(now.getTime() + 2 * 3600 * 1000),
            dedupeKey: `noshow-trial:${existing.id}`,
            createdByUserId: actorUserId,
          },
          update: {},
        });
      }

      await tx.crmActivity.create({
        data: {
          organizationId,
          contactId: existing.contactId,
          leadId: existing.leadId,
          kind: 'TRIAL_EVENT',
          summary: `Trial marked ${dto.status}`,
          detail: dto.notes?.trim() || undefined,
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
      action: 'CRM_TRIAL_STATUS_UPDATED',
      resourceType: 'CRM_TRIAL_BOOKING',
      resourceId: res.id,
      metadata: { status: res.status },
    });

    return res;
  }
}
