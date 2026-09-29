'use client';

import { useTransition } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { defaultSpendWindow } from '@/app/lib/date-utils';

/**
 * Chooses the range the spending breakdown covers.
 *
 * The range lives in the URL rather than in component state so the server can read it
 * and fetch the right window: the panel's data is resolved on the server, so a purely
 * client-side range would have nothing to apply it to. It also makes a particular
 * view shareable and survives a refresh.
 *
 * Both inputs are always populated, never left blank to mean "the default". Showing
 * the dates is the only way the user can tell which period the numbers describe.
 */
export default function SpendDateRange({
  fromDate,
  toDate,
}: {
  fromDate: string;
  toDate: string;
}) {
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const { replace } = useRouter();
  const [isPending, startTransition] = useTransition();

  const defaults = defaultSpendWindow();
  const isDefaultWindow = fromDate === defaults.fromDate && toDate === defaults.toDate;
  // The backend rejects an inverted range with a 400. Catching it here keeps the user
  // in a working panel rather than swapping it for an error they caused by typing.
  const isInvalidRange = fromDate > toDate;

  const updateRange = (key: 'spendFrom' | 'spendTo', value: string) => {
    const params = new URLSearchParams(searchParams);
    if (value) {
      params.set(key, value);
    } else {
      params.delete(key);
    }
    // Both ends are always written, so clearing one input cannot leave a half-applied
    // range where the other end still comes from the URL.
    params.set('spendFrom', key === 'spendFrom' ? value : fromDate);
    params.set('spendTo', key === 'spendTo' ? value : toDate);

    startTransition(() => {
      replace(`${pathname}?${params.toString()}`, { scroll: false });
    });
  };

  const resetToDefault = () => {
    const params = new URLSearchParams(searchParams);
    params.delete('spendFrom');
    params.delete('spendTo');
    startTransition(() => {
      replace(params.size ? `${pathname}?${params}` : pathname, { scroll: false });
    });
  };

  return (
    <div className="mb-4">
      <div className="flex flex-wrap items-end gap-3">
        <div>
          <label htmlFor="spendFrom" className="mb-1 block text-xs text-gray-500">
            From
          </label>
          <input
            id="spendFrom"
            type="date"
            value={fromDate}
            max={toDate}
            onChange={(event) => updateRange('spendFrom', event.target.value)}
            className="rounded-md border border-gray-200 px-2 py-1 text-sm outline-2 outline-gray-200"
          />
        </div>
        <div>
          <label htmlFor="spendTo" className="mb-1 block text-xs text-gray-500">
            To
          </label>
          <input
            id="spendTo"
            type="date"
            value={toDate}
            min={fromDate}
            onChange={(event) => updateRange('spendTo', event.target.value)}
            className="rounded-md border border-gray-200 px-2 py-1 text-sm outline-2 outline-gray-200"
          />
        </div>
        {!isDefaultWindow ? (
          <button
            type="button"
            onClick={resetToDefault}
            className="pb-1 text-sm font-medium text-blue-600 hover:underline"
          >
            Reset
          </button>
        ) : null}
      </div>

      <p
        className="mt-2 text-xs text-gray-500"
        aria-live="polite"
      >
        {isInvalidRange
          ? 'The "from" date must not be after the "to" date.'
          : isPending
            ? 'Updating\u2026'
            : isDefaultWindow
              ? 'Showing the last 12 months \u2014 change the dates above to see another period.'
              : 'Showing your chosen period. Reset to go back to the last 12 months.'}
      </p>
    </div>
  );
}
