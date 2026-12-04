import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CrmContactMethodKind, CrmInboundChannel, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AccountingSetupService } from '../accounting/accounting-setup.service';
import { OwnerAuditService } from '../audit/owner-audit.service';
import { allocateOperationalNumberTx, resolveEffectiveBranchFilter, toMoney } from '../finance/finance.helpers';
import { OwnerResolvedContext } from '../rbac/owner-rbac.decorator';
import { CrmAutomationService } from './crm-automation.service';
import { classifyTextAgainstRules, DeterministicRuleInput } from './crm-classifier.util';
import { CrmContactsService } from './crm-contacts.service';
import { CrmPipelinesService } from './crm-pipelines.service';
import {
  ClassifyTextDto,
  SimulateInboundEnquiryDto,
  UpsertClassificationRuleDto,
} from './crm.dto';
import { parseChannelSenderIdentity, sanitizeUntrustedText } from './crm.helpers';

@Injectable()
export class CrmCommsClassificationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly setupService: AccountingSetupService,
    private readonly auditService: OwnerAuditService,
    private readonly pipelines: CrmPipelinesService,
    private readonly contacts: CrmContactsService,
    private readonly automation: CrmAutomationService,
  ) {}

  private async loadActiveRulesTx(
    tx: Prisma.TransactionClient,
    organizationId: string,
  ): Promise<DeterministicRuleInput[]> {
    const rows = await tx.crmClassificationRule.findMany({
      where: { organizationId, isActive: true },
      orderBy: { priorityOrder: 'asc' },
    });
    return rows.map((r) => ({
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
    }));
  }

  private async buildFactualDraftReplyTx(
    tx: Prisma.TransactionClient,
    organizationId: string,
    branchName: string,
    intent: string,
    optOutSignal: boolean,
  ): Promise<string> {
    if (optOutSignal || intent === 'CANCELLATION') {
      return 'We have recorded your opt-out / stop preference immediately and paused promotional follow-ups. Let reception know if you need any billing assistance.';
    }

    if (intent === 'MEMBERSHIP_PRICING') {
      const plans = await tx.membershipPlan.findMany({
        where: { organizationId, isActive: true },
        orderBy: { pricePaise: 'asc' },
        take: 3,
      });
      if (plans.length > 0) {
        const org = await tx.organization.findUniqueOrThrow({ where: { id: organizationId } });
        const summary = plans
          .map(
            (p) =>
              `${p.name}: ${org.baseCurrency} ${toMoney(p.pricePaise, org.baseCurrency, org.currencyExponent).amountDecimal}`,
          )
          .join(' | ');
        return `Thank you for contacting ${branchName}. Active published plans: ${summary}. Would you like us to prepare a formal quotation or book a gym tour?`;
      }
      return `Thank you for contacting ${branchName}. Our team can prepare an official membership quotation tailored to your preferred duration and book a branch tour.`;
    }

    if (intent === 'TRIAL_REQUEST') {
      return `We would be glad to host your trial / tour at ${branchName}. Please share your preferred date and time slot so staff can reserve your pass.`;
    }

    if (intent === 'PERSONAL_TRAINING') {
      return `Thank you for enquiring about Personal Training at ${branchName}. We can schedule a 1-on-1 fitness consultation with an available coach — let us know your preferred timing.`;
    }

    if (intent === 'OPENING_HOURS' || intent === 'LOCATION') {
      const branch = await tx.branch.findFirst({
        where: { organizationId, name: branchName },
        select: { address: true, city: true },
      });
      return `Branch ${branchName}${branch?.address ? ` (${branch.address})` : ''}. Let us know when you would like to visit for a quick tour.`;
    }

    return `Thank you for reaching out to ${branchName}. A staff member is reviewing your enquiry and will respond shortly with verified details.`;
  }

  async classifyText(
    organizationId: string,
    actorUserId: string,
    dto: ClassifyTextDto,
  ) {
    await this.pipelines.ensureBootstrapped(organizationId);
    const rules = await this.loadActiveRulesTx(this.prisma, organizationId);
    const output = classifyTextAgainstRules(dto.text, rules);

    const saved = await this.prisma.$transaction(async (tx) => {
      if (dto.leadId) {
        const lead = await tx.crmLeadRecord.findFirst({
          where: { id: dto.leadId, organizationId },
        });
        if (!lead) throw new NotFoundException('Lead not found.');

        await tx.crmLeadRecord.update({
          where: { id: lead.id },
          data: {
            detectedIntent: output.detectedIntent,
            classificationVersion: output.classifierVersion,
            reviewRequired: output.reviewRequired,
          },
        });
      }

      return tx.crmClassificationResult.create({
        data: {
          organizationId,
          leadId: dto.leadId ?? null,
          rawText: output.normalizedInput,
          detectedIntent: output.detectedIntent,
          secondaryIntent: output.secondaryIntent,
          ruleStrengthLabel: output.ruleStrengthLabel,
          confidenceScore: output.confidenceScore,
          matchedRuleCode: output.matchedRuleCode,
          suggestedTagsJson: JSON.stringify(output.suggestedTags),
          suggestedAction: output.suggestedAction,
          suggestedStageCode: output.suggestedStageCode,
          reviewRequired: output.reviewRequired,
          classifierVersion: output.classifierVersion,
          providerKind: 'DETERMINISTIC',
        },
      });
    });

    await this.auditService.record({
      organizationId,
      actorUserId,
      action: 'CRM_TEXT_CLASSIFIED',
      resourceType: 'CRM_CLASSIFICATION',
      resourceId: saved.id,
      metadata: {
        detectedIntent: saved.detectedIntent,
        confidenceScore: saved.confidenceScore,
        reviewRequired: saved.reviewRequired,
      },
    });

    return { classification: saved, detail: output };
  }

  async listReviewQueue(organizationId: string, onlyReviewRequired = true) {
    const items = await this.prisma.crmClassificationResult.findMany({
      where: {
        organizationId,
        ...(onlyReviewRequired ? { reviewRequired: true } : {}),
      },
      include: {
        lead: {
          select: {
            id: true,
            leadNumber: true,
            fullName: true,
            displayPhone: true,
            branchId: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    return { items };
  }

  async overrideClassification(
    organizationId: string,
    actorUserId: string,
    classificationId: string,
    newIntent: string,
  ) {
    const existing = await this.prisma.crmClassificationResult.findFirst({
      where: { id: classificationId, organizationId },
    });
    if (!existing) throw new NotFoundException('Classification record not found.');

    const updated = await this.prisma.$transaction(async (tx) => {
      const row = await tx.crmClassificationResult.update({
        where: { id: existing.id },
        data: {
          detectedIntent: newIntent.trim().toUpperCase(),
          reviewRequired: false,
          reviewedByUserId: actorUserId,
          reviewedAt: new Date(),
        },
      });
      if (row.leadId) {
        await tx.crmLeadRecord.update({
          where: { id: row.leadId },
          data: {
            detectedIntent: row.detectedIntent,
            reviewRequired: false,
          },
        });
        await tx.crmActivity.create({
          data: {
            organizationId,
            leadId: row.leadId,
            kind: 'CLASSIFICATION',
            summary: `Staff overrode enquiry classification -> ${row.detectedIntent}`,
            systemSource: 'MANUAL',
            actorUserId,
          },
        });
      }
      return row;
    });

    await this.auditService.record({
      organizationId,
      actorUserId,
      action: 'CRM_CLASSIFICATION_OVERRIDDEN',
      resourceType: 'CRM_CLASSIFICATION',
      resourceId: updated.id,
      metadata: { detectedIntent: updated.detectedIntent },
    });

    return updated;
  }

  async listClassificationRules(organizationId: string) {
    await this.pipelines.ensureBootstrapped(organizationId);
    const rules = await this.prisma.crmClassificationRule.findMany({
      where: { organizationId },
      orderBy: [{ isActive: 'desc' }, { priorityOrder: 'asc' }],
    });
    return { rules };
  }

  async upsertClassificationRule(
    organizationId: string,
    actorUserId: string,
    dto: UpsertClassificationRuleDto,
  ) {
    const saved = await this.prisma.crmClassificationRule.upsert({
      where: {
        organizationId_code: { organizationId, code: dto.code.trim().toUpperCase() },
      },
      create: {
        organizationId,
        code: dto.code.trim().toUpperCase(),
        name: sanitizeUntrustedText(dto.name, 80),
        languageHint: dto.languageHint?.trim() || 'multi',
        intentCategory: dto.intentCategory.trim().toUpperCase(),
        patternsJson: JSON.stringify(dto.patterns.map((p) => p.trim().toLowerCase())),
        suggestedTagsJson: dto.suggestedTags ? JSON.stringify(dto.suggestedTags) : null,
        suggestedAction: dto.suggestedAction?.trim() || null,
        ruleStrengthPct: dto.ruleStrengthPct ?? 85,
      },
      update: {
        name: sanitizeUntrustedText(dto.name, 80),
        ...(dto.languageHint ? { languageHint: dto.languageHint.trim() } : {}),
        intentCategory: dto.intentCategory.trim().toUpperCase(),
        patternsJson: JSON.stringify(dto.patterns.map((p) => p.trim().toLowerCase())),
        ...(dto.suggestedTags !== undefined ? { suggestedTagsJson: JSON.stringify(dto.suggestedTags) } : {}),
        ...(dto.suggestedAction !== undefined ? { suggestedAction: dto.suggestedAction?.trim() || null } : {}),
        ...(dto.ruleStrengthPct !== undefined ? { ruleStrengthPct: dto.ruleStrengthPct } : {}),
        isActive: true,
      },
    });

    await this.auditService.record({
      organizationId,
      actorUserId,
      action: 'CRM_CLASSIFICATION_RULE_UPSERTED',
      resourceType: 'CRM_CLASSIFICATION_RULE',
      resourceId: saved.id,
      metadata: { code: saved.code },
    });

    return saved;
  }

  /**
   * Simulates inbound WhatsApp (OPENWA_MOCK) / Instagram (META_IG_MOCK) / WEB_FORM enquiries
   * strictly in sandbox/test mode (`isSimulated = true`) with zero external messaging sends.
   */
  async simulateInboundEvent(
    organizationId: string,
    actorUserId: string,
    dto: SimulateInboundEnquiryDto,
    ownerCtx?: OwnerResolvedContext,
  ) {
    const provider =
      dto.channel === 'WHATSAPP_MOCK'
        ? 'OPENWA_MOCK'
        : dto.channel === 'INSTAGRAM_MOCK'
          ? 'META_IG_MOCK'
          : 'WEB_FORM';

    const existingEvent = await this.prisma.crmInboundEvent.findUnique({
      where: {
        organizationId_channelAccountId_provider_providerEventId: {
          organizationId,
          channelAccountId: dto.channelAccountId.trim(),
          provider,
          providerEventId: dto.providerEventId.trim(),
        },
      },
      include: { classifications: { take: 1 } },
    });
    if (existingEvent) {
      return {
        idempotentReplay: true,
        isSimulated: true,
        event: existingEvent,
        leadId: existingEvent.createdLeadId,
        contactId: existingEvent.contactId,
        classification: existingEvent.classifications[0] ?? null,
      };
    }

    const defaultPipeline = await this.pipelines.ensureBootstrapped(organizationId);
    const { organization, legalEntity } = await this.setupService.resolveEntity(organizationId);

    const effBranchId = ownerCtx && dto.branchId
      ? resolveEffectiveBranchFilter(ownerCtx, dto.branchId, false)
      : dto.branchId;

    const cleanBody = sanitizeUntrustedText(dto.bodyText, 2000);
    if (!cleanBody) {
      throw new BadRequestException('Inbound bodyText cannot be empty.');
    }
    const cleanDisplayName = dto.senderDisplayName
      ? sanitizeUntrustedText(dto.senderDisplayName, 120)
      : null;

    const parsedIdentity = parseChannelSenderIdentity(dto.channel, dto.senderRawId);
    const eventTime = dto.eventTimestampIso ? new Date(dto.eventTimestampIso) : new Date();
    if (Number.isNaN(eventTime.getTime())) {
      throw new BadRequestException('Invalid eventTimestampIso.');
    }

    const res = await this.prisma.$transaction(async (tx) => {
      const branch = effBranchId
        ? await tx.branch.findFirst({ where: { id: effBranchId, organizationId } })
        : await tx.branch.findFirst({ where: { organizationId }, orderBy: { createdAt: 'asc' } });
      if (!branch) throw new NotFoundException('Branch not found for inbound event.');

      const methodKind: CrmContactMethodKind =
        dto.channel === 'WHATSAPP_MOCK'
          ? 'WHATSAPP_ID'
          : dto.channel === 'INSTAGRAM_MOCK'
            ? 'INSTAGRAM_HANDLE'
            : 'PHONE';

      const methodNormVal =
        parsedIdentity.senderLid?.toLowerCase() ??
        parsedIdentity.instagramHandle ??
        parsedIdentity.normalizedE164 ??
        parsedIdentity.normalizedPhone ??
        dto.senderRawId.trim().toLowerCase();

      // Lookup existing ContactMethod or single clean phone match
      const matchedMethod = await tx.crmContactMethod.findFirst({
        where: {
          organizationId,
          normalizedValue: methodNormVal,
          contact: { status: 'ACTIVE' },
        },
        include: { contact: true },
      });

      let contact = matchedMethod?.contact ?? null;
      if (!contact && parsedIdentity.normalizedPhone) {
        const phoneContacts = await tx.crmContact.findMany({
          where: {
            organizationId,
            status: 'ACTIVE',
            normalizedPhone: parsedIdentity.normalizedPhone,
          },
          take: 2,
        });
        if (phoneContacts.length === 1) {
          // Only link directly if single match and names aren't clearly conflicting household members
          const existingName = phoneContacts[0].fullName.trim().toLowerCase();
          if (
            !cleanDisplayName ||
            existingName === cleanDisplayName.toLowerCase() ||
            existingName.startsWith('con-')
          ) {
            contact = phoneContacts[0];
          }
        }
      }

      if (!contact) {
        const contactCode = await allocateOperationalNumberTx(
          tx,
          organization.id,
          legalEntity.id,
          'CRM_CONTACT',
          'CON',
        );
        contact = await tx.crmContact.create({
          data: {
            organizationId,
            branchId: branch.id,
            contactCode,
            fullName:
              cleanDisplayName ||
              parsedIdentity.normalizedE164 ||
              (parsedIdentity.instagramHandle ? `@${parsedIdentity.instagramHandle}` : null) ||
              parsedIdentity.senderLid ||
              contactCode,
            displayPhone: parsedIdentity.normalizedE164,
            normalizedPhone: parsedIdentity.normalizedPhone,
            normalizedE164: parsedIdentity.normalizedE164,
            preferredChannel: parsedIdentity.preferredChannel,
            sourceChannelOrigin:
              dto.channel === 'WHATSAPP_MOCK'
                ? 'WHATSAPP'
                : dto.channel === 'INSTAGRAM_MOCK'
                  ? 'INSTAGRAM'
                  : 'WEBSITE',
            createdByUserId: actorUserId,
          },
        });
      }

      const methodAdds: Array<{
        kind: CrmContactMethodKind;
        rawValue: string;
        normalizedValue: string;
        isPrimary?: boolean;
      }> = [
        {
          kind: methodKind,
          rawValue: dto.senderRawId.trim(),
          normalizedValue: methodNormVal,
          isPrimary: true,
        },
      ];
      if (parsedIdentity.normalizedPhone && parsedIdentity.normalizedE164) {
        methodAdds.push({
          kind: 'PHONE',
          rawValue: parsedIdentity.normalizedE164,
          normalizedValue: parsedIdentity.normalizedE164,
          isPrimary: true,
        });
      }
      await this.contacts.upsertContactMethodsTx(tx, organizationId, contact.id, methodAdds);

      const rules = await this.loadActiveRulesTx(tx, organizationId);
      const cls = classifyTextAgainstRules(cleanBody, rules);

      // Respect opt-out immediately!
      await tx.crmCommunicationConsent.upsert({
        where: { organizationId_contactId: { organizationId, contactId: contact.id } },
        create: {
          organizationId,
          contactId: contact.id,
          customerId: contact.customerId,
          operationalOptIn: true,
          promotionalOptIn: false,
          preferredChannel: parsedIdentity.preferredChannel,
          globalOptOut: cls.optOutSignal,
          consentSource: cls.optOutSignal ? 'INBOUND_OPT_OUT' : 'INBOUND_ENQUIRY',
          consentedAt: cls.optOutSignal ? null : eventTime,
          revokedAt: cls.optOutSignal ? eventTime : null,
          updatedByUserId: actorUserId,
        },
        update: {
          ...(cls.optOutSignal
            ? {
                globalOptOut: true,
                promotionalOptIn: false,
                membershipRemindersOptIn: false,
                trialFollowUpOptIn: false,
                revokedAt: eventTime,
                consentSource: 'INBOUND_OPT_OUT',
              }
            : {}),
          updatedByUserId: actorUserId,
        },
      });

      const conversation = await tx.crmConversationReference.upsert({
        where: {
          organizationId_channel_externalAccountId_externalThreadId: {
            organizationId,
            channel: dto.channel,
            externalAccountId: dto.channelAccountId.trim(),
            externalThreadId: dto.senderRawId.trim(),
          },
        },
        create: {
          organizationId,
          branchId: branch.id,
          channel: dto.channel,
          externalAccountId: dto.channelAccountId.trim(),
          externalThreadId: dto.senderRawId.trim(),
          contactId: contact.id,
          lastMessageAt: eventTime,
          isSimulated: true,
        },
        update: {
          contactId: contact.id,
          lastMessageAt: eventTime,
        },
      });

      let lead = await tx.crmLeadRecord.findFirst({
        where: {
          organizationId,
          contactId: contact.id,
          branchId: branch.id,
          status: { in: ['OPEN', 'QUALIFIED'] },
        },
        orderBy: { createdAt: 'desc' },
      });

      const firstStage =
        defaultPipeline.stages.find((s) => s.code === 'NEW_LEAD') ?? defaultPipeline.stages[0];

      if (!lead) {
        const leadNumber = await allocateOperationalNumberTx(
          tx,
          organization.id,
          legalEntity.id,
          'CRM_LEAD',
          'LD',
        );
        lead = await tx.crmLeadRecord.create({
          data: {
            organizationId,
            branchId: branch.id,
            contactId: contact.id,
            customerId: contact.customerId,
            pipelineId: defaultPipeline.id,
            currentStageId: firstStage.id,
            leadNumber,
            fullName: cleanDisplayName || contact.fullName,
            displayPhone: parsedIdentity.normalizedE164 ?? contact.displayPhone,
            normalizedPhone: parsedIdentity.normalizedPhone ?? contact.normalizedPhone,
            normalizedE164: parsedIdentity.normalizedE164 ?? contact.normalizedE164,
            preferredChannel: parsedIdentity.preferredChannel,
            originalSource:
              dto.channel === 'WHATSAPP_MOCK'
                ? 'WHATSAPP'
                : dto.channel === 'INSTAGRAM_MOCK'
                  ? 'INSTAGRAM'
                  : 'WEBSITE',
            latestSource:
              dto.channel === 'WHATSAPP_MOCK'
                ? 'WHATSAPP'
                : dto.channel === 'INSTAGRAM_MOCK'
                  ? 'INSTAGRAM'
                  : 'WEBSITE',
            sourceReference: dto.senderRawId.trim(),
            enquiryAt: eventTime,
            membershipInterest: sanitizeUntrustedText(cleanBody, 150),
            ptInterest: cls.detectedIntent === 'PERSONAL_TRAINING',
            nextFollowUpAt: new Date(eventTime.getTime() + 30 * 60000),
            reviewRequired: cls.reviewRequired,
            detectedIntent: cls.detectedIntent,
            classificationVersion: cls.classifierVersion,
            createdByUserId: actorUserId,
          },
        });
      } else {
        lead = await tx.crmLeadRecord.update({
          where: { id: lead.id },
          data: {
            detectedIntent: cls.detectedIntent,
            classificationVersion: cls.classifierVersion,
            reviewRequired: cls.reviewRequired || lead.reviewRequired,
            lastContactAt: eventTime,
            version: { increment: 1 },
          },
        });
      }

      if (cls.suggestedTags.length > 0) {
        const tags = await tx.crmTag.findMany({
          where: { organizationId, code: { in: cls.suggestedTags }, isArchived: false },
        });
        for (const tg of tags) {
          await tx.crmEntityTag.upsert({
            where: {
              tagId_entityType_entityId: { tagId: tg.id, entityType: 'LEAD', entityId: lead.id },
            },
            create: { organizationId, tagId: tg.id, entityType: 'LEAD', entityId: lead.id },
            update: {},
          });
        }
      }

      const inboundEvent = await tx.crmInboundEvent.create({
        data: {
          organizationId,
          branchId: branch.id,
          channel: dto.channel,
          provider,
          channelAccountId: dto.channelAccountId.trim(),
          providerEventId: dto.providerEventId.trim(),
          providerMessageId: dto.providerMessageId?.trim() || null,
          senderRawId: dto.senderRawId.trim(),
          senderNormalizedPhone: parsedIdentity.normalizedPhone,
          senderLid: parsedIdentity.senderLid,
          senderDisplayName: cleanDisplayName,
          messageType: dto.messageType?.trim() || 'text',
          bodyText: cleanBody,
          eventTimestamp: eventTime,
          isSimulated: true,
          processingStatus: 'PROCESSED_MOCK',
          contactId: contact.id,
          customerId: contact.customerId,
          createdLeadId: lead.id,
        },
      });

      const savedClassification = await tx.crmClassificationResult.create({
        data: {
          organizationId,
          leadId: lead.id,
          inboundEventId: inboundEvent.id,
          rawText: cleanBody,
          detectedIntent: cls.detectedIntent,
          secondaryIntent: cls.secondaryIntent,
          ruleStrengthLabel: cls.ruleStrengthLabel,
          confidenceScore: cls.confidenceScore,
          matchedRuleCode: cls.matchedRuleCode,
          suggestedTagsJson: JSON.stringify(cls.suggestedTags),
          suggestedAction: cls.suggestedAction,
          suggestedStageCode: cls.suggestedStageCode,
          reviewRequired: cls.reviewRequired,
          classifierVersion: cls.classifierVersion,
          providerKind: 'DETERMINISTIC',
        },
      });

      const draftBody = await this.buildFactualDraftReplyTx(
        tx,
        organizationId,
        branch.name,
        cls.detectedIntent,
        cls.optOutSignal,
      );

      const draft = await tx.crmMessageDraft.create({
        data: {
          organizationId,
          conversationId: conversation.id,
          leadId: lead.id,
          channel: dto.channel,
          draftBody,
          source: 'RULE_SUGGESTION',
          status: 'DRAFT',
          createdByUserId: actorUserId,
        },
      });

      await tx.crmActivity.create({
        data: {
          organizationId,
          contactId: contact.id,
          leadId: lead.id,
          kind: 'ENQUIRY_INBOUND',
          summary: `[SIMULATED ${dto.channel}] ${cleanBody.slice(0, 110)}`,
          detail: `Intent: ${cls.detectedIntent} (${cls.confidenceScore}%, ${cls.ruleStrengthLabel})`,
          systemSource: dto.channel,
          isVerifiedIntegration: false,
          referenceType: 'CRM_INBOUND_EVENT',
          referenceId: inboundEvent.id,
          actorUserId,
          occurredAt: eventTime,
        },
      });

      await this.automation.fireTriggerTx(tx, {
        organizationId,
        branchId: branch.id,
        triggerEvent: 'INBOUND_ENQUIRY_SIMULATED',
        entityType: 'LEAD',
        entityId: lead.id,
        leadId: lead.id,
        contactId: contact.id,
        payload: {
          channel: dto.channel,
          detectedIntent: cls.detectedIntent,
          optOutSignal: cls.optOutSignal,
        },
        actorUserId,
        dedupeSalt: inboundEvent.id,
      });

      return { inboundEvent, lead, contact, savedClassification, draft };
    });

    await this.auditService.record({
      organizationId,
      branchId: res.inboundEvent.branchId,
      actorUserId,
      action: 'CRM_INBOUND_SIMULATED',
      resourceType: 'CRM_INBOUND_EVENT',
      resourceId: res.inboundEvent.id,
      metadata: {
        channel: dto.channel,
        leadId: res.lead.id,
        detectedIntent: res.savedClassification.detectedIntent,
        isSimulated: true,
      },
    });

    return {
      idempotentReplay: false,
      isSimulated: true,
      liveSendingDisabledNote:
        'Mock simulation only. ENABLE_OPENWA_LIVE and ENABLE_INSTAGRAM_LIVE remain disabled.',
      event: res.inboundEvent,
      leadId: res.lead.id,
      leadNumber: res.lead.leadNumber,
      contactId: res.contact.id,
      classification: res.savedClassification,
      suggestedDraft: res.draft,
    };
  }

  async listInboundEventsAndDrafts(
    organizationId: string,
    query: { branchId?: string; leadId?: string },
    ownerCtx?: OwnerResolvedContext,
  ) {
    const effBranch = ownerCtx
      ? resolveEffectiveBranchFilter(ownerCtx, query.branchId, true)
      : query.branchId;

    const [events, drafts] = await Promise.all([
      this.prisma.crmInboundEvent.findMany({
        where: {
          organizationId,
          ...(effBranch ? { branchId: effBranch } : {}),
          ...(query.leadId ? { createdLeadId: query.leadId } : {}),
        },
        include: {
          branch: { select: { id: true, code: true, name: true } },
          contact: { select: { id: true, contactCode: true, fullName: true } },
          classifications: { take: 1 },
        },
        orderBy: { receivedAt: 'desc' },
        take: 100,
      }),
      this.prisma.crmMessageDraft.findMany({
        where: {
          organizationId,
          ...(query.leadId ? { leadId: query.leadId } : {}),
        },
        include: {
          lead: { select: { id: true, leadNumber: true, fullName: true } },
        },
        orderBy: { createdAt: 'desc' },
        take: 100,
      }),
    ]);

    return {
      liveOpenWaEnabled: false,
      liveInstagramEnabled: false,
      events,
      drafts,
    };
  }

  async updateDraftStatus(
    organizationId: string,
    actorUserId: string,
    draftId: string,
    status: 'APPROVED_FOR_PHASE6' | 'DISCARDED',
    draftBody?: string,
  ) {
    const existing = await this.prisma.crmMessageDraft.findFirst({
      where: { id: draftId, organizationId },
    });
    if (!existing) throw new NotFoundException('Message draft not found.');
    if (existing.status === 'DISCARDED') {
      throw new ConflictException('Discarded draft cannot be updated.');
    }

    const updated = await this.prisma.crmMessageDraft.update({
      where: { id: existing.id },
      data: {
        status,
        ...(draftBody !== undefined ? { draftBody: sanitizeUntrustedText(draftBody, 2000) } : {}),
      },
    });

    await this.auditService.record({
      organizationId,
      actorUserId,
      action: 'CRM_MESSAGE_DRAFT_UPDATED',
      resourceType: 'CRM_MESSAGE_DRAFT',
      resourceId: updated.id,
      metadata: { status: updated.status },
    });

    return updated;
  }
}
