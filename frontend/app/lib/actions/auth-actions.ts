'use server';

import { signIn, signOut } from '@/auth';
import { AuthError } from 'next-auth';
import { signupUser } from '../api/auth-api';
import { z } from 'zod'
import { revalidatePath } from 'next/cache'
import { ActionNotificationCategory } from '../definitions';
import { authErrorClassification, LoginErrorType } from '../errors';
import { LoginValidationSchema, SignupValidationSchema, VALIDATION_ERROR_MESSAGE } from '../validation-schemas';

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
      message: VALIDATION_ERROR_MESSAGE,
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
  notification?: ActionNotificationCategory.SIGNUP_SUCCESS;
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
      message: VALIDATION_ERROR_MESSAGE,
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
        notification: ActionNotificationCategory.SIGNUP_SUCCESS,
      };
    } else {
      // This is to handle the error thrown by redirect from authorized middleware.
      throw error
    }
  }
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
