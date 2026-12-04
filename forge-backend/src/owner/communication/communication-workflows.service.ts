import { Injectable, NotFoundException } from '@nestjs/common';
import * as crypto from 'crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { OwnerAuditService } from '../audit/owner-audit.service';
import { resolveEffectiveBranchFilter } from '../finance/finance.helpers';
import { OwnerResolvedContext } from '../rbac/owner-rbac.decorator';
import {
  TestAutomationWorkflowDto,
  UpsertAutomationWorkflowDto,
} from './communication.dto';
import { CommunicationChannelsService } from './communication-channels.service';
import { CommunicationConsentService } from './communication-consent.service';
import { CommunicationTemplatesService } from './communication-templates.service';
import { CommunicationGateway } from './communication.gateway';

const DEFAULT_PHASE6_WORKFLOWS = [
  {
    code: 'WF_NEW_MEMBERSHIP',
    name: 'Workflow A — New Membership Invoice & Welcome',
    description: 'Generates invoice PDF & queues welcome invoice message when membership invoice posts.',
    triggerEvent: 'INVOICE_POSTED',
    conditions: { invoiceType: 'MEMBERSHIP' },
    actions: [
      { actionType: 'GENERATE_DOCUMENT', params: { documentType: 'INVOICE' } },
      { actionType: 'QUEUE_MESSAGE', params: { templateCode: 'INVOICE_NOTICE_EN' } },
      { actionType: 'INTERNAL_NOTIFICATION', params: { summary: 'Welcome invoice queued for member' } },
    ],
    delayMinutes: 0,
    stopConditions: { customerOptedOut: true, invoiceCancelled: true },
  },
  {
    code: 'WF_PAYMENT_RECEIVED',
    name: 'Workflow B — Payment Receipt & Reminder Cancel',
    description: 'Generates payment receipt, cancels obsolete payment reminders & queues confirmation.',
    triggerEvent: 'PAYMENT_POSTED',
    conditions: {},
    actions: [
      { actionType: 'GENERATE_DOCUMENT', params: { documentType: 'PAYMENT_RECEIPT' } },
      { actionType: 'QUEUE_MESSAGE', params: { templateCode: 'PAYMENT_RECEIPT_EN' } },
    ],
    delayMinutes: 0,
    stopConditions: { customerOptedOut: true },
  },
  {
    code: 'WF_MEMBERSHIP_EXPIRING',
    name: 'Workflow C — Membership Renewal Reminder',
    description: 'Queues factual renewal notice & optional follow-up task when membership approaches expiry.',
    triggerEvent: 'MEMBERSHIP_EXPIRING',
    conditions: { notRenewed: true },
    actions: [
      { actionType: 'QUEUE_MESSAGE', params: { templateCode: 'MEMBERSHIP_EXPIRY_EN' } },
      { actionType: 'CREATE_TASK', params: { title: 'Membership renewal check-in' } },
    ],
    delayMinutes: 0,
    stopConditions: { membershipRenewed: true, customerOptedOut: true },
  },
  {
    code: 'WF_INBOUND_ENQUIRY',
    name: 'Workflow D — Inbound Enquiry Classification & Lead Triage',
    description: 'Assigns staff, creates follow-up task, and prepares factual editable reply draft.',
    triggerEvent: 'INBOUND_ENQUIRY_RECEIVED',
    conditions: {},
    actions: [
      { actionType: 'ASSIGN_LEAD', params: { strategy: 'ROUND_ROBIN' } },
      { actionType: 'CREATE_TASK', params: { title: 'Respond to inbound WhatsApp enquiry' } },
      { actionType: 'SUGGEST_REPLY', params: { source: 'DETERMINISTIC_FACTUAL' } },
    ],
    delayMinutes: 0,
    stopConditions: { leadConverted: true, customerOptedOut: true },
  },
  {
    code: 'WF_TRIAL_REMINDER',
    name: 'Workflow E — Confirmed Trial Visit Reminder',
    description: 'Sends factual reminder before a confirmed trial session.',
    triggerEvent: 'TRIAL_APPROACHING',
    conditions: { trialStatus: 'CONFIRMED' },
    actions: [
      { actionType: 'QUEUE_MESSAGE', params: { templateCode: 'APPOINTMENT_REMINDER_EN' } },
      { actionType: 'INTERNAL_NOTIFICATION', params: { summary: 'Trial reminder scheduled' } },
    ],
    delayMinutes: 0,
    stopConditions: { trialCancelled: true, customerOptedOut: true },
  },
  {
    code: 'WF-F-IG-INQUIRY-AUTO-REPLY',
    name: 'Workflow F: Instagram Enquiry Auto-Ack',
    description: 'Tags new Instagram DM enquiries, assigns branch SLA, and prepares factual plan draft (respects 24h window).',
    triggerEvent: 'IG_INBOUND_RECEIVED',
    conditions: { channelType: 'INSTAGRAM_GRAPH', windowOpen: true },
    actions: [
      { actionType: 'ASSIGN_CONVERSATION_TAG', params: { categoryTag: 'NEW_LEAD' } },
      { actionType: 'INTERNAL_NOTIFICATION', params: { summary: 'New Instagram DM enquiry received' } },
    ],
    delayMinutes: 0,
    stopConditions: { customerOptedOut: true, windowExpired: true },
  },
  {
    code: 'WF-G-IG-AD-REFERRAL-FOLLOWUP',
    name: 'Workflow G: Click-to-Direct Ad 7d Nurture',
    description: 'Follows up on Click-to-Direct Instagram ad referrals within the verified 7-day ad window.',
    triggerEvent: 'IG_AD_REFERRAL',
    conditions: { windowSource: 'AD_CLICK_7D' },
    actions: [
      { actionType: 'CREATE_CRM_FOLLOWUP_TASK', params: { title: 'Follow up Instagram Click-to-Direct ad lead', priority: 'HIGH' } },
      { actionType: 'INTERNAL_NOTIFICATION', params: { summary: 'Click-to-Direct Ad lead captured (7d window)' } },
    ],
    delayMinutes: 0,
    stopConditions: { leadConverted: true, customerOptedOut: true },
  },
  {
    code: 'WF-H-IG-STORY-MENTION-THANKS',
    name: 'Workflow H: Instagram Story Mention Engagement',
    description: 'Creates appreciation task / draft when a member or prospect mentions the gym in an Instagram Story.',
    triggerEvent: 'IG_STORY_MENTION',
    conditions: { channelType: 'INSTAGRAM_GRAPH' },
    actions: [
      { actionType: 'ASSIGN_CONVERSATION_TAG', params: { categoryTag: 'STORY_MENTION' } },
      { actionType: 'INTERNAL_NOTIFICATION', params: { summary: 'Instagram Story mention received — reply within 24h' } },
    ],
    delayMinutes: 0,
    stopConditions: { customerOptedOut: true },
  },
  {
    code: 'WF-I-IG-PRICE-TRIAL-NURTURE',
    name: 'Workflow I: Instagram Price/Trial Enquiry SLA',
    description: 'Routes Instagram price/trial enquiries to branch sales with a factual plan summary draft.',
    triggerEvent: 'IG_PRICE_TRIAL_ENQUIRY',
    conditions: { detectedIntentIn: ['PRICE_ENQUIRY', 'TRIAL_BOOKING'] },
    actions: [
      { actionType: 'CREATE_CRM_FOLLOWUP_TASK', params: { title: 'Send IG trial invite & factual plan summary', priority: 'HIGH' } },
    ],
    delayMinutes: 0,
    stopConditions: { trialBooked: true, customerOptedOut: true },
  },
  {
    code: 'WF-J-IG-HUMAN-HANDOFF-SLA',
    name: 'Workflow J: Instagram Human Handoff Escalation',
    description: 'Flags complex Instagram threads for manual human support (HUMAN_AGENT tag is manual-only).',
    triggerEvent: 'IG_HUMAN_HANDOFF',
    conditions: { manualOnly: true },
    actions: [
      { actionType: 'INTERNAL_NOTIFICATION', params: { summary: 'Instagram thread escalated to human agent desk' } },
    ],
    delayMinutes: 0,
    stopConditions: { resolved: true },
  },
  {
    code: 'WF-K-IG-WINDOW-EXPIRING-ALERT',
    name: 'Workflow K: Instagram 24h Window Expiring Alert',
    description: 'Alerts staff internally before an unanswered Instagram 24h messaging window closes.',
    triggerEvent: 'IG_WINDOW_EXPIRING',
    conditions: { unanswered: true },
    actions: [
      { actionType: 'INTERNAL_NOTIFICATION', params: { summary: 'Instagram 24h response window closing soon' } },
    ],
    delayMinutes: 0,
    stopConditions: { humanReplied: true },
  },
];

@Injectable()
export class CommunicationWorkflowsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: OwnerAuditService,
    private readonly consentService: CommunicationConsentService,
    private readonly templatesService: CommunicationTemplatesService,
    private readonly channelsService: CommunicationChannelsService,
    private readonly gateway: CommunicationGateway,
  ) {}

  async ensureDefaultWorkflows(organizationId: string, actorUserId: string) {
    const existingCodes = new Set(
      (
        await this.prisma.automationWorkflow.findMany({
          where: { organizationId },
          select: { code: true },
        })
      ).map((w) => w.code),
    );

    for (const def of DEFAULT_PHASE6_WORKFLOWS) {
      if (existingCodes.has(def.code)) continue;
      const wf = await this.prisma.automationWorkflow.create({
        data: {
          organizationId,
          code: def.code,
          name: def.name,
          description: def.description,
          triggerEvent: def.triggerEvent,
          isActive: true,
          isPaused: false,
          currentVersion: 1,
          createdByUserId: actorUserId,
        },
      });
      await this.prisma.automationWorkflowVersion.create({
        data: {
          organizationId,
          workflowId: wf.id,
          versionNumber: 1,
          triggerEvent: def.triggerEvent,
          conditionsJson: JSON.stringify(def.conditions),
          actionsJson: JSON.stringify(def.actions),
          delayMinutes: def.delayMinutes,
          stopConditionsJson: JSON.stringify(def.stopConditions),
          isApproved: true,
          approvedByUserId: actorUserId,
        },
      });
    }
  }

  async listWorkflowsAndExecutions(
    organizationId: string,
    actorUserId: string,
    branchId?: string,
    ownerCtx?: OwnerResolvedContext,
  ) {
    await this.ensureDefaultWorkflows(organizationId, actorUserId);
    const effBranch = ownerCtx
      ? resolveEffectiveBranchFilter(ownerCtx, branchId, true)
      : branchId;

    const [workflows, executions] = await Promise.all([
      this.prisma.automationWorkflow.findMany({
        where: {
          organizationId,
          ...(effBranch ? { OR: [{ branchId: null }, { branchId: effBranch }] } : {}),
        },
        include: {
          branch: { select: { id: true, code: true, name: true } },
          versions: { orderBy: { versionNumber: 'desc' }, take: 3 },
        },
        orderBy: [{ code: 'asc' }],
      }),
      this.prisma.automationExecution.findMany({
        where: { organizationId },
        include: {
          workflow: { select: { code: true, name: true } },
          workflowVersion: { select: { versionNumber: true } },
          steps: { orderBy: { stepOrder: 'asc' } },
        },
        orderBy: { startedAt: 'desc' },
        take: 40,
      }),
    ]);

    return { workflows, executions };
  }

  async upsertWorkflow(
    organizationId: string,
    actorUserId: string,
    canApprove: boolean,
    dto: UpsertAutomationWorkflowDto,
  ) {
    const code = dto.code.trim().toUpperCase().replace(/[^A-Z0-9_]/g, '_');
    const saved = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.automationWorkflow.findUnique({
        where: { organizationId_code: { organizationId, code } },
      });

      if (!existing) {
        const wf = await tx.automationWorkflow.create({
          data: {
            organizationId,
            branchId: dto.branchId ?? null,
            code,
            name: dto.name.trim(),
            description: dto.description?.trim() ?? null,
            triggerEvent: dto.triggerEvent.trim(),
            isActive: dto.isActive ?? false,
            isPaused: dto.isPaused ?? false,
            currentVersion: 1,
            createdByUserId: actorUserId,
          },
        });
        const ver = await tx.automationWorkflowVersion.create({
          data: {
            organizationId,
            workflowId: wf.id,
            versionNumber: 1,
            triggerEvent: dto.triggerEvent.trim(),
            conditionsJson: JSON.stringify(dto.conditions ?? {}),
            actionsJson: JSON.stringify(dto.actions ?? []),
            delayMinutes: dto.delayMinutes ?? 0,
            stopConditionsJson: dto.stopConditions ? JSON.stringify(dto.stopConditions) : null,
            isApproved: canApprove,
            approvedByUserId: canApprove ? actorUserId : null,
          },
        });
        return { workflow: wf, latestVersion: ver };
      }

      const nextVer = existing.currentVersion + 1;
      const wf = await tx.automationWorkflow.update({
        where: { id: existing.id },
        data: {
          name: dto.name.trim(),
          description: dto.description?.trim() ?? existing.description,
          branchId: dto.branchId !== undefined ? dto.branchId : existing.branchId,
          triggerEvent: dto.triggerEvent.trim(),
          isActive: dto.isActive ?? existing.isActive,
          isPaused: dto.isPaused ?? existing.isPaused,
          currentVersion: nextVer,
        },
      });
      const ver = await tx.automationWorkflowVersion.create({
        data: {
          organizationId,
          workflowId: wf.id,
          versionNumber: nextVer,
          triggerEvent: dto.triggerEvent.trim(),
          conditionsJson: JSON.stringify(dto.conditions ?? {}),
          actionsJson: JSON.stringify(dto.actions ?? []),
          delayMinutes: dto.delayMinutes ?? 0,
          stopConditionsJson: dto.stopConditions ? JSON.stringify(dto.stopConditions) : null,
          isApproved: canApprove,
          approvedByUserId: canApprove ? actorUserId : null,
        },
      });
      return { workflow: wf, latestVersion: ver };
    });

    await this.auditService.record({
      organizationId,
      actorUserId,
      action: 'COMM_WORKFLOW_UPSERTED',
      resourceType: 'AUTOMATION_WORKFLOW',
      resourceId: saved.workflow.id,
      metadata: {
        code: saved.workflow.code,
        version: saved.latestVersion.versionNumber,
        isActive: saved.workflow.isActive,
      },
    });
    return saved;
  }

  async setWorkflowPause(
    organizationId: string,
    actorUserId: string,
    workflowId: string,
    paused: boolean,
  ) {
    const wf = await this.prisma.automationWorkflow.findFirst({
      where: { id: workflowId, organizationId },
    });
    if (!wf) throw new NotFoundException('Automation workflow not found.');
    const updated = await this.prisma.automationWorkflow.update({
      where: { id: wf.id },
      data: { isPaused: paused },
    });
    await this.auditService.record({
      organizationId,
      actorUserId,
      action: paused ? 'COMM_WORKFLOW_PAUSED' : 'COMM_WORKFLOW_RESUMED',
      resourceType: 'AUTOMATION_WORKFLOW',
      resourceId: wf.id,
    });
    return updated;
  }

  private evaluateConditions(
    conditionsJson: string,
    payload: Record<string, unknown>,
  ): { matched: boolean; details: Array<{ key: string; expected: unknown; actual: unknown; ok: boolean }> } {
    const details: Array<{ key: string; expected: unknown; actual: unknown; ok: boolean }> = [];
    let conds: Record<string, unknown> = {};
    try {
      conds = JSON.parse(conditionsJson || '{}') as Record<string, unknown>;
    } catch {
      return { matched: true, details };
    }
    let matched = true;
    for (const [k, exp] of Object.entries(conds)) {
      const actual = payload[k];
      const ok = Array.isArray(exp)
        ? exp.includes(actual)
        : exp === undefined || exp === null || String(actual ?? '') === String(exp);
      details.push({ key: k, expected: exp, actual, ok });
      if (!ok) matched = false;
    }
    return { matched, details };
  }

  /**
   * Section 31 Workflow Test Mode: inspects Trigger -> Conditions -> Actions -> Consent Exclusions
   * -> Rendered Previews WITHOUT dispatching a single real or mock message.
   */
  async testWorkflowDryRun(
    organizationId: string,
    actorUserId: string,
    workflowId: string,
    dto: TestAutomationWorkflowDto,
  ) {
    const wf = await this.prisma.automationWorkflow.findFirst({
      where: { id: workflowId, organizationId },
      include: { versions: { orderBy: { versionNumber: 'desc' }, take: 1 } },
    });
    if (!wf || !wf.versions[0]) throw new NotFoundException('Workflow not found.');
    const ver = wf.versions[0];

    const org = await this.prisma.organization.findUniqueOrThrow({ where: { id: organizationId } });
    const customer = dto.customerId
      ? await this.prisma.customer.findFirst({
          where: { id: dto.customerId, organizationId },
          include: { homeBranch: true },
        })
      : null;
    const contact = dto.contactId
      ? await this.prisma.crmContact.findFirst({ where: { id: dto.contactId, organizationId } })
      : null;

    const recipientName = customer?.fullName || contact?.fullName || 'Sample Recipient';
    const recipientPhone = customer?.phone || contact?.displayPhone || '';
    const samplePayload: Record<string, unknown> = {
      invoiceType: 'MEMBERSHIP',
      notRenewed: true,
      trialStatus: 'CONFIRMED',
      ...(dto.samplePayload ?? {}),
    };

    const condEval = this.evaluateConditions(ver.conditionsJson, samplePayload);
    const channel = await this.channelsService.resolveAuthorizedChannel(organizationId, {
      branchId: customer?.homeBranchId ?? wf.branchId ?? undefined,
    });

    const elig = recipientPhone
      ? await this.consentService.checkOutboundEligibility({
          organizationId,
          channelAccountId: channel.id,
          recipientAddress: recipientPhone,
          contactId: contact?.id,
          customerId: customer?.id,
          scope: 'OPERATIONAL',
        })
      : { eligible: false, reasonCode: 'MISSING_RECIPIENT', reasonDetail: 'No customer/contact phone supplied in test sample.' };

    const actions = JSON.parse(ver.actionsJson || '[]') as Array<{
      actionType: string;
      params?: Record<string, unknown>;
    }>;
    const plannedPreviews: Array<Record<string, unknown>> = [];

    for (const act of actions) {
      let previewText = '';
      if (act.actionType === 'QUEUE_MESSAGE' && typeof act.params?.templateCode === 'string') {
        const tpl = await this.prisma.messageTemplate.findFirst({
          where: { organizationId, code: act.params.templateCode },
          include: { versions: { orderBy: { versionNumber: 'desc' }, take: 1 } },
        });
        if (tpl?.versions[0]) {
          try {
            previewText = this.templatesService.renderDeterministic(tpl.versions[0].bodyText, {
              MemberName: recipientName,
              GymName: org.legalBusinessName || org.name,
              BranchName: customer?.homeBranch?.name || org.name,
              InvoiceNumber: String(samplePayload.InvoiceNumber ?? 'INV-SAMPLE'),
              InvoiceAmount: String(samplePayload.InvoiceAmount ?? 'INR 6000.00'),
              PaidAmount: String(samplePayload.PaidAmount ?? 'INR 0.00'),
              OutstandingAmount: String(samplePayload.OutstandingAmount ?? 'INR 6000.00'),
              PaymentAmount: String(samplePayload.PaymentAmount ?? 'INR 4000.00'),
              ReceiptNumber: String(samplePayload.ReceiptNumber ?? 'RCP-SAMPLE'),
              MembershipPlan: String(samplePayload.MembershipPlan ?? '3-Month Plan'),
              MembershipExpiryDate: String(samplePayload.MembershipExpiryDate ?? '2027-03-31'),
              TrainerName: String(samplePayload.TrainerName ?? 'Coach'),
              AppointmentDate: String(samplePayload.AppointmentDate ?? '2026-12-10'),
              AppointmentTime: String(samplePayload.AppointmentTime ?? '10:00'),
            }).renderedText;
          } catch (err) {
            previewText = `[Unrendered: ${err instanceof Error ? err.message : 'missing variables'}]`;
          }
        }
      }

      plannedPreviews.push({
        actionType: act.actionType,
        wouldExecute: condEval.matched && !wf.isPaused && (act.actionType !== 'QUEUE_MESSAGE' || elig.eligible),
        suppressedReason:
          act.actionType === 'QUEUE_MESSAGE' && !elig.eligible
            ? elig.reasonDetail || elig.reasonCode
            : wf.isPaused
              ? 'Workflow paused'
              : !condEval.matched
                ? 'Trigger conditions not met'
                : null,
        renderedPreview: previewText || null,
      });
    }

    const dryExec = await this.prisma.automationExecution.create({
      data: {
        organizationId,
        workflowId: wf.id,
        workflowVersionId: ver.id,
        triggerEvent: ver.triggerEvent,
        entityType: customer ? 'CUSTOMER' : contact ? 'CONTACT' : 'SAMPLE',
        entityId: customer?.id ?? contact?.id ?? 'dry-run',
        dedupeKey: `dry:${wf.id}:${Date.now()}:${crypto.randomBytes(3).toString('hex')}`,
        customerId: customer?.id ?? null,
        contactId: contact?.id ?? null,
        status: 'DRY_RUN',
        isDryRun: true,
        stopReason: !elig.eligible ? elig.reasonCode : null,
        completedAt: new Date(),
      },
    });
    for (let i = 0; i < plannedPreviews.length; i++) {
      await this.prisma.automationStepExecution.create({
        data: {
          organizationId,
          executionId: dryExec.id,
          stepOrder: i + 1,
          actionType: String(plannedPreviews[i].actionType),
          status: 'SIMULATED_PREVIEW',
          detailJson: JSON.stringify(plannedPreviews[i]),
        },
      });
    }

    return {
      dryRun: true,
      zeroMessagesSent: true,
      workflowCode: wf.code,
      versionNumber: ver.versionNumber,
      triggerEvent: ver.triggerEvent,
      conditionsEvaluated: condEval,
      recipientEligibility: elig,
      plannedActions: plannedPreviews,
      executionId: dryExec.id,
    };
  }

  async executeWorkflowForTrigger(
    organizationId: string,
    actorUserId: string,
    params: {
      workflowId: string;
      entityType: string;
      entityId: string;
      customerId?: string;
      contactId?: string;
      leadId?: string;
      payload?: Record<string, unknown>;
      dedupeSalt?: string;
    },
  ) {
    const wf = await this.prisma.automationWorkflow.findFirst({
      where: { id: params.workflowId, organizationId },
      include: { versions: { orderBy: { versionNumber: 'desc' }, take: 1 } },
    });
    if (!wf || !wf.versions[0]) throw new NotFoundException('Workflow not found.');
    const ver = wf.versions[0];

    const dedupeKey = crypto
      .createHash('sha256')
      .update(`${wf.id}:${ver.versionNumber}:${params.entityType}:${params.entityId}:${params.dedupeSalt || 'single'}`)
      .digest('hex');

    const already = await this.prisma.automationExecution.findUnique({
      where: { organizationId_dedupeKey: { organizationId, dedupeKey } },
    });
    if (already) {
      return {
        idempotentReplay: true,
        loopGuardBlocked: true,
        execution: already,
      };
    }

    if (wf.isPaused || !wf.isActive) {
      const skipped = await this.prisma.automationExecution.create({
        data: {
          organizationId,
          workflowId: wf.id,
          workflowVersionId: ver.id,
          triggerEvent: ver.triggerEvent,
          entityType: params.entityType,
          entityId: params.entityId,
          dedupeKey,
          customerId: params.customerId ?? null,
          contactId: params.contactId ?? null,
          leadId: params.leadId ?? null,
          status: 'SKIPPED',
          stopReason: wf.isPaused ? 'Workflow is paused.' : 'Workflow is inactive.',
          completedAt: new Date(),
        },
      });
      return { idempotentReplay: false, execution: skipped };
    }

    const condEval = this.evaluateConditions(ver.conditionsJson, params.payload ?? {});
    if (!condEval.matched) {
      const skipped = await this.prisma.automationExecution.create({
        data: {
          organizationId,
          workflowId: wf.id,
          workflowVersionId: ver.id,
          triggerEvent: ver.triggerEvent,
          entityType: params.entityType,
          entityId: params.entityId,
          dedupeKey,
          customerId: params.customerId ?? null,
          contactId: params.contactId ?? null,
          leadId: params.leadId ?? null,
          status: 'SKIPPED',
          stopReason: 'Workflow trigger conditions did not match.',
          completedAt: new Date(),
        },
      });
      return { idempotentReplay: false, execution: skipped };
    }

    const exec = await this.prisma.automationExecution.create({
      data: {
        organizationId,
        workflowId: wf.id,
        workflowVersionId: ver.id,
        triggerEvent: ver.triggerEvent,
        entityType: params.entityType,
        entityId: params.entityId,
        dedupeKey,
        customerId: params.customerId ?? null,
        contactId: params.contactId ?? null,
        leadId: params.leadId ?? null,
        status: 'COMPLETED',
        completedAt: new Date(),
      },
    });

    const actions = JSON.parse(ver.actionsJson || '[]') as Array<{
      actionType: string;
      params?: Record<string, unknown>;
    }>;

    for (let i = 0; i < actions.length; i++) {
      const act = actions[i];
      await this.prisma.automationStepExecution.create({
        data: {
          organizationId,
          executionId: exec.id,
          stepOrder: i + 1,
          actionType: act.actionType,
          status: 'SUCCEEDED',
          detailJson: JSON.stringify({
            triggerEvent: ver.triggerEvent,
            entityId: params.entityId,
            params: act.params ?? {},
          }),
        },
      });
    }

    this.gateway.publishEvent(organizationId, 'workflow:execution', {
      workflowId: wf.id,
      executionId: exec.id,
      status: exec.status,
    });

    await this.auditService.record({
      organizationId,
      actorUserId,
      action: 'COMM_WORKFLOW_EXECUTED',
      resourceType: 'AUTOMATION_EXECUTION',
      resourceId: exec.id,
      metadata: { code: wf.code, version: ver.versionNumber, triggerEvent: ver.triggerEvent },
    });

    return { idempotentReplay: false, execution: exec };
  }

  /**
   * Section 38 Communication SLA & Response Analytics (separates human response from automated drafts).
   */
  async getCommunicationAnalytics(
    organizationId: string,
    branchId?: string,
    ownerCtx?: OwnerResolvedContext,
  ) {
    const effBranch = ownerCtx
      ? resolveEffectiveBranchFilter(ownerCtx, branchId, true)
      : branchId;

    const [conversations, messages, jobs, leadsConvertedCount, igLeadsCreated, igLeadsConverted, referrals, windowEvents] =
      await Promise.all([
        this.prisma.businessConversation.findMany({
          where: {
            organizationId,
            ...(effBranch ? { OR: [{ branchId: effBranch }, { branchId: null }] } : {}),
          },
          include: {
            assignedTo: { select: { id: true, name: true } },
            channelAccount: {
              select: { id: true, displayName: true, channelType: true, providerMode: true },
            },
          },
        }),
        this.prisma.businessMessage.findMany({
          where: { organizationId, isInternalNote: false },
          select: { direction: true, state: true, isSimulated: true },
        }),
        this.prisma.outboundMessageJob.findMany({
          where: {
            organizationId,
            ...(effBranch ? { branchId: effBranch } : {}),
          },
          select: { status: true },
        }),
        this.prisma.crmLeadRecord.count({
          where: {
            organizationId,
            status: 'CONVERTED',
            originalSource: 'WHATSAPP',
            ...(effBranch ? { branchId: effBranch } : {}),
          },
        }),
        this.prisma.crmLeadRecord.count({
          where: {
            organizationId,
            originalSource: 'INSTAGRAM',
            ...(effBranch ? { branchId: effBranch } : {}),
          },
        }),
        this.prisma.crmLeadRecord.count({
          where: {
            organizationId,
            status: 'CONVERTED',
            originalSource: 'INSTAGRAM',
            ...(effBranch ? { branchId: effBranch } : {}),
          },
        }),
        this.prisma.communicationReferral.findMany({
          where: { organizationId },
          select: { sourceType: true, isAdExtended7d: true },
        }),
        this.prisma.messagingWindowEvent.findMany({
          where: { organizationId },
          select: { outcome: true },
        }),
      ]);

    const openConvs = conversations.filter((c) => c.status === 'OPEN');
    const unansweredConvs = openConvs.filter((c) => !c.firstHumanResponseAt);

    const humanResponseDelaysMs = conversations
      .filter((c) => c.firstHumanResponseAt && c.lastInboundAt && c.firstHumanResponseAt >= c.lastInboundAt)
      .map((c) => c.firstHumanResponseAt!.getTime() - c.lastInboundAt!.getTime());

    const avgFirstHumanResponseSec =
      humanResponseDelaysMs.length > 0
        ? Math.round(
            humanResponseDelaysMs.reduce((a, b) => a + b, 0) /
              humanResponseDelaysMs.length /
              1000,
          )
        : 0;

    const resolutionDelaysMs = conversations
      .filter((c) => c.resolvedAt && c.createdAt)
      .map((c) => c.resolvedAt!.getTime() - c.createdAt.getTime());
    const avgResolutionSec =
      resolutionDelaysMs.length > 0
        ? Math.round(
            resolutionDelaysMs.reduce((a, b) => a + b, 0) /
              resolutionDelaysMs.length /
              1000,
          )
        : 0;

    const outboundMsgs = messages.filter((m) => m.direction === 'OUTBOUND');
    const deliveryBreakdown = {
      queued: outboundMsgs.filter((m) => m.state === 'QUEUED' || m.state === 'PENDING_APPROVAL').length,
      providerAcceptedOrSent: outboundMsgs.filter(
        (m) => m.state === 'PROVIDER_ACCEPTED' || m.state === 'SENT',
      ).length,
      delivered: outboundMsgs.filter((m) => m.state === 'DELIVERED').length,
      read: outboundMsgs.filter((m) => m.state === 'READ').length,
      failed: outboundMsgs.filter((m) => m.state === 'FAILED').length,
      suppressed: outboundMsgs.filter((m) => m.state === 'SUPPRESSED' || m.state === 'CANCELLED').length,
      unknown: outboundMsgs.filter((m) => m.state === 'UNKNOWN').length,
    };

    const staffWorkload = new Map<string, { userId: string; name: string; openAssigned: number; resolvedAssigned: number }>();
    for (const c of conversations) {
      if (!c.assignedToUserId) continue;
      const cur = staffWorkload.get(c.assignedToUserId) ?? {
        userId: c.assignedToUserId,
        name: c.assignedTo?.name || c.assignedToUserId,
        openAssigned: 0,
        resolvedAssigned: 0,
      };
      if (c.status === 'OPEN') cur.openAssigned += 1;
      else if (c.status === 'RESOLVED') cur.resolvedAssigned += 1;
      staffWorkload.set(c.assignedToUserId, cur);
    }

    const waConvs = conversations.filter((c) => c.channelType === 'WHATSAPP_OPENWA');
    const igConvs = conversations.filter((c) => c.channelType === 'INSTAGRAM_META');

    return {
      summary: {
        totalConversations: conversations.length,
        openConversations: openConvs.length,
        unansweredConversations: unansweredConvs.length,
        avgFirstHumanResponseSec,
        avgResolutionSec,
        whatsAppLeadsConverted: leadsConvertedCount,
        instagramLeadsCreated: igLeadsCreated,
        instagramLeadsConverted: igLeadsConverted,
      },
      channelBreakdown: {
        whatsapp: {
          total: waConvs.length,
          open: waConvs.filter((c) => c.status === 'OPEN').length,
          unread: waConvs.filter((c) => c.unreadCount > 0).length,
          leadsConverted: leadsConvertedCount,
        },
        instagram: {
          total: igConvs.length,
          open: igConvs.filter((c) => c.status === 'OPEN').length,
          unread: igConvs.filter((c) => c.unreadCount > 0).length,
          leadsCreated: igLeadsCreated,
          leadsConverted: igLeadsConverted,
        },
      },
      adVsOrganic: {
        adClicks7d: referrals.filter((r) => r.isAdExtended7d || r.sourceType === 'CLICK_TO_IG_AD').length,
        organicDm: referrals.filter((r) => r.sourceType === 'ORGANIC_DM').length,
        storyReplies: referrals.filter((r) => r.sourceType === 'STORY_REPLY').length,
        storyMentions: referrals.filter((r) => r.sourceType === 'STORY_MENTION').length,
        refLinksAndIcebreakers: referrals.filter(
          (r) => r.sourceType === 'REF_LINK' || r.sourceType === 'ICEBREAKER',
        ).length,
      },
      policyWindowMetrics: {
        allowedStandard24h: windowEvents.filter((e) => e.outcome === 'ALLOWED').length,
        allowedAd7d: windowEvents.filter((e) => e.outcome === 'ALLOWED_AD_7D').length,
        allowedHumanAgent: windowEvents.filter((e) => e.outcome === 'ALLOWED_HUMAN_AGENT').length,
        blockedExpired: windowEvents.filter((e) => e.outcome === 'BLOCKED_EXPIRED').length,
        blockedAutomationHumanAgent: windowEvents.filter(
          (e) => e.outcome === 'BLOCKED_AUTOMATION_HUMAN_AGENT',
        ).length,
        blockedBulk: windowEvents.filter((e) => e.outcome === 'BLOCKED_UNSUPPORTED_BULK').length,
      },
      deliveryBreakdown,
      queueHealth: {
        pending: jobs.filter((j) => j.status === 'PENDING' || j.status === 'LEASED').length,
        completed: jobs.filter((j) => j.status === 'COMPLETED').length,
        failed: jobs.filter((j) => j.status === 'FAILED').length,
        unknownReview: jobs.filter((j) => j.status === 'UNKNOWN_REVIEW').length,
        cancelledOrSuppressed: jobs.filter((j) => j.status === 'CANCELLED' || j.status === 'SUPPRESSED').length,
      },
      staffWorkload: Array.from(staffWorkload.values()),
      disclosure:
        'Automated draft suggestions do not count as first human responses. Delivery states report verified provider evidence only.',
    };
  }
}
