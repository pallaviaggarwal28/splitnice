'use server';

import { signOut } from '@/auth';
import { z } from 'zod'
import { resetPassword, forgotPassword, reactivateProfile } from '../api/auth-api';
import { UpdatePasswordMode, ActionNotificationCategory } from '../definitions';
import { authErrorClassification } from '../errors';
import { createUpdatePasswordValidationSchema, VALIDATION_ERROR_MESSAGE } from '../validation-schemas';

export async function handleUpdatePassword(
  mode: UpdatePasswordMode,
  email: string,
  newPassword: string,
  oldPassword?: string
): Promise<{
  success: boolean;
  message?: string;
  notification?: ActionNotificationCategory.PASSWORD_UPDATED | ActionNotificationCategory.ACCOUNT_REACTIVATED;
  fieldErrors?: Record<string, string[]>;
} | undefined> {
  try {
    let error;

    if (mode === UpdatePasswordMode.RESET && oldPassword) {
      [, error] = await resetPassword(email, oldPassword, newPassword);
    } else if (mode === UpdatePasswordMode.FORGOT) {
      [, error] = await forgotPassword(email, newPassword);
    } else if (mode === UpdatePasswordMode.REACTIVATE) {
      [, error] = await reactivateProfile(email, newPassword);
    } else {
      return {
        success: false,
        message: 'Invalid mode or missing required fields',
      };
    }

    if (error) {
      // The grace period lapsed between the user opening this form and submitting it,
      // so the account can no longer be recovered and they must sign up again.
      if (authErrorClassification(error) === 'userNotFound') {
        return {
          success: false,
          message: 'Invalid Credentials',
        };
      } else {
        return {
          success: false,
          message: error.message || 'Failed to update password',
        };
      }
    } else {
      const notification = mode === UpdatePasswordMode.REACTIVATE
        ? ActionNotificationCategory.ACCOUNT_REACTIVATED
        : ActionNotificationCategory.PASSWORD_UPDATED;

      const message = mode === UpdatePasswordMode.REACTIVATE
        ? 'Account Reactivated.'
        : 'Password updated successfully.';

      if (mode === UpdatePasswordMode.RESET) {
        await signOut({ redirect: false });
      }

      return {
        success: true,
        message,
        notification,
      };
    }
  } catch (err) {
    return {
      success: false,
      message: 'An error occurred while updating password',
    };
  }
}

/**
 * Check the update-password form fields, without performing the update.
 *
 * Which fields exist depends on the mode - resetting asks for the current password,
 * while forgot and reactivate ask for the email instead - so the schema is built per
 * mode. Returning `proceedWithUpdate` rather than calling handleUpdatePassword keeps
 * validation feedback separate from the update itself, which the form runs afterwards
 * so it can show its spinner and notification around it.
 */
export async function validateUpdatePasswordForm(
  mode: UpdatePasswordMode,
  _prevState: any,
  formData: FormData
): Promise<{
  error?: string;
  fieldErrors?: Record<string, string[] | undefined>;
  proceedWithUpdate?: boolean;
}> {
  const validationSchema = createUpdatePasswordValidationSchema(mode);

  const formDataObj: Record<string, any> = {
    newPassword: formData.get("newPassword"),
    confirmPassword: formData.get("confirmPassword"),
  };

  if (mode !== UpdatePasswordMode.RESET) {
    formDataObj.email = formData.get("email");
  } else {
    formDataObj.oldPassword = formData.get("oldPassword");
  }

  const fieldValidations = validationSchema.safeParse(formDataObj);

  if (!fieldValidations.success) {
    const fieldErrors = z.flattenError(fieldValidations.error).fieldErrors;
    return {
      fieldErrors,
      error: VALIDATION_ERROR_MESSAGE,
      proceedWithUpdate: false
    };
  }

  // If validation passes, signal to proceed with password update
  return { proceedWithUpdate: true };
}
