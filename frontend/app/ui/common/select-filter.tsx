'use client';

import { ComponentType, SVGProps, useTransition } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';

export interface FilterOption {
  value: string;
  label: string;
}

interface SelectFilterProps {
  /** Query-string key this filter owns. Must be unique among the filters on a page. */
  paramName: string;
  /** Describes the control for screen readers, e.g. "Filter expenses by category". */
  label: string;
  /** Wording for the unfiltered choice, e.g. "All categories". */
  allOptionLabel: string;
  options: FilterOption[];
  selected?: string;
  icon: ComponentType<SVGProps<SVGSVGElement>>;
}

/**
 * One filter dropdown for a server-paginated list, backed by the page's query string.
 *
 * Every such filter has to behave the same way, so the behaviour lives here once
 * instead of in each one: the choice goes into the URL and the backend applies it.
 * Filtering the rows already on screen would instead leave the pager counting
 * expenses the user cannot see, and a match on page three would look like no match
 * at all from page one.
 *
 * Filters are deliberately independent: each only ever touches its own key, so any
 * number of them compose without knowing what else is on the page.
 */
export default function SelectFilter({
  paramName,
  label,
  allOptionLabel,
  options,
  selected,
  icon: Icon,
}: SelectFilterProps) {
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const { replace } = useRouter();
  const [isPending, startTransition] = useTransition();

  const applyFilter = (value: string) => {
    const params = new URLSearchParams(searchParams);
    if (value) {
      params.set(paramName, value);
    } else {
      params.delete(paramName);
    }
    // Back to the first page: the filtered set is shorter, so the page the user was
    // on may no longer exist, and landing past the end reads as an empty account.
    params.delete('page');

    startTransition(() => {
      replace(params.size ? `${pathname}?${params}` : pathname, { scroll: false });
    });
  };

  // Nothing to choose between. A dropdown offering only "all" is a dead control, so
  // it stays hidden until there is something to filter by. Placed below the hooks,
  // which cannot sit behind a conditional return.
  if (options.length === 0) {
    return null;
  }

  return (
    <div className="relative">
      <label htmlFor={`${paramName}-filter`} className="sr-only">
        {label}
      </label>
      <select
        id={`${paramName}-filter`}
        value={selected ?? ''}
        onChange={(event) => applyFilter(event.target.value)}
        disabled={isPending}
        className="cursor-pointer rounded-md border border-gray-200 py-2 pr-3 pl-9 text-sm outline-2 outline-gray-200 disabled:opacity-60"
      >
        <option value="">{allOptionLabel}</option>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      <Icon className="pointer-events-none absolute top-1/2 left-3 h-[18px] w-[18px] -translate-y-1/2 text-gray-500" />
    </div>
  );
}
