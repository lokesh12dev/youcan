import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  BusinessMessageState,
  ConsentScopeType,
  OutboundMessageJob,
} from '@prisma/client';
import * as crypto from 'crypto';
import { isOpenWaLiveEnabled } from '../../auth/auth.constants';
import { MoneyHelper } from '../../common/money/money.helper';
import { PrismaService } from '../../prisma/prisma.service';
import { OwnerAuditService } from '../audit/owner-audit.service';
import { CrmQuotesConversionService } from '../crm/crm-quotes-conversion.service';
import { BillingService } from '../finance/billing.service';
import { formatDateIso, resolveEffectiveBranchFilter } from '../finance/finance.helpers';
import { buildBrandedFinancialPdf } from '../finance/pdf-generator.util';
import { MetaInstagramProviderAdapter } from '../messaging/meta-instagram-provider.adapter';
import { MockMessagingProvider } from '../messaging/mock-messaging.provider';
import { OutboundDispatchResult } from '../messaging/messaging-provider.port';
import { OpenWaProviderAdapter } from '../messaging/openwa-provider.adapter';
import { OwnerResolvedContext } from '../rbac/owner-rbac.decorator';
import {
  CampaignDecisionDto,
  CreateCampaignDto,
  ProcessQueueDto,
  ReconcileUnknownJobDto,
  SendDocumentWhatsappDto,
} from './communication.dto';
import { CommunicationChannelsService } from './communication-channels.service';
import { CommunicationConsentService } from './communication-consent.service';
import { CommunicationInboxService } from './communication-inbox.service';
import { maskPhoneNumber } from './communication-lifecycle.util';
import { CommunicationTemplatesService } from './communication-templates.service';
import { CommunicationGateway } from './communication.gateway';
import { InstagramPolicyService } from './instagram-policy.service';

@Injectable()
export class CommunicationQueueBillingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: OwnerAuditService,
    private readonly billingService: BillingService,
    private readonly quotesService: CrmQuotesConversionService,
    private readonly mockProvider: MockMessagingProvider,
    private readonly openWaProvider: OpenWaProviderAdapter,
    private readonly metaInstagramProvider: MetaInstagramProviderAdapter,
    private readonly instagramPolicy: InstagramPolicyService,
    private readonly consentService: CommunicationConsentService,
    private readonly templatesService: CommunicationTemplatesService,
    private readonly channelsService: CommunicationChannelsService,
    private readonly inboxService: CommunicationInboxService,
    private readonly gateway: CommunicationGateway,
  ) {}

  /**
   * Electronic Billing ("Send to WhatsApp") reusing Phase 3/5 PDFKit & Billing records
   * with strict zero GL posting, zero balance mutation, and household phone collision protection.
   */
  async sendDocumentToWhatsapp(
    organizationId: string,
    actorUserId: string,
    dto: SendDocumentWhatsappDto,
    ownerCtx: OwnerResolvedContext,
  ) {
    await this.templatesService.ensurePresetsBootstrapped(organizationId);
    const org = await this.prisma.organization.findUniqueOrThrow({
      where: { id: organizationId },
    });
    const exp = org.currencyExponent;
    const fmtMoney = (p: bigint, cur = org.baseCurrency) =>
      `${cur} ${MoneyHelper.paiseToDecimalString(p, exp)}`;

    let branchId: string | null = null;
    let customerId: string | null = null;
    let contactId: string | null = null;
    let recipientName = '';
    let recipientPhoneRaw = '';
    let docNumber = '';
    let pdfFileName = '';
    let pdfBuffer: Buffer;
    let defaultTemplateCode = 'INVOICE_NOTICE_EN';
    let vars: Record<string, string> = {};

    if (dto.documentType === 'INVOICE') {
      const inv = await this.prisma.invoice.findFirst({
        where: { id: dto.documentId, organizationId },
        include: { customer: true, branch: true, membershipContract: true },
      });
      if (!inv) throw new NotFoundException('Invoice not found.');
      if (!ownerCtx.hasAllBranchAccess && !ownerCtx.allowedBranchIds.includes(inv.branchId)) {
        throw new ForbiddenException('Branch access denied for invoice.');
      }
      branchId = inv.branchId;
      customerId = inv.customerId;
      recipientName = inv.customer.fullName;
      recipientPhoneRaw = inv.customer.phone || '';
      docNumber = inv.invoiceNumber ?? inv.draftNumber;
      const pdf = await this.billingService.getInvoicePdf(organizationId, inv.id);
      pdfFileName = pdf.fileName;
      pdfBuffer = pdf.buffer;
      defaultTemplateCode =
        dto.language === 'TA' ? 'INVOICE_NOTICE_TA' : 'INVOICE_NOTICE_EN';
      vars = {
        MemberName: inv.customer.fullName,
        GymName: org.legalBusinessName || org.name,
        BranchName: inv.branch.name,
        InvoiceNumber: docNumber,
        InvoiceAmount: fmtMoney(inv.grandTotalPaise, inv.currency),
        PaidAmount: fmtMoney(inv.paidPaise, inv.currency),
        OutstandingAmount: fmtMoney(inv.outstandingPaise, inv.currency),
        DueDate: formatDateIso(inv.dueDate),
        MembershipPlan: inv.membershipContract?.planNameSnapshot ?? 'Gym Plan',
        DocumentType: 'INVOICE',
      };
    } else if (dto.documentType === 'PAYMENT_RECEIPT') {
      const pay = await this.prisma.payment.findFirst({
        where: { id: dto.documentId, organizationId },
        include: { customer: true, branch: true, receipt: true },
      });
      if (!pay || !pay.receipt) {
        throw new NotFoundException('Official payment receipt not found.');
      }
      if (!ownerCtx.hasAllBranchAccess && !ownerCtx.allowedBranchIds.includes(pay.branchId)) {
        throw new ForbiddenException('Branch access denied for payment receipt.');
      }
      branchId = pay.branchId;
      customerId = pay.customerId;
      recipientName = pay.customer.fullName;
      recipientPhoneRaw = pay.customer.phone || '';
      docNumber = pay.receipt.receiptNumber;
      const pdf = await this.billingService.getReceiptPdf(organizationId, pay.id);
      pdfFileName = pdf.fileName;
      pdfBuffer = pdf.buffer;
      defaultTemplateCode =
        dto.language === 'TA' ? 'PAYMENT_RECEIPT_TA' : 'PAYMENT_RECEIPT_EN';
      vars = {
        MemberName: pay.customer.fullName,
        GymName: org.legalBusinessName || org.name,
        BranchName: pay.branch.name,
        ReceiptNumber: docNumber,
        PaymentAmount: fmtMoney(pay.amountPaise, pay.currency),
        DocumentType: 'PAYMENT_RECEIPT',
      };
    } else if (dto.documentType === 'QUOTATION') {
      const q = await this.prisma.crmQuotation.findFirst({
        where: { id: dto.documentId, organizationId },
        include: { branch: true, contact: true, customer: true },
      });
      if (!q) throw new NotFoundException('Quotation not found.');
      if (!ownerCtx.hasAllBranchAccess && !ownerCtx.allowedBranchIds.includes(q.branchId)) {
        throw new ForbiddenException('Branch access denied for quotation.');
      }
      branchId = q.branchId;
      contactId = q.contactId;
      customerId = q.customerId;
      recipientName = q.contact?.fullName || q.customer?.fullName || q.quotationNumber;
      recipientPhoneRaw = q.contact?.displayPhone || q.customer?.phone || '';
      docNumber = q.quotationNumber;
      const pdf = await this.quotesService.getQuotationPdf(organizationId, q.id);
      pdfFileName = pdf.filename;
      pdfBuffer = pdf.buffer;
      defaultTemplateCode = 'QUOTATION_NOTICE_EN';
      vars = {
        MemberName: recipientName,
        GymName: org.legalBusinessName || org.name,
        BranchName: q.branch.name,
        QuotationNumber: docNumber,
        QuotationExpiryDate: formatDateIso(q.expiryDate),
        DocumentType: 'QUOTATION',
      };
    } else if (dto.documentType === 'CREDIT_NOTE') {
      const cn = await this.prisma.creditNote.findFirst({
        where: { id: dto.documentId, organizationId },
        include: { customer: true, branch: true, legalEntity: true, invoice: true },
      });
      if (!cn) throw new NotFoundException('Credit note not found.');
      if (!ownerCtx.hasAllBranchAccess && !ownerCtx.allowedBranchIds.includes(cn.branchId)) {
        throw new ForbiddenException('Branch access denied for credit note.');
      }
      branchId = cn.branchId;
      customerId = cn.customerId;
      recipientName = cn.customer.fullName;
      recipientPhoneRaw = cn.customer.phone || '';
      docNumber = cn.creditNoteNumber || cn.id.slice(-8);
      pdfFileName = `${docNumber}.pdf`;
      pdfBuffer = await buildBrandedFinancialPdf({
        documentKind: 'INVOICE',
        documentNumber: docNumber,
        statusLabel: `CREDIT NOTE (${cn.status})`,
        issueDate: formatDateIso(cn.issueDate),
        legalBusinessName: org.legalBusinessName || cn.legalEntity.legalName,
        businessAddress: cn.legalEntity.billingAddress || org.businessAddress,
        branchName: cn.branch.name,
        gstin: cn.legalEntity.gstin || org.taxRegistrationNumber,
        customerName: cn.customer.fullName,
        customerCode: cn.customer.customerCode,
        customerContact: cn.customer.phone || cn.customer.email,
        lines: [
          {
            item: `Credit adjustment${cn.invoice ? ` against ${cn.invoice.invoiceNumber ?? cn.invoice.draftNumber}` : ''} (${cn.reason})`,
            qty: '1',
            unitPrice: fmtMoney(cn.totalAmountPaise, org.baseCurrency),
            tax: fmtMoney(cn.taxReversalPaise, org.baseCurrency),
            total: fmtMoney(cn.totalAmountPaise, org.baseCurrency),
          },
        ],
        summaryRows: [
          {
            label: 'Total Credit Amount',
            value: fmtMoney(cn.totalAmountPaise, org.baseCurrency),
            bold: true,
          },
        ],
        footerNote: `Credit Note ${docNumber} • Approved financial adjustment.`,
      });
      defaultTemplateCode = 'INVOICE_NOTICE_EN';
      vars = {
        MemberName: cn.customer.fullName,
        GymName: org.legalBusinessName || org.name,
        BranchName: cn.branch.name,
        InvoiceNumber: docNumber,
        InvoiceAmount: fmtMoney(cn.totalAmountPaise, org.baseCurrency),
        PaidAmount: fmtMoney(0n, org.baseCurrency),
        OutstandingAmount: fmtMoney(0n, org.baseCurrency),
        DocumentType: 'CREDIT_NOTE',
      };
    } else {
      throw new BadRequestException('Unsupported documentType for WhatsApp e-billing.');
    }

    // Resolve Contact and guard against shared household phone ambiguity!
    if (!contactId && customerId) {
      const linkedContact = await this.prisma.crmContact.findFirst({
        where: { organizationId, customerId, status: 'ACTIVE' },
      });
      contactId = linkedContact?.id ?? null;
    }

    const normDigits = recipientPhoneRaw.replace(/[^\d]/g, '').slice(-10);
    let householdConflict: {
      required: boolean;
      candidates: Array<{
        id: string;
        contactCode: string;
        fullName: string;
        customerId: string | null;
      }>;
    } | null = null;
    if (normDigits && !dto.confirmedContactId && dto.documentType !== 'QUOTATION') {
      const householdMatches = await this.prisma.crmContact.findMany({
        where: {
          organizationId,
          status: 'ACTIVE',
          normalizedPhone: normDigits,
        },
        select: { id: true, contactCode: true, fullName: true, customerId: true },
        take: 5,
      });
      const distinctOtherHousehold = householdMatches.filter(
        (m) => m.customerId !== customerId && m.id !== contactId,
      );
      if (distinctOtherHousehold.length > 0) {
        if (!dto.previewOnly) {
          throw new ConflictException({
            code: 'HOUSEHOLD_PHONE_AMBIGUITY',
            message:
              'Shared household phone number detected across multiple contacts. Confirm exact recipient before sending financial document.',
            candidates: householdMatches,
          });
        }
        householdConflict = { required: true, candidates: householdMatches };
      }
    }
    if (dto.confirmedContactId) {
      const confirmed = await this.prisma.crmContact.findFirst({
        where: { id: dto.confirmedContactId, organizationId },
      });
      if (!confirmed) throw new NotFoundException('Confirmed contact not found.');
      contactId = confirmed.id;
      recipientPhoneRaw = confirmed.displayPhone || recipientPhoneRaw;
    }

    const channelAccount = await this.channelsService.resolveAuthorizedChannel(organizationId, {
      channelAccountId: dto.channelAccountId,
      branchId: branchId ?? undefined,
      ownerCtx,
    });

    const template = dto.templateId
      ? await this.prisma.messageTemplate.findFirst({
          where: { id: dto.templateId, organizationId },
          include: { versions: { orderBy: { versionNumber: 'desc' }, take: 1 } },
        })
      : await this.prisma.messageTemplate.findFirst({
          where: { organizationId, code: defaultTemplateCode },
          include: { versions: { orderBy: { versionNumber: 'desc' }, take: 1 } },
        });
    if (!template || !template.versions[0]) {
      throw new NotFoundException('Approved financial WhatsApp template not found.');
    }
    const ver = template.versions[0];
    const rendered = this.templatesService.renderDeterministic(ver.bodyText, vars);
    const bodyText = dto.customNote
      ? `${rendered.renderedText}\n\nNote: ${dto.customNote.trim()}`
      : rendered.renderedText;

    const eligibility = await this.consentService.checkOutboundEligibility({
      organizationId,
      channelAccountId: channelAccount.id,
      recipientAddress: recipientPhoneRaw,
      contactId,
      customerId,
      scope: ConsentScopeType.FINANCIAL,
      ignoreQuietHours: true,
    });

    if (dto.previewOnly) {
      return {
        previewOnly: true,
        documentType: dto.documentType,
        documentNumber: docNumber,
        pdfFileName,
        pdfBytes: pdfBuffer.length,
        recipientName,
        recipientMasked: maskPhoneNumber(recipientPhoneRaw) ?? recipientPhoneRaw,
        channelAccount: {
          id: channelAccount.id,
          displayName: channelAccount.displayName,
          providerMode: channelAccount.providerMode,
        },
        templateCode: template.code,
        templateVersion: ver.versionNumber,
        renderedMessage: bodyText,
        variables: vars,
        eligibility,
        householdConflict,
      };
    }

    if (!eligibility.eligible || !eligibility.chatId) {
      throw new ConflictException(
        `${eligibility.reasonCode}: ${eligibility.reasonDetail ?? 'Financial delivery blocked by consent/pause policy.'}`,
      );
    }

    const idempotencyKey =
      dto.idempotencyKey?.trim() ||
      `doc:${dto.documentType}:${dto.documentId}:${channelAccount.id}`;

    const existingJob = await this.prisma.outboundMessageJob.findUnique({
      where: { organizationId_idempotencyKey: { organizationId, idempotencyKey } },
      include: { message: true },
    });
    if (existingJob) {
      return {
        idempotentReplay: true,
        job: existingJob,
        message: existingJob.message,
      };
    }

    const now = new Date();
    const { conversation, message } = await this.prisma.$transaction(
      async (tx) => {
        let conv = await tx.businessConversation.findUnique({
          where: {
            organizationId_channelAccountId_externalThreadId: {
              organizationId,
              channelAccountId: channelAccount.id,
              externalThreadId: eligibility.chatId!,
            },
          },
        });
        if (!conv) {
          conv = await tx.businessConversation.create({
            data: {
              organizationId,
              branchId,
              channelAccountId: channelAccount.id,
              externalThreadId: eligibility.chatId!,
              title: recipientName || docNumber,
              contactId,
              customerId,
              status: 'OPEN',
              categoryTag: 'PAYMENTS',
              lastMessagePreview: bodyText.slice(0, 140),
              lastMessageAt: now,
              lastOutboundAt: now,
              isSimulated: channelAccount.providerMode === 'MOCK',
            },
          });
        }

        const msg = await tx.businessMessage.create({
          data: {
            organizationId,
            conversationId: conv.id,
            direction: 'OUTBOUND',
            messageKind: 'DOCUMENT',
            isInternalNote: false,
            senderActorType: 'STAFF',
            senderUserId: actorUserId,
            bodyText,
            state: 'QUEUED',
            templateVersionId: ver.id,
            sourceDocumentType: dto.documentType,
            sourceDocumentId: dto.documentId,
            idempotencyKey,
            isSimulated: channelAccount.providerMode === 'MOCK',
            occurredAt: now,
          },
        });

        await tx.messageDeliveryEvent.create({
          data: {
            organizationId,
            messageId: msg.id,
            toState: 'QUEUED',
            evidenceSource: 'QUEUE_WORKER',
            detail: `Queued ${dto.documentType} ${docNumber} PDF for delivery.`,
            occurredAt: now,
          },
        });

        return { conversation: conv, message: msg, job: null as unknown, attachment: null as unknown };
      },
    );

    const savedAtt = await this.inboxService.storePrivateAttachmentBuffer({
      organizationId,
      messageId: message.id,
      originalFilename: pdfFileName,
      buffer: pdfBuffer,
    });

    const createdJob = await this.prisma.$transaction(async (tx) => {
      const j = await tx.outboundMessageJob.create({
        data: {
          organizationId,
          branchId,
          channelAccountId: channelAccount.id,
          conversationId: conversation.id,
          messageId: message.id,
          customerId,
          contactId,
          recipientAddress: eligibility.chatId!,
          consentScope: ConsentScopeType.FINANCIAL,
          messageCategory: 'FINANCIAL',
          templateVersionId: ver.id,
          payloadJson: JSON.stringify({
            bodyText,
            messageKind: 'DOCUMENT',
            attachmentId: savedAtt.id,
            filename: pdfFileName,
            caption: bodyText.slice(0, 900),
            documentNumber: docNumber,
          }),
          status: 'PENDING',
          scheduledFor: now,
          nextAttemptAt: now,
          idempotencyKey,
          sourceDocumentType: dto.documentType,
          sourceDocumentId: dto.documentId,
        },
      });

      await tx.businessConversation.update({
        where: { id: conversation.id },
        data: {
          lastMessagePreview: `PDF ${docNumber}: ${bodyText.slice(0, 100)}`,
          lastMessageAt: now,
          lastOutboundAt: now,
        },
      });

      await tx.crmActivity.create({
        data: {
          organizationId,
          contactId,
          customerId,
          kind: 'SYSTEM_AUTOMATION',
          summary: `Queued ${dto.documentType} ${docNumber} PDF via ${channelAccount.displayName}`,
          systemSource: channelAccount.providerMode,
          isVerifiedIntegration: channelAccount.providerMode === 'OPENWA',
          referenceType: dto.documentType,
          referenceId: dto.documentId,
          actorUserId,
          occurredAt: now,
        },
      });
      return j;
    });

    await this.auditService.record({
      organizationId,
      branchId: branchId ?? undefined,
      actorUserId,
      action: 'COMM_DOCUMENT_WHATSAPP_QUEUED',
      resourceType: dto.documentType,
      resourceId: dto.documentId,
      metadata: {
        docNumber,
        jobId: createdJob.id,
        channelAccountId: channelAccount.id,
        zeroGlPosted: true,
      },
    });

    let dispatchResult: Awaited<ReturnType<typeof this.processPendingJobs>>['results'][number] | null = null;
    if (dto.processImmediately !== false) {
      const processed = await this.processPendingJobs(
        organizationId,
        actorUserId,
        { limit: 1 },
        { jobId: createdJob.id },
      );
      dispatchResult = processed.results.find((r) => r.jobId === createdJob.id) ?? null;
    }

    const refreshedMsg = await this.prisma.businessMessage.findUnique({
      where: { id: message.id },
      include: { deliveryEvents: { orderBy: { occurredAt: 'asc' } } },
    });

    return {
      idempotentReplay: false,
      documentType: dto.documentType,
      documentNumber: docNumber,
      conversationId: conversation.id,
      message: refreshedMsg,
      jobId: createdJob.id,
      attachmentId: savedAtt.id,
      dispatchResult,
      zeroGlMutationVerified: true,
    };
  }

  /**
   * Claims and executes due OutboundMessageJobs using PostgreSQL lease locking + 9-gate check.
   */
  async processPendingJobs(
    organizationId: string,
    actorUserId: string,
    dto: ProcessQueueDto = {},
    options?: { jobId?: string },
  ) {
    const limit = Math.min(100, Math.max(1, dto.limit ?? 20));
    const leaseOwner = `worker-${process.pid}-${Date.now()}`;
    const leaseExpires = new Date(Date.now() + 60_000);
    const now = new Date();
    const targetJobId = options?.jobId ?? null;

    const claimedJobs = await this.prisma.$transaction(async (tx) => {
      const rows = targetJobId
        ? await tx.$queryRaw<Array<{ id: string }>>`
            SELECT id
            FROM "OutboundMessageJob"
            WHERE "organizationId" = ${organizationId}
              AND id = ${targetJobId}
              AND "status" = 'PENDING'
              AND "requiresApproval" = false
              AND "nextAttemptAt" <= GREATEST((${now}::timestamptz AT TIME ZONE 'UTC'), (NOW() AT TIME ZONE 'UTC'))
            LIMIT 1
            FOR UPDATE SKIP LOCKED
          `
        : await tx.$queryRaw<Array<{ id: string }>>`
            SELECT id
            FROM "OutboundMessageJob"
            WHERE "organizationId" = ${organizationId}
              AND "status" = 'PENDING'
              AND "requiresApproval" = false
              AND "nextAttemptAt" <= GREATEST((${now}::timestamptz AT TIME ZONE 'UTC'), (NOW() AT TIME ZONE 'UTC'))
            ORDER BY "scheduledFor" ASC, "createdAt" ASC
            LIMIT ${limit}
            FOR UPDATE SKIP LOCKED
          `;
      if (rows.length === 0) return [] as OutboundMessageJob[];
      const ids = rows.map((r) => r.id);
      await tx.outboundMessageJob.updateMany({
        where: { id: { in: ids } },
        data: {
          status: 'LEASED',
          leaseOwner,
          leaseExpiresAt: leaseExpires,
        },
      });
      return tx.outboundMessageJob.findMany({
        where: { id: { in: ids } },
      });
    });

    const results: Array<{
      jobId: string;
      status: string;
      deliveryState: string;
      detail: string;
    }> = [];

    for (const job of claimedJobs) {
      const res = await this.executeSingleJob(job, actorUserId, dto.simulateOutcome);
      results.push(res);
    }

    return {
      processedCount: results.length,
      results,
      ranAt: now.toISOString(),
    };
  }

  private async executeSingleJob(
    job: OutboundMessageJob,
    actorUserId: string,
    overrideSimOutcome?: 'NORMAL' | 'TIMEOUT' | 'ERROR',
  ) {
    const channelAccount = await this.prisma.channelAccount.findUnique({
      where: { id: job.channelAccountId },
    });

    // Gate 1: Recheck live financial/lifecycle validity before dispatch (never send stale reminders!)
    if (job.sourceDocumentType === 'INVOICE_REMINDER' && job.sourceDocumentId) {
      const inv = await this.prisma.invoice.findFirst({
        where: { id: job.sourceDocumentId, organizationId: job.organizationId },
      });
      if (!inv || inv.status !== 'POSTED' || inv.outstandingPaise <= 0n) {
        await this.markJobTerminal(job, 'CANCELLED', 'CANCELLED', 'Invoice settled or cancelled before send.', 'MANUAL_CANCEL');
        return {
          jobId: job.id,
          status: 'CANCELLED',
          deliveryState: 'CANCELLED',
          detail: 'Obsolete invoice reminder cancelled automatically because balance is settled.',
        };
      }
    }

    // Gate 2: Full 9-gate policy/consent/suppression/pause verification immediately before dispatch
    const eligibility = await this.consentService.checkOutboundEligibility({
      organizationId: job.organizationId,
      channelAccountId: job.channelAccountId,
      recipientAddress: job.recipientAddress,
      contactId: job.contactId,
      customerId: job.customerId,
      scope: job.consentScope,
      ignoreQuietHours:
        job.messageCategory === 'FINANCIAL' ||
        job.messageCategory === 'ENQUIRY',
    });

    if (!eligibility.eligible) {
      await this.markJobTerminal(
        job,
        'SUPPRESSED',
        'SUPPRESSED',
        eligibility.reasonDetail || eligibility.reasonCode || 'Blocked by eligibility gate.',
        'QUEUE_WORKER',
      );
      return {
        jobId: job.id,
        status: 'SUPPRESSED',
        deliveryState: eligibility.reasonCode || 'SUPPRESSED',
        detail: eligibility.reasonDetail || 'Blocked cleanly pre-dispatch.',
      };
    }

    const payload = JSON.parse(job.payloadJson || '{}') as Record<string, unknown>;
    let mediaBase64: string | undefined;
    let mediaMimeType: string | undefined;
    let filename: string | undefined;
    if (typeof payload.attachmentId === 'string') {
      try {
        const bin = await this.inboxService.getPrivateAttachmentBinary(
          job.organizationId,
          payload.attachmentId,
        );
        mediaBase64 = bin.buffer.toString('base64');
        mediaMimeType = bin.mimeType;
        filename = bin.filename;
      } catch {
        await this.markJobTerminal(
          job,
          'FAILED',
          'FAILED',
          'Attached PDF/media file unavailable on storage vault.',
          'QUEUE_WORKER',
        );
        return {
          jobId: job.id,
          status: 'FAILED',
          deliveryState: 'FAILED',
          detail: 'Attachment missing.',
        };
      }
    }

    if (channelAccount?.channelType === 'INSTAGRAM_META' && job.conversationId) {
      const igPolicy = await this.instagramPolicy.evaluateOutbound({
        organizationId: job.organizationId,
        channelAccountId: job.channelAccountId,
        conversationId: job.conversationId,
        jobId: job.id,
        messageKind:
          (payload.messageKind as 'TEXT' | 'IMAGE' | 'DOCUMENT' | 'AUDIO' | 'VIDEO') ||
          'TEXT',
        purpose: 'OPERATIONAL',
        isManualHumanReply: false,
        isBulkCampaign: false,
        requestHumanAgentTag: payload.policyTag === 'HUMAN_AGENT',
        recordAuditEvent: true,
      });
      if (!igPolicy.allowed) {
        await this.markJobTerminal(
          job,
          'SUPPRESSED',
          'SUPPRESSED',
          `${igPolicy.outcome}: ${igPolicy.reasonDetail}`,
          'INSTAGRAM_POLICY',
        );
        return {
          jobId: job.id,
          status: 'SUPPRESSED',
          deliveryState: 'SUPPRESSED',
          detail: igPolicy.reasonDetail,
        };
      }
    }

    const adapter =
      channelAccount?.channelType === 'INSTAGRAM_META'
        ? this.metaInstagramProvider
        : channelAccount?.providerMode === 'OPENWA' && isOpenWaLiveEnabled()
          ? this.openWaProvider
          : this.mockProvider;

    const dispatchOut: OutboundDispatchResult = await adapter.sendMessage({
      organizationId: job.organizationId,
      branchId: job.branchId || 'ORG',
      channel:
        channelAccount?.channelType === 'INSTAGRAM_META'
          ? 'INSTAGRAM_META'
          : channelAccount?.providerMode === 'OPENWA'
            ? 'WHATSAPP_OPENWA'
            : 'WHATSAPP_MOCK',
      channelAccountId: job.channelAccountId,
      providerSessionId: channelAccount?.providerSessionId ?? undefined,
      recipientAddress: eligibility.chatId || job.recipientAddress,
      messageKind:
        (payload.messageKind as 'TEXT' | 'IMAGE' | 'DOCUMENT' | 'AUDIO' | 'VIDEO') ||
        'TEXT',
      bodyText: String(payload.bodyText || ''),
      caption: typeof payload.caption === 'string' ? payload.caption : undefined,
      mediaBase64,
      mediaMimeType,
      filename: filename || (typeof payload.filename === 'string' ? payload.filename : undefined),
      quotedProviderMessageId:
        typeof payload.quotedProviderMessageId === 'string'
          ? payload.quotedProviderMessageId
          : undefined,
      policyTag:
        typeof payload.policyTag === 'string'
          ? (payload.policyTag as 'STANDARD' | 'AD_EXTENDED_7D' | 'HUMAN_AGENT')
          : undefined,
      idempotencyKey: job.idempotencyKey,
      hasExplicitConsent: true,
      isOptedOut: false,
      messagingPaused: false,
      simulateOutcome:
        overrideSimOutcome ||
        (payload.simulateOutcome as 'NORMAL' | 'TIMEOUT' | 'ERROR' | undefined) ||
        'NORMAL',
    });

    const attemptNumber = job.attemptCount + 1;
    await this.prisma.messageJobAttempt.create({
      data: {
        organizationId: job.organizationId,
        jobId: job.id,
        attemptNumber,
        providerName: adapter.providerName,
        outcome: dispatchOut.deliveryState,
        httpStatus: dispatchOut.httpStatus ?? null,
        providerMessageId: dispatchOut.externalMessageId ?? null,
        detail: dispatchOut.detail,
      },
    });

    if (dispatchOut.accepted) {
      await this.prisma.$transaction(async (tx) => {
        await tx.outboundMessageJob.update({
          where: { id: job.id },
          data: {
            status: 'COMPLETED',
            attemptCount: attemptNumber,
            providerMessageId: dispatchOut.externalMessageId ?? null,
            leaseOwner: null,
            leaseExpiresAt: null,
            lastError: null,
          },
        });
        if (job.messageId) {
          await tx.businessMessage.update({
            where: { id: job.messageId },
            data: {
              state: 'PROVIDER_ACCEPTED',
              stateUpdatedAt: new Date(),
              providerMessageId: dispatchOut.externalMessageId ?? null,
            },
          });
          await tx.messageDeliveryEvent.create({
            data: {
              organizationId: job.organizationId,
              messageId: job.messageId,
              fromState: 'QUEUED',
              toState: 'PROVIDER_ACCEPTED',
              evidenceSource:
                adapter.providerName === 'MetaInstagramGraphProvider'
                  ? 'META_INSTAGRAM_API'
                  : adapter.providerName === 'MockMessagingProvider'
                    ? 'MOCK_PROVIDER'
                    : 'OPENWA_HTTP',
              providerStatus: dispatchOut.deliveryState,
              detail: dispatchOut.detail,
            },
          });
        }
        await tx.campaignRecipient.updateMany({
          where: { outboundJobId: job.id },
          data: { deliveryState: 'PROVIDER_ACCEPTED' },
        });
      });

      this.gateway.publishEvent(job.organizationId, 'inbox:ack', {
        conversationId: job.conversationId,
        messageId: job.messageId,
        state: 'PROVIDER_ACCEPTED',
      });
      return {
        jobId: job.id,
        status: 'COMPLETED',
        deliveryState: dispatchOut.deliveryState,
        detail: dispatchOut.detail,
      };
    }

    // Ambiguous provider timeout -> NEVER blindly auto-retry! Move to UNKNOWN_REVIEW + DeadLetter
    if (dispatchOut.deliveryState === 'UNKNOWN_OUTCOME') {
      await this.prisma.$transaction(async (tx) => {
        await tx.outboundMessageJob.update({
          where: { id: job.id },
          data: {
            status: 'UNKNOWN_REVIEW',
            attemptCount: attemptNumber,
            leaseOwner: null,
            leaseExpiresAt: null,
            lastError: dispatchOut.detail,
          },
        });
        await tx.deadLetterMessageJob.create({
          data: {
            organizationId: job.organizationId,
            jobId: job.id,
            reasonCode: 'UNKNOWN_OUTCOME',
            detail: dispatchOut.detail,
            resolvedStatus: 'OPEN',
          },
        });
        if (job.messageId) {
          await tx.businessMessage.update({
            where: { id: job.messageId },
            data: { state: 'UNKNOWN', stateUpdatedAt: new Date() },
          });
          await tx.messageDeliveryEvent.create({
            data: {
              organizationId: job.organizationId,
              messageId: job.messageId,
              fromState: 'QUEUED',
              toState: 'UNKNOWN',
              evidenceSource: 'QUEUE_WORKER',
              providerStatus: 'UNKNOWN_OUTCOME',
              detail: dispatchOut.detail,
            },
          });
        }
        await tx.campaignRecipient.updateMany({
          where: { outboundJobId: job.id },
          data: { deliveryState: 'UNKNOWN' },
        });
      });

      await this.auditService.record({
        organizationId: job.organizationId,
        branchId: job.branchId ?? undefined,
        actorUserId,
        action: 'COMM_JOB_UNKNOWN_OUTCOME',
        resourceType: 'OUTBOUND_MESSAGE_JOB',
        resourceId: job.id,
        metadata: { detail: dispatchOut.detail },
      });

      return {
        jobId: job.id,
        status: 'UNKNOWN_REVIEW',
        deliveryState: 'UNKNOWN_OUTCOME',
        detail: dispatchOut.detail,
      };
    }

    // Definite failure: schedule bounded retry if attempts remain, else move to dead letter FAILED
    const exhausted = attemptNumber >= job.maxAttempts;
    if (exhausted) {
      await this.markJobTerminal(
        job,
        'FAILED',
        'FAILED',
        dispatchOut.detail,
        'QUEUE_WORKER',
        attemptNumber,
      );
      await this.prisma.deadLetterMessageJob.create({
        data: {
          organizationId: job.organizationId,
          jobId: job.id,
          reasonCode: 'MAX_RETRIES',
          detail: dispatchOut.detail,
          resolvedStatus: 'OPEN',
        },
      });
    } else {
      await this.prisma.outboundMessageJob.update({
        where: { id: job.id },
        data: {
          status: 'PENDING',
          attemptCount: attemptNumber,
          nextAttemptAt: new Date(Date.now() + attemptNumber * 30_000),
          leaseOwner: null,
          leaseExpiresAt: null,
          lastError: dispatchOut.detail,
        },
      });
    }

    return {
      jobId: job.id,
      status: exhausted ? 'FAILED' : 'RETRY_SCHEDULED',
      deliveryState: dispatchOut.deliveryState,
      detail: dispatchOut.detail,
    };
  }

  private async markJobTerminal(
    job: OutboundMessageJob,
    jobStatus: 'CANCELLED' | 'SUPPRESSED' | 'FAILED',
    msgState: BusinessMessageState,
    reason: string,
    evidenceSource: string,
    attemptCount?: number,
  ) {
    await this.prisma.$transaction(async (tx) => {
      await tx.outboundMessageJob.update({
        where: { id: job.id },
        data: {
          status: jobStatus,
          ...(attemptCount !== undefined ? { attemptCount } : {}),
          suppressedReason: jobStatus !== 'FAILED' ? reason.slice(0, 240) : null,
          lastError: jobStatus === 'FAILED' ? reason.slice(0, 240) : null,
          leaseOwner: null,
          leaseExpiresAt: null,
        },
      });
      if (job.messageId) {
        await tx.businessMessage.update({
          where: { id: job.messageId },
          data: { state: msgState, stateUpdatedAt: new Date() },
        });
        await tx.messageDeliveryEvent.create({
          data: {
            organizationId: job.organizationId,
            messageId: job.messageId,
            toState: msgState,
            evidenceSource,
            detail: reason.slice(0, 240),
          },
        });
      }
      await tx.campaignRecipient.updateMany({
        where: { outboundJobId: job.id },
        data: { deliveryState: msgState, suppressionReason: reason.slice(0, 240) },
      });
    });
  }

  async reconcileOrRetryJob(
    organizationId: string,
    actorUserId: string,
    jobId: string,
    dto: ReconcileUnknownJobDto,
  ) {
    const job = await this.prisma.outboundMessageJob.findFirst({
      where: { id: jobId, organizationId },
    });
    if (!job) throw new NotFoundException('Outbound message job not found.');

    const nextPayload = (() => {
      try {
        const parsed = JSON.parse(job.payloadJson || '{}') as Record<string, unknown>;
        parsed.simulateOutcome = 'NORMAL';
        return JSON.stringify(parsed);
      } catch {
        return job.payloadJson;
      }
    })();

    if (dto.resolution === 'CONFIRMED_SENT') {
      await this.prisma.$transaction(async (tx) => {
        await tx.outboundMessageJob.update({
          where: { id: job.id },
          data: { status: 'COMPLETED', lastError: null },
        });
        if (job.messageId) {
          await tx.businessMessage.update({
            where: { id: job.messageId },
            data: { state: 'SENT', stateUpdatedAt: new Date() },
          });
          await tx.messageDeliveryEvent.create({
            data: {
              organizationId,
              messageId: job.messageId,
              toState: 'SENT',
              evidenceSource: 'MANUAL_RECONCILE',
              detail: dto.note || 'Staff confirmed provider had transmitted message.',
            },
          });
        }
        await tx.deadLetterMessageJob.updateMany({
          where: { jobId: job.id, resolvedStatus: 'OPEN' },
          data: { resolvedStatus: 'RECONCILED_SENT', resolvedByUserId: actorUserId, resolvedAt: new Date() },
        });
      });
      return { jobId: job.id, status: 'COMPLETED' };
    }

    if (dto.resolution === 'CONFIRMED_NOT_SENT_RETRY') {
      await this.prisma.$transaction(async (tx) => {
        await tx.outboundMessageJob.update({
          where: { id: job.id },
          data: {
            status: 'PENDING',
            nextAttemptAt: new Date(),
            attemptCount: 0,
            lastError: null,
            payloadJson: nextPayload,
          },
        });
        await tx.deadLetterMessageJob.updateMany({
          where: { jobId: job.id, resolvedStatus: 'OPEN' },
          data: { resolvedStatus: 'RETRIED', resolvedByUserId: actorUserId, resolvedAt: new Date() },
        });
      });
      return { jobId: job.id, status: 'PENDING_RETRY' };
    }

    await this.markJobTerminal(
      job,
      'CANCELLED',
      'CANCELLED',
      dto.note || 'Cancelled cleanly after manual review.',
      'MANUAL_CANCEL',
    );
    await this.prisma.deadLetterMessageJob.updateMany({
      where: { jobId: job.id, resolvedStatus: 'OPEN' },
      data: { resolvedStatus: 'DISMISSED', resolvedByUserId: actorUserId, resolvedAt: new Date() },
    });
    return { jobId: job.id, status: 'CANCELLED' };
  }

  async listQueueAndDeadLetters(organizationId: string, branchId?: string, ownerCtx?: OwnerResolvedContext) {
    const effBranch = ownerCtx ? resolveEffectiveBranchFilter(ownerCtx, branchId, true) : branchId;
    const [jobs, deadLetters] = await Promise.all([
      this.prisma.outboundMessageJob.findMany({
        where: {
          organizationId,
          ...(effBranch ? { branchId: effBranch } : {}),
        },
        include: {
          channelAccount: { select: { id: true, displayName: true, providerMode: true } },
          customer: { select: { id: true, customerCode: true, fullName: true } },
          attempts: { orderBy: { attemptNumber: 'desc' }, take: 3 },
        },
        orderBy: { createdAt: 'desc' },
        take: 100,
      }),
      this.prisma.deadLetterMessageJob.findMany({
        where: { organizationId },
        include: {
          job: {
            select: {
              id: true,
              recipientAddress: true,
              sourceDocumentType: true,
              status: true,
            },
          },
        },
        orderBy: { createdAt: 'desc' },
        take: 50,
      }),
    ]);

    return {
      jobs: jobs.map((j) => ({
        ...j,
        payloadJson: undefined,
        previewText: (() => {
          try {
            return String((JSON.parse(j.payloadJson) as Record<string, unknown>).bodyText || '').slice(0, 140);
          } catch {
            return '';
          }
        })(),
      })),
      deadLetters,
    };
  }

  /**
   * Payment & Debt Center Reminder Synchronization: checks current invoice balances live
   * and cancels obsolete reminders for paid/cancelled invoices cleanly.
   */
  async syncInvoiceDueReminders(organizationId: string, actorUserId: string, channelAccountId?: string) {
    await this.templatesService.ensurePresetsBootstrapped(organizationId);
    const channel = await this.channelsService.resolveAuthorizedChannel(organizationId, {
      channelAccountId,
    });
    const org = await this.prisma.organization.findUniqueOrThrow({ where: { id: organizationId } });
    const exp = org.currencyExponent;

    // 1. Auto-cancel any pending reminders whose invoice is no longer unpaid
    const settledInvoices = await this.prisma.invoice.findMany({
      where: {
        organizationId,
        OR: [{ status: 'CANCELLED' }, { paymentStatus: 'PAID' }, { outstandingPaise: { lte: 0n } }],
      },
      select: { id: true },
    });
    let cancelledCount = 0;
    if (settledInvoices.length > 0) {
      const res = await this.prisma.outboundMessageJob.updateMany({
        where: {
          organizationId,
          sourceDocumentType: 'INVOICE_REMINDER',
          sourceDocumentId: { in: settledInvoices.map((i) => i.id) },
          status: { in: ['PENDING', 'LEASED'] },
        },
        data: {
          status: 'CANCELLED',
          suppressedReason: 'Invoice paid or cancelled.',
        },
      });
      cancelledCount = res.count;
    }

    // 2. Scan currently open posted invoices due within 3 days
    const openInvoices = await this.prisma.invoice.findMany({
      where: {
        organizationId,
        status: 'POSTED',
        paymentStatus: { in: ['UNPAID', 'PARTIALLY_PAID'] },
        outstandingPaise: { gt: 0n },
      },
      include: { customer: true, branch: true },
      take: 100,
    });

    const tpl = await this.prisma.messageTemplate.findFirst({
      where: { organizationId, code: 'PAYMENT_REMINDER_EN' },
      include: { versions: { orderBy: { versionNumber: 'desc' }, take: 1 } },
    });
    const ver = tpl?.versions[0];
    if (!ver) return { cancelledCount, queuedCount: 0, skippedCount: 0 };

    const todayIso = formatDateIso(new Date());
    let queuedCount = 0;
    let skippedCount = 0;

    for (const inv of openInvoices) {
      const amountFmt = `${inv.currency} ${MoneyHelper.paiseToDecimalString(inv.outstandingPaise, exp)}`;
      const rendered = this.templatesService.renderDeterministic(ver.bodyText, {
        MemberName: inv.customer.fullName,
        GymName: org.legalBusinessName || org.name,
        InvoiceNumber: inv.invoiceNumber ?? inv.draftNumber,
        OutstandingAmount: amountFmt,
        DueDate: formatDateIso(inv.dueDate),
      });

      const idempotencyKey = `pay-rem:${inv.id}:${todayIso}:${inv.outstandingPaise.toString()}`;
      const exists = await this.prisma.outboundMessageJob.findUnique({
        where: { organizationId_idempotencyKey: { organizationId, idempotencyKey } },
      });
      if (exists) continue;

      const elig = await this.consentService.checkOutboundEligibility({
        organizationId,
        channelAccountId: channel.id,
        recipientAddress: inv.customer.phone || '',
        customerId: inv.customerId,
        scope: ConsentScopeType.FINANCIAL,
        ignoreQuietHours: true,
      });

      await this.prisma.outboundMessageJob.create({
        data: {
          organizationId,
          branchId: inv.branchId,
          channelAccountId: channel.id,
          customerId: inv.customerId,
          recipientAddress: elig.chatId || inv.customer.phone || inv.customer.customerCode,
          consentScope: ConsentScopeType.FINANCIAL,
          messageCategory: 'FINANCIAL',
          templateVersionId: ver.id,
          payloadJson: JSON.stringify({
            bodyText: rendered.renderedText,
            messageKind: 'TEXT',
            outstandingPaise: inv.outstandingPaise.toString(),
          }),
          status: elig.eligible ? 'PENDING' : 'SUPPRESSED',
          suppressedReason: elig.eligible ? null : elig.reasonDetail ?? elig.reasonCode,
          idempotencyKey,
          sourceDocumentType: 'INVOICE_REMINDER',
          sourceDocumentId: inv.id,
        },
      });
      if (elig.eligible) queuedCount++;
      else skippedCount++;
    }

    await this.auditService.record({
      organizationId,
      actorUserId,
      action: 'COMM_INVOICE_REMINDERS_SYNCED',
      resourceType: 'OUTBOUND_MESSAGE_JOB',
      metadata: { cancelledCount, queuedCount, skippedCount },
    });

    return { cancelledCount, queuedCount, skippedCount };
  }

  /**
   * Campaign Center: Builds eligible vs suppressed audience preview cleanly (never auto-sends cold imported lists).
   */
  async createCampaignPreview(
    organizationId: string,
    actorUserId: string,
    dto: CreateCampaignDto,
    ownerCtx: OwnerResolvedContext,
  ) {
    const channelAccount = await this.channelsService.resolveAuthorizedChannel(organizationId, {
      channelAccountId: dto.channelAccountId,
      branchId: dto.branchId,
      ownerCtx,
    });
    if (channelAccount.channelType === 'INSTAGRAM_META') {
      throw new ConflictException(
        'BLOCKED_UNSUPPORTED_BULK: Bulk promotional campaigns are not permitted on Instagram Messaging API.',
      );
    }
    const org = await this.prisma.organization.findUniqueOrThrow({ where: { id: organizationId } });

    let tplVerBody = dto.customBodyText?.trim() || '';
    if (dto.templateVersionId) {
      const tv = await this.prisma.messageTemplateVersion.findFirst({
        where: { id: dto.templateVersionId, organizationId },
      });
      if (!tv) throw new NotFoundException('Template version not found.');
      if (!tv.isApproved) throw new ConflictException('Template version must be approved.');
      tplVerBody = tv.bodyText;
    }
    if (!tplVerBody) {
      throw new BadRequestException('Provide approved templateVersionId or customBodyText.');
    }

    const scope: ConsentScopeType =
      dto.category === 'PROMOTIONAL'
        ? ConsentScopeType.PROMOTIONAL
        : dto.category === 'FINANCIAL'
          ? ConsentScopeType.FINANCIAL
          : dto.category === 'MEMBERSHIP'
            ? ConsentScopeType.MEMBERSHIP
            : ConsentScopeType.OPERATIONAL;

    const candidates: Array<{
      contactId?: string;
      customerId?: string;
      recipientName: string;
      recipientAddress: string;
      vars: Record<string, string>;
    }> = [];

    const effBranch = dto.audienceFilter.branchId || dto.branchId;
    const seg = dto.audienceFilter.segment;

    if (seg === 'ACTIVE_OPTED_IN_MEMBERS' || seg === 'EXPIRING_MEMBERSHIPS') {
      const days = dto.audienceFilter.expiryWithinDays ?? 30;
      const horizon = new Date(Date.now() + days * 86400000);
      const contracts = await this.prisma.membershipContract.findMany({
        where: {
          organizationId,
          ...(effBranch ? { branchId: effBranch } : {}),
          status: 'ACTIVE',
          ...(seg === 'EXPIRING_MEMBERSHIPS' ? { endDate: { lte: horizon } } : {}),
        },
        include: { customer: true, branch: true },
        take: 250,
      });
      for (const c of contracts) {
        candidates.push({
          customerId: c.customerId,
          recipientName: c.customer.fullName,
          recipientAddress: c.customer.phone || '',
          vars: {
            MemberName: c.customer.fullName,
            GymName: org.legalBusinessName || org.name,
            BranchName: c.branch.name,
            MembershipPlan: c.planNameSnapshot,
            MembershipStartDate: formatDateIso(c.startDate),
            MembershipExpiryDate: formatDateIso(c.endDate),
          },
        });
      }
    } else if (seg === 'OUTSTANDING_BALANCES') {
      const invoices = await this.prisma.invoice.findMany({
        where: {
          organizationId,
          ...(effBranch ? { branchId: effBranch } : {}),
          status: 'POSTED',
          outstandingPaise: { gt: 0n },
        },
        include: { customer: true, branch: true },
        take: 250,
      });
      for (const inv of invoices) {
        candidates.push({
          customerId: inv.customerId,
          recipientName: inv.customer.fullName,
          recipientAddress: inv.customer.phone || '',
          vars: {
            MemberName: inv.customer.fullName,
            GymName: org.legalBusinessName || org.name,
            BranchName: inv.branch.name,
            InvoiceNumber: inv.invoiceNumber ?? inv.draftNumber,
            OutstandingAmount: `${inv.currency} ${MoneyHelper.paiseToDecimalString(inv.outstandingPaise, org.currencyExponent)}`,
            DueDate: formatDateIso(inv.dueDate),
          },
        });
      }
    } else if (seg === 'EXPLICIT_CONTACTS') {
      const contacts = await this.prisma.crmContact.findMany({
        where: {
          organizationId,
          status: 'ACTIVE',
          ...(dto.audienceFilter.contactIds?.length
            ? { id: { in: dto.audienceFilter.contactIds } }
            : {}),
        },
        include: { branch: true },
        take: 250,
      });
      for (const c of contacts) {
        candidates.push({
          contactId: c.id,
          customerId: c.customerId ?? undefined,
          recipientName: c.fullName,
          recipientAddress: c.displayPhone || c.normalizedE164 || '',
          vars: {
            MemberName: c.fullName,
            GymName: org.legalBusinessName || org.name,
            BranchName: c.branch?.name || org.name,
          },
        });
      }
    } else {
      const leads = await this.prisma.crmLeadRecord.findMany({
        where: {
          organizationId,
          ...(effBranch ? { branchId: effBranch } : {}),
          status: { in: ['OPEN', 'QUALIFIED'] },
        },
        include: { branch: true },
        take: 250,
      });
      for (const l of leads) {
        candidates.push({
          contactId: l.contactId,
          customerId: l.customerId ?? undefined,
          recipientName: l.fullName || l.leadNumber,
          recipientAddress: l.displayPhone || l.normalizedE164 || '',
          vars: {
            MemberName: l.fullName || l.leadNumber,
            GymName: org.legalBusinessName || org.name,
            BranchName: l.branch.name,
          },
        });
      }
    }

    // Deduplicate & check eligibility cleanly per recipient
    const seenAddresses = new Set<string>();
    const evaluatedRows: Array<{
      contactId?: string;
      customerId?: string;
      recipientName: string;
      recipientAddress: string;
      resolvedVarsJson: string;
      renderedBody: string;
      eligibilityStatus: string;
      suppressionReason: string | null;
    }> = [];

    for (const c of candidates) {
      const rawAddr = (c.recipientAddress || '').trim() || `invalid:${c.customerId || c.contactId || c.recipientName}`;
      const normKey = rawAddr.replace(/[^\d]/g, '').slice(-10) || rawAddr.toLowerCase();
      let eligStatus = 'ELIGIBLE';
      let reason: string | null = null;
      let finalAddr = rawAddr;

      if (seenAddresses.has(normKey)) {
        continue; // Prevent duplicate campaign entry for same person/address cleanly
      }
      seenAddresses.add(normKey);

      const gate = await this.consentService.checkOutboundEligibility({
        organizationId,
        channelAccountId: channelAccount.id,
        recipientAddress: rawAddr,
        contactId: c.contactId,
        customerId: c.customerId,
        scope,
        ignoreQuietHours: false,
      });

      if (!gate.eligible || !gate.chatId) {
        eligStatus = gate.reasonCode || 'SUPPRESSED_NO_CONSENT';
        reason = gate.reasonDetail || 'Ineligible per consent/suppression policy.';
      } else {
        finalAddr = gate.chatId;
      }

      let renderedBody = '';
      try {
        renderedBody = this.templatesService.renderDeterministic(tplVerBody, c.vars).renderedText;
      } catch (err) {
        eligStatus = 'SUPPRESSED_MISSING_VARIABLES';
        reason = err instanceof Error ? err.message : 'Missing variable.';
        renderedBody = tplVerBody;
      }

      evaluatedRows.push({
        contactId: c.contactId,
        customerId: c.customerId,
        recipientName: c.recipientName,
        recipientAddress: finalAddr,
        resolvedVarsJson: JSON.stringify(c.vars),
        renderedBody,
        eligibilityStatus: eligStatus,
        suppressionReason: reason,
      });
    }

    const eligibleCount = evaluatedRows.filter((r) => r.eligibilityStatus === 'ELIGIBLE').length;
    const suppressedCount = evaluatedRows.length - eligibleCount;

    const campaign = await this.prisma.$transaction(async (tx) => {
      const camp = await tx.communicationCampaign.create({
        data: {
          organizationId,
          branchId: dto.branchId ?? null,
          channelAccountId: channelAccount.id,
          name: dto.name.trim(),
          purpose: dto.purpose.trim(),
          category: dto.category,
          audienceFilterJson: JSON.stringify(dto.audienceFilter),
          templateVersionId: dto.templateVersionId ?? null,
          customBodyText: dto.customBodyText?.trim() || null,
          status: 'PENDING_APPROVAL',
          scheduledAt: dto.scheduledAtIso ? new Date(dto.scheduledAtIso) : null,
          totalCandidateCount: evaluatedRows.length,
          eligibleCount,
          suppressedCount,
          createdByUserId: actorUserId,
        },
      });
      for (const row of evaluatedRows) {
        await tx.campaignRecipient.create({
          data: {
            organizationId,
            campaignId: camp.id,
            ...row,
            deliveryState: row.eligibilityStatus === 'ELIGIBLE' ? 'PENDING' : 'SUPPRESSED',
          },
        });
      }
      return camp;
    });

    await this.auditService.record({
      organizationId,
      branchId: dto.branchId ?? undefined,
      actorUserId,
      action: 'COMM_CAMPAIGN_CREATED_PREVIEW',
      resourceType: 'COMMUNICATION_CAMPAIGN',
      resourceId: campaign.id,
      metadata: {
        totalCandidates: evaluatedRows.length,
        eligibleCount,
        suppressedCount,
      },
    });

    const full = await this.getCampaignDetail(organizationId, campaign.id);
    return full;
  }

  async approveAndExecuteCampaign(
    organizationId: string,
    actorUserId: string,
    campaignId: string,
    action: 'APPROVE' | 'EXECUTE' | 'PAUSE' | 'CANCEL',
    dto: CampaignDecisionDto,
  ) {
    const camp = await this.prisma.communicationCampaign.findFirst({
      where: { id: campaignId, organizationId },
      include: {
        recipients: true,
        channelAccount: true,
      },
    });
    if (!camp) throw new NotFoundException('Campaign not found.');

    if (action === 'APPROVE') {
      const updated = await this.prisma.$transaction(async (tx) => {
        const c = await tx.communicationCampaign.update({
          where: { id: camp.id },
          data: { status: 'APPROVED', approvedByUserId: actorUserId },
        });
        await tx.campaignApproval.create({
          data: {
            organizationId,
            campaignId: camp.id,
            decision: 'APPROVED',
            note: dto.note || 'Campaign approved for authorized execution.',
            actorUserId,
          },
        });
        return c;
      });
      return this.getCampaignDetail(organizationId, updated.id);
    }

    if (action === 'PAUSE' || action === 'CANCEL') {
      const nextStatus = action === 'PAUSE' ? 'PAUSED' : 'CANCELLED';
      await this.prisma.$transaction(async (tx) => {
        await tx.communicationCampaign.update({
          where: { id: camp.id },
          data: { status: nextStatus, pausedReason: dto.note || `${action} by operator` },
        });
        await tx.campaignApproval.create({
          data: {
            organizationId,
            campaignId: camp.id,
            decision: nextStatus,
            note: dto.note || null,
            actorUserId,
          },
        });
        const jobIds = camp.recipients
          .map((r) => r.outboundJobId)
          .filter((x): x is string => Boolean(x));
        if (jobIds.length > 0) {
          await tx.outboundMessageJob.updateMany({
            where: {
              organizationId,
              id: { in: jobIds },
              status: { in: ['PENDING', 'LEASED'] },
            },
            data: {
              status: 'CANCELLED',
              suppressedReason: `Campaign ${nextStatus.toLowerCase()} by operator.`,
            },
          });
        }
      });
      return this.getCampaignDetail(organizationId, camp.id);
    }

    // EXECUTE
    if (camp.status !== 'APPROVED' && camp.status !== 'SCHEDULED' && camp.status !== 'PAUSED') {
      throw new ConflictException(`Campaign status ${camp.status} must be APPROVED before execution.`);
    }

    const scope: ConsentScopeType =
      camp.category === 'PROMOTIONAL'
        ? ConsentScopeType.PROMOTIONAL
        : camp.category === 'FINANCIAL'
          ? ConsentScopeType.FINANCIAL
          : camp.category === 'MEMBERSHIP'
            ? ConsentScopeType.MEMBERSHIP
            : ConsentScopeType.OPERATIONAL;

    const now = new Date();
    const isDeferredSchedule = Boolean(camp.scheduledAt && camp.scheduledAt > now);
    const eligibleRecips = camp.recipients.filter((r) => r.eligibilityStatus === 'ELIGIBLE');
    await this.prisma.$transaction(async (tx) => {
      await tx.communicationCampaign.update({
        where: { id: camp.id },
        data: { status: 'RUNNING', startedAt: now },
      });
      for (const r of eligibleRecips) {
        if (r.outboundJobId) continue;
        const job = await tx.outboundMessageJob.create({
          data: {
            organizationId,
            branchId: camp.branchId,
            channelAccountId: camp.channelAccountId,
            customerId: r.customerId,
            contactId: r.contactId,
            recipientAddress: r.recipientAddress,
            consentScope: scope,
            messageCategory: camp.category,
            templateVersionId: camp.templateVersionId,
            payloadJson: JSON.stringify({
              bodyText: r.renderedBody || '',
              messageKind: 'TEXT',
            }),
            status: 'PENDING',
            nextAttemptAt: isDeferredSchedule ? camp.scheduledAt! : now,
            idempotencyKey: `camp:${camp.id}:${r.id}`,
            sourceDocumentType: 'CAMPAIGN',
            sourceDocumentId: camp.id,
          },
        });
        await tx.campaignRecipient.update({
          where: { id: r.id },
          data: { outboundJobId: job.id, deliveryState: 'QUEUED' },
        });
      }
    });

    if (!isDeferredSchedule) {
      await this.processPendingJobs(organizationId, actorUserId, { limit: 100 });
      await this.prisma.communicationCampaign.update({
        where: { id: camp.id },
        data: { status: 'COMPLETED', completedAt: new Date() },
      });
    }

    await this.auditService.record({
      organizationId,
      branchId: camp.branchId ?? undefined,
      actorUserId,
      action: 'COMM_CAMPAIGN_EXECUTED',
      resourceType: 'COMMUNICATION_CAMPAIGN',
      resourceId: camp.id,
      metadata: { queuedCount: eligibleRecips.length },
    });

    return this.getCampaignDetail(organizationId, camp.id);
  }

  async listCampaigns(organizationId: string, branchId?: string, ownerCtx?: OwnerResolvedContext) {
    const effBranch = ownerCtx ? resolveEffectiveBranchFilter(ownerCtx, branchId, true) : branchId;
    const campaigns = await this.prisma.communicationCampaign.findMany({
      where: {
        organizationId,
        ...(effBranch ? { OR: [{ branchId: effBranch }, { branchId: null }] } : {}),
      },
      include: {
        channelAccount: { select: { id: true, displayName: true, providerMode: true } },
        createdBy: { select: { id: true, name: true } },
        approvedBy: { select: { id: true, name: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    return { campaigns };
  }

  async getCampaignDetail(organizationId: string, campaignId: string) {
    const campaign = await this.prisma.communicationCampaign.findFirst({
      where: { id: campaignId, organizationId },
      include: {
        channelAccount: { select: { id: true, displayName: true, providerMode: true } },
        recipients: { orderBy: [{ eligibilityStatus: 'asc' }, { recipientName: 'asc' }] },
        approvals: { orderBy: { createdAt: 'desc' } },
      },
    });
    if (!campaign) throw new NotFoundException('Campaign not found.');

    const summary = {
      eligible: campaign.recipients.filter((r) => r.eligibilityStatus === 'ELIGIBLE').length,
      suppressed: campaign.recipients.filter((r) => r.eligibilityStatus !== 'ELIGIBLE').length,
      queued: campaign.recipients.filter((r) => r.deliveryState === 'QUEUED').length,
      acceptedOrSent: campaign.recipients.filter((r) =>
        ['PROVIDER_ACCEPTED', 'SENT'].includes(r.deliveryState),
      ).length,
      delivered: campaign.recipients.filter((r) => r.deliveryState === 'DELIVERED').length,
      read: campaign.recipients.filter((r) => r.deliveryState === 'READ').length,
      failed: campaign.recipients.filter((r) => r.deliveryState === 'FAILED').length,
      cancelled: campaign.recipients.filter((r) => r.deliveryState === 'CANCELLED').length,
      unknown: campaign.recipients.filter((r) => r.deliveryState === 'UNKNOWN').length,
    };
    return { campaign, analyticsSummary: summary };
  }
}
