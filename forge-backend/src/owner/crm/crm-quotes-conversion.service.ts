import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, TaxMode } from '@prisma/client';
import { MoneyHelper } from '../../common/money/money.helper';
import { PrismaService } from '../../prisma/prisma.service';
import { AccountingSetupService } from '../accounting/accounting-setup.service';
import { OwnerAuditService } from '../audit/owner-audit.service';
import { BillingService } from '../finance/billing.service';
import { ClientsPlansService } from '../finance/clients-plans.service';
import {
  allocateOperationalNumberTx,
  formatDateIso,
  parseIsoDateStrict,
  resolveEffectiveBranchFilter,
  toMoney,
} from '../finance/finance.helpers';
import { buildBrandedFinancialPdf } from '../finance/pdf-generator.util';
import { PtOperationsService } from '../operations/pt-operations.service';
import { OwnerResolvedContext } from '../rbac/owner-rbac.decorator';
import { CrmAutomationService } from './crm-automation.service';
import { CrmPipelinesService } from './crm-pipelines.service';
import { ConvertCrmLeadDto, CreateCrmQuotationDto } from './crm.dto';
import { sanitizeUntrustedText } from './crm.helpers';

@Injectable()
export class CrmQuotesConversionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly setupService: AccountingSetupService,
    private readonly auditService: OwnerAuditService,
    private readonly clientsPlans: ClientsPlansService,
    private readonly billing: BillingService,
    private readonly ptOperations: PtOperationsService,
    private readonly pipelines: CrmPipelinesService,
    private readonly automation: CrmAutomationService,
  ) {}

  private parseQtyMilliUnits(qtyStr: string): number {
    const val = Number(qtyStr);
    if (!Number.isFinite(val) || val <= 0) {
      throw new BadRequestException(`Invalid positive quantity "${qtyStr}".`);
    }
    return Math.round(val * 1000);
  }

  private safeIsoDate(iso: string): Date {
    try {
      return parseIsoDateStrict(iso);
    } catch (err) {
      throw new BadRequestException(err instanceof Error ? err.message : 'Invalid YYYY-MM-DD date.');
    }
  }

  private serializeQuotation(
    q: Prisma.CrmQuotationGetPayload<{
      include: {
        branch: { select: { id: true, code: true, name: true } };
        contact: { select: { id: true, contactCode: true, fullName: true, displayPhone: true } };
        lead: { select: { id: true, leadNumber: true, fullName: true } };
        lines: true;
      };
    }>,
    currency: string,
    exponent: number,
  ) {
    return {
      id: q.id,
      organizationId: q.organizationId,
      legalEntityId: q.legalEntityId,
      branchId: q.branchId,
      branch: q.branch,
      leadId: q.leadId,
      lead: q.lead,
      dealId: q.dealId,
      contactId: q.contactId,
      contact: q.contact,
      customerId: q.customerId,
      quotationNumber: q.quotationNumber,
      versionNumber: q.versionNumber,
      status: q.status,
      issueDate: formatDateIso(q.issueDate),
      expiryDate: formatDateIso(q.expiryDate),
      taxMode: q.taxMode,
      discountRequiresApproval: q.discountRequiresApproval,
      subtotal: toMoney(q.subtotalPaise, currency, exponent),
      discount: toMoney(q.discountPaise, currency, exponent),
      taxTotal: toMoney(q.taxTotalPaise, currency, exponent),
      grandTotal: toMoney(q.grandTotalPaise, currency, exponent),
      terms: q.terms,
      notes: q.notes,
      approvedAt: q.approvedAt?.toISOString() ?? null,
      acceptedAt: q.acceptedAt?.toISOString() ?? null,
      convertedInvoiceId: q.convertedInvoiceId,
      nonPostingNote: 'Non-posting quotation: ZERO general ledger, AR, or revenue impact until lead conversion.',
      lines: q.lines.map((l) => ({
        id: l.id,
        lineOrder: l.lineOrder,
        itemType: l.itemType,
        membershipPlanId: l.membershipPlanId,
        trainingPackageId: l.trainingPackageId,
        description: l.description,
        quantity: l.quantity.toString(),
        unitPrice: toMoney(l.unitPricePaise, currency, exponent),
        discount: toMoney(l.discountPaise, currency, exponent),
        taxMode: l.taxMode,
        taxCodeId: l.taxCodeId,
        taxableBase: toMoney(l.taxableBasePaise, currency, exponent),
        tax: toMoney(l.taxPaise, currency, exponent),
        lineTotal: toMoney(l.lineTotalPaise, currency, exponent),
      })),
      createdAt: q.createdAt.toISOString(),
    };
  }

  /**
   * Creates a strictly NON-POSTING commercial Quotation (zero JournalEntry/Invoice/AR side effects).
   * Discounts require approval flag & DISCOUNT_APPROVE permission when approving.
   */
  async createQuotation(
    organizationId: string,
    actorUserId: string,
    dto: CreateCrmQuotationDto,
    ownerCtx?: OwnerResolvedContext,
  ) {
    const effBranch = ownerCtx
      ? resolveEffectiveBranchFilter(ownerCtx, dto.branchId, false)!
      : dto.branchId;
    const { organization, legalEntity } = await this.setupService.resolveEntity(
      organizationId,
      dto.legalEntityId,
    );
    const issueDate = this.safeIsoDate(dto.issueDate);
    const expiryDate = this.safeIsoDate(dto.expiryDate);
    if (expiryDate < issueDate) {
      throw new BadRequestException('Quotation expiryDate cannot precede issueDate.');
    }

    const quotation = await this.prisma.$transaction(async (tx) => {
      const [branch, contact] = await Promise.all([
        tx.branch.findFirst({
          where: { id: effBranch, organizationId, legalEntityId: legalEntity.id },
        }),
        tx.crmContact.findFirst({ where: { id: dto.contactId, organizationId, status: 'ACTIVE' } }),
      ]);
      if (!branch) throw new NotFoundException('Branch not found in entity.');
      if (!contact) throw new NotFoundException('Contact not found.');

      if (dto.leadId) {
        const l = await tx.crmLeadRecord.findFirst({ where: { id: dto.leadId, organizationId } });
        if (!l) throw new NotFoundException('Lead not found.');
      }

      const taxCodes = await tx.taxCode.findMany({ where: { legalEntityId: legalEntity.id, isActive: true } });
      const taxCodeMap = new Map(taxCodes.map((tc) => [tc.id, tc]));

      let subtotalPaise = 0n;
      let totalDiscountPaise = 0n;
      let totalTaxPaise = 0n;
      let grandTotalPaise = 0n;

      const lineCreates: Array<{
        organizationId: string;
        lineOrder: number;
        itemType: string;
        membershipPlanId: string | null;
        trainingPackageId: string | null;
        description: string;
        quantity: Prisma.Decimal;
        unitPricePaise: bigint;
        discountPaise: bigint;
        taxCodeId: string | null;
        taxMode: TaxMode;
        taxableBasePaise: bigint;
        taxPaise: bigint;
        lineTotalPaise: bigint;
      }> = [];

      for (let idx = 0; idx < dto.lines.length; idx++) {
        const ln = dto.lines[idx];
        const qtyMilli = this.parseQtyMilliUnits(ln.quantity);
        const unitPaise = MoneyHelper.parseMinorUnitsInput(ln.unitPricePaiseStr);
        const discPaise = ln.discountPaiseStr
          ? MoneyHelper.parseMinorUnitsInput(ln.discountPaiseStr)
          : 0n;
        const taxMode: TaxMode = ln.taxMode ?? dto.taxMode ?? 'NONE';
        let rateBps = 0;
        if (ln.taxCodeId) {
          const tc = taxCodeMap.get(ln.taxCodeId);
          if (!tc) throw new BadRequestException(`Tax code ${ln.taxCodeId} invalid.`);
          rateBps = tc.rateBps;
        }

        if (ln.membershipPlanId) {
          const p = await tx.membershipPlan.findFirst({
            where: { id: ln.membershipPlanId, organizationId },
          });
          if (!p) throw new NotFoundException(`Membership plan ${ln.membershipPlanId} not found.`);
        }
        if (ln.trainingPackageId) {
          const tp = await tx.trainingPackage.findFirst({
            where: { id: ln.trainingPackageId, organizationId },
          });
          if (!tp) throw new NotFoundException(`Training package ${ln.trainingPackageId} not found.`);
        }

        const calc = MoneyHelper.calculateLineTotals({
          quantityMilliUnits: qtyMilli,
          unitPricePaise: unitPaise,
          discountPaise: discPaise,
          taxMode: taxMode === 'INCLUSIVE' ? 'INCLUSIVE' : taxMode === 'EXCLUSIVE' ? 'EXCLUSIVE' : 'NONE',
          taxRateBps: rateBps,
        });

        subtotalPaise += calc.taxableBasePaise + calc.discountPaise;
        totalDiscountPaise += calc.discountPaise;
        totalTaxPaise += calc.taxPaise;
        grandTotalPaise += calc.totalPaise;

        lineCreates.push({
          organizationId,
          lineOrder: idx + 1,
          itemType: ln.itemType,
          membershipPlanId: ln.membershipPlanId ?? null,
          trainingPackageId: ln.trainingPackageId ?? null,
          description: sanitizeUntrustedText(ln.description, 200),
          quantity: new Prisma.Decimal(ln.quantity),
          unitPricePaise: unitPaise,
          discountPaise: discPaise,
          taxCodeId: ln.taxCodeId ?? null,
          taxMode,
          taxableBasePaise: calc.taxableBasePaise,
          taxPaise: calc.taxPaise,
          lineTotalPaise: calc.totalPaise,
        });
      }

      const quotationNumber = await allocateOperationalNumberTx(
        tx,
        organization.id,
        legalEntity.id,
        'CRM_QUOTATION',
        'QT',
      );

      const created = await tx.crmQuotation.create({
        data: {
          organizationId,
          legalEntityId: legalEntity.id,
          branchId: branch.id,
          leadId: dto.leadId ?? null,
          dealId: dto.dealId ?? null,
          contactId: contact.id,
          customerId: dto.customerId ?? contact.customerId ?? null,
          quotationNumber,
          status: 'DRAFT',
          issueDate,
          expiryDate,
          currency: organization.baseCurrency,
          taxMode: dto.taxMode ?? 'NONE',
          subtotalPaise,
          discountPaise: totalDiscountPaise,
          discountRequiresApproval: totalDiscountPaise > 0n,
          taxTotalPaise: totalTaxPaise,
          grandTotalPaise,
          terms: dto.terms ? sanitizeUntrustedText(dto.terms, 500) : null,
          notes: dto.notes ? sanitizeUntrustedText(dto.notes, 500) : null,
          preparedByUserId: actorUserId,
          lines: { create: lineCreates },
        },
        include: {
          branch: { select: { id: true, code: true, name: true } },
          contact: { select: { id: true, contactCode: true, fullName: true, displayPhone: true } },
          lead: { select: { id: true, leadNumber: true, fullName: true } },
          lines: { orderBy: { lineOrder: 'asc' } },
        },
      });

      if (dto.leadId) {
        const offeredStage = await tx.crmPipelineStage.findFirst({
          where: { organizationId, code: 'MEMBERSHIP_OFFERED', isArchived: false },
          orderBy: { createdAt: 'asc' },
        });
        const lead = await tx.crmLeadRecord.findUnique({
          where: { id: dto.leadId },
          include: { currentStage: true },
        });
        if (
          lead &&
          offeredStage &&
          offeredStage.pipelineId === lead.pipelineId &&
          lead.currentStageId !== offeredStage.id &&
          lead.currentStage.category === 'OPEN'
        ) {
          await this.pipelines.moveLeadStage(
            organizationId,
            actorUserId,
            lead.id,
            { toStageId: offeredStage.id, reason: `Quotation ${quotationNumber} prepared` },
            ownerCtx,
            { internalTx: tx },
          );
        }
      }

      await tx.crmActivity.create({
        data: {
          organizationId,
          contactId: contact.id,
          leadId: dto.leadId ?? null,
          dealId: dto.dealId ?? null,
          kind: 'QUOTATION_EVENT',
          summary: `Non-posting Quotation ${quotationNumber} prepared (${toMoney(grandTotalPaise, organization.baseCurrency, organization.currencyExponent).amountDecimal})`,
          systemSource: 'MANUAL',
          actorUserId,
        },
      });

      return created;
    });

    await this.auditService.record({
      organizationId,
      branchId: quotation.branchId,
      actorUserId,
      action: 'CRM_QUOTATION_CREATED',
      resourceType: 'CRM_QUOTATION',
      resourceId: quotation.id,
      metadata: {
        quotationNumber: quotation.quotationNumber,
        grandTotalPaiseStr: quotation.grandTotalPaise.toString(),
      },
    });

    return this.serializeQuotation(quotation, organization.baseCurrency, organization.currencyExponent);
  }

  async listQuotations(
    organizationId: string,
    query: { branchId?: string; leadId?: string; status?: string },
    ownerCtx?: OwnerResolvedContext,
  ) {
    const org = await this.prisma.organization.findUniqueOrThrow({ where: { id: organizationId } });
    const effBranch = ownerCtx
      ? resolveEffectiveBranchFilter(ownerCtx, query.branchId, true)
      : query.branchId;

    const quotations = await this.prisma.crmQuotation.findMany({
      where: {
        organizationId,
        ...(effBranch
          ? { branchId: effBranch }
          : ownerCtx && !ownerCtx.hasAllBranchAccess
            ? { branchId: { in: ownerCtx.allowedBranchIds } }
            : {}),
        ...(query.leadId ? { leadId: query.leadId } : {}),
        ...(query.status ? { status: query.status as Prisma.EnumCrmQuotationStatusFilter } : {}),
      },
      include: {
        branch: { select: { id: true, code: true, name: true } },
        contact: { select: { id: true, contactCode: true, fullName: true, displayPhone: true } },
        lead: { select: { id: true, leadNumber: true, fullName: true } },
        lines: { orderBy: { lineOrder: 'asc' } },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });

    return {
      quotations: quotations.map((q) =>
        this.serializeQuotation(q, org.baseCurrency, org.currencyExponent),
      ),
    };
  }

  async transitionQuotationStatus(
    organizationId: string,
    actorUserId: string,
    quotationId: string,
    action: 'APPROVE' | 'MARK_SHARED' | 'ACCEPT' | 'REJECT' | 'EXPIRE',
    ownerCtx?: OwnerResolvedContext,
  ) {
    const org = await this.prisma.organization.findUniqueOrThrow({ where: { id: organizationId } });
    const existing = await this.prisma.crmQuotation.findFirst({
      where: { id: quotationId, organizationId },
    });
    if (!existing) throw new NotFoundException('Quotation not found.');
    if (ownerCtx && !ownerCtx.hasAllBranchAccess) {
      resolveEffectiveBranchFilter(ownerCtx, existing.branchId, false);
    }

    if (action === 'APPROVE') {
      if (existing.status !== 'DRAFT') {
        throw new ConflictException(`Cannot approve quotation in status ${existing.status}.`);
      }
      if (
        existing.discountRequiresApproval &&
        ownerCtx &&
        !ownerCtx.permissions.includes('DISCOUNT_APPROVE')
      ) {
        throw new ForbiddenException(
          'This discounted quotation requires DISCOUNT_APPROVE authority.',
        );
      }
    }

    if (action === 'ACCEPT') {
      if (existing.status === 'REJECTED' || existing.status === 'EXPIRED' || existing.status === 'CONVERTED') {
        throw new ConflictException(`Cannot accept quotation in status ${existing.status}.`);
      }
      if (existing.discountRequiresApproval && existing.status === 'DRAFT') {
        throw new ConflictException(
          'Discounted quotation must be approved before member acceptance or conversion.',
        );
      }
    }

    const now = new Date();
    const statusMap: Record<typeof action, Prisma.CrmQuotationUncheckedUpdateInput> = {
      APPROVE: { status: 'APPROVED', approvedByUserId: actorUserId, approvedAt: now },
      MARK_SHARED: { status: 'SHARED_MANUAL' },
      ACCEPT: { status: 'ACCEPTED', acceptedAt: now },
      REJECT: { status: 'REJECTED' },
      EXPIRE: { status: 'EXPIRED' },
    };

    const updated = await this.prisma.$transaction(async (tx) => {
      const row = await tx.crmQuotation.update({
        where: { id: existing.id },
        data: statusMap[action],
        include: {
          branch: { select: { id: true, code: true, name: true } },
          contact: { select: { id: true, contactCode: true, fullName: true, displayPhone: true } },
          lead: { select: { id: true, leadNumber: true, fullName: true } },
          lines: { orderBy: { lineOrder: 'asc' } },
        },
      });

      await tx.crmActivity.create({
        data: {
          organizationId,
          contactId: row.contactId,
          leadId: row.leadId,
          dealId: row.dealId,
          kind: 'QUOTATION_EVENT',
          summary: `Quotation ${row.quotationNumber} marked ${row.status}`,
          systemSource: 'MANUAL',
          actorUserId,
        },
      });

      if (action === 'ACCEPT' && row.leadId) {
        await this.automation.fireTriggerTx(tx, {
          organizationId,
          branchId: row.branchId,
          triggerEvent: 'QUOTATION_ACCEPTED',
          entityType: 'QUOTATION',
          entityId: row.id,
          leadId: row.leadId,
          contactId: row.contactId,
          payload: { quotationNumber: row.quotationNumber },
          actorUserId,
          dedupeSalt: `${row.id}:accept`,
        });
      }

      return row;
    });

    await this.auditService.record({
      organizationId,
      branchId: updated.branchId,
      actorUserId,
      action: `CRM_QUOTATION_${action}`,
      resourceType: 'CRM_QUOTATION',
      resourceId: updated.id,
      metadata: { status: updated.status },
    });

    return this.serializeQuotation(updated, org.baseCurrency, org.currencyExponent);
  }

  async getQuotationPdf(
    organizationId: string,
    quotationId: string,
    ownerCtx?: OwnerResolvedContext,
  ): Promise<{ filename: string; buffer: Buffer }> {
    const q = await this.prisma.crmQuotation.findFirst({
      where: { id: quotationId, organizationId },
      include: {
        organization: true,
        legalEntity: true,
        branch: true,
        contact: true,
        lines: { orderBy: { lineOrder: 'asc' } },
      },
    });
    if (!q) throw new NotFoundException('Quotation not found.');
    if (ownerCtx && !ownerCtx.hasAllBranchAccess) {
      resolveEffectiveBranchFilter(ownerCtx, q.branchId, false);
    }

    const cur = q.organization.baseCurrency;
    const exp = q.organization.currencyExponent;
    const fmt = (paise: bigint) => `${cur} ${MoneyHelper.paiseToDecimalString(paise, exp)}`;

    const buffer = await buildBrandedFinancialPdf({
      documentKind: 'QUOTATION',
      documentNumber: q.quotationNumber,
      statusLabel: `${q.status} (ESTIMATE ONLY)`,
      issueDate: formatDateIso(q.issueDate),
      dueDate: formatDateIso(q.expiryDate),
      legalBusinessName: q.legalEntity.legalName || q.organization.name,
      businessAddress: q.branch.address,
      branchName: q.branch.name,
      gstin: q.legalEntity.gstin,
      customerName: q.contact.fullName,
      customerCode: q.contact.contactCode,
      customerContact: q.contact.displayPhone || q.contact.email,
      lines: q.lines.map((l) => ({
        item: l.description,
        qty: l.quantity.toString(),
        unitPrice: fmt(l.unitPricePaise),
        tax: fmt(l.taxPaise),
        total: fmt(l.lineTotalPaise),
      })),
      summaryRows: [
        { label: 'Subtotal', value: fmt(q.subtotalPaise) },
        ...(q.discountPaise > 0n ? [{ label: 'Discount', value: `-${fmt(q.discountPaise)}` }] : []),
        { label: 'Estimated Tax', value: fmt(q.taxTotalPaise) },
        { label: 'Quoted Total', value: fmt(q.grandTotalPaise), bold: true },
      ],
      footerNote:
        q.terms ||
        'Quotation valid until expiry date. Non-binding commercial proposal — not a tax invoice.',
    });

    return { filename: `${q.quotationNumber}.pdf`, buffer };
  }

  // =========================================================================
  // IDEMPOTENT CONCURRENCY-SAFE LEAD CONVERSION WORKFLOW
  // =========================================================================

  async convertLead(
    organizationId: string,
    actorUserId: string,
    leadId: string,
    dto: ConvertCrmLeadDto,
    ownerCtx?: OwnerResolvedContext,
  ) {
    const replay = await this.prisma.crmLeadConversion.findUnique({
      where: {
        organizationId_idempotencyKey: {
          organizationId,
          idempotencyKey: dto.idempotencyKey,
        },
      },
    });
    if (replay) {
      const org = await this.prisma.organization.findUniqueOrThrow({ where: { id: organizationId } });
      return {
        idempotentReplay: true,
        conversion: {
          ...replay,
          commercialAmount: toMoney(
            replay.commercialAmountPaise,
            org.baseCurrency,
            org.currencyExponent,
          ),
          commercialAmountPaise: undefined,
        },
      };
    }

    const { organization, legalEntity } = await this.setupService.resolveEntity(
      organizationId,
      dto.legalEntityId,
    );

    const lead = await this.prisma.crmLeadRecord.findFirst({
      where: { id: leadId, organizationId },
      include: {
        contact: { include: { consents: { take: 1 } } },
        currentStage: true,
      },
    });
    if (!lead) throw new NotFoundException('Lead not found.');
    const branchId = dto.branchId ?? lead.branchId;
    if (ownerCtx) resolveEffectiveBranchFilter(ownerCtx, branchId, false);

    if (lead.status === 'MERGED' || lead.status === 'ARCHIVED') {
      throw new ConflictException(`Cannot convert lead in status ${lead.status}.`);
    }
    if (lead.status === 'CONVERTED') {
      throw new ConflictException('Lead is already CONVERTED under a different idempotency key.');
    }

    let quotation: Awaited<ReturnType<typeof this.prisma.crmQuotation.findFirst<{ include: { lines: true } }>>> = null;
    if (dto.quotationId) {
      quotation = await this.prisma.crmQuotation.findFirst({
        where: { id: dto.quotationId, organizationId },
        include: { lines: { orderBy: { lineOrder: 'asc' } } },
      });
      if (!quotation) throw new NotFoundException('Quotation not found.');
      if (quotation.status === 'REJECTED' || quotation.status === 'EXPIRED' || quotation.status === 'CONVERTED') {
        throw new ConflictException(`Quotation ${quotation.quotationNumber} is ${quotation.status}.`);
      }
      if (quotation.discountRequiresApproval && quotation.status === 'DRAFT') {
        throw new ConflictException('Discounted quotation must be approved before conversion.');
      }
    }

    // Step 1: Create or link billing Customer
    let customerId = dto.existingCustomerId ?? lead.customerId ?? lead.contact.customerId ?? null;
    if (customerId) {
      const existingCust = await this.prisma.customer.findFirst({
        where: { id: customerId, organizationId },
      });
      if (!existingCust) throw new NotFoundException('Referenced existingCustomerId not found.');
    } else {
      const custRes = await this.clientsPlans.createCustomer(organizationId, actorUserId, {
        homeBranchId: branchId,
        fullName: lead.fullName || lead.contact.fullName || lead.leadNumber,
        phone: lead.displayPhone ?? lead.contact.displayPhone ?? undefined,
        email: lead.email ?? lead.contact.email ?? undefined,
        joiningDate: dto.startDate,
        membershipInterest: lead.membershipInterest ?? undefined,
        assignedTrainerUserId: dto.assignedTrainerUserId ?? undefined,
        preferredContact: lead.preferredChannel,
        communicationConsent:
          !lead.contact.consents[0]?.globalOptOut &&
          Boolean(
            lead.contact.consents[0]?.operationalOptIn ||
              lead.contact.consents[0]?.promotionalOptIn ||
              lead.contact.consents[0]?.paymentNoticesOptIn,
          ),
        notes: `Converted from CRM Lead ${lead.leadNumber}`,
      });
      customerId = custRes.customer.id;
      await this.prisma.$transaction([
        this.prisma.crmContact.update({
          where: { id: lead.contactId },
          data: { customerId },
        }),
        this.prisma.crmLeadRecord.update({
          where: { id: lead.id },
          data: { customerId },
        }),
      ]);
    }

    // Step 2: Create Commercial Contract + Invoice
    let membershipContractId: string | null = null;
    let ptContractId: string | null = null;
    let invoiceId: string | null = null;
    let commercialAmountPaise = 0n;
    const resolvedPlanId =
      dto.membershipPlanId ??
      quotation?.lines.find((l) => l.membershipPlanId)?.membershipPlanId ??
      undefined;
    const resolvedPackageId =
      dto.trainingPackageId ??
      quotation?.lines.find((l) => l.trainingPackageId)?.trainingPackageId ??
      undefined;

    if (dto.conversionKind === 'MEMBERSHIP') {
      if (!resolvedPlanId) {
        throw new BadRequestException('membershipPlanId is required for MEMBERSHIP conversion.');
      }

      const plan = await this.prisma.membershipPlan.findFirst({
        where: { id: resolvedPlanId, legalEntityId: legalEntity.id, isActive: true },
        include: { taxCode: true },
      });
      if (!plan) throw new NotFoundException('Membership plan not found in entity.');

      // If discounted/custom quotation overrides standard plan pricing, build contract first then custom invoice
      const hasCustomQuote = Boolean(quotation && quotation.lines.length > 0 && quotation.discountPaise > 0n);

      const contractRes = await this.clientsPlans.createMembershipContract(
        organizationId,
        actorUserId,
        {
          legalEntityId: legalEntity.id,
          branchId,
          customerId,
          planId: plan.id,
          startDate: dto.startDate,
          createDraftInvoice: !hasCustomQuote,
        },
        ownerCtx,
      );
      membershipContractId = contractRes.contract.id;

      if (hasCustomQuote && quotation) {
        const revCode = await this.setupService.resolvePostingAccountCodeTx(
          this.prisma,
          organizationId,
          legalEntity.id,
          'MEMBERSHIP_DEFERRED_INVOICE',
          'CREDIT',
          '4010',
        );
        const revAcct = await this.prisma.account.findFirst({
          where: { legalEntityId: legalEntity.id, code: revCode },
        });
        const defMonths =
          plan.recognitionPolicy !== 'IMMEDIATE'
            ? (plan.durationMonths ?? Math.max(1, Math.round(plan.durationDays / 30)))
            : undefined;
        const createdInv = await this.billing.createInvoice(
          organizationId,
          actorUserId,
          {
            legalEntityId: legalEntity.id,
            branchId,
            customerId,
            membershipContractId,
            invoiceType: 'MEMBERSHIP',
            issueDate: dto.startDate,
            serviceStartDate: dto.startDate,
            serviceEndDate: contractRes.contract.endDate,
            dueDate: dto.startDate,
            idempotencyKey: `conv-inv:${dto.idempotencyKey}`,
            postImmediately: dto.postInvoice !== false,
            notes: `CRM Conversion ${lead.leadNumber} / ${quotation.quotationNumber}`,
            lines: quotation.lines.map((ql) => ({
              description: ql.description,
              accountId: revAcct?.id,
              deferRevenue: ql.itemType === 'MEMBERSHIP_PLAN' && plan.recognitionPolicy !== 'IMMEDIATE',
              deferralMonths: ql.itemType === 'MEMBERSHIP_PLAN' ? defMonths : undefined,
              quantity: ql.quantity.toString(),
              unitPricePaiseStr: ql.unitPricePaise.toString(),
              discountPaiseStr: ql.discountPaise.toString(),
              taxCodeId: ql.taxCodeId ?? undefined,
              taxMode: ql.taxMode,
            })),
          },
          ownerCtx,
        );
        invoiceId = createdInv.invoice.id;
        commercialAmountPaise = MoneyHelper.parseMinorUnitsInput(
          createdInv.invoice.grandTotal.amountPaiseStr,
        );
      } else if (contractRes.draftInvoice) {
        invoiceId = contractRes.draftInvoice.id;
        commercialAmountPaise = MoneyHelper.parseMinorUnitsInput(
          contractRes.draftInvoice.grandTotal.amountPaiseStr,
        );
        if (dto.postInvoice !== false) {
          const postedInv = await this.billing.postInvoice(
            organizationId,
            actorUserId,
            invoiceId,
            ownerCtx,
          );
          commercialAmountPaise = MoneyHelper.parseMinorUnitsInput(postedInv.grandTotal.amountPaiseStr);
        }
      }
    } else if (dto.conversionKind === 'PT_PACKAGE') {
      if (!resolvedPackageId) {
        throw new BadRequestException('trainingPackageId is required for PT_PACKAGE conversion.');
      }
      const ptRes = await this.ptOperations.purchasePtPackage(
        organizationId,
        actorUserId,
        {
          legalEntityId: legalEntity.id,
          branchId,
          customerId,
          packageId: resolvedPackageId,
          assignedTrainerUserId: dto.assignedTrainerUserId,
          startDate: dto.startDate,
          postInvoiceImmediately: dto.postInvoice !== false,
        },
        ownerCtx,
      );
      ptContractId = ptRes.id;
      invoiceId = ptRes.invoiceId ?? null;
      commercialAmountPaise = MoneyHelper.parseMinorUnitsInput(ptRes.price.amountPaiseStr);
    } else {
      // INVOICE_ONLY
      const linesInput =
        quotation?.lines?.map((ql) => ({
          description: ql.description,
          quantity: ql.quantity.toString(),
          unitPricePaiseStr: ql.unitPricePaise.toString(),
          discountPaiseStr: ql.discountPaise.toString(),
          taxCodeId: ql.taxCodeId ?? undefined,
          taxMode: ql.taxMode,
        })) ?? [
          {
            description: `${lead.membershipInterest || 'Gym Services'} — ${lead.leadNumber}`,
            quantity: '1',
            unitPricePaiseStr: (lead.estimatedValuePaise > 0n ? lead.estimatedValuePaise : 0n).toString(),
          },
        ];

      const invRes = await this.billing.createInvoice(
        organizationId,
        actorUserId,
        {
          legalEntityId: legalEntity.id,
          branchId,
          customerId,
          invoiceType: 'CUSTOM_SERVICE',
          issueDate: dto.startDate,
          dueDate: dto.startDate,
          idempotencyKey: `conv-inv:${dto.idempotencyKey}`,
          postImmediately: dto.postInvoice !== false,
          lines: linesInput,
        },
        ownerCtx,
      );
      invoiceId = invRes.invoice.id;
      commercialAmountPaise = MoneyHelper.parseMinorUnitsInput(
        invRes.invoice.grandTotal.amountPaiseStr,
      );
    }

    // Step 3: Optional initial payment allocation
    let paymentStatus = 'UNPAID';
    if (dto.initialPaymentPaiseStr && dto.financialAccountId && invoiceId) {
      const initPayPaise = MoneyHelper.parseMinorUnitsInput(dto.initialPaymentPaiseStr);
      if (initPayPaise > 0n) {
        const payRes = await this.billing.recordPayment(
          organizationId,
          actorUserId,
          {
            legalEntityId: legalEntity.id,
            branchId,
            customerId,
            financialAccountId: dto.financialAccountId,
            paymentMethod: dto.initialPaymentMethod ?? 'UPI',
            paymentDate: dto.startDate,
            amountPaiseStr: initPayPaise.toString(),
            verifyImmediately: ownerCtx ? ownerCtx.permissions.includes('PAYMENT_VERIFY') : true,
            idempotencyKey: `conv-pay:${dto.idempotencyKey}`,
            allocations: [{ invoiceId, amountPaiseStr: initPayPaise.toString() }],
          },
          ownerCtx,
        );
        const invAfter = await this.prisma.invoice.findUnique({ where: { id: invoiceId } });
        paymentStatus = invAfter?.paymentStatus ?? payRes.payment.status;
      }
    } else if (invoiceId) {
      const invNow = await this.prisma.invoice.findUnique({ where: { id: invoiceId } });
      paymentStatus = invNow?.paymentStatus ?? 'UNPAID';
    }

    // Step 4: Atomically transition Lead -> WON, Quotation -> CONVERTED, Deal -> WON, insert CrmLeadConversion
    const finalized = await this.prisma.$transaction(async (tx) => {
      const wonStage = await tx.crmPipelineStage.findFirst({
        where: {
          organizationId,
          pipelineId: lead.pipelineId,
          category: 'WON',
          isArchived: false,
        },
        orderBy: { displayOrder: 'asc' },
      });
      if (!wonStage) throw new ConflictException('Pipeline has no active WON stage.');

      await this.pipelines.moveLeadStage(
        organizationId,
        actorUserId,
        lead.id,
        {
          toStageId: wonStage.id,
          reason: `Converted (${dto.conversionKind})`,
        },
        ownerCtx,
        { allowDirectWonConversion: true, internalTx: tx },
      );

      if (dto.dealId) {
        const deal = await tx.crmDeal.findFirst({ where: { id: dto.dealId, organizationId } });
        if (deal) {
          const dealWonStage = await tx.crmPipelineStage.findFirst({
            where: { organizationId, pipelineId: deal.pipelineId, category: 'WON', isArchived: false },
          });
          await tx.crmDeal.update({
            where: { id: deal.id },
            data: {
              customerId,
              status: 'WON',
              wonAt: new Date(),
              ...(dealWonStage ? { currentStageId: dealWonStage.id } : {}),
              version: { increment: 1 },
            },
          });
        }
      }

      if (quotation) {
        await tx.crmQuotation.update({
          where: { id: quotation.id },
          data: {
            customerId,
            status: 'CONVERTED',
            convertedInvoiceId: invoiceId,
          },
        });
      }

      const conv = await tx.crmLeadConversion.create({
        data: {
          organizationId,
          legalEntityId: legalEntity.id,
          idempotencyKey: dto.idempotencyKey,
          leadId: lead.id,
          dealId: dto.dealId ?? null,
          contactId: lead.contactId,
          customerId,
          quotationId: quotation?.id ?? null,
          membershipPlanId: resolvedPlanId ?? null,
          membershipContractId,
          trainingPackageId: resolvedPackageId ?? null,
          ptContractId,
          invoiceId,
          originalSource: lead.originalSource,
          assignedEmployeeId: lead.assignedToUserId,
          status: 'COMPLETED',
          commercialAmountPaise,
          paymentStatus,
          convertedByUserId: actorUserId,
        },
      });

      await tx.crmActivity.create({
        data: {
          organizationId,
          contactId: lead.contactId,
          leadId: lead.id,
          dealId: dto.dealId ?? null,
          customerId,
          kind: 'CONVERSION',
          summary: `Lead converted (${dto.conversionKind}) -> Invoice created`,
          detail: `Customer ${customerId}, Contract ${membershipContractId ?? ptContractId ?? '-'}, Invoice ${invoiceId ?? '-'}`,
          systemSource: 'FINANCE',
          actorUserId,
        },
      });

      return conv;
    });

    await this.auditService.record({
      organizationId,
      branchId,
      actorUserId,
      action: 'CRM_LEAD_CONVERTED',
      resourceType: 'CRM_LEAD_CONVERSION',
      resourceId: finalized.id,
      metadata: {
        leadId,
        customerId,
        membershipContractId,
        ptContractId,
        invoiceId,
      },
    });

    return {
      idempotentReplay: false,
      conversion: {
        id: finalized.id,
        idempotencyKey: finalized.idempotencyKey,
        leadId: finalized.leadId,
        contactId: finalized.contactId,
        customerId: finalized.customerId,
        quotationId: finalized.quotationId,
        membershipPlanId: finalized.membershipPlanId,
        membershipContractId: finalized.membershipContractId,
        trainingPackageId: finalized.trainingPackageId,
        ptContractId: finalized.ptContractId,
        invoiceId: finalized.invoiceId,
        paymentStatus: finalized.paymentStatus,
        status: finalized.status,
        commercialAmount: toMoney(
          finalized.commercialAmountPaise,
          organization.baseCurrency,
          organization.currencyExponent,
        ),
        convertedAt: finalized.convertedAt.toISOString(),
      },
    };
  }
}
