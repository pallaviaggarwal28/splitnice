'use server';

import { signIn } from '@/auth';
import { AuthError } from 'next-auth';
import { signupUser, searchUserByEmail, createUserExpense, updateUserExpense, deleteUserExpense, settleUpExpense } from './data';
import { redirect } from 'next/navigation'
import { z } from 'zod'
import { revalidateTag } from 'next/cache'
import { ExpenseFormState, SplitStrategy } from './definitions';

const ExpenseValidationSchema = z.object({
  description: z.string().min(1, { error: "Description is required" }),
  amount: z.number({ error: "Amount is required" }).gt(0, { error: "Please enter a valid amount" }),
  participants: z.array(z.string()).min(1, { error: "Minimum 1 participant required" }),
  strategy: z.enum(SplitStrategy, { error: "Split Strategy is required." }),
  paidBy: z.string({ error: "PaidBy is required." }).min(1, { error: "PaidBy is required." })
})

const SPLIT_INPUT_PREFIX = 'split-'

const round = (value: number) => Math.round(value * 100) / 100

function readSplitInputs(formData: FormData): Record<string, number> {
  const splitInputs: Record<string, number> = {}
  for (const [key, value] of formData.entries()) {
    if (key.startsWith(SPLIT_INPUT_PREFIX)) {
      splitInputs[key.slice(SPLIT_INPUT_PREFIX.length)] = Number(value)
    }
  }
  return splitInputs
}

// Equal splits are derived by the backend from the total amount, so nothing is sent.
// Exact splits must add up to the total amount, percent splits must add up to 100.
function buildAmountOwnedPerParticipant(
  strategy: SplitStrategy,
  participants: string[],
  totalAmount: number,
  formData: FormData,
): { values: Record<string, number>; errors?: never } | { values?: never; errors: string[] } {
  if (strategy === SplitStrategy.EQUAL) {
    return { values: {} }
  }

  const splitInputs = readSplitInputs(formData)
  const values: Record<string, number> = {}

  for (const participant of participants) {
    const value = splitInputs[participant]
    if (value == null || Number.isNaN(value) || value <= 0) {
      return { errors: ['Enter a value greater than 0 for every participant.'] }
    }
    values[participant] = value
  }

  const sum = round(Object.values(values).reduce((total, value) => total + value, 0))

  if (strategy === SplitStrategy.PERCENT && Math.abs(sum - 100) > 0.01) {
    return { errors: [`Percentages must add up to 100. They currently add up to ${sum}.`] }
  }
  if (strategy === SplitStrategy.EXACT && Math.abs(sum - round(totalAmount)) > 0.01) {
    return { errors: [`Amounts must add up to ${round(totalAmount)}. They currently add up to ${sum}.`] }
  }
  return { values }
}

export async function authenticate(_prevState: string | undefined, formData: FormData,) {
  try {
    await signIn('credentials', formData);
  } catch (error) {
    if (error instanceof AuthError) {
      switch (error.type) {
        case 'CredentialsSignin':
          return 'Invalid credentials.';
        default:
          return 'Something went wrong.';
      }
    }
    throw error;
  }
}

export async function signup(_prevState: string | undefined, formData: FormData) {
  const [_data, error] = await signupUser(formData.get("name"), formData.get("email"), formData.get("password"))
  if (error) {
    if (error.statusCode === 409) {
      return "User already exists."
    } else if (error.statusCode === 400) {
      return "Bad request"
    } else {
      return 'Something went wrong.';
    }
  }
  redirect('/login')
}

export async function searchUser(email: string) {
  return await searchUserByEmail(email)
}

export async function createExpense(selectedParticipants: string[], _prevState: ExpenseFormState, formData: FormData): Promise<ExpenseFormState> {
  const amountInput = formData.get("amount")
  const fieldValidations = ExpenseValidationSchema.safeParse({
    description: formData.get("description"),
    amount: amountInput === null || amountInput === "" ? undefined : Number(amountInput),
    participants: selectedParticipants,
    strategy: formData.get("strategy"),
    paidBy: formData.get("paidBy")
  })
  if (!fieldValidations.success) {
    const fieldErrors = z.flattenError(fieldValidations.error).fieldErrors
    return { ...fieldErrors, error: "Please fix the validation errors below", errorType: 'validation' }
  }

  const createExpenseData = fieldValidations.data
  const split = buildAmountOwnedPerParticipant(
    createExpenseData.strategy,
    createExpenseData.participants,
    createExpenseData.amount,
    formData,
  )
  if (split.errors) {
    return { amountOwnedPerParticipant: split.errors, error: "Please fix the split amount errors below", errorType: 'validation' }
  }

  const createExpenseRequest = {
    "description": createExpenseData.description,
    "amount": createExpenseData.amount,
    "paidBy": createExpenseData.paidBy,
    "strategy": createExpenseData.strategy,
    "participants": createExpenseData.participants,
    "amountOwnedPerParticipant": split.values
  }
  const [data, error] = await createUserExpense(createExpenseRequest)
  if (error || data == null) {
    return {
      error: "Something went wrong while creating the expense. Please try again.",
      errorType: 'error'
    };
  }
  await revalidateDashboardData()
  redirect('/dashboard')
}

export async function revalidateDashboardData() {
  revalidateTag('participants', 'max')
  revalidateTag('expenses', 'max')
  revalidateTag('balance', 'max')
}

export async function updateExpense(
  expenseId: string,
  selectedParticipants: string[],
  _prevState: ExpenseFormState,
  formData: FormData,
): Promise<ExpenseFormState> {
  const amountInput = formData.get("amount")
  const fieldValidations = ExpenseValidationSchema.safeParse({
    description: formData.get("description"),
    amount: amountInput === null || amountInput === "" ? undefined : Number(amountInput),
    participants: selectedParticipants,
    strategy: formData.get("strategy"),
    paidBy: formData.get("paidBy")
  })
  if (!fieldValidations.success) {
    const fieldErrors = z.flattenError(fieldValidations.error).fieldErrors
    return { ...fieldErrors, error: "Please fix the validation errors below", errorType: 'validation' }
  }

  const updateExpenseData = fieldValidations.data
  const split = buildAmountOwnedPerParticipant(
    updateExpenseData.strategy,
    updateExpenseData.participants,
    updateExpenseData.amount,
    formData,
  )
  if (split.errors) {
    return { amountOwnedPerParticipant: split.errors, error: "Please fix the split amount errors below", errorType: 'validation' }
  }

  const updateExpenseRequest = {
    "description": updateExpenseData.description,
    "amount": updateExpenseData.amount,
    "paidBy": updateExpenseData.paidBy,
    "strategy": updateExpenseData.strategy,
    "participants": updateExpenseData.participants,
    "amountOwnedPerParticipant": split.values
  }
  const [data, error] = await updateUserExpense(expenseId, updateExpenseRequest)
  if (error || data == null) {
    return {
      error: "Failed to update expense. Please try again.",
      errorType: 'error'
    };
  }
  await revalidateDashboardData()
  redirect('/dashboard')
}

export async function deleteExpense(expenseId: string) {
  const [, error] = await deleteUserExpense(expenseId)
  if (error) {
    return
  }
  await revalidateDashboardData()
}

export async function settleUpBalance(
  fromUser: string,
  toUser: string,
  amount: number,
): Promise<{ success: boolean; error?: string; message?: string }> {
  const [data, error] = await settleUpExpense({
    fromUser,
    toUser,
    amount,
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
