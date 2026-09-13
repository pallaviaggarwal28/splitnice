'use server';

import { signIn, signOut } from '@/auth';
import { AuthError } from 'next-auth';
import { signupUser, searchUserByEmail, createUserExpense, updateUserExpense, deleteUserExpense, settleUpExpense, deactivateProfile, updateUserName, resetPassword, forgotPassword, reactivateProfile } from './data';
import { redirect } from 'next/navigation'
import { z } from 'zod'
import { revalidateTag } from 'next/cache'
import { ExpenseFormState, SplitStrategy, UpdatePasswordMode } from './definitions';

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
  type?: 'error' | 'deactivated' | 'deleted' | 'validation';
  email?: string;
  fieldErrors?: Record<string, string[]>;
} | undefined> {
  // Validate login form fields
  const loginValidation = LoginValidationSchema.safeParse({
    email: formData.get("email"),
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
      
      // Account deactivated - recoverable within grace period (403)
      if (status === 403) {
        return {
          message: detail || 'Your account has been deactivated. You can reactivate it.',
          type: 'deactivated',
          email: formData.get('email') as string,
        };
      }
      
      // Account permanently deleted (410)
      if (status === 410) {
        return {
          message: detail || 'Your account has been permanently deleted. Please sign up again.',
          type: 'deleted',
        };
      }
      
      // Invalid credentials (401)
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
  type?: 'error' | 'validation' | 'success';
  fieldErrors?: Record<string, string[]>;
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
      message: 'Please fix the validation errors below',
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
        message: 'User already exists.',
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
  redirect('/login');
}

export async function searchUser(email: string) {
  return await searchUserByEmail(email)
}

export async function createExpense(selectedParticipantIds: string[], _prevState: ExpenseFormState, formData: FormData): Promise<ExpenseFormState> {
  const amountInput = formData.get("amount")
  const fieldValidations = ExpenseValidationSchema.safeParse({
    description: formData.get("description"),
    amount: amountInput === null || amountInput === "" ? undefined : Number(amountInput),
    participants: selectedParticipantIds,
    strategy: formData.get("strategy"),
    paidById: formData.get("paidById")
  })
  if (!fieldValidations.success) {
    const fieldErrors = z.flattenError(fieldValidations.error).fieldErrors
    return { ...fieldErrors, error: "Please fix the validation errors below", errorType: 'validation' }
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
    return {
      error: "Something went wrong while creating the expense. Please try again.",
      errorType: 'error'
    };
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
  _prevState: ExpenseFormState,
  formData: FormData,
): Promise<ExpenseFormState> {
  const amountInput = formData.get("amount")
  const fieldValidations = ExpenseValidationSchema.safeParse({
    description: formData.get("description"),
    amount: amountInput === null || amountInput === "" ? undefined : Number(amountInput),
    participants: selectedParticipantIds,
    strategy: formData.get("strategy"),
    paidById: formData.get("paidById")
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
    return {
      error: "Failed to update expense. Please try again.",
      errorType: 'error'
    };
  }
  await revalidateDashboardData()
  redirect('/dashboard')
}

export async function deleteExpense(expenseId: string) {
  const [, error] = await deleteUserExpense(expenseId)
  if (error) {
    return
  }
  await revalidateDashboardData()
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

export async function handleDeactivateProfile(): Promise<{ success: boolean; error?: string; message?: string }> {
  const [data, error] = await deactivateProfile();
  
  if (error) {
    return {
      success: false,
      error: error.message || 'Failed to deactivate profile',
    };
  }

  // Sign out without redirecting - let component handle redirect after receiving response
  await signOut({ redirect: false });
  
  return {
    success: true,
    message: data?.message || 'Profile deactivated successfully',
  };
}

export async function handleUpdateName(name: string): Promise<{ success: boolean; error?: string; updatedUser?: any }> {
  const [data, error] = await updateUserName(name);
  
  if (error) {
    return {
      success: false,
      error: error.message || 'Failed to update name',
    };
  }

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
  error?: string;
  message?: string;
  type?: 'error' | 'deleted';
}> {
  try {
    let data, error;

    if (mode === UpdatePasswordMode.RESET && oldPassword) {
      [data, error] = await resetPassword(email, oldPassword, newPassword);
    } else if (mode === UpdatePasswordMode.FORGOT) {
      [data, error] = await forgotPassword(email, newPassword);
    } else if (mode === UpdatePasswordMode.REACTIVATE) {
      [data, error] = await reactivateProfile(email, newPassword);
    } else {
      return {
        success: false,
        error: 'Invalid mode or missing required fields',
      };
    }

    if (error) {
      // The grace period lapsed between the user opening this form and submitting it,
      // so the account can no longer be recovered and they must sign up again.
      if (error.statusCode === 410) {
        return {
          success: false,
          type: 'deleted',
          error: error.message || 'No user found. Please sign up to continue.',
        };
      }
      return {
        success: false,
        type: 'error',
        error: error.message || 'Failed to update password',
      };
    }

    // Sign out after a successful password change. `redirect: false` is essential:
    // the default throws NEXT_REDIRECT, which the catch below would swallow and report
    // as a failure even though the password was changed. The caller navigates instead.
    await signOut({ redirect: false });

    return {
      success: true,
      message: data?.message || 'Password updated successfully. Please login with your new password.',
    };
  } catch (err) {
    return {
      success: false,
      error: 'An error occurred while updating password',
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
  success?: boolean;
  message?: string;
  showWarning?: boolean;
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
      showWarning: false
    };
  }

  // If validation passes, signal to show warning modal
  return { showWarning: true };
}

export async function submitUpdatePassword(
  mode: UpdatePasswordMode,
  email: string,
  newPassword: string,
  oldPassword?: string
): Promise<{ success: boolean; error?: string; message?: string; type?: 'error' | 'deleted' }> {
  return await handleUpdatePassword(mode, email, newPassword, oldPassword);
}
