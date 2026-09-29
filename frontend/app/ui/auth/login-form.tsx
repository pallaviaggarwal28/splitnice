"use client"
import { lusitana } from '@/app/ui/fonts';
import {
  AtSymbolIcon,
  KeyIcon,
} from '@heroicons/react/24/outline';
import { ArrowRightIcon } from '@heroicons/react/20/solid';
import Link from 'next/link';

import { useActionState } from 'react';
import { authenticate } from '@/app/lib/actions/auth-actions';
import { safeCallbackUrl } from '@/app/lib/navigation-utils';
import { useSearchParams } from 'next/navigation';
import { Button } from '../button';
import { PasswordInput } from './password-input';
import { LoginErrorDisplay } from './login-error-display';

export default function LoginForm() {
  const searchParams = useSearchParams();
  const callbackUrl = safeCallbackUrl(searchParams.get('callbackUrl'));
  
  const [errorState, loginAction, isPending] = useActionState(
    authenticate,
    undefined,
  );

  const errorMessage = errorState?.message;
  const errorType = errorState?.type;
  const fieldErrors = errorState?.fieldErrors || {};

  return (
    <div>
      <form action={loginAction} className="space-y-3">
        <div className="flex-1 rounded-lg bg-gray-50 px-6 pb-4 pt-8">
          <h1 className={`${lusitana.className} mb-3 text-2xl`}>
            Please log in to continue.
          </h1>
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
              <div className="relative">
                <PasswordInput
                  name="password"
                  placeholder="Enter password"
                  label="Password"
                  error={fieldErrors.password ? fieldErrors.password[0] : undefined}
                  disabled={isPending}
                />
                <KeyIcon className="pointer-events-none absolute left-3 top-[52px] h-[18px] w-[18px] -translate-y-1/2 text-gray-500" />
              </div>
              <Link href="/forgot-password" className="text-xs text-blue-500 hover:text-blue-400 mt-2 inline-block">
                Forgot password?
              </Link>
            </div>
          </div>
          <input type="hidden" name="redirectTo" value={callbackUrl} />
          <Button className="mt-4 w-full" aria-disabled={isPending}>
            Log in <ArrowRightIcon className="ml-auto h-5 w-5 text-gray-50" />
          </Button>

          {/* Suppressed when LoginErrorDisplay is already rendering a signup link */}
          {errorType !== 'userNotFound' && (
            <p className="mt-6 text-center text-sm text-gray-600">
              Don&apos;t have an account?{' '}
              <Link href="/signup" className="font-medium text-blue-500 hover:text-blue-400">
                Create one
              </Link>
            </p>
          )}
        </div>
      </form>

      {/* Error display below form */}
      <LoginErrorDisplay
        errorMessage={errorMessage}
        errorType={errorType}
      />
    </div>
  );
}
