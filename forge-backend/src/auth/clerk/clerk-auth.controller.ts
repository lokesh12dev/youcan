import {
  Body,
  Controller,
  Delete,
  Get,
  Post,
  RawBodyRequest,
  Req,
} from '@nestjs/common';
import { IsString, MaxLength, MinLength } from 'class-validator';
import { Request } from 'express';
import { AuthenticatedUser, CurrentUser, Public, RateLimit } from '../decorators';
import { ClerkTokenVerifierService } from './clerk-verifier.service';

export class ClerkTokenDto {
  @IsString()
  @MinLength(20)
  @MaxLength(8192)
  clerkToken: string;
}

@Controller('auth/clerk')
export class ClerkAuthController {
  constructor(private readonly clerkService: ClerkTokenVerifierService) {}

  @Public()
  @Get('status')
  status() {
    return this.clerkService.getStatus();
  }

  @Public()
  @RateLimit(15, 60)
  @Post('exchange')
  exchange(@Body() dto: ClerkTokenDto) {
    return this.clerkService.exchangeClerkTokenForForgeSession(dto.clerkToken);
  }

  @RateLimit(10, 60)
  @Post('oauth-link')
  link(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: ClerkTokenDto,
  ) {
    return this.clerkService.linkClerkAccountToForgeUser(
      user.userId,
      dto.clerkToken,
    );
  }

  @Delete('oauth-link')
  unlink(@CurrentUser() user: AuthenticatedUser) {
    return this.clerkService.unlinkClerkAccountFromForgeUser(user.userId);
  }
}

@Controller('webhooks')
export class ClerkWebhookController {
  constructor(private readonly clerkService: ClerkTokenVerifierService) {}

  @Public()
  @RateLimit(120, 60)
  @Post('clerk')
  handleWebhook(@Req() req: RawBodyRequest<Request>) {
    const rawBody =
      req.rawBody ??
      (Buffer.isBuffer(req.body)
        ? req.body
        : Buffer.from(JSON.stringify(req.body ?? {}), 'utf8'));
    const fullUrl = `${req.protocol || 'https'}://${req.get('host') || 'localhost'}${req.originalUrl || '/api/v1/webhooks/clerk'}`;
    return this.clerkService.verifyAndProcessWebhook(
      rawBody,
      req.headers as Record<string, string | string[] | undefined>,
      fullUrl,
    );
  }
}
