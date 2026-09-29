'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Option } from 'react-multi-select-component';
import { searchUser } from '@/app/lib/actions/user-actions';
import { isNotFoundError } from '@/app/lib/errors';
import { isValidEmail } from '@/app/lib/validation-utils';
import { ParticipantOption } from './participant-option';

const DEBOUNCE_MS = 600;

type SearchOutcome = 'loading' | 'found' | 'not-found';

/**
 * Looks up users who are not on the current user's balance sheet, so they can still be
 * added to an expense.
 *
 * `knownOptions` comes from the server and is re-sent with every action response, so
 * results are held separately and merged on top - keeping both in one state would mean
 * each response discarded everything the user had found.
 */
export function useParticipantSearch(knownOptions: ParticipantOption[]) {
  const [found, setFound] = useState<ParticipantOption[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const attempted = useRef(new Map<string, SearchOutcome>());
  const debounceTimer = useRef<NodeJS.Timeout | null>(null);

  const options = useMemo(
    () => [...new Map([...knownOptions, ...found].map(o => [o.value, o])).values()],
    [knownOptions, found],
  );

  useEffect(() => {
    return () => {
      if (debounceTimer.current) {
        clearTimeout(debounceTimer.current);
      }
    };
  }, []);

  const searchParticipant = useCallback(async (email: string): Promise<ParticipantOption | null> => {
    try {
      const [data, error] = await searchUser(email);

      if (error || data == null) {
        attempted.current.set(email, 'not-found');
        // A 404 just means no account matches that email; anything else is a genuine
        // failure and must not be cached as an answer.
        if (isNotFoundError(error)) {
          return null;
        }
        throw new Error('Unable to fetch user');
      }

      attempted.current.set(email, 'found');
      const option: ParticipantOption = {
        key: data.id,
        label: data.name,
        value: data.id,
        email: data.email,
      };

      setFound(prev => (prev.some(x => x.value === option.value) ? prev : [...prev, option]));

      return option;
    } catch {
      attempted.current.delete(email);
      return null;
    }
  }, []);

  /**
   * MultiSelect's filter hook. Filters locally and, when a complete email matches
   * nothing, schedules one backend lookup - so browsing costs no requests.
   */
  const filterOptions = useCallback((allOptions: Option[], filter: string): Option[] => {
    const searchTerm = filter.trim().toLowerCase();

    // Matches on name or email, never on `value`, which is an opaque user id that
    // nobody would type into a search box.
    const matches = allOptions.filter((option) => {
      const { label, email } = option as ParticipantOption;
      return (
        label.toLowerCase().includes(searchTerm) ||
        (email ?? '').toLowerCase().includes(searchTerm)
      );
    });

    if (matches.length > 0 || !isValidEmail(searchTerm) || attempted.current.has(searchTerm)) {
      return matches;
    }

    if (debounceTimer.current) {
      clearTimeout(debounceTimer.current);
    }

    debounceTimer.current = setTimeout(async () => {
      attempted.current.set(searchTerm, 'loading');
      setIsSearching(true);
      try {
        await searchParticipant(searchTerm);
      } finally {
        setIsSearching(false);
      }
    }, DEBOUNCE_MS);

    return matches;
  }, [searchParticipant]);

  const reset = useCallback(() => {
    attempted.current.clear();
    setFound([]);

    if (debounceTimer.current) {
      clearTimeout(debounceTimer.current);
      debounceTimer.current = null;
    }
  }, []);

  return { options, isSearching, searchParticipant, filterOptions, reset };
}
