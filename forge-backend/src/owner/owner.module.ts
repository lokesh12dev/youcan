import { Module } from '@nestjs/common';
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
import { OwnerDashboardController } from './dashboard/owner-dashboard.controller';
import { MockMessagingProvider } from './messaging/mock-messaging.provider';
import { OpenWaProviderAdapter } from './messaging/openwa-provider.adapter';
import { OwnerMessagingController } from './messaging/owner-messaging.controller';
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
  ],
  exports: [OwnerAuditService, OwnerAccessService, AccountingPostingService],
})
export class OwnerModule {}
