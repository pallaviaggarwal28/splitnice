'use client';

import { useActionNotification } from './action-notification';

/**
 * Blocking spinner shown while a hard redirect is pending.
 *
 * Rendered from the root layout, next to <Toast />, so it survives the page
 * underneath it re-rendering or erroring out. Sits below the toast in z-order
 * (z-40 against z-50) so the message stays readable through the backdrop.
 */
export function RedirectOverlay() {
  const { redirectMessage } = useActionNotification();

  if (!redirectMessage) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/40 backdrop-blur-sm"
    >
      <div className="rounded-lg bg-white p-8 text-center">
        <div className="mb-4 flex justify-center">
          <div className="h-12 w-12 animate-spin rounded-full border-4 border-blue-200 border-t-blue-600"></div>
        </div>
        <p className="font-medium text-gray-600">{redirectMessage}</p>
      </div>
    </div>
  );
}
