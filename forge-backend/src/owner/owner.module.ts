import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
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
import { CommunicationChannelsService } from './communication/communication-channels.service';
import { CommunicationConsentService } from './communication/communication-consent.service';
import { CommunicationInboxService } from './communication/communication-inbox.service';
import { CommunicationQueueBillingService } from './communication/communication-queue-billing.service';
import { CommunicationTemplatesService } from './communication/communication-templates.service';
import { CommunicationWacrmService } from './communication/communication-wacrm.service';
import { CommunicationWorkflowsService } from './communication/communication-workflows.service';
import { CommunicationController } from './communication/communication.controller';
import { InstagramInboundService } from './communication/instagram-inbound.service';
import { InstagramWebhookController } from './communication/instagram-webhook.controller';
import { CommunicationGateway } from './communication/communication.gateway';
import { InstagramOAuthIdentityService } from './communication/instagram-oauth-identity.service';
import { InstagramPolicyService } from './communication/instagram-policy.service';
import { OpenWaWebhookController } from './communication/openwa-webhook.controller';
import { OwnerDashboardController } from './dashboard/owner-dashboard.controller';
import { PayrollController } from './hr/payroll.controller';
import { PayrollService } from './hr/payroll.service';
import { HrController } from './hr/hr.controller';
import { HrmsExtrasController } from './hr/hrms-extras.controller';
import { HrService } from './hr/hr.service';
import { OwnerBiController } from './analytics/owner-bi.controller';
import { OwnerBiService } from './analytics/owner-bi.service';
import { EquipmentController } from './equipment/equipment.controller';
import { EquipmentService } from './equipment/equipment.service';
import { AttachmentsService } from './finance/attachments.service';
import { BankingService } from './finance/banking.service';
import { BillingService } from './finance/billing.service';
import { ClientsPlansService } from './finance/clients-plans.service';
import { DebtService } from './finance/debt.service';
import { ExpensesBudgetsService } from './finance/expenses-budgets.service';
import { FinanceController } from './finance/finance.controller';
import { PaymentAdapterService } from './finance/payment-adapter.service';
import { RetailSaleController } from './inventory/retail-sale.controller';
import { RetailSaleService } from './inventory/retail-sale.service';
import { StockOperationController } from './inventory/stock-operation.controller';
import { StockOperationService } from './inventory/stock-operation.service';
import { StockTransferController } from './inventory/stock-transfer.controller';
import { StockTransferService } from './inventory/stock-transfer.service';
import { InventoryController } from './inventory/inventory.controller';
import { FutureInstagramProviderStub } from './messaging/future-provider.stub';
import { InstagramTokenCryptoService } from './messaging/instagram-token-crypto.service';
import { MetaInstagramProviderAdapter } from './messaging/meta-instagram-provider.adapter';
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
import { GoodsReceiptController } from './purchasing/goods-receipt.controller';
import { GoodsReceiptService } from './purchasing/goods-receipt.service';
import { PurchaseReturnController } from './purchasing/purchase-return.controller';
import { PurchaseReturnService } from './purchasing/purchase-return.service';
import { PurchaseBillController } from './purchasing/purchase-bill.controller';
import { PurchaseBillService } from './purchasing/purchase-bill.service';
import { PurchasingController } from './purchasing/purchasing.controller';
import { PurchasingService } from './purchasing/purchasing.service';
import { OwnerController } from './owner.controller';
import { OwnerAccessService } from './rbac/owner-access.service';
import { OwnerRbacGuard } from './rbac/owner-rbac.guard';

@Module({
  imports: [AuthModule],
  controllers: [
    OwnerDashboardController,
    OwnerOrgsController,
    OwnerAuditController,
    OwnerMessagingController,
    AccountingController,
    FinanceController,
    InventoryController,
    EquipmentController,
    HrController,
    HrmsExtrasController,
    PayrollController,
    OwnerBiController,
    StockTransferController,
    StockOperationController,
    RetailSaleController,
    PurchasingController,
    GoodsReceiptController,
    PurchaseBillController,
    PurchaseReturnController,
    OperationsController,
    CrmController,
    CommunicationController,
    OpenWaWebhookController,
    InstagramWebhookController,
    MemberPortalController,
    OwnerController, // legacy /owner/legacy/* preserved for backward reference
  ],
  providers: [
    OwnerAuditService,
    PurchasingService,
    GoodsReceiptService,
    PurchaseBillService,
    PurchaseReturnService,
    OwnerAccessService,
    OwnerRbacGuard,
    EquipmentService,
    HrService,
    PayrollService,
    OwnerBiService,
    StockTransferService,
    StockOperationService,
    RetailSaleService,
    OwnerOrgsService,
    MockMessagingProvider,
    OpenWaProviderAdapter,
    FutureInstagramProviderStub,
    InstagramTokenCryptoService,
    MetaInstagramProviderAdapter,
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
    CommunicationGateway,
    CommunicationConsentService,
    CommunicationTemplatesService,
    CommunicationWacrmService,
    CommunicationChannelsService,
    CommunicationInboxService,
    CommunicationQueueBillingService,
    CommunicationWorkflowsService,
    InstagramPolicyService,
    InstagramOAuthIdentityService,
    InstagramInboundService,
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
    CommunicationConsentService,
    CommunicationTemplatesService,
    CommunicationWacrmService,
    CommunicationChannelsService,
    CommunicationInboxService,
    CommunicationQueueBillingService,
    CommunicationWorkflowsService,
    InstagramPolicyService,
    InstagramOAuthIdentityService,
    InstagramInboundService,
  ],
})
export class OwnerModule {}
