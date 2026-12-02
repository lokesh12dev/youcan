import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import * as crypto from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import {
  GoogleLoginDto,
  LoginDto,
  RegisterDto,
  RequestOtpDto,
  UpdateProfileDto,
  VerifyOtpDto,
} from './auth.dto';

export interface AuthUserResponse {
  id: string;
  role: string;
  email: string | null;
  phone: string | null;
  name: string;
  activeGymId: string | null;
  hidePhoneNumber: boolean;
  preferredUnits: string;
  preferredTheme: string;
  tokenVersion: number;
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
  ) {}

  private hashOtp(code: string): string {
    return crypto.createHash('sha256').update(code).digest('hex');
  }

  private sanitizeUser(user: AuthUserResponse) {
    return {
      id: user.id,
      name: user.name,
      email: user.email,
      phone: user.phone,
      role: user.role,
      activeGymId: user.activeGymId,
      hidePhoneNumber: user.hidePhoneNumber,
      preferredUnits: user.preferredUnits,
      preferredTheme: user.preferredTheme,
    };
  }

  private signTokens(user: AuthUserResponse) {
    const payload = {
      sub: user.id,
      role: user.role,
      tv: user.tokenVersion,
    };
    return {
      accessToken: this.jwtService.sign(payload),
      user: this.sanitizeUser(user),
    };
  }

  async register(dto: RegisterDto) {
    if (dto.role && dto.role !== 'CLIENT') {
      throw new ForbiddenException(
        'Only individual member (CLIENT) accounts may self-register during the pilot.',
      );
    }

    if (!dto.email && !dto.phone) {
      throw new BadRequestException('Either email or phone is required.');
    }

    if (Buffer.byteLength(dto.password, 'utf8') > 72) {
      throw new BadRequestException('Password must be at most 72 UTF-8 bytes.');
    }

    if (dto.email) {
      const existing = await this.prisma.user.findUnique({
        where: { email: dto.email.toLowerCase().trim() },
      });
      if (existing) throw new ConflictException('Email already registered.');
    }

    if (dto.phone) {
      const existing = await this.prisma.user.findUnique({
        where: { phone: dto.phone.trim() },
      });
      if (existing) throw new ConflictException('Phone already registered.');
    }

    const passwordHash = await bcrypt.hash(dto.password, 10);

    let linkedGymId: string | null = null;
    if (dto.inviteCode) {
      const gym = await this.prisma.gym.findUnique({
        where: { inviteCode: dto.inviteCode.trim().toUpperCase() },
      });
      if (!gym) throw new BadRequestException('Invalid gym invite code.');
      linkedGymId = gym.id;
    }

    const user = await this.prisma.user.create({
      data: {
        name: dto.name.trim(),
        email: dto.email?.toLowerCase().trim() ?? null,
        phone: dto.phone?.trim() ?? null,
        passwordHash,
        role: 'CLIENT',
        activeGymId: linkedGymId,
      },
    });

    if (linkedGymId) {
      await this.prisma.gymMembership.create({
        data: { userId: user.id, gymId: linkedGymId },
      });
    }

    return this.signTokens(user);
  }

  async login(dto: LoginDto) {
    const id = dto.identifier.trim();
    const user = await this.prisma.user.findFirst({
      where: {
        OR: [{ email: id.toLowerCase() }, { phone: id }],
      },
    });
    if (!user || !user.passwordHash) {
      throw new UnauthorizedException('Invalid credentials.');
    }
    const valid = await bcrypt.compare(dto.password, user.passwordHash);
    if (!valid) {
      throw new UnauthorizedException('Invalid credentials.');
    }
    return this.signTokens(user);
  }

  async googleLogin(dto: GoogleLoginDto) {
    const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
    if (!clientId) {
      throw new UnauthorizedException(
        'Google Sign-In is not configured on this server.',
      );
    }

    let tokenInfo: {
      aud?: string;
      sub?: string;
      email?: string;
      email_verified?: string | boolean;
      name?: string;
    };
    try {
      const res = await fetch(
        `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(dto.idToken)}`,
      );
      if (!res.ok) {
        throw new UnauthorizedException('Invalid Google ID token.');
      }
      tokenInfo = (await res.json()) as typeof tokenInfo;
    } catch (err) {
      if (err instanceof UnauthorizedException) throw err;
      throw new UnauthorizedException('Unable to verify Google ID token.');
    }

    const isVerified =
      tokenInfo.email_verified === true || tokenInfo.email_verified === 'true';
    if (
      tokenInfo.aud !== clientId ||
      !isVerified ||
      !tokenInfo.email ||
      !tokenInfo.sub
    ) {
      throw new UnauthorizedException('Unverified Google ID token.');
    }

    const email = tokenInfo.email.toLowerCase();
    let user = await this.prisma.user.findUnique({ where: { email } });
    if (!user) {
      user = await this.prisma.user.create({
        data: {
          email,
          name: tokenInfo.name?.trim() || 'Forge Member',
          googleId: tokenInfo.sub,
          role: 'CLIENT',
        },
      });
    }
    return this.signTokens(user);
  }

  async requestOtp(dto: RequestOtpDto) {
    if (dto.channel === 'WHATSAPP') {
      throw new BadRequestException(
        'WhatsApp OTP via unofficial gateway is disabled for security. Use Email & Password or Email OTP.',
      );
    }

    if (dto.channel === 'SMS') {
      throw new BadRequestException(
        'SMS OTP provider is not configured. Use Email & Password or Email OTP.',
      );
    }

    const target = dto.target.trim().toLowerCase();
    if (!target.includes('@')) {
      throw new BadRequestException('Valid email address required for Email OTP.');
    }

    const code = crypto.randomInt(100000, 1000000).toString();
    const expiresAt = new Date(Date.now() + 5 * 60 * 1000);

    await this.prisma.otpCode.create({
      data: {
        target,
        channel: dto.channel,
        codeHash: this.hashOtp(code),
        expiresAt,
      },
    });

    const exposeDevPreview =
      process.env.NODE_ENV === 'test' ||
      (process.env.NODE_ENV !== 'production' &&
        process.env.ALLOW_DEV_OTP_PREVIEW === 'true');

    if (exposeDevPreview) {
      this.logger.log(`[OTP:${dto.channel}] Issued test/dev OTP for ${target}`);
    }

    return {
      sent: true,
      channel: dto.channel,
      expiresInSeconds: 300,
      devOtpPreview: exposeDevPreview ? code : undefined,
    };
  }

  async verifyOtp(dto: VerifyOtpDto) {
    if (dto.channel === 'WHATSAPP' || dto.channel === 'SMS') {
      throw new BadRequestException(
        `${dto.channel} OTP is disabled. Use Email OTP.`,
      );
    }

    const target = dto.target.trim().toLowerCase();
    const record = await this.prisma.otpCode.findFirst({
      where: {
        target,
        channel: dto.channel,
        consumed: false,
        expiresAt: { gt: new Date() },
      },
      orderBy: { createdAt: 'desc' },
    });

    if (!record || record.attempts >= 5) {
      throw new UnauthorizedException('Invalid or expired OTP.');
    }

    const providedHash = this.hashOtp(dto.code.trim());
    if (providedHash !== record.codeHash) {
      const nextAttempts = record.attempts + 1;
      await this.prisma.otpCode.update({
        where: { id: record.id },
        data: {
          attempts: nextAttempts,
          consumed: nextAttempts >= 5,
        },
      });
      throw new UnauthorizedException('Invalid or expired OTP.');
    }

    await this.prisma.otpCode.update({
      where: { id: record.id },
      data: { consumed: true },
    });

    let user = await this.prisma.user.findUnique({ where: { email: target } });
    if (!user) {
      user = await this.prisma.user.create({
        data: {
          name: dto.name?.trim() || 'Forge Member',
          email: target,
          role: 'CLIENT',
        },
      });
    }

    return this.signTokens(user);
  }

  async getMe(userId: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      throw new UnauthorizedException('User account not found.');
    }
    return this.sanitizeUser(user);
  }

  async updateMe(userId: string, dto: UpdateProfileDto) {
    const updated = await this.prisma.user.update({
      where: { id: userId },
      data: {
        ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
        ...(dto.hidePhoneNumber !== undefined
          ? { hidePhoneNumber: dto.hidePhoneNumber }
          : {}),
        ...(dto.preferredUnits !== undefined
          ? { preferredUnits: dto.preferredUnits }
          : {}),
        ...(dto.preferredTheme !== undefined
          ? { preferredTheme: dto.preferredTheme }
          : {}),
      },
    });
    return this.sanitizeUser(updated);
  }

  async logout(userId: string) {
    await this.prisma.user.update({
      where: { id: userId },
      data: { tokenVersion: { increment: 1 } },
    });
    return { loggedOut: true };
  }

  async deleteAccount(userId: string) {
    await this.prisma.user.delete({ where: { id: userId } });
    return { deleted: true };
  }
}
