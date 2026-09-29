import { ReactNode } from 'react';
import { ExclamationTriangleIcon } from '@heroicons/react/24/outline';

interface ConfirmationDialogProps {
  isOpen: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
  isLoading?: boolean;
  isDangerous?: boolean;
  /**
   * Why the confirmed action was refused. Replaces the confirm button, since
   * repeating the action would fail identically until the blocker is resolved.
   */
  error?: string;
  /** Optional way out of the blocker, e.g. a link to the page where it can be fixed. */
  errorAction?: ReactNode;
  /**
   * A consequence the user should weigh before confirming, shown above the buttons.
   *
   * Distinct from `error`: an error means the action was refused and leaves the
   * confirm button hidden, whereas a notice means it will succeed and the user should
   * know what it will do.
   */
  notice?: ReactNode;
}

export function ConfirmationDialog({
  isOpen,
  title,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  onConfirm,
  onCancel,
  isLoading = false,
  isDangerous = false,
  error,
  errorAction,
  notice,
}: ConfirmationDialogProps) {
  if (!isOpen) return null;

  const confirmButtonColor = isDangerous ? 'bg-red-500 hover:bg-red-600' : 'bg-blue-500 hover:bg-blue-600';

  return (
    <div className="fixed inset-0 bg-black/40 backdrop-blur-sm flex items-center justify-center z-50">
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirmation-dialog-title"
        aria-describedby="confirmation-dialog-description"
        className={`bg-white rounded-lg shadow-lg p-6 mx-4 ${
          notice && !error ? 'max-w-md' : 'max-w-sm'
        }`}
      >
        <h3 id="confirmation-dialog-title" className="text-lg font-semibold text-gray-900 mb-3">{title}</h3>
        <p id="confirmation-dialog-description" className="text-sm text-gray-600 mb-6">{description}</p>

        {/* Suppressed once the action has been refused: the consequence of a deletion
            that cannot happen is not what the user needs to read. Rendered bare so a
            notice that decides it has nothing to say leaves no spacing behind. */}
        {!error ? notice : null}

        {error ? (
          <div role="alert" className="mb-6 rounded-md border border-red-200 bg-red-50 p-3">
            <div className="flex gap-2">
              <ExclamationTriangleIcon className="h-5 w-5 flex-shrink-0 text-red-600" />
              <p className="text-sm text-red-700">{error}</p>
            </div>
            {errorAction ? <div className="mt-3">{errorAction}</div> : null}
          </div>
        ) : null}

        <div className="flex gap-3">
          {!error && (
            <button
              onClick={onConfirm}
              disabled={isLoading}
              className={`flex-1 px-4 py-2 ${confirmButtonColor} text-white rounded-md disabled:bg-gray-400 transition-colors text-sm font-medium`}
            >
              {isLoading ? 'Processing...' : confirmLabel}
            </button>
          )}
          <button
            onClick={onCancel}
            disabled={isLoading}
            autoFocus
            className="flex-1 px-4 py-2 bg-gray-200 text-gray-700 rounded-md hover:bg-gray-300 disabled:bg-gray-100 transition-colors text-sm font-medium"
          >
            {error ? 'Close' : cancelLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
