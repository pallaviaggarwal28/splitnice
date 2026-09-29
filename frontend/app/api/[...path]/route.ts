import { NextResponse } from 'next/server';
import { getToken } from '@/app/lib/api/client';

/**
 * Authenticated reverse proxy from the browser origin to the internal API.
 *
 * The backend has no public ingress - only this server can reach it - so anything the
 * browser needs from the API comes through here.
 *
 * This is a route handler rather than a rewrite in next.config.ts for two reasons:
 *
 *  1. Rewrites are serialised into routes-manifest.json at build time, which would
 *     freeze the backend URL into the image. Here it is resolved per request, so a
 *     single image can be promoted unchanged from staging to production.
 *
 *  2. Only server code can read the bearer token. It lives in the httpOnly session
 *     cookie, deliberately unreadable from JavaScript - that is what stops an XSS from
 *     exfiltrating it. This route reads the session server-side and injects the
 *     Authorization header itself, so client code can call /api/... without the token
 *     ever existing in the browser.
 *
 * Note this is NOT the path used by server-side code. app/lib/api/* talks to the
 * backend directly; routing it through here would add a pointless loopback hop and
 * would detach the `next: { tags }` cache tags from the real upstream fetch.
 */

// Node is the default runtime for route handlers, which is what this needs: it streams
// request and response bodies and reads cookies, neither of which the edge runtime
// supports. It cannot be pinned with `export const runtime` because `cacheComponents`
// in next.config.ts disallows route segment config.

// Hop-by-hop headers apply to a single transport connection (RFC 9110), so forwarding
// them onto a different connection is a protocol error. `host` is dropped so fetch
// derives it from the target URL rather than from the browser's request.
const HOP_BY_HOP = [
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
  'host',
  // Recomputed by fetch from the body it actually sends.
  'content-length',
];

// Never forwarded from the browser, whatever the caller supplies.
const STRIPPED_REQUEST_HEADERS = new Set([
  ...HOP_BY_HOP,
  // The session cookie authenticates the caller to *this* server. The backend
  // authenticates by bearer token and has no use for it, so forwarding it would only
  // widen where the session can leak (backend logs, error reporters) for no gain.
  'cookie',
  // Injected below from the verified session. Honouring a caller-supplied value would
  // let the browser present an arbitrary token and turn this into an open relay.
  'authorization',
  // Would let a caller spoof the client chain to anything upstream that trusts it.
  'x-forwarded-for',
  'x-forwarded-host',
  'x-forwarded-proto',
  'forwarded',
]);

const STRIPPED_RESPONSE_HEADERS = new Set([
  ...HOP_BY_HOP,
  // fetch has already decompressed the body, so passing the upstream encoding and
  // length through would describe bytes the client never receives, and decoding fails.
  'content-encoding',
  // The API is token-authenticated and has no business setting cookies on this origin.
  'set-cookie',
]);

const UPSTREAM_TIMEOUT_MS = 30_000;

function jsonError(status: number, detail: string) {
  return NextResponse.json({ detail }, { status });
}

async function proxy(
  request: Request,
  context: { params: Promise<{ path: string[] }> },
): Promise<Response> {
  const backendBaseUrl = process.env.BACKEND_API_BASE_URL;
  if (!backendBaseUrl) {
    // Misconfiguration rather than a client error: report it as 5xx and keep the cause
    // in the server log instead of the response body.
    console.error('BACKEND_API_BASE_URL is not set; cannot proxy API request.');
    return jsonError(500, 'Server is misconfigured.');
  }

  const accessToken = await getToken();
  if (!accessToken) {
    // JSON, not a redirect to /login: the caller here is fetch(), which cannot act on
    // an HTML redirect. Page navigation is gated separately by proxy.ts.
    return jsonError(401, 'Not authenticated.');
  }

  const { path } = await context.params;

  // Next has already normalised the path, but each segment is re-encoded so nothing a
  // caller supplies can introduce a `/`, `?` or `#` and escape the /api prefix.
  const targetPath = (path ?? []).map(encodeURIComponent).join('/');
  const { search } = new URL(request.url);
  const targetUrl = `${backendBaseUrl.replace(/\/+$/, '')}/api/${targetPath}${search}`;

  const headers = new Headers();
  request.headers.forEach((value, key) => {
    if (STRIPPED_REQUEST_HEADERS.has(key.toLowerCase())) return;
    headers.set(key, value);
  });
  headers.set('Authorization', `Bearer ${accessToken}`);

  const hasBody = request.method !== 'GET' && request.method !== 'HEAD';

  let upstream: Response;
  try {
    upstream = await fetch(targetUrl, {
      method: request.method,
      headers,
      body: hasBody ? request.body : undefined,
      // Required by the Fetch spec when the body is a stream: the request body may still
      // be uploading as the response begins to arrive. Without it, Node rejects the call.
      ...(hasBody ? { duplex: 'half' } : {}),
      // The proxy must not chase redirects on the caller's behalf: a 3xx pointing at an
      // external host would otherwise be fetched with the bearer token attached.
      redirect: 'manual',
      cache: 'no-store',
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    } as RequestInit);
  } catch (error) {
    const timedOut = error instanceof Error && error.name === 'TimeoutError';
    console.error(`API proxy failed for ${request.method} /api/${targetPath}:`, error);
    return timedOut
      ? jsonError(504, 'The server took too long to respond.')
      : jsonError(502, 'Unable to reach the server.');
  }

  const responseHeaders = new Headers();
  upstream.headers.forEach((value, key) => {
    if (STRIPPED_RESPONSE_HEADERS.has(key.toLowerCase())) return;
    responseHeaders.set(key, value);
  });

  // 204 and 304 must not carry a body, and constructing a response with one throws.
  const isBodiless = upstream.status === 204 || upstream.status === 304;

  return new NextResponse(isBodiless ? null : upstream.body, {
    status: upstream.status,
    statusText: upstream.statusText,
    headers: responseHeaders,
  });
}

export {
  proxy as GET,
  proxy as POST,
  proxy as PUT,
  proxy as PATCH,
  proxy as DELETE,
  proxy as HEAD,
  proxy as OPTIONS,
};
