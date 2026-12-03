import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PaymentProviderKind } from '@prisma/client';
import * as crypto from 'crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { AccountingSetupService } from '../accounting/accounting-setup.service';
import { OwnerAuditService } from '../audit/owner-audit.service';

@Injectable()
export class PaymentAdapterService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly setupService: AccountingSetupService,
    private readonly auditService: OwnerAuditService,
  ) {}

  async listConfigs(organizationId: string, legalEntityId?: string) {
    const { legalEntity } = await this.setupService.resolveEntity(
      organizationId,
      legalEntityId,
    );
    const configs = await this.prisma.paymentProviderConfig.findMany({
      where: { legalEntityId: legalEntity.id },
      orderBy: { provider: 'asc' },
    });
    return {
      legalEntityId: legalEntity.id,
      liveGatewayAllowedInCurrentPhase: false,
      configs: configs.map((c) => ({
        id: c.id,
        provider: c.provider,
        mode: c.mode,
        liveEnabled: c.liveEnabled,
        defaultUpiId: c.defaultUpiId,
        defaultPayeeName: c.defaultPayeeName,
        merchantKeyId: c.merchantKeyId,
        hasWebhookSecret: Boolean(c.webhookSecretHash),
        updatedAt: c.updatedAt.toISOString(),
      })),
    };
  }

  async upsertConfig(
    organizationId: string,
    actorUserId: string,
    dto: {
      legalEntityId: string;
      provider: PaymentProviderKind;
      mode: 'SANDBOX_DISABLED' | 'SANDBOX_TEST';
      liveEnabled?: boolean;
      defaultUpiId?: string;
      defaultPayeeName?: string;
      merchantKeyId?: string;
      webhookSecret?: string;
    },
  ) {
    if (dto.liveEnabled) {
      throw new BadRequestException(
        'Live payment gateway processing is disabled in Owner Phase 3. Use SANDBOX_TEST / UPI Manual Verification or wait for Phase 6+.',
      );
    }

    const { organization, legalEntity } = await this.setupService.resolveEntity(
      organizationId,
      dto.legalEntityId,
    );

    const existing = await this.prisma.paymentProviderConfig.findUnique({
      where: {
        legalEntityId_provider: {
          legalEntityId: legalEntity.id,
          provider: dto.provider,
        },
      },
    });

    const nextSecret = dto.webhookSecret?.trim() || existing?.webhookSecretHash || null;

    const saved = await this.prisma.paymentProviderConfig.upsert({
      where: {
        legalEntityId_provider: {
          legalEntityId: legalEntity.id,
          provider: dto.provider,
        },
      },
      create: {
        organizationId: organization.id,
        legalEntityId: legalEntity.id,
        provider: dto.provider,
        mode: dto.mode,
        liveEnabled: false,
        defaultUpiId: dto.defaultUpiId?.trim() || null,
        defaultPayeeName: dto.defaultPayeeName?.trim() || organization.name,
        merchantKeyId: dto.merchantKeyId?.trim() || null,
        webhookSecretHash: nextSecret,
      },
      update: {
        mode: dto.mode,
        liveEnabled: false,
        ...(dto.defaultUpiId !== undefined
          ? { defaultUpiId: dto.defaultUpiId?.trim() || null }
          : {}),
        ...(dto.defaultPayeeName !== undefined
          ? { defaultPayeeName: dto.defaultPayeeName?.trim() || null }
          : {}),
        ...(dto.merchantKeyId !== undefined
          ? { merchantKeyId: dto.merchantKeyId?.trim() || null }
          : {}),
        ...(dto.webhookSecret !== undefined
          ? { webhookSecretHash: dto.webhookSecret?.trim() || null }
          : {}),
      },
    });

    await this.auditService.record({
      organizationId: organization.id,
      actorUserId,
      action: 'PAYMENT_PROVIDER_CONFIG_SAVED',
      resourceType: 'PAYMENT_PROVIDER_CONFIG',
      resourceId: saved.id,
      metadata: { provider: saved.provider, mode: saved.mode, liveEnabled: false },
    });

    return {
      id: saved.id,
      provider: saved.provider,
      mode: saved.mode,
      liveEnabled: false,
      defaultUpiId: saved.defaultUpiId,
      defaultPayeeName: saved.defaultPayeeName,
    };
  }

  async ingestSandboxWebhookEvent(
    organizationId: string,
    actorUserId: string,
    dto: {
      legalEntityId: string;
      provider: PaymentProviderKind;
      providerEventId: string;
      eventType: string;
      signatureHex: string;
      payloadJson: string;
    },
  ) {
    const { legalEntity } = await this.setupService.resolveEntity(
      organizationId,
      dto.legalEntityId,
    );
    const config = await this.prisma.paymentProviderConfig.findUnique({
      where: {
        legalEntityId_provider: {
          legalEntityId: legalEntity.id,
          provider: dto.provider,
        },
      },
    });
    if (!config || config.mode !== 'SANDBOX_TEST' || !config.webhookSecretHash) {
      throw new BadRequestException(
        'Payment provider must be configured in SANDBOX_TEST mode with a webhook secret before testing events.',
      );
    }

    const dup = await this.prisma.paymentProviderEvent.findUnique({
      where: {
        configId_providerEventId: {
          configId: config.id,
          providerEventId: dto.providerEventId,
        },
      },
    });
    if (dup) {
      return { duplicateIgnored: true, eventId: dup.id, signatureValid: dup.signatureValid };
    }

    const expectedSig = crypto
      .createHmac('sha256', config.webhookSecretHash)
      .update(dto.payloadJson)
      .digest('hex');

    const providedBuf = Buffer.from(dto.signatureHex.trim(), 'utf8');
    const expectedBuf = Buffer.from(expectedSig, 'utf8');
    const signatureValid =
      providedBuf.length === expectedBuf.length &&
      crypto.timingSafeEqual(providedBuf, expectedBuf);

    const stored = await this.prisma.paymentProviderEvent.create({
      data: {
        configId: config.id,
        providerEventId: dto.providerEventId,
        eventType: dto.eventType,
        payloadJson: dto.payloadJson,
        signatureValid,
        processed: false,
      },
    });

    if (!signatureValid) {
      throw new ConflictException(
        `Invalid webhook HMAC signature; event logged (id=${stored.id}) and rejected.`,
      );
    }

    await this.auditService.record({
      organizationId,
      actorUserId,
      action: 'PAYMENT_PROVIDER_SANDBOX_EVENT',
      resourceType: 'PAYMENT_PROVIDER_EVENT',
      resourceId: stored.id,
      metadata: {
        provider: dto.provider,
        eventType: dto.eventType,
        providerEventId: dto.providerEventId,
      },
    });

    return {
      duplicateIgnored: false,
      eventId: stored.id,
      signatureValid: true,
      note: 'Sandbox payment event validated and queued for operator payment verification.',
    };
  }
}
