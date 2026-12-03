import { BadRequestException, Injectable } from '@nestjs/common';
import {
  JournalEntryType,
  JournalSourceType,
  Prisma,
} from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { OwnerAuditService } from '../audit/owner-audit.service';
import { formatDateIso, parseIsoDateStrict } from './accounting.types';
import { FiscalPeriodService } from './fiscal-period.service';
import { JournalEngineService } from './journal-engine.service';

export interface InternalAccountingLineInput {
  accountCode: string;
  branchId?: string | null;
  costCenterId?: string | null;
  taxCodeId?: string | null;
  description?: string;
  debitPaise?: bigint;
  creditPaise?: bigint;
  taxableBasePaise?: bigint;
  taxPaise?: bigint;
}

export interface InternalPostingEventInput {
  organizationId: string;
  legalEntityId: string;
  actorUserId: string;
  branchId?: string | null;
  entryType?: JournalEntryType;
  sourceModule: string;
  sourceType: JournalSourceType;
  sourceEntityType: string;
  sourceEntityId: string;
  documentNumber?: string;
  idempotencyKey: string;
  postingDate: string; // YYYY-MM-DD
  description: string;
  referenceNumber?: string;
  isDemoData?: boolean;
  lines: InternalAccountingLineInput[];
}

/**
 * Clean internal accounting posting boundary for Future Modules (Phases 3-7)
 * and E2E Accrual Lifecycle verification. Never bypassed via direct DB writes.
 */
@Injectable()
export class AccountingPostingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly fiscalPeriodService: FiscalPeriodService,
    private readonly journalEngine: JournalEngineService,
    private readonly auditService: OwnerAuditService,
  ) {}

  async postInternalEvent(input: InternalPostingEventInput) {
    const out = await this.prisma.$transaction((tx) =>
      this.postInternalEventInTx(tx, input),
    );

    if (!out.idempotentReplay) {
      await this.auditService.record({
        organizationId: input.organizationId,
        branchId: input.branchId ?? undefined,
        actorUserId: input.actorUserId,
        action: 'SYSTEM_JOURNAL_POSTED',
        resourceType: 'JOURNAL_ENTRY',
        resourceId: out.journal.id,
        metadata: {
          sourceModule: input.sourceModule,
          sourceType: input.sourceType,
          voucherNumber: out.journal.voucherNumber,
          postingDate: out.journal.postingDate,
        },
      });
    }

    return out;
  }

  /**
   * Executes double-entry accounting posting inside an active Prisma transaction (`tx`).
   * Guarantees source document mutation and journal creation commit or roll back atomically!
   */
  async postInternalEventInTx(
    tx: Prisma.TransactionClient,
    input: InternalPostingEventInput,
  ) {
    const existing = await tx.journalEntry.findUnique({
      where: {
        legalEntityId_idempotencyKey: {
          legalEntityId: input.legalEntityId,
          idempotencyKey: input.idempotencyKey,
        },
      },
      include: {
        lines: {
          orderBy: { lineOrder: 'asc' },
          include: {
            account: { select: { id: true, code: true, name: true, accountType: true, normalBalance: true } },
            branch: { select: { id: true, code: true, name: true } },
            taxCode: { select: { id: true, code: true, name: true } },
          },
        },
        fiscalPeriod: { select: { id: true, code: true, name: true, status: true } },
      },
    });
    if (existing) {
      return {
        idempotentReplay: true,
        journal: this.journalEngine.serializeJournal(existing),
      };
    }

    const postingDate = parseIsoDateStrict(input.postingDate);
    if (!input.lines || input.lines.length < 2) {
      throw new BadRequestException('Internal posting event requires >= 2 lines.');
    }

    const org = await tx.organization.findUniqueOrThrow({
      where: { id: input.organizationId },
    });

    const { fiscalYear, fiscalPeriod } =
      await this.fiscalPeriodService.resolvePeriodForPostingTx(
        tx,
        input.legalEntityId,
        postingDate,
        { allowSoftClosedOverride: input.entryType === 'ADJUSTMENT' },
      );

    const codes = Array.from(new Set(input.lines.map((l) => l.accountCode)));
    const accounts = await tx.account.findMany({
      where: { legalEntityId: input.legalEntityId, code: { in: codes } },
    });
    const acctByCode = new Map(accounts.map((a) => [a.code, a]));

    let totalDebit = 0n;
    let totalCredit = 0n;
    const preparedLines: Array<{
      lineOrder: number;
      accountId: string;
      branchId: string | null;
      costCenterId: string | null;
      taxCodeId: string | null;
      description: string | null;
      debitPaise: bigint;
      creditPaise: bigint;
      taxableBasePaise: bigint | null;
      taxPaise: bigint | null;
    }> = [];

    for (let i = 0; i < input.lines.length; i++) {
      const line = input.lines[i];
      const acct = acctByCode.get(line.accountCode);
      if (!acct || !acct.isActive || acct.isGroup) {
        throw new BadRequestException(
          `Posting account ${line.accountCode} unavailable or inactive.`,
        );
      }
      const debit = line.debitPaise ?? 0n;
      const credit = line.creditPaise ?? 0n;
      if (debit < 0n || credit < 0n || (debit > 0n && credit > 0n) || (debit === 0n && credit === 0n)) {
        throw new BadRequestException(`Invalid line amounts for account ${line.accountCode}.`);
      }
      totalDebit += debit;
      totalCredit += credit;
      preparedLines.push({
        lineOrder: i + 1,
        accountId: acct.id,
        branchId: line.branchId ?? input.branchId ?? null,
        costCenterId: line.costCenterId ?? null,
        taxCodeId: line.taxCodeId ?? null,
        description: line.description?.trim() ?? null,
        debitPaise: debit,
        creditPaise: credit,
        taxableBasePaise: line.taxableBasePaise ?? null,
        taxPaise: line.taxPaise ?? null,
      });
    }

    if (totalDebit <= 0n || totalDebit !== totalCredit) {
      throw new BadRequestException(
        `Internal posting unbalanced: debit=${totalDebit}, credit=${totalCredit}.`,
      );
    }

    const docRef = await tx.financialDocumentReference.upsert({
      where: {
        legalEntityId_sourceEntityType_sourceEntityId: {
          legalEntityId: input.legalEntityId,
          sourceEntityType: input.sourceEntityType,
          sourceEntityId: input.sourceEntityId,
        },
      },
      update: { documentNumber: input.documentNumber ?? null },
      create: {
        organizationId: input.organizationId,
        legalEntityId: input.legalEntityId,
        sourceModule: input.sourceModule,
        sourceEntityType: input.sourceEntityType,
        sourceEntityId: input.sourceEntityId,
        documentNumber: input.documentNumber ?? null,
      },
    });

    const entryType = input.entryType ?? 'SYSTEM_POSTING';
    const docType =
      entryType === 'OPENING_BALANCE'
        ? 'OPENING_BALANCE'
        : entryType === 'ADJUSTMENT'
          ? 'ADJUSTMENT'
          : entryType === 'YEAR_END_CLOSE'
            ? 'YEAR_END_CLOSE'
            : 'SYSTEM_POSTING';

    const voucherNumber = await this.journalEngine.allocateVoucherNumberTx(
      tx,
      input.organizationId,
      input.legalEntityId,
      fiscalYear.id,
      fiscalYear.code,
      docType,
    );

    const draft = await tx.journalEntry.create({
      data: {
        organizationId: input.organizationId,
        legalEntityId: input.legalEntityId,
        fiscalYearId: fiscalYear.id,
        fiscalPeriodId: fiscalPeriod.id,
        branchId: input.branchId ?? null,
        docReferenceId: docRef.id,
        entryType,
        status: 'DRAFT',
        draftNumber: `DRAFT-${voucherNumber}`,
        postingDate,
        description: input.description.trim(),
        referenceNumber: input.referenceNumber?.trim() ?? input.documentNumber ?? null,
        sourceType: input.sourceType,
        sourceDocumentId: input.sourceEntityId,
        idempotencyKey: input.idempotencyKey,
        isDemoData: input.isDemoData ?? false,
        totalDebitPaise: totalDebit,
        totalCreditPaise: totalCredit,
        currency: org.baseCurrency,
        createdByUserId: input.actorUserId,
      },
    });

    await tx.journalLine.createMany({
      data: preparedLines.map((l) => ({
        journalEntryId: draft.id,
        ...l,
      })),
    });

    const postedRow = await tx.journalEntry.update({
      where: { id: draft.id },
      data: {
        status: 'POSTED',
        voucherNumber,
        approvedByUserId: input.actorUserId,
        approvedAt: new Date(),
        postedByUserId: input.actorUserId,
        postedAt: new Date(),
      },
      include: {
        lines: {
          orderBy: { lineOrder: 'asc' },
          include: {
            account: { select: { id: true, code: true, name: true, accountType: true, normalBalance: true } },
            branch: { select: { id: true, code: true, name: true } },
            taxCode: { select: { id: true, code: true, name: true } },
          },
        },
        fiscalPeriod: { select: { id: true, code: true, name: true, status: true } },
      },
    });
    await tx.$executeRawUnsafe('SET CONSTRAINTS ALL IMMEDIATE');

    return {
      idempotentReplay: false,
      journal: this.journalEngine.serializeJournal(postedRow, org.currencyExponent),
    };
  }
}
