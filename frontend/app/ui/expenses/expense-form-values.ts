import {
  BasicUserDetails,
  Currency,
  DEFAULT_CATEGORY,
  DEFAULT_CURRENCY,
  ExpenseCategory,
  ExpenseDetails,
  ExpenseOwnedPerParticipant,
  Money,
  SplitStrategy,
} from '@/app/lib/definitions';
import { toAmountInputValue, toMinorUnits } from '@/app/lib/money-utils';
import { ParticipantOption, toParticipantOption } from '@/app/ui/common/participant-option';

export type ExpenseFormValues = {
  description: string;
  amount: string;
  currency: Currency;
  category: ExpenseCategory;
  strategy: SplitStrategy;
  participants: string[];
  paidById: string;
  splitInputs: Record<string, string>;
  /** Empty string for "no group", matching the select's empty option. */
  groupId: string;
};

// Percentages are edited to two decimal places, whatever the currency's own precision.
const PERCENT_DECIMAL_PLACES = 2;

/**
 * Turns a stored expense back into the values the form edits. Percent splits are
 * stored as settled amounts, so they have to be inverted to recover the percentages
 * the user originally typed.
 */
export function deriveInitialValues(
  currentUserId: string,
  initialOptions: ParticipantOption[],
  initialExpense?: ExpenseDetails,
  /** Preselected group for a new expense, e.g. from a group's "Add an expense" link. */
  defaultGroupId?: string,
): ExpenseFormValues {
  if (!initialExpense) {
    const currentUserOption = initialOptions.find(o => o.value === currentUserId);
    return {
      description: '',
      amount: '',
      currency: DEFAULT_CURRENCY,
      category: DEFAULT_CATEGORY,
      strategy: SplitStrategy.EQUAL,
      participants: currentUserOption ? [currentUserId] : [],
      paidById: currentUserId,
      splitInputs: {},
      groupId: defaultGroupId ?? '',
    };
  }

  const strategy = (initialExpense.strategy as SplitStrategy) ?? SplitStrategy.EQUAL;
  const currency = initialExpense.currency ?? DEFAULT_CURRENCY;
  const expenseAmount = initialExpense.amount;

  return {
    description: initialExpense.description,
    // Normalised rather than passed through, so a stored "100" edits as "100.00" and
    // the number input is not handed a value with the wrong precision for its step.
    amount: toAmountInputValue(expenseAmount, currency),
    currency,
    // Falls back for an expense stored before categories existed, whose column
    // default the backend reports as OTHER anyway.
    category: initialExpense.category ?? DEFAULT_CATEGORY,
    strategy,
    participants: Object.keys(initialExpense.amountOwnedPerParticipant),
    paidById: initialExpense.paidById,
    splitInputs: deriveSplitInputs(
      initialExpense.amountOwnedPerParticipant,
      strategy,
      expenseAmount,
      currency,
    ),
    // The stored group wins over any preselection: editing an expense must not quietly
    // refile it because of how the user happened to arrive at the form.
    groupId: initialExpense.groupId ?? '',
  };
}

/**
 * amount = (percent / 100) * total, so percent = (amount / total) * 100.
 *
 * Done in minor units so the division starts from exact integers: the stored shares
 * are the amounts the backend allocated, and parsing them as floats first would make
 * the recovered percentages drift from what the user originally entered.
 */
export function deriveSplitInputs(
  amountOwnedPerParticipant: ExpenseOwnedPerParticipant,
  strategy: SplitStrategy,
  expenseAmount: Money,
  currency: Currency,
): Record<string, string> {
  const isPercentStrategy = strategy === SplitStrategy.PERCENT;
  const splitInputs: Record<string, string> = {};
  const totalMinorUnits = toMinorUnits(expenseAmount, currency);

  for (const [userId, amount] of Object.entries(amountOwnedPerParticipant)) {
    if (!isPercentStrategy) {
      splitInputs[userId] = toAmountInputValue(amount, currency);
      continue;
    }

    // A zero or unparseable total has no percentages to recover - leave the field
    // blank rather than showing the user an Infinity or a NaN.
    splitInputs[userId] = totalMinorUnits
      ? ((toMinorUnits(amount, currency) / totalMinorUnits) * 100).toFixed(PERCENT_DECIMAL_PLACES)
      : '';
  }

  return splitInputs;
}

export function seedParticipantOptions(
  allParticipants: BasicUserDetails[],
  initialExpense?: ExpenseDetails,
): ParticipantOption[] {
  const baseOptions = allParticipants.map(toParticipantOption);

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
      .map(toParticipantOption),
  ];
}
