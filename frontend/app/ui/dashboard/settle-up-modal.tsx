'use client';

import { useEffect, useRef, useState } from 'react';
import { lusitana } from '@/app/ui/fonts';
import { ParticipantSummary } from '@/app/lib/definitions';
import { ArrowPathIcon, XCircleIcon } from '@heroicons/react/24/outline';

interface SettleUpModalProps {
  isOpen: boolean;
  onClose: () => void;
  users: {
    fromUser: ParticipantSummary;
    toUser: ParticipantSummary;
  };
  balanceAmount: number;
  onSuccess: (settledAmount: number) => void;
  onSettleUp: (fromUserId: string, toUserId: string, amount: number) => Promise<{ success: boolean; error?: string; message?: string }>;
}

type SettleUpStatus = 'idle' | 'loading' | 'error' | 'confirming';

// Money is compared to two decimal places, so anything under half a paisa is equal.
const EPSILON = 0.005;

export default function SettleUpModal({
  isOpen,
  onClose,
  users,
  balanceAmount,
  onSuccess,
  onSettleUp,
}: SettleUpModalProps): React.ReactNode {
  // Settling in full is by far the common case, so the outstanding balance is the
  // starting value rather than a placeholder - a placeholder is only a hint and is
  // never submitted, so leaving it untouched read as an empty field.
  const balanceDue = Math.round(Math.abs(balanceAmount) * 100) / 100;
  const [settleAmount, setSettleAmount] = useState<string>(balanceDue.toFixed(2));
  const [status, setStatus] = useState<SettleUpStatus>('idle');
  const [errorMessage, setErrorMessage] = useState<string>('');

  const isSettlingInFull = Math.abs(Number(settleAmount) - balanceDue) < EPSILON;

  // Held in a ref because the parent recreates this on every render, which would
  // otherwise re-bind the listener each time the balances re-render.
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    // Escape is the expected way out of a dialog, but not mid-request: the settlement
    // is already in flight and closing would leave the user unsure whether it applied.
    if (!isOpen || status === 'loading') return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        closeRef.current();
      }
    };

    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [isOpen, status]);

  if (!isOpen) return null;

  const handleAmountChange = (value: string) => {
    // Allow empty value for UX (user can clear input), but only numeric decimals if provided
    if (value === '' || /^\d*\.?\d{0,2}$/.test(value)) {
      setSettleAmount(value);
      setErrorMessage('');
    }
  };

  const validateInput = (): boolean => {
    const amount = Number(settleAmount);

    if (settleAmount.trim() === '' || Number.isNaN(amount)) {
      setErrorMessage('Please enter a valid amount');
      return false;
    }

    if (amount <= 0) {
      setErrorMessage('Amount must be greater than 0');
      return false;
    }

    if (amount - balanceDue > EPSILON) {
      setErrorMessage(`Amount cannot exceed the outstanding balance of ${balanceDue.toFixed(2)}`);
      return false;
    }

    setErrorMessage('');
    return true;
  };

  const handleAmountSubmit = () => {
    if (!validateInput()) return;
    setStatus('confirming');
  };

  const handleConfirmSettle = async () => {
    if (status === 'loading') return;

    setStatus('loading');

    try {
      const amount = Number(settleAmount);
      const result = await onSettleUp(users.fromUser.id, users.toUser.id, amount);

      if (!result.success) {
        setStatus('error');
        setErrorMessage(result.error || 'Settlement failed. Please try again.');
        return;
      }

      // Confirmation is a toast owned by the root layout. Showing it here instead
      // would be unreliable: settling the last balance empties the balance sheet, and
      // the re-render that follows takes this modal with it.
      onSuccess(amount);
    } catch {
      // onSettleUp resolves with an error for anything the backend reported, so
      // reaching here means the action itself failed - the amount is unchanged.
      setStatus('error');
      setErrorMessage('Settlement could not be completed. Please try again.');
    }
  };

  const handleBackToAmountInput = () => {
    setStatus('idle');
    setErrorMessage('');
  };

  const settledAmountLabel = Number(settleAmount).toFixed(2);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Settle up"
        aria-busy={status === 'loading'}
        className="w-full max-w-md rounded-lg bg-white p-6 shadow-lg"
      >
        {/* Amount Input State */}
        {status === 'idle' && (
          <>
            <h2 className={`${lusitana.className} mb-2 text-xl font-semibold text-gray-900`}>
              Settle Up
            </h2>
            <p className="mb-6 text-sm text-gray-600">
              Enter the amount to settle between {users.fromUser.name} and {users.toUser.name}
            </p>

            {/* Amount Input */}
            <div className="mb-6">
              <div className="mb-2 flex items-baseline justify-between">
                <label htmlFor="settle-amount" className="block text-sm font-medium text-gray-700">
                  Amount to Settle
                </label>
                <span className="text-xs text-gray-500">Outstanding: {balanceDue.toFixed(2)}</span>
              </div>
              <input
                id="settle-amount"
                type="text"
                inputMode="decimal"
                value={settleAmount}
                onChange={(e) => handleAmountChange(e.target.value)}
                autoFocus
                aria-invalid={!!errorMessage}
                aria-describedby={errorMessage ? 'settle-amount-error' : undefined}
                className={`w-full rounded-lg border py-2 px-3 text-gray-900 focus:outline-none focus:ring-1 ${
                  errorMessage
                    ? 'border-red-500 focus:border-red-500 focus:ring-red-500'
                    : 'border-gray-300 focus:border-blue-500 focus:ring-blue-500'
                }`}
              />
              {!isSettlingInFull && (
                <button
                  type="button"
                  onClick={() => handleAmountChange(balanceDue.toFixed(2))}
                  className="mt-2 text-sm font-medium text-blue-600 hover:text-blue-700"
                >
                  Settle full amount
                </button>
              )}
              {errorMessage && (
                <p id="settle-amount-error" role="alert" className="mt-2 text-sm text-red-600">
                  {errorMessage}
                </p>
              )}
            </div>

            {/* Actions */}
            <div className="flex gap-3">
              <button
                onClick={onClose}
                className="flex-1 rounded-lg border border-gray-300 py-2 px-4 text-sm font-medium text-gray-700 hover:bg-gray-50 transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={handleAmountSubmit}
                className="flex-1 rounded-lg bg-blue-600 py-2 px-4 text-sm font-medium text-white hover:bg-blue-700 transition-colors"
              >
                Continue
              </button>
            </div>
          </>
        )}

        {/* Confirmation State */}
        {status === 'confirming' && (
          <>
            <h2 className={`${lusitana.className} mb-4 text-xl font-semibold text-gray-900`}>
              Confirm Settlement
            </h2>

            <div className="mb-6 rounded-lg bg-blue-50 p-4">
              <p className="text-center text-sm text-gray-700">
                Are you sure <span className="font-semibold">{users.fromUser.name}</span> has paid{' '}
                <span className="font-semibold text-blue-600">{settledAmountLabel}</span> to{' '}
                <span className="font-semibold">{users.toUser.name}</span>?
              </p>
              {!isSettlingInFull && (
                <p className="mt-2 text-center text-xs text-gray-600">
                  {(balanceDue - Number(settleAmount)).toFixed(2)} will remain outstanding.
                </p>
              )}
            </div>

            {/* Actions */}
            <div className="flex gap-3">
              <button
                onClick={handleBackToAmountInput}
                className="flex-1 rounded-lg border border-gray-300 py-2 px-4 text-sm font-medium text-gray-700 hover:bg-gray-50 transition-colors"
              >
                Back
              </button>
              <button
                onClick={handleConfirmSettle}
                className="flex-1 flex items-center justify-center gap-2 rounded-lg bg-green-600 py-2 px-4 text-sm font-medium text-white hover:bg-green-700 transition-colors"
              >
                <ArrowPathIcon className="h-4 w-4" />
                Confirm
              </button>
            </div>
          </>
        )}

        {/* Loading State */}
        {status === 'loading' && (
          <>
            <div className="flex justify-center mb-4">
              <ArrowPathIcon className="h-8 w-8 animate-spin text-blue-600" />
            </div>
            <p className="text-center text-sm text-gray-600">
              Settling balance...
            </p>
          </>
        )}

        {/* Error State */}
        {status === 'error' && (
          <>
            <div className="mb-6 flex justify-center">
              <XCircleIcon className="h-12 w-12 text-red-600" />
            </div>
            <h2 className={`${lusitana.className} mb-2 text-center text-xl font-semibold text-gray-900`}>
              Settlement Failed
            </h2>
            <p role="alert" className="mb-6 text-center text-sm text-red-600">
              {errorMessage}
            </p>
            <div className="flex gap-3">
              <button
                onClick={onClose}
                className="flex-1 rounded-lg border border-gray-300 py-2 px-4 text-sm font-medium text-gray-700 hover:bg-gray-50 transition-colors"
              >
                Close
              </button>
              <button
                onClick={handleBackToAmountInput}
                className="flex-1 rounded-lg bg-blue-600 py-2 px-4 text-sm font-medium text-white hover:bg-blue-700 transition-colors"
              >
                Try Again
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
