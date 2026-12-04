import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { JournalSourceType, LoanMethod, Prisma } from '@prisma/client';
import { MoneyHelper } from '../../common/money/money.helper';
import { PrismaService } from '../../prisma/prisma.service';
import { AccountingPostingService } from '../accounting/accounting-posting.service';
import { AccountingSetupService } from '../accounting/accounting-setup.service';
import { OwnerAuditService } from '../audit/owner-audit.service';
import { OwnerResolvedContext } from '../rbac/owner-rbac.decorator';
import {
  CreateLoanDto,
  RecordLoanRepaymentDto,
  SettlePayableDto,
} from './finance.dto';
import {
  allocateOperationalNumberTx,
  assertBranchInEntityTx,
  formatDateIso,
  parseIsoDateStrict,
  resolveEffectiveBranchFilter,
  toMoney,
} from './finance.helpers';

export type AgingBucketKey =
  | 'CURRENT'
  | 'DAYS_1_30'
  | 'DAYS_31_60'
  | 'DAYS_61_90'
  | 'DAYS_90_PLUS';

@Injectable()
export class DebtService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly setupService: AccountingSetupService,
    private readonly postingService: AccountingPostingService,
    private readonly auditService: OwnerAuditService,
  ) {}

  private classifyAgingBucket(dueDate: Date, asOfDate: Date): {
    bucket: AgingBucketKey;
    daysOverdue: number;
  } {
    const diffDays = Math.floor(
      (asOfDate.getTime() - dueDate.getTime()) / 86400000,
    );
    if (diffDays <= 0) return { bucket: 'CURRENT', daysOverdue: 0 };
    if (diffDays <= 30) return { bucket: 'DAYS_1_30', daysOverdue: diffDays };
    if (diffDays <= 60) return { bucket: 'DAYS_31_60', daysOverdue: diffDays };
    if (diffDays <= 90) return { bucket: 'DAYS_61_90', daysOverdue: diffDays };
    return { bucket: 'DAYS_90_PLUS', daysOverdue: diffDays };
  }

  private emptyAgingBuckets(cur: string, exp: number) {
    return {
      CURRENT: toMoney(0n, cur, exp),
      DAYS_1_30: toMoney(0n, cur, exp),
      DAYS_31_60: toMoney(0n, cur, exp),
      DAYS_61_90: toMoney(0n, cur, exp),
      DAYS_90_PLUS: toMoney(0n, cur, exp),
    };
  }

  private async getControlGlBalance(
    legalEntityId: string,
    accountCode: string,
    asOfDate: Date,
    normalDebit: boolean,
    branchId?: string,
  ): Promise<bigint> {
    const rows = await this.prisma.$queryRaw<
      Array<{ netDebitMinusCredit: bigint }>
    >`
      SELECT COALESCE(SUM(jl."debitPaise" - jl."creditPaise"), 0)::bigint AS "netDebitMinusCredit"
      FROM "JournalLine" jl
      JOIN "JournalEntry" je ON je.id = jl."journalEntryId"
      JOIN "Account" a ON a.id = jl."accountId"
      WHERE je."legalEntityId" = ${legalEntityId}
        AND je.status = 'POSTED'
        AND a.code = ${accountCode}
        AND je."postingDate" <= ${asOfDate}::date
        AND (${branchId ?? null}::text IS NULL OR jl."branchId" = ${branchId ?? null})
    `;
    const netDrMinusCr = BigInt(rows[0]?.netDebitMinusCredit ?? 0n);
    return normalDebit ? netDrMinusCr : -netDrMinusCr;
  }

  async getDebtOverview(
    organizationId: string,
    legalEntityId?: string,
    asOfStr?: string,
    requestedBranchId?: string,
    ownerCtx?: OwnerResolvedContext,
  ) {
    const { organization, legalEntity } = await this.setupService.resolveEntity(
      organizationId,
      legalEntityId,
    );
    const branchId = ownerCtx
      ? resolveEffectiveBranchFilter(ownerCtx, requestedBranchId, true)
      : requestedBranchId;
    const asOfIso = asOfStr ?? formatDateIso(new Date());
    const asOfDate = parseIsoDateStrict(asOfIso);
    const cur = organization.baseCurrency;
    const exp = organization.currencyExponent;

    const [ar, ap, loans, glAr, glAp, glLoans, glAdv] = await Promise.all([
      this.listReceivables(
        organization.id,
        { legalEntityId: legalEntity.id, branchId, asOf: asOfIso },
        ownerCtx,
      ),
      this.listPayables(
        organization.id,
        { legalEntityId: legalEntity.id, branchId, asOf: asOfIso },
        ownerCtx,
      ),
      this.listLoans(organization.id, legalEntity.id, asOfIso, branchId, ownerCtx),
      this.getControlGlBalance(legalEntity.id, '1100', asOfDate, true, branchId),
      this.getControlGlBalance(legalEntity.id, '2010', asOfDate, false, branchId),
      this.getControlGlBalance(legalEntity.id, '2510', asOfDate, false, branchId),
      this.getControlGlBalance(legalEntity.id, '2120', asOfDate, false, branchId),
    ]);

    const arSubPaise = BigInt(ar.totalOutstanding.amountPaiseStr);
    const apSubPaise = BigInt(ap.totalOutstanding.amountPaiseStr);
    const loanSubPaise = BigInt(loans.totalOutstandingPrincipal.amountPaiseStr);
    const netDebtPositionPaise = arSubPaise - (apSubPaise + loanSubPaise);

    return {
      legalEntityId: legalEntity.id,
      asOfDate: asOfIso,
      branchId: branchId ?? null,
      receivables: {
        totalOutstanding: ar.totalOutstanding,
        overdueTotal: ar.overdueTotal,
        openCount: ar.items.length,
        aging: ar.aging,
      },
      payables: {
        totalOutstanding: ap.totalOutstanding,
        overdueTotal: ap.overdueTotal,
        openCount: ap.items.length,
        aging: ap.aging,
      },
      loans: {
        totalOutstandingPrincipal: loans.totalOutstandingPrincipal,
        activeLoanCount: loans.items.filter((l) => l.status === 'ACTIVE').length,
      },
      customerAdvanceCredits2120: toMoney(glAdv, cur, exp),
      netReceivableMinusDebtPosition: toMoney(netDebtPositionPaise, cur, exp),
      controlReconciliation: {
        accountsReceivable1100: {
          subledgerTotal: ar.totalOutstanding,
          glBalance: toMoney(glAr, cur, exp),
          difference: toMoney(arSubPaise - glAr, cur, exp),
          isReconciled: arSubPaise === glAr,
        },
        accountsPayable2010: {
          subledgerTotal: ap.totalOutstanding,
          glBalance: toMoney(glAp, cur, exp),
          difference: toMoney(apSubPaise - glAp, cur, exp),
          isReconciled: apSubPaise === glAp,
        },
        loansPayable2510: {
          subledgerTotal: loans.totalOutstandingPrincipal,
          glBalance: toMoney(glLoans, cur, exp),
          difference: toMoney(loanSubPaise - glLoans, cur, exp),
          isReconciled: loanSubPaise === glLoans,
        },
      },
    };
  }

  async listReceivables(
    organizationId: string,
    filters: {
      legalEntityId?: string;
      branchId?: string;
      asOf?: string;
      customerId?: string;
      overdueOnly?: boolean;
      agingBucket?: AgingBucketKey;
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
    const asOfIso = filters.asOf ?? formatDateIso(new Date());
    const asOfDate = parseIsoDateStrict(asOfIso);
    const cur = organization.baseCurrency;
    const exp = organization.currencyExponent;

    const invoices = await this.prisma.invoice.findMany({
      where: {
        legalEntityId: legalEntity.id,
        status: { in: ['POSTED', 'CANCELLED'] },
        issueDate: { lte: asOfDate },
        ...(branchId ? { branchId } : {}),
        ...(filters.customerId ? { customerId: filters.customerId } : {}),
      },
      include: {
        customer: {
          select: {
            id: true,
            customerCode: true,
            fullName: true,
            phone: true,
            preferredContact: true,
          },
        },
        branch: { select: { id: true, code: true, name: true } },
        allocations: {
          where: {
            status: 'ACTIVE',
            payment: { status: 'POSTED', paymentDate: { lte: asOfDate } },
          },
          select: { amountPaise: true },
        },
        creditNoteAllocations: {
          where: {
            creditNote: { status: 'POSTED', issueDate: { lte: asOfDate } },
          },
          select: { amountPaise: true },
        },
        commitments: {
          where: { status: 'OPEN' },
          orderBy: { promisedDate: 'asc' },
          take: 1,
        },
      },
      orderBy: [{ dueDate: 'asc' }, { issueDate: 'asc' }],
    });

    const bucketTotals: Record<AgingBucketKey, bigint> = {
      CURRENT: 0n,
      DAYS_1_30: 0n,
      DAYS_31_60: 0n,
      DAYS_61_90: 0n,
      DAYS_90_PLUS: 0n,
    };
    let totalOutstandingPaise = 0n;
    let overdueTotalPaise = 0n;

    const asOfEndTs = Date.UTC(
      asOfDate.getUTCFullYear(),
      asOfDate.getUTCMonth(),
      asOfDate.getUTCDate(),
      23,
      59,
      59,
      999,
    );

    const items: Array<{
      invoiceId: string;
      invoiceNumber: string;
      issueDate: string;
      dueDate: string;
      daysOverdue: number;
      agingBucket: AgingBucketKey;
      paymentStatus: string;
      customer: {
        id: string;
        customerCode: string;
        fullName: string;
        phone: string | null;
        preferredContact: string;
      };
      branch: { id: string; code: string; name: string };
      grandTotal: ReturnType<typeof toMoney>;
      paidAsOf: ReturnType<typeof toMoney>;
      creditedAsOf: ReturnType<typeof toMoney>;
      outstanding: ReturnType<typeof toMoney>;
      nextCommitment: {
        promisedDate: string;
        promisedAmount: ReturnType<typeof toMoney>;
        note: string;
      } | null;
    }> = [];
    for (const inv of invoices) {
      if (inv.status === 'CANCELLED') {
        if (!inv.cancelledAt || inv.cancelledAt.getTime() <= asOfEndTs) {
          continue;
        }
      }
      const paidAsOf = inv.allocations.reduce((a, b) => a + b.amountPaise, 0n);
      const creditedAsOf = inv.creditNoteAllocations.reduce(
        (a, b) => a + b.amountPaise,
        0n,
      );
      const outstandingAsOf = filters.asOf
        ? inv.grandTotalPaise - paidAsOf - creditedAsOf
        : inv.outstandingPaise;

      if (outstandingAsOf <= 0n) continue;

      const { bucket, daysOverdue } = this.classifyAgingBucket(
        inv.dueDate,
        asOfDate,
      );
      bucketTotals[bucket] += outstandingAsOf;
      totalOutstandingPaise += outstandingAsOf;
      if (daysOverdue > 0) overdueTotalPaise += outstandingAsOf;

      if (filters.overdueOnly && daysOverdue <= 0) continue;
      if (filters.agingBucket && bucket !== filters.agingBucket) continue;

      items.push({
        invoiceId: inv.id,
        invoiceNumber: inv.invoiceNumber ?? inv.draftNumber,
        issueDate: formatDateIso(inv.issueDate),
        dueDate: formatDateIso(inv.dueDate),
        daysOverdue,
        agingBucket: bucket,
        paymentStatus: inv.paymentStatus,
        customer: inv.customer,
        branch: inv.branch,
        grandTotal: toMoney(inv.grandTotalPaise, cur, exp),
        paidAsOf: toMoney(paidAsOf, cur, exp),
        creditedAsOf: toMoney(creditedAsOf, cur, exp),
        outstanding: toMoney(outstandingAsOf, cur, exp),
        nextCommitment: inv.commitments[0]
          ? {
              promisedDate: formatDateIso(inv.commitments[0].promisedDate),
              promisedAmount: toMoney(
                inv.commitments[0].promisedAmountPaise,
                cur,
                exp,
              ),
              note: inv.commitments[0].note,
            }
          : null,
      });
    }

    const aging = this.emptyAgingBuckets(cur, exp);
    for (const k of Object.keys(bucketTotals) as AgingBucketKey[]) {
      aging[k] = toMoney(bucketTotals[k], cur, exp);
    }

    return {
      legalEntityId: legalEntity.id,
      asOfDate: asOfIso,
      totalOutstanding: toMoney(totalOutstandingPaise, cur, exp),
      overdueTotal: toMoney(overdueTotalPaise, cur, exp),
      aging,
      items,
    };
  }

  async listPayables(
    organizationId: string,
    filters: {
      legalEntityId?: string;
      branchId?: string;
      asOf?: string;
      overdueOnly?: boolean;
      status?: string;
      supplierId?: string;
      includePaid?: boolean;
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
    const asOfIso = filters.asOf ?? formatDateIso(new Date());
    const asOfDate = parseIsoDateStrict(asOfIso);
    const cur = organization.baseCurrency;
    const exp = organization.currencyExponent;

    const docs = await this.prisma.payableDocument.findMany({
      where: {
        legalEntityId: legalEntity.id,
        supplierId: filters.supplierId,
        status: filters.status ? filters.status : { not: 'CANCELLED' },
        issueDate: { lte: asOfDate },
        ...(branchId ? { branchId } : {}),
      },
      include: {
        branch: { select: { id: true, code: true, name: true } },
        supplier: { select: { id: true, name: true, category: true, phone: true } },
        settlements: {
          where: { paymentDate: { lte: asOfDate } },
          select: { id: true, amountPaise: true, paymentDate: true, settlementNumber: true },
        },
      },
      orderBy: [{ dueDate: 'asc' }, { issueDate: 'asc' }, { id: 'asc' }],
    });

    const bucketTotals: Record<AgingBucketKey, bigint> = {
      CURRENT: 0n,
      DAYS_1_30: 0n,
      DAYS_31_60: 0n,
      DAYS_61_90: 0n,
      DAYS_90_PLUS: 0n,
    };
    let totalOutstandingPaise = 0n;
    let overdueTotalPaise = 0n;
    const items: Array<{
      id: string;
      documentNumber: string;
      vendorName: string;
      vendorType: string;
      supplier: { id: string; name: string; category: string; phone: string | null } | null;
      branch: { id: string; code: string; name: string };
      issueDate: string;
      dueDate: string;
      daysOverdue: number;
      agingBucket: AgingBucketKey;
      status: string;
      total: ReturnType<typeof toMoney>;
      paidAsOf: ReturnType<typeof toMoney>;
      outstanding: ReturnType<typeof toMoney>;
      expenseId: string | null;
      attachmentId: string | null;
      payments?: Array<{
        id: string; settlementNumber: string; paymentDate: string; amount: ReturnType<typeof toMoney>;
      }>;
      statusAsOf?: 'PAID' | 'PARTIAL' | 'UNPAID';
    }> = [];

    for (const p of docs) {
      const settledAsOf = p.settlements.reduce((a, s) => a + s.amountPaise, 0n);
      const outstandingAsOf = filters.asOf
        ? p.totalPaise - settledAsOf
        : p.outstandingPaise;

      if (!filters.status && !filters.includePaid && outstandingAsOf <= 0n) continue;

      const { bucket, daysOverdue } = this.classifyAgingBucket(
        p.dueDate,
        asOfDate,
      );
      if (outstandingAsOf > 0n) {
        bucketTotals[bucket] += outstandingAsOf;
        totalOutstandingPaise += outstandingAsOf;
        if (daysOverdue > 0) overdueTotalPaise += outstandingAsOf;
      }

      if (filters.overdueOnly && daysOverdue <= 0) continue;

      items.push({
        id: p.id,
        documentNumber: p.documentNumber,
        vendorName: p.vendorName,
        vendorType: p.vendorType,
        supplier: p.supplier,
        branch: p.branch,
        issueDate: formatDateIso(p.issueDate),
        dueDate: formatDateIso(p.dueDate),
        daysOverdue,
        agingBucket: bucket,
        status: p.status,
        total: toMoney(p.totalPaise, cur, exp),
        paidAsOf: toMoney(settledAsOf, cur, exp),
        outstanding: toMoney(outstandingAsOf, cur, exp),
        expenseId: p.expenseId,
        attachmentId: p.attachmentId,
        ...(filters.supplierId ? {
          statusAsOf: outstandingAsOf <= 0n ? 'PAID' : settledAsOf > 0n ? 'PARTIAL' : 'UNPAID',
          payments: p.settlements.map((payment) => ({
            id: payment.id,
            settlementNumber: payment.settlementNumber,
            paymentDate: formatDateIso(payment.paymentDate),
            amount: toMoney(payment.amountPaise, cur, exp),
          })),
        } : {}),
      });
    }

    const aging = this.emptyAgingBuckets(cur, exp);
    for (const k of Object.keys(bucketTotals) as AgingBucketKey[]) {
      aging[k] = toMoney(bucketTotals[k], cur, exp);
    }

    return {
      legalEntityId: legalEntity.id,
      asOfDate: asOfIso,
      totalOutstanding: toMoney(totalOutstandingPaise, cur, exp),
      overdueTotal: toMoney(overdueTotalPaise, cur, exp),
      aging,
      items,
    };
  }

  async supplierLedger(
    scope: OwnerResolvedContext,
    supplierId: string,
    query: { branchId?: string; asOf?: string; after?: string; limit?: number },
  ) {
    const supplier = await this.prisma.supplierContact.findFirst({
      where: { id: supplierId, organizationId: scope.organizationId },
      select: { id: true, name: true, category: true, legalEntityId: true, isActive: true },
    });
    if (!supplier) throw new NotFoundException('Supplier not found.');

    const ledger = await this.listPayables(scope.organizationId, {
      legalEntityId: supplier.legalEntityId,
      supplierId,
      branchId: query.branchId,
      asOf: query.asOf ?? formatDateIso(new Date()),
      includePaid: true,
    }, scope);
    const index = query.after ? ledger.items.findIndex((payable) => payable.id === query.after) : -1;
    if (query.after && index < 0) throw new BadRequestException('Supplier ledger cursor is invalid.');
    const limit = query.limit ?? 50;
    if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
      throw new BadRequestException('limit must be an integer between 1 and 100.');
    }
    const items = ledger.items.slice(index + 1, index + 1 + limit);
    return {
      ...ledger, supplier, items,
      nextCursor: index + 1 + limit < ledger.items.length ? items[items.length - 1].id : null,
    };
  }

  async settlePayable(
    organizationId: string,
    actorUserId: string,
    payableId: string,
    dto: SettlePayableDto,
    ownerCtx?: OwnerResolvedContext,
  ) {
    const amountPaise = MoneyHelper.parseMinorUnitsInput(dto.amountPaiseStr);
    if (amountPaise <= 0n) {
      throw new BadRequestException('Settlement amount must be positive.');
    }

    const existing = await this.prisma.payableDocument.findFirst({
      where: { id: payableId, organizationId },
    });
    if (!existing) throw new NotFoundException('Payable document not found.');
    if (ownerCtx) resolveEffectiveBranchFilter(ownerCtx, existing.branchId, false);

    const org = await this.prisma.organization.findUniqueOrThrow({
      where: { id: organizationId },
    });

    const replay = await this.prisma.payableSettlement.findUnique({
      where: {
        legalEntityId_idempotencyKey: {
          legalEntityId: existing.legalEntityId,
          idempotencyKey: dto.idempotencyKey,
        },
      },
      include: { payable: true },
    });
    if (replay) {
      return {
        idempotentReplay: true,
        settlementNumber: replay.settlementNumber,
        amount: toMoney(replay.amountPaise, org.baseCurrency, org.currencyExponent),
        payableOutstanding: toMoney(
          replay.payable.outstandingPaise,
          org.baseCurrency,
          org.currencyExponent,
        ),
        payableStatus: replay.payable.status,
      };
    }

    const result = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "PayableDocument" WHERE id = ${payableId} FOR UPDATE`;
      const payable = await tx.payableDocument.findUniqueOrThrow({
        where: { id: payableId },
      });
      if (payable.status === 'CANCELLED' || payable.status === 'PAID') {
        throw new ConflictException(
          `Payable ${payable.documentNumber} cannot be settled (status: ${payable.status}).`,
        );
      }
      if (amountPaise > payable.outstandingPaise) {
        throw new ConflictException(
          `Settlement ${amountPaise.toString()} exceeds remaining payable ${payable.outstandingPaise.toString()}.`,
        );
      }

      const bankProfile = await tx.bankAccountProfile.findFirst({
        where: {
          id: dto.financialAccountId,
          legalEntityId: payable.legalEntityId,
          isActive: true,
        },
        include: { glAccount: true },
      });
      if (!bankProfile) {
        throw new NotFoundException('Bank or cash account profile not found.');
      }

      const settlementNumber = await allocateOperationalNumberTx(
        tx,
        organizationId,
        payable.legalEntityId,
        'STL',
        'STL',
      );

      const settlement = await tx.payableSettlement.create({
        data: {
          organizationId,
          legalEntityId: payable.legalEntityId,
          payableId: payable.id,
          financialAccountId: bankProfile.id,
          settlementNumber,
          paymentDate: parseIsoDateStrict(dto.paymentDate),
          amountPaise,
          method: dto.method,
          referenceNumber: dto.referenceNumber?.trim() || null,
          notes: dto.notes?.trim() || null,
          idempotencyKey: dto.idempotencyKey,
          createdByUserId: actorUserId,
        },
      });

      const posting = await this.postingService.postInternalEventInTx(tx, {
        organizationId,
        legalEntityId: payable.legalEntityId,
        actorUserId,
        branchId: payable.branchId,
        sourceModule: 'DEBT_AP',
        sourceType: JournalSourceType.PAYABLE_SETTLEMENT,
        sourceEntityType: 'PAYABLE_SETTLEMENT',
        sourceEntityId: settlement.id,
        documentNumber: settlementNumber,
        idempotencyKey: `payable-settle:${settlement.id}`,
        postingDate: dto.paymentDate,
        description: `Payable settlement ${settlementNumber} to ${payable.vendorName} (${payable.documentNumber})`,
        referenceNumber: dto.referenceNumber?.trim() || settlementNumber,
        lines: [
          {
            accountCode: '2010',
            branchId: payable.branchId,
            debitPaise: amountPaise,
            description: `Settle AP ${payable.documentNumber}`,
          },
          {
            accountCode: bankProfile.glAccount.code,
            branchId: payable.branchId,
            creditPaise: amountPaise,
            description: `Paid from ${bankProfile.name}`,
          },
        ],
      });

      const nextPaid = payable.paidPaise + amountPaise;
      const nextOut = payable.totalPaise - nextPaid;
      const nextStatus = nextOut === 0n ? 'PAID' : 'PARTIAL';

      await tx.payableSettlement.update({
        where: { id: settlement.id },
        data: { journalEntryId: posting.journal.id },
      });

      const updatedPayable = await tx.payableDocument.update({
        where: { id: payable.id },
        data: {
          paidPaise: nextPaid,
          outstandingPaise: nextOut,
          status: nextStatus,
        },
      });

      return { settlement, updatedPayable, journalId: posting.journal.id };
    });

    await this.auditService.record({
      organizationId,
      branchId: existing.branchId,
      actorUserId,
      action: 'PAYABLE_SETTLED',
      resourceType: 'PAYABLE_DOCUMENT',
      resourceId: existing.id,
      metadata: {
        settlementNumber: result.settlement.settlementNumber,
        amountPaiseStr: amountPaise.toString(),
        payableStatus: result.updatedPayable.status,
      },
    });

    return {
      idempotentReplay: false,
      settlementNumber: result.settlement.settlementNumber,
      journalEntryId: result.journalId,
      amount: toMoney(amountPaise, org.baseCurrency, org.currencyExponent),
      payableOutstanding: toMoney(
        result.updatedPayable.outstandingPaise,
        org.baseCurrency,
        org.currencyExponent,
      ),
      payableStatus: result.updatedPayable.status,
    };
  }

  private addMonthsUtc(baseDate: Date, months: number): Date {
    return new Date(
      Date.UTC(
        baseDate.getUTCFullYear(),
        baseDate.getUTCMonth() + months,
        baseDate.getUTCDate(),
      ),
    );
  }

  private buildLoanSchedule(dto: CreateLoanDto, principalPaise: bigint): Array<{
    installmentNumber: number;
    dueDate: Date;
    principalDuePaise: bigint;
    interestDuePaise: bigint;
  }> {
    const startDate = parseIsoDateStrict(dto.startDate);
    if (dto.method === 'MANUAL') {
      if (!dto.manualSchedule || dto.manualSchedule.length === 0) {
        throw new BadRequestException(
          'manualSchedule is required when loan method is MANUAL.',
        );
      }
      let sumP = 0n;
      const rows = dto.manualSchedule.map((item, idx) => {
        const p = MoneyHelper.parseMinorUnitsInput(item.principalDuePaiseStr);
        const intAmt = MoneyHelper.parseMinorUnitsInput(item.interestDuePaiseStr);
        sumP += p;
        return {
          installmentNumber: idx + 1,
          dueDate: parseIsoDateStrict(item.dueDate),
          principalDuePaise: p,
          interestDuePaise: intAmt,
        };
      });
      if (sumP !== principalPaise) {
        throw new BadRequestException(
          `Manual loan schedule principal sum (${sumP.toString()}) must equal loan principal (${principalPaise.toString()}).`,
        );
      }
      return rows;
    }

    const periodMonths = dto.repaymentFrequency === 'QUARTERLY' ? 3 : 1;
    const count = Math.max(1, Math.ceil(dto.termMonths / periodMonths));

    if (dto.method === 'FIXED_FLAT') {
      const totalInterest = MoneyHelper.roundHalfUpDivision(
        principalPaise * BigInt(dto.interestRateBps) * BigInt(dto.termMonths),
        120000n,
      );
      const principalParts = MoneyHelper.allocateEvenlyPaise(principalPaise, count);
      const interestParts = MoneyHelper.allocateEvenlyPaise(totalInterest, count);
      return principalParts.map((p, idx) => ({
        installmentNumber: idx + 1,
        dueDate: this.addMonthsUtc(startDate, (idx + 1) * periodMonths),
        principalDuePaise: p,
        interestDuePaise: interestParts[idx],
      }));
    }

    // REDUCING_BALANCE
    const periodicRateNum = (dto.interestRateBps / 10000) * (periodMonths / 12);
    let targetInstallment = 0n;
    if (periodicRateNum > 0) {
      const factor = Math.pow(1 + periodicRateNum, count);
      const emiRatio = (periodicRateNum * factor) / (factor - 1);
      targetInstallment = BigInt(
        Math.round(Number(principalPaise) * emiRatio),
      );
    }

    const out: Array<{
      installmentNumber: number;
      dueDate: Date;
      principalDuePaise: bigint;
      interestDuePaise: bigint;
    }> = [];
    let remaining = principalPaise;
    const evenPrincipals = MoneyHelper.allocateEvenlyPaise(principalPaise, count);

    for (let i = 0; i < count; i++) {
      const isLast = i === count - 1;
      const interestDue = MoneyHelper.roundHalfUpDivision(
        remaining * BigInt(dto.interestRateBps) * BigInt(periodMonths),
        120000n,
      );
      let principalDue: bigint;
      if (isLast) {
        principalDue = remaining;
      } else if (dto.interestRateBps === 0) {
        principalDue = evenPrincipals[i];
      } else {
        principalDue = targetInstallment - interestDue;
        if (principalDue < 0n) principalDue = evenPrincipals[i];
        if (principalDue > remaining) principalDue = remaining;
      }
      remaining -= principalDue;
      out.push({
        installmentNumber: i + 1,
        dueDate: this.addMonthsUtc(startDate, (i + 1) * periodMonths),
        principalDuePaise: principalDue,
        interestDuePaise: interestDue,
      });
    }
    return out;
  }

  async createLoan(
    organizationId: string,
    actorUserId: string,
    dto: CreateLoanDto,
  ) {
    const { organization, legalEntity } = await this.setupService.resolveEntity(
      organizationId,
      dto.legalEntityId,
    );
    const principalPaise = MoneyHelper.parseMinorUnitsInput(dto.principalPaiseStr);
    if (principalPaise <= 0n) {
      throw new BadRequestException('Loan principal must be positive.');
    }

    const replay = await this.prisma.loan.findUnique({
      where: {
        legalEntityId_idempotencyKey: {
          legalEntityId: legalEntity.id,
          idempotencyKey: dto.idempotencyKey,
        },
      },
      include: {
        installments: { orderBy: { installmentNumber: 'asc' } },
        disbursementAccount: { select: { id: true, name: true } },
      },
    });
    if (replay) {
      return {
        idempotentReplay: true,
        loan: this.serializeLoan(
          replay,
          organization.baseCurrency,
          organization.currencyExponent,
        ),
      };
    }

    const schedule = this.buildLoanSchedule(dto, principalPaise);

    const created = await this.prisma.$transaction(async (tx) => {
      if (dto.branchId) {
        await assertBranchInEntityTx(tx, organization.id, legalEntity.id, dto.branchId);
      }

      const bankProfile = await tx.bankAccountProfile.findFirst({
        where: {
          id: dto.disbursementAccountId,
          legalEntityId: legalEntity.id,
          isActive: true,
        },
        include: { glAccount: true },
      });
      if (!bankProfile) {
        throw new NotFoundException('Disbursement bank/cash account profile not found.');
      }

      const loanNumber = await allocateOperationalNumberTx(
        tx,
        organization.id,
        legalEntity.id,
        'LN',
        'LN',
      );

      const loan = await tx.loan.create({
        data: {
          organizationId: organization.id,
          legalEntityId: legalEntity.id,
          branchId: dto.branchId ?? null,
          disbursementAccountId: bankProfile.id,
          loanNumber,
          lenderName: dto.lenderName.trim(),
          purpose: dto.purpose?.trim() || null,
          method: dto.method,
          repaymentFrequency: dto.repaymentFrequency,
          principalPaise,
          interestRateBps: dto.interestRateBps,
          termMonths: dto.termMonths,
          startDate: parseIsoDateStrict(dto.startDate),
          principalPaidPaise: 0n,
          interestPaidPaise: 0n,
          outstandingPrincipalPaise: principalPaise,
          status: 'ACTIVE',
          idempotencyKey: dto.idempotencyKey,
          createdByUserId: actorUserId,
          installments: { create: schedule },
        },
      });

      const posting = await this.postingService.postInternalEventInTx(tx, {
        organizationId: organization.id,
        legalEntityId: legalEntity.id,
        actorUserId,
        branchId: dto.branchId ?? bankProfile.branchId ?? null,
        sourceModule: 'DEBT_LOANS',
        sourceType: JournalSourceType.LOAN_DISBURSEMENT,
        sourceEntityType: 'LOAN',
        sourceEntityId: loan.id,
        documentNumber: loanNumber,
        idempotencyKey: `loan-disburse:${loan.id}`,
        postingDate: dto.startDate,
        description: `Loan disbursement ${loanNumber} from ${loan.lenderName} (Liability 2510, non-revenue)`,
        referenceNumber: loanNumber,
        lines: [
          {
            accountCode: bankProfile.glAccount.code,
            branchId: dto.branchId ?? bankProfile.branchId ?? null,
            debitPaise: principalPaise,
            description: `Loan proceeds credited to ${bankProfile.name}`,
          },
          {
            accountCode: '2510',
            branchId: dto.branchId ?? bankProfile.branchId ?? null,
            creditPaise: principalPaise,
            description: `Loan liability ${loanNumber} (${loan.lenderName})`,
          },
        ],
      });

      return tx.loan.update({
        where: { id: loan.id },
        data: { disbursementJournalId: posting.journal.id },
        include: {
          installments: { orderBy: { installmentNumber: 'asc' } },
          disbursementAccount: { select: { id: true, name: true } },
        },
      });
    });

    await this.auditService.record({
      organizationId: organization.id,
      branchId: created.branchId ?? undefined,
      actorUserId,
      action: 'LOAN_CREATED_AND_DISBURSED',
      resourceType: 'LOAN',
      resourceId: created.id,
      metadata: {
        loanNumber: created.loanNumber,
        principalPaiseStr: principalPaise.toString(),
        affectsProfitAndLoss: false,
      },
    });

    return {
      idempotentReplay: false,
      affectsRevenue: false,
      loan: this.serializeLoan(
        created,
        organization.baseCurrency,
        organization.currencyExponent,
      ),
    };
  }

  async listLoans(
    organizationId: string,
    legalEntityId?: string,
    asOfStr?: string,
    branchId?: string,
    ownerCtx?: OwnerResolvedContext,
  ) {
    const { organization, legalEntity } = await this.setupService.resolveEntity(
      organizationId,
      legalEntityId,
    );
    const effBranch = ownerCtx
      ? resolveEffectiveBranchFilter(ownerCtx, branchId, true)
      : branchId;
    const asOfDate = asOfStr ? parseIsoDateStrict(asOfStr) : undefined;
    const cur = organization.baseCurrency;
    const exp = organization.currencyExponent;

    const loans = await this.prisma.loan.findMany({
      where: {
        legalEntityId: legalEntity.id,
        ...(effBranch ? { branchId: effBranch } : {}),
        ...(asOfDate ? { startDate: { lte: asOfDate } } : {}),
      },
      include: {
        disbursementAccount: { select: { id: true, name: true } },
        installments: { orderBy: { installmentNumber: 'asc' } },
        repayments: asOfDate
          ? { where: { paymentDate: { lte: asOfDate } } }
          : { orderBy: { paymentDate: 'desc' } },
      },
      orderBy: [{ status: 'asc' }, { startDate: 'desc' }],
    });

    let totalOut = 0n;
    const items = loans.map((l) => {
      const repaidPrincipalAsOf = asOfDate
        ? l.repayments.reduce((a, r) => a + r.principalPaise, 0n)
        : l.principalPaidPaise;
      const outAsOf = asOfDate
        ? l.principalPaise - repaidPrincipalAsOf
        : l.outstandingPrincipalPaise;
      totalOut += outAsOf;
      return {
        ...this.serializeLoan(l, cur, exp),
        outstandingPrincipalAsOf: toMoney(outAsOf, cur, exp),
      };
    });

    return {
      legalEntityId: legalEntity.id,
      totalOutstandingPrincipal: toMoney(totalOut, cur, exp),
      items,
    };
  }

  async getLoan(organizationId: string, loanId: string) {
    const loan = await this.prisma.loan.findFirst({
      where: { id: loanId, organizationId },
      include: {
        organization: true,
        disbursementAccount: { select: { id: true, name: true } },
        installments: { orderBy: { installmentNumber: 'asc' } },
        repayments: {
          orderBy: [{ paymentDate: 'desc' }, { createdAt: 'desc' }],
          include: { financialAccount: { select: { id: true, name: true } } },
        },
      },
    });
    if (!loan) throw new NotFoundException('Loan not found.');
    const cur = loan.organization.baseCurrency;
    const exp = loan.organization.currencyExponent;
    return {
      ...this.serializeLoan(loan, cur, exp),
      repayments: loan.repayments.map((r) => ({
        id: r.id,
        repaymentNumber: r.repaymentNumber,
        paymentDate: formatDateIso(r.paymentDate),
        principal: toMoney(r.principalPaise, cur, exp),
        interest: toMoney(r.interestPaise, cur, exp),
        fees: toMoney(r.feesPaise, cur, exp),
        total: toMoney(r.totalPaise, cur, exp),
        method: r.method,
        referenceNumber: r.referenceNumber,
        financialAccount: r.financialAccount,
        journalEntryId: r.journalEntryId,
      })),
    };
  }

  async recordRepayment(
    organizationId: string,
    actorUserId: string,
    loanId: string,
    dto: RecordLoanRepaymentDto,
  ) {
    const principalPaise = MoneyHelper.parseMinorUnitsInput(dto.principalPaiseStr);
    const interestPaise = MoneyHelper.parseMinorUnitsInput(dto.interestPaiseStr);
    const feesPaise = MoneyHelper.parseMinorUnitsInput(dto.feesPaiseStr ?? '0');
    const totalPaise = principalPaise + interestPaise + feesPaise;
    if (totalPaise <= 0n) {
      throw new BadRequestException(
        'Total repayment (principal + interest + fees) must be positive.',
      );
    }

    const loanCheck = await this.prisma.loan.findFirst({
      where: { id: loanId, organizationId },
    });
    if (!loanCheck) throw new NotFoundException('Loan not found.');
    const org = await this.prisma.organization.findUniqueOrThrow({
      where: { id: organizationId },
    });

    const replay = await this.prisma.loanRepayment.findUnique({
      where: {
        legalEntityId_idempotencyKey: {
          legalEntityId: loanCheck.legalEntityId,
          idempotencyKey: dto.idempotencyKey,
        },
      },
    });
    if (replay) {
      return {
        idempotentReplay: true,
        repaymentNumber: replay.repaymentNumber,
        journalEntryId: replay.journalEntryId,
        principal: toMoney(replay.principalPaise, org.baseCurrency, org.currencyExponent),
        interest: toMoney(replay.interestPaise, org.baseCurrency, org.currencyExponent),
        fees: toMoney(replay.feesPaise, org.baseCurrency, org.currencyExponent),
        total: toMoney(replay.totalPaise, org.baseCurrency, org.currencyExponent),
      };
    }

    const res = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Loan" WHERE id = ${loanId} FOR UPDATE`;
      const loan = await tx.loan.findUniqueOrThrow({
        where: { id: loanId },
        include: { installments: { orderBy: { installmentNumber: 'asc' } } },
      });
      if (loan.status !== 'ACTIVE') {
        throw new ConflictException(`Loan ${loan.loanNumber} is ${loan.status}.`);
      }
      if (principalPaise > loan.outstandingPrincipalPaise) {
        throw new ConflictException(
          `Principal repayment ${principalPaise.toString()} exceeds remaining loan principal ${loan.outstandingPrincipalPaise.toString()}.`,
        );
      }

      const bankProfile = await tx.bankAccountProfile.findFirst({
        where: {
          id: dto.financialAccountId,
          legalEntityId: loan.legalEntityId,
          isActive: true,
        },
        include: { glAccount: true },
      });
      if (!bankProfile) {
        throw new NotFoundException('Repayment bank/cash account profile not found.');
      }

      const repaymentNumber = await allocateOperationalNumberTx(
        tx,
        organizationId,
        loan.legalEntityId,
        'LNR',
        'LNR',
      );

      const repayment = await tx.loanRepayment.create({
        data: {
          organizationId,
          legalEntityId: loan.legalEntityId,
          loanId: loan.id,
          installmentId: dto.installmentId ?? null,
          financialAccountId: bankProfile.id,
          repaymentNumber,
          paymentDate: parseIsoDateStrict(dto.paymentDate),
          principalPaise,
          interestPaise,
          feesPaise,
          totalPaise,
          method: dto.method,
          referenceNumber: dto.referenceNumber?.trim() || null,
          notes: dto.notes?.trim() || null,
          idempotencyKey: dto.idempotencyKey,
          createdByUserId: actorUserId,
        },
      });

      const lines: Array<{
        accountCode: string;
        branchId?: string | null;
        debitPaise?: bigint;
        creditPaise?: bigint;
        description: string;
      }> = [];

      if (principalPaise > 0n) {
        lines.push({
          accountCode: '2510',
          branchId: loan.branchId,
          debitPaise: principalPaise,
          description: `${loan.loanNumber} principal reduction (non-expense)`,
        });
      }
      if (interestPaise > 0n) {
        lines.push({
          accountCode: '6090',
          branchId: loan.branchId,
          debitPaise: interestPaise,
          description: `${loan.loanNumber} interest expense`,
        });
      }
      if (feesPaise > 0n) {
        lines.push({
          accountCode: '6080',
          branchId: loan.branchId,
          debitPaise: feesPaise,
          description: `${loan.loanNumber} bank/processing fee`,
        });
      }
      lines.push({
        accountCode: bankProfile.glAccount.code,
        branchId: loan.branchId ?? bankProfile.branchId,
        creditPaise: totalPaise,
        description: `Loan repayment ${repaymentNumber} from ${bankProfile.name}`,
      });

      const posting = await this.postingService.postInternalEventInTx(tx, {
        organizationId,
        legalEntityId: loan.legalEntityId,
        actorUserId,
        branchId: loan.branchId,
        sourceModule: 'DEBT_LOANS',
        sourceType: JournalSourceType.LOAN_REPAYMENT,
        sourceEntityType: 'LOAN_REPAYMENT',
        sourceEntityId: repayment.id,
        documentNumber: repaymentNumber,
        idempotencyKey: `loan-repay:${repayment.id}`,
        postingDate: dto.paymentDate,
        description: `Loan repayment ${repaymentNumber} on ${loan.loanNumber} (${loan.lenderName})`,
        referenceNumber: dto.referenceNumber?.trim() || repaymentNumber,
        lines,
      });

      await tx.loanRepayment.update({
        where: { id: repayment.id },
        data: { journalEntryId: posting.journal.id },
      });

      // Apply repayment across schedule installments cleanly
      let remP = principalPaise;
      let remI = interestPaise;
      const orderedInstallments = dto.installmentId
        ? [
            ...loan.installments.filter((i) => i.id === dto.installmentId),
            ...loan.installments.filter((i) => i.id !== dto.installmentId),
          ]
        : loan.installments;

      for (const inst of orderedInstallments) {
        if (remP === 0n && remI === 0n) break;
        const pGap = inst.principalDuePaise - inst.principalPaidPaise;
        const iGap = inst.interestDuePaise - inst.interestPaidPaise;
        if (pGap <= 0n && iGap <= 0n) continue;

        const addP = remP > 0n && pGap > 0n ? (remP < pGap ? remP : pGap) : 0n;
        const addI = remI > 0n && iGap > 0n ? (remI < iGap ? remI : iGap) : 0n;
        if (addP === 0n && addI === 0n) continue;

        remP -= addP;
        remI -= addI;
        const nextInstP = inst.principalPaidPaise + addP;
        const nextInstI = inst.interestPaidPaise + addI;
        const isPaid =
          nextInstP >= inst.principalDuePaise && nextInstI >= inst.interestDuePaise;

        await tx.loanInstallment.update({
          where: { id: inst.id },
          data: {
            principalPaidPaise: nextInstP,
            interestPaidPaise: nextInstI,
            status: isPaid ? 'PAID' : 'PARTIAL',
          },
        });
      }

      const nextPrincipalPaid = loan.principalPaidPaise + principalPaise;
      const nextInterestPaid = loan.interestPaidPaise + interestPaise;
      const nextOut = loan.principalPaise - nextPrincipalPaid;

      const updatedLoan = await tx.loan.update({
        where: { id: loan.id },
        data: {
          principalPaidPaise: nextPrincipalPaid,
          interestPaidPaise: nextInterestPaid,
          outstandingPrincipalPaise: nextOut,
          status: nextOut === 0n ? 'CLOSED' : 'ACTIVE',
        },
      });

      return { repayment, updatedLoan, journalId: posting.journal.id };
    });

    await this.auditService.record({
      organizationId,
      branchId: loanCheck.branchId ?? undefined,
      actorUserId,
      action: 'LOAN_REPAYMENT_POSTED',
      resourceType: 'LOAN',
      resourceId: loanId,
      metadata: {
        repaymentNumber: res.repayment.repaymentNumber,
        principalPaiseStr: principalPaise.toString(),
        interestPaiseStr: interestPaise.toString(),
        feesPaiseStr: feesPaise.toString(),
        outstandingPrincipalPaiseStr: res.updatedLoan.outstandingPrincipalPaise.toString(),
      },
    });

    return {
      idempotentReplay: false,
      repaymentNumber: res.repayment.repaymentNumber,
      journalEntryId: res.journalId,
      principal: toMoney(principalPaise, org.baseCurrency, org.currencyExponent),
      interest: toMoney(interestPaise, org.baseCurrency, org.currencyExponent),
      fees: toMoney(feesPaise, org.baseCurrency, org.currencyExponent),
      total: toMoney(totalPaise, org.baseCurrency, org.currencyExponent),
      outstandingPrincipal: toMoney(
        res.updatedLoan.outstandingPrincipalPaise,
        org.baseCurrency,
        org.currencyExponent,
      ),
      loanStatus: res.updatedLoan.status,
    };
  }

  private serializeLoan(
    l: {
      id: string;
      loanNumber: string;
      lenderName: string;
      purpose: string | null;
      method: LoanMethod;
      repaymentFrequency: string;
      principalPaise: bigint;
      interestRateBps: number;
      termMonths: number;
      startDate: Date;
      principalPaidPaise: bigint;
      interestPaidPaise: bigint;
      outstandingPrincipalPaise: bigint;
      status: string;
      disbursementJournalId: string | null;
      disbursementAccount: { id: string; name: string };
      installments: Array<{
        id: string;
        installmentNumber: number;
        dueDate: Date;
        principalDuePaise: bigint;
        interestDuePaise: bigint;
        principalPaidPaise: bigint;
        interestPaidPaise: bigint;
        status: string;
      }>;
    },
    cur: string,
    exp: number,
  ) {
    return {
      id: l.id,
      loanNumber: l.loanNumber,
      lenderName: l.lenderName,
      purpose: l.purpose,
      method: l.method,
      repaymentFrequency: l.repaymentFrequency,
      interestRateBps: l.interestRateBps,
      interestRatePct: `${(l.interestRateBps / 100).toFixed(2)}%`,
      termMonths: l.termMonths,
      startDate: formatDateIso(l.startDate),
      principal: toMoney(l.principalPaise, cur, exp),
      principalPaid: toMoney(l.principalPaidPaise, cur, exp),
      interestPaid: toMoney(l.interestPaidPaise, cur, exp),
      outstandingPrincipal: toMoney(l.outstandingPrincipalPaise, cur, exp),
      status: l.status,
      disbursementJournalId: l.disbursementJournalId,
      disbursementAccount: l.disbursementAccount,
      installments: l.installments.map((inst) => ({
        id: inst.id,
        installmentNumber: inst.installmentNumber,
        dueDate: formatDateIso(inst.dueDate),
        principalDue: toMoney(inst.principalDuePaise, cur, exp),
        interestDue: toMoney(inst.interestDuePaise, cur, exp),
        totalDue: toMoney(inst.principalDuePaise + inst.interestDuePaise, cur, exp),
        principalPaid: toMoney(inst.principalPaidPaise, cur, exp),
        interestPaid: toMoney(inst.interestPaidPaise, cur, exp),
        status: inst.status,
      })),
    };
  }
}
