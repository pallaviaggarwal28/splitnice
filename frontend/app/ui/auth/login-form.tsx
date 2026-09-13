
"use client"
import { lusitana } from '@/app/ui/fonts';
import {
  AtSymbolIcon,
  KeyIcon,
  ExclamationCircleIcon,
  CheckCircleIcon,
  EyeIcon,
  EyeSlashIcon,
} from '@heroicons/react/24/outline';
import { ArrowRightIcon } from '@heroicons/react/20/solid';
import Link from 'next/link';

import { useActionState, useState } from 'react';
import { authenticate } from '@/app/lib/actions';
import { useSearchParams } from 'next/navigation';
import { Button } from '../button';

export default function LoginForm() {
  const [showPassword, setShowPassword] = useState(false);
  const searchParams = useSearchParams();
  const callbackUrl = searchParams.get('callbackUrl') || '/dashboard';
  const [errorState, loginAction, isPending] = useActionState(
    authenticate,
    undefined,
  );

  const errorMessage = errorState?.message;
  const errorType = errorState?.type;
  const userEmail = errorState?.email;
  const fieldErrors = errorState?.fieldErrors || {};

  // Flash message carried over from a redirect (e.g. after a password update).
  const notice = searchParams.get('notice');
  const noticeMessage =
    notice === 'password-updated'
      ? 'Your password has been updated. Please log in with your new password.'
      : notice === 'account-reactivated'
        ? 'Your account has been reactivated. Please log in with your new password.'
        : null;

  return (
    <form action={loginAction} className="space-y-3">
      <div className="flex-1 rounded-lg bg-gray-50 px-6 pb-4 pt-8">
        <h1 className={`${lusitana.className} mb-3 text-2xl`}>
          Please log in to continue.
        </h1>
        {noticeMessage && (
          <div className="mt-4 flex gap-3 rounded-lg border border-green-200 bg-green-50 p-4">
            <CheckCircleIcon className="h-5 w-5 flex-shrink-0 text-green-600" />
            <p className="text-sm text-green-800">{noticeMessage}</p>
          </div>
        )}
        <div className="w-full">
          <div>
            <label
              className="mb-3 mt-5 block text-xs font-medium text-gray-900"
              htmlFor="email"
            >
              Email
            </label>
            <div className="relative">
              <input
                className="peer block w-full rounded-md border border-gray-200 py-[9px] pl-10 text-sm outline-2 placeholder:text-gray-500"
                id="email"
                type="email"
                name="email"
                placeholder="Enter your email address"
                required
              />
              <AtSymbolIcon className="pointer-events-none absolute left-3 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-gray-500 peer-focus:text-gray-900" />
            </div>
            {fieldErrors.email && (
              <p className="text-sm text-red-500 mt-1">{fieldErrors.email[0]}</p>
            )}
          </div>
          <div className="mt-4">
            <label
              className="mb-3 mt-5 block text-xs font-medium text-gray-900"
              htmlFor="password"
            >
              Password
            </label>
            <div className="relative">
              <input
                className="peer block w-full rounded-md border border-gray-200 py-[9px] pl-10 pr-10 text-sm outline-2 placeholder:text-gray-500"
                id="password"
                type={showPassword ? 'text' : 'password'}
                name="password"
                placeholder="Enter password"
                required
              />
              <KeyIcon className="pointer-events-none absolute left-3 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-gray-500 peer-focus:text-gray-900" />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-500 hover:text-gray-900"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? (
                  <EyeSlashIcon className="h-[18px] w-[18px]" />
                ) : (
                  <EyeIcon className="h-[18px] w-[18px]" />
                )}
              </button>
            </div>
            {fieldErrors.password && (
              <p className="text-sm text-red-500 mt-1">{fieldErrors.password[0]}</p>
            )}
          </div>
        </div>
        <input type="hidden" name="redirectTo" value={callbackUrl} />
        <Button className="mt-4 w-full" aria-disabled={isPending}>
          Log in <ArrowRightIcon className="ml-auto h-5 w-5 text-gray-50" />
        </Button>

        {/* Validation errors */}
        {errorType === 'validation' && errorMessage && (
          <div className="flex h-8 items-end space-x-1 mt-4">
            <ExclamationCircleIcon className="h-5 w-5 text-red-500" />
            <p className="text-sm text-red-500">{errorMessage}</p>
          </div>
        )}

        {/* Error messages */}
        {errorMessage && errorType === 'deactivated' && (
          <div className="mt-6 p-4 bg-yellow-50 border border-yellow-200 rounded-lg">
            <div className="flex gap-3 mb-4">
              <ExclamationCircleIcon className="h-5 w-5 text-yellow-600 flex-shrink-0" />
              <p className="text-sm text-yellow-800">{errorMessage}</p>
            </div>
            <Link
              href={`/reactivate-profile${userEmail ? `?email=${encodeURIComponent(userEmail)}` : ''}`}
              className="block w-full px-4 py-2 bg-blue-500 text-white rounded-md hover:bg-blue-600 text-sm font-medium text-center"
            >
              Reactivate Account
            </Link>
          </div>
        )}

        {errorMessage && errorType === 'deleted' && (
          <div className="mt-6 p-4 bg-red-50 border border-red-200 rounded-lg">
            <div className="flex gap-3 mb-4">
              <ExclamationCircleIcon className="h-5 w-5 text-red-600 flex-shrink-0" />
              <p className="text-sm text-red-800">{errorMessage}</p>
            </div>
            <Link
              href="/signup"
              className="block w-full px-4 py-2 bg-blue-500 text-white rounded-md hover:bg-blue-600 text-sm font-medium text-center"
            >
              Sign Up
            </Link>
          </div>
        )}

        {errorMessage && errorType === 'error' && (
          <div className="flex h-8 items-end space-x-1 mt-4">
            <ExclamationCircleIcon className="h-5 w-5 text-red-500" />
            <p className="text-sm text-red-500">{errorMessage}</p>
          </div>
        )}
      </div>
    </form>
  );
}
