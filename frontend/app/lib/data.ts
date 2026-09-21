import {
  BalanceAmountDetails,
  FinalBalance,
  ExpenseDetails,
  BasicUserDetails,
  ProfileDetails,
  PaginatedExpenseResponse,
  SettleUpResponse,
  SettlementHistory,
  RecentActionHistory
} from './definitions';
import { ApiResponse, createApiError, parseError } from './errors';
import { auth } from '@/auth';

const BACKEND_API_URL = process.env.BACKEND_API_BASE_URL
const API_BASE_URL = `${BACKEND_API_URL}/api`
const ITEMS_PER_PAGE = 10;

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
async function safeFetch(url: string, init?: RequestInit): Promise<Response> {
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
async function apiFetch(path: string, init: RequestInit = {}) {
  const token = await getToken()
  const headers = new Headers(init.headers)
  if (!headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json')
  }
  headers.set('Authorization', `Bearer ${token}`)
  return await safeFetch(`${API_BASE_URL}${path}`, { ...init, headers })
}

export async function loginUser(email: string, password: string) {
  const formData = new FormData();
  formData.append("username", email)
  formData.append("password", password)
  return await fetch(`${API_BASE_URL}/auth/token`, {
    method: 'POST',
    body: formData
  });
}

export async function signupUser(name: string | unknown, email: string | unknown, password: string | unknown) {
  const response = await safeFetch(`${API_BASE_URL}/auth/signup`, {
    method: 'POST',
    body: JSON.stringify({ "name": name, "email": email, "password": password }),
    headers: { "Content-Type": "application/json" }
  });
  return await validateApiResponse<BasicUserDetails>(response)
}

export async function fetchAllExpenses(page: number = 1) {
  const response = await apiFetch(
    `/expenses/all-expenses?page=${page}&limit=${ITEMS_PER_PAGE}`,
    { method: 'GET', next: { tags: ['expenses'] } }
  );
  return await validateApiResponse<PaginatedExpenseResponse>(response)
}

export async function fetchLatestExpenses() {
  const response = await apiFetch('/expenses/latest-expenses', {
    method: 'GET',
    next: { tags: ['expenses'] },
  });
  return await validateApiResponse<ExpenseDetails[]>(response)
}

export async function fetchBalanceDetails() {
  const balanceDetailsResponse = await apiFetch('/expenses/balance-details-per-user', {
    method: 'GET',
    next: { tags: ['balance'] },
  });
  return await validateApiResponse<BalanceAmountDetails>(balanceDetailsResponse)
}

export async function fetchFinalBalance() {
  const response = await apiFetch('/expenses/show-final-balance', {
    method: 'GET',
    next: { tags: ['balance'] },
  });
  return await validateApiResponse<FinalBalance>(response)
}

export async function getAllParticipants() {
  const response = await apiFetch('/users/participants', {
    method: 'GET',
    next: { tags: ['participants'] },
  });
  return await validateApiResponse<BasicUserDetails[]>(response)
}

export async function getCurrentLoggedInUser() {
  const response = await apiFetch('/users/profile', { method: 'GET' });
  return await validateApiResponse<BasicUserDetails>(response)
}

export async function getUserProfileDetails() {
  const response = await apiFetch('/users/profile-details', {
    method: 'GET',
    next: { tags: ['profile'] },
  });
  return await validateApiResponse<ProfileDetails>(response)
}

export async function getRecentActionHistory(limit: number = 5) {
  const response = await apiFetch(`/users/recent-action-history?limit=${limit}`, {
    method: 'GET',
    cache: 'no-store',
  });
  return await validateApiResponse<RecentActionHistory>(response)
}

export async function searchUserByEmail(email: string) {
  const response = await apiFetch(`/users/by-email/${encodeURIComponent(email)}`, {
    method: 'GET',
  });
  return await validateApiResponse<BasicUserDetails>(response)
}

export async function createUserExpense(requestBody: {}) {
  const response = await apiFetch('/expenses/create-expense', {
    method: 'POST',
    body: JSON.stringify(requestBody),
  });
  return await validateApiResponse<ExpenseDetails>(response)
}

export async function updateUserExpense(expenseId: string, requestBody: {}) {
  const response = await apiFetch(`/expenses/${expenseId}`, {
    method: 'PUT',
    body: JSON.stringify(requestBody),
  });
  return validateApiResponse<ExpenseDetails>(response);
}

export async function fetchExpenseById(expenseId: string) {
  const response = await apiFetch(`/expenses/by-id/${expenseId}`, {
    method: 'GET',
    next: { tags: ['expenses'] },
  });
  return await validateApiResponse<ExpenseDetails>(response);
}

export async function deleteUserExpense(expenseId: string) {
  const response = await apiFetch(`/expenses/${expenseId}`, { method: 'DELETE' });
  if (!response.ok) return [null, `${response.status}`] as const;
  return [true, null] as const;   // 204 has no JSON body — don't call response.json()
}

export async function settleUpExpense(requestBody: { fromUserId: string; toUserId: string; amount: number }) {
  const response = await apiFetch('/expenses/settle-up', {
    method: 'POST',
    body: JSON.stringify(requestBody),
  });
  return await validateApiResponse<SettleUpResponse>(response);
}

export async function deactivateProfile() {
  const response = await apiFetch('/users/deactivate-profile', { method: 'POST' });
  return await validateApiResponse<{message: string}>(response)
}

export async function updateUserName(name: string) {
  const response = await apiFetch(
    `/users/update-user-name?name=${encodeURIComponent(name)}`,
    { method: 'PUT' }
  );
  return await validateApiResponse<BasicUserDetails>(response)
}

export async function resetPassword(email: string, oldPassword: string, newPassword: string) {
  const response = await apiFetch('/auth/reset-password', {
    method: 'POST',
    body: JSON.stringify({
      email,
      oldPassword,
      newPassword
    })
  });
  return await validateApiResponse<{message: string}>(response)
}

export async function forgotPassword(email: string, newPassword: string) {
  const response = await safeFetch(`${API_BASE_URL}/auth/forgot-password`, {
    method: 'POST',
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      email,
      newPassword
    })
  });
  return await validateApiResponse<{message: string}>(response)
}

export async function reactivateProfile(email: string, newPassword: string) {
  const response = await safeFetch(`${API_BASE_URL}/auth/reactivate-profile`, {
    method: 'POST',
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      email,
      newPassword
    })
  });
  return await validateApiResponse<{message: string}>(response)
}

async function validateApiResponse<T>(response: Response): Promise<ApiResponse<T>> {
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

export async function fetchSettlementHistory(otherUserId: string) {
  const response = await apiFetch(`/expenses/settlement-history/${otherUserId}`, {
    method: 'GET',
    next: { tags: ['expenses', 'balance'] },
  });
  return await validateApiResponse<SettlementHistory>(response)
}
