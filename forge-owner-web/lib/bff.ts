import { cookies } from 'next/headers';

export const SESSION_COOKIE_NAME = 'forge_owner_session';

export function getBackendBaseUrl(): string {
  const raw =
    process.env.FORGE_API_BASE_URL ||
    process.env.NEXT_PUBLIC_API_URL ||
    'http://127.0.0.1:3030/api/v1';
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
