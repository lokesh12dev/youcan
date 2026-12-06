import { cookies } from 'next/headers';
import { NextRequest, NextResponse } from 'next/server';

export const SESSION_COOKIE_NAME = 'forge_owner_session';

const SAFE_PROXY_METHODS = new Set(['GET', 'HEAD', 'POST', 'PATCH', 'DELETE']);

export function getBackendBaseUrl(): string {
  const raw =
    process.env.FORGE_API_BASE_URL ||
    process.env.NEXT_PUBLIC_API_URL ||
    'http://127.0.0.1:3030/api/v1';
  const parsed = new URL(raw);
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(`Unsupported FORGE_API_BASE_URL protocol: ${parsed.protocol}`);
  }
  return raw.replace(/\/+$/, '');
}

export async function getServerSessionToken(): Promise<string | null> {
  const store = await cookies();
  return store.get(SESSION_COOKIE_NAME)?.value ?? null;
}

export function buildCookieOptions(maxAgeSeconds: number) {
  return {
    name: SESSION_COOKIE_NAME,
    httpOnly: true,
    sameSite: 'lax' as const,
    path: '/',
    maxAge: maxAgeSeconds,
    secure: process.env.NODE_ENV === 'production' && process.env.FORCE_INSECURE_HTTP !== 'true',
  };
}

export function isAllowedProxyMethod(method: string): boolean {
  return SAFE_PROXY_METHODS.has(method.toUpperCase());
}

/**
 * Validates Origin/Referer against request Host AND requires X-Forge-CSRF header
 * on state-changing BFF requests to block classic & preflight-bypassing CSRF vectors.
 */
export function assertSameOriginAndCsrf(req: NextRequest): NextResponse | null {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD') {
    return null;
  }

  const hostHeader = (
    req.headers.get('x-forwarded-host') ||
    req.headers.get('host') ||
    ''
  ).toLowerCase();

  const originHeader = req.headers.get('origin');
  const refererHeader = req.headers.get('referer');

  if (originHeader) {
    try {
      const originHost = new URL(originHeader).host.toLowerCase();
      if (!hostHeader || originHost !== hostHeader) {
        return NextResponse.json(
          { message: 'Cross-origin state-changing request rejected by BFF security policy.' },
          { status: 403 },
        );
      }
    } catch {
      return NextResponse.json({ message: 'Invalid Origin header.' }, { status: 403 });
    }
  } else if (refererHeader) {
    try {
      const refererHost = new URL(refererHeader).host.toLowerCase();
      if (!hostHeader || refererHost !== hostHeader) {
        return NextResponse.json(
          { message: 'Cross-origin Referer rejected by BFF security policy.' },
          { status: 403 },
        );
      }
    } catch {
      return NextResponse.json({ message: 'Invalid Referer header.' }, { status: 403 });
    }
  }

  if (req.headers.get('x-forge-csrf') !== '1') {
    return NextResponse.json(
      { message: 'Missing required X-Forge-CSRF protection header.' },
      { status: 403 },
    );
  }

  return null;
}

/**
 * Strictly validates Owner BFF proxy segments against path traversal, dot-segments,
 * SSRF scheme/host smuggling, and verifies resolved URL stays strictly under <backendBase>/owner.
 */
export function resolveSafeOwnerProxyUrl(
  pathSegments: string[],
  search: string,
): { ok: true; url: string } | { ok: false; status: number; message: string } {
  if (!Array.isArray(pathSegments) || pathSegments.length === 0) {
    return { ok: false, status: 403, message: 'Proxy path restricted to Owner OS routes.' };
  }

  const cleanSegments: string[] = [];
  for (const rawSeg of pathSegments) {
    let decoded = rawSeg;
    try {
      decoded = decodeURIComponent(rawSeg);
    } catch {
      return { ok: false, status: 400, message: 'Malformed URL encoding in proxy path.' };
    }
    if (
      !decoded ||
      decoded === '.' ||
      decoded === '..' ||
      decoded.includes('/') ||
      decoded.includes('\\') ||
      decoded.includes('@') ||
      decoded.includes('?') ||
      decoded.includes('#') ||
      decoded.includes(';') ||
      /[\s\x00-\x1f\x7f]/.test(decoded) ||
      /[^\x20-\x7e]/.test(decoded)
    ) {
      return {
        ok: false,
        status: 403,
        message: 'Unsafe characters or path traversal rejected in Owner proxy path.',
      };
    }
    cleanSegments.push(rawSeg);
  }

  const isOwnerRoute = cleanSegments[0] === 'owner';
  const isOwnerIntelRoute =
    cleanSegments[0] === 'intelligence' &&
    cleanSegments[1] === 'owner' &&
    cleanSegments.length >= 3;

  if (!isOwnerRoute && !isOwnerIntelRoute) {
    return { ok: false, status: 403, message: 'Proxy path restricted to Owner OS routes.' };
  }

  const baseRaw = getBackendBaseUrl();
  const baseUrl = new URL(`${baseRaw}/`);
  const basePrefix = baseUrl.pathname.replace(/\/+$/, '');
  const joined = cleanSegments.join('/');
  const resolved = new URL(`${joined}${search}`, baseUrl);

  if (resolved.origin !== baseUrl.origin) {
    return { ok: false, status: 403, message: 'Cross-origin backend proxy target denied.' };
  }
  const ownerPrefix = `${basePrefix}/owner`;
  const intelOwnerPrefix = `${basePrefix}/intelligence/owner`;
  const withinOwnerBoundary =
    resolved.pathname === ownerPrefix ||
    resolved.pathname.startsWith(`${ownerPrefix}/`) ||
    resolved.pathname.startsWith(`${intelOwnerPrefix}/`);
  if (!withinOwnerBoundary) {
    return { ok: false, status: 403, message: 'Resolved proxy path escapes Owner boundary.' };
  }

  return { ok: true, url: resolved.toString() };
}
