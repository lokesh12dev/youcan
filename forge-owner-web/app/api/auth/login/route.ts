import { NextRequest, NextResponse } from 'next/server';
import {
  assertSameOriginAndCsrf,
  buildCookieOptions,
  getBackendBaseUrl,
} from '@/lib/bff';

export async function POST(req: NextRequest) {
  const csrfDenied = assertSameOriginAndCsrf(req);
  if (csrfDenied) return csrfDenied;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ message: 'Invalid JSON payload' }, { status: 400 });
  }

  const upstream = await fetch(`${getBackendBaseUrl()}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    cache: 'no-store',
  });

  const text = await upstream.text();
  let parsed: Record<string, unknown> | null = null;
  try {
    parsed = text ? (JSON.parse(text) as Record<string, unknown>) : null;
  } catch {
    parsed = null;
  }

  if (!upstream.ok) {
    return NextResponse.json(
      parsed ?? { message: `Login failed with status ${upstream.status}` },
      { status: upstream.status },
    );
  }

  const accessToken =
    typeof parsed?.accessToken === 'string' ? parsed.accessToken : null;
  if (!accessToken) {
    return NextResponse.json(
      { message: 'Backend returned no session token.' },
      { status: 502 },
    );
  }

  // Explicitly NEVER forward raw JWT to browser JavaScript; keep strictly in HttpOnly cookie
  const response = NextResponse.json(
    {
      authenticated: true,
      user: parsed?.user ?? null,
    },
    { status: 200 },
  );
  response.cookies.set({
    ...buildCookieOptions(60 * 60 * 24),
    value: accessToken,
  });
  return response;
}
