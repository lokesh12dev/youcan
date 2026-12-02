import { Module } from '@nestjs/common';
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
    OwnerController, // legacy /owner/legacy/* preserved for backward reference
  ],
  providers: [
    OwnerAuditService,
    OwnerAccessService,
    OwnerRbacGuard,
    OwnerOrgsService,
    MockMessagingProvider,
    OpenWaProviderAdapter,
  ],
  exports: [OwnerAuditService, OwnerAccessService],
})
export class OwnerModule {}
