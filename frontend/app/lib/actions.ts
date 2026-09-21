'use server';

import { signIn, signOut } from '@/auth';
import { AuthError } from 'next-auth';
import { signupUser, searchUserByEmail, createUserExpense, updateUserExpense, deleteUserExpense, settleUpExpense, deactivateProfile, updateUserName, resetPassword, forgotPassword, reactivateProfile } from './data';
import { redirect } from 'next/navigation'
import { z } from 'zod'
import { revalidateTag, revalidatePath } from 'next/cache'
import { ExpenseFormState, SplitStrategy, UpdatePasswordMode, NotificationCategory } from './definitions';
import { ApiError, authErrorClassification, isUnrecoverableError, LoginErrorType } from './errors';

const ExpenseValidationSchema = z.object({
  description: z.string().min(1, { error: "Description is required" }),
  amount: z.number({ error: "Amount is required" }).gt(0, { error: "Please enter a valid amount" }),
  // The UI shows participant names, but the option values (and therefore the
  // submitted data) are user ids, so these are validated as UUIDs.
  participants: z.array(z.uuid({ error: "Invalid participant selected" })).min(1, { error: "Minimum 1 participant required" }),
  strategy: z.enum(SplitStrategy, { error: "Split Strategy is required." }),
  paidById: z.uuid({ error: "Please select who paid." })
})

// Reusable password validation schema (for new passwords)
const PasswordSchema = z.string()
  .min(6, { error: "Password must be at least 6 characters" })
  .regex(/[0-9]/, { error: "Password must contain at least one number" })
  .regex(/[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]/, { error: "Password must contain at least one special character" });

// Login form validation
const LoginValidationSchema = z.object({
  email: z.email({ error: "Please enter a valid email address" }),
  password: z.string()
    .min(1, { error: "Password is required" }),
});

// Signup form validation
const SignupValidationSchema = z.object({
  name: z.string()
    .min(1, { error: "Name is required" })
    .min(2, { error: "Name must be at least 2 characters" })
    .max(100, { error: "Name must not exceed 100 characters" }),
  email: z.email({ error: "Please enter a valid email address" }),
  password: PasswordSchema,
});

const createUpdatePasswordValidationSchema = (mode: UpdatePasswordMode) => {
  const baseSchema: Record<string, any> = {
    newPassword: PasswordSchema,
    confirmPassword: PasswordSchema,
  };

  if (mode !== UpdatePasswordMode.RESET) {
    baseSchema.email = z.email({ error: "Please enter a valid email address" });
  } else {
    // Old password is just for verification, doesn't need strength requirements
    baseSchema.oldPassword = z.string().min(1, { error: "Current password is required" });
  }

  return z.object(baseSchema).refine((data) => data.newPassword === data.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  });
}

const SPLIT_INPUT_PREFIX = 'split-'

const round = (value: number) => Math.round(value * 100) / 100

function readSplitInputs(formData: FormData): Record<string, number> {
  const splitInputs: Record<string, number> = {}
  for (const [key, value] of formData.entries()) {
    if (key.startsWith(SPLIT_INPUT_PREFIX)) {
      splitInputs[key.slice(SPLIT_INPUT_PREFIX.length)] = Number(value)
    }
  }
  return splitInputs
}

// Equal splits are derived by the backend from the total amount, so nothing is sent.
// Exact splits must add up to the total amount, percent splits must add up to 100.
// Keys are user ids, matching the `split-<userId>` inputs rendered by the form.
function buildAmountOwnedPerParticipant(
  strategy: SplitStrategy,
  participantIds: string[],
  totalAmount: number,
  formData: FormData,
): { values: Record<string, number>; errors?: never } | { values?: never; errors: string[] } {
  if (strategy === SplitStrategy.EQUAL) {
    return { values: {} }
  }

  const splitInputs = readSplitInputs(formData)
  const values: Record<string, number> = {}

  for (const participantId of participantIds) {
    const value = splitInputs[participantId]
    if (value == null || Number.isNaN(value) || value <= 0) {
      return { errors: ['Enter a value greater than 0 for every participant.'] }
    }
    values[participantId] = value
  }

  const sum = round(Object.values(values).reduce((total, value) => total + value, 0))

  if (strategy === SplitStrategy.PERCENT && Math.abs(sum - 100) > 0.01) {
    return { errors: [`Percentages must add up to 100. They currently add up to ${sum}.`] }
  }
  if (strategy === SplitStrategy.EXACT && Math.abs(sum - round(totalAmount)) > 0.01) {
    return { errors: [`Amounts must add up to ${round(totalAmount)}. They currently add up to ${sum}.`] }
  }
  return { values }
}

export async function authenticate(
  _prevState: any,
  formData: FormData,
): Promise<{
  message?: string;
  type?: LoginErrorType;
  fieldErrors?: Record<string, string[]>;
} | undefined> {
  // Validate login form fields
  const userEmail = formData.get('email')
  const loginValidation = LoginValidationSchema.safeParse({
    email: userEmail,
    password: formData.get("password"),
  });

  if (!loginValidation.success) {
    const fieldErrors = z.flattenError(loginValidation.error).fieldErrors;
    return {
      type: 'validation',
      message: 'Please fix the validation errors below',
      fieldErrors,
    };
  }

  try {
    await signIn('credentials', formData);
  } catch (error) {
    if (error instanceof AuthError) {
      // Extract error details from auth.ts
      const cause = (error as any).cause;
      const status = (cause?.err as any)?.status;
      const detail = (cause?.err as any)?.detail || '';

      switch (authErrorClassification({ message: detail, statusCode: status })) {
        // Deactivated inside the grace period, so still recoverable.
        case 'deactivated':
          revalidatePath('/reactivate-profile')
          return {
            message: detail || 'Your account has been deactivated. You can reactivate it.',
            type: 'deactivated',
          };
        case 'userNotFound':
          revalidatePath('/signup')
          return {
            message: detail || 'Your account has been permanently deleted. Please sign up again.',
            type: 'userNotFound',
          };
      }

      // Invalid credentials. authorize() in auth.ts returns null for these rather than
      // throwing, so the backend's 401 never reaches the switch above as a status -
      // Auth.js has already turned it into CredentialsSignin.
      if (error.type === 'CredentialsSignin') {
        return { message: 'Invalid credentials.', type: 'error' };
      }

      return { message: 'Something went wrong.', type: 'error' };
    }
    throw error;
  }
}

export async function signup(
  _prevState: any,
  formData: FormData,
): Promise<{
  message?: string;
  type?: 'error' | 'validation' | 'success' | 'successWithLoginError';
  fieldErrors?: Record<string, string[]>;
  notification?: NotificationCategory.SIGNUP_SUCCESS;
} | undefined> {
  // Validate signup form fields
  const signupValidation = SignupValidationSchema.safeParse({
    name: formData.get("name"),
    email: formData.get("email"),
    password: formData.get("password"),
  });

  if (!signupValidation.success) {
    const fieldErrors = z.flattenError(signupValidation.error).fieldErrors;
    return {
      type: 'validation',
      message: 'Please fix the validation errors above',
      fieldErrors,
    };
  }

  const [_data, error] = await signupUser(
    signupValidation.data.name,
    signupValidation.data.email,
    signupValidation.data.password
  );

  if (error) {
    if (error.statusCode === 409) {
      return {
        type: 'error',
        message: 'User already exists',
      };
    } else if (error.statusCode === 400) {
      return {
        type: 'error',
        message: 'Bad request',
      };
    } else {
      return {
        type: 'error',
        message: 'Something went wrong.',
      };
    }
  }
  // Signing the user straight in once the account is created.
  try {
    await signIn('credentials', formData);
    // Login successful - redirect to dashboard (client-side form will handle this)
    return {
      type: 'success',
      message: 'Signup successful',
    };
  } catch (error) {
    // Only handle CredentialsSignin errors
    if (error instanceof AuthError && (error as any).type === 'CredentialsSignin') {
      // Signup was successful but login failed - show SIGNUP_SUCCESS notification on login page
      return {
        type: 'successWithLoginError',
        message: 'Account created. Please log in with your credentials.',
        notification: NotificationCategory.SIGNUP_SUCCESS,
      };
    } else {
      // This is to handle the error thrown by redirect from authorized middleware.
      throw error
    }
  }
}

export async function searchUser(email: string) {
  return await searchUserByEmail(email)
}

/**
 * Classify a failed expense request.
 *
 * A backend that refused a well-formed request explains why in `detail`, which
 * validateApiResponse has already put on `message`, so that is shown in preference to
 * the caller's generic fallback. Only a failure the user cannot act on is marked
 * 'fatal', which is what lets the form discard their input.
 */
function expenseRequestFailure(error: ApiError | null, fallbackMessage: string): ExpenseFormState {
  if (isUnrecoverableError(error)) {
    return { error: fallbackMessage, errorType: 'fatal' };
  }

  return { error: error?.message || fallbackMessage, errorType: 'rejected' };
}

export async function createExpense(selectedParticipantIds: string[], paidById: string, _prevState: ExpenseFormState, formData: FormData): Promise<ExpenseFormState> {
  const amountInput = formData.get("amount")
  const fieldValidations = ExpenseValidationSchema.safeParse({
    description: formData.get("description"),
    amount: amountInput === null || amountInput === "" ? undefined : Number(amountInput),
    participants: selectedParticipantIds,
    strategy: formData.get("strategy"),
    paidById: paidById
  })
  if (!fieldValidations.success) {
    const fieldErrors = z.flattenError(fieldValidations.error).fieldErrors
    return { ...fieldErrors, error: "Please fix the validation errors", errorType: 'validation' }
  }

  const createExpenseData = fieldValidations.data
  const split = buildAmountOwnedPerParticipant(
    createExpenseData.strategy,
    createExpenseData.participants,
    createExpenseData.amount,
    formData,
  )
  if (split.errors) {
    return { amountOwnedPerParticipant: split.errors, error: "Please fix the split amount errors below", errorType: 'validation' }
  }

  const createExpenseRequest = {
    "description": createExpenseData.description,
    "amount": createExpenseData.amount,
    "paidById": createExpenseData.paidById,
    "strategy": createExpenseData.strategy,
    "participants": createExpenseData.participants,
    "amountOwnedPerParticipant": split.values
  }
  const [data, error] = await createUserExpense(createExpenseRequest)
  if (error || data == null) {
    return expenseRequestFailure(error, "Something went wrong while creating the expense. Please try again.");
  }
  await revalidateDashboardData()
  redirect('/dashboard')
}

export async function revalidateDashboardData() {
  revalidateTag('participants', 'max')
  revalidateTag('expenses', 'max')
  revalidateTag('balance', 'max')
}

export async function updateExpense(
  expenseId: string,
  selectedParticipantIds: string[],
  paidById: string,
  _prevState: ExpenseFormState,
  formData: FormData,
): Promise<ExpenseFormState> {
  const amountInput = formData.get("amount")
  const fieldValidations = ExpenseValidationSchema.safeParse({
    description: formData.get("description"),
    amount: amountInput === null || amountInput === "" ? undefined : Number(amountInput),
    participants: selectedParticipantIds,
    strategy: formData.get("strategy"),
    paidById: paidById
  })
  if (!fieldValidations.success) {
    const fieldErrors = z.flattenError(fieldValidations.error).fieldErrors
    return { ...fieldErrors, error: "Please fix the validation errors below", errorType: 'validation' }
  }

  const updateExpenseData = fieldValidations.data
  const split = buildAmountOwnedPerParticipant(
    updateExpenseData.strategy,
    updateExpenseData.participants,
    updateExpenseData.amount,
    formData,
  )
  if (split.errors) {
    return { amountOwnedPerParticipant: split.errors, error: "Please fix the split amount errors below", errorType: 'validation' }
  }

  const updateExpenseRequest = {
    "description": updateExpenseData.description,
    "amount": updateExpenseData.amount,
    "paidById": updateExpenseData.paidById,
    "strategy": updateExpenseData.strategy,
    "participants": updateExpenseData.participants,
    "amountOwnedPerParticipant": split.values
  }
  const [data, error] = await updateUserExpense(expenseId, updateExpenseRequest)
  if (error || data == null) {
    return expenseRequestFailure(error, "Failed to update expense. Please try again.");
  }
  await revalidateDashboardData()
  redirect('/dashboard')
}

export async function deleteExpense(expenseId: string, variant?: 'full') {
  const [, error] = await deleteUserExpense(expenseId)
  if (error) {
    return { success: false, error: "Something went wrong while deleting expense." }
  }
  await revalidateDashboardData()

  const redirectPath = variant === 'full' ? '/dashboard/expenses' : '/dashboard'
  redirect(redirectPath)
}

export async function settleUpBalance(
  fromUserId: string,
  toUserId: string,
  amount: number,
): Promise<{ success: boolean; error?: string; message?: string }> {
  const [data, error] = await settleUpExpense({
    fromUserId,
    toUserId,
    amount,
  });

  if (error) {
    return {
      success: false,
      error: error.message || 'Failed to settle balance',
    };
  }

  if (data && data.success) {
    revalidateTag('balance', 'max');
    return {
      success: true,
      message: data.message,
    };
  }

  return {
    success: false,
    error: 'Settlement failed. Please try again.',
  };
}

export async function handleDeactivateProfile(): Promise<{ success: boolean; message?: string; blockedByBalance?: boolean; notification?: NotificationCategory.ACCOUNT_DEACTIVATED }> {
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
      notification: NotificationCategory.ACCOUNT_DEACTIVATED,
    };
  } catch (err) {
    return {
      success: false,
      message: 'An error occurred while deactivating profile',
    };
  }
}

export async function handleUpdateName(name: string): Promise<{ success: boolean; error?: string; updatedUser?: any }> {
  const [data, error] = await updateUserName(name);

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

export async function handleUpdatePassword(
  mode: UpdatePasswordMode,
  email: string,
  newPassword: string,
  oldPassword?: string
): Promise<{
  success: boolean;
  message?: string;
  notification?: NotificationCategory.PASSWORD_UPDATED | NotificationCategory.ACCOUNT_REACTIVATED;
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
        ? NotificationCategory.ACCOUNT_REACTIVATED
        : NotificationCategory.PASSWORD_UPDATED;
      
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

export async function updatePasswordWithValidation(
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
      error: "Please fix the validation errors below",
      proceedWithUpdate: false
    };
  }

  // If validation passes, signal to proceed with password update
  return { proceedWithUpdate: true };
}

export async function handleSignOut() {
  await signOut({ redirectTo: '/' });
}

/**
 * Drop a session the backend has already rejected.
 *
 * Called from SessionExpired on the client rather than from the page that detected
 * the failure, because signOut writes the session cookie and Next only permits that
 * from a Server Action or Route Handler - never during a render.
 */
export async function handleSessionExpired() {
  await signOut({ redirect: false });
}
