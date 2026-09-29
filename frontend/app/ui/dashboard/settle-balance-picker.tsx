'use client';

import { useEffect, useRef, useState } from 'react';
import { lusitana } from '@/app/ui/fonts';
import { Currency, CurrencyBalance } from '@/app/lib/definitions';
import { absMoney, formatMoney } from '@/app/lib/money-utils';
import { balanceDirectionLabel, balanceToneClass } from '@/app/ui/common/balance-direction';

interface SettleBalancePickerProps {
  isOpen: boolean;
  participantName: string;
  /** Only the unsettled balances: there is nothing to pay on a zero. */
  balances: CurrencyBalance[];
  onCancel: () => void;
  onSelect: (balance: CurrencyBalance) => void;
}

/**
 * Chooses which of several balances to settle.
 *
 * A settlement clears a debt in the currency that debt is held in - the app applies
 * no exchange rate anywhere - so owing someone in two currencies is two separate
 * payments. This asks which one is being made, rather than putting a button on every
 * line and asking the user to infer that each is a different payment.
 *
 * Radio buttons rather than a select, because the options are not bare labels: each
 * carries a direction and an amount, and both matter to the choice. A closed dropdown
 * would hide every option but one at the moment the user is comparing them.
 */
export default function SettleBalancePicker({
  isOpen,
  participantName,
  balances,
  onCancel,
  onSelect,
}: SettleBalancePickerProps): React.ReactNode {
  const [selectedCurrency, setSelectedCurrency] = useState<Currency | null>(null);

  // Held in a ref because the parent recreates this on every render, which would
  // otherwise re-bind the listener each time the balances re-render.
  const cancelRef = useRef(onCancel);
  cancelRef.current = onCancel;

  useEffect(() => {
    if (!isOpen) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') cancelRef.current();
    };

    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [isOpen]);

  // Nothing is preselected: which debt is being paid is the whole question, and a
  // default would be answered for the user by list order.
  useEffect(() => {
    if (!isOpen) setSelectedCurrency(null);
  }, [isOpen]);

  if (!isOpen) return null;

  const chosen = balances.find((balance) => balance.currency === selectedCurrency);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="settle-picker-title"
        className="w-full max-w-md rounded-lg bg-white p-6 shadow-lg"
      >
        <h2
          id="settle-picker-title"
          className={`${lusitana.className} mb-2 text-xl font-semibold text-gray-900`}
        >
          Settle Up
        </h2>
        <p className="mb-4 text-sm text-gray-600">
          You have {balances.length} open balances with {participantName}. Each is settled
          in its own currency, so choose the one being paid.
        </p>

        <fieldset className="mb-6">
          <legend className="sr-only">Balance to settle</legend>
          <div className="space-y-2">
            {balances.map((balance) => {
              const { currency, amountOwed } = balance;
              const isChecked = selectedCurrency === currency;

              return (
                <label
                  key={currency}
                  className={`flex cursor-pointer items-center justify-between gap-3 rounded-lg border px-4 py-3 transition-colors ${
                    isChecked
                      ? 'border-blue-500 bg-blue-50'
                      : 'border-gray-200 hover:border-blue-300 hover:bg-gray-50'
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-3">
                    <input
                      type="radio"
                      name="settle-balance"
                      value={currency}
                      checked={isChecked}
                      onChange={() => setSelectedCurrency(currency)}
                      className="h-4 w-4 shrink-0 text-blue-600"
                    />
                    <span className="truncate text-sm text-gray-700">
                      {balanceDirectionLabel(amountOwed, currency)}
                    </span>
                  </span>
                  <span
                    className={`${lusitana.className} shrink-0 text-base font-medium ${balanceToneClass(
                      amountOwed,
                      currency,
                    )}`}
                  >
                    {formatMoney(absMoney(amountOwed, currency), currency)}
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>

        <div className="flex gap-3">
          <button
            onClick={onCancel}
            className="flex-1 rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 transition-colors hover:bg-gray-50"
          >
            Cancel
          </button>
          <button
            onClick={() => chosen && onSelect(chosen)}
            disabled={!chosen}
            className="flex-1 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-700 disabled:bg-gray-300"
          >
            Continue
          </button>
        </div>
      </div>
    </div>
  );
}
