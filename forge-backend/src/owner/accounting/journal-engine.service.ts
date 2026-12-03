import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  AccountingDocType,
  Account,
  JournalEntry,
  JournalEntryType,
  JournalLine,
  JournalSourceType,
  JournalStatus,
  Prisma,
} from '@prisma/client';
import { MoneyHelper } from '../../common/money/money.helper';
import { PrismaService } from '../../prisma/prisma.service';
import { OwnerAuditService } from '../audit/owner-audit.service';
import { OwnerResolvedContext } from '../rbac/owner-rbac.decorator';
import { AccountingSetupService } from './accounting-setup.service';
import {
  CreateJournalDto,
  ReverseJournalDto,
  UpdateJournalDto,
} from './accounting.dto';
import {
  DOC_PREFIX_DEFAULTS,
  formatDateIso,
  parseIsoDateStrict,
  toMoney,
} from './accounting.types';
import { FiscalPeriodService } from './fiscal-period.service';

export interface NormalizedLineInput {
  accountId: string;
  branchId: string | null;
  costCenterId: string | null;
  taxCodeId: string | null;
  description: string | null;
  debitPaise: bigint;
  creditPaise: bigint;
  taxableBasePaise: bigint | null;
  taxPaise: bigint | null;
}

@Injectable()
export class JournalEngineService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly setupService: AccountingSetupService,
    private readonly fiscalPeriodService: FiscalPeriodService,
    private readonly auditService: OwnerAuditService,
  ) {}

  serializeJournal(
    entry: JournalEntry & {
      lines: Array<
        JournalLine & {
          account?: { id: string; code: string; name: string; accountType: string; normalBalance: string };
          branch?: { id: string; code: string; name: string } | null;
          taxCode?: { id: string; code: string; name: string } | null;
        }
      >;
      fiscalPeriod?: { id: string; code: string; name: string; status: string } | null;
      reversedBy?: {
        id: string;
        reversalJournalId: string;
        reason: string;
        reversedAt: Date;
      } | null;
      reversesEntry?: {
        id: string;
        originalJournalId: string;
        reason: string;
      } | null;
    },
    currencyExponent = 2,
  ) {
    return {
      id: entry.id,
      organizationId: entry.organizationId,
      legalEntityId: entry.legalEntityId,
      fiscalYearId: entry.fiscalYearId,
      fiscalPeriodId: entry.fiscalPeriodId,
      fiscalPeriod: entry.fiscalPeriod ?? null,
      branchId: entry.branchId,
      entryType: entry.entryType,
      status: entry.status,
      draftNumber: entry.draftNumber,
      voucherNumber: entry.voucherNumber,
      postingDate: formatDateIso(entry.postingDate),
      description: entry.description,
      referenceNumber: entry.referenceNumber,
      sourceType: entry.sourceType,
      sourceDocumentId: entry.sourceDocumentId,
      idempotencyKey: entry.idempotencyKey,
      isDemoData: entry.isDemoData,
      totalDebit: toMoney(entry.totalDebitPaise, entry.currency, currencyExponent),
      totalCredit: toMoney(entry.totalCreditPaise, entry.currency, currencyExponent),
      currency: entry.currency,
      createdByUserId: entry.createdByUserId,
      reviewedByUserId: entry.reviewedByUserId,
      reviewedAt: entry.reviewedAt,
      approvedByUserId: entry.approvedByUserId,
      approvedAt: entry.approvedAt,
      postedByUserId: entry.postedByUserId,
      postedAt: entry.postedAt,
      rejectedByUserId: entry.rejectedByUserId,
      rejectedReason: entry.rejectedReason,
      reversedBy: entry.reversedBy ?? null,
      reversesEntry: entry.reversesEntry ?? null,
      createdAt: entry.createdAt,
      lines: entry.lines.map((l) => ({
        id: l.id,
        lineOrder: l.lineOrder,
        accountId: l.accountId,
        account: l.account ?? null,
        branchId: l.branchId,
        branch: l.branch ?? null,
        costCenterId: l.costCenterId,
        taxCodeId: l.taxCodeId,
        taxCode: l.taxCode ?? null,
        description: l.description,
        debit: toMoney(l.debitPaise, entry.currency, currencyExponent),
        credit: toMoney(l.creditPaise, entry.currency, currencyExponent),
        taxableBase:
          l.taxableBasePaise !== null
            ? toMoney(l.taxableBasePaise, entry.currency, currencyExponent)
            : null,
        tax:
          l.taxPaise !== null
            ? toMoney(l.taxPaise, entry.currency, currencyExponent)
            : null,
      })),
    };
  }

  private async validateAndNormalizeLines(
    tx: Prisma.TransactionClient,
    legalEntityId: string,
    headerBranchId: string | null,
    sourceType: JournalSourceType,
    rawLines: Array<{
      accountId: string;
      branchId?: string | null;
      costCenterId?: string | null;
      taxCodeId?: string | null;
      description?: string;
      debitPaiseStr: string;
      creditPaiseStr: string;
      taxableBasePaiseStr?: string;
      taxPaiseStr?: string;
    }>,
    ownerCtx?: OwnerResolvedContext,
  ): Promise<{
    lines: NormalizedLineInput[];
    totalDebit: bigint;
    totalCredit: bigint;
  }> {
    if (!rawLines || rawLines.length < 2) {
      throw new BadRequestException(
        'A double-entry journal requires at least 2 lines.',
      );
    }

    const accountIds = Array.from(new Set(rawLines.map((l) => l.accountId)));
    const accounts = await tx.account.findMany({
      where: { id: { in: accountIds }, legalEntityId },
    });
    const acctMap = new Map<string, Account>(accounts.map((a) => [a.id, a]));

    const branchIds = Array.from(
      new Set(
        [headerBranchId, ...rawLines.map((l) => l.branchId ?? null)].filter(
          (b): b is string => Boolean(b),
        ),
      ),
    );
    if (branchIds.length > 0) {
      const validBranches = await tx.branch.findMany({
        where: { id: { in: branchIds }, legalEntityId },
        select: { id: true },
      });
      if (validBranches.length !== branchIds.length) {
        throw new BadRequestException(
          'All referenced branches must belong to the same LegalEntity as the journal.',
        );
      }
      if (ownerCtx && !ownerCtx.hasAllBranchAccess) {
        for (const bid of branchIds) {
          if (!ownerCtx.allowedBranchIds.includes(bid)) {
            throw new ForbiddenException(
              'You are not authorized to post or assign lines to this branch.',
            );
          }
        }
      }
    }

    const taxCodeIds = Array.from(
      new Set(rawLines.map((l) => l.taxCodeId).filter((t): t is string => Boolean(t))),
    );
    if (taxCodeIds.length > 0) {
      const validTaxes = await tx.taxCode.findMany({
        where: { id: { in: taxCodeIds }, legalEntityId },
        select: { id: true },
      });
      if (validTaxes.length !== taxCodeIds.length) {
        throw new BadRequestException(
          'All TaxCodes must belong to the same LegalEntity.',
        );
      }
    }

    const normalized: NormalizedLineInput[] = [];
    let totalDebit = 0n;
    let totalCredit = 0n;

    for (let i = 0; i < rawLines.length; i++) {
      const line = rawLines[i];
      const account = acctMap.get(line.accountId);
      if (!account) {
        throw new BadRequestException(
          `Line ${i + 1}: Account ${line.accountId} not found inside this LegalEntity.`,
        );
      }
      if (!account.isActive) {
        throw new BadRequestException(
          `Line ${i + 1}: Account ${account.code} (${account.name}) is inactive.`,
        );
      }
      if (account.isGroup) {
        throw new BadRequestException(
          `Line ${i + 1}: Group account ${account.code} cannot receive direct postings.`,
        );
      }
      if (sourceType === 'MANUAL' && !account.allowManualPosting) {
        throw new BadRequestException(
          `Line ${i + 1}: Account ${account.code} (${account.name}) restricts manual postings.`,
        );
      }

      const debit = MoneyHelper.parseMinorUnitsInput(line.debitPaiseStr);
      const credit = MoneyHelper.parseMinorUnitsInput(line.creditPaiseStr);
      if (debit < 0n || credit < 0n) {
        throw new BadRequestException(
          `Line ${i + 1}: Debit and credit amounts must be non-negative.`,
        );
      }
      if ((debit > 0n && credit > 0n) || (debit === 0n && credit === 0n)) {
        throw new BadRequestException(
          `Line ${i + 1}: Exactly one of debit or credit must be strictly positive.`,
        );
      }

      const taxableBasePaise = line.taxableBasePaiseStr
        ? MoneyHelper.parseMinorUnitsInput(line.taxableBasePaiseStr)
        : null;
      const taxPaise = line.taxPaiseStr
        ? MoneyHelper.parseMinorUnitsInput(line.taxPaiseStr)
        : null;

      totalDebit += debit;
      totalCredit += credit;

      normalized.push({
        accountId: account.id,
        branchId: line.branchId ?? headerBranchId ?? null,
        costCenterId: line.costCenterId ?? null,
        taxCodeId: line.taxCodeId ?? null,
        description: line.description?.trim() ?? null,
        debitPaise: debit,
        creditPaise: credit,
        taxableBasePaise,
        taxPaise,
      });
    }

    if (totalDebit <= 0n || totalDebit !== totalCredit) {
      throw new BadRequestException(
        `Journal is unbalanced: Debit=${totalDebit.toString()} paise, Credit=${totalCredit.toString()} paise.`,
      );
    }

    return { lines: normalized, totalDebit, totalCredit };
  }

  async allocateVoucherNumberTx(
    tx: Prisma.TransactionClient,
    organizationId: string,
    legalEntityId: string,
    fiscalYearId: string,
    fiscalYearCode: string,
    docType: AccountingDocType,
  ): Promise<string> {
    const prefix = `${DOC_PREFIX_DEFAULTS[docType]}-${fiscalYearCode}`;
    await tx.$executeRaw`
      INSERT INTO "DocumentSequence" (id, "organizationId", "legalEntityId", "fiscalYearId", "docType", prefix, "lastNumber", padding, "updatedAt")
      VALUES (gen_random_uuid()::text, ${organizationId}, ${legalEntityId}, ${fiscalYearId}, ${docType}::"AccountingDocType", ${prefix}, 0, 6, NOW())
      ON CONFLICT ("legalEntityId", "fiscalYearId", "docType") DO NOTHING
    `;

    const lockedRows = await tx.$queryRaw<
      Array<{ id: string; prefix: string; lastNumber: number; padding: number }>
    >`
      SELECT id, prefix, "lastNumber", padding
      FROM "DocumentSequence"
      WHERE "legalEntityId" = ${legalEntityId}
        AND "fiscalYearId" = ${fiscalYearId}
        AND "docType" = ${docType}::"AccountingDocType"
      FOR UPDATE
    `;
    const seq = lockedRows[0];
    if (!seq) {
      throw new Error('Failed to acquire document sequence row lock.');
    }
    const nextNum = seq.lastNumber + 1;
    await tx.documentSequence.update({
      where: { id: seq.id },
      data: { lastNumber: nextNum },
    });
    return `${seq.prefix}-${String(nextNum).padStart(seq.padding, '0')}`;
  }

  private mapEntryTypeToDocType(entryType: JournalEntryType): AccountingDocType {
    switch (entryType) {
      case 'OPENING_BALANCE':
        return 'OPENING_BALANCE';
      case 'REVERSAL':
        return 'REVERSAL';
      case 'ADJUSTMENT':
        return 'ADJUSTMENT';
      case 'SYSTEM_POSTING':
        return 'SYSTEM_POSTING';
      case 'YEAR_END_CLOSE':
        return 'YEAR_END_CLOSE';
      default:
        return 'JOURNAL_VOUCHER';
    }
  }

  async createDraftJournal(
    organizationId: string,
    actorUserId: string,
    dto: CreateJournalDto,
    ownerCtx?: OwnerResolvedContext,
  ) {
    const { organization, legalEntity } = await this.setupService.resolveEntity(
      organizationId,
      dto.legalEntityId,
    );

    if (dto.idempotencyKey?.trim()) {
      const existing = await this.prisma.journalEntry.findUnique({
        where: {
          legalEntityId_idempotencyKey: {
            legalEntityId: legalEntity.id,
            idempotencyKey: dto.idempotencyKey.trim(),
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
        return this.serializeJournal(existing, organization.currencyExponent);
      }
    }

    const postingDate = parseIsoDateStrict(dto.postingDate);
    const entryType = dto.entryType ?? 'STANDARD';

    const created = await this.prisma.$transaction(async (tx) => {
      const { fiscalYear, fiscalPeriod } =
        await this.fiscalPeriodService.resolvePeriodForPostingTx(
          tx,
          legalEntity.id,
          postingDate,
          { allowSoftClosedOverride: entryType === 'ADJUSTMENT' },
        );

      const { lines, totalDebit, totalCredit } =
        await this.validateAndNormalizeLines(
          tx,
          legalEntity.id,
          dto.branchId ?? null,
          'MANUAL',
          dto.lines,
          ownerCtx,
        );

      const draftNumber = `DRAFT-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;

      const entry = await tx.journalEntry.create({
        data: {
          organizationId: organization.id,
          legalEntityId: legalEntity.id,
          fiscalYearId: fiscalYear.id,
          fiscalPeriodId: fiscalPeriod.id,
          branchId: dto.branchId ?? null,
          entryType,
          status: 'DRAFT',
          draftNumber,
          postingDate,
          description: dto.description.trim(),
          referenceNumber: dto.referenceNumber?.trim() ?? null,
          sourceType: 'MANUAL',
          idempotencyKey: dto.idempotencyKey?.trim() ?? null,
          totalDebitPaise: totalDebit,
          totalCreditPaise: totalCredit,
          currency: organization.baseCurrency,
          createdByUserId: actorUserId,
        },
      });

      await tx.journalLine.createMany({
        data: lines.map((l, idx) => ({
          journalEntryId: entry.id,
          lineOrder: idx + 1,
          ...l,
        })),
      });

      return tx.journalEntry.findUniqueOrThrow({
        where: { id: entry.id },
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
    });

    await this.auditService.record({
      organizationId,
      branchId: created.branchId ?? undefined,
      actorUserId,
      action: 'JOURNAL_DRAFT_CREATED',
      resourceType: 'JOURNAL_ENTRY',
      resourceId: created.id,
      metadata: {
        draftNumber: created.draftNumber,
        postingDate: dto.postingDate,
        totalDebitPaiseStr: created.totalDebitPaise.toString(),
      },
    });

    return this.serializeJournal(created, organization.currencyExponent);
  }

  async updateDraftJournal(
    organizationId: string,
    actorUserId: string,
    journalId: string,
    dto: UpdateJournalDto,
    ownerCtx?: OwnerResolvedContext,
  ) {
    const existing = await this.prisma.journalEntry.findFirst({
      where: { id: journalId, organizationId },
    });
    if (!existing) {
      throw new NotFoundException('Journal entry not found.');
    }
    if (existing.status === 'POSTED') {
      throw new ConflictException(
        'Posted journal entries are immutable. Use reversal instead.',
      );
    }
    if (existing.status !== 'DRAFT' && existing.status !== 'REJECTED') {
      throw new ConflictException(
        `Only DRAFT or REJECTED journals can be edited (current status: ${existing.status}).`,
      );
    }

    const org = await this.prisma.organization.findUniqueOrThrow({
      where: { id: organizationId },
    });

    const updated = await this.prisma.$transaction(async (tx) => {
      const nextDate = dto.postingDate
        ? parseIsoDateStrict(dto.postingDate)
        : existing.postingDate;
      const { fiscalYear, fiscalPeriod } =
        await this.fiscalPeriodService.resolvePeriodForPostingTx(
          tx,
          existing.legalEntityId,
          nextDate,
          { allowSoftClosedOverride: existing.entryType === 'ADJUSTMENT' },
        );

      const nextBranchId =
        dto.branchId !== undefined ? dto.branchId : existing.branchId;

      let totalsUpdate: { totalDebitPaise?: bigint; totalCreditPaise?: bigint } = {};
      if (dto.lines) {
        const { lines, totalDebit, totalCredit } =
          await this.validateAndNormalizeLines(
            tx,
            existing.legalEntityId,
            nextBranchId,
            existing.sourceType,
            dto.lines,
            ownerCtx,
          );
        await tx.journalLine.deleteMany({ where: { journalEntryId: existing.id } });
        await tx.journalLine.createMany({
          data: lines.map((l, idx) => ({
            journalEntryId: existing.id,
            lineOrder: idx + 1,
            ...l,
          })),
        });
        totalsUpdate = { totalDebitPaise: totalDebit, totalCreditPaise: totalCredit };
      }

      return tx.journalEntry.update({
        where: { id: existing.id },
        data: {
          fiscalYearId: fiscalYear.id,
          fiscalPeriodId: fiscalPeriod.id,
          postingDate: nextDate,
          ...(dto.branchId !== undefined ? { branchId: dto.branchId } : {}),
          ...(dto.description !== undefined
            ? { description: dto.description.trim() }
            : {}),
          ...(dto.referenceNumber !== undefined
            ? { referenceNumber: dto.referenceNumber?.trim() ?? null }
            : {}),
          status: 'DRAFT',
          rejectedReason: null,
          rejectedByUserId: null,
          ...totalsUpdate,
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
    });

    await this.auditService.record({
      organizationId,
      actorUserId,
      action: 'JOURNAL_DRAFT_UPDATED',
      resourceType: 'JOURNAL_ENTRY',
      resourceId: existing.id,
    });

    return this.serializeJournal(updated, org.currencyExponent);
  }

  async submitForReview(
    organizationId: string,
    actorUserId: string,
    journalId: string,
  ) {
    const entry = await this.prisma.journalEntry.findFirst({
      where: { id: journalId, organizationId },
    });
    if (!entry) throw new NotFoundException('Journal entry not found.');
    if (entry.status !== 'DRAFT') {
      throw new ConflictException(`Cannot submit journal in status ${entry.status}.`);
    }
    const org = await this.prisma.organization.findUniqueOrThrow({ where: { id: organizationId } });
    const updated = await this.prisma.journalEntry.update({
      where: { id: entry.id },
      data: {
        status: 'REVIEW',
        reviewedByUserId: actorUserId,
        reviewedAt: new Date(),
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
    await this.auditService.record({
      organizationId,
      actorUserId,
      action: 'JOURNAL_SUBMITTED_REVIEW',
      resourceType: 'JOURNAL_ENTRY',
      resourceId: entry.id,
    });
    return this.serializeJournal(updated, org.currencyExponent);
  }

  async approveJournal(
    organizationId: string,
    actorUserId: string,
    journalId: string,
  ) {
    const entry = await this.prisma.journalEntry.findFirst({
      where: { id: journalId, organizationId },
    });
    if (!entry) throw new NotFoundException('Journal entry not found.');
    if (entry.status !== 'REVIEW' && entry.status !== 'DRAFT') {
      throw new ConflictException(`Cannot approve journal in status ${entry.status}.`);
    }

    const settings = await this.prisma.accountingSettings.findUnique({
      where: { legalEntityId: entry.legalEntityId },
    });
    if (settings?.preventSelfApproval && entry.createdByUserId === actorUserId) {
      // Allow OWNER override only if they didn't create OR enforce strict non-creator check
      const creatorRoleCheck = await this.prisma.orgMembership.findFirst({
        where: { organizationId, userId: actorUserId, role: 'OWNER', isActive: true },
      });
      if (!creatorRoleCheck) {
        throw new ForbiddenException(
          'Self-approval is disabled by Accounting Settings.',
        );
      }
    }

    const org = await this.prisma.organization.findUniqueOrThrow({ where: { id: organizationId } });
    const updated = await this.prisma.journalEntry.update({
      where: { id: entry.id },
      data: {
        status: 'APPROVED',
        approvedByUserId: actorUserId,
        approvedAt: new Date(),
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
    await this.auditService.record({
      organizationId,
      actorUserId,
      action: 'JOURNAL_APPROVED',
      resourceType: 'JOURNAL_ENTRY',
      resourceId: entry.id,
    });
    return this.serializeJournal(updated, org.currencyExponent);
  }

  async rejectJournal(
    organizationId: string,
    actorUserId: string,
    journalId: string,
    reason: string,
  ) {
    const entry = await this.prisma.journalEntry.findFirst({
      where: { id: journalId, organizationId },
    });
    if (!entry) throw new NotFoundException('Journal entry not found.');
    if (entry.status === 'POSTED') {
      throw new ConflictException('Posted journals cannot be rejected; reverse instead.');
    }
    const org = await this.prisma.organization.findUniqueOrThrow({ where: { id: organizationId } });
    const updated = await this.prisma.journalEntry.update({
      where: { id: entry.id },
      data: {
        status: 'REJECTED',
        rejectedByUserId: actorUserId,
        rejectedReason: reason.trim(),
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
    await this.auditService.record({
      organizationId,
      actorUserId,
      action: 'JOURNAL_REJECTED',
      resourceType: 'JOURNAL_ENTRY',
      resourceId: entry.id,
      reason,
    });
    return this.serializeJournal(updated, org.currencyExponent);
  }

  async postJournal(
    organizationId: string,
    actorUserId: string,
    journalId: string,
    ownerCtx?: OwnerResolvedContext,
  ) {
    const org = await this.prisma.organization.findUniqueOrThrow({
      where: { id: organizationId },
    });

    const posted = await this.prisma.$transaction(async (tx) => {
      const entry = await tx.journalEntry.findFirst({
        where: { id: journalId, organizationId },
        include: { lines: { orderBy: { lineOrder: 'asc' } } },
      });
      if (!entry) {
        throw new NotFoundException('Journal entry not found.');
      }
      if (entry.status === 'POSTED') {
        throw new ConflictException('Journal entry is already POSTED.');
      }
      if (entry.status === 'REJECTED') {
        throw new BadRequestException('Rejected journal must be edited to DRAFT first.');
      }

      const settings = await tx.accountingSettings.findUnique({
        where: { legalEntityId: entry.legalEntityId },
      });
      const requireApproval = settings?.requireJournalApproval ?? true;
      if (requireApproval && entry.status !== 'APPROVED') {
        throw new BadRequestException(
          'Accounting Settings require approval (status=APPROVED) before posting.',
        );
      }

      const allowSoftClose =
        (settings?.allowSoftCloseOverride ?? false) &&
        Boolean(ownerCtx?.permissions.includes('FISCAL_PERIOD_OVERRIDE'));

      const { fiscalYear, fiscalPeriod } =
        await this.fiscalPeriodService.resolvePeriodForPostingTx(
          tx,
          entry.legalEntityId,
          entry.postingDate,
          { allowSoftClosedOverride: allowSoftClose },
        );

      const lines = entry.lines;
      if (lines.length < 2) {
        throw new BadRequestException('Journal requires at least 2 lines to post.');
      }
      let sumD = 0n;
      let sumC = 0n;
      for (const l of lines) {
        sumD += l.debitPaise;
        sumC += l.creditPaise;
      }
      if (sumD <= 0n || sumD !== sumC) {
        throw new BadRequestException('Unbalanced journal cannot be posted.');
      }

      const docType = this.mapEntryTypeToDocType(entry.entryType);
      const voucherNumber = await this.allocateVoucherNumberTx(
        tx,
        organizationId,
        entry.legalEntityId,
        fiscalYear.id,
        fiscalYear.code,
        docType,
      );

      const updated = await tx.journalEntry.update({
        where: { id: entry.id },
        data: {
          fiscalYearId: fiscalYear.id,
          fiscalPeriodId: fiscalPeriod.id,
          status: 'POSTED',
          voucherNumber,
          totalDebitPaise: sumD,
          totalCreditPaise: sumC,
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
      await tx.$executeRawUnsafe('SET CONSTRAINTS ALL IMMEDIATE');
      return updated;
    });

    await this.auditService.record({
      organizationId,
      branchId: posted.branchId ?? undefined,
      actorUserId,
      action: 'JOURNAL_POSTED',
      resourceType: 'JOURNAL_ENTRY',
      resourceId: posted.id,
      metadata: {
        voucherNumber: posted.voucherNumber,
        totalDebitPaiseStr: posted.totalDebitPaise.toString(),
      },
    });

    return this.serializeJournal(posted, org.currencyExponent);
  }

  async reverseJournal(
    organizationId: string,
    actorUserId: string,
    journalId: string,
    dto: ReverseJournalDto,
  ) {
    const org = await this.prisma.organization.findUniqueOrThrow({
      where: { id: organizationId },
    });

    const reversalResult = await this.prisma.$transaction((tx) =>
      this.reverseJournalInTx(tx, organizationId, actorUserId, journalId, dto),
    );

    await this.auditService.record({
      organizationId,
      actorUserId,
      action: 'JOURNAL_REVERSED',
      resourceType: 'JOURNAL_ENTRY',
      resourceId: journalId,
      reason: dto.reason.trim(),
      metadata: {
        reversalJournalId: reversalResult.postedRev.id,
        reversalVoucherNumber: reversalResult.postedRev.voucherNumber,
      },
    });

    return {
      reversalLink: reversalResult.link,
      reversalJournal: this.serializeJournal(
        reversalResult.postedRev,
        org.currencyExponent,
      ),
    };
  }

  /**
   * Reverses a posted journal inside an existing Prisma transaction (`tx`).
   */
  async reverseJournalInTx(
    tx: Prisma.TransactionClient,
    organizationId: string,
    actorUserId: string,
    journalId: string,
    dto: ReverseJournalDto,
  ) {
    const reversalDate = parseIsoDateStrict(dto.reversalDate);
    const original = await tx.journalEntry.findFirst({
      where: { id: journalId, organizationId },
      include: {
        lines: { orderBy: { lineOrder: 'asc' } },
        reversedBy: true,
      },
    });
    if (!original) {
      throw new NotFoundException('Original journal entry not found.');
    }
    if (original.status !== 'POSTED') {
      throw new BadRequestException('Only POSTED journals can be reversed.');
    }
    if (original.entryType === 'YEAR_END_CLOSE') {
      throw new ConflictException(
        'YEAR_END_CLOSE journals must be reversed via the audited Reopen Fiscal Year workflow.',
      );
    }
    if (original.reversedBy) {
      throw new ConflictException(
        `Journal ${original.voucherNumber} has already been reversed by entry ${original.reversedBy.reversalJournalId}.`,
      );
    }

    const { fiscalYear, fiscalPeriod } =
      await this.fiscalPeriodService.resolvePeriodForPostingTx(
        tx,
        original.legalEntityId,
        reversalDate,
        { allowSoftClosedOverride: false },
      );

    const revVoucher = await this.allocateVoucherNumberTx(
      tx,
      organizationId,
      original.legalEntityId,
      fiscalYear.id,
      fiscalYear.code,
      'REVERSAL',
    );

    const draft = await tx.journalEntry.create({
      data: {
        organizationId,
        legalEntityId: original.legalEntityId,
        fiscalYearId: fiscalYear.id,
        fiscalPeriodId: fiscalPeriod.id,
        branchId: original.branchId,
        entryType: 'REVERSAL',
        status: 'DRAFT',
        draftNumber: `DRAFT-${revVoucher}`,
        postingDate: reversalDate,
        description: `Reversal of ${original.voucherNumber}: ${dto.reason.trim()}`,
        referenceNumber: original.voucherNumber,
        sourceType: 'REVERSAL',
        sourceDocumentId: original.id,
        isDemoData: original.isDemoData,
        totalDebitPaise: original.totalCreditPaise,
        totalCreditPaise: original.totalDebitPaise,
        currency: original.currency,
        createdByUserId: actorUserId,
      },
    });

    await tx.journalLine.createMany({
      data: original.lines.map((l, idx) => ({
        journalEntryId: draft.id,
        lineOrder: idx + 1,
        accountId: l.accountId,
        branchId: l.branchId,
        costCenterId: l.costCenterId,
        taxCodeId: l.taxCodeId,
        description: l.description
          ? `[REVERSAL] ${l.description}`
          : `Reversal line ${idx + 1}`,
        debitPaise: l.creditPaise,
        creditPaise: l.debitPaise,
        taxableBasePaise: l.taxableBasePaise,
        taxPaise: l.taxPaise,
      })),
    });

    const postedRev = await tx.journalEntry.update({
      where: { id: draft.id },
      data: {
        status: 'POSTED',
        voucherNumber: revVoucher,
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

    const link = await tx.journalReversal.create({
      data: {
        organizationId,
        legalEntityId: original.legalEntityId,
        originalJournalId: original.id,
        reversalJournalId: postedRev.id,
        reason: dto.reason.trim(),
        reversedByUserId: actorUserId,
      },
    });

    await tx.$executeRawUnsafe('SET CONSTRAINTS ALL IMMEDIATE');
    return { postedRev, link };
  }

  async listJournals(
    organizationId: string,
    query: {
      legalEntityId?: string;
      status?: string;
      entryType?: string;
      branchId?: string;
      from?: string;
      to?: string;
      search?: string;
      limit?: number;
      cursor?: string;
    },
    ownerCtx?: OwnerResolvedContext,
  ) {
    const { organization, legalEntity } = await this.setupService.resolveEntity(
      organizationId,
      query.legalEntityId,
    );
    const take = Math.min(Math.max(query.limit ?? 50, 1), 100);

    const where: Prisma.JournalEntryWhereInput = {
      organizationId: organization.id,
      legalEntityId: legalEntity.id,
    };
    if (query.status && query.status !== 'ALL') {
      where.status = query.status as JournalStatus;
    }
    if (query.entryType && query.entryType !== 'ALL') {
      where.entryType = query.entryType as JournalEntryType;
    }
    if (query.branchId) {
      where.OR = [
        { branchId: query.branchId },
        { lines: { some: { branchId: query.branchId } } },
      ];
    } else if (ownerCtx && !ownerCtx.hasAllBranchAccess) {
      where.OR = [
        { branchId: { in: ownerCtx.allowedBranchIds } },
        { lines: { some: { branchId: { in: ownerCtx.allowedBranchIds } } } },
      ];
    }
    if (query.from || query.to) {
      where.postingDate = {};
      if (query.from) where.postingDate.gte = parseIsoDateStrict(query.from);
      if (query.to) where.postingDate.lte = parseIsoDateStrict(query.to);
    }
    if (query.search?.trim()) {
      const q = query.search.trim();
      where.AND = [
        {
          OR: [
            { voucherNumber: { contains: q, mode: 'insensitive' } },
            { draftNumber: { contains: q, mode: 'insensitive' } },
            { description: { contains: q, mode: 'insensitive' } },
            { referenceNumber: { contains: q, mode: 'insensitive' } },
          ],
        },
      ];
    }

    const entries = await this.prisma.journalEntry.findMany({
      where,
      take: take + 1,
      ...(query.cursor ? { skip: 1, cursor: { id: query.cursor } } : {}),
      orderBy: [{ postingDate: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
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
        reversedBy: { select: { id: true, reversalJournalId: true, reason: true, reversedAt: true } },
        reversesEntry: { select: { id: true, originalJournalId: true, reason: true } },
      },
    });

    const hasMore = entries.length > take;
    const sliced = hasMore ? entries.slice(0, take) : entries;
    const nextCursor = hasMore ? sliced[sliced.length - 1]?.id ?? null : null;

    return {
      organizationId: organization.id,
      legalEntityId: legalEntity.id,
      journals: sliced.map((e) =>
        this.serializeJournal(e, organization.currencyExponent),
      ),
      nextCursor,
    };
  }

  async getJournalDetails(organizationId: string, journalId: string) {
    const org = await this.prisma.organization.findUniqueOrThrow({
      where: { id: organizationId },
    });
    const entry = await this.prisma.journalEntry.findFirst({
      where: { id: journalId, organizationId },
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
        reversedBy: { select: { id: true, reversalJournalId: true, reason: true, reversedAt: true } },
        reversesEntry: { select: { id: true, originalJournalId: true, reason: true } },
      },
    });
    if (!entry) {
      throw new NotFoundException('Journal entry not found.');
    }
    return this.serializeJournal(entry, org.currencyExponent);
  }

  async previewJournal(organizationId: string, journalId: string) {
    const entry = await this.getJournalDetails(organizationId, journalId);
    const debitSum = BigInt(entry.totalDebit.amountPaiseStr);
    const creditSum = BigInt(entry.totalCredit.amountPaiseStr);
    const isBalanced = debitSum > 0n && debitSum === creditSum && entry.lines.length >= 2;
    const periodLocked = entry.fiscalPeriod?.status === 'LOCKED';
    return {
      journal: entry,
      validation: {
        isBalanced,
        lineCount: entry.lines.length,
        variance: toMoney(debitSum - creditSum, entry.currency),
        periodStatus: entry.fiscalPeriod?.status ?? 'UNKNOWN',
        readyToPost: isBalanced && !periodLocked && entry.status !== 'POSTED',
        blockers: [
          ...(!isBalanced ? ['Debits and credits must match strictly above zero with >= 2 lines.'] : []),
          ...(periodLocked ? ['Target FiscalPeriod is LOCKED.'] : []),
          ...(entry.status === 'POSTED' ? ['Journal is already POSTED.'] : []),
        ],
      },
    };
  }

  async listReversals(organizationId: string, legalEntityId?: string) {
    const { organization, legalEntity } = await this.setupService.resolveEntity(
      organizationId,
      legalEntityId,
    );
    const reversals = await this.prisma.journalReversal.findMany({
      where: { organizationId: organization.id, legalEntityId: legalEntity.id },
      include: {
        originalJournal: {
          select: {
            id: true,
            voucherNumber: true,
            postingDate: true,
            description: true,
            totalDebitPaise: true,
            currency: true,
          },
        },
        reversalJournal: {
          select: {
            id: true,
            voucherNumber: true,
            postingDate: true,
            description: true,
            totalDebitPaise: true,
            currency: true,
          },
        },
      },
      orderBy: { reversedAt: 'desc' },
      take: 100,
    });

    return {
      organizationId: organization.id,
      legalEntityId: legalEntity.id,
      reversals: reversals.map((r) => ({
        id: r.id,
        reason: r.reason,
        reversedByUserId: r.reversedByUserId,
        reversedAt: r.reversedAt,
        originalJournal: {
          id: r.originalJournal.id,
          voucherNumber: r.originalJournal.voucherNumber,
          postingDate: formatDateIso(r.originalJournal.postingDate),
          description: r.originalJournal.description,
          currency: r.originalJournal.currency,
          amount: toMoney(
            r.originalJournal.totalDebitPaise,
            r.originalJournal.currency,
            organization.currencyExponent,
          ),
        },
        reversalJournal: {
          id: r.reversalJournal.id,
          voucherNumber: r.reversalJournal.voucherNumber,
          postingDate: formatDateIso(r.reversalJournal.postingDate),
          description: r.reversalJournal.description,
          currency: r.reversalJournal.currency,
          amount: toMoney(
            r.reversalJournal.totalDebitPaise,
            r.reversalJournal.currency,
            organization.currencyExponent,
          ),
        },
      })),
    };
  }
}
