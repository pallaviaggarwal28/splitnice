import Link from 'next/link';
import { ExclamationCircleIcon } from '@heroicons/react/24/outline';
import { LoginErrorType } from '@/app/lib/errors';

interface ErrorDisplayProps {
  errorMessage?: string;
  errorType?: LoginErrorType;
}

export function LoginErrorDisplay({
  errorMessage,
  errorType,
}: ErrorDisplayProps) {
  return (
    <>
      {/* Deactivated account - show yellow banner with reactivate link */}
      {errorMessage && errorType === 'deactivated' && (
        <div className="mt-6 p-4 bg-yellow-50 border border-yellow-200 rounded-lg">
          <div className="flex gap-3 mb-4">
            <ExclamationCircleIcon className="h-5 w-5 text-yellow-600 flex-shrink-0" />
            <p className="text-sm text-yellow-800">{errorMessage}</p>
          </div>
          <Link
            href="/reactivate-profile"
            className="block w-full px-4 py-2 bg-blue-500 text-white rounded-md hover:bg-blue-600 text-sm font-medium text-center"
          >
            Reactivate Account
          </Link>
        </div>
      )}

      {/* Account gone - show red banner with signup link */}
      {errorMessage && errorType === 'userNotFound' && (
        <div className="mt-6 p-4 bg-red-50 border border-red-200 rounded-lg">
          <div className="flex gap-3 mb-4">
            <ExclamationCircleIcon className="h-5 w-5 text-red-600 flex-shrink-0" />
            <p className="text-sm text-red-800">User not found</p>
          </div>
          <Link
            href="/signup"
            className="block w-full px-4 py-2 bg-blue-500 text-white rounded-md hover:bg-blue-600 text-sm font-medium text-center"
          >
            Sign Up
          </Link>
        </div>
      )}

      {/* Generic error (validation or login failure) */}
      {errorMessage && (errorType === 'error' || errorType === 'validation') && (
        <div className="flex h-8 items-end space-x-1 mt-4">
          <ExclamationCircleIcon className="h-5 w-5 text-red-500" />
          <p className="text-sm text-red-500">{errorMessage}</p>
        </div>
      )}
    </>
  );
}
