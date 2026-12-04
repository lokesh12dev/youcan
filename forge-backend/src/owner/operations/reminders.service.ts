import {
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ReminderChannel } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { OwnerAuditService } from '../audit/owner-audit.service';
import {
  addDaysUtc,
  formatDateIso,
  parseIsoDateStrict,
  resolveEffectiveBranchFilter,
} from '../finance/finance.helpers';
import { MockMessagingProvider } from '../messaging/mock-messaging.provider';
import { OwnerResolvedContext } from '../rbac/owner-rbac.decorator';
import { EvaluateRemindersDto, UpsertReminderRuleDto } from './phase4.dto';

@Injectable()
export class RemindersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly mockMessaging: MockMessagingProvider,
    private readonly auditService: OwnerAuditService,
  ) {}

  async listRulesAndIntents(
    organizationId: string,
    branchId?: string,
    ownerCtx?: OwnerResolvedContext,
  ) {
    const effBranch = ownerCtx
      ? resolveEffectiveBranchFilter(ownerCtx, branchId, true)
      : branchId;

    const [rules, intents] = await Promise.all([
      this.prisma.reminderRule.findMany({
        where: {
          organizationId,
          ...(effBranch ? { branchId: effBranch } : {}),
        },
        include: { branch: { select: { id: true, code: true, name: true } } },
        orderBy: [{ eventType: 'asc' }, { leadDays: 'asc' }],
      }),
      this.prisma.reminderIntent.findMany({
        where: {
          organizationId,
          ...(effBranch ? { branchId: effBranch } : {}),
        },
        include: {
          customer: {
            select: {
              id: true,
              customerCode: true,
              fullName: true,
              communicationConsent: true,
            },
          },
          branch: { select: { id: true, code: true, name: true } },
          executions: { orderBy: { executedAt: 'desc' }, take: 5 },
        },
        orderBy: [{ createdAt: 'desc' }],
        take: 100,
      }),
    ]);

    return { rules, intents };
  }

  async upsertRule(
    organizationId: string,
    actorUserId: string,
    dto: UpsertReminderRuleDto,
    ownerCtx?: OwnerResolvedContext,
  ) {
    if (ownerCtx && dto.branchId) {
      resolveEffectiveBranchFilter(ownerCtx, dto.branchId, false);
    }

    const existing = await this.prisma.reminderRule.findFirst({
      where: {
        organizationId,
        branchId: dto.branchId ?? null,
        eventType: dto.eventType,
        channel: dto.channel,
      },
    });

    const rule = existing
      ? await this.prisma.reminderRule.update({
          where: { id: existing.id },
          data: {
            leadDays: dto.leadDays,
            isEnabled: dto.isEnabled,
            templateBody: dto.templateBody.trim(),
          },
        })
      : await this.prisma.reminderRule.create({
          data: {
            organizationId,
            branchId: dto.branchId ?? null,
            eventType: dto.eventType,
            channel: dto.channel,
            leadDays: dto.leadDays,
            isEnabled: dto.isEnabled,
            templateBody: dto.templateBody.trim(),
            createdByUserId: actorUserId,
          },
        });

    await this.auditService.record({
      organizationId,
      branchId: dto.branchId ?? undefined,
      actorUserId,
      action: 'REMINDER_RULE_UPSERTED',
      resourceType: 'REMINDER_RULE',
      resourceId: rule.id,
      metadata: {
        eventType: rule.eventType,
        channel: rule.channel,
        leadDays: rule.leadDays,
        isEnabled: rule.isEnabled,
      },
    });
    return rule;
  }

  /**
   * Idempotently evaluates enabled reminder rules for a date and queues ReminderIntents.
   * Honors consent & MessagingChannelConfig pause flags; zero live external WA/IG traffic.
   */
  async evaluateReminders(
    organizationId: string,
    actorUserId: string,
    dto: EvaluateRemindersDto,
    ownerCtx?: OwnerResolvedContext,
  ) {
    const branchId = ownerCtx
      ? resolveEffectiveBranchFilter(ownerCtx, dto.branchId, true)
      : dto.branchId;
    const asOfIso = dto.asOfDate ?? formatDateIso(new Date());
    const asOfDate = parseIsoDateStrict(asOfIso);

    const rules = await this.prisma.reminderRule.findMany({
      where: {
        organizationId,
        isEnabled: true,
        ...(branchId ? { OR: [{ branchId }, { branchId: null }] } : {}),
      },
    });

    const createdIntents: string[] = [];
    for (const rule of rules) {
      const targetDate = addDaysUtc(asOfDate, rule.leadDays);

      if (rule.eventType === 'INVOICE_DUE') {
        const invoices = await this.prisma.invoice.findMany({
          where: {
            organizationId,
            ...(rule.branchId ? { branchId: rule.branchId } : branchId ? { branchId } : {}),
            status: 'POSTED',
            paymentStatus: { in: ['UNPAID', 'PARTIALLY_PAID'] },
            dueDate: { lte: targetDate },
          },
          include: { customer: true },
        });
        for (const inv of invoices) {
          const dedupeKey = `INV_DUE:${inv.id}:${asOfIso}:${rule.channel}`;
          const rendered = rule.templateBody
            .replace(/\{name\}/g, inv.customer.fullName)
            .replace(/\{ref\}/g, inv.invoiceNumber ?? inv.draftNumber)
            .replace(/\{date\}/g, formatDateIso(inv.dueDate));
          const created = await this.upsertIntentIdempotent({
            organizationId,
            branchId: inv.branchId,
            ruleId: rule.id,
            customer: inv.customer,
            eventType: 'INVOICE_DUE',
            channel: rule.channel,
            dedupeKey,
            targetDate,
            renderedMessage: rendered,
          });
          if (created) createdIntents.push(created);
        }
      } else if (rule.eventType === 'EXPIRY_SOON') {
        const contracts = await this.prisma.membershipContract.findMany({
          where: {
            organizationId,
            ...(rule.branchId ? { branchId: rule.branchId } : branchId ? { branchId } : {}),
            status: 'ACTIVE',
            endDate: { gte: asOfDate, lte: targetDate },
          },
          include: { customer: true },
        });
        for (const c of contracts) {
          const dedupeKey = `EXPIRY_SOON:${c.id}:${asOfIso}:${rule.channel}`;
          const rendered = rule.templateBody
            .replace(/\{name\}/g, c.customer.fullName)
            .replace(/\{ref\}/g, c.contractNumber)
            .replace(/\{date\}/g, formatDateIso(c.endDate));
          const created = await this.upsertIntentIdempotent({
            organizationId,
            branchId: c.branchId,
            ruleId: rule.id,
            customer: c.customer,
            eventType: 'EXPIRY_SOON',
            channel: rule.channel,
            dedupeKey,
            targetDate,
            renderedMessage: rendered,
          });
          if (created) createdIntents.push(created);
        }
      } else if (rule.eventType === 'FREEZE_ENDING') {
        const freezes = await this.prisma.membershipFreeze.findMany({
          where: {
            organizationId,
            status: 'ACTIVE',
            plannedEndDate: { gte: asOfDate, lte: targetDate },
          },
          include: { contract: { include: { customer: true } } },
        });
        for (const fr of freezes) {
          const dedupeKey = `FREEZE_END:${fr.id}:${asOfIso}:${rule.channel}`;
          const rendered = rule.templateBody
            .replace(/\{name\}/g, fr.contract.customer.fullName)
            .replace(/\{ref\}/g, fr.contract.contractNumber)
            .replace(/\{date\}/g, formatDateIso(fr.plannedEndDate));
          const created = await this.upsertIntentIdempotent({
            organizationId,
            branchId: fr.contract.branchId,
            ruleId: rule.id,
            customer: fr.contract.customer,
            eventType: 'FREEZE_ENDING',
            channel: rule.channel,
            dedupeKey,
            targetDate,
            renderedMessage: rendered,
          });
          if (created) createdIntents.push(created);
        }
      } else if (rule.eventType === 'PT_APPOINTMENT') {
        const appts = await this.prisma.trainingAppointment.findMany({
          where: {
            organizationId,
            ...(rule.branchId ? { branchId: rule.branchId } : branchId ? { branchId } : {}),
            status: 'SCHEDULED',
            scheduledStartAt: {
              gte: asOfDate,
              lt: new Date(targetDate.getTime() + 86400000),
            },
          },
          include: { customer: true },
        });
        for (const ap of appts) {
          const dedupeKey = `PT_APPT:${ap.id}:${asOfIso}:${rule.channel}`;
          const rendered = rule.templateBody
            .replace(/\{name\}/g, ap.customer.fullName)
            .replace(/\{ref\}/g, ap.scheduledStartAt.toISOString().slice(0, 16))
            .replace(/\{date\}/g, formatDateIso(ap.scheduledStartAt));
          const created = await this.upsertIntentIdempotent({
            organizationId,
            branchId: ap.branchId,
            ruleId: rule.id,
            customer: ap.customer,
            eventType: 'PT_APPOINTMENT',
            channel: rule.channel,
            dedupeKey,
            targetDate,
            renderedMessage: rendered,
          });
          if (created) createdIntents.push(created);
        }
      } else if (rule.eventType === 'LOW_PT_BALANCE') {
        const ptContracts = await this.prisma.trainingPackageContract.findMany({
          where: {
            organizationId,
            ...(rule.branchId ? { branchId: rule.branchId } : branchId ? { branchId } : {}),
            status: 'ACTIVE',
          },
          include: { customer: true, ledgerEntries: true },
        });
        for (const ptc of ptContracts) {
          const rem = ptc.ledgerEntries.reduce((a, b) => a + b.sessionsDelta, 0);
          if (rem > 0 && rem <= 2) {
            const dedupeKey = `LOW_PT:${ptc.id}:${asOfIso}:${rule.channel}`;
            const rendered = rule.templateBody
              .replace(/\{name\}/g, ptc.customer.fullName)
              .replace(/\{ref\}/g, ptc.contractNumber)
              .replace(/\{date\}/g, `${rem} sessions left`);
            const created = await this.upsertIntentIdempotent({
              organizationId,
              branchId: ptc.branchId,
              ruleId: rule.id,
              customer: ptc.customer,
              eventType: 'LOW_PT_BALANCE',
              channel: rule.channel,
              dedupeKey,
              targetDate,
              renderedMessage: rendered,
            });
            if (created) createdIntents.push(created);
          }
        }
      }
    }

    await this.auditService.record({
      organizationId,
      branchId: branchId ?? undefined,
      actorUserId,
      action: 'REMINDERS_EVALUATED',
      resourceType: 'REMINDER_INTENT',
      metadata: { asOfIso, newIntentsCreated: createdIntents.length },
    });

    return {
      asOfDate: asOfIso,
      newIntentsCreated: createdIntents.length,
    };
  }

  private async upsertIntentIdempotent(params: {
    organizationId: string;
    branchId: string;
    ruleId: string;
    customer: {
      id: string;
      communicationConsent: boolean;
      preferredContact: string;
    };
    eventType: 'INVOICE_DUE' | 'EXPIRY_SOON' | 'FREEZE_ENDING' | 'PT_APPOINTMENT' | 'LOW_PT_BALANCE';
    channel: ReminderChannel;
    dedupeKey: string;
    targetDate: Date;
    renderedMessage: string;
  }): Promise<string | null> {
    const existing = await this.prisma.reminderIntent.findUnique({
      where: {
        organizationId_dedupeKey: {
          organizationId: params.organizationId,
          dedupeKey: params.dedupeKey,
        },
      },
    });
    if (existing) return null;

    const consentMissing = !params.customer.communicationConsent;
    const status = consentMissing ? 'SKIPPED' : 'PENDING_APPROVAL';
    const skipReason = consentMissing
      ? 'Customer communicationConsent is false — skipped automatically.'
      : null;

    const intent = await this.prisma.reminderIntent.create({
      data: {
        organizationId: params.organizationId,
        branchId: params.branchId,
        ruleId: params.ruleId,
        customerId: params.customer.id,
        eventType: params.eventType,
        channel: params.channel,
        dedupeKey: params.dedupeKey,
        targetDate: params.targetDate,
        status,
        skipReason,
        renderedMessage: params.renderedMessage,
      },
    });
    return intent.id;
  }

  /**
   * Executes a ReminderIntent safely through MockMessagingProvider (zero external network traffic).
   */
  async dispatchIntent(
    organizationId: string,
    actorUserId: string,
    intentId: string,
  ) {
    const intent = await this.prisma.reminderIntent.findFirst({
      where: { id: intentId, organizationId },
      include: { customer: true },
    });
    if (!intent) throw new NotFoundException('Reminder intent not found.');

    if (intent.status === 'DISPATCHED_MOCK') {
      return intent;
    }
    if (!intent.customer.communicationConsent) {
      const blocked = await this.prisma.reminderIntent.update({
        where: { id: intent.id },
        data: { status: 'BLOCKED', skipReason: 'Customer consent missing.' },
      });
      await this.prisma.reminderExecution.create({
        data: {
          organizationId,
          intentId: intent.id,
          provider: this.mockMessaging.providerName,
          outcome: 'BLOCKED',
          detail: 'Customer communicationConsent is false.',
          executedByUserId: actorUserId,
        },
      });
      return blocked;
    }

    const channelCfg = intent.branchId
      ? await this.prisma.messagingChannelConfig.findFirst({
          where: {
            organizationId,
            branchId: intent.branchId,
            channelType: 'WHATSAPP_OPENWA',
          },
          orderBy: { createdAt: 'asc' },
        })
      : await this.prisma.messagingChannelConfig.findFirst({
          where: { organizationId, channelType: 'WHATSAPP_OPENWA' },
          orderBy: { createdAt: 'asc' },
        });

    const providerResult = await this.mockMessaging.sendMessage({
      organizationId,
      branchId: intent.branchId ?? 'ORG_WIDE',
      channel: 'WHATSAPP_OPENWA',
      recipientAddress: intent.customer.phone ?? intent.customer.customerCode,
      bodyText: intent.renderedMessage,
      idempotencyKey: `rem:${intent.id}`,
      hasExplicitConsent: intent.customer.communicationConsent,
      isOptedOut: !intent.customer.communicationConsent,
      messagingPaused:
        intent.channel !== 'IN_APP'
          ? Boolean(channelCfg?.messagingPaused)
          : false,
    });

    const nextStatus = providerResult.accepted ? 'DISPATCHED_MOCK' : 'BLOCKED';

    await this.prisma.reminderExecution.create({
      data: {
        organizationId,
        intentId: intent.id,
        provider: this.mockMessaging.providerName,
        outcome: providerResult.deliveryState,
        providerMessageId: providerResult.externalMessageId ?? null,
        detail: providerResult.detail,
        executedByUserId: actorUserId,
      },
    });

    const updated = await this.prisma.reminderIntent.update({
      where: { id: intent.id },
      data: {
        status: nextStatus,
        approvedByUserId: actorUserId,
        skipReason: nextStatus === 'BLOCKED' ? providerResult.detail : null,
      },
      include: {
        customer: { select: { id: true, customerCode: true, fullName: true } },
        executions: { orderBy: { executedAt: 'desc' }, take: 5 },
      },
    });

    await this.auditService.record({
      organizationId,
      branchId: intent.branchId ?? undefined,
      actorUserId,
      action: 'REMINDER_INTENT_DISPATCHED',
      resourceType: 'REMINDER_INTENT',
      resourceId: intent.id,
      metadata: {
        outcome: providerResult.deliveryState,
        channel: intent.channel,
      },
    });
    return updated;
  }
}
