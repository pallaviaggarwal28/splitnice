'use client';
import Link from 'next/link';
import { ExclamationCircleIcon, UserCircleIcon } from '@heroicons/react/24/outline';
import { Button } from '@/app/ui/button';
import { MultiSelect, Option } from 'react-multi-select-component';
import { useState, useActionState, useMemo, useRef, useEffect } from 'react';
import { searchUser } from '@/app/lib/actions';
import { BasicUserDetails, ExpenseDetails, ExpenseFormState, SplitStrategy } from '@/app/lib/definitions';
import { isValidEmail } from '@/app/lib/utils';
import ErrorMessage from './error';

type ParticipantOption = Option & {
  key: string;
  // Kept alongside the id so participants stay searchable by email, since `value`
  // is now an opaque user id that a user would never type.
  email: string | null;
};

type ExpenseFormValues = {
  description: string;
  amount: string;
  strategy: SplitStrategy;
  participants: string[];
  paidById: string;
  splitInputs: Record<string, string>;
};

interface ExpenseFormProps {
  participants: BasicUserDetails[];
  currentUserId: string;
  action: (selectedParticipants: string[], _prevState: ExpenseFormState, formData: FormData) => Promise<ExpenseFormState>;
  submitLabel: string;
  initialExpense?: ExpenseDetails;
}

const round = (value: number) => Math.round(value * 100) / 100;

function deriveInitialValues(
  currentUserId: string,
  initialOptions: ParticipantOption[],
  initialExpense?: ExpenseDetails,
): ExpenseFormValues {
  if (!initialExpense) {
    // Create mode: defaults
    const currentUserOption = initialOptions.find(o => o.value === currentUserId);
    return {
      description: '',
      amount: '',
      strategy: SplitStrategy.EQUAL,
      participants: currentUserOption ? [currentUserId] : [],
      paidById: currentUserId,
      splitInputs: {},
    };
  }

  // Edit mode: invert percent if necessary, preserve amounts
  const strategy = (initialExpense.strategy as SplitStrategy) ?? SplitStrategy.EQUAL;
  const isPercentStrategy = strategy === SplitStrategy.PERCENT;
  const expenseAmount = initialExpense.amount;

  const splitInputs: Record<string, string> = {};
  for (const [userId, amount] of Object.entries(initialExpense.amountOwnedPerParticipant)) {
    if (isPercentStrategy) {
      // Invert: amount = (percent / 100) * total, so percent = (amount / total) * 100
      const percent = round((amount / expenseAmount) * 100);
      splitInputs[userId] = String(percent);
    } else {
      splitInputs[userId] = String(amount);
    }
  }

  return {
    description: initialExpense.description,
    amount: String(expenseAmount),
    strategy,
    participants: Object.keys(initialExpense.amountOwnedPerParticipant),
    paidById: initialExpense.paidById,
    splitInputs,
  };
}

function seedParticipantOptions(
  allParticipants: BasicUserDetails[],
  initialExpense?: ExpenseDetails,
): ParticipantOption[] {
  const baseOptions = allParticipants.map((user) => ({
    key: user.id,
    label: user.name,
    value: user.id,
    email: user.email,
  }));

  if (!initialExpense) {
    return baseOptions;
  }

  // Merge in anyone on the expense who is no longer in the current user's balance
  // sheet - e.g. a participant who has since settled up and been pruned from it.
  // The expense carries their display details, so they still resolve to a real name.
  const existingIds = new Set(baseOptions.map(o => o.value));

  return [
    ...baseOptions,
    ...initialExpense.participants
      .filter(participant => !existingIds.has(participant.id))
      .map(participant => ({
        key: participant.id,
        label: participant.name,
        value: participant.id,
        email: participant.email,
      })),
  ];
}

export default function ExpenseForm({
  participants,
  currentUserId,
  action,
  submitLabel,
  initialExpense,
}: ExpenseFormProps) {
  const allParticipantOptions = useMemo<ParticipantOption[]>(
    () => seedParticipantOptions(participants, initialExpense),
    [participants, initialExpense],
  );

  const initialValues = useMemo(
    () => deriveInitialValues(currentUserId, allParticipantOptions, initialExpense),
    [currentUserId, allParticipantOptions, initialExpense],
  );

  const [selectedParticipants, setSelectedParticipants] = useState<ParticipantOption[]>(
    allParticipantOptions.filter(o => initialValues.participants.includes(o.value)),
  );
  const [strategy, setStrategy] = useState<SplitStrategy>(initialValues.strategy);
  const [totalAmount, setTotalAmount] = useState<string>(initialValues.amount);
  const [splitInputs, setSplitInputs] = useState<Record<string, string>>(initialValues.splitInputs);
  const [paidById, setPaidById] = useState<string>(initialValues.paidById);
  const [description, setDescription] = useState<string>(initialValues.description);
  const [participantsOptions, setParticipantsOptions] = useState<ParticipantOption[]>(allParticipantOptions);
  const [isSearching, setIsSearching] = useState(false);
  const searchCache = useRef(new Map<string, 'loading' | 'found' | 'not-found'>());
  const debounceTimer = useRef<NodeJS.Timeout | null>(null);

  const paidByOptions = useMemo(() => {
    const paidByOption = participantsOptions.find(o => o.value === paidById);
    if (!paidByOption) {
      return selectedParticipants;
    }

    return [
      ...new Map(
        [paidByOption, ...selectedParticipants].map(option => [option.value, option]),
      ).values(),
    ];
  }, [selectedParticipants, paidById, participantsOptions]);

  const needsSplitInputs = strategy !== SplitStrategy.EQUAL;
  const isPercentStrategy = strategy === SplitStrategy.PERCENT;

  const parsedTotalAmount = Number(totalAmount);
  const hasValidTotalAmount = totalAmount !== '' && !Number.isNaN(parsedTotalAmount);

  const splitTotal = useMemo(
    () =>
      selectedParticipants.reduce((sum, participant) => {
        const value = Number(splitInputs[participant.value]);
        return Number.isNaN(value) ? sum : sum + value;
      }, 0),
    [selectedParticipants, splitInputs],
  );

  const amountForPercent = (percentValue: string) => {
    const percent = Number(percentValue);
    if (!hasValidTotalAmount || percentValue === '' || Number.isNaN(percent)) {
      return '';
    }
    return ((percent * parsedTotalAmount) / 100).toFixed(2);
  };

  const actionWithParticipants = useMemo(
    () => action.bind(null, selectedParticipants.map(p => p.value)),
    [action, selectedParticipants],
  );

  const [formState, formAction, isPending] = useActionState(actionWithParticipants, { success: false });

  useEffect(() => {
    setParticipantsOptions(allParticipantOptions);
  }, [allParticipantOptions]);

  // unmount cleanup
  useEffect(() => {
    return () => {
      clearFormToDefaults();
    };
  }, []);

  // Only clear form on real errors (network, permission), not validation errors
  useEffect(() => {
    if (formState.error && formState.error !== "Validation Errors") {
      clearFormToDefaults();
    }
  }, [formState.error]);

  // Handle form errors intelligently:
  // - Validation errors: Keep user's entered values so they can fix issues
  // - Any other error: Reset form with clear messaging
  //   * Create mode: Reset to blank (new attempt)
  //   * Edit mode: Reset to original expense (safe fallback)
  useEffect(() => {
    if (formState.error) {
      const isValidationError = formState.errorType === 'validation';
      const isEditMode = !!initialExpense;
      
      if (!isValidationError) {
        // For any non-validation error, reset appropriately
        if (isEditMode) {
          // Edit mode: Reset to original expense
          clearFormToDefaults();
        } else {
          // Create mode: Reset to blank
          setDescription('');
          setTotalAmount('');
          setStrategy(SplitStrategy.EQUAL);
          setSplitInputs({});
          setPaidById(currentUserId);
          setSelectedParticipants(
            allParticipantOptions.filter(o => o.value === currentUserId)
          );
        }
      }
    }
  }, [formState.error, formState.errorType, formState]);

  // Recalculate split inputs when strategy changes (for edit mode)
  useEffect(() => {
    if (!initialExpense) {
      return;
    }

    const newSplitInputs: Record<string, string> = {};
    const isPercentStrategy = strategy === SplitStrategy.PERCENT;
    const expenseAmount = Number(totalAmount);

    for (const [userId, amount] of Object.entries(initialExpense.amountOwnedPerParticipant)) {
      if (isPercentStrategy) {
        const percent = round((amount / expenseAmount) * 100);
        newSplitInputs[userId] = String(percent);
      } else {
        newSplitInputs[userId] = String(amount);
      }
    }

    setSplitInputs(newSplitInputs);
  }, [strategy, initialExpense, totalAmount]);

  const clearFormToDefaults = () => {
    searchCache.current.clear();
    setSelectedParticipants(
      allParticipantOptions.filter(o => initialValues.participants.includes(o.value)),
    );
    setSplitInputs(initialValues.splitInputs);
    setTotalAmount(initialValues.amount);
    setStrategy(initialValues.strategy);
    setDescription(initialValues.description);
    setPaidById(initialValues.paidById);

    if (debounceTimer.current) {
      clearTimeout(debounceTimer.current);
      debounceTimer.current = null;
    }
  };

  const searchParticipant = async (email: string) => {
    setIsSearching(true);
    try {
      const [data, error] = await searchUser(email);

      if (error || data == null) {
        searchCache.current.set(email, 'not-found');
        if (String(error).includes('404')) {
          return;
        } else {
          throw new Error('Unable to fetch user');
        }
      }

      searchCache.current.set(email, 'found');
      const option: ParticipantOption = {
        key: data.id,
        label: data.name,
        value: data.id,
        email: data.email,
      };

      setParticipantsOptions((prev) => {
        if (prev.some((x) => x.value === option.value)) {
          return prev;
        }
        return [...prev, option];
      });
    } catch (error) {
      searchCache.current.delete(email);
      return;
    } finally {
      setIsSearching(false);
    }
  };

  const onSearch = (options: Option[], filter: string): Option[] => {
    const searchTerm = filter.trim().toLowerCase();
    const searchTermStatus = searchCache.current.get(searchTerm);

    // Local filtering. Matches on name or email - never on `value`, which is now an
    // opaque user id that nobody would type into a search box.
    const filtered = options.filter((option) => {
      const { label, email } = option as ParticipantOption;
      return (
        label.toLowerCase().includes(searchTerm) ||
        (email ?? '').toLowerCase().includes(searchTerm)
      );
    });
    // Already exists locally
    if (filtered.length > 0) {
      return filtered;
    }

    // Not a complete email yet
    if (!isValidEmail(searchTerm)) {
      return [];
    }

    // Already requested before
    if (searchTermStatus === 'loading' || searchTermStatus === 'found' || searchTermStatus === 'not-found') {
      return [];
    }

    // Debounce
    if (debounceTimer.current) {
      clearTimeout(debounceTimer.current);
    }

    debounceTimer.current = setTimeout(async () => {
      searchCache.current.set(searchTerm, 'loading');
      await searchParticipant(searchTerm);
    }, 600);
    return [];
  };

  return (
    <form action={formAction}>
      <div className="rounded-md bg-gray-50 p-4 md:p-6">
        <div className="mb-4">
          <label htmlFor="description" className="mb-3 block text-sm font-medium">
            Expense Description
          </label>
          <div className="relative">
            <input
              id="description"
              name="description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Enter expense description"
              className={`peer block w-full rounded-md border py-2 pl-3 text-sm outline-2 placeholder:text-gray-500 ${
                formState?.description
                  ? 'border-red-500 bg-red-50 outline-red-500'
                  : 'border-gray-200 outline-gray-200'
              }`}
              aria-describedby="description-error"
            />
          </div>
          {formState?.description ? <ErrorMessage field="description-error" error={formState.description} /> : null}
        </div>

        <div className="mb-4">
          <label htmlFor="amount" className="mb-2 block text-sm font-medium">
            Expense Amount
          </label>
          <div className="relative mt-2 rounded-md">
            <div className="relative">
              <input
                id="amount"
                name="amount"
                type="number"
                step="0.01"
                min="0"
                value={totalAmount}
                onChange={(event) => setTotalAmount(event.target.value)}
                placeholder="Enter expense amount"
                className={`peer block w-full rounded-md border py-2 pl-10 text-sm outline-2 placeholder:text-gray-500 ${
                  formState?.amount
                    ? 'border-red-500 bg-red-50 outline-red-500'
                    : 'border-gray-200 outline-gray-200'
                }`}
                aria-describedby="amount-error"
              />
            </div>
          </div>
          {formState?.amount ? <ErrorMessage field="amount-error" error={formState.amount} /> : null}
        </div>

        <div className="mb-4">
          <label htmlFor="participants" className="mb-3 block text-sm font-medium">
            Choose participants
          </label>
          <div className="relative">
            <MultiSelect
              className={`peer block w-full cursor-pointer rounded-md border py-2 pl-10 text-sm outline-2 placeholder:text-gray-500 ${
                formState?.participants
                  ? 'border-red-500 bg-red-50 outline-red-500'
                  : 'border-gray-200 outline-gray-200'
              }`}
              options={participantsOptions}
              onChange={setSelectedParticipants}
              filterOptions={onSearch}
              isLoading={isSearching}
              value={selectedParticipants}
              labelledBy="participants"
              valueRenderer={(selected) => {
                if (selected.length === 0) {
                  return 'Select participants';
                }
                return selected.map((p) => p.label).join(', ');
              }}
              aria-describedby="participants-error"
            />
            <UserCircleIcon className="pointer-events-none absolute left-3 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-gray-500" />
          </div>
          {formState?.participants ? (
            <ErrorMessage field="participants-error" error={formState.participants} />
          ) : null}
        </div>

        <fieldset className="mb-4">
          <legend className="mb-2 block text-sm font-medium">How should this expense be split?</legend>
          <div className="rounded-md border border-gray-200 bg-white px-[14px] py-3 outline-2 outline-gray-200">
            <div className="flex gap-4">
              {Object.values(SplitStrategy).map((splitStrategy) => (
                <div key={splitStrategy} className="flex items-center">
                  <input
                    id={splitStrategy}
                    name="strategy"
                    type="radio"
                    value={splitStrategy}
                    checked={strategy === splitStrategy}
                    onChange={() => {
                      setStrategy(splitStrategy);
                      setSplitInputs({});
                    }}
                    className="h-4 w-4 cursor-pointer border-gray-300 bg-gray-100 text-gray-600 focus:ring-2"
                    aria-describedby="strategy-error"
                  />
                  <label
                    htmlFor={splitStrategy}
                    className="ml-2 flex cursor-pointer items-center gap-1.5 rounded-full bg-gray-100 px-3 py-1.5 text-xs font-medium text-gray-600"
                  >
                    {splitStrategy}
                  </label>
                </div>
              ))}
            </div>
          </div>
          {formState?.strategy ? <ErrorMessage field="strategy-error" error={formState.strategy} /> : null}
        </fieldset>

        {needsSplitInputs ? (
          <div className="mb-4">
            <span className="mb-3 block text-sm font-medium">
              {isPercentStrategy ? 'Percentage per participant' : 'Amount per participant'}
            </span>
            {selectedParticipants.length === 0 ? (
              <p className="text-sm text-gray-500">Select participants first.</p>
            ) : (
              <div className="rounded-md border border-gray-200 bg-white px-[14px] py-3 outline-2 outline-gray-200">
                {selectedParticipants.map((participant) => (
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
                        onChange={(event) =>
                          setSplitInputs((previous) => ({
                            ...previous,
                            [participant.value]: event.target.value,
                          }))
                        }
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
                <div className={`mt-2 border-t border-gray-100 pt-2 text-sm ${
                  isPercentStrategy 
                    ? Math.abs(splitTotal - 100) < 0.01 
                      ? 'text-green-600' 
                      : 'text-red-600'
                    : hasValidTotalAmount
                    ? Math.abs(splitTotal - parsedTotalAmount) < 0.01
                      ? 'text-green-600'
                      : 'text-red-600'
                    : 'text-gray-500'
                }`}>
                  Total: {splitTotal.toFixed(2)}
                  {isPercentStrategy 
                    ? Math.abs(splitTotal - 100) < 0.01
                      ? ` ✓ of 100%`
                      : ` (should be 100%)`
                    : hasValidTotalAmount 
                    ? Math.abs(splitTotal - parsedTotalAmount) < 0.01
                      ? ` ✓ of ${parsedTotalAmount.toFixed(2)}`
                      : ` (should be ${parsedTotalAmount.toFixed(2)})`
                    : ` of ${ '?' }`
                }
                </div>
              </div>
            )}
            {formState?.amountOwnedPerParticipant ? (
              <ErrorMessage
                field="amountOwnedPerParticipant-error"
                error={formState.amountOwnedPerParticipant}
              />
            ) : null}
          </div>
        ) : null}

        <div className="mb-4">
          {/* Visible label stays "Paid By"; the id lives only in the option values. */}
          <label htmlFor="paidById" className="mb-3 block text-sm font-medium">
            Paid By
          </label>
          <div className="relative">
            <select
              id="paidById"
              name="paidById"
              value={paidById}
              onChange={(e) => setPaidById(e.target.value)}
              className={`peer block w-full cursor-pointer rounded-md border py-2 pl-10 text-sm outline-2 placeholder:text-gray-500 ${
                formState?.paidById
                  ? 'border-red-500 bg-red-50 outline-red-500'
                  : 'border-gray-200 outline-gray-200'
              }`}
              aria-describedby="paidById-error"
            >
              <option value="" disabled>
                Expense paid by
              </option>
              {paidByOptions.map((participant) => (
                <option key={participant.key} value={participant.value}>
                  {participant.label}
                </option>
              ))}
            </select>
            <UserCircleIcon className="pointer-events-none absolute left-3 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-gray-500" />
          </div>
          {formState?.paidById ? <ErrorMessage field="paidById-error" error={formState.paidById} /> : null}
        </div>
      </div>

      <div className="mt-6 flex flex-col gap-4">
        {formState.error && (
          <div className={`rounded-lg border p-4 ${
            formState.errorType === 'validation'
              ? 'border-yellow-300 bg-yellow-50'
              : 'border-red-300 bg-red-50'
          }`}>
            <div className="flex gap-3">
              <ExclamationCircleIcon className={`h-5 w-5 flex-shrink-0 ${
                formState.errorType === 'validation' ? 'text-yellow-600' : 'text-red-600'
              }`} />
              <div className="flex-1">
                <h3 className={`text-sm font-medium mb-2 ${
                  formState.errorType === 'validation' ? 'text-yellow-800' : 'text-red-800'
                }`}>
                  {formState.error}
                </h3>
                {formState.amountOwnedPerParticipant && (
                  <ul className={`text-sm list-disc list-inside space-y-1 ${
                    formState.errorType === 'validation' ? 'text-yellow-700' : 'text-red-700'
                  }`}>
                    {Array.isArray(formState.amountOwnedPerParticipant) &&
                      formState.amountOwnedPerParticipant.map((err, idx) => (
                        <li key={idx}>{err}</li>
                      ))}
                  </ul>
                )}
                {formState.errorType !== 'validation' && !!initialExpense && (
                  <p className={`text-xs mt-2 text-red-600`}>
                    The form has been reset to the original values. Please try again.
                  </p>
                )}
                {formState.errorType !== 'validation' && !initialExpense && (
                  <p className={`text-xs mt-2 text-red-600`}>
                    The form has been cleared. Please fill in the details and try again.
                  </p>
                )}
              </div>
            </div>
          </div>
        )}
        <div className="flex justify-end gap-4">
          <Link
            href="/dashboard"
            className="flex h-10 items-center rounded-lg bg-gray-100 px-4 text-sm font-medium text-gray-600 transition-colors hover:bg-gray-200"
          >
            Cancel
          </Link>
          <Button type="submit" disabled={isPending} aria-disabled={isPending}>
            {submitLabel}
          </Button>
        </div>
      </div>
    </form>
  );
}
