import { Controller, Headers, HttpCode, Post, RawBodyRequest, Req } from '@nestjs/common';
import type { Request } from 'express';
import { AuthenticatedUser, CurrentUser, Public, RateLimit } from '../decorators';
import { ClerkDevService, clerkAuthorizationToken } from './clerk-dev.service';

@Controller('auth/clerk')
export class ClerkDevController {
  constructor(private readonly clerk: ClerkDevService) {}

  @RateLimit(8, 60)
  @Post('link')
  link(
    @CurrentUser() user: AuthenticatedUser,
    @Headers('x-forge-clerk-token') token?: string,
  ) {
    return this.clerk.link(user, token);
  }

  @Public()
  @RateLimit(8, 60)
  @Post('enroll')
  enroll(@Headers('authorization') authorization?: string) {
    return this.clerk.enroll(clerkAuthorizationToken(authorization));
  }

  @Public()
  @HttpCode(200)
  @Post('webhook')
  webhook(@Req() request: RawBodyRequest<Request>,
    @Headers('svix-id') id?: string,
    @Headers('svix-timestamp') timestamp?: string,
    @Headers('svix-signature') signature?: string,
  ) {
    return this.clerk.webhook(request.rawBody, { id, timestamp, signature });
  }
}
