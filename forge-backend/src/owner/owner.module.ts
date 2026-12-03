import { Module } from '@nestjs/common';
import { MemberPortalController } from '../member-portal/member-portal.controller';
import { AccountingDemoSeedService } from './accounting/accounting-demo-seed.service';
import { AccountingPostingService } from './accounting/accounting-posting.service';
import { AccountingReportsService } from './accounting/accounting-reports.service';
import { AccountingSetupService } from './accounting/accounting-setup.service';
import { AccountingController } from './accounting/accounting.controller';
import { FiscalPeriodService } from './accounting/fiscal-period.service';
import { JournalEngineService } from './accounting/journal-engine.service';
import { OpeningBalanceService } from './accounting/opening-balance.service';
import { OwnerAuditController } from './audit/owner-audit.controller';
import { OwnerAuditService } from './audit/owner-audit.service';
import { CrmAutomationService } from './crm/crm-automation.service';
import { CrmCommsClassificationService } from './crm/crm-comms-classification.service';
import { CrmContactsService } from './crm/crm-contacts.service';
import { CrmLeadsDealsService } from './crm/crm-leads-deals.service';
import { CrmPipelinesService } from './crm/crm-pipelines.service';
import { CrmQuotesConversionService } from './crm/crm-quotes-conversion.service';
import { CrmReportsService } from './crm/crm-reports.service';
import { CrmTasksTrialsService } from './crm/crm-tasks-trials.service';
import { CrmController } from './crm/crm.controller';
import { OwnerDashboardController } from './dashboard/owner-dashboard.controller';
import { AttachmentsService } from './finance/attachments.service';
import { BankingService } from './finance/banking.service';
import { BillingService } from './finance/billing.service';
import { ClientsPlansService } from './finance/clients-plans.service';
import { DebtService } from './finance/debt.service';
import { ExpensesBudgetsService } from './finance/expenses-budgets.service';
import { FinanceController } from './finance/finance.controller';
import { PaymentAdapterService } from './finance/payment-adapter.service';
import { MockMessagingProvider } from './messaging/mock-messaging.provider';
import { OpenWaProviderAdapter } from './messaging/openwa-provider.adapter';
import { OwnerMessagingController } from './messaging/owner-messaging.controller';
import { AttendanceAccessService } from './operations/attendance-access.service';
import { MembershipAccessService } from './operations/membership-access.service';
import { OperationsController } from './operations/operations.controller';
import { PtOperationsService } from './operations/pt-operations.service';
import { RemindersService } from './operations/reminders.service';
import { OwnerOrgsController } from './organizations/owner-orgs.controller';
import { OwnerOrgsService } from './organizations/owner-orgs.service';
import { OwnerController } from './owner.controller';
import { OwnerAccessService } from './rbac/owner-access.service';
import { OwnerRbacGuard } from './rbac/owner-rbac.guard';

@Module({
  controllers: [
    OwnerDashboardController,
    OwnerOrgsController,
    OwnerAuditController,
    OwnerMessagingController,
    AccountingController,
    FinanceController,
    OperationsController,
    CrmController,
    MemberPortalController,
    OwnerController, // legacy /owner/legacy/* preserved for backward reference
  ],
  providers: [
    OwnerAuditService,
    OwnerAccessService,
    OwnerRbacGuard,
    OwnerOrgsService,
    MockMessagingProvider,
    OpenWaProviderAdapter,
    AccountingSetupService,
    FiscalPeriodService,
    JournalEngineService,
    AccountingPostingService,
    OpeningBalanceService,
    AccountingReportsService,
    AccountingDemoSeedService,
    AttachmentsService,
    BankingService,
    DebtService,
    ExpensesBudgetsService,
    ClientsPlansService,
    BillingService,
    PaymentAdapterService,
    MembershipAccessService,
    AttendanceAccessService,
    PtOperationsService,
    RemindersService,
    CrmAutomationService,
    CrmPipelinesService,
    CrmContactsService,
    CrmLeadsDealsService,
    CrmTasksTrialsService,
    CrmQuotesConversionService,
    CrmCommsClassificationService,
    CrmReportsService,
  ],
  exports: [
    OwnerAuditService,
    OwnerAccessService,
    AccountingPostingService,
    BankingService,
    DebtService,
    ExpensesBudgetsService,
    ClientsPlansService,
    BillingService,
    MembershipAccessService,
    AttendanceAccessService,
    PtOperationsService,
    RemindersService,
    CrmPipelinesService,
    CrmContactsService,
    CrmLeadsDealsService,
    CrmTasksTrialsService,
    CrmQuotesConversionService,
    CrmCommsClassificationService,
    CrmReportsService,
  ],
})
export class OwnerModule {}
