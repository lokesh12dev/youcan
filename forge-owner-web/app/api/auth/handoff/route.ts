import { NextRequest, NextResponse } from 'next/server';
import {
  assertSameOriginAndCsrf,
  buildCookieOptions,
  getBackendBaseUrl,
} from '@/lib/bff';

export async function POST(req: NextRequest) {
  const csrfDenied = assertSameOriginAndCsrf(req);
  if (csrfDenied) return csrfDenied;

  let body: { code?: unknown; codeVerifier?: unknown };
  try {
    body = (await req.json()) as { code?: unknown; codeVerifier?: unknown };
  } catch {
    return NextResponse.json({ message: 'Invalid JSON payload' }, { status: 400 });
  }

  const code = typeof body.code === 'string' ? body.code.trim() : '';
  const codeVerifier = typeof body.codeVerifier === 'string' ? body.codeVerifier.trim() : '';
  if (!code || code.length < 16) {
    return NextResponse.json(
      { message: 'Missing or invalid handoff authorization code.' },
      { status: 400 },
    );
  }
  if (!codeVerifier || !/^[A-Za-z0-9\-_]{43,128}$/.test(codeVerifier)) {
    return NextResponse.json(
      { message: 'Missing or invalid PKCE codeVerifier binding.' },
      { status: 400 },
    );
  }

  const hostHeader = (
    req.headers.get('x-forwarded-host') ||
    req.headers.get('host') ||
    '127.0.0.1:3100'
  ).trim();
  const protoHeader = (req.headers.get('x-forwarded-proto') || req.nextUrl.protocol.replace(':', '') || 'http').trim();
  const redirectOrigin = `${protoHeader}://${hostHeader}`;

  const upstream = await fetch(`${getBackendBaseUrl()}/auth/web-handoff/exchange`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      code,
      redirectOrigin,
      codeVerifier,
    }),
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
      parsed ?? { message: `Handoff failed with status ${upstream.status}` },
      { status: upstream.status },
    );
  }

  const accessToken = typeof parsed?.accessToken === 'string' ? parsed.accessToken : null;
  if (!accessToken) {
    return NextResponse.json(
      { message: 'Backend returned no Owner Web session token.' },
      { status: 502 },
    );
  }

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
