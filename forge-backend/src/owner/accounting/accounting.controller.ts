import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Param,
  Patch,
  Post,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import { Response } from 'express';
import {
  AuthenticatedUser,
  CurrentUser,
  OwnerConsoleOnly,
  Phase2Only,
} from '../../auth/decorators';
import {
  OrgScopeFrom,
  OwnerContext,
  OwnerResolvedContext,
  RequireOwnerPermissions,
} from '../rbac/owner-rbac.decorator';
import { OwnerRbacGuard } from '../rbac/owner-rbac.guard';
import { AccountingDemoSeedService } from './accounting-demo-seed.service';
import { AccountingReportsService } from './accounting-reports.service';
import { AccountingSetupService } from './accounting-setup.service';
import {
  CreateAccountDto,
  CreateFiscalYearDto,
  CreateJournalDto,
  CreateOpeningBalanceDto,
  CreateTaxCodeDto,
  InitializeAccountingDto,
  PeriodActionReasonDto,
  RejectJournalDto,
  ReportExportKind,
  ReverseJournalDto,
  UpdateAccountDto,
  UpdateAccountingSettingsDto,
  UpdateJournalDto,
} from './accounting.dto';
import { FiscalPeriodService } from './fiscal-period.service';
import { JournalEngineService } from './journal-engine.service';
import { OpeningBalanceService } from './opening-balance.service';

@Controller('owner/organizations/:orgId/accounting')
@Phase2Only()
@OwnerConsoleOnly()
@UseGuards(OwnerRbacGuard)
@OrgScopeFrom('params', 'orgId')
export class AccountingController {
  constructor(
    private readonly setupService: AccountingSetupService,
    private readonly fiscalService: FiscalPeriodService,
    private readonly journalService: JournalEngineService,
    private readonly openingService: OpeningBalanceService,
    private readonly reportsService: AccountingReportsService,
    private readonly demoSeedService: AccountingDemoSeedService,
  ) {}

  @Get('overview')
  @RequireOwnerPermissions('ACCOUNTING_READ')
  getOverview(
    @Param('orgId') orgId: string,
    @Query('legalEntityId') legalEntityId?: string,
    @Query('branchId') branchId?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    return this.reportsService.getOverviewSummary(
      orgId,
      legalEntityId,
      branchId,
      from,
      to,
    );
  }

  @Post('initialize')
  @RequireOwnerPermissions('ACCOUNT_CREATE')
  initializeAccounting(
    @Param('orgId') orgId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: InitializeAccountingDto,
  ) {
    return this.setupService.initializeEntityAccounting(
      orgId,
      user.userId,
      dto.legalEntityId,
    );
  }

  @Post('demo-seed')
  @RequireOwnerPermissions('JOURNAL_APPROVE', 'FISCAL_PERIOD_REOPEN')
  seedDemoDataset(
    @Param('orgId') orgId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: InitializeAccountingDto,
  ) {
    return this.demoSeedService.seedSampleGymDataset(
      orgId,
      user.userId,
      dto.legalEntityId,
    );
  }

  @Get('accounts')
  @RequireOwnerPermissions('ACCOUNTING_READ')
  listAccounts(
    @Param('orgId') orgId: string,
    @Query('legalEntityId') legalEntityId?: string,
    @Query('type') type?: string,
    @Query('search') search?: string,
    @Query('includeInactive') includeInactive?: string,
  ) {
    return this.setupService.listAccounts(orgId, legalEntityId, {
      type,
      search,
      includeInactive: includeInactive === 'true',
    });
  }

  @Post('accounts')
  @RequireOwnerPermissions('ACCOUNT_CREATE')
  createAccount(
    @Param('orgId') orgId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateAccountDto,
  ) {
    return this.setupService.createAccount(orgId, user.userId, dto);
  }

  @Patch('accounts/:accountId')
  @RequireOwnerPermissions('ACCOUNT_UPDATE')
  updateAccount(
    @Param('orgId') orgId: string,
    @Param('accountId') accountId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdateAccountDto,
  ) {
    return this.setupService.updateAccount(orgId, user.userId, accountId, dto);
  }

  @Delete('accounts/:accountId')
  @RequireOwnerPermissions('ACCOUNT_UPDATE')
  deleteAccount(
    @Param('orgId') orgId: string,
    @Param('accountId') accountId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.setupService.deleteAccountSafely(orgId, user.userId, accountId);
  }

  @Get('accounts/:accountId/ledger')
  @RequireOwnerPermissions('ACCOUNTING_READ')
  getAccountLedger(
    @Param('orgId') orgId: string,
    @Param('accountId') accountId: string,
    @Query('legalEntityId') legalEntityId?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('branchId') branchId?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.reportsService.getGeneralLedger(orgId, {
      legalEntityId,
      accountId,
      from,
      to,
      branchId,
      page: page ? Number.parseInt(page, 10) : 1,
      limit: limit ? Number.parseInt(limit, 10) : 50,
    });
  }

  @Get('fiscal-years')
  @RequireOwnerPermissions('ACCOUNTING_READ')
  listFiscalYears(
    @Param('orgId') orgId: string,
    @Query('legalEntityId') legalEntityId?: string,
  ) {
    return this.fiscalService.listFiscalYears(orgId, legalEntityId);
  }

  @Post('fiscal-years')
  @RequireOwnerPermissions('FISCAL_PERIOD_LOCK')
  createFiscalYear(
    @Param('orgId') orgId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateFiscalYearDto,
  ) {
    return this.fiscalService.createFiscalYear(orgId, user.userId, dto);
  }

  @Post('fiscal-periods/:periodId/soft-close')
  @RequireOwnerPermissions('FISCAL_PERIOD_LOCK')
  softClosePeriod(
    @Param('orgId') orgId: string,
    @Param('periodId') periodId: string,
    @CurrentUser() user: AuthenticatedUser,
    @OwnerContext() ctx: OwnerResolvedContext,
  ) {
    return this.fiscalService.transitionPeriodStatus({
      organizationId: orgId,
      actorUserId: user.userId,
      periodId,
      targetStatus: 'SOFT_CLOSED',
      permissions: ctx.permissions,
    });
  }

  @Post('fiscal-periods/:periodId/lock')
  @RequireOwnerPermissions('FISCAL_PERIOD_LOCK')
  lockPeriod(
    @Param('orgId') orgId: string,
    @Param('periodId') periodId: string,
    @CurrentUser() user: AuthenticatedUser,
    @OwnerContext() ctx: OwnerResolvedContext,
  ) {
    return this.fiscalService.transitionPeriodStatus({
      organizationId: orgId,
      actorUserId: user.userId,
      periodId,
      targetStatus: 'LOCKED',
      permissions: ctx.permissions,
    });
  }

  @Post('fiscal-periods/:periodId/reopen')
  @RequireOwnerPermissions('FISCAL_PERIOD_REOPEN')
  reopenPeriod(
    @Param('orgId') orgId: string,
    @Param('periodId') periodId: string,
    @CurrentUser() user: AuthenticatedUser,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Body() dto: PeriodActionReasonDto,
  ) {
    return this.fiscalService.transitionPeriodStatus({
      organizationId: orgId,
      actorUserId: user.userId,
      periodId,
      targetStatus: 'OPEN',
      reason: dto.reason,
      permissions: ctx.permissions,
    });
  }

  @Post('fiscal-years/:fiscalYearId/close')
  @RequireOwnerPermissions('FISCAL_PERIOD_LOCK', 'JOURNAL_POST')
  closeFiscalYear(
    @Param('orgId') orgId: string,
    @Param('fiscalYearId') fiscalYearId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.fiscalService.closeFiscalYear(orgId, user.userId, fiscalYearId);
  }

  @Post('fiscal-years/:fiscalYearId/reopen')
  @RequireOwnerPermissions('FISCAL_PERIOD_REOPEN', 'JOURNAL_REVERSE')
  reopenClosedFiscalYear(
    @Param('orgId') orgId: string,
    @Param('fiscalYearId') fiscalYearId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: PeriodActionReasonDto,
  ) {
    return this.fiscalService.reopenClosedFiscalYear(
      orgId,
      user.userId,
      fiscalYearId,
      dto.reason,
    );
  }

  @Get('journals')
  @RequireOwnerPermissions('ACCOUNTING_READ')
  listJournals(
    @Param('orgId') orgId: string,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Query('legalEntityId') legalEntityId?: string,
    @Query('status') status?: string,
    @Query('entryType') entryType?: string,
    @Query('branchId') branchId?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('search') search?: string,
    @Query('limit') limit?: string,
    @Query('cursor') cursor?: string,
  ) {
    return this.journalService.listJournals(
      orgId,
      {
        legalEntityId,
        status,
        entryType,
        branchId,
        from,
        to,
        search,
        limit: limit ? Number.parseInt(limit, 10) : 50,
        cursor,
      },
      ctx,
    );
  }

  @Post('journals')
  @RequireOwnerPermissions('JOURNAL_CREATE')
  createDraftJournal(
    @Param('orgId') orgId: string,
    @CurrentUser() user: AuthenticatedUser,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Body() dto: CreateJournalDto,
  ) {
    return this.journalService.createDraftJournal(orgId, user.userId, dto, ctx);
  }

  @Get('journals/:journalId')
  @RequireOwnerPermissions('ACCOUNTING_READ')
  getJournalDetails(
    @Param('orgId') orgId: string,
    @Param('journalId') journalId: string,
  ) {
    return this.journalService.getJournalDetails(orgId, journalId);
  }

  @Patch('journals/:journalId')
  @RequireOwnerPermissions('JOURNAL_CREATE')
  updateDraftJournal(
    @Param('orgId') orgId: string,
    @Param('journalId') journalId: string,
    @CurrentUser() user: AuthenticatedUser,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Body() dto: UpdateJournalDto,
  ) {
    return this.journalService.updateDraftJournal(
      orgId,
      user.userId,
      journalId,
      dto,
      ctx,
    );
  }

  @Post('journals/:journalId/preview')
  @RequireOwnerPermissions('ACCOUNTING_READ')
  previewJournal(
    @Param('orgId') orgId: string,
    @Param('journalId') journalId: string,
  ) {
    return this.journalService.previewJournal(orgId, journalId);
  }

  @Post('journals/:journalId/submit-review')
  @RequireOwnerPermissions('JOURNAL_CREATE')
  submitJournalReview(
    @Param('orgId') orgId: string,
    @Param('journalId') journalId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.journalService.submitForReview(orgId, user.userId, journalId);
  }

  @Post('journals/:journalId/approve')
  @RequireOwnerPermissions('JOURNAL_APPROVE')
  approveJournal(
    @Param('orgId') orgId: string,
    @Param('journalId') journalId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.journalService.approveJournal(orgId, user.userId, journalId);
  }

  @Post('journals/:journalId/reject')
  @RequireOwnerPermissions('JOURNAL_APPROVE')
  rejectJournal(
    @Param('orgId') orgId: string,
    @Param('journalId') journalId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: RejectJournalDto,
  ) {
    return this.journalService.rejectJournal(
      orgId,
      user.userId,
      journalId,
      dto.reason,
    );
  }

  @Post('journals/:journalId/post')
  @RequireOwnerPermissions('JOURNAL_POST')
  postJournal(
    @Param('orgId') orgId: string,
    @Param('journalId') journalId: string,
    @CurrentUser() user: AuthenticatedUser,
    @OwnerContext() ctx: OwnerResolvedContext,
  ) {
    return this.journalService.postJournal(orgId, user.userId, journalId, ctx);
  }

  @Post('journals/:journalId/reverse')
  @RequireOwnerPermissions('JOURNAL_REVERSE')
  reverseJournal(
    @Param('orgId') orgId: string,
    @Param('journalId') journalId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: ReverseJournalDto,
  ) {
    return this.journalService.reverseJournal(orgId, user.userId, journalId, dto);
  }

  @Get('reversals')
  @RequireOwnerPermissions('ACCOUNTING_READ')
  listReversals(
    @Param('orgId') orgId: string,
    @Query('legalEntityId') legalEntityId?: string,
  ) {
    return this.journalService.listReversals(orgId, legalEntityId);
  }

  @Get('opening-balances')
  @RequireOwnerPermissions('ACCOUNTING_READ')
  listOpeningBalances(
    @Param('orgId') orgId: string,
    @Query('legalEntityId') legalEntityId?: string,
  ) {
    return this.openingService.listOpeningBatches(orgId, legalEntityId);
  }

  @Post('opening-balances')
  @RequireOwnerPermissions('OPENING_BALANCE_POST')
  createOpeningBalances(
    @Param('orgId') orgId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateOpeningBalanceDto,
  ) {
    return this.openingService.createOrPostOpeningBalance(orgId, user.userId, dto);
  }

  @Get('settings')
  @RequireOwnerPermissions('ACCOUNTING_READ')
  getSettings(
    @Param('orgId') orgId: string,
    @Query('legalEntityId') legalEntityId?: string,
  ) {
    return this.setupService.getSettingsAndMetadata(orgId, legalEntityId);
  }

  @Patch('settings')
  @RequireOwnerPermissions('SETTINGS_WRITE')
  updateSettings(
    @Param('orgId') orgId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdateAccountingSettingsDto,
  ) {
    return this.setupService.updateSettings(orgId, user.userId, dto);
  }

  @Get('tax-codes')
  @RequireOwnerPermissions('ACCOUNTING_READ')
  async getTaxCodes(
    @Param('orgId') orgId: string,
    @Query('legalEntityId') legalEntityId?: string,
  ) {
    const res = await this.setupService.getSettingsAndMetadata(orgId, legalEntityId);
    return { legalEntityId: res.legalEntityId, taxCodes: res.taxCodes };
  }

  @Post('tax-codes')
  @RequireOwnerPermissions('ACCOUNT_UPDATE')
  createTaxCode(
    @Param('orgId') orgId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateTaxCodeDto,
  ) {
    return this.setupService.createTaxCode(orgId, user.userId, dto);
  }

  @Get('posting-rules')
  @RequireOwnerPermissions('ACCOUNTING_READ')
  async getPostingRules(
    @Param('orgId') orgId: string,
    @Query('legalEntityId') legalEntityId?: string,
  ) {
    const res = await this.setupService.getSettingsAndMetadata(orgId, legalEntityId);
    return { legalEntityId: res.legalEntityId, postingRules: res.postingRules };
  }

  // ==================== FINANCIAL REPORTS ====================

  @Get('reports/general-ledger')
  @RequireOwnerPermissions('REPORTS_READ', 'ACCOUNTING_READ')
  getGeneralLedgerReport(
    @Param('orgId') orgId: string,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Query('legalEntityId') legalEntityId?: string,
    @Query('accountId') accountId?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('branchId') branchId?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    this.reportsService.assertFullAccountingAccess(ctx);
    return this.reportsService.getGeneralLedger(orgId, {
      legalEntityId,
      accountId: accountId ?? '',
      from,
      to,
      branchId,
      page: page ? Number.parseInt(page, 10) : 1,
      limit: limit ? Number.parseInt(limit, 10) : 50,
    });
  }

  @Get('reports/trial-balance')
  @RequireOwnerPermissions('REPORTS_READ', 'ACCOUNTING_READ')
  getTrialBalance(
    @Param('orgId') orgId: string,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Query('legalEntityId') legalEntityId?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('asOf') asOf?: string,
    @Query('includeZero') includeZero?: string,
  ) {
    this.reportsService.assertFullAccountingAccess(ctx);
    return this.reportsService.getTrialBalance(
      orgId,
      legalEntityId,
      from,
      to ?? asOf,
      includeZero === 'true',
    );
  }

  @Get('reports/profit-and-loss')
  @RequireOwnerPermissions('REPORTS_READ')
  getProfitAndLoss(
    @Param('orgId') orgId: string,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Query('legalEntityId') legalEntityId?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('branchId') branchId?: string,
    @Query('compareFrom') compareFrom?: string,
    @Query('compareTo') compareTo?: string,
    @Query('monthlyBreakdown') monthlyBreakdown?: string,
  ) {
    this.reportsService.assertProfitLossAccess(ctx, branchId);
    return this.reportsService.getProfitAndLoss(
      orgId,
      legalEntityId,
      from,
      to,
      branchId,
      compareFrom,
      compareTo,
      monthlyBreakdown === 'true',
    );
  }

  @Get('reports/balance-sheet')
  @RequireOwnerPermissions('REPORTS_READ', 'ACCOUNTING_READ')
  getBalanceSheet(
    @Param('orgId') orgId: string,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Query('legalEntityId') legalEntityId?: string,
    @Query('asOf') asOf?: string,
  ) {
    this.reportsService.assertFullAccountingAccess(ctx);
    return this.reportsService.getBalanceSheet(orgId, legalEntityId, asOf);
  }

  @Get('reports/cash-flow')
  @RequireOwnerPermissions('REPORTS_READ', 'ACCOUNTING_READ')
  getCashFlow(
    @Param('orgId') orgId: string,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Query('legalEntityId') legalEntityId?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    this.reportsService.assertFullAccountingAccess(ctx);
    return this.reportsService.getCashFlow(orgId, legalEntityId, from, to);
  }

  @Get('reports/owner-equity')
  @RequireOwnerPermissions('REPORTS_READ', 'ACCOUNTING_READ')
  getOwnerEquity(
    @Param('orgId') orgId: string,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Query('legalEntityId') legalEntityId?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    this.reportsService.assertFullAccountingAccess(ctx);
    return this.reportsService.getOwnerEquity(orgId, legalEntityId, from, to);
  }

  @Get('reports/export/:reportType')
  @RequireOwnerPermissions('REPORT_EXPORT', 'ACCOUNTING_READ')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  async exportCsv(
    @Param('orgId') orgId: string,
    @Param('reportType') reportType: string,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Res() res: Response,
    @Query('legalEntityId') legalEntityId?: string,
    @Query('accountId') accountId?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('asOf') asOf?: string,
    @Query('branchId') branchId?: string,
  ) {
    this.reportsService.assertFullAccountingAccess(ctx);
    const allowed: ReportExportKind[] = [
      'general-ledger',
      'trial-balance',
      'profit-and-loss',
      'balance-sheet',
      'cash-flow',
      'owner-equity',
    ];
    if (!allowed.includes(reportType as ReportExportKind)) {
      throw new BadRequestException(`Unsupported report export type "${reportType}".`);
    }
    const result = await this.reportsService.exportReportCsv(
      orgId,
      reportType as ReportExportKind,
      { legalEntityId, accountId, from, to, asOf, branchId },
    );
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${result.filename}"`,
    );
    res.send(result.csv);
  }
}
