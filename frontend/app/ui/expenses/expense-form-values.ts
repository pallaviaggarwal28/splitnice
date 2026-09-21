import { Option } from 'react-multi-select-component';
import { BasicUserDetails, ExpenseDetails, SplitStrategy } from '@/app/lib/definitions';

export type ParticipantOption = Option & {
  key: string;
  // Kept alongside the id so participants stay searchable by email, since `value`
  // is now an opaque user id that a user would never type.
  email: string | null;
};

export type ExpenseFormValues = {
  description: string;
  amount: string;
  strategy: SplitStrategy;
  participants: string[];
  paidById: string;
  splitInputs: Record<string, string>;
};

export const round = (value: number) => Math.round(value * 100) / 100;

/**
 * Turns a stored expense back into the values the form edits. Percent splits are
 * stored as settled amounts, so they have to be inverted to recover the percentages
 * the user originally typed.
 */
export function deriveInitialValues(
  currentUserId: string,
  initialOptions: ParticipantOption[],
  initialExpense?: ExpenseDetails,
): ExpenseFormValues {
  if (!initialExpense) {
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

  const strategy = (initialExpense.strategy as SplitStrategy) ?? SplitStrategy.EQUAL;
  const expenseAmount = initialExpense.amount;

  return {
    description: initialExpense.description,
    amount: String(expenseAmount),
    strategy,
    participants: Object.keys(initialExpense.amountOwnedPerParticipant),
    paidById: initialExpense.paidById,
    splitInputs: deriveSplitInputs(initialExpense.amountOwnedPerParticipant, strategy, expenseAmount),
  };
}

/**
 * amount = (percent / 100) * total, so percent = (amount / total) * 100.
 */
export function deriveSplitInputs(
  amountOwnedPerParticipant: Record<string, number>,
  strategy: SplitStrategy,
  expenseAmount: number,
): Record<string, string> {
  const isPercentStrategy = strategy === SplitStrategy.PERCENT;
  const splitInputs: Record<string, string> = {};

  for (const [userId, amount] of Object.entries(amountOwnedPerParticipant)) {
    splitInputs[userId] = isPercentStrategy
      ? String(round((amount / expenseAmount) * 100))
      : String(amount);
  }

  return splitInputs;
}

export function seedParticipantOptions(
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
