'use server';

import { redirect } from 'next/navigation'
import { z } from 'zod'
import { revalidateTag } from 'next/cache'
import {
  addGroupMembers,
  archiveGroup,
  createGroup,
  fetchGroupById,
  removeGroupMember,
  updateGroup,
} from '../api/group-api';
import { GroupFormState, ParticipantSummary } from '../definitions';
import { ApiError, isUnrecoverableError } from '../errors';
import { GroupMemberIdsSchema, GroupValidationSchema, VALIDATION_ERROR_MESSAGE } from '../validation-schemas';

export async function revalidateGroupData() {
  revalidateTag('groups', 'max')
}

/**
 * The people an expense filed under this group may involve.
 *
 * Called from the expense form when a group is picked, so the participant and Paid By
 * lists offer exactly the group's membership rather than making the user search for
 * people the backend already knows belong together.
 *
 * Retired members are left out: their account is de-identified and they render as
 * "Deleted user", so while they stay on the expenses they already took part in, they
 * must not be added to a new one. An empty list is returned on failure - the form
 * falls back to searching by email, which is how it worked before groups existed.
 */
export async function getGroupParticipants(groupId: string): Promise<ParticipantSummary[]> {
  const [group, error] = await fetchGroupById(groupId);

  if (error || !group) {
    return [];
  }

  return group.members
    .map(member => member.user)
    .filter(user => !user.isRetired);
}


/**
 * Classify a failed group request.
 *
 * The group rules are all enforced by the backend: anyone may leave once they are
 * settled with every other current member, an admin may additionally remove someone
 * else, and an admin must archive the group before leaving it. Each refusal is
 * explained in `detail`, and that message is the whole feedback the user gets, so it
 * is surfaced verbatim rather than replaced with a generic failure.
 */
function groupRequestFailure(error: ApiError | null, fallbackMessage: string): GroupFormState {
  if (isUnrecoverableError(error)) {
    return { error: fallbackMessage, errorType: 'fatal' };
  }

  return { error: error?.message || fallbackMessage, errorType: 'rejected' };
}

export async function createNewGroup(
  selectedMemberIds: string[],
  _prevState: GroupFormState,
  formData: FormData,
): Promise<GroupFormState> {
  const fieldValidations = GroupValidationSchema.safeParse({
    name: formData.get("name"),
    description: formData.get("description") || undefined,
  })
  if (!fieldValidations.success) {
    const fieldErrors = z.flattenError(fieldValidations.error).fieldErrors
    return { ...fieldErrors, error: VALIDATION_ERROR_MESSAGE, errorType: 'validation' }
  }

  const memberValidation = GroupMemberIdsSchema.safeParse(selectedMemberIds)
  if (!memberValidation.success) {
    return {
      memberIds: memberValidation.error.issues.map(issue => issue.message),
      error: VALIDATION_ERROR_MESSAGE,
      errorType: 'validation',
    }
  }

  const [group, error] = await createGroup({
    name: fieldValidations.data.name,
    description: fieldValidations.data.description ?? null,
    memberIds: memberValidation.data,
  })
  if (error || group == null) {
    return groupRequestFailure(error, "Something went wrong while creating the group. Please try again.");
  }

  await revalidateGroupData()
  redirect(`/dashboard/groups/${group.id}`)
}

export async function editGroup(
  groupId: string,
  _prevState: GroupFormState,
  formData: FormData,
): Promise<GroupFormState> {
  const fieldValidations = GroupValidationSchema.safeParse({
    name: formData.get("name"),
    description: formData.get("description") || undefined,
  })
  if (!fieldValidations.success) {
    const fieldErrors = z.flattenError(fieldValidations.error).fieldErrors
    return { ...fieldErrors, error: VALIDATION_ERROR_MESSAGE, errorType: 'validation' }
  }

  const [group, error] = await updateGroup(groupId, {
    name: fieldValidations.data.name,
    description: fieldValidations.data.description ?? null,
  })
  if (error || group == null) {
    return groupRequestFailure(error, "Failed to update the group. Please try again.");
  }

  await revalidateGroupData()
  redirect(`/dashboard/groups/${groupId}`)
}

export async function addMembersToGroup(
  groupId: string,
  memberIds: string[],
): Promise<{ success: boolean; error?: string }> {
  const memberValidation = GroupMemberIdsSchema.safeParse(memberIds)
  if (!memberValidation.success) {
    return { success: false, error: memberValidation.error.issues[0].message }
  }

  const [, error] = await addGroupMembers(groupId, { memberIds: memberValidation.data })
  if (error) {
    return { success: false, error: error.message || 'Failed to add members' }
  }

  await revalidateGroupData()
  return { success: true }
}

/**
 * Leave a group, or - as an admin - remove someone else from it.
 *
 * Passing your own id is leaving. Both refusals a user is likely to hit are business
 * rules rather than faults - they are not yet settled with everyone in the group, or
 * they are the admin and have not archived it first - and the backend's own wording
 * says which, so it is passed straight through.
 *
 * The backend's `code` comes back alongside it, because the two refusals have
 * different ways out: one is resolved by settling up elsewhere, the other by
 * archiving the group from this very page. Matching on the wording to tell them apart
 * would break the moment the message is reworded.
 */
export async function leaveOrRemoveGroupMember(
  groupId: string,
  userId: string,
): Promise<{ success: boolean; error?: string; errorCode?: string }> {
  const [, error] = await removeGroupMember(groupId, userId)
  if (error) {
    return {
      success: false,
      error: error.message || 'Failed to update group membership',
      errorCode: error.code,
    }
  }

  await revalidateGroupData()
  return { success: true }
}

export async function archiveExistingGroup(
  groupId: string,
): Promise<{ success: boolean; error?: string }> {
  const [, error] = await archiveGroup(groupId)
  if (error) {
    return { success: false, error: error.message || 'Failed to archive the group' }
  }

  await revalidateGroupData()
  return { success: true }
}
