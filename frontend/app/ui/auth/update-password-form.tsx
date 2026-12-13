'use client';

import { useActionState, useState, useEffect, startTransition } from 'react';
import { validateUpdatePasswordForm, handleUpdatePassword } from '@/app/lib/actions/password-actions';
import { UpdatePasswordMode } from '@/app/lib/definitions';
import { ExclamationCircleIcon, KeyIcon } from '@heroicons/react/24/outline';
import { ConfirmationDialog } from '@/app/ui/confirmation-dialog';
import { PasswordInput } from './password-input';
import { useRouter } from 'next/navigation';
import { useActionNotification } from '@/app/ui/notifications/action-notification';

interface UpdatePasswordFormProps {
  mode: UpdatePasswordMode;
  userEmail?: string;
}

export default function UpdatePasswordForm({ mode, userEmail: propEmail }: UpdatePasswordFormProps) {
  const formKey = `update-password-${Date.now()}`;
  const router = useRouter();
  const { notifyAndRedirect } = useActionNotification();

  const [showConfirmDialog, setShowConfirmDialog] = useState(false);
  const [isSubmittingPassword, setIsSubmittingPassword] = useState(false);
  const [updatePasswordError, setUpdatePasswordError] = useState('');
  const [pendingFormData, setPendingFormData] = useState<{
    email?: string;
    newPassword: string;
    oldPassword?: string | null;
  } | null>(null);

  const [validationState, validationAction, isPending] = useActionState(
    (prevState: any, formData: FormData) =>
      validateUpdatePasswordForm(mode, prevState, formData),
    null
  );

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    setUpdatePasswordError('');

    // Extract values from FormData for later use
    setPendingFormData({
      email: (formData.get('email') as string) || undefined,
      newPassword: formData.get('newPassword') as string,
      oldPassword: (formData.get('oldPassword') as string) || undefined,
    });

    startTransition(() => {
      validationAction(formData);
    });
  };

  useEffect(() => {
    if (validationState?.proceedWithUpdate && mode === UpdatePasswordMode.RESET) {
      setShowConfirmDialog(true);
    } else if (validationState?.proceedWithUpdate && mode !== UpdatePasswordMode.RESET) {
      handleConfirmSubmit();
    }
  }, [validationState]);

  const handleConfirmSubmit = async () => {
    if (!pendingFormData) return;

    setIsSubmittingPassword(true);
    setUpdatePasswordError('');

    const result = await handleUpdatePassword(
      mode,
      pendingFormData.email || propEmail || '',
      pendingFormData.newPassword,
      pendingFormData.oldPassword || undefined
    );

    setIsSubmittingPassword(false);
    setShowConfirmDialog(false);

    if (result?.success && result?.notification) {
      // Only RESET signs the user out; the other modes are reached while logged out.
      notifyAndRedirect(
        result.notification,
        '/login',
        mode === UpdatePasswordMode.RESET ? 'Signing you out...' : 'Redirecting to login...',
      );
    } else if (!result?.success && result?.message) {
      setUpdatePasswordError(result.message);
    }
  };

  const getPageTitle = () => {
    switch (mode) {
      case UpdatePasswordMode.RESET:
        return 'Reset Password';
      case UpdatePasswordMode.FORGOT:
        return 'Forgot your password!';
      case UpdatePasswordMode.REACTIVATE:
        return 'Reactivate Account';
      default:
        return 'Update Password';
    }
  };

  const getPageDescription = () => {
    switch (mode) {
      case UpdatePasswordMode.RESET:
        return 'Update your password to keep your account secure.';
      case UpdatePasswordMode.FORGOT:
        return 'Enter your email and set a new password.';
      case UpdatePasswordMode.REACTIVATE:
        return 'Set a new password to reactivate your account.';
      default:
        return '';
    }
  };

  const fieldErrors = validationState?.fieldErrors || {};
  const errorMessage = validationState?.error;

  return (
    <>
      <div className="w-full max-w-md mx-auto">
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-8">
          <h1 className="text-2xl font-semibold text-gray-900 mb-2">
            {getPageTitle()}
          </h1>
          <p className="text-sm text-gray-600 mb-6">
            {getPageDescription()}
          </p>

          {updatePasswordError && (
            <div className="mb-6 p-4 bg-red-50 border border-red-200 rounded-lg text-red-700 text-sm flex gap-3">
              <ExclamationCircleIcon className="h-5 w-5 flex-shrink-0" />
              <span>{updatePasswordError}</span>
            </div>
          )}

          {errorMessage && !validationState?.proceedWithUpdate && (
            <div className="mb-6 p-4 bg-red-50 border border-red-200 rounded-lg text-red-700 text-sm flex gap-3">
              <ExclamationCircleIcon className="h-5 w-5 flex-shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}

          <form key={formKey} onSubmit={handleSubmit} className="space-y-5">
            {mode !== UpdatePasswordMode.RESET && (
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Email
                </label>
                <input
                  type="email"
                  name="email"
                  className={`w-full px-3 py-2 border rounded-md focus:outline-none focus:ring-2 focus:ring-blue-400 text-sm ${fieldErrors.email ? 'border-red-400' : 'border-gray-300'
                    }`}
                  placeholder="your@email.com"
                  disabled={isPending || isSubmittingPassword}
                />
                {fieldErrors.email && (
                  <p className="mt-1 text-sm text-red-600">{fieldErrors.email[0]}</p>
                )}
              </div>
            )}

            {mode === UpdatePasswordMode.RESET && (
              <div className="relative">
                <PasswordInput
                  name="oldPassword"
                  label="Current Password"
                  placeholder="Enter current password"
                  error={fieldErrors.oldPassword ? fieldErrors.oldPassword[0] : undefined}
                  disabled={isPending || isSubmittingPassword}
                />
                <KeyIcon className="pointer-events-none absolute left-3 top-[52px] h-[18px] w-[18px] -translate-y-1/2 text-gray-500" />
              </div>
            )}

            <div className="relative">
              <PasswordInput
                name="newPassword"
                label="New Password"
                placeholder="Min 6 chars, 1 number, 1 special character"
                error={fieldErrors.newPassword ? fieldErrors.newPassword[0] : undefined}
                disabled={isPending || isSubmittingPassword}
              />
              <KeyIcon className="pointer-events-none absolute left-3 top-[52px] h-[18px] w-[18px] -translate-y-1/2 text-gray-500" />
            </div>

            <div className="relative">
              <PasswordInput
                name="confirmPassword"
                label="Confirm Password"
                placeholder="Confirm new password"
                error={fieldErrors.confirmPassword ? fieldErrors.confirmPassword[0] : undefined}
                disabled={isPending || isSubmittingPassword}
              />
              <KeyIcon className="pointer-events-none absolute left-3 top-[52px] h-[18px] w-[18px] -translate-y-1/2 text-gray-500" />
            </div>

            <button
              type="submit"
              disabled={isPending || isSubmittingPassword}
              className="w-full mt-6 px-4 py-2 bg-blue-500 text-white rounded-md hover:bg-blue-600 disabled:bg-gray-400 transition-colors text-sm font-medium"
            >
              {isPending ? 'Validating...' : 'Update Password'}
            </button>

            <button
              type="button"
              onClick={() => router.back()}
              disabled={isPending || isSubmittingPassword}
              className="w-full mt-2 px-4 py-2 bg-gray-300 text-gray-700 rounded-md hover:bg-gray-400 disabled:bg-gray-200 transition-colors text-sm font-medium"
            >
              Cancel
            </button>
          </form>
        </div>

        {showConfirmDialog && mode === UpdatePasswordMode.RESET && (
          <ConfirmationDialog
            isOpen={showConfirmDialog}
            title="Confirm Password Update"
            description="After updating your password, you will be logged out. You will need to login again with your new password."
            confirmLabel="Continue"
            cancelLabel="Cancel"
            onConfirm={handleConfirmSubmit}
            onCancel={() => setShowConfirmDialog(false)}
            isLoading={isSubmittingPassword}
          />
        )}
      </div>
    </>
  );
}
