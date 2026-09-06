import {
  BalanceAmountDetails,
  FinalBalance,
  ExpenseDetails,
  BasicUserDetails,
  ProfileDetails,
  PaginatedExpenseResponse,
  SettleUpResponse
} from './definitions';
import { ApiResponse, createApiError, parseError } from './errors';
import { auth } from '@/auth';

const BACKEND_API_URL = process.env.BACKEND_API_BASE_URL
const API_BASE_URL = `${BACKEND_API_URL}/api`
const ITEMS_PER_PAGE = 10;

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
  const response = await fetch(`${API_BASE_URL}/auth/signup`, {
    method: 'POST',
    body: JSON.stringify({ "name": name, "email": email, "password": password }),
    headers: { "Content-Type": "application/json" }
  });
  return await validateApiResponse<BasicUserDetails>(response)
}

export async function fetchAllExpenses(page: number = 1) {
  const token = await getToken()
  const response = await fetch(`${API_BASE_URL}/expenses/all-expenses?page=${page}&limit=${ITEMS_PER_PAGE}`, {
    method: 'GET',
    next: { tags: ['expenses'] },
    headers: { 
      "Content-Type": "application/json",
      "Authorization": `Bearer ${token}`
    }
  });
  return await validateApiResponse<PaginatedExpenseResponse>(response)
}

export async function fetchLatestExpenses() {
  const token = await getToken()
  const response = await fetch(`${API_BASE_URL}/expenses/latest-expenses`, {
    method: 'GET',
    next: { tags: ['expenses'] },
    headers: { 
      "Content-Type": "application/json",
      "Authorization": `Bearer ${token}`
    }
  });
  return await validateApiResponse<ExpenseDetails[]>(response)
}

export async function fetchBalanceDetails() {
  const token = await getToken()
  const balanceDetailsResponse = await fetch(`${API_BASE_URL}/expenses/balance-details-per-user`, {
    method: 'GET',
    next: { tags: ['balance'] },
    headers: { 
      "Content-Type": "application/json",
      "Authorization": `Bearer ${token}`
    }
  });
  return await validateApiResponse<BalanceAmountDetails>(balanceDetailsResponse)
}

export async function fetchFinalBalance() {
  const token = await getToken()
  const response = await fetch(`${API_BASE_URL}/expenses/show-final-balance`, {
    method: 'GET',
    next: { tags: ['balance'] },
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${token}`
    }
  });
  return await validateApiResponse<FinalBalance>(response)
}

export async function getToken() {
  const session = await auth()
  // @ts-ignore
  return session?.accessToken
}

export async function getAllParticipants() {
  const token = await getToken()
  const response = await fetch(`${API_BASE_URL}/users/participants`, {
    next: { tags: ['participants'] },
    method: 'GET',
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${token}`
    },
  });
  return await validateApiResponse<BasicUserDetails[]>(response)
}

export async function getCurrentLoggedInUser() {
  const token = await getToken()
  const response = await fetch(`${API_BASE_URL}/users/profile`, {
    method: 'GET',
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${token}`
    }
  });
  return await validateApiResponse<BasicUserDetails>(response)
}

export async function getUserProfileDetails() {
  const token = await getToken()
  const response = await fetch(`${API_BASE_URL}/users/profile-details`, {
    method: 'GET',
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${token}`
    }
  });
  return await validateApiResponse<ProfileDetails>(response)
}

export async function searchUserByEmail(email: string) {
  const token = await getToken()
  const response = await fetch(`${API_BASE_URL}/users/by-email/${email}`, {
    method: 'GET',
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${token}`
    }
  });
  return await validateApiResponse<BasicUserDetails>(response)
}

export async function createUserExpense(requestBody: {}) {
  const token = await getToken()
  const response = await fetch(`${API_BASE_URL}/expenses/create-expense`, {
    method: 'POST',
    body: JSON.stringify(requestBody),
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${token}`
    }
  });
  return await validateApiResponse<ExpenseDetails>(response)
}

export async function updateUserExpense(expenseId: string, requestBody: {}) {
  const token = await getToken();
  const response = await fetch(`${API_BASE_URL}/expenses/${expenseId}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(requestBody),
  });
  return validateApiResponse<ExpenseDetails>(response);
}

export async function fetchExpenseById(expenseId: string) {
  const token = await getToken();
  const response = await fetch(`${API_BASE_URL}/expenses/by-id/${expenseId}`, {
    method: 'GET',
    next: { tags: ['expenses'] },
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
  });
  return await validateApiResponse<ExpenseDetails>(response);
}

export async function deleteUserExpense(expenseId: string) {
  const token = await getToken();
  const response = await fetch(`${API_BASE_URL}/expenses/${expenseId}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!response.ok) return [null, `${response.status}`] as const;
  return [true, null] as const;   // 204 has no JSON body — don't call response.json()
}

export async function settleUpExpense(requestBody: { fromUser: string; toUser: string; amount: number }) {
  const token = await getToken();
  const response = await fetch(`${API_BASE_URL}/expenses/settle-up`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(requestBody),
  });
  return await validateApiResponse<SettleUpResponse>(response);
}

export async function deactivateProfile() {
  const token = await getToken()
  const response = await fetch(`${API_BASE_URL}/users/deactivate-profile`, {
    method: 'POST',
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${token}`
    }
  });
  return await validateApiResponse<{message: string}>(response)
}

export async function updateUserName(name: string) {
  const token = await getToken()
  const response = await fetch(`${API_BASE_URL}/users/update-user-name?name=${encodeURIComponent(name)}`, {
    method: 'PUT',
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${token}`
    }
  });
  return await validateApiResponse<BasicUserDetails>(response)
}

export async function resetPassword(email: string, oldPassword: string, newPassword: string) {
  const token = await getToken()
  const response = await fetch(`${API_BASE_URL}/auth/reset-password`, {
    method: 'POST',
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${token}`
    },
    body: JSON.stringify({
      email,
      oldPassword,
      newPassword
    })
  });
  return await validateApiResponse<{message: string}>(response)
}

export async function forgotPassword(email: string, newPassword: string) {
  const response = await fetch(`${API_BASE_URL}/auth/forgot-password`, {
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
  const response = await fetch(`${API_BASE_URL}/auth/reactivate-profile`, {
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
      const error = createApiError(response.status, response.statusText);
      return [null, error];
    }
    const data: T = await response.json();
    return [data, null];
  } catch (error: unknown) {
    const apiError = parseError(error);
    return [null, apiError];
  }
}

