/**
 * Shared plumbing for every backend call.
 *
 * Kept apart from the per-domain modules so there is exactly one place that decides
 * how a request is authenticated and how a failure is turned into an ApiError - the
 * `[data, error]` contract every caller relies on is only as good as its single
 * implementation.
 */
import { ApiResponse, createApiError, parseError } from '../errors';
import { auth } from '@/auth';

const BACKEND_API_URL = process.env.BACKEND_API_BASE_URL
export const API_BASE_URL = `${BACKEND_API_URL}/api`

/**
 * The bearer token the backend authenticates with, read from the server-side session.
 *
 * Exported because app/api/[...path]/route.ts needs the same value when it proxies a
 * browser-originated call, and the two must not be allowed to diverge.
 */
export async function getToken() {
  const session = await auth()
  // @ts-ignore
  return session?.accessToken
}

/**
 * fetch that reports a transport failure as a 503 rather than rejecting.
 *
 * fetch rejects outright when the backend cannot be reached - process down, connection
 * refused, DNS - and that happens before validateApiResponse is ever called. Callers
 * destructure a [data, error] tuple and assume it cannot throw, so the rejection would
 * escape a page render and take the whole route to an error boundary instead of the
 * page's own error state. A synthetic response keeps that contract intact, and 503
 * classifies as unrecoverable, which is exactly what an unreachable backend is.
 */
export async function safeFetch(url: string, init?: RequestInit): Promise<Response> {
  try {
    return await fetch(url, init);
  } catch (error) {
    console.error(`[api] Could not reach ${url}`, error);
    return Response.json(
      { detail: 'Unable to reach the server. Please try again.' },
      { status: 503, statusText: 'Service Unavailable' },
    );
  }
}

/**
 * Server-side fetch against the backend, with the bearer token attached.
 *
 * This runs on the Next server, which reaches the backend directly over the internal
 * network. Browser-originated calls take a different route - see
 * app/api/[...path]/route.ts - because the token lives in an httpOnly cookie and is
 * deliberately unreadable from client JavaScript.
 *
 * This is Only for authenticated endpoints
 * Login, signup, forgot-password and reactivate-profile are unauthenticated by definition and call fetch directly.
 */
export async function apiFetch(path: string, init: RequestInit = {}) {
  const token = await getToken()
  const headers = new Headers(init.headers)
  if (!headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json')
  }
  headers.set('Authorization', `Bearer ${token}`)
  return await safeFetch(`${API_BASE_URL}${path}`, { ...init, headers })
}

export async function validateApiResponse<T>(response: Response): Promise<ApiResponse<T>> {
  try {
    if (!response.ok) {
      // The backend explains the failure in the body's `detail` field. A plain string
      // is the message itself; an object additionally carries a `code`, which lets the
      // caller act on a specific rule instead of matching on wording.
      let detail: string | undefined;
      let code: string | undefined;
      try {
        const body = await response.json();
        if (typeof body?.detail === 'string') {
          detail = body.detail;
        } else if (body?.detail && typeof body.detail === 'object') {
          detail = typeof body.detail.message === 'string' ? body.detail.message : undefined;
          code = typeof body.detail.code === 'string' ? body.detail.code : undefined;
        }
      } catch {
        // Body was absent or not JSON; the status-based message is the best available.
      }
      return [null, createApiError(response.status, response.statusText, detail, code)];
    }
    const data: T = await response.json();
    return [data, null];
  } catch (error: unknown) {
    const apiError = parseError(error);
    return [null, apiError];
  }
}
