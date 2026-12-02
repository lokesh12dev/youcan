import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  MessagingChannelType,
  MessagingEngineType,
  MessagingProviderMode,
  MessagingProviderStatus,
} from '@prisma/client';
import {
  IsBoolean,
  IsEnum,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';
import {
  isInstagramLiveEnabled,
  isOpenWaLiveEnabled,
} from '../../auth/auth.constants';
import {
  AuthenticatedUser,
  CurrentUser,
  OwnerConsoleOnly,
  Phase2Only,
} from '../../auth/decorators';
import { PrismaService } from '../../prisma/prisma.service';
import { OwnerAuditService } from '../audit/owner-audit.service';
import {
  BranchScopeFrom,
  OrgScopeFrom,
  OwnerContext,
  OwnerResolvedContext,
  RequireOwnerPermissions,
} from '../rbac/owner-rbac.decorator';
import { OwnerRbacGuard } from '../rbac/owner-rbac.guard';
import { MockMessagingProvider } from './mock-messaging.provider';
import { OpenWaProviderAdapter } from './openwa-provider.adapter';

export class UpdateChannelConfigDto {
  @IsOptional()
  @IsEnum(MessagingEngineType)
  engine?: MessagingEngineType;

  @IsOptional()
  @IsBoolean()
  messagingPaused?: boolean;

  @IsOptional()
  @IsBoolean()
  consentRequired?: boolean;

  @IsOptional()
  @IsBoolean()
  enforceOptOut?: boolean;

  @IsOptional()
  @Matches(/^\d{2}:\d{2}$/)
  quietHoursStart?: string;

  @IsOptional()
  @Matches(/^\d{2}:\d{2}$/)
  quietHoursEnd?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  notes?: string;
}

export class MockProbeDto {
  @IsString()
  branchId: string;

  @IsEnum(MessagingChannelType)
  channelType: MessagingChannelType;

  @IsOptional()
  @IsBoolean()
  simulateOptOut?: boolean;

  @IsOptional()
  @IsBoolean()
  simulateMissingConsent?: boolean;
}

@Phase2Only()
@OwnerConsoleOnly()
@UseGuards(OwnerRbacGuard)
@Controller('owner/organizations/:orgId/messaging')
export class OwnerMessagingController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: OwnerAuditService,
    private readonly mockProvider: MockMessagingProvider,
    private readonly openWaAdapter: OpenWaProviderAdapter,
  ) {}

  @Get('channels')
  @OrgScopeFrom('params', 'orgId')
  @RequireOwnerPermissions('CHANNEL_CONFIG_READ')
  async listChannels(@OwnerContext() ctx: OwnerResolvedContext) {
    const configs = await this.prisma.messagingChannelConfig.findMany({
      where: {
        organizationId: ctx.organizationId,
        ...(ctx.hasAllBranchAccess
          ? {}
          : { branchId: { in: ctx.allowedBranchIds } }),
      },
      include: {
        branch: { select: { id: true, code: true, name: true } },
      },
      orderBy: [{ branchId: 'asc' }, { channelType: 'asc' }],
    });

    return {
      organizationId: ctx.organizationId,
      runtimeFlags: {
        openWaLiveEnabled: isOpenWaLiveEnabled(),
        instagramLiveEnabled: isInstagramLiveEnabled(),
      },
      capabilityAbstractions: {
        mock: this.mockProvider.getCapabilities('MOCK'),
        openwaWwjs: this.openWaAdapter.getCapabilities('WWJS'),
        openwaBaileys: this.openWaAdapter.getCapabilities('BAILEYS'),
      },
      channels: configs,
    };
  }

  @Patch('channels/:branchId/:channelType')
  @OrgScopeFrom('params', 'orgId')
  @BranchScopeFrom('params', 'branchId', false)
  @RequireOwnerPermissions('CHANNEL_CONFIG_WRITE')
  async updateChannelConfig(
    @CurrentUser() user: AuthenticatedUser,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Param('branchId') branchId: string,
    @Param('channelType') channelType: MessagingChannelType,
    @Body() dto: UpdateChannelConfigDto,
  ) {
    if (!Object.values(MessagingChannelType).includes(channelType)) {
      throw new BadRequestException('Invalid channelType.');
    }

    const updated = await this.prisma.messagingChannelConfig.upsert({
      where: { branchId_channelType: { branchId, channelType } },
      update: {
        ...(dto.engine !== undefined ? { engine: dto.engine } : {}),
        ...(dto.messagingPaused !== undefined
          ? {
              messagingPaused: dto.messagingPaused,
              status: dto.messagingPaused
                ? MessagingProviderStatus.PAUSED
                : MessagingProviderStatus.MOCK_READY,
            }
          : {}),
        ...(dto.consentRequired !== undefined
          ? { consentRequired: dto.consentRequired }
          : {}),
        ...(dto.enforceOptOut !== undefined
          ? { enforceOptOut: dto.enforceOptOut }
          : {}),
        ...(dto.quietHoursStart !== undefined
          ? { quietHoursStart: dto.quietHoursStart }
          : {}),
        ...(dto.quietHoursEnd !== undefined
          ? { quietHoursEnd: dto.quietHoursEnd }
          : {}),
        ...(dto.notes !== undefined ? { notes: dto.notes.trim() } : {}),
      },
      create: {
        organizationId: ctx.organizationId,
        branchId,
        channelType,
        providerMode: MessagingProviderMode.MOCK,
        engine:
          channelType === MessagingChannelType.WHATSAPP_OPENWA
            ? dto.engine ?? MessagingEngineType.WWJS
            : MessagingEngineType.MOCK,
        liveEnabled: false,
        messagingPaused: dto.messagingPaused ?? true,
        consentRequired: dto.consentRequired ?? true,
        enforceOptOut: dto.enforceOptOut ?? true,
        quietHoursStart: dto.quietHoursStart ?? '21:00',
        quietHoursEnd: dto.quietHoursEnd ?? '09:00',
        status: MessagingProviderStatus.DISABLED_PHASE1,
        notes: dto.notes?.trim() ?? null,
      },
    });

    await this.audit.record({
      organizationId: ctx.organizationId,
      branchId,
      actorUserId: user.userId,
      action: 'MESSAGING_CONFIG_UPDATE',
      resourceType: 'MessagingChannelConfig',
      resourceId: updated.id,
      metadata: {
        channelType,
        messagingPaused: updated.messagingPaused,
        engine: updated.engine,
      },
    });

    return updated;
  }

  @Post('mock-probe')
  @OrgScopeFrom('params', 'orgId')
  @BranchScopeFrom('body', 'branchId', false)
  @RequireOwnerPermissions('CHANNEL_CONFIG_WRITE')
  async runMockProbe(
    @CurrentUser() user: AuthenticatedUser,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Body() dto: MockProbeDto,
  ) {
    const config = await this.prisma.messagingChannelConfig.findUnique({
      where: {
        branchId_channelType: {
          branchId: dto.branchId,
          channelType: dto.channelType,
        },
      },
    });

    const result = await this.mockProvider.sendMessage({
      organizationId: ctx.organizationId,
      branchId: dto.branchId,
      channel: dto.channelType,
      recipientAddress: 'mock:+910000000000',
      bodyText: 'Phase 1 boundary contract check',
      idempotencyKey: `probe-${dto.branchId}-${dto.channelType}`,
      hasExplicitConsent: !(dto.simulateMissingConsent ?? false),
      isOptedOut: dto.simulateOptOut ?? false,
      messagingPaused: config?.messagingPaused ?? true,
    });

    await this.audit.record({
      organizationId: ctx.organizationId,
      branchId: dto.branchId,
      actorUserId: user.userId,
      action: 'MESSAGING_MOCK_PROBE',
      resourceType: 'MessagingChannelConfig',
      resourceId: config?.id ?? null,
      metadata: {
        channelType: dto.channelType,
        deliveryState: result.deliveryState,
      },
    });

    return {
      provider: this.mockProvider.providerName,
      liveDispatchActive: false,
      result,
    };
  }
}
