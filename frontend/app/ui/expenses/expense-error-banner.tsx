'use client';

import { ExclamationCircleIcon } from '@heroicons/react/24/outline';
import { ExpenseFormState } from '@/app/lib/definitions';

interface ExpenseErrorBannerProps {
  formState: ExpenseFormState;
  isEditing: boolean;
}

export default function ExpenseErrorBanner({ formState, isEditing }: ExpenseErrorBannerProps) {
  if (!formState.error) {
    return null;
  }

  // Amber for anything the user can still act on - their own input, or a rejection the
  // backend explained. Red is reserved for a failure that cost them their input.
  const isFatal = formState.errorType === 'fatal';
  const splitErrors = formState.amountOwnedPerParticipant;

  return (
    <div className={`rounded-lg border p-4 ${
      isFatal ? 'border-red-300 bg-red-50' : 'border-yellow-300 bg-yellow-50'
    }`}>
      <div className="flex gap-3">
        <ExclamationCircleIcon className={`h-5 w-5 flex-shrink-0 ${
          isFatal ? 'text-red-600' : 'text-yellow-600'
        }`} />
        <div className="flex-1">
          <h3 className={`mb-2 text-sm font-medium ${
            isFatal ? 'text-red-800' : 'text-yellow-800'
          }`}>
            {formState.error}
          </h3>

          {Array.isArray(splitErrors) && (
            <ul className={`list-inside list-disc space-y-1 text-sm ${
              isFatal ? 'text-red-700' : 'text-yellow-700'
            }`}>
              {splitErrors.map((error, index) => (
                <li key={index}>{error}</li>
              ))}
            </ul>
          )}

          {isFatal && (
            <p className="mt-2 text-xs text-red-600">
              {isEditing
                ? 'The form has been reset to the original values. Please try again.'
                : 'The form has been cleared. Please try again.'}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
