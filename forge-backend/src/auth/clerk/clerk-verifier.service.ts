import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { verifyToken } from '@clerk/backend';
import { verifyWebhook } from '@clerk/backend/webhooks';
import { getClerkConfig } from '../auth.constants';
import { PrismaService } from '../../prisma/prisma.service';
import { AuthService } from '../auth.service';

export interface ClerkVerifiedClaims {
  clerkUserId: string;
  sessionId: string | null;
  issuer: string | null;
  authorizedParty: string | null;
  email: string | null;
  emailVerified: boolean;
  phone: string | null;
  name: string | null;
  imageUrl: string | null;
}

@Injectable()
export class ClerkTokenVerifierService {
  private readonly logger = new Logger(ClerkTokenVerifierService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly authService: AuthService,
  ) {}

  getStatus() {
    const cfg = getClerkConfig();
    return {
      provider: 'CLERK',
      enabled: cfg.enabled,
      configured: Boolean(cfg.secretKey && cfg.publishableKey),
      publishableKeyConfigured: Boolean(cfg.publishableKey),
      secretKeyConfigured: Boolean(cfg.secretKey),
      webhookSecretConfigured: Boolean(cfg.webhookSigningSecret),
      issuerConfigured: Boolean(cfg.issuer),
      connected: cfg.enabled && Boolean(cfg.secretKey && cfg.publishableKey),
    };
  }

  assertClerkEnabledAndConfigured() {
    const cfg = getClerkConfig();
    if (!cfg.enabled) {
      throw new ForbiddenException(
        'Clerk authentication is disabled behind feature flag ENABLE_CLERK_AUTH=false.',
      );
    }
    if (!cfg.secretKey && !cfg.jwtKey) {
      throw new UnauthorizedException(
        'Clerk authentication is not configured (missing CLERK_SECRET_KEY).',
      );
    }
    return cfg;
  }

  async verifyClerkBearerToken(token: string): Promise<ClerkVerifiedClaims> {
    const cfg = this.assertClerkEnabledAndConfigured();
    const cleaned = token.replace(/^Bearer\s+/i, '').trim();
    if (!cleaned || cleaned.split('.').length !== 3) {
      throw new UnauthorizedException('Malformed Clerk session token.');
    }

    let payload: Record<string, unknown>;
    try {
      const result = (await verifyToken(cleaned, {
        ...(cfg.secretKey ? { secretKey: cfg.secretKey } : {}),
        ...(cfg.jwtKey ? { jwtKey: cfg.jwtKey } : {}),
        ...(cfg.authorizedParties.length > 0
          ? { authorizedParties: cfg.authorizedParties }
          : {}),
      })) as unknown as {
        data?: Record<string, unknown>;
        errors?: Array<{ message?: string }>;
        sub?: string;
      };
      if (result.errors && result.errors.length > 0) {
        const msg = result.errors.map((e) => e.message).filter(Boolean).join('; ');
        throw new Error(msg || 'Clerk verification error');
      }
      payload = (result.data ?? result) as Record<string, unknown>;
    } catch (err) {
      this.logger.warn(
        `Clerk token verification rejected: ${err instanceof Error ? err.message : 'invalid'}`,
      );
      throw new UnauthorizedException('Invalid or expired Clerk session token.');
    }

    const clerkUserId = typeof payload.sub === 'string' ? payload.sub.trim() : '';
    if (!clerkUserId) {
      throw new UnauthorizedException('Clerk token missing subject claim.');
    }

    const issuer = typeof payload.iss === 'string' ? payload.iss : null;
    if (cfg.issuer && issuer !== cfg.issuer) {
      throw new UnauthorizedException('Clerk token issuer mismatch.');
    }

    const emailRaw =
      typeof payload.email === 'string'
        ? payload.email
        : typeof payload.primary_email === 'string'
          ? payload.primary_email
          : null;
    const emailVerified =
      payload.email_verified === true || payload.email_verified === 'true';

    return {
      clerkUserId,
      sessionId: typeof payload.sid === 'string' ? payload.sid : null,
      issuer,
      authorizedParty: typeof payload.azp === 'string' ? payload.azp : null,
      email: emailRaw ? emailRaw.toLowerCase().trim() : null,
      emailVerified,
      phone: typeof payload.phone_number === 'string' ? payload.phone_number.trim() : null,
      name:
        typeof payload.name === 'string'
          ? payload.name.trim()
          : typeof payload.full_name === 'string'
            ? payload.full_name.trim()
            : null,
      imageUrl: typeof payload.image_url === 'string' ? payload.image_url.trim() : null,
    };
  }

  /**
   * Resolves an already-linked FORGE user from an already verified Clerk token.
   * Used for dual-token Authorization checks on protected endpoints without auto-creating accounts.
   */
  async resolveLinkedForgePrincipal(token: string) {
    const claims = await this.verifyClerkBearerToken(token);
    const user = await this.prisma.user.findUnique({
      where: { clerkUserId: claims.clerkUserId },
      select: {
        id: true,
        role: true,
        email: true,
        name: true,
      },
    });
    if (!user) {
      throw new UnauthorizedException(
        'Clerk account is not linked to a FORGE profile. Exchange or explicitly link your account first.',
      );
    }
    return {
      userId: user.id,
      role: user.role,
      email: user.email,
      name: user.name,
      authProvider: 'CLERK' as const,
      clerkUserId: claims.clerkUserId,
    };
  }

  /**
   * Exchanges a verified Clerk session token for a first-party FORGE JWT + user session.
   * Zero-trust rules:
   * 1. Looks up strictly by `clerkUserId`.
   * 2. NEVER auto-merges an unlinked existing account solely by matching email!
   * 3. Newly created accounts are strictly assigned role = 'CLIENT'.
   */
  async exchangeClerkTokenForForgeSession(clerkToken: string) {
    const claims = await this.verifyClerkBearerToken(clerkToken);

    let user = await this.prisma.user.findUnique({
      where: { clerkUserId: claims.clerkUserId },
    });

    if (!user) {
      if (claims.email) {
        const collision = await this.prisma.user.findUnique({
          where: { email: claims.email },
          select: { id: true, clerkUserId: true },
        });
        if (collision) {
          throw new ConflictException(
            'An existing FORGE account already uses this email. Sign in with your FORGE credentials and explicitly link your Clerk account.',
          );
        }
      }

      if (claims.phone) {
        const phoneCollision = await this.prisma.user.findUnique({
          where: { phone: claims.phone },
          select: { id: true },
        });
        if (phoneCollision) {
          throw new ConflictException(
            'An existing FORGE account already uses this phone number. Sign in with your FORGE credentials and explicitly link your Clerk account.',
          );
        }
      }

      user = await this.prisma.user.create({
        data: {
          clerkUserId: claims.clerkUserId,
          email: claims.emailVerified && claims.email ? claims.email : null,
          phone: claims.phone,
          name: claims.name || 'Forge Member',
          avatarUrl: claims.imageUrl,
          role: 'CLIENT',
        },
      });
    }

    const forgeSession = this.authService.issueSessionForUser(user);
    return {
      ...forgeSession,
      authProvider: 'CLERK_EXCHANGED' as const,
      clerkLinked: true,
    };
  }

  async linkClerkAccountToForgeUser(forgeUserId: string, clerkToken: string) {
    const claims = await this.verifyClerkBearerToken(clerkToken);

    const existingHolder = await this.prisma.user.findUnique({
      where: { clerkUserId: claims.clerkUserId },
      select: { id: true },
    });
    if (existingHolder && existingHolder.id !== forgeUserId) {
      throw new ConflictException(
        'This Clerk account is already linked to a different FORGE user.',
      );
    }

    const updated = await this.prisma.user.update({
      where: { id: forgeUserId },
      data: {
        clerkUserId: claims.clerkUserId,
      },
    });

    return {
      linked: true,
      clerkUserId: updated.clerkUserId,
      user: this.authService.toPublicUser(updated),
    };
  }

  async unlinkClerkAccountFromForgeUser(forgeUserId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: forgeUserId },
      select: {
        id: true,
        passwordHash: true,
        email: true,
        phone: true,
        googleId: true,
      },
    });
    if (!user) {
      throw new UnauthorizedException('User account not found.');
    }
    const hasFallbackLogin = Boolean(user.passwordHash || user.email || user.googleId);
    if (!hasFallbackLogin) {
      throw new BadRequestException(
        'Cannot unlink Clerk because no fallback FORGE email or password login method is configured.',
      );
    }

    await this.prisma.user.update({
      where: { id: forgeUserId },
      data: {
        clerkUserId: null,
        tokenVersion: { increment: 1 },
      },
    });

    return { unlinked: true };
  }

  async verifyAndProcessWebhook(
    rawBody: Buffer,
    headers: Record<string, string | string[] | undefined>,
    requestUrl = 'https://localhost/api/v1/webhooks/clerk',
  ) {
    const cfg = getClerkConfig();
    if (!cfg.enabled) {
      throw new ForbiddenException(
        'Clerk webhooks are disabled behind feature flag ENABLE_CLERK_AUTH=false.',
      );
    }
    if (!cfg.webhookSigningSecret) {
      throw new UnauthorizedException('CLERK_WEBHOOK_SIGNING_SECRET is not configured.');
    }
    if (!rawBody || rawBody.length === 0) {
      throw new BadRequestException('Missing raw webhook request body.');
    }

    const webHeaders = new Headers();
    for (const [key, value] of Object.entries(headers)) {
      if (typeof value === 'string') {
        webHeaders.set(key, value);
      } else if (Array.isArray(value) && value.length > 0) {
        webHeaders.set(key, value[0]);
      }
    }

    const svixId = webHeaders.get('svix-id')?.trim();
    if (!svixId) {
      throw new UnauthorizedException('Missing svix-id webhook header.');
    }

    let event: { type: string; data: Record<string, unknown> };
    try {
      const webReq = new Request(requestUrl, {
        method: 'POST',
        headers: webHeaders,
        body: new Uint8Array(rawBody),
      });
      event = (await verifyWebhook(webReq, {
        signingSecret: cfg.webhookSigningSecret,
      })) as unknown as { type: string; data: Record<string, unknown> };
    } catch (err) {
      this.logger.warn(
        `Clerk webhook signature rejected: ${err instanceof Error ? err.message : 'invalid'}`,
      );
      throw new UnauthorizedException('Invalid Clerk webhook signature.');
    }

    const alreadyProcessed = await this.prisma.clerkWebhookEvent.findUnique({
      where: { svixId },
    });
    if (alreadyProcessed) {
      return {
        received: true,
        duplicate: true,
        eventType: event.type,
        svixId,
      };
    }

    const data = event.data || {};
    const clerkUserId =
      event.type.startsWith('session.')
        ? typeof data.user_id === 'string'
          ? data.user_id
          : null
        : typeof data.id === 'string'
          ? data.id
          : null;

    if (clerkUserId) {
      if (event.type === 'session.revoked' || event.type === 'session.removed') {
        await this.prisma.user.updateMany({
          where: { clerkUserId },
          data: { tokenVersion: { increment: 1 } },
        });
      } else if (event.type === 'user.deleted') {
        await this.prisma.user.updateMany({
          where: { clerkUserId },
          data: {
            clerkUserId: null,
            tokenVersion: { increment: 1 },
          },
        });
      } else if (event.type === 'user.updated') {
        const first = typeof data.first_name === 'string' ? data.first_name.trim() : '';
        const last = typeof data.last_name === 'string' ? data.last_name.trim() : '';
        const fullName = [first, last].filter(Boolean).join(' ').trim();
        const imageUrl =
          typeof data.image_url === 'string' && data.image_url.startsWith('https://')
            ? data.image_url.trim()
            : undefined;

        if (fullName || imageUrl) {
          await this.prisma.user.updateMany({
            where: { clerkUserId },
            data: {
              ...(fullName ? { name: fullName } : {}),
              ...(imageUrl ? { avatarUrl: imageUrl } : {}),
            },
          });
        }
      }
    }

    await this.prisma.clerkWebhookEvent.create({
      data: {
        svixId,
        eventType: event.type,
        clerkUserId,
        status: 'PROCESSED',
        detailJson: JSON.stringify({ eventType: event.type }),
      },
    });

    return {
      received: true,
      duplicate: false,
      eventType: event.type,
      svixId,
    };
  }
}
