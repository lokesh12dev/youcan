import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { FiscalPeriod, FiscalYear, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { OwnerAuditService } from '../audit/owner-audit.service';
import { OwnerPermission } from '../rbac/permissions';
import { AccountingSetupService } from './accounting-setup.service';
import { CreateFiscalYearDto } from './accounting.dto';
import {
  DOC_PREFIX_DEFAULTS,
  formatDateIso,
  parseIsoDateStrict,
} from './accounting.types';

@Injectable()
export class FiscalPeriodService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly setupService: AccountingSetupService,
    private readonly auditService: OwnerAuditService,
  ) {}

  async listFiscalYears(organizationId: string, legalEntityId?: string) {
    const { organization, legalEntity } = await this.setupService.resolveEntity(
      organizationId,
      legalEntityId,
    );
    const years = await this.prisma.fiscalYear.findMany({
      where: { organizationId: organization.id, legalEntityId: legalEntity.id },
      include: {
        periods: {
          orderBy: { periodNumber: 'asc' },
        },
      },
      orderBy: { startDate: 'desc' },
    });

    return {
      organizationId: organization.id,
      legalEntityId: legalEntity.id,
      fiscalYears: years.map((fy) => ({
        ...fy,
        startDate: formatDateIso(fy.startDate),
        endDate: formatDateIso(fy.endDate),
        periods: fy.periods.map((p) => ({
          ...p,
          startDate: formatDateIso(p.startDate),
          endDate: formatDateIso(p.endDate),
        })),
      })),
    };
  }

  async createFiscalYear(
    organizationId: string,
    actorUserId: string,
    dto: CreateFiscalYearDto,
  ) {
    const { organization, legalEntity } = await this.setupService.resolveEntity(
      organizationId,
      dto.legalEntityId,
    );
    const startDate = parseIsoDateStrict(dto.startDate);
    const endDate = parseIsoDateStrict(dto.endDate);
    if (endDate <= startDate) {
      throw new BadRequestException('Fiscal year endDate must be after startDate.');
    }

    const code = dto.code.trim().toUpperCase();
    const overlapping = await this.prisma.fiscalYear.findFirst({
      where: {
        legalEntityId: legalEntity.id,
        OR: [
          { code },
          {
            startDate: { lte: endDate },
            endDate: { gte: startDate },
          },
        ],
      },
    });
    if (overlapping) {
      throw new ConflictException(
        `Fiscal year conflicts with existing "${overlapping.code}" (${formatDateIso(overlapping.startDate)}..${formatDateIso(overlapping.endDate)}).`,
      );
    }

    const created = await this.prisma.$transaction(async (tx) => {
      const fy = await tx.fiscalYear.create({
        data: {
          organizationId: organization.id,
          legalEntityId: legalEntity.id,
          code,
          name: dto.name.trim(),
          startDate,
          endDate,
        },
      });

      const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
      let cursor = new Date(Date.UTC(startDate.getUTCFullYear(), startDate.getUTCMonth(), 1));
      let periodNumber = 1;
      while (cursor <= endDate && periodNumber <= 24) {
        const y = cursor.getUTCFullYear();
        const m = cursor.getUTCMonth();
        const pStart = periodNumber === 1 ? startDate : new Date(Date.UTC(y, m, 1));
        const monthEnd = new Date(Date.UTC(y, m + 1, 0));
        const pEnd = monthEnd > endDate ? endDate : monthEnd;
        await tx.fiscalPeriod.create({
          data: {
            organizationId: organization.id,
            legalEntityId: legalEntity.id,
            fiscalYearId: fy.id,
            periodNumber,
            code: `${code}-P${String(periodNumber).padStart(2, '0')}`,
            name: `${monthNames[m]} ${y}`,
            startDate: pStart,
            endDate: pEnd,
            status: 'OPEN',
          },
        });
        cursor = new Date(Date.UTC(y, m + 1, 1));
        periodNumber++;
      }

      for (const [docType, prefixBase] of Object.entries(DOC_PREFIX_DEFAULTS)) {
        const dt = docType as keyof typeof DOC_PREFIX_DEFAULTS;
        await tx.documentSequence.create({
          data: {
            organizationId: organization.id,
            legalEntityId: legalEntity.id,
            fiscalYearId: fy.id,
            docType: dt,
            prefix: `${prefixBase}-${code}`,
            lastNumber: 0,
            padding: 6,
          },
        });
      }

      return tx.fiscalYear.findUniqueOrThrow({
        where: { id: fy.id },
        include: { periods: { orderBy: { periodNumber: 'asc' } } },
      });
    });

    await this.auditService.record({
      organizationId: organization.id,
      actorUserId,
      action: 'FISCAL_YEAR_CREATED',
      resourceType: 'FISCAL_YEAR',
      resourceId: created.id,
      metadata: { code: created.code, startDate: dto.startDate, endDate: dto.endDate },
    });

    return {
      ...created,
      startDate: formatDateIso(created.startDate),
      endDate: formatDateIso(created.endDate),
      periods: created.periods.map((p) => ({
        ...p,
        startDate: formatDateIso(p.startDate),
        endDate: formatDateIso(p.endDate),
      })),
    };
  }

  async transitionPeriodStatus(params: {
    organizationId: string;
    actorUserId: string;
    periodId: string;
    targetStatus: 'OPEN' | 'SOFT_CLOSED' | 'LOCKED';
    reason?: string;
    permissions: OwnerPermission[];
  }) {
    const period = await this.prisma.fiscalPeriod.findFirst({
      where: { id: params.periodId, organizationId: params.organizationId },
      include: { fiscalYear: true },
    });
    if (!period) {
      throw new NotFoundException('Fiscal period not found inside this organization.');
    }

    if (period.fiscalYear.isClosed && params.targetStatus !== 'LOCKED') {
      throw new ConflictException(
        `Fiscal year ${period.fiscalYear.code} is closed. Use the audited Fiscal Year Reopen workflow (reversing YEAR_END_CLOSE first) before reopening individual periods.`,
      );
    }

    if (period.status === 'LOCKED' && params.targetStatus !== 'LOCKED') {
      if (!params.permissions.includes('FISCAL_PERIOD_REOPEN')) {
        throw new ForbiddenException(
          'Only authorized Owner holding FISCAL_PERIOD_REOPEN may reopen a LOCKED fiscal period.',
        );
      }
      if (!params.reason || params.reason.trim().length < 10) {
        throw new BadRequestException(
          'Reopening a LOCKED fiscal period requires an audit reason (min 10 characters).',
        );
      }
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const [lockedRow] = await tx.$queryRaw<Array<{ id: string; status: string }>>`
        SELECT id, status FROM "FiscalPeriod" WHERE id = ${period.id} FOR UPDATE
      `;
      if (!lockedRow) {
        throw new NotFoundException('Fiscal period vanished during lock.');
      }

      const isReopen =
        (lockedRow.status === 'LOCKED' || lockedRow.status === 'SOFT_CLOSED') &&
        params.targetStatus !== 'LOCKED' &&
        params.targetStatus !== lockedRow.status;

      return tx.fiscalPeriod.update({
        where: { id: period.id },
        data: {
          status: params.targetStatus,
          ...(params.targetStatus === 'LOCKED' || params.targetStatus === 'SOFT_CLOSED'
            ? { lockedAt: new Date(), lockedByUserId: params.actorUserId }
            : {}),
          ...(isReopen
            ? {
                reopenedAt: new Date(),
                reopenedByUserId: params.actorUserId,
                lastReason: params.reason?.trim() ?? null,
              }
            : params.reason
              ? { lastReason: params.reason.trim() }
              : {}),
        },
      });
    });

    await this.auditService.record({
      organizationId: params.organizationId,
      actorUserId: params.actorUserId,
      action:
        params.targetStatus === 'LOCKED'
          ? 'FISCAL_PERIOD_LOCKED'
          : params.targetStatus === 'SOFT_CLOSED'
            ? 'FISCAL_PERIOD_SOFT_CLOSED'
            : 'FISCAL_PERIOD_REOPENED',
      resourceType: 'FISCAL_PERIOD',
      resourceId: period.id,
      reason: params.reason?.trim(),
      metadata: {
        periodCode: period.code,
        previousStatus: period.status,
        nextStatus: params.targetStatus,
      },
    });

    return {
      ...updated,
      startDate: formatDateIso(updated.startDate),
      endDate: formatDateIso(updated.endDate),
    };
  }

  /**
   * Resolves and validates posting fiscal period inside an active DB transaction.
   * Locks the period row FOR UPDATE during posting so concurrent LOCK requests serialize safely!
   */
  async resolvePeriodForPostingTx(
    tx: Prisma.TransactionClient,
    legalEntityId: string,
    postingDate: Date,
    options?: { allowSoftClosedOverride?: boolean },
  ): Promise<{ fiscalYear: FiscalYear; fiscalPeriod: FiscalPeriod }> {
    const periods = await tx.$queryRaw<
      Array<{ id: string; fiscalYearId: string; status: string }>
    >`
      SELECT id, "fiscalYearId", status
      FROM "FiscalPeriod"
      WHERE "legalEntityId" = ${legalEntityId}
        AND "startDate" <= ${postingDate}::date
        AND "endDate" >= ${postingDate}::date
      LIMIT 1
      FOR UPDATE
    `;

    const found = periods[0];
    if (!found) {
      throw new BadRequestException(
        `No FiscalPeriod configured covering posting date ${formatDateIso(postingDate)}.`,
      );
    }

    if (found.status === 'LOCKED') {
      throw new ForbiddenException(
        `Fiscal period covering ${formatDateIso(postingDate)} is LOCKED.`,
      );
    }

    if (found.status === 'SOFT_CLOSED' && !options?.allowSoftClosedOverride) {
      throw new ForbiddenException(
        `Fiscal period covering ${formatDateIso(postingDate)} is SOFT_CLOSED. Authorized override required.`,
      );
    }

    const [fiscalPeriod, fiscalYear] = await Promise.all([
      tx.fiscalPeriod.findUniqueOrThrow({ where: { id: found.id } }),
      tx.fiscalYear.findUniqueOrThrow({ where: { id: found.fiscalYearId } }),
    ]);

    return { fiscalYear, fiscalPeriod };
  }

  /**
   * Year-End Close: calculates net P&L for the fiscal year (excluding any existing YEAR_END_CLOSE),
   * creates a compensating YEAR_END_CLOSE journal transferring net profit/loss into 3100 Retained Earnings,
   * locks all periods of the FY, and marks FiscalYear.isClosed = true.
   */
  async closeFiscalYear(
    organizationId: string,
    actorUserId: string,
    fiscalYearId: string,
  ) {
    const fy = await this.prisma.fiscalYear.findFirst({
      where: { id: fiscalYearId, organizationId },
      include: { periods: { orderBy: { periodNumber: 'desc' } } },
    });
    if (!fy) {
      throw new NotFoundException('Fiscal year not found.');
    }
    if (fy.isClosed) {
      throw new ConflictException(`Fiscal year ${fy.code} is already closed.`);
    }
    const lastPeriod = fy.periods[0];
    if (!lastPeriod) {
      throw new BadRequestException('Fiscal year has no fiscal periods.');
    }

    const closingResult = await this.prisma.$transaction(async (tx) => {
      const retainedAcct = await tx.account.findFirst({
        where: { legalEntityId: fy.legalEntityId, code: '3100' },
      });
      if (!retainedAcct) {
        throw new BadRequestException('System Retained Earnings account (3100) missing.');
      }

      const pnlSums = await tx.$queryRaw<
        Array<{ accountId: string; code: string; accountType: string; debitSum: bigint; creditSum: bigint }>
      >`
        SELECT a.id AS "accountId",
               a.code,
               a."accountType"::text AS "accountType",
               COALESCE(SUM(jl."debitPaise"), 0)::bigint AS "debitSum",
               COALESCE(SUM(jl."creditPaise"), 0)::bigint AS "creditSum"
        FROM "JournalLine" jl
        JOIN "JournalEntry" je ON je.id = jl."journalEntryId"
        JOIN "Account" a ON a.id = jl."accountId"
        WHERE je."legalEntityId" = ${fy.legalEntityId}
          AND je.status = 'POSTED'
          AND je."postingDate" >= ${fy.startDate}::date
          AND je."postingDate" <= ${fy.endDate}::date
          AND a."accountType" IN ('INCOME', 'COGS', 'EXPENSE')
        GROUP BY a.id, a.code, a."accountType"
        ORDER BY a.code ASC
      `;

      const linesToPost: Array<{ accountId: string; debitPaise: bigint; creditPaise: bigint; desc: string }> = [];
      let netIncome = 0n;
      let totalDebit = 0n;
      let totalCredit = 0n;

      for (const row of pnlSums) {
        const d = BigInt(row.debitSum);
        const c = BigInt(row.creditSum);
        const diff = c - d;
        if (diff === 0n) continue;
        netIncome += diff;
        if (diff > 0n) {
          linesToPost.push({
            accountId: row.accountId,
            debitPaise: diff,
            creditPaise: 0n,
            desc: `Year-end close of ${row.code}`,
          });
          totalDebit += diff;
        } else {
          const absVal = -diff;
          linesToPost.push({
            accountId: row.accountId,
            debitPaise: 0n,
            creditPaise: absVal,
            desc: `Year-end close of ${row.code}`,
          });
          totalCredit += absVal;
        }
      }

      let closingJournalId: string | null = null;
      let closingVoucher: string | null = null;

      if (linesToPost.length > 0) {
        if (netIncome > 0n) {
          linesToPost.push({
            accountId: retainedAcct.id,
            debitPaise: 0n,
            creditPaise: netIncome,
            desc: `Transfer ${fy.code} net profit to Retained Earnings`,
          });
          totalCredit += netIncome;
        } else if (netIncome < 0n) {
          const lossAbs = -netIncome;
          linesToPost.push({
            accountId: retainedAcct.id,
            debitPaise: lossAbs,
            creditPaise: 0n,
            desc: `Transfer ${fy.code} net loss to Retained Earnings`,
          });
          totalDebit += lossAbs;
        }

        if (lastPeriod.status === 'LOCKED') {
          throw new ForbiddenException(
            `Last period ${lastPeriod.code} is already LOCKED; reopen before executing Year-End Close.`,
          );
        }

        const seqRows = await tx.$queryRaw<
          Array<{ id: string; prefix: string; lastNumber: number; padding: number }>
        >`
          SELECT id, prefix, "lastNumber", padding
          FROM "DocumentSequence"
          WHERE "legalEntityId" = ${fy.legalEntityId}
            AND "fiscalYearId" = ${fy.id}
            AND "docType" = 'YEAR_END_CLOSE'
          FOR UPDATE
        `;
        const seq = seqRows[0];
        if (!seq) {
          throw new BadRequestException('YEAR_END_CLOSE document sequence missing for FY.');
        }
        const nextNum = seq.lastNumber + 1;
        await tx.documentSequence.update({
          where: { id: seq.id },
          data: { lastNumber: nextNum },
        });
        closingVoucher = `${seq.prefix}-${String(nextNum).padStart(seq.padding, '0')}`;

        const org = await tx.organization.findUniqueOrThrow({ where: { id: fy.organizationId } });
        const draft = await tx.journalEntry.create({
          data: {
            organizationId: fy.organizationId,
            legalEntityId: fy.legalEntityId,
            fiscalYearId: fy.id,
            fiscalPeriodId: lastPeriod.id,
            entryType: 'YEAR_END_CLOSE',
            status: 'DRAFT',
            draftNumber: `DRAFT-${closingVoucher}`,
            postingDate: fy.endDate,
            description: `Year-End Closing Entry for ${fy.name}`,
            sourceType: 'YEAR_END_CLOSE',
            totalDebitPaise: totalDebit,
            totalCreditPaise: totalCredit,
            currency: org.baseCurrency,
            createdByUserId: actorUserId,
          },
        });

        await tx.journalLine.createMany({
          data: linesToPost.map((l, idx) => ({
            journalEntryId: draft.id,
            lineOrder: idx + 1,
            accountId: l.accountId,
            description: l.desc,
            debitPaise: l.debitPaise,
            creditPaise: l.creditPaise,
          })),
        });

        await tx.journalEntry.update({
          where: { id: draft.id },
          data: {
            status: 'POSTED',
            voucherNumber: closingVoucher,
            postedByUserId: actorUserId,
            postedAt: new Date(),
          },
        });
        await tx.$executeRawUnsafe('SET CONSTRAINTS ALL IMMEDIATE');
        closingJournalId = draft.id;
      }

      // Lock all periods and mark FiscalYear closed inside the SAME atomic transaction after deferred trigger passes
      await tx.fiscalPeriod.updateMany({
        where: { fiscalYearId: fy.id },
        data: {
          status: 'LOCKED',
          lockedAt: new Date(),
          lockedByUserId: actorUserId,
          lastReason: 'Locked by Year-End Close',
        },
      });

      await tx.fiscalYear.update({
        where: { id: fy.id },
        data: {
          isClosed: true,
          closedAt: new Date(),
          closedByUserId: actorUserId,
          closingJournalId,
        },
      });

      return {
        fiscalYearId: fy.id,
        code: fy.code,
        closingJournalId,
        closingVoucherNumber: closingVoucher,
        netIncomeTransferredPaiseStr: netIncome.toString(),
      };
    });

    const result = closingResult;

    await this.auditService.record({
      organizationId,
      actorUserId,
      action: 'FISCAL_YEAR_CLOSED',
      resourceType: 'FISCAL_YEAR',
      resourceId: fy.id,
      metadata: result,
    });

    return result;
  }

  /**
   * Explicit Audited Fiscal Year Reopen Policy (Section 3.4):
   * Atomically unlocks final period, reverses any prior YEAR_END_CLOSE journal cleanly
   * so P&L accounts and 3100 Retained Earnings never double-count upon re-closing.
   */
  async reopenClosedFiscalYear(
    organizationId: string,
    actorUserId: string,
    fiscalYearId: string,
    reason: string,
  ) {
    const cleanReason = reason?.trim() ?? '';
    if (cleanReason.length < 10) {
      throw new BadRequestException(
        'Reopening a closed fiscal year requires an audit reason (min 10 characters).',
      );
    }

    const fy = await this.prisma.fiscalYear.findFirst({
      where: { id: fiscalYearId, organizationId },
      include: { periods: { orderBy: { periodNumber: 'desc' } } },
    });
    if (!fy) {
      throw new NotFoundException('Fiscal year not found.');
    }
    if (!fy.isClosed) {
      throw new ConflictException(`Fiscal year ${fy.code} is not closed.`);
    }
    const lastPeriod = fy.periods[0];
    if (!lastPeriod) {
      throw new BadRequestException('Fiscal year has no fiscal periods.');
    }

    const res = await this.prisma.$transaction(async (tx) => {
      // Unlock final period so reversal of closing entry can post legitimately on fy.endDate
      await tx.fiscalPeriod.update({
        where: { id: lastPeriod.id },
        data: {
          status: 'OPEN',
          reopenedAt: new Date(),
          reopenedByUserId: actorUserId,
          lastReason: `Year reopen: ${cleanReason}`,
        },
      });

      let reversalJournalId: string | null = null;
      let reversalVoucher: string | null = null;

      if (fy.closingJournalId) {
        const orig = await tx.journalEntry.findUnique({
          where: { id: fy.closingJournalId },
          include: {
            lines: { orderBy: { lineOrder: 'asc' } },
            reversedBy: true,
          },
        });
        if (orig && orig.status === 'POSTED' && !orig.reversedBy) {
          const seqRows = await tx.$queryRaw<
            Array<{ id: string; prefix: string; lastNumber: number; padding: number }>
          >`
            SELECT id, prefix, "lastNumber", padding
            FROM "DocumentSequence"
            WHERE "legalEntityId" = ${fy.legalEntityId}
              AND "fiscalYearId" = ${fy.id}
              AND "docType" = 'REVERSAL'
            FOR UPDATE
          `;
          const seq = seqRows[0];
          if (!seq) {
            throw new BadRequestException('REVERSAL document sequence missing for FY.');
          }
          const nextNum = seq.lastNumber + 1;
          await tx.documentSequence.update({
            where: { id: seq.id },
            data: { lastNumber: nextNum },
          });
          reversalVoucher = `${seq.prefix}-${String(nextNum).padStart(seq.padding, '0')}`;

          const revDraft = await tx.journalEntry.create({
            data: {
              organizationId: fy.organizationId,
              legalEntityId: fy.legalEntityId,
              fiscalYearId: fy.id,
              fiscalPeriodId: lastPeriod.id,
              entryType: 'REVERSAL',
              status: 'DRAFT',
              draftNumber: `DRAFT-${reversalVoucher}`,
              postingDate: fy.endDate,
              description: `Audited Reopen Reversal of ${orig.voucherNumber}: ${cleanReason}`,
              referenceNumber: orig.voucherNumber,
              sourceType: 'REVERSAL',
              sourceDocumentId: orig.id,
              totalDebitPaise: orig.totalCreditPaise,
              totalCreditPaise: orig.totalDebitPaise,
              currency: orig.currency,
              createdByUserId: actorUserId,
            },
          });

          await tx.journalLine.createMany({
            data: orig.lines.map((l, idx) => ({
              journalEntryId: revDraft.id,
              lineOrder: idx + 1,
              accountId: l.accountId,
              branchId: l.branchId,
              costCenterId: l.costCenterId,
              taxCodeId: l.taxCodeId,
              description: `[FY REOPEN REVERSAL] ${l.description ?? ''}`,
              debitPaise: l.creditPaise,
              creditPaise: l.debitPaise,
            })),
          });

          const postedRev = await tx.journalEntry.update({
            where: { id: revDraft.id },
            data: {
              status: 'POSTED',
              voucherNumber: reversalVoucher,
              approvedByUserId: actorUserId,
              approvedAt: new Date(),
              postedByUserId: actorUserId,
              postedAt: new Date(),
            },
          });

          await tx.journalReversal.create({
            data: {
              organizationId: fy.organizationId,
              legalEntityId: fy.legalEntityId,
              originalJournalId: orig.id,
              reversalJournalId: postedRev.id,
              reason: cleanReason,
              reversedByUserId: actorUserId,
            },
          });

          await tx.$executeRawUnsafe('SET CONSTRAINTS ALL IMMEDIATE');
          reversalJournalId = postedRev.id;
        }
      }

      await tx.fiscalYear.update({
        where: { id: fy.id },
        data: {
          isClosed: false,
          closedAt: null,
          closedByUserId: null,
          closingJournalId: null,
        },
      });

      return {
        fiscalYearId: fy.id,
        code: fy.code,
        reopenedPeriodCode: lastPeriod.code,
        reversalJournalId,
        reversalVoucherNumber: reversalVoucher,
      };
    });

    await this.auditService.record({
      organizationId,
      actorUserId,
      action: 'FISCAL_YEAR_REOPENED',
      resourceType: 'FISCAL_YEAR',
      resourceId: fy.id,
      reason: cleanReason,
      metadata: res,
    });

    return res;
  }
}
