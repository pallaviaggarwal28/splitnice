'use server';

import { createUserExpense, updateUserExpense, deleteUserExpense, settleUpExpense, fetchSettlementImpact } from '../api/expense-api';
import { redirect } from 'next/navigation'
import { z } from 'zod'
import { revalidateTag } from 'next/cache'
import { Currency, ExpenseFormState, Money, SettlementImpact, SplitStrategy } from '../definitions';
import { ApiError, isUnrecoverableError } from '../errors';
import { currencyFractionDigits, formatMoney, fromMinorUnits, toMinorUnits } from '../money-utils';
import { ExpenseValidationSchema, VALIDATION_ERROR_MESSAGE } from '../validation-schemas';
import { revalidateDashboardData } from './cache-actions';

const SPLIT_INPUT_PREFIX = 'split-'

// Percentages are their own scale, independent of the currency: two decimal places,
// matching what the form accepts.
const PERCENT_DECIMAL_PLACES = 2

/**
 * A decimal string as an exact integer on the given scale.
 *
 * Money and percentages are both kept as the string the user typed and compared as
 * integers, because a sum of IEEE doubles is not reliably equal to the total it should
 * match - which is what the old `Math.abs(sum - total) > 0.01` tolerances were working
 * around. On an integer scale the check is simply equality.
 */
function toScaledInteger(value: string, decimalPlaces: number): number {
  const parsed = Number(value)
  if (!Number.isFinite(parsed)) return NaN
  return Math.round(parsed * 10 ** decimalPlaces)
}

function readSplitInputs(formData: FormData): Record<string, string> {
  const splitInputs: Record<string, string> = {}
  for (const [key, value] of formData.entries()) {
    if (key.startsWith(SPLIT_INPUT_PREFIX)) {
      splitInputs[key.slice(SPLIT_INPUT_PREFIX.length)] = String(value)
    }
  }
  return splitInputs
}

/**
 * Reject an amount finer than its currency can be paid in.
 *
 * Silently rounding 100.4 JPY to 100 would change what the user asked for without
 * telling them, and the backend would then disagree with the figure they typed.
 */
function amountPrecisionError(amount: Money, currency: Currency): string | null {
  const decimalPlaces = currencyFractionDigits(currency)
  const [, fraction = ''] = amount.trim().split('.')

  if (fraction.length <= decimalPlaces) return null

  return decimalPlaces === 0
    ? `${currency} amounts must be whole numbers.`
    : `${currency} amounts can have at most ${decimalPlaces} decimal places.`
}

// Equal splits are derived by the backend from the total amount, so nothing is sent.
// Exact splits must add up to the total amount, percent splits must add up to 100.
// Keys are user ids, matching the `split-<userId>` inputs rendered by the form.
function buildAmountOwnedPerParticipant(
  strategy: SplitStrategy,
  participantIds: string[],
  totalAmount: Money,
  currency: Currency,
  formData: FormData,
): { values: Record<string, Money>; errors?: never } | { values?: never; errors: string[] } {
  if (strategy === SplitStrategy.EQUAL) {
    return { values: {} }
  }

  const splitInputs = readSplitInputs(formData)
  const values: Record<string, Money> = {}
  const decimalPlaces = strategy === SplitStrategy.PERCENT
    ? PERCENT_DECIMAL_PLACES
    : currencyFractionDigits(currency)
  let scaledSum = 0

  for (const participantId of participantIds) {
    const rawValue = splitInputs[participantId]
    const scaledValue = rawValue == null ? NaN : toScaledInteger(rawValue, decimalPlaces)
    if (Number.isNaN(scaledValue) || scaledValue <= 0) {
      return { errors: ['Enter a value greater than 0 for every participant.'] }
    }
    scaledSum += scaledValue
    // Sent on in the canonical form rather than as typed, so the backend receives
    // "33.30" rather than "33.3" and never has to guess the intended precision.
    values[participantId] = (scaledValue / 10 ** decimalPlaces).toFixed(decimalPlaces)
  }

  if (strategy === SplitStrategy.PERCENT) {
    const oneHundredPercent = 100 * 10 ** PERCENT_DECIMAL_PLACES
    if (scaledSum !== oneHundredPercent) {
      const enteredTotal = (scaledSum / 10 ** PERCENT_DECIMAL_PLACES).toFixed(PERCENT_DECIMAL_PLACES)
      return { errors: [`Percentages must add up to 100. They currently add up to ${enteredTotal}.`] }
    }
  }

  if (strategy === SplitStrategy.EXACT && scaledSum !== toMinorUnits(totalAmount, currency)) {
    const enteredTotal = fromMinorUnits(scaledSum, currency)
    return {
      errors: [
        `Amounts must add up to ${formatMoney(totalAmount, currency)}. ` +
        `They currently add up to ${formatMoney(enteredTotal, currency)}.`,
      ],
    }
  }

  return { values }
}

/**
 * Classify a failed expense request.
 *
 * A backend that refused a well-formed request explains why in `detail`, which
 * validateApiResponse has already put on `message`, so that is shown in preference to
 * the caller's generic fallback. Only a failure the user cannot act on is marked
 * 'fatal', which is what lets the form discard their input.
 */
function expenseRequestFailure(error: ApiError | null, fallbackMessage: string): ExpenseFormState {
  if (isUnrecoverableError(error)) {
    return { error: fallbackMessage, errorType: 'fatal' };
  }

  return { error: error?.message || fallbackMessage, errorType: 'rejected' };
}

export async function createExpense(selectedParticipantIds: string[], paidById: string, _prevState: ExpenseFormState, formData: FormData): Promise<ExpenseFormState> {
  const fieldValidations = ExpenseValidationSchema.safeParse({
    description: formData.get("description"),
    amount: formData.get("amount"),
    currency: formData.get("currency"),
    category: formData.get("category"),
    participants: selectedParticipantIds,
    strategy: formData.get("strategy"),
    paidById: paidById,
    groupId: formData.get("groupId") || undefined,
  })
  if (!fieldValidations.success) {
    const fieldErrors = z.flattenError(fieldValidations.error).fieldErrors
    return { ...fieldErrors, error: VALIDATION_ERROR_MESSAGE, errorType: 'validation' }
  }

  const createExpenseData = fieldValidations.data
  const precisionError = amountPrecisionError(createExpenseData.amount, createExpenseData.currency)
  if (precisionError) {
    return { amount: [precisionError], error: VALIDATION_ERROR_MESSAGE, errorType: 'validation' }
  }

  const split = buildAmountOwnedPerParticipant(
    createExpenseData.strategy,
    createExpenseData.participants,
    createExpenseData.amount,
    createExpenseData.currency,
    formData,
  )
  if (split.errors) {
    return { amountOwnedPerParticipant: split.errors, error: VALIDATION_ERROR_MESSAGE, errorType: 'validation' }
  }

  const createExpenseRequest = {
    "description": createExpenseData.description,
    "amount": createExpenseData.amount,
    "currency": createExpenseData.currency,
    "category": createExpenseData.category,
    "paidById": createExpenseData.paidById,
    "strategy": createExpenseData.strategy,
    "participants": createExpenseData.participants,
    "amountOwnedPerParticipant": split.values,
    // Null rather than omitted, so clearing the group on an update actually detaches
    // the expense instead of leaving the previous group in place.
    "groupId": createExpenseData.groupId ?? null
  }
  const [data, error] = await createUserExpense(createExpenseRequest)
  if (error || data == null) {
    return expenseRequestFailure(error, "Something went wrong while creating the expense. Please try again.");
  }
  await revalidateDashboardData()
  redirect('/dashboard')
}

export async function updateExpense(
  expenseId: string,
  selectedParticipantIds: string[],
  paidById: string,
  _prevState: ExpenseFormState,
  formData: FormData,
): Promise<ExpenseFormState> {
  const fieldValidations = ExpenseValidationSchema.safeParse({
    description: formData.get("description"),
    amount: formData.get("amount"),
    currency: formData.get("currency"),
    category: formData.get("category"),
    participants: selectedParticipantIds,
    strategy: formData.get("strategy"),
    paidById: paidById,
    groupId: formData.get("groupId") || undefined,
  })
  if (!fieldValidations.success) {
    const fieldErrors = z.flattenError(fieldValidations.error).fieldErrors
    return { ...fieldErrors, error: VALIDATION_ERROR_MESSAGE, errorType: 'validation' }
  }

  const updateExpenseData = fieldValidations.data
  const precisionError = amountPrecisionError(updateExpenseData.amount, updateExpenseData.currency)
  if (precisionError) {
    return { amount: [precisionError], error: VALIDATION_ERROR_MESSAGE, errorType: 'validation' }
  }

  const split = buildAmountOwnedPerParticipant(
    updateExpenseData.strategy,
    updateExpenseData.participants,
    updateExpenseData.amount,
    updateExpenseData.currency,
    formData,
  )
  if (split.errors) {
    return { amountOwnedPerParticipant: split.errors, error: VALIDATION_ERROR_MESSAGE, errorType: 'validation' }
  }

  const updateExpenseRequest = {
    "description": updateExpenseData.description,
    "amount": updateExpenseData.amount,
    "currency": updateExpenseData.currency,
    "category": updateExpenseData.category,
    "paidById": updateExpenseData.paidById,
    "strategy": updateExpenseData.strategy,
    "participants": updateExpenseData.participants,
    "amountOwnedPerParticipant": split.values,
    "groupId": updateExpenseData.groupId ?? null
  }
  const [data, error] = await updateUserExpense(expenseId, updateExpenseRequest)
  if (error || data == null) {
    return expenseRequestFailure(error, "Failed to update expense. Please try again.");
  }
  await revalidateDashboardData()
  redirect('/dashboard')
}

/**
 * Whether deleting or editing this expense would disturb a balance already settled.
 *
 * Exposed as an action because the delete confirmation lives in a client component and
 * needs this at the moment the dialog opens, not when the page was rendered. A failure
 * returns no entries rather than an error: the warning is advisory, and blocking a
 * deletion because an advisory lookup failed would be worse than not showing it.
 */
export async function getSettlementImpact(
  expenseId: string,
): Promise<SettlementImpact | null> {
  const [impact, error] = await fetchSettlementImpact(expenseId)
  if (error || !impact) {
    return null
  }
  return impact
}

export async function deleteExpense(
  expenseId: string,
): Promise<{ success: boolean; error?: string }> {
  const [, error] = await deleteUserExpense(expenseId)
  if (error) {
    // Deleting takes no user input, so there is nothing to preserve or discard - the
    // only thing that matters is whether the reason is worth showing. A refused
    // deletion is explained by the backend; a transport or server failure is not.
    return {
      success: false,
      error: isUnrecoverableError(error)
        ? "Something went wrong while deleting expense."
        : error.message || "Something went wrong while deleting expense.",
    }
  }
  await revalidateDashboardData()

  // Deliberately no redirect. Both places this is called from - the dashboard's
  // latest expenses and the all-expenses page - already show the list the row was
  // deleted from, so the only thing needed is for that list to be re-rendered.
  // Redirecting to the page the user is already on is a no-op for the router, which
  // left the stale row on screen; returning instead lets the revalidation above
  // travel back with the action response and refresh the route in place. It also
  // keeps the user's filters and page number, which a redirect discarded.
  return { success: true }
}

export async function settleUpBalance(
  fromUserId: string,
  toUserId: string,
  amount: Money,
  currency: Currency,
): Promise<{ success: boolean; error?: string; message?: string }> {
  const [data, error] = await settleUpExpense({
    fromUserId,
    toUserId,
    amount,
    currency,
  });

  if (error) {
    return {
      success: false,
      error: error.message || 'Failed to settle balance',
    };
  }

  if (data && data.success) {
    revalidateTag('balance', 'max');
    return {
      success: true,
      message: data.message,
    };
  }

  return {
    success: false,
    error: 'Settlement failed. Please try again.',
  };
}
