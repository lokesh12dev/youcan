import { Body, Controller, Delete, ForbiddenException, Get, Patch, Post } from '@nestjs/common';
import {
  ExchangeWebHandoffDto,
  GoogleLoginDto,
  IssueWebHandoffDto,
  LoginDto,
  RegisterDto,
  RequestOtpDto,
  ResetPasswordOtpDto,
  UpdateProfileDto,
  VerifyOtpDto,
} from './auth.dto';
import { AuthService } from './auth.service';
import { ClerkDevService } from './clerk/clerk-dev.service';
import { AuthenticatedUser, CurrentUser, Public, RateLimit } from './decorators';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService, private readonly clerk: ClerkDevService) {}

  @Public()
  @RateLimit(10, 60)
  @Post('register')
  register(@Body() dto: RegisterDto) {
    return this.authService.register(dto);
  }

  @Public()
  @RateLimit(15, 60)
  @Post('login')
  login(@Body() dto: LoginDto) {
    return this.authService.login(dto);
  }

  @Public()
  @RateLimit(10, 60)
  @Post('google')
  googleLogin(@Body() dto: GoogleLoginDto) {
    return this.authService.googleLogin(dto);
  }

  @Public()
  @RateLimit(5, 60)
  @Post('otp/request')
  requestOtp(@Body() dto: RequestOtpDto) {
    return this.authService.requestOtp(dto);
  }

  @Public()
  @RateLimit(10, 60)
  @Post('otp/verify')
  verifyOtp(@Body() dto: VerifyOtpDto) {
    return this.authService.verifyOtp(dto);
  }

  @Public()
  @RateLimit(5, 60)
  @Post('otp/reset-password')
  resetPasswordWithOtp(@Body() dto: ResetPasswordOtpDto) {
    return this.authService.resetPasswordWithOtp(dto);
  }

  @Get('me')
  getMe(@CurrentUser() user: AuthenticatedUser) {
    return this.authService.getMe(user.userId);
  }

  @Get('portal-context')
  getPortalContext(@CurrentUser() user: AuthenticatedUser) {
    return this.authService.getPortalContext(user.userId);
  }

  @RateLimit(20, 60)
  @Post('web-handoff/code')
  issueWebHandoffCode(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: IssueWebHandoffDto,
  ) {
    return this.authService.issueWebHandoffCode(user.userId, dto);
  }

  @Public()
  @RateLimit(20, 60)
  @Post('web-handoff/exchange')
  exchangeWebHandoffCode(@Body() dto: ExchangeWebHandoffDto) {
    return this.authService.exchangeWebHandoffCode(dto);
  }

  @Patch('me')
  updateMe(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdateProfileDto,
  ) {
    return this.authService.updateMe(user.userId, dto);
  }

  @Post('logout')
  logout(@CurrentUser() user: AuthenticatedUser) {
    if (user.authSource === 'clerk') return this.clerk.logout(user);
    return this.authService.logout(user.userId);
  }

  @Delete('me')
  deleteAccount(@CurrentUser() user: AuthenticatedUser) {
    if (user.authSource === 'clerk') {
      throw new ForbiddenException('Account deletion is unavailable for Clerk QA sessions.');
    }
    return this.authService.deleteAccount(user.userId);
  }
}
