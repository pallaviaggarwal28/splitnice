'use client';
import Link from 'next/link';
import { useState, useActionState, useMemo, useEffect, useRef } from 'react';
import { Button } from '@/app/ui/button';
import { BasicUserDetails, CURRENCY_OPTIONS, Currency, ExpenseCategory, ExpenseDetails, ExpenseFormState, GroupSummary, SplitStrategy } from '@/app/lib/definitions';
import { currencyFractionDigits } from '@/app/lib/money-utils';
import {
  deriveInitialValues,
  deriveSplitInputs,
  seedParticipantOptions,
} from './expense-form-values';
import { ParticipantOption, toParticipantOption } from '@/app/ui/common/participant-option';
import { getGroupParticipants } from '@/app/lib/actions/group-actions';
import { useParticipantSearch } from '@/app/ui/common/use-participant-search';
import ParticipantMultiSelect from '@/app/ui/common/participant-multi-select';
import StrategyField from './strategy-field';
import SplitAmountFields from './split-amount-fields';
import PayerSelect from './payer-select';
import FormErrorBanner from '@/app/ui/common/form-error-banner';
import ErrorMessage from '@/app/ui/common/error-message';
import { CATEGORY_SELECT_OPTIONS, categoryMeta } from './category-meta';

interface ExpenseFormProps {
  participants: BasicUserDetails[];
  currentUserId: string;
  action: (selectedParticipants: string[], paidById: string, _prevState: ExpenseFormState, formData: FormData) => Promise<ExpenseFormState>;
  submitLabel: string;
  initialExpense?: ExpenseDetails;
  /** Active groups the user belongs to. Archived ones are excluded: they are read-only. */
  groups?: GroupSummary[];
  /** Preselected group, for the "Add an expense" link on a group's own page. */
  defaultGroupId?: string;
}

export default function ExpenseForm({
  participants,
  currentUserId,
  action,
  submitLabel,
  initialExpense,
  groups = [],
  defaultGroupId,
}: ExpenseFormProps) {
  const knownOptions = useMemo<ParticipantOption[]>(
    () => seedParticipantOptions(participants, initialExpense),
    [participants, initialExpense],
  );

  const initialValues = useMemo(
    () => deriveInitialValues(currentUserId, knownOptions, initialExpense, defaultGroupId),
    [currentUserId, knownOptions, initialExpense, defaultGroupId],
  );

  const [selectedParticipants, setSelectedParticipants] = useState<ParticipantOption[]>(
    knownOptions.filter(o => initialValues.participants.includes(o.value)),
  );
  const [strategy, setStrategy] = useState<SplitStrategy>(initialValues.strategy);
  const [totalAmount, setTotalAmount] = useState<string>(initialValues.amount);
  const [currency, setCurrency] = useState<Currency>(initialValues.currency);
  const [category, setCategory] = useState<ExpenseCategory>(initialValues.category);
  const [splitInputs, setSplitInputs] = useState<Record<string, string>>(initialValues.splitInputs);
  const [paidById, setPaidById] = useState<string>(initialValues.paidById);
  const [description, setDescription] = useState<string>(initialValues.description);
  const [groupId, setGroupId] = useState<string>(initialValues.groupId);
  // Users found through the Paid By search. Held separately so they stay in that
  // dropdown after the selection moves elsewhere - the payer need not be a
  // participant, so nothing else would keep them there.
  const [paidByCandidateIds, setPaidByCandidateIds] = useState<string[]>([]);
  // Members of the selected group. Held separately from the server-sent options
  // because they are not on the user's balance sheet until they share an expense, so
  // nothing else would put them in either dropdown.
  const [groupMemberOptions, setGroupMemberOptions] = useState<ParticipantOption[]>([]);
  // Which of the current selections the group put there, so switching group can take
  // them back out without touching anyone the user chose by hand.
  const [groupAddedIds, setGroupAddedIds] = useState<string[]>([]);
  const [isLoadingGroupMembers, setIsLoadingGroupMembers] = useState(false);

  const { options: participantsOptions, isSearching, searchParticipant, filterOptions, reset: resetSearch } =
    useParticipantSearch(knownOptions);

  // Everything the participant picker may offer: the balance sheet, anyone found by
  // email, and the selected group's members.
  const availableOptions = useMemo(
    () => [...new Map(
      [...participantsOptions, ...groupMemberOptions].map(option => [option.value, option]),
    ).values()],
    [participantsOptions, groupMemberOptions],
  );

  const paidByOptions = useMemo(() => {
    const candidates = [
      ...selectedParticipants,
      ...availableOptions.filter(o => paidByCandidateIds.includes(o.value)),
      // The payer need not be a participant, so the whole group stays on offer even
      // if some members were unticked.
      ...groupMemberOptions,
    ];

    const paidByOption = availableOptions.find(o => o.value === paidById);
    if (paidByOption) {
      candidates.unshift(paidByOption);
    }

    return [...new Map(candidates.map(option => [option.value, option])).values()];
  }, [selectedParticipants, paidById, availableOptions, paidByCandidateIds, groupMemberOptions]);

  // Participants and the payer are bound as arguments rather than read from FormData,
  // since neither is a native form control.
  const actionWithSelections = useMemo(
    () => action.bind(null, selectedParticipants.map(p => p.value), paidById),
    [action, selectedParticipants, paidById],
  );

  const [formState, formAction, isPending] = useActionState(actionWithSelections, { success: false });

  const groupOptions = useMemo(() => {
    const options = groups.map(group => ({ id: group.id, name: group.name }));

    // The expense's own group may be missing from the list - most often because the
    // user has since left it, since leaving only requires being settled and does not
    // remove them from past expenses. Without it the select would fall back to its
    // first option, "No group", and an unrelated edit would silently detach the
    // expense. (An *archived* group cannot reach this form at all: its ledger is
    // frozen and the edit page refuses before rendering.)
    if (initialExpense?.groupId && !options.some(option => option.id === initialExpense.groupId)) {
      options.push({ id: initialExpense.groupId, name: initialExpense.groupName ?? 'Current group' });
    }

    return options;
  }, [groups, initialExpense]);

  const amountDecimalPlaces = currencyFractionDigits(currency);
  const amountStep = amountDecimalPlaces === 0 ? '1' : `0.${'0'.repeat(amountDecimalPlaces - 1)}1`;

  const resetToInitialValues = () => {
    resetSearch();
    setPaidByCandidateIds([]);
    setGroupMemberOptions([]);
    setGroupAddedIds([]);
    setSelectedParticipants(knownOptions.filter(o => initialValues.participants.includes(o.value)));
    setSplitInputs(initialValues.splitInputs);
    setTotalAmount(initialValues.amount);
    setCurrency(initialValues.currency);
    setCategory(initialValues.category);
    setStrategy(initialValues.strategy);
    setDescription(initialValues.description);
    setPaidById(initialValues.paidById);
    setGroupId(initialValues.groupId);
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
      deriveSplitInputs(initialExpense.amountOwnedPerParticipant, strategy, totalAmount, currency),
    );
  }, [strategy, initialExpense, totalAmount, currency]);

  // The live selection, readable from the async group fetch below. Reading the state
  // variable there would see whatever it held when the change handler was created,
  // discarding anything ticked while the members were loading.
  const selectedParticipantsRef = useRef(selectedParticipants);
  useEffect(() => {
    selectedParticipantsRef.current = selectedParticipants;
  }, [selectedParticipants]);

  // Identifies the group whose members are currently wanted, so a slow response for a
  // group the user has already switched away from is discarded instead of repopulating
  // the form with the wrong people.
  const pendingGroupRef = useRef<string>(initialValues.groupId);

  /**
   * Filing an expense under a group means everyone on it must be a member, so picking
   * one pre-fills the participants with exactly that membership. People chosen by hand
   * are kept: only the previous group's own additions are withdrawn.
   */
  const handleGroupChange = async (nextGroupId: string) => {
    setGroupId(nextGroupId);
    pendingGroupRef.current = nextGroupId;

    // Withdraw the previous group's members immediately, so the list never shows two
    // groups' memberships at once while the new one loads.
    const withoutPreviousGroup = selectedParticipantsRef.current.filter(
      option => !groupAddedIds.includes(option.value),
    );
    setSelectedParticipants(withoutPreviousGroup);
    setGroupMemberOptions([]);
    setGroupAddedIds([]);

    // The payer may have been a member of the group just left. Falling back to the
    // current user matches what a blank form starts with, rather than leaving the
    // dropdown pointing at someone no longer on offer.
    if (paidById && !withoutPreviousGroup.some(option => option.value === paidById)
        && !paidByCandidateIds.includes(paidById)) {
      setPaidById(currentUserId);
    }

    await loadGroupMembers(nextGroupId, { autoSelect: true });
  };

  /**
   * Pull a group's membership into the participant and Paid By lists.
   *
   * `autoSelect` is what separates the two callers. Choosing a group is an intent to
   * split with everyone in it, so the members are ticked. Merely *opening* an expense
   * that already belongs to one is not: its participants are whatever was saved, and
   * silently adding the rest of the group would rewrite the split on save. They are
   * still loaded as options, so the payer can be a member who owes nothing.
   */
  const loadGroupMembers = async (nextGroupId: string, { autoSelect }: { autoSelect: boolean }) => {
    if (!nextGroupId) {
      return;
    }

    setIsLoadingGroupMembers(true);
    try {
      const members = await getGroupParticipants(nextGroupId);
      if (pendingGroupRef.current !== nextGroupId) {
        return;
      }

      const memberOptions = members.map(toParticipantOption);
      setGroupMemberOptions(memberOptions);

      if (!autoSelect) {
        return;
      }

      const alreadySelected = new Set(
        selectedParticipantsRef.current.map(option => option.value),
      );
      setGroupAddedIds(
        memberOptions
          .filter(option => !alreadySelected.has(option.value))
          .map(option => option.value),
      );
      setSelectedParticipants(previous => [
        ...new Map(
          [...previous, ...memberOptions].map(option => [option.value, option]),
        ).values(),
      ]);
    } finally {
      if (pendingGroupRef.current === nextGroupId) {
        setIsLoadingGroupMembers(false);
      }
    }
  };

  // A group can be selected before the user ever touches the control: the edit page
  // opens on the expense's own group, and "Add an expense" from a group page arrives
  // with it preselected. Neither fires onChange, so the members are loaded here.
  const hasLoadedInitialGroup = useRef(false);
  useEffect(() => {
    if (hasLoadedInitialGroup.current || !initialValues.groupId) {
      return;
    }
    hasLoadedInitialGroup.current = true;
    // Only the create-with-a-preselected-group case is an intent to split with the
    // whole group; opening an existing expense must leave its participants alone.
    loadGroupMembers(initialValues.groupId, { autoSelect: !initialExpense });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialValues.groupId, initialExpense]);

  const handlePayerSearch = async (email: string): Promise<ParticipantOption | null> => {
    const option = await searchParticipant(email);

    // Kept in the Paid By list permanently, since the payer need not be a participant.
    if (option) {
      setPaidByCandidateIds(prev => (prev.includes(option.value) ? prev : [...prev, option.value]));
    }

    return option;
  };

  // Mirrors the selected category inside the closed select, which cannot render one.
  const CategoryIcon = categoryMeta(category).icon;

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

        {/* Sits next to the description because the two answer complementary questions:
            the description says what this was, the category says what kind it was. */}
        <div className="mb-4">
          <label htmlFor="category" className="mb-2 block text-sm font-medium">
            Category
          </label>
          <div className="relative">
            <select
              id="category"
              name="category"
              value={category}
              onChange={(event) => setCategory(event.target.value as ExpenseCategory)}
              className={`block w-full cursor-pointer rounded-md border py-2 pl-10 text-sm outline-2 ${
                formState?.category
                  ? 'border-red-500 bg-red-50 outline-red-500'
                  : 'border-gray-200 outline-gray-200'
              }`}
              aria-describedby="category-error"
            >
              {CATEGORY_SELECT_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
            <CategoryIcon className="pointer-events-none absolute top-1/2 left-3 h-[18px] w-[18px] -translate-y-1/2 text-gray-500" />
          </div>
          {formState?.category ? <ErrorMessage field="category-error" error={formState.category} /> : null}
        </div>

        {groupOptions.length > 0 ? (
          <div className="mb-4">
            <label htmlFor="groupId" className="mb-2 block text-sm font-medium">
              Group <span className="text-gray-500">(optional)</span>
            </label>
            <select
              id="groupId"
              name="groupId"
              value={groupId}
              onChange={(event) => handleGroupChange(event.target.value)}
              disabled={isLoadingGroupMembers}
              className={`block w-full rounded-md border py-2 pl-3 text-sm outline-2 ${
                formState?.groupId
                  ? 'border-red-500 bg-red-50 outline-red-500'
                  : 'border-gray-200 outline-gray-200'
              }`}
              aria-describedby="groupId-error"
            >
              <option value="">No group</option>
              {groupOptions.map((group) => (
                <option key={group.id} value={group.id}>
                  {group.name}
                </option>
              ))}
            </select>
            {/* Filing an expense under a group requires everyone on it to be a member,
                which only the backend can check - it rejects the save and says so. */}
            <p className="mt-2 text-xs text-gray-500" aria-live="polite">
              {isLoadingGroupMembers
                ? 'Adding the group members...'
                : 'Everyone on the expense must be a member of the group. Picking a group selects its members for you.'}
            </p>
            {formState?.groupId ? <ErrorMessage field="groupId-error" error={formState.groupId} /> : null}
          </div>
        ) : null}

        <div className="mb-4">
          <label htmlFor="amount" className="mb-2 block text-sm font-medium">
            Expense Amount
          </label>
          {/* An expense is denominated in one currency and never converted, so the
              currency sits with the amount rather than in a separate section. */}
          <div className="flex gap-2">
            <select
              id="currency"
              name="currency"
              value={currency}
              onChange={(event) => setCurrency(event.target.value as Currency)}
              aria-label="Currency"
              className={`block w-28 shrink-0 rounded-md border py-2 pl-3 text-sm outline-2 ${
                formState?.currency
                  ? 'border-red-500 bg-red-50 outline-red-500'
                  : 'border-gray-200 outline-gray-200'
              }`}
              aria-describedby="currency-error"
            >
              {CURRENCY_OPTIONS.map((code) => (
                <option key={code} value={code}>
                  {code}
                </option>
              ))}
            </select>
            <input
              id="amount"
              name="amount"
              type="number"
              // Currencies with no minor unit step in whole units, so the field itself
              // refuses decimals that could never be paid.
              step={amountStep}
              min="0"
              value={totalAmount}
              onChange={(event) => setTotalAmount(event.target.value)}
              placeholder="Enter expense amount"
              className={`peer block w-full rounded-md border py-2 pl-3 text-sm outline-2 placeholder:text-gray-500 ${
                formState?.amount
                  ? 'border-red-500 bg-red-50 outline-red-500'
                  : 'border-gray-200 outline-gray-200'
              }`}
              aria-describedby="amount-error"
            />
          </div>
          {formState?.currency ? <ErrorMessage field="currency-error" error={formState.currency} /> : null}
          {formState?.amount ? <ErrorMessage field="amount-error" error={formState.amount} /> : null}
        </div>

        <ParticipantMultiSelect
          id="participants"
          label="Choose participants"
          placeholder="Select participants"
          options={availableOptions}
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
            totalAmount={totalAmount}
            currency={currency}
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
        <FormErrorBanner
          error={formState.error}
          errorType={formState.errorType}
          fatalNotice={
            initialExpense
              ? 'The form has been reset to the original values. Please try again.'
              : 'The form has been cleared. Please try again.'
          }
        />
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
