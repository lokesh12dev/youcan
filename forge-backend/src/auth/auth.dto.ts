import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEmail,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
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

  @IsOptional()
  @IsIn(['SIGNIN', 'PASSWORD_RESET'])
  purpose?: 'SIGNIN' | 'PASSWORD_RESET';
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

export class ResetPasswordOtpDto {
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

  @IsString()
  @MinLength(8)
  @MaxLength(128)
  newPassword: string;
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

  @IsOptional()
  @IsString()
  @MaxLength(500)
  avatarUrl?: string;

  @IsOptional()
  @IsIn(['FAT_LOSS', 'MUSCLE_BUILDING', 'STRENGTH', 'ENDURANCE'])
  onboardingGoal?: 'FAT_LOSS' | 'MUSCLE_BUILDING' | 'STRENGTH' | 'ENDURANCE';

  @IsOptional()
  @IsIn(['BEGINNER', 'INTERMEDIATE', 'ADVANCED'])
  onboardingExperience?: 'BEGINNER' | 'INTERMEDIATE' | 'ADVANCED';

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(8)
  @IsString({ each: true })
  onboardingEquipment?: string[];

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(7)
  onboardingDaysPerWeek?: number;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(7)
  @IsInt({ each: true })
  @Min(1, { each: true })
  @Max(7, { each: true })
  onboardingWeekdays?: number[];

  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  onboardingBirthday?: string;

  @IsOptional()
  @IsNumber()
  @Min(50)
  @Max(300)
  heightCm?: number;

  @IsOptional()
  @IsNumber()
  @Min(20)
  @Max(400)
  weightKg?: number;

  @IsOptional()
  @IsIn(['avt_08_01', 'avt_08_02', 'avt_08_03', 'avt_08_04', 'avt_08_05', 'avt_08_06'])
  artworkAvatarId?: string;

  @IsOptional()
  @IsBoolean()
  onboardingCompleted?: boolean;
}

export class IssueWebHandoffDto {
  @IsOptional()
  @IsString()
  @MaxLength(200)
  redirectOrigin?: string;

  @IsString()
  @Matches(/^[A-Za-z0-9\-_]{43,128}$/, {
    message: 'Valid PKCE S256 codeChallenge (43-128 base64url characters) is required.',
  })
  codeChallenge: string;
}

export class ExchangeWebHandoffDto {
  @IsString()
  @MinLength(16)
  @MaxLength(128)
  code: string;

  @IsString()
  @MinLength(5)
  @MaxLength(200)
  redirectOrigin: string;

  @IsString()
  @Matches(/^[A-Za-z0-9\-_]{43,128}$/, {
    message: 'Valid PKCE codeVerifier (43-128 base64url characters) is required.',
  })
  codeVerifier: string;
}

