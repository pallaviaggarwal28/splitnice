'use client';

import { ExclamationCircleIcon } from '@heroicons/react/24/outline';

export type FormErrorType = 'validation' | 'rejected' | 'fatal';

interface FormErrorBannerProps {
  error?: string;
  errorType?: FormErrorType;
  /**
   * What happened to what the user had typed. Only shown for a fatal failure, which is
   * the only case where the form is re-rendered from scratch.
   */
  fatalNotice?: string;
}

/**
 * The one banner every form uses to report a failed submit.
 *
 * Shared by expenses and groups: both actions classify failures the same way, and a
 * per-domain copy would let the colour coding drift between pages that sit one click
 * apart.
 */
export default function FormErrorBanner({ error, errorType, fatalNotice }: FormErrorBannerProps) {
  if (!error) {
    return null;
  }

  // Amber for anything the user can still act on - their own input, or a rejection the
  // backend explained. Red is reserved for a failure that cost them their input.
  const isFatal = errorType === 'fatal';

  return (
    <div className={`rounded-lg border p-4 ${
      isFatal ? 'border-red-300 bg-red-50' : 'border-yellow-300 bg-yellow-50'
    }`}>
      <div className="flex gap-3">
        <ExclamationCircleIcon className={`h-5 w-5 flex-shrink-0 ${
          isFatal ? 'text-red-600' : 'text-yellow-600'
        }`} />
        <div className="flex-1">
          <h3 className={`text-sm font-medium ${
            isFatal ? 'text-red-800' : 'text-yellow-800'
          }`}>
            {error}
          </h3>

          {isFatal && fatalNotice ? (
            <p className="mt-2 text-xs text-red-600">{fatalNotice}</p>
          ) : null}
        </div>
      </div>
    </div>
  );
}
