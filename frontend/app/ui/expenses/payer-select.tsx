'use client';

import { useEffect, useRef, useState } from 'react';
import { UserCircleIcon } from '@heroicons/react/24/outline';
import { isValidEmail } from '@/app/lib/validation-utils';

export type PayerOption = {
  value: string;
  label: string;
  email: string | null;
};

interface PayerSelectProps {
  options: PayerOption[];
  /** Selected user id, or '' when nothing is chosen yet. */
  value: string;
  onChange: (userId: string) => void;
  /**
   * Looks the email up in the backend. Resolves to the user, or null when no account
   * matches. Only called for a complete email that matched nothing locally.
   */
  onSearch: (email: string) => Promise<PayerOption | null>;
  /** Id of the visible label, since a combobox has no native label association. */
  labelledBy: string;
  hasError?: boolean;
}

type SearchStatus = 'idle' | 'searching' | 'not-found';

/**
 * Single-select payer picker with the same search behaviour as the participants field:
 * type to filter locally, and a complete email that matches nothing is looked up in the
 * backend after a pause.
 *
 * A native <select> cannot host a search box, and the payer need not be a participant -
 * so without this there is no way to record "someone not on my balance sheet paid".
 */
export default function PayerSelect({
  options,
  value,
  onChange,
  onSearch,
  labelledBy,
  hasError = false,
}: PayerSelectProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [filter, setFilter] = useState('');
  const [status, setStatus] = useState<SearchStatus>('idle');
  const containerRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  // Emails already looked up, so reopening the dropdown does not repeat the request.
  const attempted = useRef(new Set<string>());
  // Held in a ref so the debounce below depends only on the search term. Otherwise a
  // caller passing an inline callback would restart the timer on every render.
  const search = useRef(onSearch);
  search.current = onSearch;

  const selected = options.find(option => option.value === value) ?? null;
  const searchTerm = filter.trim().toLowerCase();

  const filtered = options.filter(option =>
    option.label.toLowerCase().includes(searchTerm) ||
    (option.email ?? '').toLowerCase().includes(searchTerm),
  );

  useEffect(() => {
    if (!isOpen) return;

    const onPointerDown = (event: MouseEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };

    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, [isOpen]);

  useEffect(() => {
    if (isOpen) {
      searchInputRef.current?.focus();
    }
  }, [isOpen]);

  // Look up a complete email that matched nothing locally, once the user pauses.
  // The returned cleanup cancels the pending search both when the term changes again
  // and when the component unmounts, so no request outlives what asked for it.
  useEffect(() => {
    if (filtered.length > 0 || !isValidEmail(searchTerm) || attempted.current.has(searchTerm)) {
      setStatus('idle');
      return;
    }

    const timer = setTimeout(async () => {
      attempted.current.add(searchTerm);
      setStatus('searching');

      const found = await search.current(searchTerm);

      // A hit is added to `options` by the caller, so it lands in the list on the next
      // render. Left unselected on purpose: the user still picks it, same as any other
      // option, so a mistyped-but-real address cannot silently become the payer.
      setStatus(found ? 'idle' : 'not-found');
    }, 600);

    return () => clearTimeout(timer);
  }, [searchTerm, filtered.length]);

  const select = (userId: string) => {
    onChange(userId);
    setFilter('');
    setStatus('idle');
    setIsOpen(false);
  };

  return (
    <div className="relative" ref={containerRef}>
      <button
        type="button"
        onClick={() => setIsOpen(open => !open)}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-labelledby={labelledBy}
        aria-describedby="paidById-error"
        className={`block w-full cursor-pointer rounded-md border bg-white py-2 pl-10 pr-3 text-left text-sm outline-2 ${
          hasError ? 'border-red-500 bg-red-50 outline-red-500' : 'border-gray-200 outline-gray-200'
        }`}
      >
        <span className={selected ? 'text-gray-900' : 'text-gray-500'}>
          {selected ? selected.label : 'Expense paid by'}
        </span>
      </button>
      <UserCircleIcon className="pointer-events-none absolute left-3 top-[19px] h-[18px] w-[18px] -translate-y-1/2 text-gray-500" />

      {isOpen && (
        <div className="absolute z-20 mt-1 w-full rounded-md border border-gray-200 bg-white shadow-lg">
          <div className="border-b border-gray-100 p-2">
            <input
              ref={searchInputRef}
              type="text"
              value={filter}
              onChange={(event) => setFilter(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Escape') {
                  setIsOpen(false);
                  return;
                }
                // Enter would otherwise submit the surrounding form.
                if (event.key === 'Enter') {
                  event.preventDefault();
                  if (filtered.length === 1) {
                    select(filtered[0].value);
                  }
                }
              }}
              placeholder="Search by name or email"
              aria-label="Search for a payer"
              className="block w-full rounded-md border border-gray-200 px-3 py-1.5 text-sm outline-2 outline-gray-200 placeholder:text-gray-500"
            />
          </div>

          <ul role="listbox" className="max-h-56 overflow-y-auto py-1">
            {filtered.map((option) => (
              <li key={option.value} role="option" aria-selected={option.value === value}>
                <button
                  type="button"
                  onClick={() => select(option.value)}
                  className={`block w-full px-3 py-2 text-left text-sm hover:bg-blue-50 ${
                    option.value === value ? 'bg-blue-50 font-medium text-blue-700' : 'text-gray-700'
                  }`}
                >
                  {option.label}
                  {option.email && (
                    <span className="ml-2 text-xs text-gray-400">{option.email}</span>
                  )}
                </button>
              </li>
            ))}

            {filtered.length === 0 && (
              <li className="px-3 py-2 text-sm text-gray-500">
                {status === 'searching' && 'Searching...'}
                {status === 'not-found' && 'No user found with that email.'}
                {status === 'idle' &&
                  (isValidEmail(searchTerm)
                    ? 'No match.'
                    : 'No match. Enter a full email address to search.')}
              </li>
            )}
          </ul>
        </div>
      )}
    </div>
  );
}
