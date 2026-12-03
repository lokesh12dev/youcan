import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { MoneyHelper } from '../../common/money/money.helper';
import { PrismaService } from '../../prisma/prisma.service';
import { OwnerAuditService } from '../audit/owner-audit.service';
import { AccountingSetupService } from './accounting-setup.service';
import { CreateOpeningBalanceDto } from './accounting.dto';
import { formatDateIso, parseIsoDateStrict, toMoney } from './accounting.types';
import { FiscalPeriodService } from './fiscal-period.service';
import { JournalEngineService } from './journal-engine.service';

@Injectable()
export class OpeningBalanceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly setupService: AccountingSetupService,
    private readonly fiscalPeriodService: FiscalPeriodService,
    private readonly journalEngine: JournalEngineService,
    private readonly auditService: OwnerAuditService,
  ) {}

  async listOpeningBatches(organizationId: string, legalEntityId?: string) {
    const { organization, legalEntity } = await this.setupService.resolveEntity(
      organizationId,
      legalEntityId,
    );
    const batches = await this.prisma.openingBalanceBatch.findMany({
      where: { organizationId: organization.id, legalEntityId: legalEntity.id },
      orderBy: { createdAt: 'desc' },
      include: {
        journalEntry: {
          select: { id: true, voucherNumber: true, status: true },
        },
        fiscalPeriod: {
          select: { id: true, code: true, name: true },
        },
      },
    });

    const offsetAcct = await this.prisma.account.findFirst({
      where: { legalEntityId: legalEntity.id, code: '3900' },
    });
    let offsetResidual = 0n;
    if (offsetAcct) {
      const [agg] = await this.prisma.$queryRaw<
        Array<{ debitSum: bigint; creditSum: bigint }>
      >`
        SELECT COALESCE(SUM(jl."debitPaise"), 0)::bigint AS "debitSum",
               COALESCE(SUM(jl."creditPaise"), 0)::bigint AS "creditSum"
        FROM "JournalLine" jl
        JOIN "JournalEntry" je ON je.id = jl."journalEntryId"
        WHERE jl."accountId" = ${offsetAcct.id} AND je.status = 'POSTED'
      `;
      if (agg) {
        offsetResidual = BigInt(agg.creditSum) - BigInt(agg.debitSum);
      }
    }

    return {
      organizationId: organization.id,
      legalEntityId: legalEntity.id,
      openingOffsetBalance: toMoney(
        offsetResidual,
        organization.baseCurrency,
        organization.currencyExponent,
      ),
      hasResidualOpeningOffsetWarning: offsetResidual !== 0n,
      batches: batches.map((b) => ({
        id: b.id,
        organizationId: b.organizationId,
        legalEntityId: b.legalEntityId,
        fiscalPeriodId: b.fiscalPeriodId,
        status: b.status,
        journalEntryId: b.journalEntryId,
        notes: b.notes,
        createdByUserId: b.createdByUserId,
        postedByUserId: b.postedByUserId,
        postedAt: b.postedAt,
        createdAt: b.createdAt,
        updatedAt: b.updatedAt,
        journalEntry: b.journalEntry,
        fiscalPeriod: b.fiscalPeriod,
        asOfDate: formatDateIso(b.asOfDate),
        totalDebit: toMoney(b.totalDebitPaise, organization.baseCurrency),
        totalCredit: toMoney(b.totalCreditPaise, organization.baseCurrency),
        lines: JSON.parse(b.linesJson) as unknown[],
      })),
    };
  }

  async createOrPostOpeningBalance(
    organizationId: string,
    actorUserId: string,
    dto: CreateOpeningBalanceDto,
  ) {
    const { organization, legalEntity } = await this.setupService.resolveEntity(
      organizationId,
      dto.legalEntityId,
    );
    const asOfDate = parseIsoDateStrict(dto.asOfDate);

    const accountIds = Array.from(new Set(dto.lines.map((l) => l.accountId)));
    const accounts = await this.prisma.account.findMany({
      where: { legalEntityId: legalEntity.id, id: { in: accountIds } },
    });
    const acctMap = new Map(accounts.map((a) => [a.id, a]));

    let totalDebit = 0n;
    let totalCredit = 0n;
    const preparedLines: Array<{
      accountId: string;
      accountCode: string;
      accountName: string;
      branchId: string | null;
      description: string | null;
      debitPaise: bigint;
      creditPaise: bigint;
    }> = [];

    for (let i = 0; i < dto.lines.length; i++) {
      const l = dto.lines[i];
      const acct = acctMap.get(l.accountId);
      if (!acct || !acct.isActive || acct.isGroup) {
        throw new BadRequestException(
          `Opening balance line ${i + 1} references an invalid or inactive account.`,
        );
      }
      if (['INCOME', 'COGS', 'EXPENSE'].includes(acct.accountType)) {
        throw new BadRequestException(
          `Account ${acct.code} (${acct.name}) is a P&L account; opening balances apply to Assets, Liabilities, and Equity only.`,
        );
      }
      const debit = MoneyHelper.parseMinorUnitsInput(l.debitPaiseStr);
      const credit = MoneyHelper.parseMinorUnitsInput(l.creditPaiseStr);
      if (debit < 0n || credit < 0n || (debit > 0n && credit > 0n) || (debit === 0n && credit === 0n)) {
        throw new BadRequestException(
          `Opening balance line ${i + 1} must have exactly one positive amount.`,
        );
      }
      totalDebit += debit;
      totalCredit += credit;
      preparedLines.push({
        accountId: acct.id,
        accountCode: acct.code,
        accountName: acct.name,
        branchId: l.branchId ?? null,
        description: l.description?.trim() ?? `Opening balance — ${acct.code}`,
        debitPaise: debit,
        creditPaise: credit,
      });
    }

    let offsetAmountPaise = 0n;
    if (totalDebit !== totalCredit) {
      if (!dto.autoBalanceWithOffset) {
        throw new BadRequestException(
          `Opening balance is unbalanced (Debit=${totalDebit}, Credit=${totalCredit}). Balance the lines or enable 3900 Opening Balance Offset.`,
        );
      }
      if (!dto.acknowledgeUnbalancedOffset || !dto.offsetApprovalReason || dto.offsetApprovalReason.trim().length < 10) {
        throw new BadRequestException(
          'Unbalanced opening balances routed to 3900 Opening Balance Offset require explicit acknowledgeUnbalancedOffset=true and an approval reason (min 10 characters). Unexplained balancing plugs cannot silently represent owner equity.',
        );
      }
      const offsetAcct = await this.prisma.account.findFirst({
        where: { legalEntityId: legalEntity.id, code: '3900', isActive: true },
      });
      if (!offsetAcct) {
        throw new BadRequestException('3900 Opening Balance Offset account missing.');
      }
      const diff = totalDebit - totalCredit;
      offsetAmountPaise = diff;
      if (diff > 0n) {
        preparedLines.push({
          accountId: offsetAcct.id,
          accountCode: offsetAcct.code,
          accountName: offsetAcct.name,
          branchId: null,
          description: `Approved temporary migration suspense (3900): ${dto.offsetApprovalReason.trim()}`,
          debitPaise: 0n,
          creditPaise: diff,
        });
        totalCredit += diff;
      } else {
        const absDiff = -diff;
        preparedLines.push({
          accountId: offsetAcct.id,
          accountCode: offsetAcct.code,
          accountName: offsetAcct.name,
          branchId: null,
          description: `Approved temporary migration suspense (3900): ${dto.offsetApprovalReason.trim()}`,
          debitPaise: absDiff,
          creditPaise: 0n,
        });
        totalDebit += absDiff;
      }
    }

    if (preparedLines.length < 2) {
      throw new BadRequestException('Opening balance entry needs at least 2 lines.');
    }

    const result = await this.prisma.$transaction(async (tx) => {
      const { fiscalYear, fiscalPeriod } =
        await this.fiscalPeriodService.resolvePeriodForPostingTx(
          tx,
          legalEntity.id,
          asOfDate,
        );

      const batch = await tx.openingBalanceBatch.create({
        data: {
          organizationId,
          legalEntityId: legalEntity.id,
          fiscalPeriodId: fiscalPeriod.id,
          asOfDate,
          status: 'DRAFT',
          notes: dto.notes?.trim() ?? null,
          totalDebitPaise: totalDebit,
          totalCreditPaise: totalCredit,
          linesJson: JSON.stringify(
            preparedLines.map((l) => ({
              accountId: l.accountId,
              accountCode: l.accountCode,
              accountName: l.accountName,
              debitPaiseStr: l.debitPaise.toString(),
              creditPaiseStr: l.creditPaise.toString(),
            })),
          ),
          createdByUserId: actorUserId,
        },
      });

      let postedJournal: ReturnType<JournalEngineService['serializeJournal']> | null = null;
      if (dto.postImmediately !== false) {
        const voucher = await this.journalEngine.allocateVoucherNumberTx(
          tx,
          organizationId,
          legalEntity.id,
          fiscalYear.id,
          fiscalYear.code,
          'OPENING_BALANCE',
        );
        const draft = await tx.journalEntry.create({
          data: {
            organizationId,
            legalEntityId: legalEntity.id,
            fiscalYearId: fiscalYear.id,
            fiscalPeriodId: fiscalPeriod.id,
            entryType: 'OPENING_BALANCE',
            status: 'DRAFT',
            draftNumber: `DRAFT-${voucher}`,
            postingDate: asOfDate,
            description: dto.notes?.trim() || `Opening Balances as of ${dto.asOfDate}`,
            sourceType: 'OPENING_BALANCE',
            sourceDocumentId: batch.id,
            totalDebitPaise: totalDebit,
            totalCreditPaise: totalCredit,
            currency: organization.baseCurrency,
            createdByUserId: actorUserId,
          },
        });
        await tx.journalLine.createMany({
          data: preparedLines.map((l, idx) => ({
            journalEntryId: draft.id,
            lineOrder: idx + 1,
            accountId: l.accountId,
            branchId: l.branchId,
            description: l.description,
            debitPaise: l.debitPaise,
            creditPaise: l.creditPaise,
          })),
        });
        const posted = await tx.journalEntry.update({
          where: { id: draft.id },
          data: {
            status: 'POSTED',
            voucherNumber: voucher,
            approvedByUserId: actorUserId,
            approvedAt: new Date(),
            postedByUserId: actorUserId,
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
        await tx.openingBalanceBatch.update({
          where: { id: batch.id },
          data: {
            status: 'POSTED',
            journalEntryId: posted.id,
            postedByUserId: actorUserId,
            postedAt: new Date(),
          },
        });
        await tx.$executeRawUnsafe('SET CONSTRAINTS ALL IMMEDIATE');
        postedJournal = this.journalEngine.serializeJournal(
          posted,
          organization.currencyExponent,
        );
      }

      return { batchId: batch.id, postedJournal };
    });

    await this.auditService.record({
      organizationId,
      actorUserId,
      action:
        offsetAmountPaise !== 0n
          ? 'OPENING_BALANCE_UNEXPLAINED_OFFSET_APPROVED'
          : result.postedJournal
            ? 'OPENING_BALANCE_POSTED'
            : 'OPENING_BALANCE_DRAFTED',
      resourceType: 'OPENING_BALANCE_BATCH',
      resourceId: result.batchId,
      reason: dto.offsetApprovalReason?.trim(),
      metadata:
        offsetAmountPaise !== 0n
          ? { offsetAmountPaiseStr: offsetAmountPaise.toString() }
          : undefined,
    });

    return {
      ...result,
      hasOffsetLine: preparedLines.some((l) => l.accountCode === '3900'),
    };
  }
}
