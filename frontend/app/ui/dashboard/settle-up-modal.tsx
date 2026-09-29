'use client';

import { useEffect, useRef, useState } from 'react';
import { lusitana } from '@/app/ui/fonts';
import { Currency, Money, ParticipantSummary } from '@/app/lib/definitions';
import {
  absMoney,
  compareMoney,
  currencyFractionDigits,
  formatMoney,
  subtractMoney,
  toAmountInputValue,
  toMinorUnits,
} from '@/app/lib/money-utils';
import { ArrowPathIcon, XCircleIcon } from '@heroicons/react/24/outline';

interface SettleUpModalProps {
  isOpen: boolean;
  onClose: () => void;
  users: {
    fromUser: ParticipantSummary;
    toUser: ParticipantSummary;
  };
  balanceAmount: Money;
  // A settlement clears a debt in the currency that debt is held in; there is no
  // conversion, so the currency is fixed by the balance being settled and is not
  // something the user chooses here.
  currency: Currency;
  onSuccess: (settledAmount: Money, currency: Currency) => void;
  onSettleUp: (fromUserId: string, toUserId: string, amount: Money, currency: Currency) => Promise<{ success: boolean; error?: string; message?: string }>;
}

type SettleUpStatus = 'idle' | 'loading' | 'error' | 'confirming';

export default function SettleUpModal({
  isOpen,
  onClose,
  users,
  balanceAmount,
  currency,
  onSuccess,
  onSettleUp,
}: SettleUpModalProps): React.ReactNode {
  // The direction is already decided by the caller, so only the magnitude is offered.
  const balanceDue = absMoney(balanceAmount, currency);
  const fractionDigits = currencyFractionDigits(currency);

  // Settling in full is by far the common case, so the outstanding balance is the
  // starting value rather than a placeholder - a placeholder is only a hint and is
  // never submitted, so leaving it untouched read as an empty field.
  const [settleAmount, setSettleAmount] = useState<string>(
    toAmountInputValue(balanceDue, currency),
  );
  const [status, setStatus] = useState<SettleUpStatus>('idle');
  const [errorMessage, setErrorMessage] = useState<string>('');

  // Both sides are exact, so "in full" is an equality rather than a tolerance.
  const isSettlingInFull = compareMoney(settleAmount, balanceDue, currency) === 0;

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

  // A currency with no minor unit cannot take a decimal point at all: half a yen is
  // not an amount anyone can pay, so the input refuses to accept one.
  const amountPattern = fractionDigits === 0
    ? /^\d*$/
    : new RegExp(`^\\d*\\.?\\d{0,${fractionDigits}}$`);

  const handleAmountChange = (value: string) => {
    // Allow empty value for UX (user can clear input), but only numeric decimals if provided
    if (value === '' || amountPattern.test(value)) {
      setSettleAmount(value);
      setErrorMessage('');
    }
  };

  const validateInput = (): boolean => {
    const amountInMinorUnits = toMinorUnits(settleAmount, currency);

    if (settleAmount.trim() === '' || Number.isNaN(amountInMinorUnits)) {
      setErrorMessage('Please enter a valid amount');
      return false;
    }

    if (amountInMinorUnits <= 0) {
      setErrorMessage('Amount must be greater than 0');
      return false;
    }

    if (compareMoney(settleAmount, balanceDue, currency) > 0) {
      setErrorMessage(
        `Amount cannot exceed the outstanding balance of ${formatMoney(balanceDue, currency)}`,
      );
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
      // Normalised before it leaves the browser, so the backend is never asked to
      // settle an amount at a precision the currency cannot be paid in.
      const amount = toAmountInputValue(settleAmount, currency);
      const result = await onSettleUp(users.fromUser.id, users.toUser.id, amount, currency);

      if (!result.success) {
        setStatus('error');
        setErrorMessage(result.error || 'Settlement failed. Please try again.');
        return;
      }

      // Confirmation is a toast owned by the root layout. Showing it here instead
      // would be unreliable: settling the last balance empties the balance sheet, and
      // the re-render that follows takes this modal with it.
      onSuccess(amount, currency);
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

  const settledAmountLabel = formatMoney(settleAmount, currency);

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
                <span className="text-xs text-gray-500">
                  Outstanding: {formatMoney(balanceDue, currency)}
                </span>
              </div>
              {/* The code sits against the field so the amount being typed is never
                  ambiguous about its currency. It is fixed, not editable: a
                  settlement clears a debt in the currency that debt is held in. */}
              <div className="relative">
                <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-sm font-medium text-gray-500">
                  {currency}
                </span>
                <input
                  id="settle-amount"
                  type="text"
                  inputMode="decimal"
                  value={settleAmount}
                  onChange={(e) => handleAmountChange(e.target.value)}
                  autoFocus
                  aria-invalid={!!errorMessage}
                  aria-describedby={errorMessage ? 'settle-amount-error' : undefined}
                  className={`w-full rounded-lg border py-2 pl-14 pr-3 text-gray-900 focus:outline-none focus:ring-1 ${
                    errorMessage
                      ? 'border-red-500 focus:border-red-500 focus:ring-red-500'
                      : 'border-gray-300 focus:border-blue-500 focus:ring-blue-500'
                  }`}
                />
              </div>
              {!isSettlingInFull && (
                <button
                  type="button"
                  onClick={() => handleAmountChange(toAmountInputValue(balanceDue, currency))}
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
                  {formatMoney(subtractMoney(balanceDue, settleAmount, currency), currency)} will
                  remain outstanding.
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
