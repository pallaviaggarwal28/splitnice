import {
  AddGroupMembersRequest,
  CreateGroupRequest,
  GroupDetails,
  GroupSummary,
  UpdateGroupRequest
} from '../definitions';
import { apiFetch, validateApiResponse } from './client';

export async function fetchMyGroups(includeArchived: boolean = false) {
  const response = await apiFetch(`/groups/?include_archived=${includeArchived}`, {
    method: 'GET',
    next: { tags: ['groups'] },
  });
  return await validateApiResponse<GroupSummary[]>(response)
}

/**
 * A group the caller belongs to.
 *
 * The backend answers 404 rather than 403 for a group the caller is not in, so that
 * group ids cannot be probed for existence.
 */
export async function fetchGroupById(groupId: string) {
  const response = await apiFetch(`/groups/${groupId}`, {
    method: 'GET',
    next: { tags: ['groups'] },
  });
  return await validateApiResponse<GroupDetails>(response)
}

export async function createGroup(requestBody: CreateGroupRequest) {
  const response = await apiFetch('/groups/', {
    method: 'POST',
    body: JSON.stringify(requestBody),
  });
  return await validateApiResponse<GroupDetails>(response)
}

export async function updateGroup(groupId: string, requestBody: UpdateGroupRequest) {
  const response = await apiFetch(`/groups/${groupId}`, {
    method: 'PUT',
    body: JSON.stringify(requestBody),
  });
  return await validateApiResponse<GroupDetails>(response)
}

export async function addGroupMembers(groupId: string, requestBody: AddGroupMembersRequest) {
  const response = await apiFetch(`/groups/${groupId}/members`, {
    method: 'POST',
    body: JSON.stringify(requestBody),
  });
  return await validateApiResponse<GroupDetails>(response)
}

/**
 * Leave a group, or - as an admin - remove someone from it.
 *
 * The same route serves both: passing your own id is leaving. Either way the person
 * must already be settled with every other current member, and an admin must archive
 * the group before leaving it.
 */
export async function removeGroupMember(groupId: string, userId: string) {
  const response = await apiFetch(`/groups/${groupId}/members/${userId}`, {
    method: 'DELETE',
  });
  return await validateApiResponse<GroupDetails>(response)
}

export async function archiveGroup(groupId: string) {
  const response = await apiFetch(`/groups/${groupId}`, { method: 'DELETE' });
  if (!response.ok) {
    // Parsed rather than reduced to a status code: archiving is refused with a reason
    // the user needs to read - typically that the group is not yet mutually settled.
    const [, error] = await validateApiResponse<never>(response);
    return [null, error] as const;
  }
  return [true, null] as const;   // 204 has no JSON body — don't call response.json()
}
