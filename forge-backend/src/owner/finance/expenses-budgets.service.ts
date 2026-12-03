import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  ExpenseCategoryClass,
  JournalSourceType,
  Prisma,
} from '@prisma/client';
import { MoneyHelper } from '../../common/money/money.helper';
import { PrismaService } from '../../prisma/prisma.service';
import { AccountingPostingService } from '../accounting/accounting-posting.service';
import { AccountingSetupService } from '../accounting/accounting-setup.service';
import { JournalEngineService } from '../accounting/journal-engine.service';
import { OwnerAuditService } from '../audit/owner-audit.service';
import { OwnerResolvedContext } from '../rbac/owner-rbac.decorator';
import { AttachmentsService } from './attachments.service';
import {
  BudgetLineInputDto,
  CreateBudgetDto,
  CreateExpenseDto,
  CreateSupplierDto,
  UpdateBudgetDto,
} from './finance.dto';
import {
  allocateOperationalNumberTx,
  assertBranchInEntityTx,
  formatDateIso,
  parseIsoDateStrict,
  resolveEffectiveBranchFilter,
  toMoney,
} from './finance.helpers';

interface DefaultExpenseCategorySeed {
  code: string;
  name: string;
  accountCode: string;
  classification: ExpenseCategoryClass;
  isFixed: boolean;
}

const DEFAULT_EXPENSE_CATEGORIES: DefaultExpenseCategorySeed[] = [
  { code: 'RENT', name: 'Gym Premises Rent', accountCode: '6010', classification: 'OPERATING', isFixed: true },
  { code: 'UTILITIES', name: 'Electricity, Water & Internet', accountCode: '6020', classification: 'OPERATING', isFixed: true },
  { code: 'STAFF_ALLOWANCE', name: 'Staff Salaries & Floor Allowances', accountCode: '6030', classification: 'OPERATING', isFixed: true },
  { code: 'REPAIRS_AMC', name: 'Equipment Repairs & AMC', accountCode: '6040', classification: 'OPERATING', isFixed: false },
  { code: 'MARKETING', name: 'Marketing & Lead Acquisition', accountCode: '6050', classification: 'OPERATING', isFixed: false },
  { code: 'CLEANING', name: 'Housekeeping & Hygiene', accountCode: '6060', classification: 'OPERATING', isFixed: false },
  { code: 'SOFTWARE', name: 'Gym SaaS & Subscriptions', accountCode: '6070', classification: 'OPERATING', isFixed: true },
  { code: 'BANK_CHARGES', name: 'Bank & Card Processing Charges', accountCode: '6080', classification: 'OPERATING', isFixed: false },
  { code: 'OFFICE_SUPPLIES', name: 'Miscellaneous Floor & Office Supplies', accountCode: '6990', classification: 'OPERATING', isFixed: false },
  { code: 'TRAINER_COMMISSION', name: 'Trainer Commissions & Freelance PT Payouts', accountCode: '5110', classification: 'DIRECT_COGS', isFixed: false },
  { code: 'SUPPLEMENT_COGS', name: 'Supplement & Merchandise Direct Cost', accountCode: '5120', classification: 'DIRECT_COGS', isFixed: false },
  { code: 'PG_MDR_FEES', name: 'Payment Gateway MDR Direct Fees', accountCode: '5130', classification: 'DIRECT_COGS', isFixed: false },
  { code: 'CAPITAL_EQUIPMENT_PURCHASE', name: 'Gym Machines & Capital Equipment (Blocked from OpEx)', accountCode: '1510', classification: 'CAPITAL_BLOCKED', isFixed: false },
  { code: 'LOAN_PRINCIPAL_REPAYMENT', name: 'Loan Principal Repayment (Blocked from OpEx)', accountCode: '2510', classification: 'LOAN_BLOCKED', isFixed: false },
  { code: 'INVENTORY_RESTOCK', name: 'Inventory Asset Restock (Blocked from OpEx)', accountCode: '1200', classification: 'STOCK_BLOCKED', isFixed: false },
];

@Injectable()
export class ExpensesBudgetsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly setupService: AccountingSetupService,
    private readonly postingService: AccountingPostingService,
    private readonly journalEngine: JournalEngineService,
    private readonly auditService: OwnerAuditService,
    private readonly attachmentsService: AttachmentsService,
  ) {}

  async ensureDefaultCategoriesTx(
    tx: Prisma.TransactionClient,
    organizationId: string,
    legalEntityId: string,
  ) {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('expense_cats_' || ${legalEntityId}))`;
    const existing = await tx.expenseCategory.findMany({
      where: { legalEntityId },
    });
    if (existing.length >= DEFAULT_EXPENSE_CATEGORIES.length) {
      return existing;
    }

    const existingCodes = new Set(existing.map((e) => e.code));
    const accounts = await tx.account.findMany({
      where: {
        legalEntityId,
        code: { in: DEFAULT_EXPENSE_CATEGORIES.map((d) => d.accountCode) },
      },
    });
    const acctByCode = new Map(accounts.map((a) => [a.code, a]));

    for (const def of DEFAULT_EXPENSE_CATEGORIES) {
      if (existingCodes.has(def.code)) continue;
      const acct = acctByCode.get(def.accountCode);
      if (!acct) continue;
      await tx.expenseCategory.create({
        data: {
          organizationId,
          legalEntityId,
          code: def.code,
          name: def.name,
          classification: def.classification,
          isFixed: def.isFixed,
          defaultAccountId: acct.id,
          isSystem: true,
          isActive: true,
        },
      });
    }

    return tx.expenseCategory.findMany({ where: { legalEntityId } });
  }

  async ensureDefaultCategories(organizationId: string, legalEntityId?: string) {
    const { organization, legalEntity } = await this.setupService.resolveEntity(
      organizationId,
      legalEntityId,
    );
    await this.prisma.$transaction((tx) =>
      this.ensureDefaultCategoriesTx(tx, organization.id, legalEntity.id),
    );
    return { organization, legalEntity };
  }

  async listExpenseCategories(organizationId: string, legalEntityId?: string) {
    const { legalEntity } = await this.ensureDefaultCategories(
      organizationId,
      legalEntityId,
    );
    return this.prisma.expenseCategory.findMany({
      where: { legalEntityId: legalEntity.id, isActive: true },
      include: {
        defaultAccount: { select: { id: true, code: true, name: true, accountType: true } },
      },
      orderBy: [{ classification: 'asc' }, { code: 'asc' }],
    });
  }

  async listSuppliers(organizationId: string, legalEntityId?: string) {
    const { legalEntity } = await this.setupService.resolveEntity(
      organizationId,
      legalEntityId,
    );
    return this.prisma.supplierContact.findMany({
      where: { legalEntityId: legalEntity.id, isActive: true },
      orderBy: { name: 'asc' },
    });
  }

  async createSupplier(
    organizationId: string,
    actorUserId: string,
    dto: CreateSupplierDto,
  ) {
    const { organization, legalEntity } = await this.setupService.resolveEntity(
      organizationId,
      dto.legalEntityId,
    );
    const created = await this.prisma.supplierContact.create({
      data: {
        organizationId: organization.id,
        legalEntityId: legalEntity.id,
        name: dto.name.trim(),
        category: dto.category.trim().toUpperCase(),
        phone: dto.phone?.trim() || null,
        email: dto.email?.trim() || null,
        gstin: dto.gstin?.trim() || null,
        notes: dto.notes?.trim() || null,
      },
    });
    await this.auditService.record({
      organizationId: organization.id,
      actorUserId,
      action: 'SUPPLIER_CONTACT_CREATED',
      resourceType: 'SUPPLIER_CONTACT',
      resourceId: created.id,
    });
    return created;
  }

  private assertAllowedExpenseCategory(classification: ExpenseCategoryClass, name: string) {
    if (classification === 'CAPITAL_BLOCKED') {
      throw new BadRequestException(
        `Category "${name}" is a capital equipment purchase (Asset 1510), not an operating expense. Record capital assets cleanly under Asset Purchases so P&L profit is not distorted.`,
      );
    }
    if (classification === 'LOAN_BLOCKED') {
      throw new BadRequestException(
        `Category "${name}" is a loan principal repayment (Liability 2510), not an operating expense. Record repayments under Debt Center -> Loans so only interest affects P&L.`,
      );
    }
    if (classification === 'STOCK_BLOCKED') {
      throw new BadRequestException(
        `Category "${name}" is an inventory restock (Asset 1200), not an immediate expense.`,
      );
    }
  }

  async createExpense(
    organizationId: string,
    actorUserId: string,
    dto: CreateExpenseDto,
    ownerCtx?: OwnerResolvedContext,
  ) {
    const { organization, legalEntity } = await this.ensureDefaultCategories(
      organizationId,
      dto.legalEntityId,
    );

    if (ownerCtx) {
      resolveEffectiveBranchFilter(ownerCtx, dto.branchId, false);
      if (
        dto.submitAndPost &&
        (!ownerCtx.permissions.includes('EXPENSE_APPROVE') ||
          !ownerCtx.permissions.includes('EXPENSE_POST'))
      ) {
        throw new ForbiddenException(
          'Your role lacks EXPENSE_APPROVE / EXPENSE_POST permission for immediate posting; save as DRAFT instead.',
        );
      }
    }

    if (dto.idempotencyKey) {
      const replay = await this.prisma.expense.findUnique({
        where: {
          legalEntityId_idempotencyKey: {
            legalEntityId: legalEntity.id,
            idempotencyKey: dto.idempotencyKey,
          },
        },
        include: this.expenseInclude(),
      });
      if (replay) {
        return {
          idempotentReplay: true,
          expense: this.serializeExpense(
            replay,
            organization.baseCurrency,
            organization.currencyExponent,
          ),
        };
      }
    }

    const totalInputPaise = MoneyHelper.parseMinorUnitsInput(dto.amountPaiseStr);
    if (totalInputPaise <= 0n) {
      throw new BadRequestException('Expense amount must be positive.');
    }

    if (dto.attachmentId) {
      await this.attachmentsService.assertAttachmentInOrg(
        organization.id,
        dto.attachmentId,
      );
    }

    const created = await this.prisma.$transaction(async (tx) => {
      await assertBranchInEntityTx(tx, organization.id, legalEntity.id, dto.branchId);

      const category = await tx.expenseCategory.findFirst({
        where: { id: dto.categoryId, legalEntityId: legalEntity.id, isActive: true },
        include: { defaultAccount: true },
      });
      if (!category) {
        throw new NotFoundException('Expense category not found.');
      }
      this.assertAllowedExpenseCategory(category.classification, category.name);

      if (dto.isPaid) {
        if (!dto.financialAccountId || !dto.paymentMethod) {
          throw new BadRequestException(
            'Paid expenses require financialAccountId and paymentMethod.',
          );
        }
        const profile = await tx.bankAccountProfile.findFirst({
          where: {
            id: dto.financialAccountId,
            legalEntityId: legalEntity.id,
            isActive: true,
          },
        });
        if (!profile) {
          throw new NotFoundException('Payment bank/cash account profile not found.');
        }
      } else if (!dto.dueDate) {
        // Default due date to postingDate + 15d if omitted on unpaid payable
      }

      if (dto.supplierId) {
        const sup = await tx.supplierContact.findFirst({
          where: { id: dto.supplierId, legalEntityId: legalEntity.id },
        });
        if (!sup) {
          throw new NotFoundException('Supplier contact not found.');
        }
      }

      const taxMode = dto.taxMode ?? 'NONE';
      let taxRateBps = 0;
      if (taxMode !== 'NONE') {
        if (!dto.taxCodeId) {
          throw new BadRequestException(
            'taxCodeId is required when taxMode is EXCLUSIVE or INCLUSIVE.',
          );
        }
        const taxCode = await tx.taxCode.findFirst({
          where: { id: dto.taxCodeId, legalEntityId: legalEntity.id, isActive: true },
        });
        if (!taxCode) {
          throw new NotFoundException('TaxCode not found.');
        }
        taxRateBps = taxCode.rateBps;
      }

      const calc = MoneyHelper.calculateLineTotals({
        quantityMilliUnits: 1000,
        unitPricePaise: totalInputPaise,
        discountPaise: 0n,
        taxMode,
        taxRateBps,
      });

      const draftNumber = await allocateOperationalNumberTx(
        tx,
        organization.id,
        legalEntity.id,
        'EXP_DRAFT',
        'DRAFT-EXP',
      );

      const expDate = parseIsoDateStrict(dto.expenseDate);
      const postDate = parseIsoDateStrict(dto.postingDate);
      const dueDate = dto.dueDate ? parseIsoDateStrict(dto.dueDate) : postDate;

      const draft = await tx.expense.create({
        data: {
          organizationId: organization.id,
          legalEntityId: legalEntity.id,
          branchId: dto.branchId,
          categoryId: category.id,
          accountId: category.defaultAccountId,
          supplierId: dto.supplierId ?? null,
          payeeName: dto.payeeName.trim(),
          draftNumber,
          status: 'DRAFT',
          isPaid: dto.isPaid,
          financialAccountId: dto.isPaid ? dto.financialAccountId! : null,
          paymentMethod: dto.isPaid ? dto.paymentMethod! : null,
          expenseDate: expDate,
          postingDate: postDate,
          dueDate,
          description: dto.description.trim(),
          subtotalPaise: calc.taxableBasePaise,
          taxCodeId: dto.taxCodeId ?? null,
          taxMode,
          taxPaise: calc.taxPaise,
          totalAmountPaise: calc.totalPaise,
          attachmentId: dto.attachmentId ?? null,
          notes: dto.notes?.trim() || null,
          idempotencyKey: dto.idempotencyKey ?? null,
          createdByUserId: actorUserId,
        },
        include: this.expenseInclude(),
      });

      if (dto.submitAndPost) {
        return this.postExpenseInternalTx(tx, draft.id, actorUserId);
      }
      return draft;
    });

    await this.auditService.record({
      organizationId: organization.id,
      branchId: created.branchId,
      actorUserId,
      action: dto.submitAndPost ? 'EXPENSE_CREATED_AND_POSTED' : 'EXPENSE_DRAFT_CREATED',
      resourceType: 'EXPENSE',
      resourceId: created.id,
      metadata: {
        draftNumber: created.draftNumber,
        expenseNumber: created.expenseNumber,
        totalAmountPaiseStr: created.totalAmountPaise.toString(),
        isPaid: created.isPaid,
      },
    });

    return {
      idempotentReplay: false,
      expense: this.serializeExpense(
        created,
        organization.baseCurrency,
        organization.currencyExponent,
      ),
    };
  }

  async submitExpense(
    organizationId: string,
    actorUserId: string,
    expenseId: string,
    ownerCtx?: OwnerResolvedContext,
  ) {
    const existing = await this.prisma.expense.findFirst({
      where: { id: expenseId, organizationId },
      include: this.expenseInclude(),
    });
    if (!existing) throw new NotFoundException('Expense not found.');
    if (ownerCtx) resolveEffectiveBranchFilter(ownerCtx, existing.branchId, false);
    if (existing.status !== 'DRAFT' && existing.status !== 'REJECTED') {
      throw new ConflictException(`Cannot submit expense in status ${existing.status}.`);
    }

    const updated = await this.prisma.expense.update({
      where: { id: existing.id },
      data: { status: 'SUBMITTED', rejectedReason: null },
      include: this.expenseInclude(),
    });
    const org = await this.prisma.organization.findUniqueOrThrow({ where: { id: organizationId } });

    await this.auditService.record({
      organizationId,
      branchId: updated.branchId,
      actorUserId,
      action: 'EXPENSE_SUBMITTED',
      resourceType: 'EXPENSE',
      resourceId: updated.id,
    });
    return this.serializeExpense(updated, org.baseCurrency, org.currencyExponent);
  }

  async approveAndPostExpense(
    organizationId: string,
    actorUserId: string,
    expenseId: string,
    ownerCtx?: OwnerResolvedContext,
  ) {
    const existing = await this.prisma.expense.findFirst({
      where: { id: expenseId, organizationId },
    });
    if (!existing) throw new NotFoundException('Expense not found.');
    if (ownerCtx) resolveEffectiveBranchFilter(ownerCtx, existing.branchId, false);
    if (existing.status === 'POSTED') {
      throw new ConflictException('Expense has already been posted.');
    }
    if (!['DRAFT', 'SUBMITTED', 'APPROVED'].includes(existing.status)) {
      throw new ConflictException(`Cannot post expense in status ${existing.status}.`);
    }

    const posted = await this.prisma.$transaction((tx) =>
      this.postExpenseInternalTx(tx, existing.id, actorUserId),
    );
    const org = await this.prisma.organization.findUniqueOrThrow({ where: { id: organizationId } });

    await this.auditService.record({
      organizationId,
      branchId: posted.branchId,
      actorUserId,
      action: 'EXPENSE_POSTED',
      resourceType: 'EXPENSE',
      resourceId: posted.id,
      metadata: {
        expenseNumber: posted.expenseNumber,
        journalEntryId: posted.journalEntryId,
      },
    });
    return this.serializeExpense(posted, org.baseCurrency, org.currencyExponent);
  }

  private async postExpenseInternalTx(
    tx: Prisma.TransactionClient,
    expenseId: string,
    actorUserId: string,
  ) {
    await tx.$queryRaw`SELECT id FROM "Expense" WHERE id = ${expenseId} FOR UPDATE`;

    const expense = await tx.expense.findUniqueOrThrow({
      where: { id: expenseId },
      include: {
        category: true,
        account: true,
        financialAccount: { include: { glAccount: true } },
        taxCode: true,
        supplier: true,
      },
    });
    this.assertAllowedExpenseCategory(expense.category.classification, expense.category.name);

    const expenseNumber = await allocateOperationalNumberTx(
      tx,
      expense.organizationId,
      expense.legalEntityId,
      'EXP',
      'EXP',
    );

    const lines: Array<{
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
        accountCode: expense.account.code,
        branchId: expense.branchId,
        taxCodeId: expense.taxCodeId,
        debitPaise: expense.subtotalPaise,
        taxableBasePaise: expense.subtotalPaise,
        taxPaise: expense.taxPaise,
        description: `${expenseNumber} — ${expense.description}`,
      },
    ];

    if (expense.taxPaise > 0n) {
      if (expense.taxCode?.isIntraStateSplit !== false) {
        const cgst = MoneyHelper.roundHalfUpDivision(expense.taxPaise, 2n);
        const sgst = expense.taxPaise - cgst;
        if (cgst > 0n) {
          lines.push({
            accountCode: '1320',
            branchId: expense.branchId,
            taxCodeId: expense.taxCodeId,
            debitPaise: cgst,
            description: `${expenseNumber} Input CGST`,
          });
        }
        if (sgst > 0n) {
          lines.push({
            accountCode: '1330',
            branchId: expense.branchId,
            taxCodeId: expense.taxCodeId,
            debitPaise: sgst,
            description: `${expenseNumber} Input SGST`,
          });
        }
      } else {
        lines.push({
          accountCode: '1340',
          branchId: expense.branchId,
          taxCodeId: expense.taxCodeId,
          debitPaise: expense.taxPaise,
          description: `${expenseNumber} Input IGST`,
        });
      }
    }

    if (expense.isPaid) {
      if (!expense.financialAccount) {
        throw new BadRequestException('Paid expense is missing financialAccountId.');
      }
      lines.push({
        accountCode: expense.financialAccount.glAccount.code,
        branchId: expense.branchId,
        creditPaise: expense.totalAmountPaise,
        description: `Paid ${expense.payeeName} (${expenseNumber})`,
      });
    } else {
      lines.push({
        accountCode: '2010',
        branchId: expense.branchId,
        creditPaise: expense.totalAmountPaise,
        description: `Payable to ${expense.payeeName} (${expenseNumber})`,
      });
    }

    const posting = await this.postingService.postInternalEventInTx(tx, {
      organizationId: expense.organizationId,
      legalEntityId: expense.legalEntityId,
      actorUserId,
      branchId: expense.branchId,
      sourceModule: 'EXPENSES',
      sourceType: JournalSourceType.EXPENSE_POST,
      sourceEntityType: 'EXPENSE',
      sourceEntityId: expense.id,
      documentNumber: expenseNumber,
      idempotencyKey: `expense-post:${expense.id}`,
      postingDate: formatDateIso(expense.postingDate),
      description: `Expense ${expenseNumber} — ${expense.payeeName}: ${expense.description}`,
      referenceNumber: expenseNumber,
      lines,
    });

    if (!expense.isPaid) {
      await tx.payableDocument.create({
        data: {
          organizationId: expense.organizationId,
          legalEntityId: expense.legalEntityId,
          branchId: expense.branchId,
          supplierId: expense.supplierId,
          expenseId: expense.id,
          vendorName: expense.payeeName,
          vendorType: expense.supplier?.category ?? 'VENDOR',
          documentNumber: expenseNumber,
          issueDate: expense.postingDate,
          dueDate: expense.dueDate ?? expense.postingDate,
          totalPaise: expense.totalAmountPaise,
          paidPaise: 0n,
          outstandingPaise: expense.totalAmountPaise,
          status: 'UNPAID',
          attachmentId: expense.attachmentId,
          notes: expense.notes,
        },
      });
    }

    return tx.expense.update({
      where: { id: expense.id },
      data: {
        expenseNumber,
        status: 'POSTED',
        journalEntryId: posting.journal.id,
        approvedByUserId: actorUserId,
        postedByUserId: actorUserId,
        postedAt: new Date(),
      },
      include: this.expenseInclude(),
    });
  }

  async rejectExpense(
    organizationId: string,
    actorUserId: string,
    expenseId: string,
    reason: string,
  ) {
    const existing = await this.prisma.expense.findFirst({
      where: { id: expenseId, organizationId },
    });
    if (!existing) throw new NotFoundException('Expense not found.');
    if (!['DRAFT', 'SUBMITTED'].includes(existing.status)) {
      throw new ConflictException(`Cannot reject expense in status ${existing.status}.`);
    }
    const updated = await this.prisma.expense.update({
      where: { id: existing.id },
      data: { status: 'REJECTED', rejectedReason: reason.trim() },
      include: this.expenseInclude(),
    });
    const org = await this.prisma.organization.findUniqueOrThrow({ where: { id: organizationId } });
    await this.auditService.record({
      organizationId,
      branchId: updated.branchId,
      actorUserId,
      action: 'EXPENSE_REJECTED',
      resourceType: 'EXPENSE',
      resourceId: updated.id,
      reason: reason.trim(),
    });
    return this.serializeExpense(updated, org.baseCurrency, org.currencyExponent);
  }

  async reverseExpense(
    organizationId: string,
    actorUserId: string,
    expenseId: string,
    reversalDate: string,
    reason: string,
  ) {
    const updated = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.expense.findFirst({
        where: { id: expenseId, organizationId },
        include: { payableDocument: true },
      });
      if (!existing) throw new NotFoundException('Expense not found.');
      if (existing.status !== 'POSTED' || !existing.journalEntryId) {
        throw new ConflictException('Only POSTED expenses can be reversed.');
      }
      if (existing.payableDocument && existing.payableDocument.paidPaise > 0n) {
        throw new ConflictException(
          'Cannot reverse expense after payable settlements have been recorded.',
        );
      }

      const rev = await this.journalEngine.reverseJournalInTx(
        tx,
        organizationId,
        actorUserId,
        existing.journalEntryId,
        { reversalDate, reason },
      );

      if (existing.payableDocument) {
        await tx.payableDocument.update({
          where: { id: existing.payableDocument.id },
          data: { status: 'CANCELLED', outstandingPaise: 0n },
        });
      }

      return tx.expense.update({
        where: { id: existing.id },
        data: {
          status: 'REVERSED',
          reversalJournalId: rev.postedRev.id,
        },
        include: this.expenseInclude(),
      });
    });

    const org = await this.prisma.organization.findUniqueOrThrow({ where: { id: organizationId } });
    await this.auditService.record({
      organizationId,
      branchId: updated.branchId,
      actorUserId,
      action: 'EXPENSE_REVERSED',
      resourceType: 'EXPENSE',
      resourceId: updated.id,
      reason: reason.trim(),
      metadata: { reversalJournalId: updated.reversalJournalId },
    });
    return this.serializeExpense(updated, org.baseCurrency, org.currencyExponent);
  }

  async listExpenses(
    organizationId: string,
    filters: {
      legalEntityId?: string;
      branchId?: string;
      status?: string;
      categoryId?: string;
      from?: string;
      to?: string;
      q?: string;
    },
    ownerCtx?: OwnerResolvedContext,
  ) {
    const { organization, legalEntity } = await this.ensureDefaultCategories(
      organizationId,
      filters.legalEntityId,
    );
    const branchId = ownerCtx
      ? resolveEffectiveBranchFilter(ownerCtx, filters.branchId, true)
      : filters.branchId;

    const rows = await this.prisma.expense.findMany({
      where: {
        legalEntityId: legalEntity.id,
        ...(branchId ? { branchId } : {}),
        ...(filters.status ? { status: filters.status as Prisma.EnumExpenseStatusFilter } : {}),
        ...(filters.categoryId ? { categoryId: filters.categoryId } : {}),
        ...(filters.from || filters.to
          ? {
              postingDate: {
                ...(filters.from ? { gte: parseIsoDateStrict(filters.from) } : {}),
                ...(filters.to ? { lte: parseIsoDateStrict(filters.to) } : {}),
              },
            }
          : {}),
        ...(filters.q?.trim()
          ? {
              OR: [
                { payeeName: { contains: filters.q.trim(), mode: 'insensitive' } },
                { description: { contains: filters.q.trim(), mode: 'insensitive' } },
                { expenseNumber: { contains: filters.q.trim(), mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      include: this.expenseInclude(),
      orderBy: [{ postingDate: 'desc' }, { createdAt: 'desc' }],
      take: 200,
    });

    return {
      legalEntityId: legalEntity.id,
      expenses: rows.map((r) =>
        this.serializeExpense(r, organization.baseCurrency, organization.currencyExponent),
      ),
    };
  }

  async listRecurringTemplates(organizationId: string, legalEntityId?: string) {
    const { organization, legalEntity } = await this.ensureDefaultCategories(
      organizationId,
      legalEntityId,
    );
    const items = await this.prisma.recurringExpenseTemplate.findMany({
      where: { legalEntityId: legalEntity.id, isActive: true },
      include: {
        category: { select: { id: true, code: true, name: true } },
        branch: { select: { id: true, code: true, name: true } },
      },
      orderBy: { nextDueDate: 'asc' },
    });
    return items.map((i) => ({
      id: i.id,
      payeeName: i.payeeName,
      description: i.description,
      amount: toMoney(i.amountPaise, organization.baseCurrency, organization.currencyExponent),
      frequency: i.frequency,
      nextDueDate: formatDateIso(i.nextDueDate),
      isPaidByDefault: i.isPaidByDefault,
      category: i.category,
      branch: i.branch,
    }));
  }

  async createRecurringTemplate(
    organizationId: string,
    actorUserId: string,
    dto: {
      legalEntityId: string;
      branchId: string;
      categoryId: string;
      payeeName: string;
      description: string;
      amountPaiseStr: string;
      frequency: 'MONTHLY' | 'QUARTERLY' | 'ANNUAL';
      nextDueDate: string;
      isPaidByDefault?: boolean;
    },
  ) {
    const { organization, legalEntity } = await this.ensureDefaultCategories(
      organizationId,
      dto.legalEntityId,
    );
    const amountPaise = MoneyHelper.parseMinorUnitsInput(dto.amountPaiseStr);
    if (amountPaise <= 0n) throw new BadRequestException('Amount must be positive.');

    const category = await this.prisma.expenseCategory.findFirst({
      where: { id: dto.categoryId, legalEntityId: legalEntity.id, isActive: true },
    });
    if (!category) throw new NotFoundException('Expense category not found.');
    this.assertAllowedExpenseCategory(category.classification, category.name);

    await this.prisma.$transaction((tx) =>
      assertBranchInEntityTx(tx, organization.id, legalEntity.id, dto.branchId),
    );

    const created = await this.prisma.recurringExpenseTemplate.create({
      data: {
        organizationId: organization.id,
        legalEntityId: legalEntity.id,
        branchId: dto.branchId,
        categoryId: category.id,
        accountId: category.defaultAccountId,
        payeeName: dto.payeeName.trim(),
        description: dto.description.trim(),
        amountPaise,
        frequency: dto.frequency,
        nextDueDate: parseIsoDateStrict(dto.nextDueDate),
        isPaidByDefault: Boolean(dto.isPaidByDefault),
        createdByUserId: actorUserId,
      },
    });
    return {
      id: created.id,
      organizationId: created.organizationId,
      legalEntityId: created.legalEntityId,
      branchId: created.branchId,
      categoryId: created.categoryId,
      accountId: created.accountId,
      payeeName: created.payeeName,
      description: created.description,
      frequency: created.frequency,
      isPaidByDefault: created.isPaidByDefault,
      isActive: created.isActive,
      amount: toMoney(created.amountPaise, organization.baseCurrency, organization.currencyExponent),
      nextDueDate: formatDateIso(created.nextDueDate),
    };
  }

  async generateDraftFromRecurringTemplate(
    organizationId: string,
    actorUserId: string,
    templateId: string,
  ) {
    const tpl = await this.prisma.recurringExpenseTemplate.findFirst({
      where: { id: templateId, organizationId, isActive: true },
    });
    if (!tpl) throw new NotFoundException('Recurring template not found.');

    const months =
      tpl.frequency === 'ANNUAL' ? 12 : tpl.frequency === 'QUARTERLY' ? 3 : 1;
    const nextDate = new Date(
      Date.UTC(
        tpl.nextDueDate.getUTCFullYear(),
        tpl.nextDueDate.getUTCMonth() + months,
        tpl.nextDueDate.getUTCDate(),
      ),
    );
    const dueIso = formatDateIso(tpl.nextDueDate);

    const created = await this.prisma.$transaction(async (tx) => {
      const draftNumber = await allocateOperationalNumberTx(
        tx,
        tpl.organizationId,
        tpl.legalEntityId,
        'EXP_DRAFT',
        'DRAFT-EXP',
      );
      const expense = await tx.expense.create({
        data: {
          organizationId: tpl.organizationId,
          legalEntityId: tpl.legalEntityId,
          branchId: tpl.branchId,
          categoryId: tpl.categoryId,
          accountId: tpl.accountId,
          supplierId: tpl.supplierId,
          payeeName: tpl.payeeName,
          draftNumber,
          status: 'DRAFT',
          isPaid: false,
          expenseDate: tpl.nextDueDate,
          postingDate: tpl.nextDueDate,
          dueDate: tpl.nextDueDate,
          description: `${tpl.description} (${dueIso})`,
          subtotalPaise: tpl.amountPaise,
          taxMode: 'NONE',
          taxPaise: 0n,
          totalAmountPaise: tpl.amountPaise,
          recurringTemplateId: tpl.id,
          createdByUserId: actorUserId,
        },
        include: this.expenseInclude(),
      });
      await tx.recurringExpenseTemplate.update({
        where: { id: tpl.id },
        data: { nextDueDate: nextDate },
      });
      return expense;
    });

    const org = await this.prisma.organization.findUniqueOrThrow({ where: { id: organizationId } });
    return {
      expense: this.serializeExpense(created, org.baseCurrency, org.currencyExponent),
      nextDueDate: formatDateIso(nextDate),
    };
  }

  private async prepareBudgetLines(
    organizationId: string,
    legalEntityId: string,
    defaultBranchId: string | null,
    lines: BudgetLineInputDto[],
  ): Promise<
    Array<{
      categoryId: string | null;
      accountId: string | null;
      branchId: string | null;
      budgetAmountPaise: bigint;
    }>
  > {
    if (defaultBranchId) {
      await this.prisma.$transaction((tx) =>
        assertBranchInEntityTx(tx, organizationId, legalEntityId, defaultBranchId),
      );
    }

    const preparedLines: Array<{
      categoryId: string | null;
      accountId: string | null;
      branchId: string | null;
      budgetAmountPaise: bigint;
    }> = [];

    for (const line of lines) {
      let accountId = line.accountId ?? null;
      const categoryId = line.categoryId ?? null;
      if (!accountId && !categoryId) {
        throw new BadRequestException(
          'Each budget line requires either categoryId or accountId.',
        );
      }
      if (categoryId) {
        const cat = await this.prisma.expenseCategory.findFirst({
          where: { id: categoryId, legalEntityId },
        });
        if (!cat) throw new NotFoundException(`Expense category ${categoryId} not found.`);
        if (!accountId) accountId = cat.defaultAccountId;
      }
      if (accountId) {
        const acct = await this.prisma.account.findFirst({
          where: { id: accountId, legalEntityId, isGroup: false },
        });
        if (!acct) throw new NotFoundException(`Account ${accountId} not found.`);
      }
      const effLineBranch = line.branchId ?? defaultBranchId ?? null;
      if (line.branchId) {
        await this.prisma.$transaction((tx) =>
          assertBranchInEntityTx(tx, organizationId, legalEntityId, line.branchId!),
        );
      }
      const amt = MoneyHelper.parseMinorUnitsInput(line.budgetAmountPaiseStr);
      if (amt <= 0n) {
        throw new BadRequestException('Budget line amount must be > 0.');
      }
      preparedLines.push({
        categoryId,
        accountId,
        branchId: effLineBranch,
        budgetAmountPaise: amt,
      });
    }
    return preparedLines;
  }

  async createBudget(
    organizationId: string,
    actorUserId: string,
    dto: CreateBudgetDto,
  ) {
    const { organization, legalEntity } = await this.ensureDefaultCategories(
      organizationId,
      dto.legalEntityId,
    );
    const startDate = parseIsoDateStrict(dto.startDate);
    const endDate = parseIsoDateStrict(dto.endDate);
    if (endDate < startDate) {
      throw new BadRequestException('Budget endDate must be >= startDate.');
    }

    const preparedLines = await this.prepareBudgetLines(
      organization.id,
      legalEntity.id,
      dto.branchId ?? null,
      dto.lines,
    );

    const budget = await this.prisma.budget.create({
      data: {
        organizationId: organization.id,
        legalEntityId: legalEntity.id,
        branchId: dto.branchId ?? null,
        name: dto.name.trim(),
        periodType: dto.periodType,
        status: 'ACTIVE',
        startDate,
        endDate,
        notes: dto.notes?.trim() || null,
        createdByUserId: actorUserId,
        lines: { create: preparedLines },
      },
      include: {
        branch: { select: { id: true, code: true, name: true } },
        lines: {
          include: {
            category: { select: { id: true, code: true, name: true } },
            account: { select: { id: true, code: true, name: true } },
            branch: { select: { id: true, code: true, name: true } },
          },
        },
      },
    });

    await this.auditService.record({
      organizationId: organization.id,
      branchId: budget.branchId ?? undefined,
      actorUserId,
      action: 'BUDGET_CREATED',
      resourceType: 'BUDGET',
      resourceId: budget.id,
      metadata: {
        name: budget.name,
        periodType: budget.periodType,
        branchId: budget.branchId,
        affectsAccountingGl: false,
      },
    });

    return this.getBudgetVariance(organizationId, budget.id);
  }

  async updateBudget(
    organizationId: string,
    actorUserId: string,
    budgetId: string,
    dto: UpdateBudgetDto,
  ) {
    const existing = await this.prisma.budget.findFirst({
      where: { id: budgetId, organizationId },
    });
    if (!existing) throw new NotFoundException('Budget not found.');
    if (existing.status === 'ARCHIVED') {
      throw new BadRequestException('Archived budgets cannot be edited.');
    }

    const startDate = dto.startDate
      ? parseIsoDateStrict(dto.startDate)
      : existing.startDate;
    const endDate = dto.endDate
      ? parseIsoDateStrict(dto.endDate)
      : existing.endDate;
    if (endDate < startDate) {
      throw new BadRequestException('Budget endDate must be >= startDate.');
    }

    const nextBranchId =
      dto.branchId !== undefined ? dto.branchId : existing.branchId;
    const preparedLines = dto.lines
      ? await this.prepareBudgetLines(
          organizationId,
          existing.legalEntityId,
          nextBranchId,
          dto.lines,
        )
      : null;

    if (!preparedLines && dto.branchId !== undefined && nextBranchId) {
      await this.prisma.$transaction((tx) =>
        assertBranchInEntityTx(tx, organizationId, existing.legalEntityId, nextBranchId),
      );
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.budget.update({
        where: { id: existing.id },
        data: {
          ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
          ...(dto.periodType !== undefined ? { periodType: dto.periodType } : {}),
          ...(dto.branchId !== undefined ? { branchId: nextBranchId } : {}),
          ...(dto.startDate !== undefined ? { startDate } : {}),
          ...(dto.endDate !== undefined ? { endDate } : {}),
          ...(dto.notes !== undefined
            ? { notes: dto.notes?.trim() || null }
            : {}),
        },
      });
      if (preparedLines) {
        await tx.budgetLine.deleteMany({ where: { budgetId: existing.id } });
        await tx.budgetLine.createMany({
          data: preparedLines.map((l) => ({
            budgetId: existing.id,
            categoryId: l.categoryId,
            accountId: l.accountId,
            branchId: l.branchId,
            budgetAmountPaise: l.budgetAmountPaise,
          })),
        });
      }
    });

    await this.auditService.record({
      organizationId,
      branchId: nextBranchId ?? undefined,
      actorUserId,
      action: 'BUDGET_UPDATED',
      resourceType: 'BUDGET',
      resourceId: existing.id,
      metadata: {
        name: dto.name ?? existing.name,
        periodType: dto.periodType ?? existing.periodType,
        linesReplaced: Boolean(preparedLines),
        affectsAccountingGl: false,
      },
    });

    return this.getBudgetVariance(organizationId, existing.id);
  }

  async archiveBudget(
    organizationId: string,
    actorUserId: string,
    budgetId: string,
    reason?: string,
  ) {
    const existing = await this.prisma.budget.findFirst({
      where: { id: budgetId, organizationId },
    });
    if (!existing) throw new NotFoundException('Budget not found.');
    if (existing.status !== 'ARCHIVED') {
      await this.prisma.budget.update({
        where: { id: existing.id },
        data: {
          status: 'ARCHIVED',
          archivedAt: new Date(),
          archivedByUserId: actorUserId,
        },
      });
      await this.auditService.record({
        organizationId,
        branchId: existing.branchId ?? undefined,
        actorUserId,
        action: 'BUDGET_ARCHIVED',
        resourceType: 'BUDGET',
        resourceId: existing.id,
        metadata: { reason: reason?.trim() || 'Archived by owner', affectsAccountingGl: false },
      });
    }
    return this.getBudgetVariance(organizationId, existing.id);
  }

  async listBudgets(
    organizationId: string,
    legalEntityId?: string,
    status?: string,
    ownerCtx?: OwnerResolvedContext,
  ) {
    const { organization, legalEntity } = await this.ensureDefaultCategories(
      organizationId,
      legalEntityId,
    );
    const normalizedStatus =
      status === 'ACTIVE' || status === 'ARCHIVED' ? status : undefined;
    const budgets = await this.prisma.budget.findMany({
      where: {
        legalEntityId: legalEntity.id,
        ...(normalizedStatus ? { status: normalizedStatus } : {}),
        ...(ownerCtx && !ownerCtx.hasAllBranchAccess
          ? {
              OR: [
                { branchId: null },
                { branchId: { in: ownerCtx.allowedBranchIds } },
              ],
            }
          : {}),
      },
      orderBy: [{ status: 'asc' }, { startDate: 'desc' }, { createdAt: 'desc' }],
    });
    const evaluated = await Promise.all(
      budgets.map((b) => this.getBudgetVariance(organization.id, b.id)),
    );
    return { legalEntityId: legalEntity.id, budgets: evaluated };
  }

  async getBudgetVariance(organizationId: string, budgetId: string) {
    const budget = await this.prisma.budget.findFirst({
      where: { id: budgetId, organizationId },
      include: {
        organization: true,
        branch: { select: { id: true, code: true, name: true } },
        lines: {
          include: {
            category: { select: { id: true, code: true, name: true, defaultAccountId: true } },
            account: { select: { id: true, code: true, name: true } },
            branch: { select: { id: true, code: true, name: true } },
          },
        },
      },
    });
    if (!budget) throw new NotFoundException('Budget not found.');

    const actualRows = await this.prisma.$queryRaw<
      Array<{ accountId: string; branchId: string | null; netExpensePaise: bigint }>
    >`
      SELECT jl."accountId",
             jl."branchId",
             COALESCE(SUM(jl."debitPaise" - jl."creditPaise"), 0)::bigint AS "netExpensePaise"
      FROM "JournalLine" jl
      JOIN "JournalEntry" je ON je.id = jl."journalEntryId"
      WHERE je."legalEntityId" = ${budget.legalEntityId}
        AND je.status = 'POSTED'
        AND je."entryType" <> 'YEAR_END_CLOSE'
        AND NOT EXISTS (
          SELECT 1 FROM "JournalReversal" jr
          JOIN "JournalEntry" orig ON orig.id = jr."originalJournalId"
          WHERE jr."reversalJournalId" = je.id AND orig."entryType" = 'YEAR_END_CLOSE'
        )
        AND je."postingDate" >= ${budget.startDate}::date
        AND je."postingDate" <= ${budget.endDate}::date
      GROUP BY jl."accountId", jl."branchId"
    `;

    const cur = budget.organization.baseCurrency;
    const exp = budget.organization.currencyExponent;
    let totalBudget = 0n;
    let totalActual = 0n;

    const evaluatedLines = budget.lines.map((line) => {
      const targetAccountId = line.accountId ?? line.category?.defaultAccountId;
      const scopeBranchId = line.branchId ?? budget.branchId;
      let actualPaise = 0n;
      for (const r of actualRows) {
        if (r.accountId !== targetAccountId) continue;
        if (scopeBranchId && r.branchId !== scopeBranchId) continue;
        actualPaise += BigInt(r.netExpensePaise);
      }
      const variancePaise = line.budgetAmountPaise - actualPaise;
      totalBudget += line.budgetAmountPaise;
      totalActual += actualPaise;

      return {
        id: line.id,
        category: line.category,
        account: line.account,
        branch: line.branch,
        budgetAmount: toMoney(line.budgetAmountPaise, cur, exp),
        actualAmount: toMoney(actualPaise, cur, exp),
        varianceAmount: toMoney(variancePaise, cur, exp),
        utilizationPct: MoneyHelper.calculateRatioPctString(
          actualPaise,
          line.budgetAmountPaise,
        ),
        overBudget: actualPaise > line.budgetAmountPaise,
      };
    });

    const totalVariance = totalBudget - totalActual;
    return {
      id: budget.id,
      name: budget.name,
      periodType: budget.periodType,
      status: budget.status,
      branch: budget.branch,
      startDate: formatDateIso(budget.startDate),
      endDate: formatDateIso(budget.endDate),
      notes: budget.notes,
      archivedAt: budget.archivedAt?.toISOString() ?? null,
      totalBudget: toMoney(totalBudget, cur, exp),
      totalActual: toMoney(totalActual, cur, exp),
      totalVariance: toMoney(totalVariance, cur, exp),
      utilizationPct: MoneyHelper.calculateRatioPctString(totalActual, totalBudget),
      overBudget: totalActual > totalBudget,
      lines: evaluatedLines,
    };
  }

  async getProfitTracker(
    organizationId: string,
    filters: {
      legalEntityId?: string;
      branchId?: string;
      from?: string;
      to?: string;
      compareFrom?: string;
      compareTo?: string;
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

    const todayIso = formatDateIso(new Date());
    const fromIso = filters.from ?? `${todayIso.slice(0, 7)}-01`;
    const toIso = filters.to ?? todayIso;
    const fromDate = parseIsoDateStrict(fromIso);
    const toDate = parseIsoDateStrict(toIso);
    const cur = organization.baseCurrency;
    const exp = organization.currencyExponent;

    const computeRange = async (f: Date, t: Date, bId?: string) => {
      const rows = await this.prisma.$queryRaw<
        Array<{ code: string; name: string; accountType: string; subType: string; netCreditMinusDebit: bigint }>
      >`
        SELECT a.code, a.name, a."accountType", a."subType",
               COALESCE(SUM(jl."creditPaise" - jl."debitPaise"), 0)::bigint AS "netCreditMinusDebit"
        FROM "JournalLine" jl
        JOIN "JournalEntry" je ON je.id = jl."journalEntryId"
        JOIN "Account" a ON a.id = jl."accountId"
        WHERE je."legalEntityId" = ${legalEntity.id}
          AND je.status = 'POSTED'
          AND je."entryType" <> 'YEAR_END_CLOSE'
          AND NOT EXISTS (
            SELECT 1 FROM "JournalReversal" jr
            JOIN "JournalEntry" orig ON orig.id = jr."originalJournalId"
            WHERE jr."reversalJournalId" = je.id AND orig."entryType" = 'YEAR_END_CLOSE'
          )
          AND je."postingDate" >= ${f}::date
          AND je."postingDate" <= ${t}::date
          AND (${bId ?? null}::text IS NULL OR jl."branchId" = ${bId ?? null})
          AND a."accountType" IN ('INCOME', 'COGS', 'EXPENSE')
        GROUP BY a.code, a.name, a."accountType", a."subType"
      `;

      let revenue = 0n;
      let cogs = 0n;
      let operatingExp = 0n;
      let nonOperatingExp = 0n;

      for (const r of rows) {
        const crMinusDr = BigInt(r.netCreditMinusDebit);
        if (r.accountType === 'INCOME') {
          revenue += crMinusDr;
        } else if (r.accountType === 'COGS') {
          cogs += -crMinusDr;
        } else if (r.accountType === 'EXPENSE') {
          if (
            r.subType === 'FINANCE_COST' ||
            r.subType === 'DEPRECIATION' ||
            r.code === '6090' ||
            r.code === '6100'
          ) {
            nonOperatingExp += -crMinusDr;
          } else {
            operatingExp += -crMinusDr;
          }
        }
      }

      const grossProfit = revenue - cogs;
      const ebitda = grossProfit - operatingExp;
      const netProfit = ebitda - nonOperatingExp;

      return {
        revenue,
        cogs,
        grossProfit,
        operatingExp,
        ebitda,
        nonOperatingExp,
        netProfit,
      };
    };

    const current = await computeRange(fromDate, toDate, branchId);
    const prior =
      filters.compareFrom && filters.compareTo
        ? await computeRange(
            parseIsoDateStrict(filters.compareFrom),
            parseIsoDateStrict(filters.compareTo),
            branchId,
          )
        : null;

    // Non-P&L cash & deferred revenue context for clear owner education
    const contextRows = await this.prisma.$queryRaw<
      Array<{ cashInPaise: bigint; deferredBalancePaise: bigint; loanLiabilityPaise: bigint }>
    >`
      SELECT
        COALESCE(SUM(CASE WHEN a."accountType" = 'ASSET' AND (a."isCashAccount" OR a."isBankAccount" OR a.code = '1030') AND je."postingDate" >= ${fromDate}::date AND je."postingDate" <= ${toDate}::date AND je."sourceType" IN ('PAYMENT_RECEIPT', 'BANK_TRANSFER') THEN jl."debitPaise" ELSE 0 END), 0)::bigint AS "cashInPaise",
        COALESCE(SUM(CASE WHEN a.code = '2110' AND je."postingDate" <= ${toDate}::date THEN jl."creditPaise" - jl."debitPaise" ELSE 0 END), 0)::bigint AS "deferredBalancePaise",
        COALESCE(SUM(CASE WHEN a.code = '2510' AND je."postingDate" <= ${toDate}::date THEN jl."creditPaise" - jl."debitPaise" ELSE 0 END), 0)::bigint AS "loanLiabilityPaise"
      FROM "JournalLine" jl
      JOIN "JournalEntry" je ON je.id = jl."journalEntryId"
      JOIN "Account" a ON a.id = jl."accountId"
      WHERE je."legalEntityId" = ${legalEntity.id}
        AND je.status = 'POSTED'
        AND (${branchId ?? null}::text IS NULL OR jl."branchId" = ${branchId ?? null})
    `;
    const ctxRow = contextRows[0] ?? {
      cashInPaise: 0n,
      deferredBalancePaise: 0n,
      loanLiabilityPaise: 0n,
    };

    // Branch profitability comparison when entity-wide allowed
    let branchComparison: Array<{
      branchId: string;
      branchCode: string;
      branchName: string;
      recognizedRevenue: ReturnType<typeof toMoney>;
      netProfit: ReturnType<typeof toMoney>;
      netMarginPct: string | null;
    }> = [];
    if (!branchId && (!ownerCtx || ownerCtx.hasAllBranchAccess)) {
      const branches = await this.prisma.branch.findMany({
        where: { legalEntityId: legalEntity.id, status: 'ACTIVE' },
        orderBy: { name: 'asc' },
      });
      branchComparison = await Promise.all(
        branches.map(async (b) => {
          const br = await computeRange(fromDate, toDate, b.id);
          return {
            branchId: b.id,
            branchCode: b.code,
            branchName: b.name,
            recognizedRevenue: toMoney(br.revenue, cur, exp),
            netProfit: toMoney(br.netProfit, cur, exp),
            netMarginPct: MoneyHelper.calculateRatioPctString(
              br.netProfit,
              br.revenue,
            ),
          };
        }),
      );
    }

    // Monthly trend inside selected date range
    const monthlyRaw = await this.prisma.$queryRaw<
      Array<{
        ym: string;
        revenue: bigint;
        cogs: bigint;
        expenses: bigint;
      }>
    >`
      SELECT TO_CHAR(je."postingDate", 'YYYY-MM') AS ym,
             COALESCE(SUM(CASE WHEN a."accountType" = 'INCOME' THEN jl."creditPaise" - jl."debitPaise" ELSE 0 END), 0)::bigint AS revenue,
             COALESCE(SUM(CASE WHEN a."accountType" = 'COGS' THEN jl."debitPaise" - jl."creditPaise" ELSE 0 END), 0)::bigint AS cogs,
             COALESCE(SUM(CASE WHEN a."accountType" = 'EXPENSE' THEN jl."debitPaise" - jl."creditPaise" ELSE 0 END), 0)::bigint AS expenses
      FROM "JournalLine" jl
      JOIN "JournalEntry" je ON je.id = jl."journalEntryId"
      JOIN "Account" a ON a.id = jl."accountId"
      WHERE je."legalEntityId" = ${legalEntity.id}
        AND je.status = 'POSTED'
        AND je."entryType" <> 'YEAR_END_CLOSE'
        AND NOT EXISTS (
          SELECT 1 FROM "JournalReversal" jr
          JOIN "JournalEntry" orig ON orig.id = jr."originalJournalId"
          WHERE jr."reversalJournalId" = je.id AND orig."entryType" = 'YEAR_END_CLOSE'
        )
        AND je."postingDate" >= ${fromDate}::date
        AND je."postingDate" <= ${toDate}::date
        AND (${branchId ?? null}::text IS NULL OR jl."branchId" = ${branchId ?? null})
        AND a."accountType" IN ('INCOME', 'COGS', 'EXPENSE')
      GROUP BY TO_CHAR(je."postingDate", 'YYYY-MM')
      ORDER BY ym ASC
    `;

    return {
      legalEntityId: legalEntity.id,
      period: { from: fromIso, to: toIso },
      branchId: branchId ?? null,
      recognizedRevenue: toMoney(current.revenue, cur, exp),
      cogs: toMoney(current.cogs, cur, exp),
      grossProfit: toMoney(current.grossProfit, cur, exp),
      grossMarginPct: MoneyHelper.calculateRatioPctString(
        current.grossProfit,
        current.revenue,
      ),
      operatingExpenses: toMoney(current.operatingExp, cur, exp),
      ebitda: toMoney(current.ebitda, cur, exp),
      interestAndDepreciation: toMoney(current.nonOperatingExp, cur, exp),
      netProfit: toMoney(current.netProfit, cur, exp),
      netMarginPct: MoneyHelper.calculateRatioPctString(
        current.netProfit,
        current.revenue,
      ),
      priorComparison: prior
        ? {
            from: filters.compareFrom!,
            to: filters.compareTo!,
            recognizedRevenue: toMoney(prior.revenue, cur, exp),
            netProfit: toMoney(prior.netProfit, cur, exp),
            revenueVariancePct: MoneyHelper.calculateVariancePctString(
              current.revenue,
              prior.revenue,
            ),
            netProfitVariancePct: MoneyHelper.calculateVariancePctString(
              current.netProfit,
              prior.netProfit,
            ),
          }
        : null,
      nonProfitBalanceSheetContext: {
        unearnedDeferredRevenue: toMoney(BigInt(ctxRow.deferredBalancePaise), cur, exp),
        outstandingLoanLiability: toMoney(BigInt(ctxRow.loanLiabilityPaise), cur, exp),
        periodReceiptsIntoLiquid: toMoney(BigInt(ctxRow.cashInPaise), cur, exp),
        explanation:
          'Recognized Revenue and Net Profit follow accrual accounting from GL accounts 4xxx-6xxx. Unearned membership prepayments (2110), internal bank transfers, loan proceeds (2510), and loan principal repayments never inflate or reduce P&L profit.',
      },
      monthlySeries: monthlyRaw.map((m) => {
        const rev = BigInt(m.revenue);
        const cg = BigInt(m.cogs);
        const ex = BigInt(m.expenses);
        const np = rev - cg - ex;
        return {
          month: m.ym,
          recognizedRevenue: toMoney(rev, cur, exp),
          cogs: toMoney(cg, cur, exp),
          expenses: toMoney(ex, cur, exp),
          netProfit: toMoney(np, cur, exp),
          netMarginPct: MoneyHelper.calculateRatioPctString(np, rev),
        };
      }),
      branchComparison,
    };
  }

  private expenseInclude() {
    return {
      category: { select: { id: true, code: true, name: true, classification: true } },
      account: { select: { id: true, code: true, name: true } },
      branch: { select: { id: true, code: true, name: true } },
      financialAccount: { select: { id: true, name: true } },
      payableDocument: {
        select: {
          id: true,
          documentNumber: true,
          status: true,
          paidPaise: true,
          outstandingPaise: true,
        },
      },
      attachment: {
        select: { id: true, originalFileName: true, mimeType: true, sizeBytes: true },
      },
    };
  }

  private serializeExpense(
    e: {
      id: string;
      draftNumber: string;
      expenseNumber: string | null;
      status: string;
      isPaid: boolean;
      paymentMethod: string | null;
      payeeName: string;
      description: string;
      expenseDate: Date;
      postingDate: Date;
      dueDate: Date | null;
      subtotalPaise: bigint;
      taxPaise: bigint;
      totalAmountPaise: bigint;
      journalEntryId: string | null;
      reversalJournalId: string | null;
      rejectedReason: string | null;
      category: { id: string; code: string; name: string; classification: string };
      account: { id: string; code: string; name: string };
      branch: { id: string; code: string; name: string };
      financialAccount: { id: string; name: string } | null;
      payableDocument: {
        id: string;
        documentNumber: string;
        status: string;
        paidPaise: bigint;
        outstandingPaise: bigint;
      } | null;
      attachment: {
        id: string;
        originalFileName: string;
        mimeType: string;
        sizeBytes: number;
      } | null;
      createdAt: Date;
    },
    cur: string,
    exp: number,
  ) {
    return {
      id: e.id,
      draftNumber: e.draftNumber,
      expenseNumber: e.expenseNumber,
      status: e.status,
      isPaid: e.isPaid,
      paymentMethod: e.paymentMethod,
      payeeName: e.payeeName,
      description: e.description,
      expenseDate: formatDateIso(e.expenseDate),
      postingDate: formatDateIso(e.postingDate),
      dueDate: e.dueDate ? formatDateIso(e.dueDate) : null,
      subtotal: toMoney(e.subtotalPaise, cur, exp),
      tax: toMoney(e.taxPaise, cur, exp),
      totalAmount: toMoney(e.totalAmountPaise, cur, exp),
      journalEntryId: e.journalEntryId,
      reversalJournalId: e.reversalJournalId,
      rejectedReason: e.rejectedReason,
      category: e.category,
      account: e.account,
      branch: e.branch,
      financialAccount: e.financialAccount,
      payableDocument: e.payableDocument
        ? {
            id: e.payableDocument.id,
            documentNumber: e.payableDocument.documentNumber,
            status: e.payableDocument.status,
            paid: toMoney(e.payableDocument.paidPaise, cur, exp),
            outstanding: toMoney(e.payableDocument.outstandingPaise, cur, exp),
          }
        : null,
      attachment: e.attachment,
      createdAt: e.createdAt.toISOString(),
    };
  }
}
