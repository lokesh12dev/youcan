import { NextRequest, NextResponse } from 'next/server';
import {
  buildCookieOptions,
  getBackendBaseUrl,
  getServerSessionToken,
} from '@/lib/bff';

async function handleProxy(
  req: NextRequest,
  context: { params: Promise<{ path: string[] }> },
) {
  const { path } = await context.params;
  const joined = path.join('/');
  if (!joined.startsWith('owner/') && joined !== 'owner') {
    return NextResponse.json(
      { message: 'Proxy path restricted to Owner OS routes.' },
      { status: 403 },
    );
  }

  const token = await getServerSessionToken();
  if (!token) {
    return NextResponse.json(
      { message: 'Authentication required.' },
      { status: 401 },
    );
  }

  const url = `${getBackendBaseUrl()}/${joined}${req.nextUrl.search}`;
  const method = req.method.toUpperCase();
  const hasBody = method !== 'GET' && method !== 'HEAD';
  const rawBody = hasBody ? await req.text() : undefined;

  const upstream = await fetch(url, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(hasBody ? { 'Content-Type': req.headers.get('content-type') || 'application/json' } : {}),
    },
    body: rawBody && rawBody.length > 0 ? rawBody : undefined,
    cache: 'no-store',
  });

  const contentType = upstream.headers.get('content-type') || 'application/json';
  const disp = upstream.headers.get('content-disposition');
  const buf = await upstream.arrayBuffer();

  const headers = new Headers();
  headers.set('Content-Type', contentType);
  if (disp) {
    headers.set('Content-Disposition', disp);
  }

  const res = new NextResponse(buf, {
    status: upstream.status,
    headers,
  });

  if (upstream.status === 401) {
    res.cookies.set({
      ...buildCookieOptions(0),
      value: '',
    });
  }

  return res;
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ path: string[] }> },
) {
  return handleProxy(req, context);
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ path: string[] }> },
) {
  return handleProxy(req, context);
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ path: string[] }> },
) {
  return handleProxy(req, context);
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ path: string[] }> },
) {
  return handleProxy(req, context);
}
