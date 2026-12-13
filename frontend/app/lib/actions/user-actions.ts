'use server';

import { signOut } from '@/auth';
import { revalidateTag } from 'next/cache'
import { searchUserByEmail, deactivateProfile, updateUserName } from '../api/user-api';
import { ActionNotificationCategory } from '../definitions';
import { NameSchema } from '../validation-schemas';

export async function searchUser(email: string) {
  return await searchUserByEmail(email)
}

export async function handleDeactivateProfile(): Promise<{ success: boolean; message?: string; blockedByBalance?: boolean; notification?: ActionNotificationCategory.ACCOUNT_DEACTIVATED }> {
  try {
    const [data, error] = await deactivateProfile();

    if (error) {
      return {
        success: false,
        message: error.message || 'Failed to deactivate profile',
        blockedByBalance: error.code === 'PENDING_BALANCE',
      };
    }

    // Sign out without redirecting - let component handle redirect after receiving response
    await signOut({ redirect: false });

    return {
      success: true,
      message: data?.message || 'Profile deactivated successfully',
      notification: ActionNotificationCategory.ACCOUNT_DEACTIVATED,
    };
  } catch (err) {
    return {
      success: false,
      message: 'An error occurred while deactivating profile',
    };
  }
}

export async function handleUpdateName(name: string): Promise<{ success: boolean; error?: string; updatedUser?: any }> {
  // The profile page sends the raw input straight here, so this is the only place the
  // rename is checked. Reusing the signup rule stops a valid account being renamed to
  // something signup itself would have rejected.
  const validatedName = NameSchema.safeParse(name);

  if (!validatedName.success) {
    return {
      success: false,
      error: validatedName.error.issues[0].message,
    };
  }

  const [data, error] = await updateUserName(validatedName.data);

  if (error) {
    return {
      success: false,
      error: error.message || 'Failed to update name',
    };
  }

  // The profile page stays put after a rename, so nothing would otherwise re-fetch it.
  // Invalidating the tag makes Next re-render the page and send it back with this action.
  revalidateTag('profile', 'max');

  return {
    success: true,
    updatedUser: data,
  };
}
