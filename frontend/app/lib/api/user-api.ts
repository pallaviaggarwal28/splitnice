import {
  BasicUserDetails,
  ProfileDetails,
  RecentActionHistory
} from '../definitions';
import { apiFetch, validateApiResponse } from './client';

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
