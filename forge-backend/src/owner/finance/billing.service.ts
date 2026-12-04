import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  InvoicePaymentStatus,
  InvoiceType,
  JournalSourceType,
  Prisma,
  TaxMode,
} from '@prisma/client';
import { MoneyHelper } from '../../common/money/money.helper';
import { PrismaService } from '../../prisma/prisma.service';
import { AccountingPostingService } from '../accounting/accounting-posting.service';
import { AccountingSetupService } from '../accounting/accounting-setup.service';
import { JournalEngineService } from '../accounting/journal-engine.service';
import { OwnerAuditService } from '../audit/owner-audit.service';
import { cancelObsoleteSourceCommJobsTx } from '../communication/communication-lifecycle.util';
import { MockMessagingProvider } from '../messaging/mock-messaging.provider';
import { OwnerResolvedContext } from '../rbac/owner-rbac.decorator';
import { AttachmentsService } from './attachments.service';
import { ClientsPlansService } from './clients-plans.service';
import {
  AllocatePaymentDto,
  CreateCreditNoteDto,
  CreateInvoiceDto,
  CreateRefundDto,
  RecordPaymentDto,
  VerifyPaymentDto,
} from './finance.dto';
import {
  allocateOperationalNumberTx,
  assertBranchInEntityTx,
  formatDateIso,
  parseIsoDateStrict,
  resolveEffectiveBranchFilter,
  toMoney,
} from './finance.helpers';
import { buildBrandedFinancialPdf } from './pdf-generator.util';
import { buildUpiPayUri, generateQrCode } from './qr-svg.util';

@Injectable()
export class BillingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly setupService: AccountingSetupService,
    private readonly postingService: AccountingPostingService,
    private readonly journalEngine: JournalEngineService,
    private readonly auditService: OwnerAuditService,
    private readonly clientsService: ClientsPlansService,
    private readonly attachmentsService: AttachmentsService,
    private readonly messagingProvider: MockMessagingProvider,
  ) {}

  private defaultRevenueCodeForInvoiceType(t: InvoiceType): string {
    switch (t) {
      case 'PERSONAL_TRAINING':
        return '4020';
      case 'GROUP_CLASS':
        return '4030';
      case 'REGISTRATION':
        return '4050';
      default:
        return '4010';
    }
  }

  private parseQtyToMilliUnits(rawQty: string): number {
    const trimmed = rawQty.trim();
    const parts = trimmed.split('.');
    const frac = parts[1] ?? '';
    if (frac.length > 3) {
      throw new BadRequestException(
        `Quantity "${rawQty}" supports up to 3 decimal places.`,
      );
    }
    const scaled = MoneyHelper.decimalStringToPaise(trimmed, 3);
    if (scaled <= 0n) {
      throw new BadRequestException('Quantity must be greater than zero.');
    }
    return Number(scaled);
  }

  async createInvoice(
    organizationId: string,
    actorUserId: string,
    dto: CreateInvoiceDto,
    ownerCtx?: OwnerResolvedContext,
  ) {
    const { organization, legalEntity } = await this.setupService.resolveEntity(
      organizationId,
      dto.legalEntityId,
    );
    if (ownerCtx) {
      resolveEffectiveBranchFilter(ownerCtx, dto.branchId, false);
      if (
        dto.postImmediately &&
        !ownerCtx.permissions.includes('INVOICE_POST')
      ) {
        throw new ForbiddenException(
          'Your role lacks INVOICE_POST permission; save as DRAFT instead.',
        );
      }
    }

    if (dto.idempotencyKey) {
      const replay = await this.prisma.invoice.findUnique({
        where: {
          legalEntityId_idempotencyKey: {
            legalEntityId: legalEntity.id,
            idempotencyKey: dto.idempotencyKey,
          },
        },
        include: this.invoiceInclude(),
      });
      if (replay) {
        return {
          idempotentReplay: true,
          invoice: this.serializeInvoice(
            replay,
            organization.baseCurrency,
            organization.currencyExponent,
          ),
        };
      }
    }

    const created = await this.prisma.$transaction((tx) =>
      this.createInvoiceInTx(tx, organization.id, legalEntity.id, actorUserId, dto),
    );

    await this.auditService.record({
      organizationId: organization.id,
      branchId: created.branchId,
      actorUserId,
      action: dto.postImmediately ? 'INVOICE_CREATED_AND_POSTED' : 'INVOICE_DRAFT_CREATED',
      resourceType: 'INVOICE',
      resourceId: created.id,
      metadata: {
        draftNumber: created.draftNumber,
        invoiceNumber: created.invoiceNumber,
        grandTotalPaiseStr: created.grandTotalPaise.toString(),
      },
    });

    return {
      idempotentReplay: false,
      invoice: this.serializeInvoice(
        created,
        organization.baseCurrency,
        organization.currencyExponent,
      ),
    };
  }

  async createInvoiceInTx(
    tx: Prisma.TransactionClient,
    organizationId: string,
    legalEntityId: string,
    actorUserId: string,
    dto: CreateInvoiceDto,
  ) {
    const organization = await tx.organization.findUniqueOrThrow({
      where: { id: organizationId },
    });
    await assertBranchInEntityTx(tx, organization.id, legalEntityId, dto.branchId);

    const customer = await tx.customer.findFirst({
      where: { id: dto.customerId, organizationId: organization.id },
    });
    if (!customer) throw new NotFoundException('Customer not found.');

    if (dto.membershipContractId) {
      const contract = await tx.membershipContract.findFirst({
        where: {
          id: dto.membershipContractId,
          legalEntityId,
          customerId: customer.id,
        },
      });
      if (!contract) {
        throw new BadRequestException(
          'Membership contract does not belong to this customer and entity.',
        );
      }
    }

    const taxCodes = await tx.taxCode.findMany({
      where: { legalEntityId, isActive: true },
    });
    const taxCodeById = new Map(taxCodes.map((tc) => [tc.id, tc]));

    const entityAccounts = await tx.account.findMany({
      where: { legalEntityId, isActive: true, isGroup: false },
    });
    const acctById = new Map(entityAccounts.map((a) => [a.id, a]));
    const acctByCode = new Map(entityAccounts.map((a) => [a.code, a]));

    const defaultRevAcct = acctByCode.get(
      this.defaultRevenueCodeForInvoiceType(dto.invoiceType),
    );

    let subtotalPaise = 0n;
    let discountPaise = 0n;
    let taxTotalPaise = 0n;
    let grandTotalPaise = 0n;

    const preparedLines: Array<{
      lineOrder: number;
      description: string;
      accountId: string;
      deferRevenue: boolean;
      deferralMonths: number | null;
      quantity: Prisma.Decimal;
      unitPricePaise: bigint;
      discountPaise: bigint;
      taxCodeId: string | null;
      taxMode: TaxMode;
      taxableBasePaise: bigint;
      cgstPaise: bigint;
      sgstPaise: bigint;
      igstPaise: bigint;
      taxPaise: bigint;
      lineTotalPaise: bigint;
    }> = [];

    for (let i = 0; i < dto.lines.length; i++) {
      const line = dto.lines[i];
      const qtyMilli = this.parseQtyToMilliUnits(line.quantity);
      const unitPricePaise = MoneyHelper.parseMinorUnitsInput(line.unitPricePaiseStr);
      const lineDisc = MoneyHelper.parseMinorUnitsInput(line.discountPaiseStr ?? '0');

      const acct = line.accountId
        ? acctById.get(line.accountId)
        : defaultRevAcct;
      if (!acct || (acct.accountType !== 'INCOME' && acct.subType !== 'DEFERRED_REVENUE')) {
        throw new BadRequestException(
          `Invoice line ${i + 1} must map to an active INCOME or DEFERRED_REVENUE ledger account.`,
        );
      }

      const taxMode = line.taxMode ?? TaxMode.NONE;
      const taxCode = line.taxCodeId ? taxCodeById.get(line.taxCodeId) : undefined;
      if (taxMode !== 'NONE' && !taxCode) {
        throw new BadRequestException(
          `Invoice line ${i + 1} requires a valid taxCodeId for taxMode ${taxMode}.`,
        );
      }

      const deferRev = Boolean(line.deferRevenue);
      const defMonths = deferRev ? (line.deferralMonths ?? 1) : null;

      let calc;
      try {
        calc = MoneyHelper.calculateLineTotals({
          quantityMilliUnits: qtyMilli,
          unitPricePaise,
          discountPaise: lineDisc,
          taxMode,
          taxRateBps: taxCode?.rateBps ?? 0,
        });
      } catch (err) {
        throw new BadRequestException((err as Error).message);
      }

      const isIntra = taxCode ? taxCode.isIntraStateSplit : true;
      const cgst = isIntra ? calc.cgstPaise : 0n;
      const sgst = isIntra ? calc.sgstPaise : 0n;
      const igst = isIntra ? 0n : calc.taxPaise;

      subtotalPaise += calc.taxableBasePaise;
      discountPaise += calc.discountPaise;
      taxTotalPaise += calc.taxPaise;
      grandTotalPaise += calc.totalPaise;

      preparedLines.push({
        lineOrder: i + 1,
        description: line.description.trim(),
        accountId: acct.id,
        deferRevenue: deferRev,
        deferralMonths: defMonths,
        quantity: new Prisma.Decimal(line.quantity.trim()),
        unitPricePaise,
        discountPaise: calc.discountPaise,
        taxCodeId: taxCode?.id ?? null,
        taxMode,
        taxableBasePaise: calc.taxableBasePaise,
        cgstPaise: cgst,
        sgstPaise: sgst,
        igstPaise: igst,
        taxPaise: calc.taxPaise,
        lineTotalPaise: calc.totalPaise,
      });
    }

    if (grandTotalPaise <= 0n) {
      throw new BadRequestException(
        'Invoice grand total must be greater than zero.',
      );
    }

    const draftNumber = await allocateOperationalNumberTx(
      tx,
      organization.id,
      legalEntityId,
      'INV_DRAFT',
      'DRAFT-INV',
    );

    const draft = await tx.invoice.create({
      data: {
        organizationId: organization.id,
        legalEntityId,
        branchId: dto.branchId,
        customerId: customer.id,
        membershipContractId: dto.membershipContractId ?? null,
        invoiceType: dto.invoiceType,
        draftNumber,
        status: 'DRAFT',
        paymentStatus: 'UNPAID',
        issueDate: parseIsoDateStrict(dto.issueDate),
        serviceStartDate: dto.serviceStartDate
          ? parseIsoDateStrict(dto.serviceStartDate)
          : parseIsoDateStrict(dto.issueDate),
        serviceEndDate: dto.serviceEndDate
          ? parseIsoDateStrict(dto.serviceEndDate)
          : null,
        dueDate: parseIsoDateStrict(dto.dueDate),
        currency: organization.baseCurrency,
        subtotalPaise,
        discountPaise,
        taxTotalPaise,
        grandTotalPaise,
        paidPaise: 0n,
        creditedPaise: 0n,
        outstandingPaise: grandTotalPaise,
        notes: dto.notes?.trim() || null,
        paymentTerms: dto.paymentTerms?.trim() || null,
        idempotencyKey: dto.idempotencyKey ?? null,
        createdByUserId: actorUserId,
        lines: { create: preparedLines },
      },
      include: this.invoiceInclude(),
    });

    if (dto.postImmediately) {
      return this.postInvoiceInternalTx(tx, draft.id, actorUserId);
    }
    return draft;
  }

  async postInvoice(
    organizationId: string,
    actorUserId: string,
    invoiceId: string,
    ownerCtx?: OwnerResolvedContext,
  ) {
    const existing = await this.prisma.invoice.findFirst({
      where: { id: invoiceId, organizationId },
    });
    if (!existing) throw new NotFoundException('Invoice not found.');
    if (ownerCtx) resolveEffectiveBranchFilter(ownerCtx, existing.branchId, false);
    if (existing.status === 'POSTED') {
      throw new ConflictException('Invoice is already posted.');
    }
    if (existing.status !== 'DRAFT' && existing.status !== 'APPROVED') {
      throw new ConflictException(
        `Cannot post invoice in status ${existing.status}.`,
      );
    }

    const posted = await this.prisma.$transaction((tx) =>
      this.postInvoiceInternalTx(tx, existing.id, actorUserId),
    );
    const org = await this.prisma.organization.findUniqueOrThrow({
      where: { id: organizationId },
    });

    await this.auditService.record({
      organizationId,
      branchId: posted.branchId,
      actorUserId,
      action: 'INVOICE_POSTED',
      resourceType: 'INVOICE',
      resourceId: posted.id,
      metadata: {
        invoiceNumber: posted.invoiceNumber,
        journalEntryId: posted.journalEntryId,
      },
    });

    return this.serializeInvoice(posted, org.baseCurrency, org.currencyExponent);
  }

  private async postInvoiceInternalTx(
    tx: Prisma.TransactionClient,
    invoiceId: string,
    actorUserId: string,
  ) {
    await tx.$queryRaw`SELECT id FROM "Invoice" WHERE id = ${invoiceId} FOR UPDATE`;
    const invoice = await tx.invoice.findUniqueOrThrow({
      where: { id: invoiceId },
      include: {
        organization: true,
        customer: true,
        lines: {
          orderBy: { lineOrder: 'asc' },
          include: { account: true, taxCode: true },
        },
      },
    });

    const invoiceNumber = await allocateOperationalNumberTx(
      tx,
      invoice.organizationId,
      invoice.legalEntityId,
      'INV',
      'INV',
    );

    const deferredAcct = await tx.account.findFirst({
      where: { legalEntityId: invoice.legalEntityId, code: '2110', isActive: true },
    });
    if (!deferredAcct) {
      throw new BadRequestException(
        'GL account 2110 (Unearned Revenue) missing from Chart of Accounts.',
      );
    }

    const glLines: Array<{
      accountCode: string;
      branchId: string;
      taxCodeId?: string | null;
      debitPaise?: bigint;
      creditPaise?: bigint;
      taxableBasePaise?: bigint;
      taxPaise?: bigint;
      description: string;
    }> = [
      {
        accountCode: '1100',
        branchId: invoice.branchId,
        debitPaise: invoice.grandTotalPaise,
        description: `${invoiceNumber} Receivable — ${invoice.customer.fullName}`,
      },
    ];

    let totalCgst = 0n;
    let totalSgst = 0n;
    let totalIgst = 0n;

    for (const line of invoice.lines) {
      if (line.taxableBasePaise > 0n) {
        if (line.deferRevenue) {
          glLines.push({
            accountCode: '2110',
            branchId: invoice.branchId,
            taxCodeId: line.taxCodeId,
            creditPaise: line.taxableBasePaise,
            taxableBasePaise: line.taxableBasePaise,
            taxPaise: line.taxPaise,
            description: `${invoiceNumber} Deferred: ${line.description}`,
          });
        } else {
          glLines.push({
            accountCode: line.account.code,
            branchId: invoice.branchId,
            taxCodeId: line.taxCodeId,
            creditPaise: line.taxableBasePaise,
            taxableBasePaise: line.taxableBasePaise,
            taxPaise: line.taxPaise,
            description: `${invoiceNumber} Revenue: ${line.description}`,
          });
        }
      }
      totalCgst += line.cgstPaise;
      totalSgst += line.sgstPaise;
      totalIgst += line.igstPaise;
    }

    if (totalCgst > 0n) {
      glLines.push({
        accountCode: '2210',
        branchId: invoice.branchId,
        creditPaise: totalCgst,
        description: `${invoiceNumber} Output CGST`,
      });
    }
    if (totalSgst > 0n) {
      glLines.push({
        accountCode: '2220',
        branchId: invoice.branchId,
        creditPaise: totalSgst,
        description: `${invoiceNumber} Output SGST`,
      });
    }
    if (totalIgst > 0n) {
      glLines.push({
        accountCode: '2230',
        branchId: invoice.branchId,
        creditPaise: totalIgst,
        description: `${invoiceNumber} Output IGST`,
      });
    }

    const posting = await this.postingService.postInternalEventInTx(tx, {
      organizationId: invoice.organizationId,
      legalEntityId: invoice.legalEntityId,
      actorUserId,
      branchId: invoice.branchId,
      sourceModule: 'BILLING_AR',
      sourceType: JournalSourceType.MEMBERSHIP_INVOICE,
      sourceEntityType: 'INVOICE',
      sourceEntityId: invoice.id,
      documentNumber: invoiceNumber,
      idempotencyKey: `invoice-post:${invoice.id}`,
      postingDate: formatDateIso(invoice.issueDate),
      description: `Invoice ${invoiceNumber} for ${invoice.customer.fullName}`,
      referenceNumber: invoiceNumber,
      lines: glLines,
    });

    // Build deferred recognition schedule for every line flagged deferRevenue=true
    const startRef = invoice.serviceStartDate ?? invoice.issueDate;
    for (const line of invoice.lines) {
      if (!line.deferRevenue || line.taxableBasePaise <= 0n) continue;
      const months = Math.max(1, line.deferralMonths ?? 1);
      const slices = MoneyHelper.allocateEvenlyPaise(line.taxableBasePaise, months);
      const endRef = new Date(
        Date.UTC(
          startRef.getUTCFullYear(),
          startRef.getUTCMonth() + months,
          0,
        ),
      );

      await tx.revenueRecognitionSchedule.create({
        data: {
          organizationId: invoice.organizationId,
          legalEntityId: invoice.legalEntityId,
          invoiceId: invoice.id,
          invoiceLineId: line.id,
          startDate: startRef,
          endDate: endRef,
          method: 'MONTHLY_PRORATED',
          totalRecognizablePaise: line.taxableBasePaise,
          recognizedPaise: 0n,
          remainingDeferredPaise: line.taxableBasePaise,
          deferredAccountId: deferredAcct.id,
          revenueAccountId: line.accountId,
          status: 'ACTIVE',
          installments: {
            create: slices.map((amt, idx) => ({
              periodNumber: idx + 1,
              recognitionDate: new Date(
                Date.UTC(
                  startRef.getUTCFullYear(),
                  startRef.getUTCMonth() + idx,
                  startRef.getUTCDate(),
                ),
              ),
              amountPaise: amt,
              status: 'PENDING',
            })),
          },
        },
      });
    }

    // Optional UPI URI snapshot if entity already configured a UPI VPA on a bank account
    let upiSnapshot: string | null = null;
    const upiBank = await tx.bankAccountProfile.findFirst({
      where: {
        legalEntityId: invoice.legalEntityId,
        isActive: true,
        upiId: { not: null },
      },
      orderBy: { isDefaultForReceipts: 'desc' },
    });
    if (upiBank?.upiId) {
      upiSnapshot = buildUpiPayUri({
        upiId: upiBank.upiId,
        payeeName:
          upiBank.upiPayeeName ||
          invoice.organization.legalBusinessName ||
          invoice.organization.name,
        amountPaise: invoice.outstandingPaise,
        currencyExponent: invoice.organization.currencyExponent,
        transactionRef: invoiceNumber,
        note: `Invoice ${invoiceNumber} — ${invoice.customer.customerCode}`,
      });
    }

    return tx.invoice.update({
      where: { id: invoice.id },
      data: {
        invoiceNumber,
        status: 'POSTED',
        journalEntryId: posting.journal.id,
        upiUriSnapshot: upiSnapshot,
        approvedByUserId: actorUserId,
        postedByUserId: actorUserId,
        postedAt: new Date(),
      },
      include: this.invoiceInclude(),
    });
  }

  async cancelInvoice(
    organizationId: string,
    actorUserId: string,
    invoiceId: string,
    reversalDate: string,
    reason: string,
  ) {
    const cancelled = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Invoice" WHERE id = ${invoiceId} FOR UPDATE`;
      const existing = await tx.invoice.findFirst({
        where: { id: invoiceId, organizationId },
        include: { revSchedules: true },
      });
      if (!existing) throw new NotFoundException('Invoice not found.');
      if (existing.status === 'CANCELLED') {
        throw new ConflictException('Invoice is already cancelled.');
      }
      if (existing.paidPaise > 0n || existing.creditedPaise > 0n) {
        throw new ConflictException(
          'Cannot cancel an invoice that already has payments or credit notes; issue a Credit Note instead.',
        );
      }

      let reversalJournalId: string | null = null;
      if (existing.status === 'POSTED' && existing.journalEntryId) {
        const rev = await this.journalEngine.reverseJournalInTx(
          tx,
          organizationId,
          actorUserId,
          existing.journalEntryId,
          { reversalDate, reason },
        );
        reversalJournalId = rev.postedRev.id;

        for (const sched of existing.revSchedules) {
          if (sched.recognizedPaise > 0n) {
            throw new ConflictException(
              'Cannot cancel invoice after deferred revenue has already been recognized; issue a Credit Note.',
            );
          }
          await tx.revenueRecognitionInstallment.updateMany({
            where: { scheduleId: sched.id, status: 'PENDING' },
            data: { status: 'CANCELLED' },
          });
          await tx.revenueRecognitionSchedule.update({
            where: { id: sched.id },
            data: { status: 'CANCELLED', remainingDeferredPaise: 0n },
          });
        }
      }

      const updated = await tx.invoice.update({
        where: { id: existing.id },
        data: {
          status: 'CANCELLED',
          outstandingPaise: 0n,
          reversalJournalId,
          cancelledAt: new Date(),
          cancellationReason: reason.trim(),
        },
        include: this.invoiceInclude(),
      });

      await cancelObsoleteSourceCommJobsTx(
        tx,
        organizationId,
        'INVOICE_REMINDER',
        existing.id,
        'Invoice cancelled cleanly.',
      );

      if (updated.membershipContractId) {
        await this.clientsService.syncContractActivationFromInvoicesTx(
          tx,
          updated.membershipContractId,
        );
      }
      return updated;
    });

    const org = await this.prisma.organization.findUniqueOrThrow({
      where: { id: organizationId },
    });
    await this.auditService.record({
      organizationId,
      branchId: cancelled.branchId,
      actorUserId,
      action: 'INVOICE_CANCELLED',
      resourceType: 'INVOICE',
      resourceId: cancelled.id,
      reason: reason.trim(),
    });
    return this.serializeInvoice(cancelled, org.baseCurrency, org.currencyExponent);
  }

  async listInvoices(
    organizationId: string,
    filters: {
      legalEntityId?: string;
      branchId?: string;
      status?: string;
      paymentStatus?: string;
      customerId?: string;
      q?: string;
    },
    ownerCtx?: OwnerResolvedContext,
  ) {
    const { organization, legalEntity } = await this.setupService.resolveEntity(
      organizationId,
      filters.legalEntityId,
    );
    const branchId = ownerCtx
      ? resolveEffectiveBranchFilter(ownerCtx, filters.branchId, true)
      : filters.branchId;

    const invoices = await this.prisma.invoice.findMany({
      where: {
        legalEntityId: legalEntity.id,
        ...(branchId ? { branchId } : {}),
        ...(filters.status
          ? { status: filters.status as Prisma.EnumInvoiceStatusFilter }
          : {}),
        ...(filters.paymentStatus
          ? {
              paymentStatus:
                filters.paymentStatus as Prisma.EnumInvoicePaymentStatusFilter,
            }
          : {}),
        ...(filters.customerId ? { customerId: filters.customerId } : {}),
        ...(filters.q?.trim()
          ? {
              OR: [
                { invoiceNumber: { contains: filters.q.trim(), mode: 'insensitive' } },
                { draftNumber: { contains: filters.q.trim(), mode: 'insensitive' } },
                {
                  customer: {
                    OR: [
                      { fullName: { contains: filters.q.trim(), mode: 'insensitive' } },
                      { customerCode: { contains: filters.q.trim(), mode: 'insensitive' } },
                    ],
                  },
                },
              ],
            }
          : {}),
      },
      include: this.invoiceInclude(),
      orderBy: [{ issueDate: 'desc' }, { createdAt: 'desc' }],
      take: 200,
    });

    return {
      legalEntityId: legalEntity.id,
      invoices: invoices.map((i) =>
        this.serializeInvoice(
          i,
          organization.baseCurrency,
          organization.currencyExponent,
        ),
      ),
    };
  }

  async getInvoice(organizationId: string, invoiceId: string) {
    const inv = await this.prisma.invoice.findFirst({
      where: { id: invoiceId, organizationId },
      include: {
        ...this.invoiceInclude(),
        organization: true,
        allocations: {
          where: { status: 'ACTIVE' },
          include: {
            payment: {
              select: {
                id: true,
                paymentNumber: true,
                paymentDate: true,
                paymentMethod: true,
                receipt: { select: { receiptNumber: true } },
              },
            },
          },
        },
        revSchedules: {
          include: {
            revenueAccount: { select: { code: true, name: true } },
            installments: { orderBy: { periodNumber: 'asc' } },
          },
        },
      },
    });
    if (!inv) throw new NotFoundException('Invoice not found.');
    const cur = inv.organization.baseCurrency;
    const exp = inv.organization.currencyExponent;

    return {
      ...this.serializeInvoice(inv, cur, exp),
      allocations: inv.allocations.map((a) => ({
        id: a.id,
        paymentId: a.paymentId,
        paymentNumber: a.payment.paymentNumber,
        receiptNumber: a.payment.receipt?.receiptNumber ?? null,
        paymentDate: formatDateIso(a.payment.paymentDate),
        paymentMethod: a.payment.paymentMethod,
        amount: toMoney(a.amountPaise, cur, exp),
      })),
      revenueSchedules: inv.revSchedules.map((s) => ({
        id: s.id,
        status: s.status,
        revenueAccount: s.revenueAccount,
        totalRecognizable: toMoney(s.totalRecognizablePaise, cur, exp),
        recognized: toMoney(s.recognizedPaise, cur, exp),
        remainingDeferred: toMoney(s.remainingDeferredPaise, cur, exp),
        installments: s.installments.map((inst) => ({
          id: inst.id,
          periodNumber: inst.periodNumber,
          recognitionDate: formatDateIso(inst.recognitionDate),
          amount: toMoney(inst.amountPaise, cur, exp),
          status: inst.status,
          journalEntryId: inst.journalEntryId,
        })),
      })),
    };
  }

  async listRevenueSchedules(organizationId: string, legalEntityId?: string) {
    const { organization, legalEntity } = await this.setupService.resolveEntity(
      organizationId,
      legalEntityId,
    );
    const cur = organization.baseCurrency;
    const exp = organization.currencyExponent;

    const schedules = await this.prisma.revenueRecognitionSchedule.findMany({
      where: { legalEntityId: legalEntity.id },
      include: {
        invoice: {
          select: {
            id: true,
            invoiceNumber: true,
            draftNumber: true,
            customer: { select: { id: true, customerCode: true, fullName: true } },
          },
        },
        revenueAccount: { select: { code: true, name: true } },
        installments: { orderBy: { periodNumber: 'asc' } },
      },
      orderBy: [{ status: 'asc' }, { startDate: 'desc' }],
      take: 200,
    });

    return schedules.map((s) => ({
      id: s.id,
      invoice: s.invoice,
      revenueAccount: s.revenueAccount,
      startDate: formatDateIso(s.startDate),
      endDate: formatDateIso(s.endDate),
      method: s.method,
      status: s.status,
      totalRecognizable: toMoney(s.totalRecognizablePaise, cur, exp),
      recognized: toMoney(s.recognizedPaise, cur, exp),
      remainingDeferred: toMoney(s.remainingDeferredPaise, cur, exp),
      installments: s.installments.map((i) => ({
        id: i.id,
        periodNumber: i.periodNumber,
        recognitionDate: formatDateIso(i.recognitionDate),
        amount: toMoney(i.amountPaise, cur, exp),
        status: i.status,
        journalEntryId: i.journalEntryId,
      })),
    }));
  }

  async recognizeDueInstallments(
    organizationId: string,
    actorUserId: string,
    params: {
      legalEntityId?: string;
      scheduleId?: string;
      installmentId?: string;
      upToDate?: string;
    },
  ) {
    const { organization, legalEntity } = await this.setupService.resolveEntity(
      organizationId,
      params.legalEntityId,
    );
    const upToIso = params.upToDate ?? formatDateIso(new Date());
    const upToDate = parseIsoDateStrict(upToIso);
    const cur = organization.baseCurrency;
    const exp = organization.currencyExponent;

    const candidates = await this.prisma.revenueRecognitionInstallment.findMany({
      where: {
        status: 'PENDING',
        ...(params.installmentId
          ? { id: params.installmentId }
          : { recognitionDate: { lte: upToDate } }),
        schedule: {
          legalEntityId: legalEntity.id,
          status: 'ACTIVE',
          ...(params.scheduleId ? { id: params.scheduleId } : {}),
        },
      },
      orderBy: [{ recognitionDate: 'asc' }, { periodNumber: 'asc' }],
    });

    const recognizedResults: Array<{
      installmentId: string;
      scheduleId: string;
      invoiceNumber: string;
      recognitionDate: string;
      amount: ReturnType<typeof toMoney>;
      journalEntryId: string;
    }> = [];

    for (const c of candidates) {
      const done = await this.prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM "RevenueRecognitionSchedule" WHERE id = ${c.scheduleId} FOR UPDATE`;
        await tx.$queryRaw`SELECT id FROM "RevenueRecognitionInstallment" WHERE id = ${c.id} FOR UPDATE`;

        const inst = await tx.revenueRecognitionInstallment.findUniqueOrThrow({
          where: { id: c.id },
          include: {
            schedule: {
              include: {
                invoice: true,
                deferredAccount: true,
                revenueAccount: true,
              },
            },
          },
        });
        if (inst.status !== 'PENDING' || inst.schedule.status !== 'ACTIVE') {
          return null;
        }
        if (inst.amountPaise <= 0n) return null;

        const postIso = formatDateIso(inst.recognitionDate);
        const posting = await this.postingService.postInternalEventInTx(tx, {
          organizationId: organization.id,
          legalEntityId: legalEntity.id,
          actorUserId,
          branchId: inst.schedule.invoice.branchId,
          sourceModule: 'REVENUE_RECOGNITION',
          sourceType: JournalSourceType.REVENUE_RECOGNITION,
          sourceEntityType: 'REV_RECOGNITION_INSTALLMENT',
          sourceEntityId: inst.id,
          documentNumber: `${inst.schedule.invoice.invoiceNumber ?? inst.schedule.invoice.draftNumber}-P${inst.periodNumber}`,
          idempotencyKey: `rev-rec:${inst.id}`,
          postingDate: postIso,
          description: `Deferred Revenue Recognition ${inst.schedule.invoice.invoiceNumber ?? inst.schedule.invoice.draftNumber} (Period ${inst.periodNumber})`,
          referenceNumber: inst.schedule.invoice.invoiceNumber ?? undefined,
          lines: [
            {
              accountCode: inst.schedule.deferredAccount.code,
              branchId: inst.schedule.invoice.branchId,
              debitPaise: inst.amountPaise,
              description: `Release deferred revenue period ${inst.periodNumber}`,
            },
            {
              accountCode: inst.schedule.revenueAccount.code,
              branchId: inst.schedule.invoice.branchId,
              creditPaise: inst.amountPaise,
              description: `Earned revenue recognized period ${inst.periodNumber}`,
            },
          ],
        });

        await tx.revenueRecognitionInstallment.update({
          where: { id: inst.id },
          data: {
            status: 'RECOGNIZED',
            journalEntryId: posting.journal.id,
            recognizedAt: new Date(),
          },
        });

        const nextRecognized = inst.schedule.recognizedPaise + inst.amountPaise;
        const nextRemaining =
          inst.schedule.totalRecognizablePaise - nextRecognized;
        await tx.revenueRecognitionSchedule.update({
          where: { id: inst.schedule.id },
          data: {
            recognizedPaise: nextRecognized,
            remainingDeferredPaise: nextRemaining,
            status: nextRemaining === 0n ? 'COMPLETED' : 'ACTIVE',
          },
        });

        return {
          installmentId: inst.id,
          scheduleId: inst.schedule.id,
          invoiceNumber:
            inst.schedule.invoice.invoiceNumber ?? inst.schedule.invoice.draftNumber,
          recognitionDate: postIso,
          amount: toMoney(inst.amountPaise, cur, exp),
          journalEntryId: posting.journal.id,
        };
      });

      if (done) recognizedResults.push(done);
    }

    if (recognizedResults.length > 0) {
      await this.auditService.record({
        organizationId: organization.id,
        actorUserId,
        action: 'REVENUE_RECOGNITION_EXECUTED',
        resourceType: 'REVENUE_RECOGNITION_SCHEDULE',
        resourceId: params.scheduleId ?? recognizedResults[0].scheduleId,
        metadata: {
          upToDate: upToIso,
          recognizedInstallments: recognizedResults.length,
        },
      });
    }

    return {
      upToDate: upToIso,
      recognizedCount: recognizedResults.length,
      installments: recognizedResults,
    };
  }

  async recordPayment(
    organizationId: string,
    actorUserId: string,
    dto: RecordPaymentDto,
    ownerCtx?: OwnerResolvedContext,
  ) {
    const { organization, legalEntity } = await this.setupService.resolveEntity(
      organizationId,
      dto.legalEntityId,
    );
    if (ownerCtx) {
      resolveEffectiveBranchFilter(ownerCtx, dto.branchId, false);
      if (
        dto.verifyImmediately &&
        !ownerCtx.permissions.includes('PAYMENT_VERIFY')
      ) {
        throw new ForbiddenException(
          'Your role lacks PAYMENT_VERIFY permission for instant payment verification.',
        );
      }
    }

    if (dto.idempotencyKey) {
      const replay = await this.prisma.payment.findUnique({
        where: {
          legalEntityId_idempotencyKey: {
            legalEntityId: legalEntity.id,
            idempotencyKey: dto.idempotencyKey,
          },
        },
        include: this.paymentInclude(),
      });
      if (replay) {
        return {
          idempotentReplay: true,
          payment: this.serializePayment(
            replay,
            organization.baseCurrency,
            organization.currencyExponent,
          ),
        };
      }
    }

    const amountPaise = MoneyHelper.parseMinorUnitsInput(dto.amountPaiseStr);
    if (amountPaise <= 0n) {
      throw new BadRequestException('Payment amount must be positive.');
    }

    if (dto.attachmentId) {
      await this.attachmentsService.assertAttachmentInOrg(
        organization.id,
        dto.attachmentId,
      );
    }

    const created = await this.prisma.$transaction(async (tx) => {
      await assertBranchInEntityTx(tx, organization.id, legalEntity.id, dto.branchId);

      const [customer, bankProfile] = await Promise.all([
        tx.customer.findFirst({
          where: { id: dto.customerId, organizationId: organization.id },
        }),
        tx.bankAccountProfile.findFirst({
          where: {
            id: dto.financialAccountId,
            legalEntityId: legalEntity.id,
            isActive: true,
          },
        }),
      ]);
      if (!customer) throw new NotFoundException('Customer not found.');
      if (!bankProfile) throw new NotFoundException('Bank/cash account profile not found.');

      const pendingPayment = await tx.payment.create({
        data: {
          organizationId: organization.id,
          legalEntityId: legalEntity.id,
          branchId: dto.branchId,
          customerId: customer.id,
          financialAccountId: bankProfile.id,
          status: 'PENDING',
          paymentMethod: dto.paymentMethod,
          paymentDate: parseIsoDateStrict(dto.paymentDate),
          amountPaise,
          allocatedPaise: 0n,
          refundedPaise: 0n,
          unallocatedAdvancePaise: amountPaise,
          currency: organization.baseCurrency,
          transactionReference: dto.transactionReference?.trim() || null,
          verificationStatus: 'UNVERIFIED',
          notes: dto.notes?.trim() || null,
          attachmentId: dto.attachmentId ?? null,
          idempotencyKey: dto.idempotencyKey ?? null,
          createdByUserId: actorUserId,
        },
        include: this.paymentInclude(),
      });

      if (dto.verifyImmediately) {
        return this.verifyPaymentInternalTx(tx, pendingPayment.id, actorUserId, {
          verificationMethod: dto.verificationMethod || `${dto.paymentMethod}_DIRECT`,
          transactionReference: dto.transactionReference,
          allocations: dto.allocations,
        });
      }
      return pendingPayment;
    });

    await this.auditService.record({
      organizationId: organization.id,
      branchId: created.branchId,
      actorUserId,
      action: dto.verifyImmediately
        ? 'PAYMENT_VERIFIED_AND_POSTED'
        : 'PAYMENT_PENDING_CREATED',
      resourceType: 'PAYMENT',
      resourceId: created.id,
      metadata: {
        paymentNumber: created.paymentNumber,
        amountPaiseStr: created.amountPaise.toString(),
        status: created.status,
      },
    });

    return {
      idempotentReplay: false,
      payment: this.serializePayment(
        created,
        organization.baseCurrency,
        organization.currencyExponent,
      ),
    };
  }

  async verifyAndPostPayment(
    organizationId: string,
    actorUserId: string,
    paymentId: string,
    dto: VerifyPaymentDto,
    ownerCtx?: OwnerResolvedContext,
  ) {
    const existing = await this.prisma.payment.findFirst({
      where: { id: paymentId, organizationId },
    });
    if (!existing) throw new NotFoundException('Payment not found.');
    if (ownerCtx) resolveEffectiveBranchFilter(ownerCtx, existing.branchId, false);
    if (existing.status === 'POSTED') {
      throw new ConflictException('Payment has already been verified and posted.');
    }
    if (existing.status !== 'PENDING') {
      throw new ConflictException(`Cannot verify payment in status ${existing.status}.`);
    }

    const posted = await this.prisma.$transaction((tx) =>
      this.verifyPaymentInternalTx(tx, existing.id, actorUserId, dto),
    );
    const org = await this.prisma.organization.findUniqueOrThrow({
      where: { id: organizationId },
    });

    await this.auditService.record({
      organizationId,
      branchId: posted.branchId,
      actorUserId,
      action: 'PAYMENT_VERIFIED_AND_POSTED',
      resourceType: 'PAYMENT',
      resourceId: posted.id,
      metadata: {
        paymentNumber: posted.paymentNumber,
        receiptNumber: posted.receipt?.receiptNumber,
        allocatedPaiseStr: posted.allocatedPaise.toString(),
        unallocatedAdvancePaiseStr: posted.unallocatedAdvancePaise.toString(),
      },
    });

    return this.serializePayment(posted, org.baseCurrency, org.currencyExponent);
  }

  private async verifyPaymentInternalTx(
    tx: Prisma.TransactionClient,
    paymentId: string,
    actorUserId: string,
    dto: VerifyPaymentDto,
  ) {
    await tx.$queryRaw`SELECT id FROM "Payment" WHERE id = ${paymentId} FOR UPDATE`;
    const payment = await tx.payment.findUniqueOrThrow({
      where: { id: paymentId },
      include: {
        customer: true,
        financialAccount: { include: { glAccount: true } },
      },
    });
    if (payment.status !== 'PENDING') {
      throw new ConflictException(`Payment is already in status ${payment.status}.`);
    }

    const allocationsInput = dto.allocations ?? [];
    let totalAllocated = 0n;
    const allocationMap = new Map<string, bigint>();
    for (const item of allocationsInput) {
      const amt = MoneyHelper.parseMinorUnitsInput(item.amountPaiseStr);
      if (amt <= 0n) {
        throw new BadRequestException('Allocation amount must be positive.');
      }
      allocationMap.set(
        item.invoiceId,
        (allocationMap.get(item.invoiceId) ?? 0n) + amt,
      );
      totalAllocated += amt;
    }

    if (totalAllocated > payment.amountPaise) {
      throw new ConflictException(
        `Allocated sum (${totalAllocated.toString()}) exceeds payment amount (${payment.amountPaise.toString()}).`,
      );
    }

    // Lock invoices deterministically in sorted ID order to prevent deadlocks under concurrency
    const sortedInvIds = Array.from(allocationMap.keys()).sort();
    const touchedContractIds = new Set<string>();

    if (sortedInvIds.length > 0) {
      await tx.$queryRaw`
        SELECT id FROM "Invoice" WHERE id = ANY(${sortedInvIds}) ORDER BY id ASC FOR UPDATE
      `;
      const lockedInvoices = await tx.invoice.findMany({
        where: {
          id: { in: sortedInvIds },
          legalEntityId: payment.legalEntityId,
          customerId: payment.customerId,
          status: 'POSTED',
        },
      });
      if (lockedInvoices.length !== sortedInvIds.length) {
        throw new BadRequestException(
          'One or more target invoices do not exist, are not POSTED, or belong to another customer.',
        );
      }

      const invMap = new Map(lockedInvoices.map((i) => [i.id, i]));
      for (const invId of sortedInvIds) {
        const inv = invMap.get(invId)!;
        const allocAmt = allocationMap.get(invId)!;
        if (allocAmt > inv.outstandingPaise) {
          throw new ConflictException(
            `Allocation (${allocAmt.toString()}) exceeds remaining balance (${inv.outstandingPaise.toString()}) on invoice ${inv.invoiceNumber ?? inv.draftNumber}.`,
          );
        }

        const nextPaid = inv.paidPaise + allocAmt;
        const nextOut = inv.grandTotalPaise - nextPaid - inv.creditedPaise;
        const nextPayStatus: InvoicePaymentStatus =
          nextOut === 0n ? 'PAID' : 'PARTIALLY_PAID';

        await tx.invoice.update({
          where: { id: inv.id },
          data: {
            paidPaise: nextPaid,
            outstandingPaise: nextOut,
            paymentStatus: nextPayStatus,
          },
        });
        if (nextOut < inv.outstandingPaise) {
          await cancelObsoleteSourceCommJobsTx(
            tx,
            payment.organizationId,
            'INVOICE_REMINDER',
            inv.id,
            nextOut === 0n
              ? 'Invoice settled in full upon verified payment.'
              : 'Invoice balance reduced by payment; stale reminder superseded.',
          );
        }

        await tx.paymentAllocation.create({
          data: {
            organizationId: payment.organizationId,
            legalEntityId: payment.legalEntityId,
            paymentId: payment.id,
            invoiceId: inv.id,
            amountPaise: allocAmt,
            status: 'ACTIVE',
            allocatedByUserId: actorUserId,
          },
        });

        if (inv.membershipContractId) {
          touchedContractIds.add(inv.membershipContractId);
        }
      }
    }

    for (const cId of touchedContractIds) {
      await this.clientsService.syncContractActivationFromInvoicesTx(tx, cId);
    }

    const unallocatedAdvance = payment.amountPaise - totalAllocated;
    const paymentNumber = await allocateOperationalNumberTx(
      tx,
      payment.organizationId,
      payment.legalEntityId,
      'PAY',
      'PAY',
    );
    const receiptNumber = await allocateOperationalNumberTx(
      tx,
      payment.organizationId,
      payment.legalEntityId,
      'RCP',
      'RCP',
    );

    const glLines: Array<{
      accountCode: string;
      branchId: string;
      debitPaise?: bigint;
      creditPaise?: bigint;
      description: string;
    }> = [
      {
        accountCode: payment.financialAccount.glAccount.code,
        branchId: payment.branchId,
        debitPaise: payment.amountPaise,
        description: `Payment ${paymentNumber} (${payment.paymentMethod}) received into ${payment.financialAccount.name}`,
      },
    ];

    if (totalAllocated > 0n) {
      glLines.push({
        accountCode: '1100',
        branchId: payment.branchId,
        creditPaise: totalAllocated,
        description: `${paymentNumber} applied to open Accounts Receivable`,
      });
    }
    if (unallocatedAdvance > 0n) {
      glLines.push({
        accountCode: '2120',
        branchId: payment.branchId,
        creditPaise: unallocatedAdvance,
        description: `${paymentNumber} held in Customer Advances (2120)`,
      });
    }

    const posting = await this.postingService.postInternalEventInTx(tx, {
      organizationId: payment.organizationId,
      legalEntityId: payment.legalEntityId,
      actorUserId,
      branchId: payment.branchId,
      sourceModule: 'BILLING_PAYMENTS',
      sourceType: JournalSourceType.PAYMENT_RECEIPT,
      sourceEntityType: 'PAYMENT',
      sourceEntityId: payment.id,
      documentNumber: paymentNumber,
      idempotencyKey: `payment-post:${payment.id}`,
      postingDate: formatDateIso(payment.paymentDate),
      description: `Customer Payment ${paymentNumber} from ${payment.customer.fullName}`,
      referenceNumber:
        dto.transactionReference?.trim() ||
        payment.transactionReference ||
        paymentNumber,
      lines: glLines,
    });

    await tx.paymentReceipt.create({
      data: {
        organizationId: payment.organizationId,
        legalEntityId: payment.legalEntityId,
        paymentId: payment.id,
        receiptNumber,
        issuedDate: payment.paymentDate,
        amountPaise: payment.amountPaise,
        issuedByUserId: actorUserId,
      },
    });

    return tx.payment.update({
      where: { id: payment.id },
      data: {
        paymentNumber,
        status: 'POSTED',
        allocatedPaise: totalAllocated,
        unallocatedAdvancePaise: unallocatedAdvance,
        transactionReference:
          dto.transactionReference?.trim() || payment.transactionReference,
        verificationStatus: 'VERIFIED',
        verificationMethod: dto.verificationMethod.trim(),
        verifiedByUserId: actorUserId,
        verifiedAt: new Date(),
        journalEntryId: posting.journal.id,
      },
      include: this.paymentInclude(),
    });
  }

  async allocateAdvanceToInvoices(
    organizationId: string,
    actorUserId: string,
    paymentId: string,
    dto: AllocatePaymentDto,
    ownerCtx?: OwnerResolvedContext,
  ) {
    const paymentMeta = await this.prisma.payment.findFirst({
      where: { id: paymentId, organizationId },
    });
    if (!paymentMeta) throw new NotFoundException('Payment not found.');
    if (ownerCtx) resolveEffectiveBranchFilter(ownerCtx, paymentMeta.branchId, false);

    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Payment" WHERE id = ${paymentId} FOR UPDATE`;
      const payment = await tx.payment.findUniqueOrThrow({
        where: { id: paymentId },
        include: { customer: true },
      });
      if (payment.status !== 'POSTED') {
        throw new ConflictException(
          'Payment must be verified and POSTED before allocating advances.',
        );
      }

      const allocationMap = new Map<string, bigint>();
      let totalNow = 0n;
      for (const a of dto.allocations) {
        const amt = MoneyHelper.parseMinorUnitsInput(a.amountPaiseStr);
        if (amt <= 0n) throw new BadRequestException('Allocation amount must be positive.');
        allocationMap.set(a.invoiceId, (allocationMap.get(a.invoiceId) ?? 0n) + amt);
        totalNow += amt;
      }

      if (totalNow > payment.unallocatedAdvancePaise) {
        throw new ConflictException(
          `Allocation sum (${totalNow.toString()}) exceeds unallocated advance balance (${payment.unallocatedAdvancePaise.toString()}).`,
        );
      }

      const sortedInvIds = Array.from(allocationMap.keys()).sort();
      await tx.$queryRaw`
        SELECT id FROM "Invoice" WHERE id = ANY(${sortedInvIds}) ORDER BY id ASC FOR UPDATE
      `;
      const invoices = await tx.invoice.findMany({
        where: {
          id: { in: sortedInvIds },
          legalEntityId: payment.legalEntityId,
          customerId: payment.customerId,
          status: 'POSTED',
        },
      });
      if (invoices.length !== sortedInvIds.length) {
        throw new BadRequestException(
          'Target invoices must be POSTED and belong to the same customer and entity.',
        );
      }

      const posting = await this.postingService.postInternalEventInTx(tx, {
        organizationId: payment.organizationId,
        legalEntityId: payment.legalEntityId,
        actorUserId,
        branchId: payment.branchId,
        sourceModule: 'BILLING_PAYMENTS',
        sourceType: JournalSourceType.PAYMENT_ALLOCATION,
        sourceEntityType: 'PAYMENT_ADVANCE_ALLOCATION',
        sourceEntityId: `${payment.id}:${Date.now()}`,
        documentNumber: payment.paymentNumber ?? undefined,
        idempotencyKey: `adv-alloc:${payment.id}:${sortedInvIds.join(',')}:${totalNow.toString()}:${payment.allocatedPaise.toString()}`,
        postingDate: formatDateIso(new Date()),
        description: `Apply Customer Advance ${payment.paymentNumber} (${payment.customer.fullName}) to invoice(s)`,
        referenceNumber: payment.paymentNumber ?? undefined,
        lines: [
          {
            accountCode: '2120',
            branchId: payment.branchId,
            debitPaise: totalNow,
            description: `Reclassify Customer Advance to AR settlement`,
          },
          {
            accountCode: '1100',
            branchId: payment.branchId,
            creditPaise: totalNow,
            description: `Settle Accounts Receivable from customer advance`,
          },
        ],
      });

      const invById = new Map(invoices.map((i) => [i.id, i]));
      const touchedContracts = new Set<string>();
      for (const invId of sortedInvIds) {
        const inv = invById.get(invId)!;
        const amt = allocationMap.get(invId)!;
        if (amt > inv.outstandingPaise) {
          throw new ConflictException(
            `Allocation (${amt.toString()}) exceeds invoice ${inv.invoiceNumber} remaining balance (${inv.outstandingPaise.toString()}).`,
          );
        }
        const nextPaid = inv.paidPaise + amt;
        const nextOut = inv.grandTotalPaise - nextPaid - inv.creditedPaise;
        await tx.invoice.update({
          where: { id: inv.id },
          data: {
            paidPaise: nextPaid,
            outstandingPaise: nextOut,
            paymentStatus: nextOut === 0n ? 'PAID' : 'PARTIALLY_PAID',
          },
        });
        if (nextOut < inv.outstandingPaise) {
          await cancelObsoleteSourceCommJobsTx(
            tx,
            payment.organizationId,
            'INVOICE_REMINDER',
            inv.id,
            nextOut === 0n
              ? 'Invoice settled in full via customer advance allocation.'
              : 'Invoice balance reduced via advance allocation; stale reminder superseded.',
          );
        }
        await tx.paymentAllocation.create({
          data: {
            organizationId: payment.organizationId,
            legalEntityId: payment.legalEntityId,
            paymentId: payment.id,
            invoiceId: inv.id,
            amountPaise: amt,
            status: 'ACTIVE',
            journalEntryId: posting.journal.id,
            allocatedByUserId: actorUserId,
          },
        });
        if (inv.membershipContractId) {
          touchedContracts.add(inv.membershipContractId);
        }
      }

      for (const cId of touchedContracts) {
        await this.clientsService.syncContractActivationFromInvoicesTx(tx, cId);
      }

      return tx.payment.update({
        where: { id: payment.id },
        data: {
          allocatedPaise: payment.allocatedPaise + totalNow,
          unallocatedAdvancePaise: payment.unallocatedAdvancePaise - totalNow,
        },
        include: this.paymentInclude(),
      });
    });

    const org = await this.prisma.organization.findUniqueOrThrow({
      where: { id: organizationId },
    });
    await this.auditService.record({
      organizationId,
      branchId: updated.branchId,
      actorUserId,
      action: 'CUSTOMER_ADVANCE_ALLOCATED',
      resourceType: 'PAYMENT',
      resourceId: updated.id,
    });
    return this.serializePayment(updated, org.baseCurrency, org.currencyExponent);
  }

  async listPayments(
    organizationId: string,
    filters: {
      legalEntityId?: string;
      branchId?: string;
      status?: string;
      customerId?: string;
    },
    ownerCtx?: OwnerResolvedContext,
  ) {
    const { organization, legalEntity } = await this.setupService.resolveEntity(
      organizationId,
      filters.legalEntityId,
    );
    const branchId = ownerCtx
      ? resolveEffectiveBranchFilter(ownerCtx, filters.branchId, true)
      : filters.branchId;

    const rows = await this.prisma.payment.findMany({
      where: {
        legalEntityId: legalEntity.id,
        ...(branchId ? { branchId } : {}),
        ...(filters.status
          ? { status: filters.status as Prisma.EnumPaymentLifecycleStatusFilter }
          : {}),
        ...(filters.customerId ? { customerId: filters.customerId } : {}),
      },
      include: this.paymentInclude(),
      orderBy: [{ paymentDate: 'desc' }, { createdAt: 'desc' }],
      take: 200,
    });

    return {
      legalEntityId: legalEntity.id,
      payments: rows.map((r) =>
        this.serializePayment(
          r,
          organization.baseCurrency,
          organization.currencyExponent,
        ),
      ),
    };
  }

  async createCreditNote(
    organizationId: string,
    actorUserId: string,
    dto: CreateCreditNoteDto,
    ownerCtx?: OwnerResolvedContext,
  ) {
    const { organization, legalEntity } = await this.setupService.resolveEntity(
      organizationId,
      dto.legalEntityId,
    );
    if (ownerCtx) {
      resolveEffectiveBranchFilter(ownerCtx, dto.branchId, false);
      if (dto.postImmediately && !ownerCtx.permissions.includes('CREDIT_NOTE_APPROVE')) {
        throw new ForbiddenException(
          'Your role lacks CREDIT_NOTE_APPROVE permission to post credit notes immediately.',
        );
      }
    }

    if (dto.idempotencyKey) {
      const replay = await this.prisma.creditNote.findUnique({
        where: {
          legalEntityId_idempotencyKey: {
            legalEntityId: legalEntity.id,
            idempotencyKey: dto.idempotencyKey,
          },
        },
        include: { customer: { select: { id: true, customerCode: true, fullName: true } } },
      });
      if (replay) {
        return {
          idempotentReplay: true,
          creditNote: this.serializeCreditNote(
            replay,
            organization.baseCurrency,
            organization.currencyExponent,
          ),
        };
      }
    }

    const subtotalRev = MoneyHelper.parseMinorUnitsInput(dto.subtotalReversalPaiseStr);
    const taxRev = MoneyHelper.parseMinorUnitsInput(dto.taxReversalPaiseStr ?? '0');
    const totalAmount = subtotalRev + taxRev;

    const adjDeferred =
      dto.adjustsDeferredRevenuePaiseStr !== undefined
        ? MoneyHelper.parseMinorUnitsInput(dto.adjustsDeferredRevenuePaiseStr)
        : 0n;
    const adjRecognized =
      dto.adjustsRecognizedRevenuePaiseStr !== undefined
        ? MoneyHelper.parseMinorUnitsInput(dto.adjustsRecognizedRevenuePaiseStr)
        : subtotalRev - adjDeferred;

    if (adjDeferred < 0n || adjRecognized < 0n || adjDeferred + adjRecognized !== subtotalRev) {
      throw new BadRequestException(
        'adjustsDeferredRevenuePaiseStr + adjustsRecognizedRevenuePaiseStr must equal subtotalReversalPaiseStr.',
      );
    }

    const created = await this.prisma.$transaction((tx) =>
      this.createCreditNoteInTx(tx, organization.id, legalEntity.id, actorUserId, dto),
    );

    await this.auditService.record({
      organizationId: organization.id,
      branchId: created.branchId,
      actorUserId,
      action: dto.postImmediately ? 'CREDIT_NOTE_POSTED' : 'CREDIT_NOTE_DRAFT_CREATED',
      resourceType: 'CREDIT_NOTE',
      resourceId: created.id,
      metadata: {
        creditNoteNumber: created.creditNoteNumber,
        totalAmountPaiseStr: created.totalAmountPaise.toString(),
      },
    });

    return {
      idempotentReplay: false,
      creditNote: this.serializeCreditNote(
        created,
        organization.baseCurrency,
        organization.currencyExponent,
      ),
    };
  }

  async createCreditNoteInTx(
    tx: Prisma.TransactionClient,
    organizationId: string,
    legalEntityId: string,
    actorUserId: string,
    dto: CreateCreditNoteDto,
  ) {
    const subtotalRev = MoneyHelper.parseMinorUnitsInput(dto.subtotalReversalPaiseStr);
    const taxRev = MoneyHelper.parseMinorUnitsInput(dto.taxReversalPaiseStr ?? '0');
    const totalAmount = subtotalRev + taxRev;

    const adjDeferred =
      dto.adjustsDeferredRevenuePaiseStr !== undefined
        ? MoneyHelper.parseMinorUnitsInput(dto.adjustsDeferredRevenuePaiseStr)
        : 0n;
    const adjRecognized =
      dto.adjustsRecognizedRevenuePaiseStr !== undefined
        ? MoneyHelper.parseMinorUnitsInput(dto.adjustsRecognizedRevenuePaiseStr)
        : subtotalRev - adjDeferred;

    if (adjDeferred < 0n || adjRecognized < 0n || adjDeferred + adjRecognized !== subtotalRev) {
      throw new BadRequestException(
        'adjustsDeferredRevenuePaiseStr + adjustsRecognizedRevenuePaiseStr must equal subtotalReversalPaiseStr.',
      );
    }

    await assertBranchInEntityTx(tx, organizationId, legalEntityId, dto.branchId);
    const customer = await tx.customer.findFirst({
      where: { id: dto.customerId, organizationId },
    });
    if (!customer) throw new NotFoundException('Customer not found.');

    if (dto.invoiceId) {
      const inv = await tx.invoice.findFirst({
        where: {
          id: dto.invoiceId,
          legalEntityId,
          customerId: customer.id,
          status: 'POSTED',
        },
      });
      if (!inv) {
        throw new NotFoundException('Source posted invoice not found for customer.');
      }
      if (totalAmount > inv.grandTotalPaise - inv.creditedPaise) {
        throw new ConflictException(
          'Credit Note amount exceeds remaining uncredited value on source invoice.',
        );
      }
    }

    const draft = await tx.creditNote.create({
      data: {
        organizationId,
        legalEntityId,
        branchId: dto.branchId,
        customerId: customer.id,
        invoiceId: dto.invoiceId ?? null,
        status: 'DRAFT',
        issueDate: parseIsoDateStrict(dto.issueDate),
        reason: dto.reason.trim(),
        subtotalReversalPaise: subtotalRev,
        taxReversalPaise: taxRev,
        totalAmountPaise: totalAmount,
        adjustsDeferredRevenuePaise: adjDeferred,
        adjustsRecognizedRevenuePaise: adjRecognized,
        idempotencyKey: dto.idempotencyKey ?? null,
        createdByUserId: actorUserId,
      },
      include: { customer: { select: { id: true, customerCode: true, fullName: true } } },
    });

    if (dto.postImmediately) {
      return this.postCreditNoteInternalTx(tx, draft.id, actorUserId);
    }
    return draft;
  }

  async postCreditNote(
    organizationId: string,
    actorUserId: string,
    creditNoteId: string,
  ) {
    const existing = await this.prisma.creditNote.findFirst({
      where: { id: creditNoteId, organizationId },
    });
    if (!existing) throw new NotFoundException('Credit note not found.');
    if (existing.status === 'POSTED') {
      throw new ConflictException('Credit note has already been posted.');
    }

    const posted = await this.prisma.$transaction((tx) =>
      this.postCreditNoteInternalTx(tx, existing.id, actorUserId),
    );
    const org = await this.prisma.organization.findUniqueOrThrow({
      where: { id: organizationId },
    });

    await this.auditService.record({
      organizationId,
      branchId: posted.branchId,
      actorUserId,
      action: 'CREDIT_NOTE_POSTED',
      resourceType: 'CREDIT_NOTE',
      resourceId: posted.id,
      metadata: { creditNoteNumber: posted.creditNoteNumber },
    });
    return this.serializeCreditNote(posted, org.baseCurrency, org.currencyExponent);
  }

  private async postCreditNoteInternalTx(
    tx: Prisma.TransactionClient,
    creditNoteId: string,
    actorUserId: string,
  ) {
    await tx.$queryRaw`SELECT id FROM "CreditNote" WHERE id = ${creditNoteId} FOR UPDATE`;
    const cn = await tx.creditNote.findUniqueOrThrow({
      where: { id: creditNoteId },
      include: { customer: true },
    });

    let applyToAr = 0n;
    let excessCredit = cn.totalAmountPaise;
    let revCode = '4010';
    let touchedContractId: string | null = null;

    if (cn.invoiceId) {
      await tx.$queryRaw`SELECT id FROM "Invoice" WHERE id = ${cn.invoiceId} FOR UPDATE`;
      const inv = await tx.invoice.findUniqueOrThrow({
        where: { id: cn.invoiceId },
        include: {
          lines: { include: { account: true }, orderBy: { lineOrder: 'asc' } },
          revSchedules: {
            where: { status: 'ACTIVE' },
            include: {
              installments: {
                where: { status: 'PENDING' },
                orderBy: { periodNumber: 'desc' },
              },
            },
          },
        },
      });
      if (cn.totalAmountPaise > inv.grandTotalPaise - inv.creditedPaise) {
        throw new ConflictException('Credit note exceeds remaining uncredited invoice value.');
      }
      if (inv.lines[0]?.account?.code) revCode = inv.lines[0].account.code;
      touchedContractId = inv.membershipContractId;

      applyToAr =
        cn.totalAmountPaise <= inv.outstandingPaise
          ? cn.totalAmountPaise
          : inv.outstandingPaise;
      excessCredit = cn.totalAmountPaise - applyToAr;

      if (cn.adjustsDeferredRevenuePaise > 0n) {
        const availDeferred = inv.revSchedules.reduce(
          (a, s) => a + s.remainingDeferredPaise,
          0n,
        );
        if (cn.adjustsDeferredRevenuePaise > availDeferred) {
          throw new BadRequestException(
            `Deferred adjustment (${cn.adjustsDeferredRevenuePaise.toString()}) exceeds remaining deferred revenue (${availDeferred.toString()}) on this invoice.`,
          );
        }
        let remToReduce = cn.adjustsDeferredRevenuePaise;
        for (const sched of inv.revSchedules) {
          if (remToReduce <= 0n) break;
          await tx.$queryRaw`SELECT id FROM "RevenueRecognitionSchedule" WHERE id = ${sched.id} FOR UPDATE`;
          let schedReduction = 0n;
          for (const inst of sched.installments) {
            if (remToReduce <= 0n) break;
            if (inst.amountPaise <= remToReduce) {
              await tx.revenueRecognitionInstallment.update({
                where: { id: inst.id },
                data: { status: 'CANCELLED', amountPaise: 0n },
              });
              remToReduce -= inst.amountPaise;
              schedReduction += inst.amountPaise;
            } else {
              await tx.revenueRecognitionInstallment.update({
                where: { id: inst.id },
                data: { amountPaise: inst.amountPaise - remToReduce },
              });
              schedReduction += remToReduce;
              remToReduce = 0n;
            }
          }
          if (schedReduction > 0n) {
            const nextRem = sched.remainingDeferredPaise - schedReduction;
            const nextTot = sched.totalRecognizablePaise - schedReduction;
            await tx.revenueRecognitionSchedule.update({
              where: { id: sched.id },
              data: {
                remainingDeferredPaise: nextRem,
                totalRecognizablePaise: nextTot,
                status: nextRem === 0n ? 'COMPLETED' : 'ACTIVE',
              },
            });
          }
        }
      }

      if (applyToAr > 0n) {
        const nextCredited = inv.creditedPaise + applyToAr;
        const nextOut = inv.grandTotalPaise - inv.paidPaise - nextCredited;
        await tx.invoice.update({
          where: { id: inv.id },
          data: {
            creditedPaise: nextCredited,
            outstandingPaise: nextOut,
            paymentStatus:
              nextOut === 0n
                ? 'PAID'
                : inv.paidPaise + nextCredited > 0n
                  ? 'PARTIALLY_PAID'
                  : 'UNPAID',
          },
        });
        if (nextOut < inv.outstandingPaise) {
          await cancelObsoleteSourceCommJobsTx(
            tx,
            cn.organizationId,
            'INVOICE_REMINDER',
            inv.id,
            nextOut === 0n
              ? 'Invoice balance cleared by Credit Note.'
              : 'Invoice balance adjusted by Credit Note; stale reminder superseded.',
          );
        }
        await tx.creditNoteAllocation.create({
          data: {
            creditNoteId: cn.id,
            invoiceId: inv.id,
            amountPaise: applyToAr,
          },
        });
      }
      if (touchedContractId) {
        await this.clientsService.syncContractActivationFromInvoicesTx(
          tx,
          touchedContractId,
        );
      }
    }

    const creditNoteNumber = await allocateOperationalNumberTx(
      tx,
      cn.organizationId,
      cn.legalEntityId,
      'CN',
      'CN',
    );

    const lines: Array<{
      accountCode: string;
      branchId: string;
      debitPaise?: bigint;
      creditPaise?: bigint;
      description: string;
    }> = [];

    if (cn.adjustsDeferredRevenuePaise > 0n) {
      lines.push({
        accountCode: '2110',
        branchId: cn.branchId,
        debitPaise: cn.adjustsDeferredRevenuePaise,
        description: `${creditNoteNumber} reverse unearned deferred revenue`,
      });
    }
    if (cn.adjustsRecognizedRevenuePaise > 0n) {
      lines.push({
        accountCode: revCode,
        branchId: cn.branchId,
        debitPaise: cn.adjustsRecognizedRevenuePaise,
        description: `${creditNoteNumber} reverse recognized revenue`,
      });
    }
    if (cn.taxReversalPaise > 0n) {
      const cgst = MoneyHelper.roundHalfUpDivision(cn.taxReversalPaise, 2n);
      const sgst = cn.taxReversalPaise - cgst;
      if (cgst > 0n) {
        lines.push({
          accountCode: '2210',
          branchId: cn.branchId,
          debitPaise: cgst,
          description: `${creditNoteNumber} reverse Output CGST`,
        });
      }
      if (sgst > 0n) {
        lines.push({
          accountCode: '2220',
          branchId: cn.branchId,
          debitPaise: sgst,
          description: `${creditNoteNumber} reverse Output SGST`,
        });
      }
    }
    if (applyToAr > 0n) {
      lines.push({
        accountCode: '1100',
        branchId: cn.branchId,
        creditPaise: applyToAr,
        description: `${creditNoteNumber} reduces customer AR balance`,
      });
    }
    if (excessCredit > 0n) {
      lines.push({
        accountCode: '2120',
        branchId: cn.branchId,
        creditPaise: excessCredit,
        description: `${creditNoteNumber} refundable credit in Customer Advances`,
      });
    }

    const posting = await this.postingService.postInternalEventInTx(tx, {
      organizationId: cn.organizationId,
      legalEntityId: cn.legalEntityId,
      actorUserId,
      branchId: cn.branchId,
      sourceModule: 'BILLING_CREDIT_NOTES',
      sourceType: JournalSourceType.CREDIT_NOTE,
      sourceEntityType: 'CREDIT_NOTE',
      sourceEntityId: cn.id,
      documentNumber: creditNoteNumber,
      idempotencyKey: `cn-post:${cn.id}`,
      postingDate: formatDateIso(cn.issueDate),
      description: `Credit Note ${creditNoteNumber} for ${cn.customer.fullName}: ${cn.reason}`,
      referenceNumber: creditNoteNumber,
      lines,
    });

    return tx.creditNote.update({
      where: { id: cn.id },
      data: {
        creditNoteNumber,
        status: 'POSTED',
        appliedPaise: applyToAr,
        journalEntryId: posting.journal.id,
        approvedByUserId: actorUserId,
        postedAt: new Date(),
      },
      include: { customer: { select: { id: true, customerCode: true, fullName: true } } },
    });
  }

  async listCreditNotes(organizationId: string, legalEntityId?: string) {
    const { organization, legalEntity } = await this.setupService.resolveEntity(
      organizationId,
      legalEntityId,
    );
    const items = await this.prisma.creditNote.findMany({
      where: { legalEntityId: legalEntity.id },
      include: { customer: { select: { id: true, customerCode: true, fullName: true } } },
      orderBy: [{ issueDate: 'desc' }, { createdAt: 'desc' }],
      take: 200,
    });
    return items.map((c) =>
      this.serializeCreditNote(
        c,
        organization.baseCurrency,
        organization.currencyExponent,
      ),
    );
  }

  async createRefund(
    organizationId: string,
    actorUserId: string,
    dto: CreateRefundDto,
    ownerCtx?: OwnerResolvedContext,
  ) {
    const { organization, legalEntity } = await this.setupService.resolveEntity(
      organizationId,
      dto.legalEntityId,
    );
    if (ownerCtx) {
      resolveEffectiveBranchFilter(ownerCtx, dto.branchId, false);
      if (dto.postImmediately && !ownerCtx.permissions.includes('REFUND_APPROVE')) {
        throw new ForbiddenException(
          'Your role lacks REFUND_APPROVE permission to post refunds immediately.',
        );
      }
    }

    if (!dto.paymentId && !dto.creditNoteId) {
      throw new BadRequestException(
        'Refund requires either paymentId (unallocated advance) or creditNoteId (excess credit note).',
      );
    }
    if (dto.paymentId && dto.creditNoteId) {
      throw new BadRequestException(
        'Specify either paymentId OR creditNoteId as the refund source, not both.',
      );
    }

    if (dto.idempotencyKey) {
      const replay = await this.prisma.refund.findUnique({
        where: {
          legalEntityId_idempotencyKey: {
            legalEntityId: legalEntity.id,
            idempotencyKey: dto.idempotencyKey,
          },
        },
        include: {
          customer: { select: { id: true, customerCode: true, fullName: true } },
          financialAccount: { select: { id: true, name: true } },
        },
      });
      if (replay) {
        return {
          idempotentReplay: true,
          refund: this.serializeRefund(
            replay,
            organization.baseCurrency,
            organization.currencyExponent,
          ),
        };
      }
    }

    const amountPaise = MoneyHelper.parseMinorUnitsInput(dto.amountPaiseStr);
    if (amountPaise <= 0n) throw new BadRequestException('Refund amount must be positive.');

    const created = await this.prisma.$transaction(async (tx) => {
      await assertBranchInEntityTx(tx, organization.id, legalEntity.id, dto.branchId);
      const [customer, bankProfile] = await Promise.all([
        tx.customer.findFirst({ where: { id: dto.customerId, organizationId: organization.id } }),
        tx.bankAccountProfile.findFirst({
          where: { id: dto.financialAccountId, legalEntityId: legalEntity.id, isActive: true },
        }),
      ]);
      if (!customer) throw new NotFoundException('Customer not found.');
      if (!bankProfile) throw new NotFoundException('Bank/cash account profile not found.');

      const draft = await tx.refund.create({
        data: {
          organizationId: organization.id,
          legalEntityId: legalEntity.id,
          branchId: dto.branchId,
          customerId: customer.id,
          paymentId: dto.paymentId ?? null,
          creditNoteId: dto.creditNoteId ?? null,
          financialAccountId: bankProfile.id,
          status: 'DRAFT',
          refundDate: parseIsoDateStrict(dto.refundDate),
          amountPaise,
          method: dto.method,
          referenceNumber: dto.referenceNumber?.trim() || null,
          reason: dto.reason.trim(),
          idempotencyKey: dto.idempotencyKey ?? null,
          createdByUserId: actorUserId,
        },
        include: {
          customer: { select: { id: true, customerCode: true, fullName: true } },
          financialAccount: { select: { id: true, name: true } },
        },
      });

      if (dto.postImmediately) {
        return this.postRefundInternalTx(tx, draft.id, actorUserId);
      }
      return draft;
    });

    await this.auditService.record({
      organizationId: organization.id,
      branchId: created.branchId,
      actorUserId,
      action: dto.postImmediately ? 'REFUND_POSTED' : 'REFUND_DRAFT_CREATED',
      resourceType: 'REFUND',
      resourceId: created.id,
      metadata: {
        refundNumber: created.refundNumber,
        amountPaiseStr: created.amountPaise.toString(),
      },
    });

    return {
      idempotentReplay: false,
      refund: this.serializeRefund(
        created,
        organization.baseCurrency,
        organization.currencyExponent,
      ),
    };
  }

  async postRefund(organizationId: string, actorUserId: string, refundId: string) {
    const existing = await this.prisma.refund.findFirst({
      where: { id: refundId, organizationId },
    });
    if (!existing) throw new NotFoundException('Refund not found.');
    if (existing.status === 'POSTED') throw new ConflictException('Refund already posted.');

    const posted = await this.prisma.$transaction((tx) =>
      this.postRefundInternalTx(tx, existing.id, actorUserId),
    );
    const org = await this.prisma.organization.findUniqueOrThrow({
      where: { id: organizationId },
    });

    await this.auditService.record({
      organizationId,
      branchId: posted.branchId,
      actorUserId,
      action: 'REFUND_POSTED',
      resourceType: 'REFUND',
      resourceId: posted.id,
      metadata: { refundNumber: posted.refundNumber },
    });
    return this.serializeRefund(posted, org.baseCurrency, org.currencyExponent);
  }

  private async postRefundInternalTx(
    tx: Prisma.TransactionClient,
    refundId: string,
    actorUserId: string,
  ) {
    await tx.$queryRaw`SELECT id FROM "Refund" WHERE id = ${refundId} FOR UPDATE`;
    const refund = await tx.refund.findUniqueOrThrow({
      where: { id: refundId },
      include: {
        customer: true,
        financialAccount: { include: { glAccount: true } },
      },
    });

    if (refund.paymentId) {
      await tx.$queryRaw`SELECT id FROM "Payment" WHERE id = ${refund.paymentId} FOR UPDATE`;
      const pay = await tx.payment.findUniqueOrThrow({
        where: { id: refund.paymentId },
      });
      if (pay.status !== 'POSTED' || pay.customerId !== refund.customerId) {
        throw new BadRequestException('Source payment must be POSTED for this customer.');
      }
      if (refund.amountPaise > pay.unallocatedAdvancePaise) {
        throw new ConflictException(
          `Refund (${refund.amountPaise.toString()}) exceeds refundable unallocated balance (${pay.unallocatedAdvancePaise.toString()}).`,
        );
      }
      await tx.payment.update({
        where: { id: pay.id },
        data: {
          refundedPaise: pay.refundedPaise + refund.amountPaise,
          unallocatedAdvancePaise: pay.unallocatedAdvancePaise - refund.amountPaise,
        },
      });
    } else if (refund.creditNoteId) {
      await tx.$queryRaw`SELECT id FROM "CreditNote" WHERE id = ${refund.creditNoteId} FOR UPDATE`;
      const cn = await tx.creditNote.findUniqueOrThrow({
        where: { id: refund.creditNoteId },
      });
      if (cn.status !== 'POSTED' || cn.customerId !== refund.customerId) {
        throw new BadRequestException('Source credit note must be POSTED for this customer.');
      }
      const maxRefundable = cn.totalAmountPaise - cn.appliedPaise - cn.refundedPaise;
      if (refund.amountPaise > maxRefundable) {
        throw new ConflictException(
          `Refund (${refund.amountPaise.toString()}) exceeds unapplied credit note balance (${maxRefundable.toString()}).`,
        );
      }
      await tx.creditNote.update({
        where: { id: cn.id },
        data: { refundedPaise: cn.refundedPaise + refund.amountPaise },
      });
    }

    const refundNumber = await allocateOperationalNumberTx(
      tx,
      refund.organizationId,
      refund.legalEntityId,
      'REF',
      'REF',
    );

    const posting = await this.postingService.postInternalEventInTx(tx, {
      organizationId: refund.organizationId,
      legalEntityId: refund.legalEntityId,
      actorUserId,
      branchId: refund.branchId,
      sourceModule: 'BILLING_REFUNDS',
      sourceType: JournalSourceType.REFUND,
      sourceEntityType: 'REFUND',
      sourceEntityId: refund.id,
      documentNumber: refundNumber,
      idempotencyKey: `refund-post:${refund.id}`,
      postingDate: formatDateIso(refund.refundDate),
      description: `Refund ${refundNumber} to ${refund.customer.fullName}: ${refund.reason}`,
      referenceNumber: refund.referenceNumber || refundNumber,
      lines: [
        {
          accountCode: '2120',
          branchId: refund.branchId,
          debitPaise: refund.amountPaise,
          description: `${refundNumber} clear Customer Advances balance`,
        },
        {
          accountCode: refund.financialAccount.glAccount.code,
          branchId: refund.branchId,
          creditPaise: refund.amountPaise,
          description: `${refundNumber} paid from ${refund.financialAccount.name}`,
        },
      ],
    });

    return tx.refund.update({
      where: { id: refund.id },
      data: {
        refundNumber,
        status: 'POSTED',
        journalEntryId: posting.journal.id,
        approvedByUserId: actorUserId,
        postedAt: new Date(),
      },
      include: {
        customer: { select: { id: true, customerCode: true, fullName: true } },
        financialAccount: { select: { id: true, name: true } },
      },
    });
  }

  async listRefunds(organizationId: string, legalEntityId?: string) {
    const { organization, legalEntity } = await this.setupService.resolveEntity(
      organizationId,
      legalEntityId,
    );
    const rows = await this.prisma.refund.findMany({
      where: { legalEntityId: legalEntity.id },
      include: {
        customer: { select: { id: true, customerCode: true, fullName: true } },
        financialAccount: { select: { id: true, name: true } },
      },
      orderBy: [{ refundDate: 'desc' }, { createdAt: 'desc' }],
      take: 200,
    });
    return rows.map((r) =>
      this.serializeRefund(
        r,
        organization.baseCurrency,
        organization.currencyExponent,
      ),
    );
  }

  async generateInvoiceUpiQr(
    organizationId: string,
    actorUserId: string,
    invoiceId: string,
    financialAccountId?: string,
  ) {
    const inv = await this.prisma.invoice.findFirst({
      where: { id: invoiceId, organizationId },
      include: { organization: true, customer: true },
    });
    if (!inv) throw new NotFoundException('Invoice not found.');
    if (inv.status === 'CANCELLED') {
      throw new ConflictException('Cannot generate UPI QR for a cancelled invoice.');
    }
    if (inv.outstandingPaise <= 0n) {
      throw new ConflictException('Invoice has zero outstanding balance remaining.');
    }

    const bank = financialAccountId
      ? await this.prisma.bankAccountProfile.findFirst({
          where: { id: financialAccountId, legalEntityId: inv.legalEntityId, isActive: true },
        })
      : await this.prisma.bankAccountProfile.findFirst({
          where: {
            legalEntityId: inv.legalEntityId,
            isActive: true,
            upiId: { not: null },
          },
          orderBy: [{ isDefaultForReceipts: 'desc' }, { createdAt: 'asc' }],
        });

    const pgConfig = !bank?.upiId
      ? await this.prisma.paymentProviderConfig.findFirst({
          where: { legalEntityId: inv.legalEntityId, defaultUpiId: { not: null } },
        })
      : null;

    const upiId = bank?.upiId || pgConfig?.defaultUpiId;
    if (!upiId) {
      throw new BadRequestException(
        'Configure a merchant UPI ID on a Bank Account profile before generating UPI payment QRs.',
      );
    }

    const payeeName =
      bank?.upiPayeeName ||
      pgConfig?.defaultPayeeName ||
      inv.organization.legalBusinessName ||
      inv.organization.name;

    const docRef = inv.invoiceNumber ?? inv.draftNumber;
    const upiUri = buildUpiPayUri({
      upiId,
      payeeName,
      amountPaise: inv.outstandingPaise,
      currencyExponent: inv.organization.currencyExponent,
      transactionRef: docRef,
      note: `Payment for ${docRef} - ${inv.customer.customerCode}`,
    });

    const qr = generateQrCode(upiUri);

    await this.prisma.invoice.update({
      where: { id: inv.id },
      data: { upiUriSnapshot: upiUri },
    });

    await this.auditService.record({
      organizationId,
      branchId: inv.branchId,
      actorUserId,
      action: 'INVOICE_UPI_QR_GENERATED',
      resourceType: 'INVOICE',
      resourceId: inv.id,
      metadata: {
        invoiceNumber: docRef,
        outstandingPaiseStr: inv.outstandingPaise.toString(),
        autoMarkedPaid: false,
      },
    });

    return {
      invoiceId: inv.id,
      invoiceNumber: docRef,
      paymentStatus: inv.paymentStatus,
      amount: toMoney(
        inv.outstandingPaise,
        inv.organization.baseCurrency,
        inv.organization.currencyExponent,
      ),
      upiId,
      payeeName,
      upiUri,
      qrSize: qr.size,
      qrModules: qr.modules,
      qrSvg: qr.svg,
      paymentConfirmed: false,
      notice:
        'QR generation prepares a payment request only. Invoice remains UNPAID/PARTIAL until payment receipt is verified and posted.',
    };
  }

  async getInvoicePdf(organizationId: string, invoiceId: string) {
    const inv = await this.prisma.invoice.findFirst({
      where: { id: invoiceId, organizationId },
      include: {
        organization: true,
        legalEntity: true,
        branch: true,
        customer: true,
        lines: { orderBy: { lineOrder: 'asc' } },
      },
    });
    if (!inv) throw new NotFoundException('Invoice not found.');

    const exp = inv.organization.currencyExponent;
    const fmt = (p: bigint) =>
      `${inv.currency} ${MoneyHelper.paiseToDecimalString(p, exp)}`;
    const docNum = inv.invoiceNumber ?? inv.draftNumber;

    const buffer = await buildBrandedFinancialPdf({
      documentKind: 'INVOICE',
      documentNumber: docNum,
      statusLabel: `${inv.status} / ${inv.paymentStatus}`,
      issueDate: formatDateIso(inv.issueDate),
      dueDate: formatDateIso(inv.dueDate),
      legalBusinessName:
        inv.organization.legalBusinessName || inv.legalEntity.legalName,
      businessAddress:
        inv.legalEntity.billingAddress || inv.organization.businessAddress,
      branchName: inv.branch.name,
      gstin: inv.legalEntity.gstin || inv.organization.taxRegistrationNumber,
      customerName: inv.customer.fullName,
      customerCode: inv.customer.customerCode,
      customerContact: inv.customer.phone || inv.customer.email,
      lines: inv.lines.map((l) => ({
        item: l.description,
        qty: l.quantity.toString(),
        unitPrice: fmt(l.unitPricePaise),
        tax: fmt(l.taxPaise),
        total: fmt(l.lineTotalPaise),
      })),
      summaryRows: [
        { label: 'Taxable Subtotal', value: fmt(inv.subtotalPaise) },
        { label: 'Tax (GST)', value: fmt(inv.taxTotalPaise) },
        { label: 'Grand Total', value: fmt(inv.grandTotalPaise), bold: true },
        { label: 'Paid', value: fmt(inv.paidPaise) },
        { label: 'Credited', value: fmt(inv.creditedPaise) },
        { label: 'Balance Due', value: fmt(inv.outstandingPaise), bold: true },
      ],
      footerNote:
        inv.notes ||
        'Generated by FORGE FITNESS Owner Finance Console. Subject to official payment verification.',
    });

    return {
      fileName: `${docNum}.pdf`,
      buffer,
    };
  }

  async getReceiptPdf(organizationId: string, paymentId: string) {
    const pay = await this.prisma.payment.findFirst({
      where: { id: paymentId, organizationId },
      include: {
        organization: true,
        legalEntity: true,
        branch: true,
        customer: true,
        financialAccount: true,
        receipt: true,
        allocations: {
          where: { status: 'ACTIVE' },
          include: { invoice: { select: { invoiceNumber: true, draftNumber: true } } },
        },
      },
    });
    if (!pay || !pay.receipt) {
      throw new NotFoundException('Official payment receipt not found (payment may still be PENDING).');
    }

    const exp = pay.organization.currencyExponent;
    const fmt = (p: bigint) =>
      `${pay.currency} ${MoneyHelper.paiseToDecimalString(p, exp)}`;

    const lines = pay.allocations.map((a) => ({
      item: `Applied to Invoice ${a.invoice.invoiceNumber ?? a.invoice.draftNumber}`,
      qty: '1',
      unitPrice: fmt(a.amountPaise),
      tax: fmt(0n),
      total: fmt(a.amountPaise),
    }));
    if (pay.unallocatedAdvancePaise > 0n) {
      lines.push({
        item: 'Unallocated Customer Advance (2120)',
        qty: '1',
        unitPrice: fmt(pay.unallocatedAdvancePaise),
        tax: fmt(0n),
        total: fmt(pay.unallocatedAdvancePaise),
      });
    }

    const buffer = await buildBrandedFinancialPdf({
      documentKind: 'PAYMENT RECEIPT',
      documentNumber: pay.receipt.receiptNumber,
      statusLabel: `${pay.status} (${pay.paymentMethod})`,
      issueDate: formatDateIso(pay.receipt.issuedDate),
      legalBusinessName:
        pay.organization.legalBusinessName || pay.legalEntity.legalName,
      businessAddress:
        pay.legalEntity.billingAddress || pay.organization.businessAddress,
      branchName: pay.branch.name,
      gstin: pay.legalEntity.gstin || pay.organization.taxRegistrationNumber,
      customerName: pay.customer.fullName,
      customerCode: pay.customer.customerCode,
      customerContact: pay.customer.phone || pay.customer.email,
      lines,
      summaryRows: [
        { label: 'Amount Received', value: fmt(pay.amountPaise), bold: true },
        { label: 'Allocated to Invoices', value: fmt(pay.allocatedPaise) },
        { label: 'Advance Remaining', value: fmt(pay.unallocatedAdvancePaise) },
        { label: 'Deposit Account', value: pay.financialAccount.name },
      ],
      footerNote: `Ref: ${pay.transactionReference || pay.paymentNumber || pay.receipt.receiptNumber}. Verified by FORGE FITNESS.`,
    });

    return {
      fileName: `${pay.receipt.receiptNumber}.pdf`,
      buffer,
    };
  }

  async sendInvoiceWhatsappNotice(
    organizationId: string,
    actorUserId: string,
    invoiceId: string,
  ) {
    const inv = await this.prisma.invoice.findFirst({
      where: { id: invoiceId, organizationId },
      include: { customer: true, organization: true },
    });
    if (!inv) throw new NotFoundException('Invoice not found.');
    const docNum = inv.invoiceNumber ?? inv.draftNumber;
    const amountStr = `${inv.currency} ${MoneyHelper.paiseToDecimalString(inv.outstandingPaise, inv.organization.currencyExponent)}`;

    const providerOut = await this.messagingProvider.sendMessage({
      organizationId,
      branchId: inv.branchId,
      channel: 'WHATSAPP_OPENWA',
      recipientAddress: inv.customer.phone || inv.customer.customerCode,
      bodyText: `Invoice ${docNum} balance due: ${amountStr}`,
      idempotencyKey: `inv-wa:${inv.id}`,
      hasExplicitConsent: inv.customer.communicationConsent,
      isOptedOut: false,
      messagingPaused: false,
    });

    await this.auditService.record({
      organizationId,
      branchId: inv.branchId,
      actorUserId,
      action: 'INVOICE_WHATSAPP_NOTICE_DEFERRED_MOCK',
      resourceType: 'INVOICE',
      resourceId: inv.id,
      metadata: {
        provider: this.messagingProvider.providerName,
        deliveryState: providerOut.deliveryState,
        liveWhatsappEnabled: false,
        scheduledPhase: 6,
      },
    });

    return {
      deliveredLive: false,
      provider: this.messagingProvider.providerName,
      deliveryState: providerOut.deliveryState,
      scheduledPhase: 6,
      notice:
        'Live WhatsApp delivery is disabled until Phase 6 Messaging & OpenWA Governance. Use Invoice PDF download or UPI QR meanwhile.',
    };
  }

  private invoiceInclude() {
    return {
      customer: { select: { id: true, customerCode: true, fullName: true, phone: true } },
      branch: { select: { id: true, code: true, name: true } },
      membershipContract: { select: { id: true, contractNumber: true, status: true } },
      lines: {
        orderBy: { lineOrder: 'asc' as const },
        include: {
          account: { select: { id: true, code: true, name: true } },
          taxCode: { select: { id: true, code: true, name: true, rateBps: true } },
        },
      },
    };
  }

  private paymentInclude() {
    return {
      customer: { select: { id: true, customerCode: true, fullName: true, phone: true } },
      branch: { select: { id: true, code: true, name: true } },
      financialAccount: { select: { id: true, name: true } },
      receipt: { select: { id: true, receiptNumber: true, issuedDate: true } },
      allocations: {
        where: { status: 'ACTIVE' },
        include: {
          invoice: { select: { id: true, invoiceNumber: true, draftNumber: true } },
        },
      },
    };
  }

  private serializeInvoice(
    i: {
      id: string;
      draftNumber: string;
      invoiceNumber: string | null;
      invoiceType: string;
      status: string;
      paymentStatus: string;
      issueDate: Date;
      serviceStartDate: Date | null;
      serviceEndDate: Date | null;
      dueDate: Date;
      subtotalPaise: bigint;
      discountPaise: bigint;
      taxTotalPaise: bigint;
      grandTotalPaise: bigint;
      paidPaise: bigint;
      creditedPaise: bigint;
      outstandingPaise: bigint;
      upiUriSnapshot: string | null;
      journalEntryId: string | null;
      reversalJournalId: string | null;
      notes: string | null;
      customer: { id: string; customerCode: string; fullName: string; phone: string | null };
      branch: { id: string; code: string; name: string };
      membershipContract: { id: string; contractNumber: string; status: string } | null;
      lines: Array<{
        id: string;
        lineOrder: number;
        description: string;
        deferRevenue: boolean;
        deferralMonths: number | null;
        quantity: Prisma.Decimal;
        unitPricePaise: bigint;
        discountPaise: bigint;
        taxMode: TaxMode;
        taxableBasePaise: bigint;
        cgstPaise: bigint;
        sgstPaise: bigint;
        igstPaise: bigint;
        taxPaise: bigint;
        lineTotalPaise: bigint;
        account: { id: string; code: string; name: string };
        taxCode: { id: string; code: string; name: string; rateBps: number } | null;
      }>;
    },
    cur: string,
    exp: number,
  ) {
    return {
      id: i.id,
      draftNumber: i.draftNumber,
      invoiceNumber: i.invoiceNumber,
      invoiceType: i.invoiceType,
      status: i.status,
      paymentStatus: i.paymentStatus,
      issueDate: formatDateIso(i.issueDate),
      serviceStartDate: i.serviceStartDate ? formatDateIso(i.serviceStartDate) : null,
      serviceEndDate: i.serviceEndDate ? formatDateIso(i.serviceEndDate) : null,
      dueDate: formatDateIso(i.dueDate),
      subtotal: toMoney(i.subtotalPaise, cur, exp),
      discount: toMoney(i.discountPaise, cur, exp),
      taxTotal: toMoney(i.taxTotalPaise, cur, exp),
      grandTotal: toMoney(i.grandTotalPaise, cur, exp),
      paid: toMoney(i.paidPaise, cur, exp),
      credited: toMoney(i.creditedPaise, cur, exp),
      outstanding: toMoney(i.outstandingPaise, cur, exp),
      upiUriSnapshot: i.upiUriSnapshot,
      journalEntryId: i.journalEntryId,
      reversalJournalId: i.reversalJournalId,
      notes: i.notes,
      customer: i.customer,
      branch: i.branch,
      membershipContract: i.membershipContract,
      lines: i.lines.map((l) => ({
        id: l.id,
        lineOrder: l.lineOrder,
        description: l.description,
        deferRevenue: l.deferRevenue,
        deferralMonths: l.deferralMonths,
        quantity: l.quantity.toString(),
        unitPrice: toMoney(l.unitPricePaise, cur, exp),
        discount: toMoney(l.discountPaise, cur, exp),
        taxMode: l.taxMode,
        taxableBase: toMoney(l.taxableBasePaise, cur, exp),
        cgst: toMoney(l.cgstPaise, cur, exp),
        sgst: toMoney(l.sgstPaise, cur, exp),
        igst: toMoney(l.igstPaise, cur, exp),
        tax: toMoney(l.taxPaise, cur, exp),
        lineTotal: toMoney(l.lineTotalPaise, cur, exp),
        account: l.account,
        taxCode: l.taxCode,
      })),
    };
  }

  private serializePayment(
    p: {
      id: string;
      paymentNumber: string | null;
      status: string;
      paymentMethod: string;
      paymentDate: Date;
      amountPaise: bigint;
      allocatedPaise: bigint;
      refundedPaise: bigint;
      unallocatedAdvancePaise: bigint;
      transactionReference: string | null;
      verificationStatus: string;
      verificationMethod: string | null;
      journalEntryId: string | null;
      attachmentId: string | null;
      customer: { id: string; customerCode: string; fullName: string; phone: string | null };
      branch: { id: string; code: string; name: string };
      financialAccount: { id: string; name: string };
      receipt: { id: string; receiptNumber: string; issuedDate: Date } | null;
      allocations: Array<{
        id: string;
        invoiceId: string;
        amountPaise: bigint;
        invoice: { id: string; invoiceNumber: string | null; draftNumber: string };
      }>;
    },
    cur: string,
    exp: number,
  ) {
    return {
      id: p.id,
      paymentNumber: p.paymentNumber,
      status: p.status,
      paymentMethod: p.paymentMethod,
      paymentDate: formatDateIso(p.paymentDate),
      amount: toMoney(p.amountPaise, cur, exp),
      allocated: toMoney(p.allocatedPaise, cur, exp),
      refunded: toMoney(p.refundedPaise, cur, exp),
      unallocatedAdvance: toMoney(p.unallocatedAdvancePaise, cur, exp),
      transactionReference: p.transactionReference,
      verificationStatus: p.verificationStatus,
      verificationMethod: p.verificationMethod,
      journalEntryId: p.journalEntryId,
      attachmentId: p.attachmentId,
      customer: p.customer,
      branch: p.branch,
      financialAccount: p.financialAccount,
      receipt: p.receipt
        ? {
            id: p.receipt.id,
            receiptNumber: p.receipt.receiptNumber,
            issuedDate: formatDateIso(p.receipt.issuedDate),
          }
        : null,
      allocations: p.allocations.map((a) => ({
        id: a.id,
        invoiceId: a.invoiceId,
        invoiceNumber: a.invoice.invoiceNumber ?? a.invoice.draftNumber,
        amount: toMoney(a.amountPaise, cur, exp),
      })),
    };
  }

  private serializeCreditNote(
    cn: {
      id: string;
      creditNoteNumber: string | null;
      status: string;
      issueDate: Date;
      reason: string;
      subtotalReversalPaise: bigint;
      taxReversalPaise: bigint;
      totalAmountPaise: bigint;
      appliedPaise: bigint;
      refundedPaise: bigint;
      adjustsDeferredRevenuePaise: bigint;
      adjustsRecognizedRevenuePaise: bigint;
      invoiceId: string | null;
      journalEntryId: string | null;
      customer: { id: string; customerCode: string; fullName: string };
    },
    cur: string,
    exp: number,
  ) {
    const refundableRem = cn.totalAmountPaise - cn.appliedPaise - cn.refundedPaise;
    return {
      id: cn.id,
      creditNoteNumber: cn.creditNoteNumber,
      status: cn.status,
      issueDate: formatDateIso(cn.issueDate),
      reason: cn.reason,
      invoiceId: cn.invoiceId,
      journalEntryId: cn.journalEntryId,
      customer: cn.customer,
      subtotalReversal: toMoney(cn.subtotalReversalPaise, cur, exp),
      taxReversal: toMoney(cn.taxReversalPaise, cur, exp),
      totalAmount: toMoney(cn.totalAmountPaise, cur, exp),
      applied: toMoney(cn.appliedPaise, cur, exp),
      refunded: toMoney(cn.refundedPaise, cur, exp),
      availableForRefund: toMoney(refundableRem, cur, exp),
      adjustsDeferredRevenue: toMoney(cn.adjustsDeferredRevenuePaise, cur, exp),
      adjustsRecognizedRevenue: toMoney(cn.adjustsRecognizedRevenuePaise, cur, exp),
    };
  }

  private serializeRefund(
    r: {
      id: string;
      refundNumber: string | null;
      status: string;
      refundDate: Date;
      amountPaise: bigint;
      method: string;
      referenceNumber: string | null;
      reason: string;
      paymentId: string | null;
      creditNoteId: string | null;
      journalEntryId: string | null;
      customer: { id: string; customerCode: string; fullName: string };
      financialAccount: { id: string; name: string };
    },
    cur: string,
    exp: number,
  ) {
    return {
      id: r.id,
      refundNumber: r.refundNumber,
      status: r.status,
      refundDate: formatDateIso(r.refundDate),
      amount: toMoney(r.amountPaise, cur, exp),
      method: r.method,
      referenceNumber: r.referenceNumber,
      reason: r.reason,
      paymentId: r.paymentId,
      creditNoteId: r.creditNoteId,
      journalEntryId: r.journalEntryId,
      customer: r.customer,
      financialAccount: r.financialAccount,
    };
  }
}
