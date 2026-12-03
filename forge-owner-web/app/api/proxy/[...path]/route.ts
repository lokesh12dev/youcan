import { NextRequest, NextResponse } from 'next/server';
import {
  assertSameOriginAndCsrf,
  buildCookieOptions,
  getServerSessionToken,
  isAllowedProxyMethod,
  resolveSafeOwnerProxyUrl,
} from '@/lib/bff';

async function handleProxy(
  req: NextRequest,
  context: { params: Promise<{ path: string[] }> },
) {
  const method = req.method.toUpperCase();
  if (!isAllowedProxyMethod(method)) {
    return NextResponse.json(
      { message: `HTTP method ${method} is not allowed on Owner proxy.` },
      { status: 405 },
    );
  }

  const csrfDenied = assertSameOriginAndCsrf(req);
  if (csrfDenied) return csrfDenied;

  const { path } = await context.params;
  const resolved = resolveSafeOwnerProxyUrl(path, req.nextUrl.search);
  if (!resolved.ok) {
    return NextResponse.json({ message: resolved.message }, { status: resolved.status });
  }

  const token = await getServerSessionToken();
  if (!token) {
    return NextResponse.json(
      { message: 'Authentication required.' },
      { status: 401 },
    );
  }

  const hasBody = method !== 'GET' && method !== 'HEAD';
  const incomingContentType = req.headers.get('content-type') || '';
  const isMultipart = incomingContentType.toLowerCase().includes('multipart/form-data');

  let bodyPayload: ArrayBuffer | string | undefined;
  if (hasBody) {
    bodyPayload = isMultipart ? await req.arrayBuffer() : await req.text();
  }

  const upstream = await fetch(resolved.url, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(hasBody && incomingContentType
        ? { 'Content-Type': incomingContentType }
        : hasBody
          ? { 'Content-Type': 'application/json' }
          : {}),
    },
    body:
      bodyPayload !== undefined &&
      (typeof bodyPayload === 'string' ? bodyPayload.length > 0 : bodyPayload.byteLength > 0)
        ? bodyPayload
        : undefined,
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
