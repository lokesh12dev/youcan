import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  CashFlowCategory,
  FinancialAccountKind,
  JournalSourceType,
  Prisma,
} from '@prisma/client';
import * as crypto from 'crypto';
import { parse as parseCsvSync } from 'csv-parse/sync';
import { MoneyHelper } from '../../common/money/money.helper';
import { PrismaService } from '../../prisma/prisma.service';
import { AccountingPostingService } from '../accounting/accounting-posting.service';
import { AccountingSetupService } from '../accounting/accounting-setup.service';
import { OwnerAuditService } from '../audit/owner-audit.service';
import { OwnerResolvedContext } from '../rbac/owner-rbac.decorator';
import {
  CreateBankAccountDto,
  CreateCashTransferDto,
  CreateReconciliationMatchDto,
  FinalizeReconciliationDto,
  ImportBankStatementDto,
  RecordBankCashEventDto,
  UnmatchReconciliationDto,
  UpdateBankAccountDto,
} from './finance.dto';
import {
  allocateOperationalNumberTx,
  assertBranchInEntityTx,
  escapeCsvCell,
  formatDateIso,
  parseIsoDateStrict,
  resolveEffectiveBranchFilter,
  toMoney,
} from './finance.helpers';

const DEFAULT_LIQUID_PROFILES: Array<{
  glCode: string;
  name: string;
  kind: FinancialAccountKind;
  isDefaultForReceipts: boolean;
}> = [
  {
    glCode: '1010',
    name: 'Cash in Hand (Front Desk)',
    kind: 'CASH_COUNTER',
    isDefaultForReceipts: false,
  },
  {
    glCode: '1020',
    name: 'Operating Bank Account',
    kind: 'CURRENT',
    isDefaultForReceipts: true,
  },
  {
    glCode: '1030',
    name: 'Payment Gateway Clearing',
    kind: 'GATEWAY_CLEARING',
    isDefaultForReceipts: false,
  },
  {
    glCode: '1040',
    name: 'Petty Cash Float',
    kind: 'PETTY_CASH',
    isDefaultForReceipts: false,
  },
];

@Injectable()
export class BankingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly setupService: AccountingSetupService,
    private readonly postingService: AccountingPostingService,
    private readonly auditService: OwnerAuditService,
  ) {}

  async ensureDefaultProfilesTx(
    tx: Prisma.TransactionClient,
    organizationId: string,
    legalEntityId: string,
  ) {
    // Serialize concurrent default-profile seeding per legal entity so parallel dashboard requests never duplicate accounts.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('bank_profiles_' || ${legalEntityId}))`;
    const existing = await tx.bankAccountProfile.findMany({
      where: { legalEntityId },
    });
    if (existing.length > 0) return existing;

    const accounts = await tx.account.findMany({
      where: {
        legalEntityId,
        code: { in: DEFAULT_LIQUID_PROFILES.map((d) => d.glCode) },
      },
    });
    const byCode = new Map(accounts.map((a) => [a.code, a]));

    const org = await tx.organization.findUniqueOrThrow({
      where: { id: organizationId },
      select: { baseCurrency: true, name: true },
    });

    for (const def of DEFAULT_LIQUID_PROFILES) {
      const acct = byCode.get(def.glCode);
      if (!acct) continue;
      await tx.bankAccountProfile.create({
        data: {
          organizationId,
          legalEntityId,
          accountId: acct.id,
          name: def.name,
          kind: def.kind,
          currency: org.baseCurrency,
          upiPayeeName: org.name,
          isActive: true,
          isDefaultForReceipts: def.isDefaultForReceipts,
        },
      });
    }
    return tx.bankAccountProfile.findMany({ where: { legalEntityId } });
  }

  async ensureDefaultProfiles(organizationId: string, legalEntityId?: string) {
    const { organization, legalEntity } = await this.setupService.resolveEntity(
      organizationId,
      legalEntityId,
    );
    await this.prisma.$transaction((tx) =>
      this.ensureDefaultProfilesTx(tx, organization.id, legalEntity.id),
    );
    return { organization, legalEntity };
  }

  private async getGlBalancesByAccountIds(
    legalEntityId: string,
    accountIds: string[],
    asOfDate?: Date,
    branchId?: string,
  ): Promise<Map<string, bigint>> {
    if (accountIds.length === 0) return new Map();
    const rows = await this.prisma.$queryRaw<
      Array<{ accountId: string; netDebitPaise: bigint }>
    >`
      SELECT jl."accountId",
             COALESCE(SUM(jl."debitPaise" - jl."creditPaise"), 0)::bigint AS "netDebitPaise"
      FROM "JournalLine" jl
      JOIN "JournalEntry" je ON je.id = jl."journalEntryId"
      WHERE je."legalEntityId" = ${legalEntityId}
        AND je.status = 'POSTED'
        AND jl."accountId" = ANY(${accountIds})
        AND (${asOfDate ?? null}::date IS NULL OR je."postingDate" <= ${asOfDate ?? null}::date)
        AND (${branchId ?? null}::text IS NULL OR jl."branchId" = ${branchId ?? null})
      GROUP BY jl."accountId"
    `;
    return new Map(rows.map((r) => [r.accountId, BigInt(r.netDebitPaise)]));
  }

  async listAccounts(
    organizationId: string,
    legalEntityId?: string,
    requestedBranchId?: string,
    ownerCtx?: OwnerResolvedContext,
  ) {
    const { organization, legalEntity } = await this.ensureDefaultProfiles(
      organizationId,
      legalEntityId,
    );
    const branchId = ownerCtx
      ? resolveEffectiveBranchFilter(ownerCtx, requestedBranchId, true)
      : requestedBranchId;

    const profiles = await this.prisma.bankAccountProfile.findMany({
      where: {
        legalEntityId: legalEntity.id,
        ...(branchId
          ? { OR: [{ branchId }, { branchId: null }] }
          : {}),
      },
      include: {
        glAccount: {
          select: { id: true, code: true, name: true, isCashAccount: true, isBankAccount: true },
        },
        branch: { select: { id: true, code: true, name: true } },
      },
      orderBy: [{ isDefaultForReceipts: 'desc' }, { glAccount: { code: 'asc' } }, { name: 'asc' }],
    });

    const balances = await this.getGlBalancesByAccountIds(
      legalEntity.id,
      Array.from(new Set(profiles.map((p) => p.accountId))),
      undefined,
      branchId,
    );

    const stmtCounts = await this.prisma.$queryRaw<
      Array<{ financialAccountId: string; totalLines: bigint; matchedLines: bigint }>
    >`
      SELECT bsl."financialAccountId",
             COUNT(DISTINCT bsl.id)::bigint AS "totalLines",
             COUNT(DISTINCT CASE WHEN rm.status = 'ACTIVE' THEN bsl.id END)::bigint AS "matchedLines"
      FROM "BankStatementLine" bsl
      LEFT JOIN "ReconciliationMatch" rm ON rm."statementLineId" = bsl.id AND rm.status = 'ACTIVE'
      WHERE bsl."legalEntityId" = ${legalEntity.id}
      GROUP BY bsl."financialAccountId"
    `;
    const countMap = new Map(
      stmtCounts.map((c) => [
        c.financialAccountId,
        {
          totalStatementLines: Number(c.totalLines),
          matchedStatementLines: Number(c.matchedLines),
          unmatchedStatementLines: Number(c.totalLines) - Number(c.matchedLines),
        },
      ]),
    );

    let consolidatedPaise = 0n;
    const items = profiles.map((p) => {
      const balPaise = balances.get(p.accountId) ?? 0n;
      consolidatedPaise += balPaise;
      const stats = countMap.get(p.id) ?? {
        totalStatementLines: 0,
        matchedStatementLines: 0,
        unmatchedStatementLines: 0,
      };
      return {
        id: p.id,
        legalEntityId: p.legalEntityId,
        branchId: p.branchId,
        branch: p.branch,
        accountId: p.accountId,
        glAccountCode: p.glAccount.code,
        glAccountName: p.glAccount.name,
        name: p.name,
        bankName: p.bankName,
        maskedAccountNumber: p.maskedAccountNumber,
        ifscCode: p.ifscCode,
        upiId: p.upiId,
        upiPayeeName: p.upiPayeeName,
        kind: p.kind,
        isActive: p.isActive,
        isDefaultForReceipts: p.isDefaultForReceipts,
        lastReconciledDate: p.lastReconciledDate ? formatDateIso(p.lastReconciledDate) : null,
        lastReconciledBalance:
          p.lastReconciledBalancePaise !== null
            ? toMoney(
                p.lastReconciledBalancePaise,
                organization.baseCurrency,
                organization.currencyExponent,
              )
            : null,
        glBalance: toMoney(
          balPaise,
          organization.baseCurrency,
          organization.currencyExponent,
        ),
        ...stats,
      };
    });

    // Deduplicate GL accounts in case two profiles pointed at same GL account
    const uniqueGlBalances = new Map<string, bigint>();
    for (const p of profiles) {
      uniqueGlBalances.set(p.accountId, balances.get(p.accountId) ?? 0n);
    }
    const trueConsolidatedPaise = Array.from(uniqueGlBalances.values()).reduce(
      (a, b) => a + b,
      0n,
    );

    return {
      legalEntityId: legalEntity.id,
      consolidatedLiquidBalance: toMoney(
        trueConsolidatedPaise,
        organization.baseCurrency,
        organization.currencyExponent,
      ),
      accounts: items,
    };
  }

  private async allocateSubLiquidGlAccountTx(
    tx: Prisma.TransactionClient,
    organizationId: string,
    legalEntityId: string,
    dto: CreateBankAccountDto,
  ) {
    const group = await tx.accountGroup.findFirst({
      where: { legalEntityId, code: '1001' },
    });
    if (!group) {
      throw new BadRequestException(
        'Accounting setup is incomplete: missing AccountGroup 1001 Current Assets.',
      );
    }

    const isCash = dto.kind === 'CASH_COUNTER' || dto.kind === 'PETTY_CASH';
    const basePrefix = isCash ? 104 : 102;
    const existingCodes = await tx.account.findMany({
      where: { legalEntityId, code: { startsWith: '10' } },
      select: { code: true },
    });
    const used = new Set(existingCodes.map((e) => e.code));

    let chosenCode: string | null = null;
    for (let i = 1; i <= 99; i++) {
      const candidate =
        i <= 9 ? `${basePrefix}${i}` : `10${50 + (i - 10)}`;
      if (!used.has(candidate) && candidate.length === 4) {
        chosenCode = candidate;
        break;
      }
    }
    if (!chosenCode) {
      throw new ConflictException(
        'Exhausted 10xx bank/cash sub-account codes; specify an existingGlAccountId.',
      );
    }

    return tx.account.create({
      data: {
        organizationId,
        legalEntityId,
        groupId: group.id,
        code: chosenCode,
        name: dto.name.trim(),
        accountType: 'ASSET',
        subType: isCash
          ? 'CASH'
          : dto.kind === 'GATEWAY_CLEARING' || dto.kind === 'UPI_CLEARING' || dto.kind === 'CARD_CLEARING'
            ? 'CLEARING'
            : 'BANK',
        normalBalance: 'DEBIT',
        cashFlowCategory: CashFlowCategory.NONE,
        isCashAccount: isCash,
        isBankAccount: !isCash,
        isSystem: false,
        allowManualPosting: true,
        displayOrder: Number(chosenCode),
        description: `Operational ${dto.kind} account created in Banking setup.`,
      },
    });
  }

  async createBankAccount(
    organizationId: string,
    actorUserId: string,
    dto: CreateBankAccountDto,
  ) {
    const { organization, legalEntity } = await this.ensureDefaultProfiles(
      organizationId,
      dto.legalEntityId,
    );

    const created = await this.prisma.$transaction(async (tx) => {
      if (dto.branchId) {
        await assertBranchInEntityTx(tx, organization.id, legalEntity.id, dto.branchId);
      }

      let glAccount;
      if (dto.existingGlAccountId) {
        glAccount = await tx.account.findFirst({
          where: {
            id: dto.existingGlAccountId,
            legalEntityId: legalEntity.id,
            isActive: true,
            isGroup: false,
            accountType: 'ASSET',
          },
        });
        if (!glAccount) {
          throw new BadRequestException(
            'Selected GL account must be an active Asset ledger account inside this entity.',
          );
        }
      } else {
        glAccount = await this.allocateSubLiquidGlAccountTx(
          tx,
          organization.id,
          legalEntity.id,
          dto,
        );
      }

      if (dto.isDefaultForReceipts) {
        await tx.bankAccountProfile.updateMany({
          where: { legalEntityId: legalEntity.id, isDefaultForReceipts: true },
          data: { isDefaultForReceipts: false },
        });
      }

      return tx.bankAccountProfile.create({
        data: {
          organizationId: organization.id,
          legalEntityId: legalEntity.id,
          branchId: dto.branchId ?? null,
          accountId: glAccount.id,
          name: dto.name.trim(),
          bankName: dto.bankName?.trim() || null,
          maskedAccountNumber: dto.maskedAccountNumber?.trim() || null,
          ifscCode: dto.ifscCode?.trim() || null,
          upiId: dto.upiId?.trim() || null,
          upiPayeeName: dto.upiPayeeName?.trim() || organization.name,
          kind: dto.kind,
          currency: organization.baseCurrency,
          isActive: true,
          isDefaultForReceipts: Boolean(dto.isDefaultForReceipts),
        },
        include: {
          glAccount: { select: { id: true, code: true, name: true } },
        },
      });
    });

    await this.auditService.record({
      organizationId: organization.id,
      branchId: created.branchId ?? undefined,
      actorUserId,
      action: 'BANK_ACCOUNT_PROFILE_CREATED',
      resourceType: 'BANK_ACCOUNT_PROFILE',
      resourceId: created.id,
      metadata: {
        name: created.name,
        kind: created.kind,
        glCode: created.glAccount.code,
      },
    });

    return {
      id: created.id,
      organizationId: created.organizationId,
      legalEntityId: created.legalEntityId,
      branchId: created.branchId,
      accountId: created.accountId,
      name: created.name,
      bankName: created.bankName,
      maskedAccountNumber: created.maskedAccountNumber,
      ifscCode: created.ifscCode,
      upiId: created.upiId,
      upiPayeeName: created.upiPayeeName,
      currency: created.currency,
      isDefaultForReceipts: created.isDefaultForReceipts,
      isActive: created.isActive,
      lastReconciledDate: created.lastReconciledDate
        ? formatDateIso(created.lastReconciledDate)
        : null,
      lastReconciledBalance: null,
      glAccount: created.glAccount,
      glAccountCode: created.glAccount.code,
      glBalance: toMoney(0n, organization.baseCurrency, organization.currencyExponent),
    };
  }

  async updateBankAccount(
    organizationId: string,
    actorUserId: string,
    accountId: string,
    dto: UpdateBankAccountDto,
  ) {
    const existing = await this.prisma.bankAccountProfile.findFirst({
      where: { id: accountId, organizationId },
      include: { glAccount: { select: { id: true, code: true, name: true } } },
    });
    if (!existing) {
      throw new NotFoundException('Bank or cash account profile not found.');
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      if (dto.isDefaultForReceipts) {
        await tx.bankAccountProfile.updateMany({
          where: {
            legalEntityId: existing.legalEntityId,
            isDefaultForReceipts: true,
            id: { not: existing.id },
          },
          data: { isDefaultForReceipts: false },
        });
      }
      return tx.bankAccountProfile.update({
        where: { id: existing.id },
        data: {
          ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
          ...(dto.bankName !== undefined ? { bankName: dto.bankName?.trim() || null } : {}),
          ...(dto.maskedAccountNumber !== undefined
            ? { maskedAccountNumber: dto.maskedAccountNumber?.trim() || null }
            : {}),
          ...(dto.upiId !== undefined ? { upiId: dto.upiId?.trim() || null } : {}),
          ...(dto.upiPayeeName !== undefined
            ? { upiPayeeName: dto.upiPayeeName?.trim() || null }
            : {}),
          ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
          ...(dto.isDefaultForReceipts !== undefined
            ? { isDefaultForReceipts: dto.isDefaultForReceipts }
            : {}),
        },
        include: { glAccount: { select: { id: true, code: true, name: true } } },
      });
    });

    await this.auditService.record({
      organizationId,
      actorUserId,
      action: 'BANK_ACCOUNT_PROFILE_UPDATED',
      resourceType: 'BANK_ACCOUNT_PROFILE',
      resourceId: updated.id,
    });

    const org = await this.prisma.organization.findUniqueOrThrow({
      where: { id: updated.organizationId },
    });
    return {
      id: updated.id,
      organizationId: updated.organizationId,
      legalEntityId: updated.legalEntityId,
      branchId: updated.branchId,
      accountId: updated.accountId,
      name: updated.name,
      kind: updated.kind,
      bankName: updated.bankName,
      maskedAccountNumber: updated.maskedAccountNumber,
      ifscCode: updated.ifscCode,
      upiId: updated.upiId,
      upiPayeeName: updated.upiPayeeName,
      currency: updated.currency,
      isDefaultForReceipts: updated.isDefaultForReceipts,
      isActive: updated.isActive,
      lastReconciledDate: updated.lastReconciledDate
        ? formatDateIso(updated.lastReconciledDate)
        : null,
      lastReconciledBalance:
        updated.lastReconciledBalancePaise !== null
          ? toMoney(
              updated.lastReconciledBalancePaise,
              org.baseCurrency,
              org.currencyExponent,
            )
          : null,
      glAccount: updated.glAccount,
      glAccountCode: updated.glAccount.code,
    };
  }

  async createCashTransfer(
    organizationId: string,
    actorUserId: string,
    dto: CreateCashTransferDto,
  ) {
    const { organization, legalEntity } = await this.ensureDefaultProfiles(
      organizationId,
      dto.legalEntityId,
    );
    if (dto.fromAccountId === dto.toAccountId) {
      throw new BadRequestException(
        'Source and destination accounts must be distinct for a bank/cash transfer.',
      );
    }

    const amountPaise = MoneyHelper.parseMinorUnitsInput(dto.amountPaiseStr);
    if (amountPaise <= 0n) {
      throw new BadRequestException('Transfer amount must be positive.');
    }

    const existing = await this.prisma.cashTransfer.findUnique({
      where: {
        legalEntityId_idempotencyKey: {
          legalEntityId: legalEntity.id,
          idempotencyKey: dto.idempotencyKey,
        },
      },
      include: {
        fromAccount: { include: { glAccount: { select: { code: true, name: true } } } },
        toAccount: { include: { glAccount: { select: { code: true, name: true } } } },
        journalEntry: { select: { id: true, voucherNumber: true, postingDate: true } },
      },
    });
    if (existing) {
      return {
        idempotentReplay: true,
        transfer: this.serializeTransfer(
          existing,
          organization.baseCurrency,
          organization.currencyExponent,
        ),
      };
    }

    const result = await this.prisma.$transaction(async (tx) => {
      const [fromAcc, toAcc] = await Promise.all([
        tx.bankAccountProfile.findFirst({
          where: { id: dto.fromAccountId, legalEntityId: legalEntity.id, isActive: true },
          include: { glAccount: true },
        }),
        tx.bankAccountProfile.findFirst({
          where: { id: dto.toAccountId, legalEntityId: legalEntity.id, isActive: true },
          include: { glAccount: true },
        }),
      ]);
      if (!fromAcc || !toAcc) {
        throw new NotFoundException(
          'Source or destination bank/cash account profile not found or inactive.',
        );
      }
      if (fromAcc.accountId === toAcc.accountId) {
        throw new BadRequestException(
          'Both profiles map to the same GL account; assign distinct GL sub-accounts before transferring.',
        );
      }

      const transferNumber = await allocateOperationalNumberTx(
        tx,
        organization.id,
        legalEntity.id,
        'TRF',
        'TRF',
      );

      const transfer = await tx.cashTransfer.create({
        data: {
          organizationId: organization.id,
          legalEntityId: legalEntity.id,
          transferNumber,
          fromAccountId: fromAcc.id,
          toAccountId: toAcc.id,
          amountPaise,
          transferDate: parseIsoDateStrict(dto.transferDate),
          referenceNumber: dto.referenceNumber?.trim() || null,
          notes: dto.notes?.trim() || null,
          status: 'POSTED',
          idempotencyKey: dto.idempotencyKey,
          createdByUserId: actorUserId,
        },
      });

      const posting = await this.postingService.postInternalEventInTx(tx, {
        organizationId: organization.id,
        legalEntityId: legalEntity.id,
        actorUserId,
        branchId: toAcc.branchId ?? fromAcc.branchId ?? null,
        sourceModule: 'BANKING',
        sourceType: JournalSourceType.BANK_TRANSFER,
        sourceEntityType: 'CASH_TRANSFER',
        sourceEntityId: transfer.id,
        documentNumber: transferNumber,
        idempotencyKey: `transfer:${transfer.id}`,
        postingDate: dto.transferDate,
        description: `Internal Transfer ${transferNumber}: ${fromAcc.name} -> ${toAcc.name}`,
        referenceNumber: dto.referenceNumber?.trim() || transferNumber,
        lines: [
          {
            accountCode: toAcc.glAccount.code,
            branchId: toAcc.branchId ?? fromAcc.branchId ?? null,
            debitPaise: amountPaise,
            description: `Transfer In from ${fromAcc.name}`,
          },
          {
            accountCode: fromAcc.glAccount.code,
            branchId: fromAcc.branchId ?? toAcc.branchId ?? null,
            creditPaise: amountPaise,
            description: `Transfer Out to ${toAcc.name}`,
          },
        ],
      });

      const updated = await tx.cashTransfer.update({
        where: { id: transfer.id },
        data: { journalEntryId: posting.journal.id },
        include: {
          fromAccount: { include: { glAccount: { select: { code: true, name: true } } } },
          toAccount: { include: { glAccount: { select: { code: true, name: true } } } },
          journalEntry: { select: { id: true, voucherNumber: true, postingDate: true } },
        },
      });
      return updated;
    });

    await this.auditService.record({
      organizationId: organization.id,
      actorUserId,
      action: 'CASH_TRANSFER_POSTED',
      resourceType: 'CASH_TRANSFER',
      resourceId: result.id,
      metadata: {
        transferNumber: result.transferNumber,
        fromAccount: result.fromAccount.name,
        toAccount: result.toAccount.name,
        amountPaiseStr: amountPaise.toString(),
        affectsProfitAndLoss: false,
      },
    });

    return {
      idempotentReplay: false,
      affectsProfitAndLoss: false,
      transfer: this.serializeTransfer(
        result,
        organization.baseCurrency,
        organization.currencyExponent,
      ),
    };
  }

  async recordCashEvent(
    organizationId: string,
    actorUserId: string,
    dto: RecordBankCashEventDto,
  ) {
    const { organization, legalEntity } = await this.ensureDefaultProfiles(
      organizationId,
      dto.legalEntityId,
    );
    const amountPaise = MoneyHelper.parseMinorUnitsInput(dto.amountPaiseStr);
    if (amountPaise <= 0n) {
      throw new BadRequestException('Event amount must be positive.');
    }

    const result = await this.prisma.$transaction(async (tx) => {
      if (dto.branchId) {
        await assertBranchInEntityTx(tx, organization.id, legalEntity.id, dto.branchId);
      }

      const profile = await tx.bankAccountProfile.findFirst({
        where: {
          id: dto.financialAccountId,
          legalEntityId: legalEntity.id,
          isActive: true,
        },
        include: { glAccount: true },
      });
      if (!profile) {
        throw new NotFoundException('Bank or cash account profile not found.');
      }

      let drCode = profile.glAccount.code;
      let crCode = '3010';
      let line1Desc = dto.description.trim();
      let line2Desc = dto.description.trim();

      switch (dto.eventKind) {
        case 'OWNER_CONTRIBUTION':
          drCode = profile.glAccount.code;
          crCode = '3010';
          break;
        case 'OWNER_DRAWING':
          drCode = '3030';
          crCode = profile.glAccount.code;
          break;
        case 'BANK_FEE':
          drCode = '6080';
          crCode = profile.glAccount.code;
          break;
        case 'BANK_INTEREST':
          drCode = profile.glAccount.code;
          crCode = '4200';
          break;
        case 'CASH_DEPOSIT':
          if (profile.glAccount.code === '1010') {
            throw new BadRequestException(
              'Select the destination Bank Account profile for CASH_DEPOSIT (or use Internal Transfer).',
            );
          }
          drCode = profile.glAccount.code;
          crCode = '1010';
          line1Desc = `Cash deposited into ${profile.name}`;
          line2Desc = `Cash deposited from Cash in Hand`;
          break;
        case 'CASH_WITHDRAWAL':
          if (profile.glAccount.code === '1010') {
            throw new BadRequestException(
              'Select the source Bank Account profile for CASH_WITHDRAWAL (or use Internal Transfer).',
            );
          }
          drCode = '1010';
          crCode = profile.glAccount.code;
          line1Desc = `Cash withdrawn to Cash in Hand`;
          line2Desc = `ATM/Branch cash withdrawal from ${profile.name}`;
          break;
        default:
          throw new BadRequestException(`Unsupported eventKind: ${dto.eventKind}`);
      }

      const branchForPosting = dto.branchId ?? profile.branchId ?? null;
      return this.postingService.postInternalEventInTx(tx, {
        organizationId: organization.id,
        legalEntityId: legalEntity.id,
        actorUserId,
        branchId: branchForPosting,
        sourceModule: 'BANKING',
        sourceType:
          dto.eventKind === 'CASH_DEPOSIT' || dto.eventKind === 'CASH_WITHDRAWAL'
            ? JournalSourceType.BANK_TRANSFER
            : JournalSourceType.MANUAL,
        sourceEntityType: `BANK_EVENT_${dto.eventKind}`,
        sourceEntityId: dto.idempotencyKey,
        idempotencyKey: `bank-event:${dto.idempotencyKey}`,
        postingDate: dto.postingDate,
        description: `[${dto.eventKind}] ${dto.description.trim()}`,
        referenceNumber: dto.referenceNumber?.trim() || undefined,
        lines: [
          {
            accountCode: drCode,
            branchId: branchForPosting,
            debitPaise: amountPaise,
            description: line1Desc,
          },
          {
            accountCode: crCode,
            branchId: branchForPosting,
            creditPaise: amountPaise,
            description: line2Desc,
          },
        ],
      });
    });

    await this.auditService.record({
      organizationId: organization.id,
      actorUserId,
      action: `BANK_${dto.eventKind}`,
      resourceType: 'JOURNAL_ENTRY',
      resourceId: result.journal.id,
      metadata: {
        eventKind: dto.eventKind,
        amountPaiseStr: amountPaise.toString(),
        idempotentReplay: result.idempotentReplay,
      },
    });

    return {
      idempotentReplay: result.idempotentReplay,
      eventKind: dto.eventKind,
      amount: toMoney(amountPaise, organization.baseCurrency, organization.currencyExponent),
      journal: {
        id: result.journal.id,
        voucherNumber: result.journal.voucherNumber,
        postingDate: result.journal.postingDate,
        description: result.journal.description,
      },
    };
  }

  async listTransfers(
    organizationId: string,
    legalEntityId?: string,
    limit = 50,
  ) {
    const { organization, legalEntity } = await this.ensureDefaultProfiles(
      organizationId,
      legalEntityId,
    );
    const items = await this.prisma.cashTransfer.findMany({
      where: { legalEntityId: legalEntity.id },
      include: {
        fromAccount: { include: { glAccount: { select: { code: true, name: true } } } },
        toAccount: { include: { glAccount: { select: { code: true, name: true } } } },
        journalEntry: { select: { id: true, voucherNumber: true, postingDate: true } },
      },
      orderBy: [{ transferDate: 'desc' }, { createdAt: 'desc' }],
      take: Math.min(Math.max(limit, 1), 200),
    });

    return items.map((t) =>
      this.serializeTransfer(t, organization.baseCurrency, organization.currencyExponent),
    );
  }

  private serializeTransfer(
    t: {
      id: string;
      transferNumber: string;
      fromAccountId: string;
      toAccountId: string;
      amountPaise: bigint;
      transferDate: Date;
      referenceNumber: string | null;
      notes: string | null;
      status: string;
      journalEntryId: string | null;
      fromAccount: { id: string; name: string; glAccount: { code: string; name: string } };
      toAccount: { id: string; name: string; glAccount: { code: string; name: string } };
      journalEntry: { id: string; voucherNumber: string | null; postingDate: Date } | null;
      createdAt: Date;
    },
    cur: string,
    exp: number,
  ) {
    return {
      id: t.id,
      transferNumber: t.transferNumber,
      transferDate: formatDateIso(t.transferDate),
      amount: toMoney(t.amountPaise, cur, exp),
      fromAccountId: t.fromAccountId,
      fromAccountName: t.fromAccount.name,
      fromGlCode: t.fromAccount.glAccount.code,
      toAccountId: t.toAccountId,
      toAccountName: t.toAccount.name,
      toGlCode: t.toAccount.glAccount.code,
      referenceNumber: t.referenceNumber,
      notes: t.notes,
      status: t.status,
      journalEntryId: t.journalEntryId,
      voucherNumber: t.journalEntry?.voucherNumber ?? null,
      createdAt: t.createdAt.toISOString(),
    };
  }

  async listTransactions(
    organizationId: string,
    filters: {
      legalEntityId?: string;
      financialAccountId?: string;
      branchId?: string;
      direction?: 'IN' | 'OUT' | 'TRANSFER' | 'ALL';
      sourceType?: string;
      from?: string;
      to?: string;
      q?: string;
      limit?: number;
      offset?: number;
    },
    ownerCtx?: OwnerResolvedContext,
  ) {
    const { organization, legalEntity } = await this.ensureDefaultProfiles(
      organizationId,
      filters.legalEntityId,
    );
    const branchId = ownerCtx
      ? resolveEffectiveBranchFilter(ownerCtx, filters.branchId, true)
      : filters.branchId;

    const profiles = await this.prisma.bankAccountProfile.findMany({
      where: { legalEntityId: legalEntity.id },
      include: { glAccount: { select: { id: true, code: true, name: true } } },
    });

    let targetGlAccountIds = Array.from(new Set(profiles.map((p) => p.accountId)));
    if (filters.financialAccountId) {
      const targetProfile = profiles.find((p) => p.id === filters.financialAccountId);
      if (!targetProfile) {
        throw new NotFoundException('Bank or cash account profile not found.');
      }
      targetGlAccountIds = [targetProfile.accountId];
    }

    const fromDate = filters.from ? parseIsoDateStrict(filters.from) : undefined;
    const toDate = filters.to ? parseIsoDateStrict(filters.to) : undefined;
    const take = Math.min(Math.max(filters.limit ?? 50, 1), 200);
    const skip = Math.max(filters.offset ?? 0, 0);

    const where: Prisma.JournalLineWhereInput = {
      accountId: { in: targetGlAccountIds },
      ...(branchId ? { branchId } : {}),
      journalEntry: {
        legalEntityId: legalEntity.id,
        status: 'POSTED',
        ...(fromDate || toDate
          ? {
              postingDate: {
                ...(fromDate ? { gte: fromDate } : {}),
                ...(toDate ? { lte: toDate } : {}),
              },
            }
          : {}),
        ...(filters.sourceType
          ? { sourceType: filters.sourceType as JournalSourceType }
          : {}),
        ...(filters.direction === 'TRANSFER'
          ? { sourceType: JournalSourceType.BANK_TRANSFER }
          : {}),
      },
      ...(filters.direction === 'IN' ? { debitPaise: { gt: 0n } } : {}),
      ...(filters.direction === 'OUT' ? { creditPaise: { gt: 0n } } : {}),
      ...(filters.q?.trim()
        ? {
            OR: [
              { description: { contains: filters.q.trim(), mode: 'insensitive' } },
              {
                journalEntry: {
                  OR: [
                    { description: { contains: filters.q.trim(), mode: 'insensitive' } },
                    { voucherNumber: { contains: filters.q.trim(), mode: 'insensitive' } },
                    { referenceNumber: { contains: filters.q.trim(), mode: 'insensitive' } },
                  ],
                },
              },
            ],
          }
        : {}),
    };

    const [total, lines, totalsAgg] = await Promise.all([
      this.prisma.journalLine.count({ where }),
      this.prisma.journalLine.findMany({
        where,
        include: {
          account: { select: { id: true, code: true, name: true } },
          branch: { select: { id: true, code: true, name: true } },
          journalEntry: {
            select: {
              id: true,
              voucherNumber: true,
              postingDate: true,
              description: true,
              referenceNumber: true,
              sourceType: true,
              sourceDocumentId: true,
              createdAt: true,
            },
          },
          reconciliationMatches: {
            where: { status: 'ACTIVE' },
            select: { id: true, matchedAmountPaise: true, statementLineId: true },
          },
        },
        orderBy: [
          { journalEntry: { postingDate: 'desc' } },
          { journalEntry: { createdAt: 'desc' } },
          { lineOrder: 'asc' },
        ],
        take,
        skip,
      }),
      this.prisma.journalLine.aggregate({
        where,
        _sum: { debitPaise: true, creditPaise: true },
      }),
    ]);

    const cur = organization.baseCurrency;
    const exp = organization.currencyExponent;
    const totalInflowPaise = totalsAgg._sum.debitPaise ?? 0n;
    const totalOutflowPaise = totalsAgg._sum.creditPaise ?? 0n;
    const netCashChangePaise = totalInflowPaise - totalOutflowPaise;

    const rows = lines.map((l) => {
      const isInflow = l.debitPaise > 0n;
      const amountPaise = isInflow ? l.debitPaise : l.creditPaise;
      const matchedPaise = l.reconciliationMatches.reduce(
        (acc, m) => acc + m.matchedAmountPaise,
        0n,
      );
      const isTransfer = l.journalEntry.sourceType === 'BANK_TRANSFER';
      return {
        journalLineId: l.id,
        journalEntryId: l.journalEntry.id,
        voucherNumber: l.journalEntry.voucherNumber,
        postingDate: formatDateIso(l.journalEntry.postingDate),
        accountId: l.account.id,
        accountCode: l.account.code,
        accountName: l.account.name,
        branch: l.branch,
        direction: isTransfer
          ? 'TRANSFER'
          : isInflow
            ? 'MONEY_IN'
            : 'MONEY_OUT',
        side: isInflow ? 'DEBIT_INFLOW' : 'CREDIT_OUTFLOW',
        sourceType: l.journalEntry.sourceType,
        sourceDocumentId: l.journalEntry.sourceDocumentId,
        description: l.description || l.journalEntry.description,
        entryDescription: l.journalEntry.description,
        referenceNumber: l.journalEntry.referenceNumber,
        amount: toMoney(amountPaise, cur, exp),
        signedAmount: toMoney(isInflow ? amountPaise : -amountPaise, cur, exp),
        reconciledAmount: toMoney(matchedPaise, cur, exp),
        isReconciled: matchedPaise >= amountPaise && amountPaise > 0n,
      };
    });

    return {
      legalEntityId: legalEntity.id,
      total,
      limit: take,
      offset: skip,
      summary: {
        totalMoneyIn: toMoney(totalInflowPaise, cur, exp),
        totalMoneyOut: toMoney(totalOutflowPaise, cur, exp),
        netLiquidMovement: toMoney(netCashChangePaise, cur, exp),
      },
      transactions: rows,
    };
  }

  async exportTransactionsCsv(
    organizationId: string,
    filters: {
      legalEntityId?: string;
      financialAccountId?: string;
      branchId?: string;
      direction?: 'IN' | 'OUT' | 'TRANSFER' | 'ALL';
      sourceType?: string;
      from?: string;
      to?: string;
      q?: string;
    },
    ownerCtx?: OwnerResolvedContext,
  ): Promise<string> {
    const res = await this.listTransactions(
      organizationId,
      { ...filters, limit: 200, offset: 0 },
      ownerCtx,
    );
    const header = [
      'PostingDate',
      'VoucherNumber',
      'AccountCode',
      'AccountName',
      'Direction',
      'SourceType',
      'Description',
      'Reference',
      'AmountDecimal',
      'SignedDecimal',
      'Currency',
      'Reconciled',
    ];
    const lines = [header.map(escapeCsvCell).join(',')];
    for (const r of res.transactions) {
      lines.push(
        [
          r.postingDate,
          r.voucherNumber ?? '',
          r.accountCode,
          r.accountName,
          r.direction,
          r.sourceType,
          r.description,
          r.referenceNumber ?? '',
          r.amount.amountDecimal,
          r.signedAmount.amountDecimal,
          r.amount.currency,
          r.isReconciled ? 'YES' : 'NO',
        ]
          .map(escapeCsvCell)
          .join(','),
      );
    }
    return lines.join('\r\n') + '\r\n';
  }

  private parseStatementDate(
    raw: string,
    fmt: 'YYYY-MM-DD' | 'DD/MM/YYYY' | 'DD-MM-YYYY' | 'MM/DD/YYYY',
  ): Date {
    const s = raw.trim();
    if (fmt === 'YYYY-MM-DD') {
      return parseIsoDateStrict(s);
    }
    const parts = s.split(/[/-]/).map((p) => p.trim());
    if (parts.length !== 3) {
      throw new Error(`Invalid date "${raw}" for format ${fmt}`);
    }
    let y: number;
    let m: number;
    let d: number;
    if (fmt === 'DD/MM/YYYY' || fmt === 'DD-MM-YYYY') {
      d = Number(parts[0]);
      m = Number(parts[1]);
      y = Number(parts[2]);
    } else {
      m = Number(parts[0]);
      d = Number(parts[1]);
      y = Number(parts[2]);
    }
    if (y < 1970 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) {
      throw new Error(`Out-of-range calendar date "${raw}"`);
    }
    const dt = new Date(Date.UTC(y, m - 1, d));
    if (
      dt.getUTCFullYear() !== y ||
      dt.getUTCMonth() !== m - 1 ||
      dt.getUTCDate() !== d
    ) {
      throw new Error(`Non-existent calendar date "${raw}"`);
    }
    return dt;
  }

  private parseStatementMoneyToPaise(raw?: string, exponent = 2): bigint {
    if (!raw) return 0n;
    let cleaned = raw.trim();
    if (!cleaned || cleaned === '-' || cleaned === '--') return 0n;
    let negative = false;
    if (cleaned.startsWith('(') && cleaned.endsWith(')')) {
      negative = true;
      cleaned = cleaned.slice(1, -1).trim();
    }
    cleaned = cleaned.replace(/[₹$,\s]/g, '');
    if (/DR$/i.test(cleaned)) {
      negative = true;
      cleaned = cleaned.replace(/DR$/i, '').trim();
    } else if (/CR$/i.test(cleaned)) {
      cleaned = cleaned.replace(/CR$/i, '').trim();
    }
    const val = MoneyHelper.decimalStringToPaise(cleaned, exponent);
    return negative ? -val : val;
  }

  async importBankStatementCsv(
    organizationId: string,
    actorUserId: string,
    dto: ImportBankStatementDto,
  ) {
    const { organization, legalEntity } = await this.ensureDefaultProfiles(
      organizationId,
      dto.legalEntityId,
    );

    const profile = await this.prisma.bankAccountProfile.findFirst({
      where: {
        id: dto.financialAccountId,
        legalEntityId: legalEntity.id,
      },
      include: { glAccount: { select: { code: true, name: true } } },
    });
    if (!profile) {
      throw new NotFoundException('Bank account profile not found.');
    }

    let records: Array<Record<string, string>>;
    try {
      records = parseCsvSync(dto.csvContent, {
        columns: true,
        skip_empty_lines: true,
        trim: true,
        relax_column_count: true,
      }) as Array<Record<string, string>>;
    } catch (err) {
      throw new BadRequestException(
        `Failed to parse bank CSV: ${(err as Error).message}`,
      );
    }

    if (records.length === 0) {
      throw new BadRequestException('CSV file contains no transaction rows.');
    }

    const exp = organization.currencyExponent;
    const cur = organization.baseCurrency;
    const fileSha256 = crypto
      .createHash('sha256')
      .update(dto.csvContent)
      .digest('hex');

    const { mapping } = dto;
    const occurrenceByFingerprint = new Map<string, number>();

    const parsedCandidates: Array<{
      rowNumber: number;
      txnDate: Date;
      txnDateIso: string;
      description: string;
      referenceNumber: string | null;
      debitPaise: bigint;
      creditPaise: bigint;
      signedAmountPaise: bigint;
      runningBalancePaise: bigint | null;
      dedupKey: string;
    }> = [];
    const invalidRows: Array<{ rowNumber: number; reason: string }> = [];

    for (let i = 0; i < records.length; i++) {
      const row = records[i];
      const rowNumber = i + 2; // +1 header +1 1-indexed
      try {
        const rawDate = row[mapping.dateCol];
        const rawDesc = row[mapping.descriptionCol];
        if (!rawDate || !rawDesc) {
          invalidRows.push({
            rowNumber,
            reason: `Missing required "${mapping.dateCol}" or "${mapping.descriptionCol}" value.`,
          });
          continue;
        }
        const txnDate = this.parseStatementDate(rawDate, dto.dateFormat);
        const txnDateIso = formatDateIso(txnDate);
        const description = rawDesc.trim().slice(0, 240);
        const referenceNumber =
          mapping.referenceCol && row[mapping.referenceCol]
            ? row[mapping.referenceCol].trim().slice(0, 80) || null
            : null;

        let debitPaise = 0n;
        let creditPaise = 0n;

        if (mapping.amountCol && row[mapping.amountCol] !== undefined) {
          const signed = this.parseStatementMoneyToPaise(row[mapping.amountCol], exp);
          if (signed > 0n) {
            creditPaise = signed;
          } else if (signed < 0n) {
            debitPaise = -signed;
          }
        } else {
          debitPaise = mapping.debitCol
            ? this.parseStatementMoneyToPaise(row[mapping.debitCol], exp)
            : 0n;
          creditPaise = mapping.creditCol
            ? this.parseStatementMoneyToPaise(row[mapping.creditCol], exp)
            : 0n;
          if (debitPaise < 0n) debitPaise = -debitPaise;
          if (creditPaise < 0n) creditPaise = -creditPaise;
        }

        if ((debitPaise > 0n && creditPaise > 0n) || (debitPaise === 0n && creditPaise === 0n)) {
          invalidRows.push({
            rowNumber,
            reason: 'Row must carry either a positive debit OR positive credit amount.',
          });
          continue;
        }

        const signedAmountPaise = creditPaise - debitPaise;
        const runningBalancePaise =
          mapping.runningBalanceCol && row[mapping.runningBalanceCol]?.trim()
            ? this.parseStatementMoneyToPaise(row[mapping.runningBalanceCol], exp)
            : null;

        // Per-file occurrence counter preserves multiple legitimate identical-amount deposits
        // lacking reference numbers on the same date, while catching true duplicate CSV re-uploads!
        const baseFingerprint = `${txnDateIso}|${signedAmountPaise.toString()}|${description.toLowerCase()}|${referenceNumber ?? ''}`;
        const occ = (occurrenceByFingerprint.get(baseFingerprint) ?? 0) + 1;
        occurrenceByFingerprint.set(baseFingerprint, occ);
        const dedupKey = crypto
          .createHash('sha256')
          .update(`${baseFingerprint}|occ:${occ}`)
          .digest('hex');

        parsedCandidates.push({
          rowNumber,
          txnDate,
          txnDateIso,
          description,
          referenceNumber,
          debitPaise,
          creditPaise,
          signedAmountPaise,
          runningBalancePaise,
          dedupKey,
        });
      } catch (err) {
        invalidRows.push({ rowNumber, reason: (err as Error).message });
      }
    }

    const existingKeys = new Set(
      (
        await this.prisma.bankStatementLine.findMany({
          where: {
            financialAccountId: profile.id,
            dedupKey: { in: parsedCandidates.map((c) => c.dedupKey) },
          },
          select: { dedupKey: true },
        })
      ).map((k) => k.dedupKey),
    );

    const toImport = parsedCandidates.filter((c) => !existingKeys.has(c.dedupKey));
    const duplicateRows = parsedCandidates.filter((c) => existingKeys.has(c.dedupKey));

    if (dto.dryRun) {
      return {
        dryRun: true,
        fileName: dto.fileName,
        totalRowsParsed: records.length,
        wouldImportCount: toImport.length,
        duplicateSkippedCount: duplicateRows.length,
        invalidSkippedCount: invalidRows.length,
        invalidRows,
        previewLines: toImport.slice(0, 25).map((l) => ({
          rowNumber: l.rowNumber,
          txnDate: l.txnDateIso,
          description: l.description,
          referenceNumber: l.referenceNumber,
          signedAmount: toMoney(l.signedAmountPaise, cur, exp),
        })),
      };
    }

    const firstBalance = parsedCandidates[0]?.runningBalancePaise ?? null;
    const lastBalance =
      parsedCandidates[parsedCandidates.length - 1]?.runningBalancePaise ?? null;

    const batch = await this.prisma.$transaction(async (tx) => {
      const createdBatch = await tx.bankStatementImportBatch.create({
        data: {
          organizationId: organization.id,
          legalEntityId: legalEntity.id,
          financialAccountId: profile.id,
          fileName: dto.fileName.trim(),
          fileSha256,
          dateFormat: dto.dateFormat,
          columnMappingJson: JSON.stringify(mapping),
          rawCsvContent: dto.csvContent,
          importedCount: toImport.length,
          duplicateSkippedCount: duplicateRows.length,
          invalidSkippedCount: invalidRows.length,
          openingStatementBalancePaise: firstBalance,
          closingStatementBalancePaise: lastBalance,
          importedByUserId: actorUserId,
        },
      });

      if (toImport.length > 0) {
        await tx.bankStatementLine.createMany({
          data: toImport.map((c) => ({
            organizationId: organization.id,
            legalEntityId: legalEntity.id,
            importBatchId: createdBatch.id,
            financialAccountId: profile.id,
            rowNumber: c.rowNumber,
            txnDate: c.txnDate,
            description: c.description,
            referenceNumber: c.referenceNumber,
            debitPaise: c.debitPaise,
            creditPaise: c.creditPaise,
            signedAmountPaise: c.signedAmountPaise,
            runningBalancePaise: c.runningBalancePaise,
            dedupKey: c.dedupKey,
          })),
        });
      }
      return createdBatch;
    });

    await this.auditService.record({
      organizationId: organization.id,
      actorUserId,
      action: 'BANK_STATEMENT_IMPORTED',
      resourceType: 'BANK_STATEMENT_IMPORT_BATCH',
      resourceId: batch.id,
      metadata: {
        financialAccountId: profile.id,
        fileName: batch.fileName,
        importedCount: batch.importedCount,
        duplicateSkippedCount: batch.duplicateSkippedCount,
        invalidSkippedCount: batch.invalidSkippedCount,
      },
    });

    return {
      dryRun: false,
      batchId: batch.id,
      fileName: batch.fileName,
      importedCount: batch.importedCount,
      duplicateSkippedCount: batch.duplicateSkippedCount,
      invalidSkippedCount: batch.invalidSkippedCount,
      invalidRows,
    };
  }

  async getReconciliationWorkspace(
    organizationId: string,
    financialAccountId: string,
    legalEntityId?: string,
    fromStr?: string,
    toStr?: string,
  ) {
    const { organization, legalEntity } = await this.ensureDefaultProfiles(
      organizationId,
      legalEntityId,
    );
    const profile = await this.prisma.bankAccountProfile.findFirst({
      where: { id: financialAccountId, legalEntityId: legalEntity.id },
      include: { glAccount: { select: { id: true, code: true, name: true } } },
    });
    if (!profile) {
      throw new NotFoundException('Bank account profile not found.');
    }

    const fromDate = fromStr ? parseIsoDateStrict(fromStr) : undefined;
    const toDate = toStr ? parseIsoDateStrict(toStr) : undefined;
    const cur = organization.baseCurrency;
    const exp = organization.currencyExponent;

    const [stmtLines, journalLines, activeMatches, recentReconciliations] =
      await Promise.all([
        this.prisma.bankStatementLine.findMany({
          where: {
            financialAccountId: profile.id,
            ...(fromDate || toDate
              ? {
                  txnDate: {
                    ...(fromDate ? { gte: fromDate } : {}),
                    ...(toDate ? { lte: toDate } : {}),
                  },
                }
              : {}),
          },
          include: {
            matches: { where: { status: 'ACTIVE' } },
          },
          orderBy: [{ txnDate: 'asc' }, { rowNumber: 'asc' }],
          take: 300,
        }),
        this.prisma.journalLine.findMany({
          where: {
            accountId: profile.accountId,
            journalEntry: {
              legalEntityId: legalEntity.id,
              status: 'POSTED',
              ...(fromDate || toDate
                ? {
                    postingDate: {
                      ...(fromDate ? { gte: fromDate } : {}),
                      ...(toDate ? { lte: toDate } : {}),
                    },
                  }
                : {}),
            },
          },
          include: {
            journalEntry: {
              select: {
                id: true,
                voucherNumber: true,
                postingDate: true,
                description: true,
                referenceNumber: true,
                sourceType: true,
              },
            },
            reconciliationMatches: { where: { status: 'ACTIVE' } },
          },
          orderBy: [{ journalEntry: { postingDate: 'asc' } }, { lineOrder: 'asc' }],
          take: 300,
        }),
        this.prisma.reconciliationMatch.findMany({
          where: { financialAccountId: profile.id, status: 'ACTIVE' },
          include: {
            statementLine: { select: { id: true, txnDate: true, description: true, signedAmountPaise: true } },
            journalLine: {
              select: {
                id: true,
                debitPaise: true,
                creditPaise: true,
                journalEntry: { select: { id: true, voucherNumber: true, postingDate: true, description: true } },
              },
            },
          },
          orderBy: { matchedAt: 'desc' },
          take: 100,
        }),
        this.prisma.bankReconciliation.findMany({
          where: { financialAccountId: profile.id },
          orderBy: { statementEndDate: 'desc' },
          take: 12,
        }),
      ]);

    const balances = await this.getGlBalancesByAccountIds(
      legalEntity.id,
      [profile.accountId],
      toDate,
    );
    const glBalancePaise = balances.get(profile.accountId) ?? 0n;

    const mappedStmtLines = stmtLines.map((s) => {
      const matchedPaise = s.matches.reduce(
        (acc, m) => acc + m.matchedAmountPaise,
        0n,
      );
      const absTotal = s.signedAmountPaise < 0n ? -s.signedAmountPaise : s.signedAmountPaise;
      const remainingPaise = absTotal - matchedPaise;
      return {
        id: s.id,
        txnDate: formatDateIso(s.txnDate),
        description: s.description,
        referenceNumber: s.referenceNumber,
        direction: s.signedAmountPaise >= 0n ? 'INFLOW' : 'OUTFLOW',
        absAmountPaise: absTotal,
        remainingPaise,
        amount: toMoney(s.signedAmountPaise, cur, exp),
        matched: toMoney(matchedPaise, cur, exp),
        remaining: toMoney(remainingPaise, cur, exp),
        status:
          remainingPaise === 0n
            ? 'MATCHED'
            : matchedPaise > 0n
              ? 'PARTIAL'
              : 'UNMATCHED',
      };
    });

    const mappedJournalLines = journalLines.map((j) => {
      const matchedPaise = j.reconciliationMatches.reduce(
        (acc, m) => acc + m.matchedAmountPaise,
        0n,
      );
      const isInflow = j.debitPaise > 0n;
      const absTotal = isInflow ? j.debitPaise : j.creditPaise;
      const signed = isInflow ? absTotal : -absTotal;
      const remainingPaise = absTotal - matchedPaise;
      return {
        id: j.id,
        journalEntryId: j.journalEntry.id,
        voucherNumber: j.journalEntry.voucherNumber,
        postingDate: formatDateIso(j.journalEntry.postingDate),
        description: j.description || j.journalEntry.description,
        referenceNumber: j.journalEntry.referenceNumber,
        sourceType: j.journalEntry.sourceType,
        direction: isInflow ? 'INFLOW' : 'OUTFLOW',
        absAmountPaise: absTotal,
        remainingPaise,
        amount: toMoney(signed, cur, exp),
        matched: toMoney(matchedPaise, cur, exp),
        remaining: toMoney(remainingPaise, cur, exp),
        status:
          remainingPaise === 0n
            ? 'MATCHED'
            : matchedPaise > 0n
              ? 'PARTIAL'
              : 'UNMATCHED',
      };
    });

    // Deterministic human-confirmed suggestions (never auto-posted)
    const suggestions: Array<{
      statementLineId: string;
      journalLineId: string;
      suggestedAmount: ReturnType<typeof toMoney>;
      confidence: 'HIGH' | 'MEDIUM';
      reason: string;
    }> = [];

    const unmatchedStmt = mappedStmtLines.filter((s) => s.remainingPaise > 0n);
    const unmatchedJrnl = mappedJournalLines.filter((j) => j.remainingPaise > 0n);

    for (const s of unmatchedStmt) {
      const exactSameDir = unmatchedJrnl.filter(
        (j) => j.direction === s.direction && j.remainingPaise === s.remainingPaise,
      );
      if (exactSameDir.length === 0) continue;

      let best = exactSameDir[0];
      let reason = `Exact amount match (${s.amount.amountDecimal})`;
      let confidence: 'HIGH' | 'MEDIUM' = 'MEDIUM';

      const refHit = s.referenceNumber
        ? exactSameDir.find(
            (j) =>
              j.referenceNumber &&
              j.referenceNumber.toLowerCase() === s.referenceNumber?.toLowerCase(),
          )
        : undefined;
      if (refHit) {
        best = refHit;
        reason = `Exact amount (${s.amount.amountDecimal}) + reference "${s.referenceNumber}" match`;
        confidence = 'HIGH';
      } else {
        const sMs = parseIsoDateStrict(s.txnDate).getTime();
        const closeDateHit = exactSameDir.find((j) => {
          const diffDays = Math.abs(
            (sMs - parseIsoDateStrict(j.postingDate).getTime()) / 86400000,
          );
          return diffDays <= 3;
        });
        if (closeDateHit) {
          best = closeDateHit;
          reason = `Exact amount (${s.amount.amountDecimal}) within 3 days (${s.txnDate} vs ${best.postingDate})`;
          confidence = 'HIGH';
        }
      }

      suggestions.push({
        statementLineId: s.id,
        journalLineId: best.id,
        suggestedAmount: toMoney(s.remainingPaise, cur, exp),
        confidence,
        reason,
      });
    }

    return {
      account: {
        id: profile.id,
        name: profile.name,
        glAccountCode: profile.glAccount.code,
        glBalance: toMoney(glBalancePaise, cur, exp),
        lastReconciledDate: profile.lastReconciledDate
          ? formatDateIso(profile.lastReconciledDate)
          : null,
        lastReconciledBalance:
          profile.lastReconciledBalancePaise !== null
            ? toMoney(profile.lastReconciledBalancePaise, cur, exp)
            : null,
      },
      statementLines: mappedStmtLines.map(({ absAmountPaise: _a, remainingPaise: _r, ...rest }) => rest),
      journalLines: mappedJournalLines.map(({ absAmountPaise: _a, remainingPaise: _r, ...rest }) => rest),
      suggestions,
      activeMatches: activeMatches.map((m) => ({
        id: m.id,
        statementLineId: m.statementLineId,
        journalLineId: m.journalLineId,
        voucherNumber: m.journalLine.journalEntry.voucherNumber,
        statementDate: formatDateIso(m.statementLine.txnDate),
        statementDescription: m.statementLine.description,
        matchType: m.matchType,
        matchReason: m.matchReason,
        matchedAmount: toMoney(m.matchedAmountPaise, cur, exp),
        matchedAt: m.matchedAt.toISOString(),
      })),
      reconciliationHistory: recentReconciliations.map((r) => ({
        id: r.id,
        statementStartDate: formatDateIso(r.statementStartDate),
        statementEndDate: formatDateIso(r.statementEndDate),
        statementClosingBalance: toMoney(r.statementClosingBalancePaise, cur, exp),
        ledgerClosingBalance: toMoney(r.ledgerClosingBalancePaise, cur, exp),
        difference: toMoney(r.differencePaise, cur, exp),
        status: r.status,
        finalizedAt: r.finalizedAt?.toISOString() ?? null,
      })),
    };
  }

  async createReconciliationMatch(
    organizationId: string,
    actorUserId: string,
    dto: CreateReconciliationMatchDto,
  ) {
    const { organization, legalEntity } = await this.ensureDefaultProfiles(
      organizationId,
      dto.legalEntityId,
    );

    const created = await this.prisma.$transaction(async (tx) => {
      const profile = await tx.bankAccountProfile.findFirst({
        where: { id: dto.financialAccountId, legalEntityId: legalEntity.id },
      });
      if (!profile) {
        throw new NotFoundException('Bank account profile not found.');
      }

      const stmtIds = Array.from(new Set(dto.pairs.map((p) => p.statementLineId)));
      const jrnlIds = Array.from(new Set(dto.pairs.map((p) => p.journalLineId)));

      // Row locks prevent concurrent double-matching races
      await tx.$queryRaw`
        SELECT id FROM "BankStatementLine" WHERE id = ANY(${stmtIds}) FOR UPDATE
      `;
      await tx.$queryRaw`
        SELECT id FROM "JournalLine" WHERE id = ANY(${jrnlIds}) FOR UPDATE
      `;

      const [stmtRows, jrnlRows] = await Promise.all([
        tx.bankStatementLine.findMany({
          where: { id: { in: stmtIds }, financialAccountId: profile.id },
          include: { matches: { where: { status: 'ACTIVE' } } },
        }),
        tx.journalLine.findMany({
          where: {
            id: { in: jrnlIds },
            accountId: profile.accountId,
            journalEntry: { legalEntityId: legalEntity.id, status: 'POSTED' },
          },
          include: { reconciliationMatches: { where: { status: 'ACTIVE' } } },
        }),
      ]);

      if (stmtRows.length !== stmtIds.length || jrnlRows.length !== jrnlIds.length) {
        throw new BadRequestException(
          'One or more statement or journal lines do not belong to this bank account.',
        );
      }

      const stmtRemaining = new Map<string, { remaining: bigint; isInflow: boolean }>();
      for (const s of stmtRows) {
        const matched = s.matches.reduce((acc, m) => acc + m.matchedAmountPaise, 0n);
        const absAmt = s.signedAmountPaise < 0n ? -s.signedAmountPaise : s.signedAmountPaise;
        stmtRemaining.set(s.id, {
          remaining: absAmt - matched,
          isInflow: s.signedAmountPaise >= 0n,
        });
      }

      const jrnlRemaining = new Map<string, { remaining: bigint; isInflow: boolean }>();
      for (const j of jrnlRows) {
        const matched = j.reconciliationMatches.reduce(
          (acc, m) => acc + m.matchedAmountPaise,
          0n,
        );
        const isInflow = j.debitPaise > 0n;
        const absAmt = isInflow ? j.debitPaise : j.creditPaise;
        jrnlRemaining.set(j.id, {
          remaining: absAmt - matched,
          isInflow,
        });
      }

      let inferType: 'EXACT' | 'PARTIAL' | 'ONE_TO_MANY' | 'MANY_TO_ONE' = 'EXACT';
      if (stmtIds.length === 1 && jrnlIds.length > 1) inferType = 'ONE_TO_MANY';
      else if (stmtIds.length > 1 && jrnlIds.length === 1) inferType = 'MANY_TO_ONE';

      const createdRows: Array<{ id: string; statementLineId: string; journalLineId: string; matchedAmountPaise: bigint; matchType: string }> = [];

      for (const pair of dto.pairs) {
        const amt = MoneyHelper.parseMinorUnitsInput(pair.matchedAmountPaiseStr);
        if (amt <= 0n) {
          throw new BadRequestException('Matched amount must be positive.');
        }
        const sState = stmtRemaining.get(pair.statementLineId)!;
        const jState = jrnlRemaining.get(pair.journalLineId)!;
        if (sState.isInflow !== jState.isInflow) {
          throw new BadRequestException(
            'Cannot match statement inflow (credit) with ledger outflow (credit) or vice-versa.',
          );
        }
        if (amt > sState.remaining) {
          throw new ConflictException(
            `Match amount exceeds remaining unmatched amount on statement line ${pair.statementLineId}.`,
          );
        }
        if (amt > jState.remaining) {
          throw new ConflictException(
            `Match amount exceeds remaining unmatched amount on journal line ${pair.journalLineId}.`,
          );
        }
        sState.remaining -= amt;
        jState.remaining -= amt;
        if (
          inferType === 'EXACT' &&
          (sState.remaining > 0n || jState.remaining > 0n)
        ) {
          inferType = 'PARTIAL';
        }
      }

      for (const pair of dto.pairs) {
        const amt = MoneyHelper.parseMinorUnitsInput(pair.matchedAmountPaiseStr);
        const rec = await tx.reconciliationMatch.create({
          data: {
            organizationId: organization.id,
            legalEntityId: legalEntity.id,
            financialAccountId: profile.id,
            reconciliationId: dto.reconciliationId ?? null,
            statementLineId: pair.statementLineId,
            journalLineId: pair.journalLineId,
            matchedAmountPaise: amt,
            matchType: inferType,
            matchReason: dto.matchReason?.trim() || 'User-confirmed match',
            status: 'ACTIVE',
            matchedByUserId: actorUserId,
          },
        });
        createdRows.push(rec);
      }

      return createdRows;
    });

    await this.auditService.record({
      organizationId: organization.id,
      actorUserId,
      action: 'BANK_RECON_MATCH_CREATED',
      resourceType: 'RECONCILIATION_MATCH',
      resourceId: created[0]?.id,
      metadata: {
        matchCount: created.length,
        matchType: created[0]?.matchType,
      },
    });

    return {
      matchCount: created.length,
      matches: created.map((m) => ({
        id: m.id,
        statementLineId: m.statementLineId,
        journalLineId: m.journalLineId,
        matchType: m.matchType,
        matchedAmount: toMoney(
          m.matchedAmountPaise,
          organization.baseCurrency,
          organization.currencyExponent,
        ),
      })),
    };
  }

  async unmatchReconciliation(
    organizationId: string,
    actorUserId: string,
    matchId: string,
    dto: UnmatchReconciliationDto,
  ) {
    const existing = await this.prisma.reconciliationMatch.findFirst({
      where: { id: matchId, organizationId },
    });
    if (!existing) {
      throw new NotFoundException('Reconciliation match not found.');
    }
    if (existing.status !== 'ACTIVE') {
      throw new ConflictException('Match has already been unmatched.');
    }

    const updated = await this.prisma.reconciliationMatch.update({
      where: { id: existing.id },
      data: {
        status: 'UNMATCHED',
        unmatchedByUserId: actorUserId,
        unmatchedAt: new Date(),
        unmatchReason: dto.reason.trim(),
      },
    });

    await this.auditService.record({
      organizationId,
      actorUserId,
      action: 'BANK_RECON_UNMATCHED',
      resourceType: 'RECONCILIATION_MATCH',
      resourceId: existing.id,
      reason: dto.reason.trim(),
    });

    const org = await this.prisma.organization.findUniqueOrThrow({
      where: { id: updated.organizationId },
    });
    return {
      id: updated.id,
      status: updated.status,
      statementLineId: updated.statementLineId,
      journalLineId: updated.journalLineId,
      unmatchedAt: updated.unmatchedAt?.toISOString() ?? null,
      unmatchReason: updated.unmatchReason,
      matchedAmount: toMoney(
        updated.matchedAmountPaise,
        org.baseCurrency,
        org.currencyExponent,
      ),
    };
  }

  async finalizeReconciliation(
    organizationId: string,
    actorUserId: string,
    dto: FinalizeReconciliationDto,
  ) {
    const { organization, legalEntity } = await this.ensureDefaultProfiles(
      organizationId,
      dto.legalEntityId,
    );
    const start = parseIsoDateStrict(dto.statementStartDate);
    const end = parseIsoDateStrict(dto.statementEndDate);
    if (end < start) {
      throw new BadRequestException('statementEndDate cannot precede statementStartDate.');
    }

    const stmtClose = MoneyHelper.parseMinorUnitsInput(
      dto.statementClosingBalancePaiseStr,
    );

    const profile = await this.prisma.bankAccountProfile.findFirst({
      where: { id: dto.financialAccountId, legalEntityId: legalEntity.id },
    });
    if (!profile) {
      throw new NotFoundException('Bank account profile not found.');
    }

    const balances = await this.getGlBalancesByAccountIds(
      legalEntity.id,
      [profile.accountId],
      end,
    );
    const ledgerClose = balances.get(profile.accountId) ?? 0n;
    const difference = stmtClose - ledgerClose;

    const recon = await this.prisma.$transaction(async (tx) => {
      const created = await tx.bankReconciliation.create({
        data: {
          organizationId: organization.id,
          legalEntityId: legalEntity.id,
          financialAccountId: profile.id,
          statementStartDate: start,
          statementEndDate: end,
          statementClosingBalancePaise: stmtClose,
          ledgerClosingBalancePaise: ledgerClose,
          differencePaise: difference,
          status: 'FINALIZED',
          finalizedByUserId: actorUserId,
          finalizedAt: new Date(),
          createdByUserId: actorUserId,
        },
      });

      if (!profile.lastReconciledDate || end >= profile.lastReconciledDate) {
        await tx.bankAccountProfile.update({
          where: { id: profile.id },
          data: {
            lastReconciledDate: end,
            lastReconciledBalancePaise: stmtClose,
          },
        });
      }
      return created;
    });

    await this.auditService.record({
      organizationId: organization.id,
      actorUserId,
      action: 'BANK_RECONCILIATION_FINALIZED',
      resourceType: 'BANK_RECONCILIATION',
      resourceId: recon.id,
      metadata: {
        financialAccountId: profile.id,
        statementEndDate: dto.statementEndDate,
        statementClosingPaiseStr: stmtClose.toString(),
        ledgerClosingPaiseStr: ledgerClose.toString(),
        differencePaiseStr: difference.toString(),
      },
    });

    const cur = organization.baseCurrency;
    const exp = organization.currencyExponent;
    return {
      id: recon.id,
      status: recon.status,
      statementStartDate: formatDateIso(recon.statementStartDate),
      statementEndDate: formatDateIso(recon.statementEndDate),
      statementClosingBalance: toMoney(recon.statementClosingBalancePaise, cur, exp),
      ledgerClosingBalance: toMoney(recon.ledgerClosingBalancePaise, cur, exp),
      difference: toMoney(recon.differencePaise, cur, exp),
      isBalanced: difference === 0n,
    };
  }
}
