import { verifyToken, type WebhookEvent } from '@clerk/backend';
import { verifyWebhook } from '@clerk/backend/webhooks';
import {
  ConflictException, ForbiddenException, Injectable, ServiceUnavailableException, UnauthorizedException,
} from '@nestjs/common';
import { ClerkDevRevocationKind, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuthenticatedUser } from '../decorators';
import {
  CLERK_DEV_INSTANCE, CLERK_DEV_SESSION, CLERK_DEV_SUBJECT, clerkDevConfig,
} from './clerk-dev.config';
import { ClerkDevProvider } from './clerk-dev.provider';

type WebhookHeaders = { id?: string; timestamp?: string; signature?: string };

const USER_ROLES = ['CLIENT', 'TRAINER', 'OWNER'];

export function clerkAuthorizationToken(header?: string) {
  return /^Clerk ([A-Za-z0-9_.-]+)$/i.exec(header || '')?.[1];
}

@Injectable()
export class ClerkDevService {
  constructor(private readonly prisma: PrismaService, private readonly provider: ClerkDevProvider) {}

  async authenticate(token: string): Promise<AuthenticatedUser> {
    const proof = await this.verifyProof(token);
    this.verifiedSyntheticEmail(proof);
    const identity = await this.prisma.clerkDevIdentity.findUnique({
      where: { issuer_subject: { issuer: proof.issuer, subject: proof.subject } },
      include: { user: { select: { id: true, role: true, email: true, name: true } } },
    });
    if (!identity?.user || identity.revokedAt ||
        (proof.approval === 'NEW_CLIENT'
          ? identity.linkedVia !== 'CLERK_QA_ENROLLMENT' || identity.user.role !== 'CLIENT'
          : identity.user.id !== proof.approval) ||
        !USER_ROLES.includes(identity.user.role)) {
      throw new UnauthorizedException('Clerk identity has no active approved FORGE link.');
    }
    return {
      userId: identity.user.id, role: identity.user.role, email: identity.user.email,
      name: identity.user.name, authSource: 'clerk', authSessionId: proof.sessionId,
    };
  }

  async link(user: AuthenticatedUser, token?: string) {
    if (user.authSource === 'clerk' || !user.authIssuedAt ||
        Date.now() / 1000 - user.authIssuedAt > 300 || user.authIssuedAt > Date.now() / 1000 + 5) {
      throw new UnauthorizedException('Recent FORGE password or verified sign-in is required to link.');
    }
    const proof = await this.verifyProof(token);
    if (proof.approval !== user.userId) {
      throw new ForbiddenException('This synthetic Clerk user is not approved for the signed-in FORGE account.');
    }
    this.verifiedSyntheticEmail(proof);
    try {
      return await this.prisma.$transaction(async (tx) => {
        await this.lockIdentity(tx, proof.issuer, proof.subject);
        await this.assertNotRevoked(tx, proof);
        const existing = await tx.clerkDevIdentity.findUnique({
          where: { issuer_subject: { issuer: proof.issuer, subject: proof.subject } },
        });
        if (existing) {
          if (existing.revokedAt || existing.userId !== user.userId) {
            throw new ConflictException('The identity already has a different or revoked link.');
          }
          return { userId: user.userId, linked: true };
        }
        await tx.clerkDevIdentity.create({
          data: {
            issuer: proof.issuer, subject: proof.subject, userId: user.userId,
            linkedVia: 'RECENT_FORGE_SESSION',
          },
        });
        return { userId: user.userId, linked: true };
      });
    } catch (error) {
      return this.rethrowLinkError(error);
    }
  }

  async enroll(token?: string) {
    const proof = await this.verifyProof(token);
    if (proof.approval !== 'NEW_CLIENT') {
      throw new ForbiddenException('This synthetic identity is not approved for registration.');
    }
    const email = this.verifiedSyntheticEmail(proof);
    const name = [proof.account.firstName, proof.account.lastName].filter(Boolean).join(' ').trim().slice(0, 80)
      || 'FORGE QA member';
    try {
      return await this.prisma.$transaction(async (tx) => {
        await this.lockIdentity(tx, proof.issuer, proof.subject);
        await this.assertNotRevoked(tx, proof);
        const existing = await tx.clerkDevIdentity.findUnique({
          where: { issuer_subject: { issuer: proof.issuer, subject: proof.subject } },
        });
        if (existing) {
          if (existing.revokedAt || !existing.userId || existing.linkedVia !== 'CLERK_QA_ENROLLMENT') {
            throw new ConflictException('The identity already has a different or revoked link.');
          }
          return { userId: existing.userId, linked: true };
        }
        // The database's unique email constraint rejects conflicts without linking to an existing account.
        const created = await tx.user.create({ data: { email, name, role: 'CLIENT' } });
        await tx.clerkDevIdentity.create({
          data: {
            issuer: proof.issuer, subject: proof.subject, userId: created.id,
            linkedVia: 'CLERK_QA_ENROLLMENT',
          },
        });
        return { userId: created.id, linked: true };
      });
    } catch (error) {
      return this.rethrowLinkError(error);
    }
  }

  async logout(user: AuthenticatedUser) {
    const config = clerkDevConfig();
    const sessionId = user.authSessionId;
    if (!sessionId || !CLERK_DEV_SESSION.test(sessionId)) throw new UnauthorizedException();
    await this.revoke(this.prisma, config.issuer, 'SESSION', sessionId);
    try {
      await this.provider.revoke(config.secretKey, sessionId);
      return { loggedOut: true, providerRevoked: true };
    } catch {
      return { loggedOut: true, providerRevoked: false };
    }
  }

  async webhook(body: Buffer | undefined, headers: WebhookHeaders) {
    const config = clerkDevConfig();
    const signingSecret = process.env.CLERK_WEBHOOK_SIGNING_SECRET;
    if (!signingSecret) throw new ServiceUnavailableException('Clerk development webhook is not configured.');
    if (!body || !headers.id || !/^[A-Za-z0-9_-]{1,128}$/.test(headers.id) ||
        !headers.timestamp || !headers.signature) {
      throw new UnauthorizedException('Missing Clerk webhook signature.');
    }
    let event: WebhookEvent;
    try {
      event = await verifyWebhook(new Request('https://forge.invalid/api/v1/auth/clerk/webhook', {
        method: 'POST',
        headers: {
          'svix-id': headers.id, 'svix-timestamp': headers.timestamp, 'svix-signature': headers.signature,
          'content-type': 'application/json',
        },
        body: new Uint8Array(body),
      }), { signingSecret });
    } catch {
      throw new UnauthorizedException('Invalid Clerk webhook signature.');
    }
    if (!event || event.instance_id !== CLERK_DEV_INSTANCE) {
      throw new UnauthorizedException('Wrong Clerk development instance.');
    }
    const subject = event.type === 'user.deleted' ? event.data?.id
      : event.type === 'session.ended' || event.type === 'session.revoked' || event.type === 'session.removed'
        ? event.data?.user_id : undefined;
    if (!subject || !config.allowed.has(subject)) return { received: true, ignored: true };
    const sessionId = event.type === 'user.deleted' ? undefined : event.data?.id;
    if (event.type !== 'user.deleted' && (!sessionId || !CLERK_DEV_SESSION.test(sessionId))) {
      throw new UnauthorizedException('Invalid Clerk webhook session.');
    }
    const eventId = headers.id;
    return this.prisma.$transaction(async (tx) => {
      const receipt = await tx.clerkDevWebhookReceipt.createMany({
        data: [{ issuer: config.issuer, eventId, eventType: event.type }], skipDuplicates: true,
      });
      if (!receipt.count) return { received: true, duplicate: true };
      await this.lockIdentity(tx, config.issuer, subject);
      if (sessionId) {
        await this.revoke(tx, config.issuer, 'SESSION', sessionId);
      } else {
        await this.revoke(tx, config.issuer, 'IDENTITY', subject);
        await tx.clerkDevIdentity.updateMany({
          where: { issuer: config.issuer, subject, revokedAt: null }, data: { revokedAt: new Date() },
        });
      }
      return { received: true };
    });
  }

  private async verifyProof(token?: string) {
    const config = clerkDevConfig();
    if (!token || token.length > 8192 || !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token)) {
      throw new UnauthorizedException('A Clerk development token is required.');
    }
    const claims = await verifyToken(token, {
      issuer: config.issuer, secretKey: config.secretKey, jwtKey: config.jwtKey,
      audience: config.audiences, authorizedParties: config.parties,
    }).catch(() => { throw new UnauthorizedException('Clerk token could not be verified.'); });
    const { sub: subject, sid: sessionId } = claims;
    const approval = config.allowed.get(subject);
    if (!approval || !CLERK_DEV_SUBJECT.test(subject) || !CLERK_DEV_SESSION.test(sessionId) ||
        claims.iss !== config.issuer || typeof claims.exp !== 'number' ||
        claims.exp <= Date.now() / 1000 || !claims.azp || !config.parties.includes(claims.azp) ||
        claims.act || claims.sts === 'pending') {
      throw new UnauthorizedException('Clerk development token is not eligible.');
    }
    const proof = { issuer: config.issuer, subject, sessionId, approval };
    await this.assertNotRevoked(this.prisma, proof);
    const [session, account] = await Promise.all([
      this.provider.session(config.secretKey, sessionId),
      this.provider.user(config.secretKey, subject),
    ]).catch((error: { status?: number }) => {
      if (error.status === 404 || error.status === 401 || error.status === 403) {
        throw new UnauthorizedException('Clerk session could not be authenticated.');
      }
      throw new ServiceUnavailableException('Clerk development session service is unavailable.');
    });
    if (session.id !== sessionId || session.userId !== subject || session.actor ||
        session.status !== 'active' || !(session.expireAt > Date.now()) || !(session.abandonAt > Date.now()) ||
        account.id !== subject || account.banned || account.locked) {
      throw new UnauthorizedException('Clerk session or account is inactive.');
    }
    return { ...proof, account };
  }

  private verifiedSyntheticEmail({ account }: Awaited<ReturnType<ClerkDevService['verifyProof']>>) {
    const address = account.emailAddresses.find((entry) => entry.id === account.primaryEmailAddressId);
    const email = address?.emailAddress.trim().toLowerCase();
    if (address?.verification?.status !== 'verified' || !email ||
        !/^forge-qa-[a-z0-9.-]+\+clerk_test(?:_[a-z0-9]+)?@example\.com$/.test(email)) {
      throw new ForbiddenException('A verified FORGE synthetic test email is required.');
    }
    return email;
  }

  private async assertNotRevoked(
    db: Prisma.TransactionClient,
    proof: { issuer: string; subject: string; sessionId: string },
  ) {
    const revocation = await db.clerkDevRevocation.findFirst({
      where: {
        issuer: proof.issuer,
        OR: [
          { kind: 'IDENTITY', providerId: proof.subject },
          { kind: 'SESSION', providerId: proof.sessionId },
        ],
      },
    });
    if (revocation) throw new UnauthorizedException('Clerk identity or session has been revoked.');
  }

  private async revoke(
    db: Prisma.TransactionClient, issuer: string, kind: ClerkDevRevocationKind, providerId: string,
  ) {
    await db.clerkDevRevocation.createMany({ data: [{ issuer, kind, providerId }], skipDuplicates: true });
  }

  private async lockIdentity(tx: Prisma.TransactionClient, issuer: string, subject: string) {
    await tx.$queryRaw`SELECT 1 FROM (SELECT pg_advisory_xact_lock(hashtextextended(${'forge-clerk:' + issuer + ':' + subject}, 0))) AS lock`;
  }

  private rethrowLinkError(error: unknown): never {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      throw new ConflictException('A matching email or an existing identity link requires review.');
    }
    throw error;
  }
}
