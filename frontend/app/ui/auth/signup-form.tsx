
"use client"
import { lusitana } from '@/app/ui/fonts';
import {
  AtSymbolIcon,
  KeyIcon,
  UserCircleIcon,
  ExclamationCircleIcon,
} from '@heroicons/react/24/outline';
import { ArrowRightIcon } from '@heroicons/react/20/solid';
import { Button } from '../button';
import { PasswordInput } from './password-input';
import Link from 'next/link';

import { useActionState, useEffect } from 'react';
import { signup } from '@/app/lib/actions/auth-actions';
import { safeCallbackUrl } from '@/app/lib/navigation-utils';
import { useSearchParams } from 'next/navigation';
import { useActionNotification } from '@/app/ui/notifications/action-notification';

export default function SignupForm() {
  const searchParams = useSearchParams();
  const callbackUrl = safeCallbackUrl(searchParams.get('callbackUrl'));
  const { notifyAndRedirect } = useActionNotification();

  const [signupState, signupAction, isPending] = useActionState(signup, undefined)

  const errorMessage = signupState?.message;
  const fieldErrors = signupState?.fieldErrors || {};

  // Handle successWithLoginError to trigger redirect
  useEffect(() => {
    if (signupState?.type === 'successWithLoginError' && signupState?.notification) {
      notifyAndRedirect(signupState.notification, '/login', 'Redirecting to login...');
    }
  }, [signupState?.type, signupState?.notification, notifyAndRedirect]);

  return (
    <>
      <form action={signupAction} className="space-y-3">
        <div className="flex-1 rounded-lg bg-gray-50 px-6 pb-4 pt-8">
          <h1 className={`${lusitana.className} mb-3 text-2xl`}>
            Please signup to continue.
          </h1>
          <div className="w-full">
            <div>
              <label
                className="mb-3 mt-5 block text-xs font-medium text-gray-900"
                htmlFor="name"
              >
                Name
              </label>
              <div className="relative">
                <input
                  className="peer block w-full rounded-md border border-gray-200 py-[9px] pl-10 text-sm outline-2 placeholder:text-gray-500"
                  id="name"
                  type="text"
                  name="name"
                  placeholder="Enter your name"
                  required
                />
                <UserCircleIcon className="pointer-events-none absolute left-3 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-gray-500 peer-focus:text-gray-900" />
              </div>
              {fieldErrors.name && (
                <p className="text-sm text-red-500 mt-1">{fieldErrors.name[0]}</p>
              )}
            </div>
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
            <div className="mt-4 relative">
              <PasswordInput
                name="password"
                placeholder="Enter password"
                label="Password"
                error={fieldErrors.password ? fieldErrors.password[0] : undefined}
                disabled={isPending}
              />
              <KeyIcon className="pointer-events-none absolute left-3 top-[52px] h-[18px] w-[18px] -translate-y-1/2 text-gray-500" />
            </div>
          </div>
          <input type="hidden" name="redirectTo" value={callbackUrl} />
          <Button className="mt-6 w-full" aria-disabled={isPending}>
            Sign up <ArrowRightIcon className="ml-auto h-5 w-5 text-gray-50" />
          </Button>
          {errorMessage && (
            <div className="flex items-center space-x-1 mt-4">
              <ExclamationCircleIcon className="h-5 w-5 text-red-500" />
              <p className="text-sm text-red-500">{errorMessage}</p>
            </div>
          )}
          <p className="mt-4 text-center text-sm text-gray-600">
            Already have an account?{' '}
            <Link href="/login" className="font-medium text-blue-500 hover:text-blue-400">
              Log in
            </Link>
          </p>
        </div>
      </form>
    </>
  );
}
