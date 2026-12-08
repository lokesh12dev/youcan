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
import { isOwnerConsoleEnabled, isPhase2Enabled } from './auth.constants';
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

export interface AuthUserResponse {
  id: string;
  role: string;
  email: string | null;
  phone: string | null;
  name: string;
  avatarUrl: string | null;
  clerkUserId?: string | null;
  activeGymId: string | null;
  hidePhoneNumber: boolean;
  preferredUnits: string;
  preferredTheme: string;
  onboardingGoal?: string | null;
  onboardingExperience?: string | null;
  onboardingEquipmentJson?: string | null;
  onboardingDaysPerWeek?: number | null;
  onboardingWeekdaysJson?: string | null;
  onboardingBirthday?: string | null;
  heightCm?: number | null;
  weightKg?: number | null;
  artworkAvatarId?: string | null;
  onboardingCompleted?: boolean;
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

  private safeJsonStringArray(raw?: string | null): string[] {
    if (!raw) return [];
    try {
      const parsed = JSON.parse(raw) as unknown;
      return Array.isArray(parsed) ? parsed.map((v) => String(v)) : [];
    } catch {
      return [];
    }
  }

  private safeJsonIntArray(raw?: string | null): number[] {
    if (!raw) return [];
    try {
      const parsed = JSON.parse(raw) as unknown;
      return Array.isArray(parsed)
        ? parsed.map((v) => Number(v)).filter((n) => Number.isInteger(n))
        : [];
    } catch {
      return [];
    }
  }

  toPublicUser(user: AuthUserResponse) {
    return this.sanitizeUser(user);
  }

  issueSessionForUser(user: AuthUserResponse) {
    return this.signTokens(user);
  }

  private sanitizeUser(user: AuthUserResponse) {
    return {
      id: user.id,
      name: user.name,
      email: user.email,
      phone: user.phone,
      role: user.role,
      avatarUrl: user.avatarUrl,
      clerkLinked: Boolean(user.clerkUserId),
      activeGymId: user.activeGymId,
      hidePhoneNumber: user.hidePhoneNumber,
      preferredUnits: user.preferredUnits,
      preferredTheme: user.preferredTheme,
      onboardingGoal: user.onboardingGoal ?? null,
      onboardingExperience: user.onboardingExperience ?? null,
      onboardingEquipment: this.safeJsonStringArray(user.onboardingEquipmentJson),
      onboardingDaysPerWeek: user.onboardingDaysPerWeek ?? null,
      onboardingWeekdays: this.safeJsonIntArray(user.onboardingWeekdaysJson),
      onboardingBirthday: user.onboardingBirthday ?? null,
      heightCm: user.heightCm ?? null,
      weightKg: user.weightKg ?? null,
      artworkAvatarId: user.artworkAvatarId ?? null,
      onboardingCompleted: Boolean(user.onboardingCompleted),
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
    let user = await this.prisma.user.findUnique({ where: { googleId: tokenInfo.sub } });
    if (!user) {
      const existingByEmail = await this.prisma.user.findUnique({ where: { email } });
      if (existingByEmail) {
        if (existingByEmail.googleId && existingByEmail.googleId !== tokenInfo.sub) {
          throw new UnauthorizedException('Google account mismatch for this email.');
        }
        throw new ConflictException(
          'An existing FORGE account already uses this email. Sign in with your FORGE password instead of auto-merging via Google.',
        );
      }
      user = await this.prisma.user.create({
        data: {
          email,
          name: tokenInfo.name?.trim() || 'YOUCAN Member',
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

    const purpose = dto.purpose ?? 'SIGNIN';
    const code = crypto.randomInt(100000, 1000000).toString();
    const expiresAt = new Date(Date.now() + 5 * 60 * 1000);

    await this.prisma.$transaction(async (tx) => {
      await tx.otpCode.updateMany({
        where: {
          target,
          channel: dto.channel,
          purpose,
          consumed: false,
        },
        data: { consumed: true },
      });

      await tx.otpCode.create({
        data: {
          target,
          channel: dto.channel,
          purpose,
          codeHash: this.hashOtp(code),
          expiresAt,
        },
      });
    });

    const exposeDevPreview =
      process.env.NODE_ENV === 'test' ||
      (process.env.NODE_ENV !== 'production' &&
        process.env.ALLOW_DEV_OTP_PREVIEW === 'true');

    if (exposeDevPreview) {
      this.logger.log(`[OTP:${dto.channel}:${purpose}] Issued test/dev OTP for ${target}`);
    }

    return {
      sent: true,
      channel: dto.channel,
      purpose,
      expiresInSeconds: 300,
      devOtpPreview: exposeDevPreview ? code : undefined,
    };
  }

  private async consumeValidOtp(
    rawTarget: string,
    channel: 'EMAIL' | 'SMS' | 'WHATSAPP',
    purpose: 'SIGNIN' | 'PASSWORD_RESET',
    code: string,
    db: Parameters<Parameters<PrismaService['$transaction']>[0]>[0] | PrismaService = this.prisma,
  ): Promise<string> {
    if (channel === 'WHATSAPP' || channel === 'SMS') {
      throw new BadRequestException(`${channel} OTP is disabled. Use Email OTP.`);
    }

    const target = rawTarget.trim().toLowerCase();
    const record = await db.otpCode.findFirst({
      where: {
        target,
        channel,
        purpose,
        consumed: false,
        expiresAt: { gt: new Date() },
      },
      orderBy: { createdAt: 'desc' },
    });

    if (!record || record.attempts >= 5) {
      throw new UnauthorizedException('Invalid or expired OTP.');
    }

    const providedBuf = Buffer.from(this.hashOtp(code.trim()), 'utf8');
    const expectedBuf = Buffer.from(record.codeHash, 'utf8');
    const matches =
      providedBuf.length === expectedBuf.length &&
      crypto.timingSafeEqual(providedBuf, expectedBuf);

    if (!matches) {
      await this.prisma.otpCode.updateMany({
        where: {
          id: record.id,
          consumed: false,
          attempts: { lt: 5 },
        },
        data: {
          attempts: { increment: 1 },
        },
      });
      await this.prisma.otpCode.updateMany({
        where: {
          id: record.id,
          consumed: false,
          attempts: { gte: 5 },
        },
        data: { consumed: true },
      });
      throw new UnauthorizedException('Invalid or expired OTP.');
    }

    const claimed = await db.otpCode.updateMany({
      where: {
        id: record.id,
        consumed: false,
        attempts: { lt: 5 },
        purpose,
      },
      data: { consumed: true },
    });

    if (claimed.count !== 1) {
      throw new UnauthorizedException('Invalid or expired OTP.');
    }

    return target;
  }

  async verifyOtp(dto: VerifyOtpDto) {
    const result = await this.prisma.$transaction(async (tx) => {
      const target = await this.consumeValidOtp(
        dto.target,
        dto.channel,
        'SIGNIN',
        dto.code,
        tx,
      );

      let isNewUser = false;
      let found = await tx.user.findUnique({ where: { email: target } });
      if (!found) {
        isNewUser = true;
        found = await tx.user.create({
          data: {
            name: dto.name?.trim() || 'YOUCAN Member',
            email: target,
            role: 'CLIENT',
          },
        });
      }
      return { user: found, isNewUser };
    });

    return {
      ...this.signTokens(result.user),
      isNewUser: result.isNewUser,
    };
  }

  async resetPasswordWithOtp(dto: ResetPasswordOtpDto) {
    if (Buffer.byteLength(dto.newPassword, 'utf8') > 72) {
      throw new BadRequestException('Password must be 72 UTF-8 bytes or fewer.');
    }
    const passwordHash = await bcrypt.hash(dto.newPassword, 10);

    const updated = await this.prisma.$transaction(async (tx) => {
      const target = await this.consumeValidOtp(
        dto.target,
        dto.channel,
        'PASSWORD_RESET',
        dto.code,
        tx,
      );

      const existing = await tx.user.findUnique({ where: { email: target } });
      if (!existing) {
        throw new UnauthorizedException('Invalid or expired OTP.');
      }

      return tx.user.update({
        where: { id: existing.id },
        data: {
          passwordHash,
          tokenVersion: { increment: 1 },
        },
      });
    });

    return this.signTokens(updated);
  }

  async getMe(userId: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      throw new UnauthorizedException('User account not found.');
    }
    return this.sanitizeUser(user);
  }

  async updateMe(userId: string, dto: UpdateProfileDto) {
    if (dto.avatarUrl !== undefined) {
      const trimmedAvatar = dto.avatarUrl.trim();
      const allowedUrl =
        trimmedAvatar.startsWith('https://') || trimmedAvatar.startsWith('/media/');
      if (trimmedAvatar.length > 0 && !allowedUrl) {
        throw new BadRequestException(
          'avatarUrl must be a valid HTTPS Cloudinary URL or internal /media/ path.',
        );
      }
    }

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
        ...(dto.avatarUrl !== undefined
          ? { avatarUrl: dto.avatarUrl.trim() || null }
          : {}),
        ...(dto.onboardingGoal !== undefined
          ? { onboardingGoal: dto.onboardingGoal }
          : {}),
        ...(dto.onboardingExperience !== undefined
          ? { onboardingExperience: dto.onboardingExperience }
          : {}),
        ...(dto.onboardingEquipment !== undefined
          ? {
              onboardingEquipmentJson: JSON.stringify(
                dto.onboardingEquipment.map((item) => item.trim()).filter(Boolean),
              ),
            }
          : {}),
        ...(dto.onboardingDaysPerWeek !== undefined
          ? { onboardingDaysPerWeek: dto.onboardingDaysPerWeek }
          : {}),
        ...(dto.onboardingWeekdays !== undefined
          ? { onboardingWeekdaysJson: JSON.stringify(dto.onboardingWeekdays) }
          : {}),
        ...(dto.onboardingBirthday !== undefined
          ? { onboardingBirthday: dto.onboardingBirthday }
          : {}),
        ...(dto.heightCm !== undefined ? { heightCm: dto.heightCm } : {}),
        ...(dto.weightKg !== undefined ? { weightKg: dto.weightKg } : {}),
        ...(dto.artworkAvatarId !== undefined
          ? { artworkAvatarId: dto.artworkAvatarId }
          : {}),
        ...(dto.onboardingCompleted !== undefined
          ? { onboardingCompleted: dto.onboardingCompleted }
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

  private getAllowedOwnerWebOrigins(): string[] {
    const defaults = [
      'http://127.0.0.1:3100',
      'http://localhost:3100',
      'http://10.0.2.2:3100',
      'https://forge-fitness-owner-web.onrender.com',
    ];
    const configured = process.env.OWNER_WEB_ORIGIN?.trim();
    if (configured) {
      try {
        defaults.unshift(new URL(configured).origin);
      } catch {
        this.logger.warn(`Ignoring invalid OWNER_WEB_ORIGIN: ${configured}`);
      }
    }
    return Array.from(new Set(defaults));
  }

  private resolveValidatedOwnerOrigin(requestedOrigin?: string): string {
    const allowed = this.getAllowedOwnerWebOrigins();
    const candidate = requestedOrigin?.trim() || allowed[0];
    let parsed: URL;
    try {
      parsed = new URL(candidate);
    } catch {
      throw new BadRequestException('Invalid Owner Web origin.');
    }
    if (!allowed.includes(parsed.origin)) {
      throw new ForbiddenException(`Origin ${parsed.origin} is not authorized for Owner Web handoff.`);
    }
    return parsed.origin;
  }

  async getPortalContext(userId: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      throw new UnauthorizedException('User account not found.');
    }

    const phase2WorkspacesEnabled = isPhase2Enabled();
    const ownerConsoleEnabled = isOwnerConsoleEnabled();

    const [orgMemberships, clientMembershipsCount, trainerRosterCount] = await Promise.all([
      this.prisma.orgMembership.findMany({
        where: { userId, isActive: true, revokedAt: null },
        include: {
          organization: {
            select: {
              id: true,
              name: true,
              baseCurrency: true,
              timezone: true,
            },
          },
          branchScopes: {
            select: {
              branch: { select: { id: true, name: true, code: true } },
            },
          },
        },
      }),
      this.prisma.gymMembership.count({
        where: { userId, status: { in: ['ACTIVE', 'PAUSED'] } },
      }),
      this.prisma.gymMembership.count({
        where: { trainerId: userId, status: { in: ['ACTIVE', 'PAUSED'] } },
      }),
    ]);

    const activeOrgs = orgMemberships;
    const consoleRoles = new Set([
      'OWNER',
      'ADMIN',
      'BRANCH_MANAGER',
      'ACCOUNTANT',
      'SALES_RECEPTION',
      'INVENTORY_MANAGER',
      'HR_MANAGER',
      'AUDITOR',
    ]);
    const ownerConsoleOrgs = activeOrgs.filter((m) => consoleRoles.has(m.role));
    const hasTrainerMembership = activeOrgs.some((m) => m.role === 'TRAINER');

    const isOwnerAuthorized = ownerConsoleEnabled && (ownerConsoleOrgs.length > 0 || user.role === 'OWNER');
    const isTrainerAuthorized =
      phase2WorkspacesEnabled &&
      (user.role === 'TRAINER' || hasTrainerMembership || trainerRosterCount > 0);
    const isClientAuthorized = user.role === 'CLIENT' || clientMembershipsCount > 0;

    const authorizedPortals: Array<'OWNER' | 'TRAINER' | 'CLIENT'> = [];
    if (isOwnerAuthorized) authorizedPortals.push('OWNER');
    if (isTrainerAuthorized) authorizedPortals.push('TRAINER');
    if (isClientAuthorized) authorizedPortals.push('CLIENT');

    let primaryPortal: 'OWNER' | 'TRAINER' | 'CLIENT' | null = null;
    if (isOwnerAuthorized && (user.role === 'OWNER' || !isClientAuthorized)) {
      primaryPortal = 'OWNER';
    } else if (isTrainerAuthorized && (user.role === 'TRAINER' || !isClientAuthorized)) {
      primaryPortal = 'TRAINER';
    } else if (authorizedPortals.length > 0) {
      primaryPortal = authorizedPortals[0];
    }

    let blockedReason: string | null = null;
    if (authorizedPortals.length === 0) {
      if (user.role === 'OWNER' && !ownerConsoleEnabled) {
        blockedReason = 'Owner Web CRM access is disabled under current server feature flags.';
      } else if (user.role === 'TRAINER' && !phase2WorkspacesEnabled) {
        blockedReason = 'Trainer coaching portal is disabled during Phase 1 pilot mode.';
      } else {
        blockedReason = 'No authorized workspace portal is assigned to this account.';
      }
    }

    return {
      userId: user.id,
      name: user.name,
      email: user.email,
      accountRole: user.role,
      primaryPortal,
      authorizedPortals,
      isClientAuthorized,
      isTrainerAuthorized,
      isOwnerAuthorized,
      phase2WorkspacesEnabled,
      ownerConsoleEnabled,
      ownerWebOrigin: this.getAllowedOwnerWebOrigins()[0],
      blockedReason,
      organizations: activeOrgs.map((m) => ({
        orgId: m.organization.id,
        orgName: m.organization.name,
        role: m.role,
        scopeMode: m.scopeMode,
        branches: m.branchScopes.map((bs) => bs.branch),
      })),
    };
  }

  async issueWebHandoffCode(userId: string, dto: IssueWebHandoffDto) {
    const ctx = await this.getPortalContext(userId);
    if (!ctx.isOwnerAuthorized) {
      throw new ForbiddenException(
        ctx.blockedReason || 'Owner or business console authorization is required for Owner Web handoff.',
      );
    }
    const targetOrigin = this.resolveValidatedOwnerOrigin(dto.redirectOrigin);
    if (!dto.codeChallenge || !/^[A-Za-z0-9\-_]{43,128}$/.test(dto.codeChallenge)) {
      throw new BadRequestException('Valid PKCE S256 codeChallenge is required.');
    }

    const rawCode = crypto.randomBytes(32).toString('base64url');
    const codeHash = this.hashOtp(rawCode);
    const expiresAt = new Date(Date.now() + 90 * 1000);

    await this.prisma.webHandoffCode.create({
      data: {
        codeHash,
        userId,
        targetOrigin,
        codeChallenge: dto.codeChallenge,
        expiresAt,
      },
    });

    const handoffUrl = `${targetOrigin}/handoff?code=${encodeURIComponent(rawCode)}`;
    return {
      code: rawCode,
      expiresInSeconds: 90,
      targetOrigin,
      handoffUrl,
    };
  }

  async exchangeWebHandoffCode(dto: ExchangeWebHandoffDto) {
    const targetOrigin = this.resolveValidatedOwnerOrigin(dto.redirectOrigin);
    const codeHash = this.hashOtp(dto.code.trim());
    const now = new Date();

    const record = await this.prisma.webHandoffCode.findUnique({
      where: { codeHash },
    });
    if (!record || record.consumedAt || record.expiresAt <= now) {
      throw new UnauthorizedException('Owner Web handoff code is invalid or expired.');
    }
    if (record.targetOrigin !== targetOrigin) {
      throw new ForbiddenException('Handoff origin mismatch.');
    }
    if (!record.codeChallenge || !dto.codeVerifier) {
      throw new UnauthorizedException('PKCE codeVerifier binding is required.');
    }
    const computed = crypto
      .createHash('sha256')
      .update(dto.codeVerifier)
      .digest('base64url');
    const expectedBuf = Buffer.from(record.codeChallenge);
    const computedBuf = Buffer.from(computed);
    if (
      expectedBuf.length !== computedBuf.length ||
      !crypto.timingSafeEqual(expectedBuf, computedBuf)
    ) {
      throw new UnauthorizedException('Invalid PKCE codeVerifier.');
    }

    const consumed = await this.prisma.webHandoffCode.updateMany({
      where: { id: record.id, consumedAt: null, expiresAt: { gt: now } },
      data: { consumedAt: now },
    });
    if (consumed.count !== 1) {
      throw new UnauthorizedException('Owner Web handoff code has already been used.');
    }

    const user = await this.prisma.user.findUnique({ where: { id: record.userId } });
    if (!user) {
      throw new UnauthorizedException('Account not found.');
    }

    const ctx = await this.getPortalContext(user.id);
    if (!ctx.isOwnerAuthorized) {
      throw new ForbiddenException('Owner console authorization has been revoked.');
    }

    try {
      await this.prisma.ownerAuditLog.create({
        data: {
          organizationId: ctx.organizations[0]?.orgId ?? null,
          actorUserId: user.id,
          action: 'WEB_HANDOFF_EXCHANGED',
          resourceType: 'AUTH_SESSION',
          resourceId: record.id,
          metadataJson: JSON.stringify({ targetOrigin }),
        },
      });
    } catch {
      // Audit logging best-effort if no org assigned yet
    }

    return {
      ...this.signTokens(user),
      portalContext: ctx,
    };
  }
}
