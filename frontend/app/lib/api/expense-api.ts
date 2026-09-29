import {
  BalanceAmountDetails,
  FinalBalance,
  ExpenseDetails,
  PaginatedExpenseResponse,
  SaveExpenseRequest,
  SettleUpResponse,
  SettlementHistory,
  SettlementImpact,
  SpendByCategory,
  Money,
  Currency
} from '../definitions';
import { apiFetch, validateApiResponse } from './client';

const ITEMS_PER_PAGE = 10;

export async function fetchAllExpenses(page: number = 1, category?: string, participantId?: string) {
  const params = new URLSearchParams({ page: String(page), limit: String(ITEMS_PER_PAGE) });
  // Applied by the backend so the page count describes the filtered set.
  if (category) params.set('category', category);
  if (participantId) params.set('participant', participantId);

  const response = await apiFetch(
    `/expenses/all-expenses?${params}`,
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

export async function fetchExpensesForGroup(groupId: string) {
  const response = await apiFetch(`/expenses/by-group/${groupId}`, {
    method: 'GET',
    next: { tags: ['expenses'] },
  });
  return await validateApiResponse<ExpenseDetails[]>(response)
}

/**
 * The signed-in user's spending per category over a range of days.
 *
 * Bounds are plain calendar dates (YYYY-MM-DD); omitting them lets the backend apply
 * its own default window. Tagged with 'expenses' so adding, editing or deleting an
 * expense revalidates the breakdown along with the lists it was computed from.
 */
export async function fetchSpendByCategory(fromDate?: string, toDate?: string) {
  const params = new URLSearchParams();
  if (fromDate) params.set('fromDate', fromDate);
  if (toDate) params.set('toDate', toDate);
  const query = params.size ? `?${params}` : '';

  const response = await apiFetch(`/expenses/spend-by-category${query}`, {
    method: 'GET',
    next: { tags: ['expenses'] },
  });
  return await validateApiResponse<SpendByCategory>(response)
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

export async function createUserExpense(requestBody: SaveExpenseRequest) {
  const response = await apiFetch('/expenses/create-expense', {
    method: 'POST',
    body: JSON.stringify(requestBody),
  });
  return await validateApiResponse<ExpenseDetails>(response)
}

export async function updateUserExpense(expenseId: string, requestBody: SaveExpenseRequest) {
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
  if (!response.ok) {
    // Parsed rather than reduced to a status code: a refusal carries a reason the user
    // needs to read - most often that the expense's group has been archived, which
    // freezes its ledger - and a bare status has nothing to show them.
    const [, error] = await validateApiResponse<never>(response);
    return [null, error] as const;
  }
  return [true, null] as const;   // 204 has no JSON body — don't call response.json()
}

export async function settleUpExpense(requestBody: { fromUserId: string; toUserId: string; amount: Money; currency: Currency }) {
  const response = await apiFetch('/expenses/settle-up', {
    method: 'POST',
    body: JSON.stringify(requestBody),
  });
  return await validateApiResponse<SettleUpResponse>(response);
}

export async function fetchSettlementHistory(otherUserId: string) {
  const response = await apiFetch(`/expenses/settlement-history/${otherUserId}`, {
    method: 'GET',
    next: { tags: ['expenses', 'balance'] },
  });
  return await validateApiResponse<SettlementHistory>(response)
}

/**
 * Whether this expense has been settled since it was recorded, and what changing it
 * would leave behind.
 *
 * Deliberately uncached: it is read at the moment the user is about to delete or edit,
 * and a stale answer would either warn about a balance that has since moved or stay
 * silent about one that has. It is a single indexed lookup, so the cost is small and
 * the cache would only be a way to be wrong.
 */
export async function fetchSettlementImpact(expenseId: string) {
  const response = await apiFetch(`/expenses/${expenseId}/settlement-impact`, {
    method: 'GET',
    cache: 'no-store',
  });
  return await validateApiResponse<SettlementImpact>(response)
}
