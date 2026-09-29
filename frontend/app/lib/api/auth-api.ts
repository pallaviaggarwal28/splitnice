import { BasicUserDetails } from '../definitions';
import { API_BASE_URL, apiFetch, safeFetch, validateApiResponse } from './client';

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
