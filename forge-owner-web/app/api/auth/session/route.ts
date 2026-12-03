import { NextResponse } from 'next/server';
import {
  buildCookieOptions,
  getBackendBaseUrl,
  getServerSessionToken,
} from '@/lib/bff';

export async function GET() {
  const token = await getServerSessionToken();
  if (!token) {
    return NextResponse.json(
      { authenticated: false, message: 'No active session.' },
      { status: 200 },
    );
  }

  const upstream = await fetch(`${getBackendBaseUrl()}/owner/context`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${token}` },
    cache: 'no-store',
  });

  const text = await upstream.text();
  let parsed: Record<string, unknown> | null = null;
  try {
    parsed = text ? (JSON.parse(text) as Record<string, unknown>) : null;
  } catch {
    parsed = null;
  }

  if (upstream.status === 401) {
    const res = NextResponse.json(
      parsed ?? { message: 'Session expired. Please sign in again.' },
      { status: 401 },
    );
    res.cookies.set({
      ...buildCookieOptions(0),
      value: '',
    });
    return res;
  }

  return NextResponse.json(parsed ?? {}, { status: upstream.status });
}
