import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  Account,
  CashFlowCategory,
  LegalEntity,
  Organization,
  Prisma,
} from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { OwnerAuditService } from '../audit/owner-audit.service';
import {
  CreateAccountDto,
  CreateTaxCodeDto,
  UpdateAccountDto,
  UpdateAccountingSettingsDto,
} from './accounting.dto';
import {
  ACCOUNT_GROUP_TEMPLATES,
  DEFAULT_TAX_CODES,
  DOC_PREFIX_DEFAULTS,
  formatDateIso,
  GYM_COA_TEMPLATES,
  POSTING_RULE_TEMPLATES,
} from './accounting.types';

export interface ResolvedEntityContext {
  organization: Organization;
  legalEntity: LegalEntity;
}

@Injectable()
export class AccountingSetupService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: OwnerAuditService,
  ) {}

  async resolveEntity(
    organizationId: string,
    legalEntityId?: string,
  ): Promise<ResolvedEntityContext> {
    const organization = await this.prisma.organization.findUnique({
      where: { id: organizationId },
    });
    if (!organization) {
      throw new NotFoundException('Organization not found.');
    }

    const legalEntity = legalEntityId
      ? await this.prisma.legalEntity.findFirst({
          where: { id: legalEntityId, organizationId },
        })
      : await this.prisma.legalEntity.findFirst({
          where: { organizationId, isDefault: true },
          orderBy: { createdAt: 'asc' },
        }) ??
        (await this.prisma.legalEntity.findFirst({
          where: { organizationId },
          orderBy: { createdAt: 'asc' },
        }));

    if (!legalEntity) {
      throw new NotFoundException(
        'Legal entity not found inside this organization.',
      );
    }
    return { organization, legalEntity };
  }

  private buildFiscalYearBounds(
    startMonth: number,
    referenceDate: Date = new Date(),
  ): {
    code: string;
    name: string;
    startDate: Date;
    endDate: Date;
    periods: Array<{ periodNumber: number; code: string; name: string; startDate: Date; endDate: Date }>;
  } {
    const refYear = referenceDate.getUTCFullYear();
    const refMonth = referenceDate.getUTCMonth() + 1;
    const fyStartYear = refMonth >= startMonth ? refYear : refYear - 1;
    const fyEndYear = startMonth === 1 ? fyStartYear : fyStartYear + 1;
    const shortStart = String(fyStartYear).slice(2);
    const shortEnd = String(fyEndYear).slice(2);
    const code = startMonth === 1 ? `FY${fyStartYear}` : `FY${shortStart}${shortEnd}`;
    const name = startMonth === 1 ? `FY ${fyStartYear}` : `FY ${fyStartYear}-${shortEnd}`;

    const startDate = new Date(Date.UTC(fyStartYear, startMonth - 1, 1));
    const endDate = new Date(Date.UTC(fyStartYear, startMonth + 11, 0));

    const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const periods: Array<{
      periodNumber: number;
      code: string;
      name: string;
      startDate: Date;
      endDate: Date;
    }> = [];

    for (let i = 0; i < 12; i++) {
      const pStart = new Date(Date.UTC(fyStartYear, startMonth - 1 + i, 1));
      const pEnd = new Date(Date.UTC(fyStartYear, startMonth + i, 0));
      const pNum = i + 1;
      const mLabel = monthNames[pStart.getUTCMonth()];
      periods.push({
        periodNumber: pNum,
        code: `${code}-P${String(pNum).padStart(2, '0')}`,
        name: `${mLabel} ${pStart.getUTCFullYear()}`,
        startDate: pStart,
        endDate: pEnd,
      });
    }
    return { code, name, startDate, endDate, periods };
  }

  async initializeEntityAccounting(
    organizationId: string,
    actorUserId: string,
    legalEntityId?: string,
    referenceDate?: Date,
  ) {
    const { organization, legalEntity } = await this.resolveEntity(
      organizationId,
      legalEntityId,
    );

    const result = await this.prisma.$transaction(async (tx) => {
      // 1. Account Groups (top-level first, then sub-groups)
      const groupMap = new Map<string, string>();
      for (const grp of ACCOUNT_GROUP_TEMPLATES.filter((g) => !g.parentCode)) {
        const upserted = await tx.accountGroup.upsert({
          where: {
            legalEntityId_code: { legalEntityId: legalEntity.id, code: grp.code },
          },
          update: {},
          create: {
            organizationId: organization.id,
            legalEntityId: legalEntity.id,
            code: grp.code,
            name: grp.name,
            accountType: grp.accountType,
            normalBalance: grp.normalBalance,
            displayOrder: grp.displayOrder,
            isSystem: true,
          },
        });
        groupMap.set(grp.code, upserted.id);
      }

      for (const grp of ACCOUNT_GROUP_TEMPLATES.filter((g) => g.parentCode)) {
        const upserted = await tx.accountGroup.upsert({
          where: {
            legalEntityId_code: { legalEntityId: legalEntity.id, code: grp.code },
          },
          update: {},
          create: {
            organizationId: organization.id,
            legalEntityId: legalEntity.id,
            code: grp.code,
            name: grp.name,
            accountType: grp.accountType,
            normalBalance: grp.normalBalance,
            parentId: grp.parentCode ? groupMap.get(grp.parentCode) ?? null : null,
            displayOrder: grp.displayOrder,
            isSystem: true,
          },
        });
        groupMap.set(grp.code, upserted.id);
      }

      // 2. Canonical 46 Gym Accounts
      const accountByCode = new Map<string, Account>();
      for (const acct of GYM_COA_TEMPLATES) {
        const groupId = groupMap.get(acct.groupCode);
        if (!groupId) {
          throw new Error(`Missing account group ${acct.groupCode} during COA seed.`);
        }
        const upserted = await tx.account.upsert({
          where: {
            legalEntityId_code: { legalEntityId: legalEntity.id, code: acct.code },
          },
          update: {},
          create: {
            organizationId: organization.id,
            legalEntityId: legalEntity.id,
            groupId,
            code: acct.code,
            name: acct.name,
            description: acct.description,
            accountType: acct.accountType,
            subType: acct.subType,
            normalBalance: acct.normalBalance,
            cashFlowCategory: acct.cashFlowCategory,
            isGroup: false,
            isSystem: acct.isSystem,
            isActive: true,
            isCashAccount: acct.isCashAccount ?? false,
            isBankAccount: acct.isBankAccount ?? false,
            isContra: acct.isContra ?? false,
            allowManualPosting: acct.allowManualPosting ?? true,
            currency: organization.baseCurrency,
            displayOrder: acct.displayOrder,
          },
        });
        accountByCode.set(acct.code, upserted);
      }

      // 3. Default Fiscal Year & 12 Periods (if none exist or missing current code)
      const bounds = this.buildFiscalYearBounds(
        organization.fiscalYearStartMonth,
        referenceDate ?? new Date(),
      );
      const fiscalYear = await tx.fiscalYear.upsert({
        where: {
          legalEntityId_code: { legalEntityId: legalEntity.id, code: bounds.code },
        },
        update: {},
        create: {
          organizationId: organization.id,
          legalEntityId: legalEntity.id,
          code: bounds.code,
          name: bounds.name,
          startDate: bounds.startDate,
          endDate: bounds.endDate,
        },
      });

      for (const p of bounds.periods) {
        await tx.fiscalPeriod.upsert({
          where: {
            legalEntityId_code: { legalEntityId: legalEntity.id, code: p.code },
          },
          update: {},
          create: {
            organizationId: organization.id,
            legalEntityId: legalEntity.id,
            fiscalYearId: fiscalYear.id,
            periodNumber: p.periodNumber,
            code: p.code,
            name: p.name,
            startDate: p.startDate,
            endDate: p.endDate,
            status: 'OPEN',
          },
        });
      }

      // 4. Document Sequences per docType inside FiscalYear
      for (const [docType, prefixBase] of Object.entries(DOC_PREFIX_DEFAULTS)) {
        const docTypeEnum = docType as keyof typeof DOC_PREFIX_DEFAULTS;
        await tx.documentSequence.upsert({
          where: {
            legalEntityId_fiscalYearId_docType: {
              legalEntityId: legalEntity.id,
              fiscalYearId: fiscalYear.id,
              docType: docTypeEnum,
            },
          },
          update: {},
          create: {
            organizationId: organization.id,
            legalEntityId: legalEntity.id,
            fiscalYearId: fiscalYear.id,
            docType: docTypeEnum,
            prefix: `${prefixBase}-${bounds.code}`,
            lastNumber: 0,
            padding: 6,
          },
        });
      }

      // 5. Tax Codes
      for (const tc of DEFAULT_TAX_CODES) {
        await tx.taxCode.upsert({
          where: {
            legalEntityId_code: { legalEntityId: legalEntity.id, code: tc.code },
          },
          update: {},
          create: {
            organizationId: organization.id,
            legalEntityId: legalEntity.id,
            code: tc.code,
            name: tc.name,
            taxMode: tc.taxMode,
            rateBps: tc.rateBps,
            isIntraStateSplit: tc.isIntraStateSplit,
            cgstRateBps: tc.cgstRateBps,
            sgstRateBps: tc.sgstRateBps,
            igstRateBps: tc.igstRateBps,
            outputCgstAccountId: accountByCode.get('2210')?.id ?? null,
            outputSgstAccountId: accountByCode.get('2220')?.id ?? null,
            outputIgstAccountId: accountByCode.get('2230')?.id ?? null,
            inputCgstAccountId: accountByCode.get('1320')?.id ?? null,
            inputSgstAccountId: accountByCode.get('1330')?.id ?? null,
            inputIgstAccountId: accountByCode.get('1340')?.id ?? null,
          },
        });
      }

      // 6. Cost Centers mapped cleanly from Branches
      const entityBranches = await tx.branch.findMany({
        where: { legalEntityId: legalEntity.id },
      });
      await tx.costCenter.upsert({
        where: { legalEntityId_code: { legalEntityId: legalEntity.id, code: 'CC-CORP' } },
        update: {},
        create: {
          organizationId: organization.id,
          legalEntityId: legalEntity.id,
          code: 'CC-CORP',
          name: 'Corporate Shared Overhead',
        },
      });
      for (const branch of entityBranches) {
        await tx.costCenter.upsert({
          where: {
            legalEntityId_code: {
              legalEntityId: legalEntity.id,
              code: `CC-${branch.code}`,
            },
          },
          update: {},
          create: {
            organizationId: organization.id,
            legalEntityId: legalEntity.id,
            branchId: branch.id,
            code: `CC-${branch.code}`,
            name: branch.name,
          },
        });
      }

      // 7. Accounting Settings
      await tx.accountingSettings.upsert({
        where: { legalEntityId: legalEntity.id },
        update: {},
        create: {
          organizationId: organization.id,
          legalEntityId: legalEntity.id,
          requireJournalApproval: true,
          preventSelfApproval: true,
          allowSoftCloseOverride: false,
          defaultRetainedEarningsAccountId: accountByCode.get('3100')?.id ?? null,
          defaultOpeningOffsetAccountId: accountByCode.get('3900')?.id ?? null,
          defaultRoundingAccountId: accountByCode.get('6990')?.id ?? null,
        },
      });

      // 8. 20 Future Automation Posting Rules (Phases 3-7 contracts)
      for (const rule of POSTING_RULE_TEMPLATES) {
        await tx.postingRule.upsert({
          where: {
            legalEntityId_ruleCode: {
              legalEntityId: legalEntity.id,
              ruleCode: rule.ruleCode,
            },
          },
          update: {},
          create: {
            organizationId: organization.id,
            legalEntityId: legalEntity.id,
            ruleCode: rule.ruleCode,
            name: rule.name,
            description: rule.description,
            modulePhase: rule.modulePhase,
            triggerEvent: rule.triggerEvent,
            debitAccountCode: rule.debitAccountCode,
            creditAccountCode: rule.creditAccountCode,
            taxAccountCodesJson: rule.taxAccountCodes
              ? JSON.stringify(rule.taxAccountCodes)
              : null,
            isSystem: true,
          },
        });
      }

      const accountsCount = await tx.account.count({
        where: { legalEntityId: legalEntity.id },
      });
      const rulesCount = await tx.postingRule.count({
        where: { legalEntityId: legalEntity.id },
      });

      return {
        legalEntityId: legalEntity.id,
        fiscalYear: {
          id: fiscalYear.id,
          code: fiscalYear.code,
          name: fiscalYear.name,
          startDate: formatDateIso(fiscalYear.startDate),
          endDate: formatDateIso(fiscalYear.endDate),
        },
        accountsSeeded: accountsCount,
        postingRulesSeeded: rulesCount,
      };
    });

    await this.auditService.record({
      organizationId: organization.id,
      actorUserId,
      action: 'ACCOUNTING_INITIALIZED',
      resourceType: 'LEGAL_ENTITY',
      resourceId: legalEntity.id,
      metadata: result,
    });

    return result;
  }

  async listAccounts(
    organizationId: string,
    legalEntityId?: string,
    filters?: { type?: string; search?: string; includeInactive?: boolean },
  ) {
    const { organization, legalEntity } = await this.resolveEntity(
      organizationId,
      legalEntityId,
    );
    const where: Prisma.AccountWhereInput = {
      organizationId: organization.id,
      legalEntityId: legalEntity.id,
    };
    if (!filters?.includeInactive) {
      where.isActive = true;
    }
    if (filters?.type && filters.type !== 'ALL') {
      where.accountType = filters.type as Prisma.EnumAccountTypeFilter;
    }
    if (filters?.search?.trim()) {
      const q = filters.search.trim();
      where.OR = [
        { code: { contains: q, mode: 'insensitive' } },
        { name: { contains: q, mode: 'insensitive' } },
      ];
    }

    const [groups, accounts, aggLines] = await Promise.all([
      this.prisma.accountGroup.findMany({
        where: { legalEntityId: legalEntity.id },
        orderBy: [{ displayOrder: 'asc' }, { code: 'asc' }],
      }),
      this.prisma.account.findMany({
        where,
        orderBy: [{ displayOrder: 'asc' }, { code: 'asc' }],
      }),
      this.prisma.$queryRaw<
        Array<{ accountId: string; debitSum: bigint; creditSum: bigint }>
      >`
        SELECT jl."accountId",
               COALESCE(SUM(jl."debitPaise"), 0)::bigint AS "debitSum",
               COALESCE(SUM(jl."creditPaise"), 0)::bigint AS "creditSum"
        FROM "JournalLine" jl
        JOIN "JournalEntry" je ON je.id = jl."journalEntryId"
        WHERE je."legalEntityId" = ${legalEntity.id}
          AND je.status = 'POSTED'
        GROUP BY jl."accountId"
      `,
    ]);

    const sumsByAccount = new Map(aggLines.map((r) => [r.accountId, r]));

    return {
      organizationId: organization.id,
      legalEntityId: legalEntity.id,
      currency: organization.baseCurrency,
      groups,
      accounts: accounts.map((a) => {
        const s = sumsByAccount.get(a.id);
        const debit = s ? BigInt(s.debitSum) : 0n;
        const credit = s ? BigInt(s.creditSum) : 0n;
        const net = a.normalBalance === 'DEBIT' ? debit - credit : credit - debit;
        return {
          ...a,
          debitPaiseStr: debit.toString(),
          creditPaiseStr: credit.toString(),
          balancePaiseStr: net.toString(),
          balance: {
            amountPaiseStr: net.toString(),
            amountDecimal: this.formatDecimal(net, organization.currencyExponent),
            currency: organization.baseCurrency,
            currencyExponent: organization.currencyExponent,
          },
        };
      }),
    };
  }

  private formatDecimal(paise: bigint, exp = 2): string {
    const neg = paise < 0n;
    const abs = neg ? -paise : paise;
    const factor = 10n ** BigInt(exp);
    const whole = abs / factor;
    const frac = (abs % factor).toString().padStart(exp, '0');
    return `${neg ? '-' : ''}${whole}.${frac}`;
  }

  async createAccount(
    organizationId: string,
    actorUserId: string,
    dto: CreateAccountDto,
  ) {
    const { organization, legalEntity } = await this.resolveEntity(
      organizationId,
      dto.legalEntityId,
    );

    const code = dto.code.trim().toUpperCase();
    const existing = await this.prisma.account.findUnique({
      where: { legalEntityId_code: { legalEntityId: legalEntity.id, code } },
    });
    if (existing) {
      throw new ConflictException(`Account code ${code} already exists in this entity.`);
    }

    let parentAccount: Account | null = null;
    if (dto.parentAccountId) {
      parentAccount = await this.prisma.account.findFirst({
        where: { id: dto.parentAccountId, legalEntityId: legalEntity.id },
      });
      if (!parentAccount) {
        throw new BadRequestException('Parent account not found in this legal entity.');
      }
      if (parentAccount.accountType !== dto.accountType) {
        throw new BadRequestException(
          `Sub-account type (${dto.accountType}) must match parent account type (${parentAccount.accountType}).`,
        );
      }
    }

    let groupId = dto.groupId ?? parentAccount?.groupId;
    if (!groupId) {
      const matchingGroup = await this.prisma.accountGroup.findFirst({
        where: { legalEntityId: legalEntity.id, accountType: dto.accountType },
        orderBy: { displayOrder: 'asc' },
      });
      if (!matchingGroup) {
        throw new BadRequestException(
          `No AccountGroup found for type ${dto.accountType}. Run Initialize Accounting first.`,
        );
      }
      groupId = matchingGroup.id;
    } else {
      const grp = await this.prisma.accountGroup.findFirst({
        where: { id: groupId, legalEntityId: legalEntity.id },
      });
      if (!grp || grp.accountType !== dto.accountType) {
        throw new BadRequestException('Invalid AccountGroup for the selected account type.');
      }
    }

    const normalBalance =
      dto.isContra
        ? dto.accountType === 'ASSET' || dto.accountType === 'COGS' || dto.accountType === 'EXPENSE'
          ? 'CREDIT'
          : 'DEBIT'
        : dto.accountType === 'ASSET' || dto.accountType === 'COGS' || dto.accountType === 'EXPENSE'
          ? 'DEBIT'
          : 'CREDIT';

    const defaultCf: CashFlowCategory =
      dto.isCashAccount || dto.isBankAccount
        ? 'NONE'
        : dto.accountType === 'EQUITY'
          ? 'FINANCING'
          : 'OPERATING';

    const created = await this.prisma.account.create({
      data: {
        organizationId: organization.id,
        legalEntityId: legalEntity.id,
        groupId,
        parentAccountId: parentAccount?.id ?? null,
        code,
        name: dto.name.trim(),
        description: dto.description?.trim() ?? null,
        accountType: dto.accountType,
        subType: dto.subType?.trim() || 'CUSTOM',
        normalBalance,
        cashFlowCategory: dto.cashFlowCategory ?? defaultCf,
        isGroup: dto.isGroup ?? false,
        isSystem: false,
        isActive: true,
        isCashAccount: dto.isCashAccount ?? false,
        isBankAccount: dto.isBankAccount ?? false,
        isContra: dto.isContra ?? false,
        allowManualPosting: dto.isGroup ? false : (dto.allowManualPosting ?? true),
        currency: organization.baseCurrency,
        displayOrder: Number.parseInt(code, 10) || 9000,
      },
    });

    await this.auditService.record({
      organizationId: organization.id,
      actorUserId,
      action: 'ACCOUNT_CREATED',
      resourceType: 'ACCOUNT',
      resourceId: created.id,
      metadata: { code: created.code, name: created.name, legalEntityId: legalEntity.id },
    });

    return created;
  }

  async updateAccount(
    organizationId: string,
    actorUserId: string,
    accountId: string,
    dto: UpdateAccountDto,
  ) {
    const account = await this.prisma.account.findFirst({
      where: { id: accountId, organizationId },
    });
    if (!account) {
      throw new NotFoundException('Account not found inside this organization.');
    }

    if (account.isSystem && dto.isActive === false) {
      throw new ForbiddenException(
        `System account ${account.code} (${account.name}) cannot be deactivated.`,
      );
    }

    if (dto.parentAccountId !== undefined) {
      if (dto.parentAccountId === account.id) {
        throw new BadRequestException('An account cannot be its own parent.');
      }
      if (dto.parentAccountId) {
        let cursorId: string | null = dto.parentAccountId;
        const visited = new Set<string>([account.id]);
        while (cursorId) {
          if (visited.has(cursorId)) {
            throw new BadRequestException('Circular account parent hierarchy is prohibited.');
          }
          visited.add(cursorId);
          const parentRow = await this.prisma.account.findFirst({
            where: { id: cursorId, legalEntityId: account.legalEntityId },
          });
          if (!parentRow) {
            throw new BadRequestException('Target parent account not found in this legal entity.');
          }
          if (parentRow.accountType !== account.accountType) {
            throw new BadRequestException('Parent account must share the same account type.');
          }
          cursorId = parentRow.parentAccountId;
        }
      }
    }

    const updated = await this.prisma.account.update({
      where: { id: account.id },
      data: {
        ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
        ...(dto.description !== undefined ? { description: dto.description?.trim() ?? null } : {}),
        ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
        ...(dto.allowManualPosting !== undefined && !account.isGroup
          ? { allowManualPosting: dto.allowManualPosting }
          : {}),
        ...(dto.cashFlowCategory !== undefined
          ? { cashFlowCategory: dto.cashFlowCategory }
          : {}),
        ...(dto.parentAccountId !== undefined
          ? { parentAccountId: dto.parentAccountId }
          : {}),
      },
    });

    await this.auditService.record({
      organizationId,
      actorUserId,
      action: 'ACCOUNT_UPDATED',
      resourceType: 'ACCOUNT',
      resourceId: account.id,
      metadata: {
        code: account.code,
        changes: Object.keys(dto),
      },
    });

    return updated;
  }

  async deleteAccountSafely(
    organizationId: string,
    actorUserId: string,
    accountId: string,
  ) {
    const account = await this.prisma.account.findFirst({
      where: { id: accountId, organizationId },
    });
    if (!account) {
      throw new NotFoundException('Account not found inside this organization.');
    }
    if (account.isSystem) {
      throw new ForbiddenException('System accounts cannot be deleted.');
    }
    const lineCount = await this.prisma.journalLine.count({
      where: { accountId: account.id },
    });
    if (lineCount > 0) {
      throw new ConflictException(
        'Accounts with historical journal lines cannot be deleted; deactivate instead.',
      );
    }
    await this.prisma.account.delete({ where: { id: account.id } });
    await this.auditService.record({
      organizationId,
      actorUserId,
      action: 'ACCOUNT_DELETED',
      resourceType: 'ACCOUNT',
      resourceId: account.id,
      metadata: { code: account.code },
    });
    return { deleted: true, accountId: account.id };
  }

  async ensurePostingRulesSeededTx(
    tx: Prisma.TransactionClient,
    organizationId: string,
    legalEntityId: string,
  ) {
    for (const rule of POSTING_RULE_TEMPLATES) {
      await tx.postingRule.upsert({
        where: {
          legalEntityId_ruleCode: {
            legalEntityId,
            ruleCode: rule.ruleCode,
          },
        },
        update: {},
        create: {
          organizationId,
          legalEntityId,
          ruleCode: rule.ruleCode,
          name: rule.name,
          description: rule.description,
          modulePhase: rule.modulePhase,
          triggerEvent: rule.triggerEvent,
          debitAccountCode: rule.debitAccountCode,
          creditAccountCode: rule.creditAccountCode,
          taxAccountCodesJson: rule.taxAccountCodes
            ? JSON.stringify(rule.taxAccountCodes)
            : null,
          isSystem: true,
        },
      });
    }
  }

  async resolvePostingAccountCodeTx(
    tx: Prisma.TransactionClient,
    organizationId: string,
    legalEntityId: string,
    ruleCode: string,
    side: 'DEBIT' | 'CREDIT',
    fallbackCode: string,
  ): Promise<string> {
    let rule = await tx.postingRule.findUnique({
      where: {
        legalEntityId_ruleCode: { legalEntityId, ruleCode },
      },
    });
    if (!rule) {
      await this.ensurePostingRulesSeededTx(tx, organizationId, legalEntityId);
      rule = await tx.postingRule.findUnique({
        where: {
          legalEntityId_ruleCode: { legalEntityId, ruleCode },
        },
      });
    }
    const candidate =
      side === 'DEBIT'
        ? rule?.debitAccountCode ?? fallbackCode
        : rule?.creditAccountCode ?? fallbackCode;
    const acct = await tx.account.findFirst({
      where: {
        legalEntityId,
        code: candidate,
        isActive: true,
        isGroup: false,
      },
    });
    return acct ? acct.code : fallbackCode;
  }

  async getSettingsAndMetadata(organizationId: string, legalEntityId?: string) {
    const { legalEntity, organization } = await this.resolveEntity(
      organizationId,
      legalEntityId,
    );
    const existingRulesCount = await this.prisma.postingRule.count({
      where: { legalEntityId: legalEntity.id },
    });
    if (existingRulesCount < POSTING_RULE_TEMPLATES.length) {
      await this.prisma.$transaction((tx) =>
        this.ensurePostingRulesSeededTx(tx, organization.id, legalEntity.id),
      );
    }
    const [settings, taxCodes, costCenters, postingRules] = await Promise.all([
      this.prisma.accountingSettings.findUnique({
        where: { legalEntityId: legalEntity.id },
      }),
      this.prisma.taxCode.findMany({
        where: { legalEntityId: legalEntity.id },
        orderBy: { code: 'asc' },
      }),
      this.prisma.costCenter.findMany({
        where: { legalEntityId: legalEntity.id },
        orderBy: { code: 'asc' },
      }),
      this.prisma.postingRule.findMany({
        where: { legalEntityId: legalEntity.id },
        orderBy: [{ modulePhase: 'asc' }, { ruleCode: 'asc' }],
      }),
    ]);

    return {
      organizationId: organization.id,
      legalEntityId: legalEntity.id,
      currency: organization.baseCurrency,
      currencyExponent: organization.currencyExponent,
      settings,
      taxCodes,
      costCenters,
      postingRules,
    };
  }

  async updateSettings(
    organizationId: string,
    actorUserId: string,
    dto: UpdateAccountingSettingsDto,
  ) {
    const { legalEntity } = await this.resolveEntity(
      organizationId,
      dto.legalEntityId,
    );
    const updated = await this.prisma.accountingSettings.update({
      where: { legalEntityId: legalEntity.id },
      data: {
        ...(dto.requireJournalApproval !== undefined
          ? { requireJournalApproval: dto.requireJournalApproval }
          : {}),
        ...(dto.preventSelfApproval !== undefined
          ? { preventSelfApproval: dto.preventSelfApproval }
          : {}),
        ...(dto.allowSoftCloseOverride !== undefined
          ? { allowSoftCloseOverride: dto.allowSoftCloseOverride }
          : {}),
      },
    });
    await this.auditService.record({
      organizationId,
      actorUserId,
      action: 'ACCOUNTING_SETTINGS_UPDATED',
      resourceType: 'ACCOUNTING_SETTINGS',
      resourceId: updated.id,
      metadata: {
        legalEntityId: dto.legalEntityId,
        requireJournalApproval: dto.requireJournalApproval,
        preventSelfApproval: dto.preventSelfApproval,
        allowSoftCloseOverride: dto.allowSoftCloseOverride,
      },
    });
    return updated;
  }

  async createTaxCode(
    organizationId: string,
    actorUserId: string,
    dto: CreateTaxCodeDto,
  ) {
    const { legalEntity } = await this.resolveEntity(
      organizationId,
      dto.legalEntityId,
    );
    const code = dto.code.trim().toUpperCase();
    const exists = await this.prisma.taxCode.findUnique({
      where: { legalEntityId_code: { legalEntityId: legalEntity.id, code } },
    });
    if (exists) {
      throw new ConflictException(`Tax code ${code} already exists.`);
    }
    const split = dto.isIntraStateSplit ?? dto.taxMode !== 'NONE';
    const cgst = split ? Math.round(dto.rateBps / 2) : 0;
    const sgst = split ? dto.rateBps - cgst : 0;
    const igst = !split && dto.taxMode !== 'NONE' ? dto.rateBps : 0;

    const accounts = await this.prisma.account.findMany({
      where: {
        legalEntityId: legalEntity.id,
        code: { in: ['1320', '1330', '1340', '2210', '2220', '2230'] },
      },
    });
    const byCode = new Map(accounts.map((a) => [a.code, a.id]));

    const created = await this.prisma.taxCode.create({
      data: {
        organizationId,
        legalEntityId: legalEntity.id,
        code,
        name: dto.name.trim(),
        taxMode: dto.taxMode,
        rateBps: dto.rateBps,
        isIntraStateSplit: split,
        cgstRateBps: cgst,
        sgstRateBps: sgst,
        igstRateBps: igst,
        outputCgstAccountId: byCode.get('2210') ?? null,
        outputSgstAccountId: byCode.get('2220') ?? null,
        outputIgstAccountId: byCode.get('2230') ?? null,
        inputCgstAccountId: byCode.get('1320') ?? null,
        inputSgstAccountId: byCode.get('1330') ?? null,
        inputIgstAccountId: byCode.get('1340') ?? null,
      },
    });

    await this.auditService.record({
      organizationId,
      actorUserId,
      action: 'TAX_CODE_CREATED',
      resourceType: 'TAX_CODE',
      resourceId: created.id,
      metadata: { code, rateBps: dto.rateBps, taxMode: dto.taxMode },
    });

    return created;
  }
}
