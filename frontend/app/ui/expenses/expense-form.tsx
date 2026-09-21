'use client';
import Link from 'next/link';
import { useState, useActionState, useMemo, useEffect } from 'react';
import { Button } from '@/app/ui/button';
import { BasicUserDetails, ExpenseDetails, ExpenseFormState, SplitStrategy } from '@/app/lib/definitions';
import {
  ParticipantOption,
  deriveInitialValues,
  deriveSplitInputs,
  seedParticipantOptions,
} from './expense-form-values';
import { useParticipantSearch } from './use-participant-search';
import ParticipantsField from './participants-field';
import StrategyField from './strategy-field';
import SplitAmountFields from './split-amount-fields';
import PayerSelect from './payer-select';
import ExpenseErrorBanner from './expense-error-banner';
import ErrorMessage from './error';

interface ExpenseFormProps {
  participants: BasicUserDetails[];
  currentUserId: string;
  action: (selectedParticipants: string[], paidById: string, _prevState: ExpenseFormState, formData: FormData) => Promise<ExpenseFormState>;
  submitLabel: string;
  initialExpense?: ExpenseDetails;
}

export default function ExpenseForm({
  participants,
  currentUserId,
  action,
  submitLabel,
  initialExpense,
}: ExpenseFormProps) {
  const knownOptions = useMemo<ParticipantOption[]>(
    () => seedParticipantOptions(participants, initialExpense),
    [participants, initialExpense],
  );

  const initialValues = useMemo(
    () => deriveInitialValues(currentUserId, knownOptions, initialExpense),
    [currentUserId, knownOptions, initialExpense],
  );

  const [selectedParticipants, setSelectedParticipants] = useState<ParticipantOption[]>(
    knownOptions.filter(o => initialValues.participants.includes(o.value)),
  );
  const [strategy, setStrategy] = useState<SplitStrategy>(initialValues.strategy);
  const [totalAmount, setTotalAmount] = useState<string>(initialValues.amount);
  const [splitInputs, setSplitInputs] = useState<Record<string, string>>(initialValues.splitInputs);
  const [paidById, setPaidById] = useState<string>(initialValues.paidById);
  const [description, setDescription] = useState<string>(initialValues.description);
  // Users found through the Paid By search. Held separately so they stay in that
  // dropdown after the selection moves elsewhere - the payer need not be a
  // participant, so nothing else would keep them there.
  const [paidByCandidateIds, setPaidByCandidateIds] = useState<string[]>([]);

  const { options: participantsOptions, isSearching, searchParticipant, filterOptions, reset: resetSearch } =
    useParticipantSearch(knownOptions);

  const paidByOptions = useMemo(() => {
    const candidates = [
      ...selectedParticipants,
      ...participantsOptions.filter(o => paidByCandidateIds.includes(o.value)),
    ];

    const paidByOption = participantsOptions.find(o => o.value === paidById);
    if (paidByOption) {
      candidates.unshift(paidByOption);
    }

    return [...new Map(candidates.map(option => [option.value, option])).values()];
  }, [selectedParticipants, paidById, participantsOptions, paidByCandidateIds]);

  // Participants and the payer are bound as arguments rather than read from FormData,
  // since neither is a native form control.
  const actionWithSelections = useMemo(
    () => action.bind(null, selectedParticipants.map(p => p.value), paidById),
    [action, selectedParticipants, paidById],
  );

  const [formState, formAction, isPending] = useActionState(actionWithSelections, { success: false });

  const resetToInitialValues = () => {
    resetSearch();
    setPaidByCandidateIds([]);
    setSelectedParticipants(knownOptions.filter(o => initialValues.participants.includes(o.value)));
    setSplitInputs(initialValues.splitInputs);
    setTotalAmount(initialValues.amount);
    setStrategy(initialValues.strategy);
    setDescription(initialValues.description);
    setPaidById(initialValues.paidById);
  };

  // Discard what the user typed only when retyping it cannot help: the backend was
  // unreachable, failed internally, or rejected the payload's shape. A rejection the
  // user can act on - or a validation error - keeps their input so they can fix it.
  // In edit mode the initial values are the original expense, a safe known-good state;
  // in create mode they are blank, ready for a fresh attempt.
  useEffect(() => {
    if (formState.errorType === 'fatal') {
      resetToInitialValues();
    }
  }, [formState]);

  // Switching between percent and amount re-expresses the same split, so edit mode
  // recomputes it from the stored expense rather than losing it.
  useEffect(() => {
    if (!initialExpense) {
      return;
    }

    setSplitInputs(
      deriveSplitInputs(initialExpense.amountOwnedPerParticipant, strategy, Number(totalAmount)),
    );
  }, [strategy, initialExpense, totalAmount]);

  const handlePayerSearch = async (email: string): Promise<ParticipantOption | null> => {
    const option = await searchParticipant(email);

    // Kept in the Paid By list permanently, since the payer need not be a participant.
    if (option) {
      setPaidByCandidateIds(prev => (prev.includes(option.value) ? prev : [...prev, option.value]));
    }

    return option;
  };

  return (
    <form action={formAction}>
      <div className="rounded-md bg-gray-50 p-4 md:p-6">
        <div className="mb-4">
          <label htmlFor="description" className="mb-3 block text-sm font-medium">
            Expense Description
          </label>
          <input
            id="description"
            name="description"
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="Enter expense description"
            className={`peer block w-full rounded-md border py-2 pl-3 text-sm outline-2 placeholder:text-gray-500 ${
              formState?.description
                ? 'border-red-500 bg-red-50 outline-red-500'
                : 'border-gray-200 outline-gray-200'
            }`}
            aria-describedby="description-error"
          />
          {formState?.description ? <ErrorMessage field="description-error" error={formState.description} /> : null}
        </div>

        <div className="mb-4">
          <label htmlFor="amount" className="mb-2 block text-sm font-medium">
            Expense Amount
          </label>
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
          {formState?.amount ? <ErrorMessage field="amount-error" error={formState.amount} /> : null}
        </div>

        <ParticipantsField
          options={participantsOptions}
          value={selectedParticipants}
          onChange={setSelectedParticipants}
          filterOptions={filterOptions}
          isSearching={isSearching}
          error={formState?.participants}
        />

        <StrategyField
          value={strategy}
          onChange={(nextStrategy) => {
            setStrategy(nextStrategy);
            setSplitInputs({});
          }}
          error={formState?.strategy}
        />

        {strategy !== SplitStrategy.EQUAL ? (
          <SplitAmountFields
            participants={selectedParticipants}
            splitInputs={splitInputs}
            onChange={(userId, value) => setSplitInputs(prev => ({ ...prev, [userId]: value }))}
            isPercentStrategy={strategy === SplitStrategy.PERCENT}
            totalAmount={totalAmount === '' ? NaN : Number(totalAmount)}
            error={formState?.amountOwnedPerParticipant}
          />
        ) : null}

        <div className="mb-4">
          {/* Not a native control, so the visible label is associated by id, not `for`. */}
          <span id="paidBy-label" className="mb-3 block text-sm font-medium">
            Paid By
          </span>
          <PayerSelect
            labelledBy="paidBy-label"
            options={paidByOptions}
            value={paidById}
            onChange={setPaidById}
            onSearch={handlePayerSearch}
            hasError={!!formState?.paidById}
          />
          {formState?.paidById ? <ErrorMessage field="paidById-error" error={formState.paidById} /> : null}
        </div>
      </div>

      <div className="mt-6 flex flex-col gap-4">
        <ExpenseErrorBanner formState={formState} isEditing={!!initialExpense} />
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
