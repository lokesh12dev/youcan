import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { OwnerAuditService } from '../audit/owner-audit.service';
import { resolveEffectiveBranchFilter } from '../finance/finance.helpers';
import { OwnerResolvedContext } from '../rbac/owner-rbac.decorator';
import { UpsertCrmAutomationRuleDto } from './crm.dto';
import { sha256Hex } from './crm.helpers';

export interface AutomationTriggerContext {
  organizationId: string;
  branchId?: string | null;
  triggerEvent: string;
  entityType: 'LEAD' | 'DEAL' | 'TRIAL' | 'QUOTATION' | 'CUSTOMER';
  entityId: string;
  leadId?: string | null;
  dealId?: string | null;
  contactId?: string | null;
  customerId?: string | null;
  payload: Record<string, unknown>;
  actorUserId?: string | null;
  dedupeSalt?: string;
  depth?: number;
}

@Injectable()
export class CrmAutomationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: OwnerAuditService,
  ) {}

  async listRules(
    organizationId: string,
    ownerCtx?: OwnerResolvedContext,
    branchId?: string,
  ) {
    const effBranch = ownerCtx
      ? resolveEffectiveBranchFilter(ownerCtx, branchId, true)
      : branchId;

    const [rules, recentRuns] = await Promise.all([
      this.prisma.crmAutomationRule.findMany({
        where: {
          organizationId,
          ...(effBranch ? { OR: [{ branchId: null }, { branchId: effBranch }] } : {}),
        },
        include: { branch: { select: { id: true, code: true, name: true } } },
        orderBy: [{ isActive: 'desc' }, { createdAt: 'desc' }],
      }),
      this.prisma.crmAutomationRun.findMany({
        where: { organizationId },
        include: { rule: { select: { name: true, triggerEvent: true } } },
        orderBy: { executedAt: 'desc' },
        take: 40,
      }),
    ]);

    return { rules, recentRuns };
  }

  async upsertRule(
    organizationId: string,
    actorUserId: string,
    dto: UpsertCrmAutomationRuleDto,
  ) {
    if (dto.branchId) {
      const br = await this.prisma.branch.findFirst({
        where: { id: dto.branchId, organizationId },
      });
      if (!br) throw new NotFoundException('Branch not found.');
    }

    const existing = await this.prisma.crmAutomationRule.findFirst({
      where: {
        organizationId,
        name: dto.name.trim(),
        triggerEvent: dto.triggerEvent.trim(),
      },
    });

    const saved = existing
      ? await this.prisma.crmAutomationRule.update({
          where: { id: existing.id },
          data: {
            branchId: dto.branchId ?? existing.branchId,
            conditionsJson: JSON.stringify(dto.conditions ?? {}),
            actionsJson: JSON.stringify(dto.actions),
            stopConditionsJson: dto.stopConditions
              ? JSON.stringify(dto.stopConditions)
              : null,
            isActive: dto.isActive ?? existing.isActive,
            version: { increment: 1 },
          },
        })
      : await this.prisma.crmAutomationRule.create({
          data: {
            organizationId,
            branchId: dto.branchId ?? null,
            name: dto.name.trim(),
            triggerEvent: dto.triggerEvent.trim(),
            conditionsJson: JSON.stringify(dto.conditions ?? {}),
            actionsJson: JSON.stringify(dto.actions),
            stopConditionsJson: dto.stopConditions
              ? JSON.stringify(dto.stopConditions)
              : null,
            isActive: dto.isActive ?? true,
            version: 1,
          },
        });

    await this.auditService.record({
      organizationId,
      branchId: saved.branchId ?? undefined,
      actorUserId,
      action: 'CRM_AUTOMATION_RULE_UPSERTED',
      resourceType: 'CRM_AUTOMATION_RULE',
      resourceId: saved.id,
      metadata: {
        triggerEvent: saved.triggerEvent,
        version: saved.version,
        isActive: saved.isActive,
      },
    });

    return saved;
  }

  private matchesConditions(
    conditionsJson: string,
    payload: Record<string, unknown>,
  ): boolean {
    try {
      const conds = JSON.parse(conditionsJson) as Record<string, unknown>;
      for (const [k, expected] of Object.entries(conds)) {
        const actual = payload[k];
        if (Array.isArray(expected)) {
          if (!expected.includes(actual)) return false;
        } else if (expected !== undefined && expected !== null) {
          if (String(actual ?? '') !== String(expected)) return false;
        }
      }
      return true;
    } catch {
      return true;
    }
  }

  /**
   * Executes internal safe CRM workflow automations cleanly inside caller transaction.
   * Guards against infinite recursion (`depth > 1`), respects communication consent,
   * guarantees idempotency via unique `(organizationId, dedupeKey)`, and never sends live WA/IG.
   */
  async fireTriggerTx(
    tx: Prisma.TransactionClient,
    ctx: AutomationTriggerContext,
  ): Promise<number> {
    if ((ctx.depth ?? 0) >= 1) {
      return 0;
    }

    const rules = await tx.crmAutomationRule.findMany({
      where: {
        organizationId: ctx.organizationId,
        triggerEvent: ctx.triggerEvent,
        isActive: true,
        ...(ctx.branchId
          ? { OR: [{ branchId: null }, { branchId: ctx.branchId }] }
          : {}),
      },
      orderBy: { createdAt: 'asc' },
    });

    let executed = 0;
    for (const rule of rules) {
      if (!this.matchesConditions(rule.conditionsJson, ctx.payload)) {
        continue;
      }

      const dedupeKey = sha256Hex(
        `${rule.id}:v${rule.version}:${ctx.triggerEvent}:${ctx.entityId}:${ctx.dedupeSalt ?? 'default'}`,
      );
      const alreadyRan = await tx.crmAutomationRun.findUnique({
        where: {
          organizationId_dedupeKey: {
            organizationId: ctx.organizationId,
            dedupeKey,
          },
        },
      });
      if (alreadyRan) {
        continue;
      }

      let outcome = 'EXECUTED_INTERNAL';
      const detailNotes: string[] = [];

      let stopSkip = false;
      if (rule.stopConditionsJson) {
        try {
          const stop = JSON.parse(rule.stopConditionsJson) as Record<string, unknown>;
          if (stop.excludeConverted && ctx.payload.status === 'CONVERTED') stopSkip = true;
          if (stop.excludeLost && ctx.payload.status === 'LOST') stopSkip = true;
        } catch {
          // ignore malformed stop JSON
        }
      }

      if (stopSkip) {
        await tx.crmAutomationRun.create({
          data: {
            organizationId: ctx.organizationId,
            ruleId: rule.id,
            ruleVersion: rule.version,
            triggerEvent: ctx.triggerEvent,
            entityType: ctx.entityType,
            entityId: ctx.entityId,
            dedupeKey,
            outcome: 'SKIPPED_LOOP_GUARD',
            detailJson: JSON.stringify({ reason: 'Stop condition satisfied.' }),
          },
        });
        continue;
      }

      let actions: Array<Record<string, unknown>> = [];
      try {
        actions = JSON.parse(rule.actionsJson) as Array<Record<string, unknown>>;
      } catch {
        actions = [];
      }

      for (const act of actions) {
        const type = String(act.type ?? '');
        if (type === 'CREATE_TASK' && ctx.branchId) {
          const taskDedupe = `auto:${rule.id}:${ctx.entityId}`;
          const dupTask = await tx.crmFollowUpTask.findUnique({
            where: {
              organizationId_dedupeKey: {
                organizationId: ctx.organizationId,
                dedupeKey: taskDedupe,
              },
            },
          });
          if (!dupTask) {
            const offsetHours = Number(act.dueInHours ?? 4);
            await tx.crmFollowUpTask.create({
              data: {
                organizationId: ctx.organizationId,
                branchId: ctx.branchId,
                leadId: ctx.leadId ?? null,
                dealId: ctx.dealId ?? null,
                contactId: ctx.contactId ?? null,
                customerId: ctx.customerId ?? null,
                taskType: 'CONTACT_NEW_LEAD',
                title: String(act.title ?? `Follow up (${rule.name})`),
                dueAt: new Date(Date.now() + offsetHours * 3600000),
                assignedToUserId:
                  typeof ctx.payload.assignedToUserId === 'string'
                    ? ctx.payload.assignedToUserId
                    : null,
                dedupeKey: taskDedupe,
                createdByUserId: ctx.actorUserId ?? 'SYSTEM',
              },
            });
            detailNotes.push('Created follow-up task');
          }
        } else if (type === 'ADD_TAG' && ctx.leadId && typeof act.tagCode === 'string') {
          const tag = await tx.crmTag.findFirst({
            where: { organizationId: ctx.organizationId, code: act.tagCode, isArchived: false },
          });
          if (tag) {
            await tx.crmEntityTag.upsert({
              where: {
                tagId_entityType_entityId: {
                  tagId: tag.id,
                  entityType: 'LEAD',
                  entityId: ctx.leadId,
                },
              },
              create: {
                organizationId: ctx.organizationId,
                tagId: tag.id,
                entityType: 'LEAD',
                entityId: ctx.leadId,
              },
              update: {},
            });
            detailNotes.push(`Tagged ${tag.code}`);
          }
        } else if (type === 'CREATE_NOTIFICATION') {
          await tx.crmActivity.create({
            data: {
              organizationId: ctx.organizationId,
              contactId: ctx.contactId ?? null,
              leadId: ctx.leadId ?? null,
              dealId: ctx.dealId ?? null,
              customerId: ctx.customerId ?? null,
              kind: 'SYSTEM_AUTOMATION',
              summary: String(act.message ?? `Automation alert: ${rule.name}`),
              systemSource: 'SYSTEM',
              isVerifiedIntegration: false,
              referenceType: 'CRM_AUTOMATION_RULE',
              referenceId: rule.id,
              dedupeKey: `notif:${dedupeKey}:${detailNotes.length}`,
              actorUserId: ctx.actorUserId ?? null,
            },
          });
          detailNotes.push('Logged internal notification');
        } else if (type === 'MOCK_EXTERNAL_MESSAGE') {
          let blockedConsent = false;
          if (ctx.contactId) {
            const consent = await tx.crmCommunicationConsent.findFirst({
              where: { organizationId: ctx.organizationId, contactId: ctx.contactId },
            });
            if (consent?.globalOptOut) blockedConsent = true;
          }
          outcome = blockedConsent ? 'SKIPPED_CONSENT' : 'EXECUTED_MOCK';
          detailNotes.push(
            blockedConsent
              ? 'Mock message skipped (globalOptOut active)'
              : 'Prepared mock draft cleanly (Live WhatsApp/IG paused in Phase 5)',
          );
          if (!blockedConsent && ctx.leadId) {
            await tx.crmMessageDraft.create({
              data: {
                organizationId: ctx.organizationId,
                leadId: ctx.leadId,
                channel: 'WHATSAPP_MOCK',
                draftBody: String(act.template ?? 'Hi, thanks for contacting FORGE FITNESS!'),
                source: 'RULE_SUGGESTION',
                status: 'DRAFT',
              },
            });
          }
        }
      }

      await tx.crmAutomationRun.create({
        data: {
          organizationId: ctx.organizationId,
          ruleId: rule.id,
          ruleVersion: rule.version,
          triggerEvent: ctx.triggerEvent,
          entityType: ctx.entityType,
          entityId: ctx.entityId,
          dedupeKey,
          outcome,
          detailJson: JSON.stringify({ notes: detailNotes }),
        },
      });
      executed++;
    }

    return executed;
  }
}
