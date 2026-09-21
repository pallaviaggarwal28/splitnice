'use client';

import { ParticipantOption } from './expense-form-values';
import ErrorMessage from './error';

interface SplitAmountFieldsProps {
  participants: ParticipantOption[];
  splitInputs: Record<string, string>;
  onChange: (userId: string, value: string) => void;
  isPercentStrategy: boolean;
  /** NaN when the amount field is empty or not a number. */
  totalAmount: number;
  error?: string[];
}

/**
 * The running total the user is working towards: 100 for percentages, the expense
 * amount otherwise. Null while the expense amount is still blank, since there is
 * nothing to compare against yet.
 */
function splitTarget(isPercentStrategy: boolean, totalAmount: number): number | null {
  if (isPercentStrategy) {
    return 100;
  }
  return Number.isNaN(totalAmount) ? null : totalAmount;
}

export default function SplitAmountFields({
  participants,
  splitInputs,
  onChange,
  isPercentStrategy,
  totalAmount,
  error,
}: SplitAmountFieldsProps) {
  const splitTotal = participants.reduce((sum, participant) => {
    const value = Number(splitInputs[participant.value]);
    return Number.isNaN(value) ? sum : sum + value;
  }, 0);

  const target = splitTarget(isPercentStrategy, totalAmount);
  const matchesTarget = target !== null && Math.abs(splitTotal - target) < 0.01;
  const targetLabel = isPercentStrategy ? '100%' : target?.toFixed(2);

  const amountForPercent = (percentValue: string) => {
    const percent = Number(percentValue);
    if (Number.isNaN(totalAmount) || percentValue === '' || Number.isNaN(percent)) {
      return '';
    }
    return ((percent * totalAmount) / 100).toFixed(2);
  };

  return (
    <div className="mb-4">
      <span className="mb-3 block text-sm font-medium">
        {isPercentStrategy ? 'Percentage per participant' : 'Amount per participant'}
      </span>

      {participants.length === 0 ? (
        <p className="text-sm text-gray-500">Select participants first.</p>
      ) : (
        <div className="rounded-md border border-gray-200 bg-white px-[14px] py-3 outline-2 outline-gray-200">
          {participants.map((participant) => (
            <div key={participant.value} className="mb-3 flex items-center gap-3 last:mb-0">
              <label
                htmlFor={`split-${participant.value}`}
                className="w-1/3 truncate text-sm text-gray-600"
              >
                {participant.label}
              </label>
              <div className="relative flex-1">
                <input
                  id={`split-${participant.value}`}
                  name={`split-${participant.value}`}
                  type="number"
                  step="0.01"
                  min="0"
                  value={splitInputs[participant.value] ?? ''}
                  onChange={(event) => onChange(participant.value, event.target.value)}
                  placeholder={isPercentStrategy ? '0' : '0.00'}
                  className="peer block w-full rounded-md border border-gray-200 py-2 pl-3 pr-8 text-sm outline-2 outline-gray-200 placeholder:text-gray-500"
                  aria-describedby="amountOwnedPerParticipant-error"
                />
                {isPercentStrategy ? (
                  <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-gray-500">
                    %
                  </span>
                ) : null}
              </div>
              {isPercentStrategy ? (
                <input
                  type="text"
                  readOnly
                  disabled
                  tabIndex={-1}
                  aria-label={`Calculated amount for ${participant.label}`}
                  value={amountForPercent(splitInputs[participant.value] ?? '')}
                  placeholder="0.00"
                  className="w-24 cursor-not-allowed rounded-md border border-gray-200 bg-gray-100 py-2 pl-3 text-sm text-gray-500"
                />
              ) : null}
            </div>
          ))}

          <div
            className={`mt-2 border-t border-gray-100 pt-2 text-sm ${
              target === null ? 'text-gray-500' : matchesTarget ? 'text-green-600' : 'text-red-600'
            }`}
          >
            Total: {splitTotal.toFixed(2)}
            {target === null
              ? ' of ?'
              : matchesTarget
              ? ` ✓ of ${targetLabel}`
              : ` (should be ${targetLabel})`}
          </div>
        </div>
      )}

      {error ? <ErrorMessage field="amountOwnedPerParticipant-error" error={error} /> : null}
    </div>
  );
}
