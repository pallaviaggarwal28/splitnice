'use client';

import { Currency, Money } from '@/app/lib/definitions';
import { currencyFractionDigits, formatAmount, fromMinorUnits, toMinorUnits } from '@/app/lib/money-utils';
import { ParticipantOption } from '@/app/ui/common/participant-option';
import ErrorMessage from '@/app/ui/common/error-message';

interface SplitAmountFieldsProps {
  participants: ParticipantOption[];
  splitInputs: Record<string, string>;
  onChange: (userId: string, value: string) => void;
  isPercentStrategy: boolean;
  /** Empty while the amount field is blank. */
  totalAmount: Money;
  currency: Currency;
  error?: string[];
}

// Percentages are entered to two decimal places regardless of the currency.
const PERCENT_DECIMAL_PLACES = 2;

export default function SplitAmountFields({
  participants,
  splitInputs,
  onChange,
  isPercentStrategy,
  totalAmount,
  currency,
  error,
}: SplitAmountFieldsProps) {
  // Everything below is counted in whole units of the smallest step the field allows -
  // hundredths of a percent, or the currency's own minor unit. Summing the typed values
  // as floats is what made the old `< 0.01` tolerance necessary; as integers the
  // running total either hits the target exactly or it does not.
  const decimalPlaces = isPercentStrategy ? PERCENT_DECIMAL_PLACES : currencyFractionDigits(currency);
  const scale = 10 ** decimalPlaces;

  const toScaled = (value: string): number => {
    const parsed = Number(value);
    return value === '' || !Number.isFinite(parsed) ? NaN : Math.round(parsed * scale);
  };

  const scaledTotal = participants.reduce((sum, participant) => {
    const scaled = toScaled(splitInputs[participant.value] ?? '');
    return Number.isNaN(scaled) ? sum : sum + scaled;
  }, 0);

  const totalMinorUnits = toMinorUnits(totalAmount, currency);
  const hasTotalAmount = totalAmount !== '' && !Number.isNaN(totalMinorUnits);

  // The running total the user is working towards: 100 for percentages, the expense
  // amount otherwise. Null while the expense amount is still blank, since there is
  // nothing to compare against yet.
  const scaledTarget = isPercentStrategy ? 100 * scale : hasTotalAmount ? totalMinorUnits : null;

  const matchesTarget = scaledTarget !== null && scaledTotal === scaledTarget;
  const targetLabel = isPercentStrategy
    ? '100%'
    : hasTotalAmount
    ? formatAmount(totalAmount, currency)
    : undefined;
  const runningTotalLabel = isPercentStrategy
    ? (scaledTotal / scale).toFixed(PERCENT_DECIMAL_PLACES)
    : formatAmount(fromMinorUnits(scaledTotal, currency), currency);

  // Stepping by whole units for a currency with no minor unit, so the field itself
  // refuses the decimals JPY cannot be paid in.
  const inputStep = isPercentStrategy
    ? '0.01'
    : decimalPlaces === 0
    ? '1'
    : `0.${'0'.repeat(decimalPlaces - 1)}1`;
  const amountPlaceholder = decimalPlaces === 0 ? '0' : `0.${'0'.repeat(decimalPlaces)}`;

  const amountForPercent = (percentValue: string) => {
    const scaledPercent = toScaled(percentValue);
    if (!hasTotalAmount || Number.isNaN(scaledPercent)) {
      return '';
    }
    // For display only. The authoritative split is allocated by the backend, so these
    // previews can legitimately not add up to the last minor unit.
    return fromMinorUnits(Math.round((scaledPercent * totalMinorUnits) / (100 * scale)), currency);
  };

  return (
    <div className="mb-4">
      <span className="mb-3 block text-sm font-medium">
        {isPercentStrategy ? 'Percentage per participant' : `Amount per participant (${currency})`}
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
                  step={inputStep}
                  min="0"
                  value={splitInputs[participant.value] ?? ''}
                  onChange={(event) => onChange(participant.value, event.target.value)}
                  placeholder={isPercentStrategy ? '0' : amountPlaceholder}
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
                  placeholder={amountPlaceholder}
                  className="w-24 cursor-not-allowed rounded-md border border-gray-200 bg-gray-100 py-2 pl-3 text-sm text-gray-500"
                />
              ) : null}
            </div>
          ))}

          <div
            className={`mt-2 border-t border-gray-100 pt-2 text-sm ${
              scaledTarget === null ? 'text-gray-500' : matchesTarget ? 'text-green-600' : 'text-red-600'
            }`}
          >
            Total: {runningTotalLabel}
            {scaledTarget === null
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
