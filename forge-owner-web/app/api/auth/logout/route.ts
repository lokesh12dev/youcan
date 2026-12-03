import { NextRequest, NextResponse } from 'next/server';
import {
  assertSameOriginAndCsrf,
  buildCookieOptions,
  getBackendBaseUrl,
  getServerSessionToken,
} from '@/lib/bff';

export async function POST(req: NextRequest) {
  const csrfDenied = assertSameOriginAndCsrf(req);
  if (csrfDenied) return csrfDenied;

  const token = await getServerSessionToken();
  if (token) {
    try {
      await fetch(`${getBackendBaseUrl()}/auth/logout`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      });
    } catch {
      // Ignore upstream errors on best-effort logout revocation; still wipe cookie
    }
  }

  const res = NextResponse.json({ authenticated: false }, { status: 200 });
  res.cookies.set({
    ...buildCookieOptions(0),
    value: '',
  });
  return res;
}
