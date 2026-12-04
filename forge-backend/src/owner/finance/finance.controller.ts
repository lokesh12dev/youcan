import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Header,
  Param,
  Patch,
  Post,
  Query,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Response } from 'express';
import {
  AuthenticatedUser,
  CurrentUser,
  OwnerConsoleOnly,
  Phase2Only,
} from '../../auth/decorators';
import {
  BranchScopeFrom,
  OrgScopeFrom,
  OwnerContext,
  OwnerResolvedContext,
  RequireOwnerPermissions,
} from '../rbac/owner-rbac.decorator';
import { OwnerRbacGuard } from '../rbac/owner-rbac.guard';
import { AttachmentsService } from './attachments.service';
import { BankingService } from './banking.service';
import { BillingService } from './billing.service';
import { ClientsPlansService } from './clients-plans.service';
import { AgingBucketKey, DebtService } from './debt.service';
import { ExpensesBudgetsService } from './expenses-budgets.service';
import {
  AllocatePaymentDto,
  CreateBankAccountDto,
  CreateBudgetDto,
  CreateCashTransferDto,
  CreateCommitmentDto,
  CreateCreditNoteDto,
  CreateCustomerDto,
  CreateExpenseDto,
  CreateInvoiceDto,
  CreateLoanDto,
  CreateMembershipContractDto,
  CreateMembershipPlanDto,
  CreateReconciliationMatchDto,
  CreateRecurringExpenseDto,
  CreateRefundDto,
  CreateSupplierDto,
  FinalizeReconciliationDto,
  ImportBankStatementDto,
  InvoiceUpiQrDto,
  ReasonOnlyDto,
  RecognizeRevenueDto,
  RecordBankCashEventDto,
  UpdateBudgetDto,
  RecordLoanRepaymentDto,
  RecordPaymentDto,
  ReversalWithDateDto,
  SandboxWebhookTestDto,
  SettlePayableDto,
  UnmatchReconciliationDto,
  UpdateBankAccountDto,
  UpdateCustomerDto,
  UpsertPaymentProviderDto,
  VerifyPaymentDto,
} from './finance.dto';
import { PaymentAdapterService } from './payment-adapter.service';

@Controller('owner/organizations/:orgId/finance')
@Phase2Only()
@OwnerConsoleOnly()
@UseGuards(OwnerRbacGuard)
@OrgScopeFrom('params', 'orgId')
export class FinanceController {
  constructor(
    private readonly attachmentsService: AttachmentsService,
    private readonly bankingService: BankingService,
    private readonly debtService: DebtService,
    private readonly expensesService: ExpensesBudgetsService,
    private readonly clientsService: ClientsPlansService,
    private readonly billingService: BillingService,
    private readonly paymentAdapterService: PaymentAdapterService,
  ) {}

  // ==================== PRIVATE ATTACHMENTS ====================

  @Post('attachments')
  @RequireOwnerPermissions('ATTACHMENT_READ', 'EXPENSE_SUBMIT')
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: 5 * 1024 * 1024 } }),
  )
  uploadAttachment(
    @Param('orgId') orgId: string,
    @CurrentUser() user: AuthenticatedUser,
    @UploadedFile()
    file:
      | { originalname: string; mimetype: string; buffer: Buffer }
      | undefined,
    @Query('legalEntityId') legalEntityId?: string,
  ) {
    if (!file) {
      throw new BadRequestException('Multipart field "file" is required.');
    }
    return this.attachmentsService.uploadAttachment(
      orgId,
      user.userId,
      {
        originalName: file.originalname,
        mimeType: file.mimetype,
        buffer: file.buffer,
      },
      legalEntityId,
    );
  }

  @Get('attachments/:attachmentId')
  @RequireOwnerPermissions('ATTACHMENT_READ')
  async downloadAttachment(
    @Param('orgId') orgId: string,
    @Param('attachmentId') attachmentId: string,
    @Res() res: Response,
  ) {
    const { attachment, buffer } =
      await this.attachmentsService.getAuthorizedAttachmentContent(
        orgId,
        attachmentId,
      );
    res.setHeader('Content-Type', attachment.mimeType);
    res.setHeader(
      'Content-Disposition',
      `inline; filename="${attachment.originalFileName}"`,
    );
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-store');
    res.send(buffer);
  }

  // ==================== BANKING, CASH TRANSFERS & RECONCILIATION ====================

  @Get('banking/accounts')
  @RequireOwnerPermissions('TRANSACTIONS_READ')
  listBankAccounts(
    @Param('orgId') orgId: string,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Query('legalEntityId') legalEntityId?: string,
    @Query('branchId') branchId?: string,
  ) {
    return this.bankingService.listAccounts(orgId, legalEntityId, branchId, ctx);
  }

  @Post('banking/accounts')
  @RequireOwnerPermissions('BANK_ACCOUNT_MANAGE')
  @BranchScopeFrom('body', 'branchId', true)
  createBankAccount(
    @Param('orgId') orgId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateBankAccountDto,
  ) {
    return this.bankingService.createBankAccount(orgId, user.userId, dto);
  }

  @Patch('banking/accounts/:accountId')
  @RequireOwnerPermissions('BANK_ACCOUNT_MANAGE')
  updateBankAccount(
    @Param('orgId') orgId: string,
    @Param('accountId') accountId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdateBankAccountDto,
  ) {
    return this.bankingService.updateBankAccount(
      orgId,
      user.userId,
      accountId,
      dto,
    );
  }

  @Get('banking/transfers')
  @RequireOwnerPermissions('TRANSACTIONS_READ')
  listTransfers(
    @Param('orgId') orgId: string,
    @Query('legalEntityId') legalEntityId?: string,
    @Query('limit') limit?: string,
  ) {
    return this.bankingService.listTransfers(
      orgId,
      legalEntityId,
      limit ? Number(limit) : 50,
    );
  }

  @Post('banking/transfers')
  @RequireOwnerPermissions('BANK_TRANSFER')
  createCashTransfer(
    @Param('orgId') orgId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateCashTransferDto,
  ) {
    return this.bankingService.createCashTransfer(orgId, user.userId, dto);
  }

  @Post('banking/cash-events')
  @RequireOwnerPermissions('BANK_ACCOUNT_MANAGE')
  @BranchScopeFrom('body', 'branchId', true)
  recordCashEvent(
    @Param('orgId') orgId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: RecordBankCashEventDto,
  ) {
    return this.bankingService.recordCashEvent(orgId, user.userId, dto);
  }

  @Get('transactions')
  @RequireOwnerPermissions('TRANSACTIONS_READ')
  listTransactions(
    @Param('orgId') orgId: string,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Query('legalEntityId') legalEntityId?: string,
    @Query('financialAccountId') financialAccountId?: string,
    @Query('branchId') branchId?: string,
    @Query('direction') direction?: 'IN' | 'OUT' | 'TRANSFER' | 'ALL',
    @Query('sourceType') sourceType?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('q') q?: string,
    @Query('limit') limit?: string,
    @Query('offset') offset?: string,
  ) {
    return this.bankingService.listTransactions(
      orgId,
      {
        legalEntityId,
        financialAccountId,
        branchId,
        direction,
        sourceType,
        from,
        to,
        q,
        limit: limit ? Number(limit) : undefined,
        offset: offset ? Number(offset) : undefined,
      },
      ctx,
    );
  }

  @Get('transactions/export.csv')
  @RequireOwnerPermissions('TRANSACTIONS_READ')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  async exportTransactionsCsv(
    @Param('orgId') orgId: string,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Res() res: Response,
    @Query('legalEntityId') legalEntityId?: string,
    @Query('financialAccountId') financialAccountId?: string,
    @Query('branchId') branchId?: string,
    @Query('direction') direction?: 'IN' | 'OUT' | 'TRANSFER' | 'ALL',
    @Query('sourceType') sourceType?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('q') q?: string,
  ) {
    const csv = await this.bankingService.exportTransactionsCsv(
      orgId,
      {
        legalEntityId,
        financialAccountId,
        branchId,
        direction,
        sourceType,
        from,
        to,
        q,
      },
      ctx,
    );
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="forge-finance-transactions.csv"',
    );
    res.send(csv);
  }

  @Post('banking/statements/import')
  @RequireOwnerPermissions('BANK_STATEMENT_IMPORT')
  importStatementCsv(
    @Param('orgId') orgId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: ImportBankStatementDto,
  ) {
    return this.bankingService.importBankStatementCsv(orgId, user.userId, dto);
  }

  @Get('banking/reconciliation/workspace')
  @RequireOwnerPermissions('TRANSACTIONS_READ')
  getReconciliationWorkspace(
    @Param('orgId') orgId: string,
    @Query('financialAccountId') financialAccountId: string,
    @Query('legalEntityId') legalEntityId?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    if (!financialAccountId) {
      throw new BadRequestException('financialAccountId query parameter is required.');
    }
    return this.bankingService.getReconciliationWorkspace(
      orgId,
      financialAccountId,
      legalEntityId,
      from,
      to,
    );
  }

  @Post('banking/reconciliation/match')
  @RequireOwnerPermissions('BANK_RECONCILE')
  createReconMatch(
    @Param('orgId') orgId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateReconciliationMatchDto,
  ) {
    return this.bankingService.createReconciliationMatch(orgId, user.userId, dto);
  }

  @Post('banking/reconciliation/matches/:matchId/unmatch')
  @RequireOwnerPermissions('BANK_RECONCILE')
  unmatchReconMatch(
    @Param('orgId') orgId: string,
    @Param('matchId') matchId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UnmatchReconciliationDto,
  ) {
    return this.bankingService.unmatchReconciliation(
      orgId,
      user.userId,
      matchId,
      dto,
    );
  }

  @Post('banking/reconciliation/finalize')
  @RequireOwnerPermissions('BANK_RECONCILE')
  finalizeRecon(
    @Param('orgId') orgId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: FinalizeReconciliationDto,
  ) {
    return this.bankingService.finalizeReconciliation(orgId, user.userId, dto);
  }

  // ==================== DEBT CENTER, PAYABLES & LOANS ====================

  @Get('debt/overview')
  @RequireOwnerPermissions('DEBT_READ')
  getDebtOverview(
    @Param('orgId') orgId: string,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Query('legalEntityId') legalEntityId?: string,
    @Query('asOf') asOf?: string,
    @Query('branchId') branchId?: string,
  ) {
    return this.debtService.getDebtOverview(
      orgId,
      legalEntityId,
      asOf,
      branchId,
      ctx,
    );
  }

  @Get('debt/receivables')
  @RequireOwnerPermissions('DEBT_READ')
  listReceivables(
    @Param('orgId') orgId: string,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Query('legalEntityId') legalEntityId?: string,
    @Query('branchId') branchId?: string,
    @Query('asOf') asOf?: string,
    @Query('customerId') customerId?: string,
    @Query('overdueOnly') overdueOnly?: string,
    @Query('agingBucket') agingBucket?: AgingBucketKey,
  ) {
    return this.debtService.listReceivables(
      orgId,
      {
        legalEntityId,
        branchId,
        asOf,
        customerId,
        overdueOnly: overdueOnly === 'true',
        agingBucket,
      },
      ctx,
    );
  }

  @Get('debt/payables')
  @RequireOwnerPermissions('DEBT_READ')
  listPayables(
    @Param('orgId') orgId: string,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Query('legalEntityId') legalEntityId?: string,
    @Query('branchId') branchId?: string,
    @Query('asOf') asOf?: string,
    @Query('overdueOnly') overdueOnly?: string,
    @Query('status') status?: string,
  ) {
    return this.debtService.listPayables(
      orgId,
      {
        legalEntityId,
        branchId,
        asOf,
        overdueOnly: overdueOnly === 'true',
        status,
      },
      ctx,
    );
  }

  @Post('debt/payables/:payableId/settle')
  @RequireOwnerPermissions('EXPENSE_POST')
  settlePayable(
    @Param('orgId') orgId: string,
    @Param('payableId') payableId: string,
    @CurrentUser() user: AuthenticatedUser,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Body() dto: SettlePayableDto,
  ) {
    return this.debtService.settlePayable(
      orgId,
      user.userId,
      payableId,
      dto,
      ctx,
    );
  }

  @Get('loans')
  @RequireOwnerPermissions('DEBT_READ')
  listLoans(
    @Param('orgId') orgId: string,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Query('legalEntityId') legalEntityId?: string,
    @Query('asOf') asOf?: string,
    @Query('branchId') branchId?: string,
  ) {
    return this.debtService.listLoans(
      orgId,
      legalEntityId,
      asOf,
      branchId,
      ctx,
    );
  }

  @Post('loans')
  @RequireOwnerPermissions('LOAN_MANAGE')
  @BranchScopeFrom('body', 'branchId', true)
  createLoan(
    @Param('orgId') orgId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateLoanDto,
  ) {
    return this.debtService.createLoan(orgId, user.userId, dto);
  }

  @Get('loans/:loanId')
  @RequireOwnerPermissions('DEBT_READ')
  getLoan(@Param('orgId') orgId: string, @Param('loanId') loanId: string) {
    return this.debtService.getLoan(orgId, loanId);
  }

  @Post('loans/:loanId/repayments')
  @RequireOwnerPermissions('LOAN_MANAGE')
  recordLoanRepayment(
    @Param('orgId') orgId: string,
    @Param('loanId') loanId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: RecordLoanRepaymentDto,
  ) {
    return this.debtService.recordRepayment(orgId, user.userId, loanId, dto);
  }

  // ==================== EXPENSES, RECURRING, BUDGETS & PROFIT TRACKER ====================

  @Get('expenses/categories')
  @RequireOwnerPermissions('DEBT_READ')
  listExpenseCategories(
    @Param('orgId') orgId: string,
    @Query('legalEntityId') legalEntityId?: string,
  ) {
    return this.expensesService.listExpenseCategories(orgId, legalEntityId);
  }

  @Get('suppliers')
  @RequireOwnerPermissions('DEBT_READ')
  listSuppliers(
    @Param('orgId') orgId: string,
    @Query('legalEntityId') legalEntityId?: string,
  ) {
    return this.expensesService.listSuppliers(orgId, legalEntityId);
  }

  @Post('suppliers')
  @RequireOwnerPermissions('EXPENSE_SUBMIT')
  createSupplier(
    @Param('orgId') orgId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateSupplierDto,
  ) {
    return this.expensesService.createSupplier(orgId, user.userId, dto);
  }

  @Get('suppliers/:supplierId/ledger')
  @RequireOwnerPermissions('DEBT_READ')
  supplierLedger(
    @OwnerContext() scope: OwnerResolvedContext,
    @Param('supplierId') supplierId: string,
    @Query('branchId') branchId?: string,
    @Query('asOf') asOf?: string,
    @Query('after') after?: string,
    @Query('limit') limit?: string,
  ) {
    return this.debtService.supplierLedger(scope, supplierId, {
      branchId, asOf, after, limit: limit === undefined ? undefined : Number(limit),
    });
  }

  @Get('expenses')
  @RequireOwnerPermissions('DEBT_READ')
  listExpenses(
    @Param('orgId') orgId: string,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Query('legalEntityId') legalEntityId?: string,
    @Query('branchId') branchId?: string,
    @Query('status') status?: string,
    @Query('categoryId') categoryId?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('q') q?: string,
  ) {
    return this.expensesService.listExpenses(
      orgId,
      { legalEntityId, branchId, status, categoryId, from, to, q },
      ctx,
    );
  }

  @Post('expenses')
  @RequireOwnerPermissions('EXPENSE_SUBMIT')
  @BranchScopeFrom('body', 'branchId', false)
  createExpense(
    @Param('orgId') orgId: string,
    @CurrentUser() user: AuthenticatedUser,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Body() dto: CreateExpenseDto,
  ) {
    return this.expensesService.createExpense(orgId, user.userId, dto, ctx);
  }

  @Post('expenses/:expenseId/submit')
  @RequireOwnerPermissions('EXPENSE_SUBMIT')
  submitExpense(
    @Param('orgId') orgId: string,
    @Param('expenseId') expenseId: string,
    @CurrentUser() user: AuthenticatedUser,
    @OwnerContext() ctx: OwnerResolvedContext,
  ) {
    return this.expensesService.submitExpense(orgId, user.userId, expenseId, ctx);
  }

  @Post('expenses/:expenseId/post')
  @RequireOwnerPermissions('EXPENSE_APPROVE', 'EXPENSE_POST')
  approveAndPostExpense(
    @Param('orgId') orgId: string,
    @Param('expenseId') expenseId: string,
    @CurrentUser() user: AuthenticatedUser,
    @OwnerContext() ctx: OwnerResolvedContext,
  ) {
    return this.expensesService.approveAndPostExpense(
      orgId,
      user.userId,
      expenseId,
      ctx,
    );
  }

  @Post('expenses/:expenseId/reject')
  @RequireOwnerPermissions('EXPENSE_APPROVE')
  rejectExpense(
    @Param('orgId') orgId: string,
    @Param('expenseId') expenseId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: ReasonOnlyDto,
  ) {
    return this.expensesService.rejectExpense(
      orgId,
      user.userId,
      expenseId,
      dto.reason,
    );
  }

  @Post('expenses/:expenseId/reverse')
  @RequireOwnerPermissions('EXPENSE_POST')
  reverseExpense(
    @Param('orgId') orgId: string,
    @Param('expenseId') expenseId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: ReversalWithDateDto,
  ) {
    return this.expensesService.reverseExpense(
      orgId,
      user.userId,
      expenseId,
      dto.reversalDate,
      dto.reason,
    );
  }

  @Get('expenses/recurring')
  @RequireOwnerPermissions('DEBT_READ')
  listRecurringTemplates(
    @Param('orgId') orgId: string,
    @Query('legalEntityId') legalEntityId?: string,
  ) {
    return this.expensesService.listRecurringTemplates(orgId, legalEntityId);
  }

  @Post('expenses/recurring')
  @RequireOwnerPermissions('EXPENSE_SUBMIT')
  @BranchScopeFrom('body', 'branchId', false)
  createRecurringTemplate(
    @Param('orgId') orgId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateRecurringExpenseDto,
  ) {
    return this.expensesService.createRecurringTemplate(orgId, user.userId, dto);
  }

  @Post('expenses/recurring/:templateId/generate-draft')
  @RequireOwnerPermissions('EXPENSE_SUBMIT')
  generateRecurringDraft(
    @Param('orgId') orgId: string,
    @Param('templateId') templateId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.expensesService.generateDraftFromRecurringTemplate(
      orgId,
      user.userId,
      templateId,
    );
  }

  @Get('budgets')
  @RequireOwnerPermissions('DEBT_READ')
  listBudgets(
    @Param('orgId') orgId: string,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Query('legalEntityId') legalEntityId?: string,
    @Query('status') status?: string,
  ) {
    return this.expensesService.listBudgets(orgId, legalEntityId, status, ctx);
  }

  @Post('budgets')
  @RequireOwnerPermissions('BUDGET_MANAGE')
  createBudget(
    @Param('orgId') orgId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateBudgetDto,
  ) {
    return this.expensesService.createBudget(orgId, user.userId, dto);
  }

  @Patch('budgets/:budgetId')
  @RequireOwnerPermissions('BUDGET_MANAGE')
  updateBudget(
    @Param('orgId') orgId: string,
    @Param('budgetId') budgetId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdateBudgetDto,
  ) {
    return this.expensesService.updateBudget(orgId, user.userId, budgetId, dto);
  }

  @Post('budgets/:budgetId/archive')
  @RequireOwnerPermissions('BUDGET_MANAGE')
  archiveBudget(
    @Param('orgId') orgId: string,
    @Param('budgetId') budgetId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() body?: { reason?: string },
  ) {
    return this.expensesService.archiveBudget(
      orgId,
      user.userId,
      budgetId,
      body?.reason,
    );
  }

  @Get('budgets/:budgetId/variance')
  @RequireOwnerPermissions('DEBT_READ')
  getBudgetVariance(
    @Param('orgId') orgId: string,
    @Param('budgetId') budgetId: string,
  ) {
    return this.expensesService.getBudgetVariance(orgId, budgetId);
  }

  @Get('performance/profit-tracker')
  @RequireOwnerPermissions('ACCOUNTING_READ')
  getProfitTracker(
    @Param('orgId') orgId: string,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Query('legalEntityId') legalEntityId?: string,
    @Query('branchId') branchId?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('compareFrom') compareFrom?: string,
    @Query('compareTo') compareTo?: string,
  ) {
    return this.expensesService.getProfitTracker(
      orgId,
      { legalEntityId, branchId, from, to, compareFrom, compareTo },
      ctx,
    );
  }

  // ==================== CUSTOMERS, MEMBERSHIP PLANS & CONTRACTS ====================

  @Get('customers/check-duplicate-phone')
  @RequireOwnerPermissions('CUSTOMER_READ')
  checkDuplicatePhone(
    @Param('orgId') orgId: string,
    @Query('phone') phone: string,
  ) {
    return this.clientsService.checkDuplicatePhone(orgId, phone || '');
  }

  @Get('customers')
  @RequireOwnerPermissions('CUSTOMER_READ')
  listCustomers(
    @Param('orgId') orgId: string,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Query('branchId') branchId?: string,
    @Query('status') status?: string,
    @Query('q') q?: string,
  ) {
    return this.clientsService.listCustomers(
      orgId,
      { branchId, status, q },
      ctx,
    );
  }

  @Post('customers')
  @RequireOwnerPermissions('CUSTOMER_CREATE')
  @BranchScopeFrom('body', 'homeBranchId', true)
  createCustomer(
    @Param('orgId') orgId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateCustomerDto,
  ) {
    return this.clientsService.createCustomer(orgId, user.userId, dto);
  }

  @Patch('customers/:customerId')
  @RequireOwnerPermissions('CUSTOMER_UPDATE')
  updateCustomer(
    @Param('orgId') orgId: string,
    @Param('customerId') customerId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdateCustomerDto,
  ) {
    return this.clientsService.updateCustomer(
      orgId,
      user.userId,
      customerId,
      dto,
    );
  }

  @Get('customers/:customerId/360')
  @RequireOwnerPermissions('CUSTOMER_READ')
  getCustomer360(
    @Param('orgId') orgId: string,
    @Param('customerId') customerId: string,
    @OwnerContext() ctx: OwnerResolvedContext,
  ) {
    return this.clientsService.getCustomer360(orgId, customerId, ctx);
  }

  @Post('customers/:customerId/commitments')
  @RequireOwnerPermissions('CUSTOMER_UPDATE')
  addCommitment(
    @Param('orgId') orgId: string,
    @Param('customerId') customerId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateCommitmentDto,
  ) {
    return this.clientsService.addCommitment(
      orgId,
      user.userId,
      customerId,
      dto,
    );
  }

  @Get('membership-plans')
  @RequireOwnerPermissions('BILLING_READ')
  listMembershipPlans(
    @Param('orgId') orgId: string,
    @Query('legalEntityId') legalEntityId?: string,
  ) {
    return this.clientsService.listMembershipPlans(orgId, legalEntityId);
  }

  @Post('membership-plans')
  @RequireOwnerPermissions('PLAN_MANAGE')
  @BranchScopeFrom('body', 'branchId', true)
  createMembershipPlan(
    @Param('orgId') orgId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateMembershipPlanDto,
  ) {
    return this.clientsService.createMembershipPlan(orgId, user.userId, dto);
  }

  @Get('membership-contracts')
  @RequireOwnerPermissions('BILLING_READ')
  listMembershipContracts(
    @Param('orgId') orgId: string,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Query('legalEntityId') legalEntityId?: string,
    @Query('branchId') branchId?: string,
    @Query('status') status?: string,
  ) {
    return this.clientsService.listMembershipContracts(
      orgId,
      { legalEntityId, branchId, status },
      ctx,
    );
  }

  @Post('membership-contracts')
  @RequireOwnerPermissions('BILLING_WRITE')
  @BranchScopeFrom('body', 'branchId', false)
  createMembershipContract(
    @Param('orgId') orgId: string,
    @CurrentUser() user: AuthenticatedUser,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Body() dto: CreateMembershipContractDto,
  ) {
    return this.clientsService.createMembershipContract(
      orgId,
      user.userId,
      dto,
      ctx,
    );
  }

  // ==================== BILLING: INVOICES, REV SCHEDULES, PAYMENTS, CN, REFUNDS ====================

  @Get('invoices')
  @RequireOwnerPermissions('BILLING_READ')
  listInvoices(
    @Param('orgId') orgId: string,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Query('legalEntityId') legalEntityId?: string,
    @Query('branchId') branchId?: string,
    @Query('status') status?: string,
    @Query('paymentStatus') paymentStatus?: string,
    @Query('customerId') customerId?: string,
    @Query('q') q?: string,
  ) {
    return this.billingService.listInvoices(
      orgId,
      { legalEntityId, branchId, status, paymentStatus, customerId, q },
      ctx,
    );
  }

  @Post('invoices')
  @RequireOwnerPermissions('INVOICE_CREATE')
  @BranchScopeFrom('body', 'branchId', false)
  createInvoice(
    @Param('orgId') orgId: string,
    @CurrentUser() user: AuthenticatedUser,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Body() dto: CreateInvoiceDto,
  ) {
    return this.billingService.createInvoice(orgId, user.userId, dto, ctx);
  }

  @Get('invoices/:invoiceId')
  @RequireOwnerPermissions('BILLING_READ')
  getInvoice(
    @Param('orgId') orgId: string,
    @Param('invoiceId') invoiceId: string,
  ) {
    return this.billingService.getInvoice(orgId, invoiceId);
  }

  @Post('invoices/:invoiceId/post')
  @RequireOwnerPermissions('INVOICE_POST')
  postInvoice(
    @Param('orgId') orgId: string,
    @Param('invoiceId') invoiceId: string,
    @CurrentUser() user: AuthenticatedUser,
    @OwnerContext() ctx: OwnerResolvedContext,
  ) {
    return this.billingService.postInvoice(orgId, user.userId, invoiceId, ctx);
  }

  @Post('invoices/:invoiceId/cancel')
  @RequireOwnerPermissions('INVOICE_POST')
  cancelInvoice(
    @Param('orgId') orgId: string,
    @Param('invoiceId') invoiceId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: ReversalWithDateDto,
  ) {
    return this.billingService.cancelInvoice(
      orgId,
      user.userId,
      invoiceId,
      dto.reversalDate,
      dto.reason,
    );
  }

  @Get('invoices/:invoiceId/pdf')
  @RequireOwnerPermissions('BILLING_READ')
  async downloadInvoicePdf(
    @Param('orgId') orgId: string,
    @Param('invoiceId') invoiceId: string,
    @Res() res: Response,
  ) {
    const { fileName, buffer } = await this.billingService.getInvoicePdf(
      orgId,
      invoiceId,
    );
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(buffer);
  }

  @Post('invoices/:invoiceId/upi-qr')
  @RequireOwnerPermissions('BILLING_READ')
  generateUpiQr(
    @Param('orgId') orgId: string,
    @Param('invoiceId') invoiceId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: InvoiceUpiQrDto,
  ) {
    return this.billingService.generateInvoiceUpiQr(
      orgId,
      user.userId,
      invoiceId,
      dto.financialAccountId,
    );
  }

  @Post('invoices/:invoiceId/whatsapp-notice')
  @RequireOwnerPermissions('BILLING_READ')
  sendWhatsappNotice(
    @Param('orgId') orgId: string,
    @Param('invoiceId') invoiceId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.billingService.sendInvoiceWhatsappNotice(
      orgId,
      user.userId,
      invoiceId,
    );
  }

  @Get('revenue-schedules')
  @RequireOwnerPermissions('BILLING_READ')
  listRevenueSchedules(
    @Param('orgId') orgId: string,
    @Query('legalEntityId') legalEntityId?: string,
  ) {
    return this.billingService.listRevenueSchedules(orgId, legalEntityId);
  }

  @Post('revenue-schedules/recognize')
  @RequireOwnerPermissions('REVENUE_RECOG_RUN')
  recognizeRevenue(
    @Param('orgId') orgId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: RecognizeRevenueDto,
  ) {
    return this.billingService.recognizeDueInstallments(orgId, user.userId, dto);
  }

  @Get('payments')
  @RequireOwnerPermissions('BILLING_READ')
  listPayments(
    @Param('orgId') orgId: string,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Query('legalEntityId') legalEntityId?: string,
    @Query('branchId') branchId?: string,
    @Query('status') status?: string,
    @Query('customerId') customerId?: string,
  ) {
    return this.billingService.listPayments(
      orgId,
      { legalEntityId, branchId, status, customerId },
      ctx,
    );
  }

  @Post('payments')
  @RequireOwnerPermissions('PAYMENT_RECORD')
  @BranchScopeFrom('body', 'branchId', false)
  recordPayment(
    @Param('orgId') orgId: string,
    @CurrentUser() user: AuthenticatedUser,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Body() dto: RecordPaymentDto,
  ) {
    return this.billingService.recordPayment(orgId, user.userId, dto, ctx);
  }

  @Post('payments/:paymentId/verify')
  @RequireOwnerPermissions('PAYMENT_VERIFY')
  verifyPayment(
    @Param('orgId') orgId: string,
    @Param('paymentId') paymentId: string,
    @CurrentUser() user: AuthenticatedUser,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Body() dto: VerifyPaymentDto,
  ) {
    return this.billingService.verifyAndPostPayment(
      orgId,
      user.userId,
      paymentId,
      dto,
      ctx,
    );
  }

  @Post('payments/:paymentId/allocate')
  @RequireOwnerPermissions('PAYMENT_ALLOCATE')
  allocateAdvance(
    @Param('orgId') orgId: string,
    @Param('paymentId') paymentId: string,
    @CurrentUser() user: AuthenticatedUser,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Body() dto: AllocatePaymentDto,
  ) {
    return this.billingService.allocateAdvanceToInvoices(
      orgId,
      user.userId,
      paymentId,
      dto,
      ctx,
    );
  }

  @Get('payments/:paymentId/receipt.pdf')
  @RequireOwnerPermissions('BILLING_READ')
  async downloadReceiptPdf(
    @Param('orgId') orgId: string,
    @Param('paymentId') paymentId: string,
    @Res() res: Response,
  ) {
    const { fileName, buffer } = await this.billingService.getReceiptPdf(
      orgId,
      paymentId,
    );
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(buffer);
  }

  @Get('credit-notes')
  @RequireOwnerPermissions('BILLING_READ')
  listCreditNotes(
    @Param('orgId') orgId: string,
    @Query('legalEntityId') legalEntityId?: string,
  ) {
    return this.billingService.listCreditNotes(orgId, legalEntityId);
  }

  @Post('credit-notes')
  @RequireOwnerPermissions('CREDIT_NOTE_APPROVE')
  @BranchScopeFrom('body', 'branchId', false)
  createCreditNote(
    @Param('orgId') orgId: string,
    @CurrentUser() user: AuthenticatedUser,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Body() dto: CreateCreditNoteDto,
  ) {
    return this.billingService.createCreditNote(orgId, user.userId, dto, ctx);
  }

  @Post('credit-notes/:creditNoteId/post')
  @RequireOwnerPermissions('CREDIT_NOTE_APPROVE')
  postCreditNote(
    @Param('orgId') orgId: string,
    @Param('creditNoteId') creditNoteId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.billingService.postCreditNote(orgId, user.userId, creditNoteId);
  }

  @Get('refunds')
  @RequireOwnerPermissions('BILLING_READ')
  listRefunds(
    @Param('orgId') orgId: string,
    @Query('legalEntityId') legalEntityId?: string,
  ) {
    return this.billingService.listRefunds(orgId, legalEntityId);
  }

  @Post('refunds')
  @RequireOwnerPermissions('REFUND_APPROVE')
  @BranchScopeFrom('body', 'branchId', false)
  createRefund(
    @Param('orgId') orgId: string,
    @CurrentUser() user: AuthenticatedUser,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Body() dto: CreateRefundDto,
  ) {
    return this.billingService.createRefund(orgId, user.userId, dto, ctx);
  }

  @Post('refunds/:refundId/post')
  @RequireOwnerPermissions('REFUND_APPROVE')
  postRefund(
    @Param('orgId') orgId: string,
    @Param('refundId') refundId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.billingService.postRefund(orgId, user.userId, refundId);
  }

  // ==================== PAYMENT PROVIDERS (SANDBOX-ONLY BOUNDARY) ====================

  @Get('payment-providers')
  @RequireOwnerPermissions('BILLING_READ')
  listPaymentProviders(
    @Param('orgId') orgId: string,
    @Query('legalEntityId') legalEntityId?: string,
  ) {
    return this.paymentAdapterService.listConfigs(orgId, legalEntityId);
  }

  @Post('payment-providers')
  @RequireOwnerPermissions('BANK_ACCOUNT_MANAGE')
  upsertPaymentProvider(
    @Param('orgId') orgId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpsertPaymentProviderDto,
  ) {
    return this.paymentAdapterService.upsertConfig(orgId, user.userId, dto);
  }

  @Post('payment-providers/sandbox-webhook')
  @RequireOwnerPermissions('PAYMENT_VERIFY')
  testSandboxWebhook(
    @Param('orgId') orgId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: SandboxWebhookTestDto,
  ) {
    return this.paymentAdapterService.ingestSandboxWebhookEvent(
      orgId,
      user.userId,
      dto,
    );
  }
}
