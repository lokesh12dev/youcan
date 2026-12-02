import {
  IsBoolean,
  IsEmail,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';

export type UserRole = 'CLIENT' | 'TRAINER' | 'OWNER';

export class RegisterDto {
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  name: string;

  @IsOptional()
  @IsEmail()
  email?: string;

  @IsOptional()
  @IsString()
  @MaxLength(24)
  phone?: string;

  @IsString()
  @MinLength(8)
  @MaxLength(128)
  password: string;

  // Accepted optionally only to detect and explicitly reject privileged signup attempts
  @IsOptional()
  @IsIn(['CLIENT', 'TRAINER', 'OWNER'])
  role?: UserRole;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  inviteCode?: string;
}

export class LoginDto {
  @IsString()
  @MinLength(1)
  @MaxLength(128)
  identifier: string; // email or phone

  @IsString()
  @MinLength(1)
  @MaxLength(128)
  password: string;
}

export class GoogleLoginDto {
  @IsString()
  @MinLength(10)
  idToken: string;
}

export class RequestOtpDto {
  @IsString()
  @MinLength(3)
  @MaxLength(128)
  target: string; // email (or phone for SMS when configured)

  @IsIn(['EMAIL', 'SMS', 'WHATSAPP'])
  channel: 'EMAIL' | 'SMS' | 'WHATSAPP';
}

export class VerifyOtpDto {
  @IsString()
  @MinLength(3)
  @MaxLength(128)
  target: string;

  @IsIn(['EMAIL', 'SMS', 'WHATSAPP'])
  channel: 'EMAIL' | 'SMS' | 'WHATSAPP';

  @IsString()
  @MinLength(6)
  @MaxLength(6)
  code: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  name?: string;
}

export class UpdateProfileDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  name?: string;

  @IsOptional()
  @IsBoolean()
  hidePhoneNumber?: boolean;

  @IsOptional()
  @IsIn(['METRIC', 'IMPERIAL'])
  preferredUnits?: 'METRIC' | 'IMPERIAL';

  @IsOptional()
  @IsIn(['LIGHT', 'DARK', 'SYSTEM'])
  preferredTheme?: 'LIGHT' | 'DARK' | 'SYSTEM';
}
