'use client';

import { useActionState, useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { updatePasswordWithValidation, submitUpdatePassword } from '@/app/lib/actions';
import { UpdatePasswordMode } from '@/app/lib/definitions';
import { ExclamationCircleIcon, EyeIcon, EyeSlashIcon } from '@heroicons/react/24/outline';

interface UpdatePasswordFormProps {
  mode: UpdatePasswordMode;
  userEmail?: string;
}

export default function UpdatePasswordForm({ mode, userEmail: propEmail }: UpdatePasswordFormProps) {
  const router = useRouter();
  const [email, setEmail] = useState(propEmail || '');
  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showLogoutWarning, setShowLogoutWarning] = useState(false);
  const [isSubmittingPassword, setIsSubmittingPassword] = useState(false);
  const [submitError, setSubmitError] = useState('');
  
  // Show password toggles
  const [showOldPassword, setShowOldPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const [validationState, validationAction, isPending] = useActionState(
    (prevState: any, formData: FormData) => 
      updatePasswordWithValidation(mode, prevState, formData),
    null
  );

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    setSubmitError('');
    validationAction(formData);
  };

  useEffect(() => {
    // Depends on the state object, not on `showWarning` itself: after a failed attempt
    // the flag stays `true`, so keying on the boolean would never re-fire and the
    // confirmation dialog could not be reopened for a retry.
    if (validationState?.showWarning) {
      setShowLogoutWarning(true);
    }
  }, [validationState]);

  const handleConfirmSubmit = async () => {
    setIsSubmittingPassword(true);
    setSubmitError('');

    const result = await submitUpdatePassword(
      mode,
      email || propEmail || '',
      newPassword,
      mode === UpdatePasswordMode.RESET ? oldPassword : undefined
    );

    if (result.success) {
      // Post-redirect flash: navigate immediately and let the login page report the
      // outcome, so the message is shown exactly once and in the place that matters.
      // The server action has already signed the user out.
      router.push('/login?notice=password-updated');
      return;
    }

    if (result.type === 'deleted') {
      // The grace period lapsed, so there is no account left to update.
      router.push('/signup?notice=user-not-found');
      return;
    }

    // Surface the failure instead of leaving the dialog stuck on "Updating...".
    setIsSubmittingPassword(false);
    setShowLogoutWarning(false);
    setSubmitError(result.error || 'Failed to update password. Please try again.');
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
    <div className="w-full max-w-md mx-auto">
      <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-8">
        <h1 className="text-2xl font-semibold text-gray-900 mb-2">
          {getPageTitle()}
        </h1>
        <p className="text-sm text-gray-600 mb-6">
          {getPageDescription()}
        </p>

        {submitError && (
          <div className="mb-6 p-4 bg-red-50 border border-red-200 rounded-lg text-red-700 text-sm flex gap-3">
            <ExclamationCircleIcon className="h-5 w-5 flex-shrink-0" />
            <span>{submitError}</span>
          </div>
        )}

        {errorMessage && !validationState?.showWarning && (
          <div className="mb-6 p-4 bg-red-50 border border-red-200 rounded-lg text-red-700 text-sm flex gap-3">
            <ExclamationCircleIcon className="h-5 w-5 flex-shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-5">
          {mode !== UpdatePasswordMode.RESET && (
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Email
              </label>
              <input
                type="email"
                name="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className={`w-full px-3 py-2 border rounded-md focus:outline-none focus:ring-2 focus:ring-blue-400 text-sm ${
                  fieldErrors.email ? 'border-red-400' : 'border-gray-300'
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
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Current Password
              </label>
              <div className="relative">
                <input
                  type={showOldPassword ? 'text' : 'password'}
                  name="oldPassword"
                  value={oldPassword}
                  onChange={(e) => setOldPassword(e.target.value)}
                  className={`w-full px-3 py-2 pr-10 border rounded-md focus:outline-none focus:ring-2 focus:ring-blue-400 text-sm ${
                    fieldErrors.oldPassword ? 'border-red-400' : 'border-gray-300'
                  }`}
                  placeholder="Enter current password"
                  disabled={isPending || isSubmittingPassword}
                />
                <button
                  type="button"
                  onClick={() => setShowOldPassword(!showOldPassword)}
                  disabled={isPending || isSubmittingPassword}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-500 hover:text-gray-700 disabled:text-gray-300"
                  aria-label={showOldPassword ? 'Hide password' : 'Show password'}
                >
                  {showOldPassword ? (
                    <EyeSlashIcon className="h-5 w-5" />
                  ) : (
                    <EyeIcon className="h-5 w-5" />
                  )}
                </button>
              </div>
              {fieldErrors.oldPassword && (
                <p className="mt-1 text-sm text-red-600">{fieldErrors.oldPassword[0]}</p>
              )}
            </div>
          )}

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              New Password
            </label>
            <div className="relative">
              <input
                type={showNewPassword ? 'text' : 'password'}
                name="newPassword"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className={`w-full px-3 py-2 pr-10 border rounded-md focus:outline-none focus:ring-2 focus:ring-blue-400 text-sm ${
                  fieldErrors.newPassword ? 'border-red-400' : 'border-gray-300'
                }`}
                placeholder="Min 6 chars, 1 number, 1 special character"
                disabled={isPending || isSubmittingPassword}
              />
              <button
                type="button"
                onClick={() => setShowNewPassword(!showNewPassword)}
                disabled={isPending || isSubmittingPassword}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-500 hover:text-gray-700 disabled:text-gray-300"
                aria-label={showNewPassword ? 'Hide password' : 'Show password'}
              >
                {showNewPassword ? (
                  <EyeSlashIcon className="h-5 w-5" />
                ) : (
                  <EyeIcon className="h-5 w-5" />
                )}
              </button>
            </div>
            {fieldErrors.newPassword && (
              <p className="mt-1 text-sm text-red-600">{fieldErrors.newPassword[0]}</p>
            )}
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Confirm Password
            </label>
            <div className="relative">
              <input
                type={showConfirmPassword ? 'text' : 'password'}
                name="confirmPassword"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className={`w-full px-3 py-2 pr-10 border rounded-md focus:outline-none focus:ring-2 focus:ring-blue-400 text-sm ${
                  fieldErrors.confirmPassword ? 'border-red-400' : 'border-gray-300'
                }`}
                placeholder="Confirm new password"
                disabled={isPending || isSubmittingPassword}
              />
              <button
                type="button"
                onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                disabled={isPending || isSubmittingPassword}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-500 hover:text-gray-700 disabled:text-gray-300"
                aria-label={showConfirmPassword ? 'Hide password' : 'Show password'}
              >
                {showConfirmPassword ? (
                  <EyeSlashIcon className="h-5 w-5" />
                ) : (
                  <EyeIcon className="h-5 w-5" />
                )}
              </button>
            </div>
            {fieldErrors.confirmPassword && (
              <p className="mt-1 text-sm text-red-600">{fieldErrors.confirmPassword[0]}</p>
            )}
          </div>

          <button
            type="submit"
            disabled={isPending || isSubmittingPassword}
            className="w-full mt-6 px-4 py-2 bg-blue-500 text-white rounded-md hover:bg-blue-600 disabled:bg-gray-400 transition-colors text-sm font-medium"
          >
            {isPending ? 'Validating...' : 'Update Password'}
          </button>
        </form>
      </div>

      {showLogoutWarning && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
          <div className="bg-white rounded-lg shadow-lg p-6 max-w-sm mx-4">
            <h3 className="text-lg font-semibold text-gray-900 mb-3">
              Confirm Password Update
            </h3>
            <p className="text-sm text-gray-600 mb-4">
              After updating your password, you will be logged out of the system. You will need to login again with your new password.
            </p>
            <div className="bg-blue-50 border border-blue-200 rounded-md p-3 mb-6">
              <p className="text-sm text-blue-700">
                ✓ You will be automatically redirected to the login page
              </p>
            </div>
            <div className="flex gap-3">
              <button
                onClick={handleConfirmSubmit}
                disabled={isSubmittingPassword}
                className="flex-1 px-4 py-2 bg-blue-500 text-white rounded-md hover:bg-blue-600 disabled:bg-gray-400 transition-colors text-sm font-medium"
              >
                {isSubmittingPassword ? 'Updating...' : 'Continue'}
              </button>
              <button
                onClick={() => setShowLogoutWarning(false)}
                disabled={isSubmittingPassword}
                className="flex-1 px-4 py-2 bg-gray-200 text-gray-700 rounded-md hover:bg-gray-300 disabled:bg-gray-100 transition-colors text-sm font-medium"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
