import { NotFoundException, ServiceUnavailableException } from '@nestjs/common';

export const CLERK_DEV_INSTANCE = 'ins_3N1AqWAlohKkE9MihC5u9lkPofI';
export const CLERK_DEV_SUBJECT = /^user_[a-zA-Z0-9]{5,96}$/;
export const CLERK_DEV_SESSION = /^sess_[a-zA-Z0-9]{5,96}$/;

export function isClerkDevEnabled(): boolean {
  if (process.env.FORGE_ENABLE_CLERK_DEV !== 'true' || process.env.NODE_ENV === 'production') return false;
  try {
    const db = new URL(process.env.DATABASE_URL || '');
    return ['postgres:', 'postgresql:'].includes(db.protocol) &&
      ['127.0.0.1', 'localhost', '[::1]'].includes(db.hostname) &&
      db.pathname === '/forge_test' && [...db.searchParams.keys()].every((key) => key === 'schema');
  } catch {
    return false;
  }
}

export function clerkDevConfig() {
  if (!isClerkDevEnabled()) throw new NotFoundException('Development authentication is disabled.');
  const issuer = process.env.FORGE_CLERK_DEV_ISSUER ?? '';
  const secretKey = process.env.CLERK_SECRET_KEY ?? '';
  const audiences = process.env.FORGE_CLERK_DEV_AUDIENCE?.trim() || undefined;
  const parties = (process.env.FORGE_CLERK_DEV_AUTHORIZED_PARTIES || '')
    .split(',').map((value) => value.trim()).filter(Boolean);
  const jwtKey = process.env.CLERK_JWT_KEY?.replace(/\\n/g, '\n');
  try {
    if (new URL(issuer).origin !== issuer || !/^https:\/\/[a-z0-9-]+\.clerk\.accounts\.dev$/.test(issuer) ||
        !secretKey.startsWith('sk_test_') || !parties.length || parties.length > 8 ||
        parties.some((party) => {
          const url = new URL(party);
          return url.origin !== party || (
            url.protocol !== 'https:' && !(url.protocol === 'http:' &&
              ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))
          );
        })) throw new Error('Invalid Clerk development settings.');
  } catch {
    throw new ServiceUnavailableException('Clerk development credentials or token policy are unavailable.');
  }
  let allowed: Map<string, string>;
  try {
    const pairs: unknown = JSON.parse(process.env.FORGE_CLERK_DEV_QA_LINKS || '{}');
    if (!pairs || Array.isArray(pairs) || typeof pairs !== 'object') throw new Error();
    const entries = Object.entries(pairs);
    if (entries.length > 50 || entries.some(([subject, id]) =>
      !CLERK_DEV_SUBJECT.test(subject) || typeof id !== 'string' ||
      (id !== 'NEW_CLIENT' && !/^[a-z0-9]{20,32}$/.test(id)))) throw new Error();
    allowed = new Map(entries);
  } catch {
    throw new ServiceUnavailableException('The synthetic Clerk link allowlist is invalid.');
  }
  return { issuer, secretKey, parties, audiences, jwtKey, allowed };
}
