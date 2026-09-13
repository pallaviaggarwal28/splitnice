'use client';

import { useState } from 'react';
import { lusitana } from '@/app/ui/fonts';
import { ParticipantSummary } from '@/app/lib/definitions';
import { ArrowPathIcon, CheckCircleIcon, XCircleIcon } from '@heroicons/react/24/outline';

interface SettleUpModalProps {
  isOpen: boolean;
  onClose: () => void;
  users: {
    fromUser: ParticipantSummary;
    toUser: ParticipantSummary;
  };
  balanceAmount: number;
  onSuccess: () => void;
  onSettleUp: (fromUserId: string, toUserId: string, amount: number) => Promise<{ success: boolean; error?: string; message?: string }>;
}

type SettleUpStatus = 'idle' | 'loading' | 'success' | 'error' | 'confirming';

export default function SettleUpModal({
  isOpen,
  onClose,
  users,
  balanceAmount,
  onSuccess,
  onSettleUp,
}: SettleUpModalProps): React.ReactNode {
  const [settleAmount, setSettleAmount] = useState<string>('');
  const [status, setStatus] = useState<SettleUpStatus>('idle');
  const [errorMessage, setErrorMessage] = useState<string>('');

  if (!isOpen) return null;

  const handleAmountChange = (value: string) => {
    // Allow empty value for UX (user can clear input), but only numeric decimals if provided
    if (value === '' || /^\d*\.?\d{0,2}$/.test(value)) {
      setSettleAmount(value);
    }
  };

  const validateInput = (): boolean => {
    const amount = parseFloat(settleAmount);

    // Validation 1: Amount must not be empty
    if (!settleAmount || settleAmount === '0' || settleAmount === '0.00') {
      setErrorMessage('Amount must be greater than 0');
      return false;
    }

    // Validation 2: Amount must be a valid number
    if (isNaN(amount)) {
      setErrorMessage('Please enter a valid amount');
      return false;
    }

    // Validation 3: Amount cannot exceed the balance
    const balanceAbs = Math.abs(balanceAmount);
    if (amount > balanceAbs) {
      setErrorMessage(`Amount cannot exceed ${balanceAbs.toFixed(2)}`);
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
    setStatus('loading');
    const amount = parseFloat(settleAmount);

    const result = await onSettleUp(users.fromUser.id, users.toUser.id, amount);

    if (!result.success) {
      setStatus('error');
      setErrorMessage(result.error || 'Settlement failed. Please try again.');
      return;
    }

    setStatus('success');
    setTimeout(() => {
      onSuccess();
      handleClose();
    }, 2000);
  };

  const handleClose = () => {
    setSettleAmount('');
    setStatus('idle');
    setErrorMessage('');
    onClose();
  };

  const handleBackToAmountInput = () => {
    setStatus('idle');
    setErrorMessage('');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black bg-opacity-50">
      <div className="w-full max-w-md rounded-lg bg-white p-6 shadow-lg">
        {/* Success State */}
        {status === 'success' && (
          <>
            <div className="mb-6 flex justify-center">
              <CheckCircleIcon className="h-12 w-12 text-green-600" />
            </div>
            <h2 className={`${lusitana.className} mb-2 text-center text-xl font-semibold text-gray-900`}>
              Balance Settled!
            </h2>
            <p className="text-center text-sm text-gray-600">
              The balance between {users.fromUser.name} and {users.toUser.name} has been updated.
            </p>
          </>
        )}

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
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Amount to Settle
              </label>
              <input
                type="text"
                inputMode="decimal"
                value={settleAmount}
                onChange={(e) => handleAmountChange(e.target.value)}
                placeholder={Math.abs(balanceAmount).toFixed(2)}
                autoFocus
                className="w-full border border-gray-300 rounded-lg py-2 px-3 text-gray-900 placeholder-gray-400 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
              />
              {errorMessage && (
                <p className="mt-2 text-sm text-red-600">{errorMessage}</p>
              )}
            </div>

            {/* Actions */}
            <div className="flex gap-3">
              <button
                onClick={handleClose}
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
                <span className="font-semibold text-blue-600">{parseFloat(settleAmount).toFixed(2)}</span> to{' '}
                <span className="font-semibold">{users.toUser.name}</span>?
              </p>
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
              Error
            </h2>
            <p className="mb-6 text-center text-sm text-red-600">
              {errorMessage}
            </p>
            <button
              onClick={handleBackToAmountInput}
              className="w-full rounded-lg bg-blue-600 py-2 px-4 text-sm font-medium text-white hover:bg-blue-700 transition-colors"
            >
              Try Again
            </button>
          </>
        )}
      </div>
    </div>
  );
}

