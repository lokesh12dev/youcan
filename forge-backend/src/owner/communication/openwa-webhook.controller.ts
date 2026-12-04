import {
  BadRequestException,
  Body,
  Controller,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  RawBodyRequest,
  Req,
} from '@nestjs/common';
import type { Request } from 'express';
import { OwnerConsoleOnly, Phase2Only, Public } from '../../auth/decorators';
import { CommunicationInboxService } from './communication-inbox.service';

/**
 * Isolated authenticated OpenWA webhook receiver.
 * Verified strictly via raw request body constant-time HMAC-SHA256 (`X-OpenWA-Signature`).
 */
@Phase2Only()
@OwnerConsoleOnly()
@Controller('webhooks/openwa')
export class OpenWaWebhookController {
  constructor(private readonly inboxService: CommunicationInboxService) {}

  @Public()
  @Post(':channelAccountId')
  @HttpCode(HttpStatus.OK)
  async receiveWebhook(
    @Param('channelAccountId') channelAccountId: string,
    @Req() req: RawBodyRequest<Request>,
    @Headers('x-openwa-signature') signatureHeader: string | undefined,
    @Headers('x-openwa-event') eventHeader: string | undefined,
    @Headers('x-openwa-delivery-id') deliveryIdHeader: string | undefined,
    @Body() payload: Record<string, unknown>,
  ) {
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
      throw new BadRequestException('Webhook payload must be a JSON object.');
    }
    const rawBody = req.rawBody ?? Buffer.from(JSON.stringify(payload), 'utf8');
    return this.inboxService.receiveOpenWaWebhook({
      channelAccountId,
      rawBody,
      signatureHeader,
      eventHeader,
      deliveryIdHeader,
      payload,
    });
  }
}
