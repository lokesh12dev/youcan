import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  Header,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  RawBodyRequest,
  Req,
  Res,
  UnauthorizedException,
} from '@nestjs/common';
import * as crypto from 'crypto';
import type { Request, Response } from 'express';
import { OwnerConsoleOnly, Phase2Only, Public, RateLimit } from '../../auth/decorators';
import { InstagramTokenCryptoService } from '../messaging/instagram-token-crypto.service';
import { InstagramInboundService } from './instagram-inbound.service';
import { InstagramOAuthIdentityService } from './instagram-oauth-identity.service';

/**
 * Meta Instagram Graph API Webhook & Lifecycle Callback Receiver.
 * Verified via constant-time X-Hub-Signature-256 on rawBody or Meta signed_request.
 */
@Phase2Only()
@OwnerConsoleOnly()
@Controller('webhooks/instagram')
export class InstagramWebhookController {
  constructor(
    private readonly cryptoSvc: InstagramTokenCryptoService,
    private readonly inboundService: InstagramInboundService,
    private readonly oauthIdentityService: InstagramOAuthIdentityService,
  ) {}

  private verifyChallenge(
    mode: string | undefined,
    verifyToken: string | undefined,
    challenge: string | undefined,
    res: Response,
  ) {
    const expectedToken = (process.env.META_WEBHOOK_VERIFY_TOKEN || '').trim();
    if (
      mode !== 'subscribe' ||
      !expectedToken ||
      !verifyToken ||
      !challenge
    ) {
      throw new ForbiddenException('Invalid Meta webhook verification parameters.');
    }
    const a = Buffer.from(verifyToken.trim(), 'utf8');
    const b = Buffer.from(expectedToken, 'utf8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      throw new ForbiddenException('Meta webhook verify token mismatch.');
    }
    res.status(HttpStatus.OK).type('text/plain').send(challenge);
  }

  @Public()
  @Get()
  verifyGlobal(
    @Query('hub.mode') mode: string | undefined,
    @Query('hub.verify_token') verifyToken: string | undefined,
    @Query('hub.challenge') challenge: string | undefined,
    @Res() res: Response,
  ) {
    this.verifyChallenge(mode, verifyToken, challenge, res);
  }

  @Public()
  @Get(':channelAccountId')
  verifyScoped(
    @Query('hub.mode') mode: string | undefined,
    @Query('hub.verify_token') verifyToken: string | undefined,
    @Query('hub.challenge') challenge: string | undefined,
    @Res() res: Response,
  ) {
    this.verifyChallenge(mode, verifyToken, challenge, res);
  }

  private assertValidSignature(
    req: RawBodyRequest<Request>,
    signatureHeader: string | undefined,
  ) {
    const appSecret = (
      process.env.META_INSTAGRAM_APP_SECRET ||
      process.env.META_APP_SECRET ||
      ''
    ).trim();
    if (!req.rawBody ||
      !this.cryptoSvc.verifyXHubSignature256(req.rawBody, signatureHeader, appSecret)) {
      throw new UnauthorizedException('Invalid or missing X-Hub-Signature-256.');
    }
  }

  @Public()
  @RateLimit(20, 60)
  @Header('Cache-Control', 'no-store')
  @Get('data-deletion/status')
  deletionStatus(@Query('code') code?: string) {
    return this.oauthIdentityService.metaDeletionStatus(code);
  }

  @Public()
  @Post('data-deletion')
  @HttpCode(HttpStatus.OK)
  async dataDeletionCallback(@Body() body: { signed_request?: string }) {
    if (!body?.signed_request) {
      throw new BadRequestException('signed_request is required.');
    }
    return this.oauthIdentityService.handleMetaSignedLifecycleCallback({
      mode: 'DATA_DELETION',
      signedRequest: body.signed_request,
    });
  }

  @Public()
  @Post('deauthorize')
  @HttpCode(HttpStatus.OK)
  async deauthorizeCallback(@Body() body: { signed_request?: string }) {
    if (!body?.signed_request) {
      throw new BadRequestException('signed_request is required.');
    }
    return this.oauthIdentityService.handleMetaSignedLifecycleCallback({
      mode: 'DEAUTHORIZE',
      signedRequest: body.signed_request,
    });
  }

  @Public()
  @Post()
  @HttpCode(HttpStatus.OK)
  async receiveGlobalWebhook(
    @Req() req: RawBodyRequest<Request>,
    @Headers('x-hub-signature-256') signatureHeader: string | undefined,
    @Body() payload: Record<string, unknown>,
  ) {
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
      throw new BadRequestException('Webhook payload must be a JSON object.');
    }
    this.assertValidSignature(req, signatureHeader);
    return this.inboundService.processWebhookPayload({ payload });
  }

  @Public()
  @Post(':channelAccountId')
  @HttpCode(HttpStatus.OK)
  async receiveScopedWebhook(
    @Param('channelAccountId') channelAccountId: string,
    @Req() req: RawBodyRequest<Request>,
    @Headers('x-hub-signature-256') signatureHeader: string | undefined,
    @Body() payload: Record<string, unknown>,
  ) {
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
      throw new BadRequestException('Webhook payload must be a JSON object.');
    }
    this.assertValidSignature(req, signatureHeader);
    return this.inboundService.processWebhookPayload({
      payload,
      channelAccountIdHint: channelAccountId,
    });
  }
}
