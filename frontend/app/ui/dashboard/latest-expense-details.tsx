'use client';

import Link from 'next/link';
import { use } from 'react';
import { ExpenseDetails } from '@/app/lib/definitions';
import { ApiError, isNotFoundError } from '@/app/lib/errors';
import { lusitana } from '@/app/ui/fonts';
import { ErrorState } from '@/app/ui/common/error-state';
import ExpenseTable from '@/app/ui/expenses/expense-table';

interface LatestExpenseDetailsProps {
  expenseDetails: Promise<[ExpenseDetails[] | null, ApiError | null]>;
}

export default function LatestExpenseDetails({
  expenseDetails,
}: LatestExpenseDetailsProps) {
  const [data, expensesError] = use(expenseDetails);

  // A 404 means there are no expenses to list, which is an empty state rather than a
  // failure - the caller only renders this section for users who have had expenses.
  const hasNoExpenses = isNotFoundError(expensesError);

  if (!hasNoExpenses && (expensesError || !data)) {
    return (
      <ErrorState
        message="Failed to load expenses"
        layout="inline"
      />
    );
  }

  const expenses = data ?? [];

  return (
    <div className="w-full md:col-span-4">
      <div className="mb-4 flex items-center justify-between">
        <h2 className={`${lusitana.className} text-xl md:text-2xl`}>
          Latest Expenses
        </h2>
        <Link
          href="/dashboard/expenses"
          className="text-sm font-medium text-blue-600 hover:underline"
        >
          View all &rarr;
        </Link>
      </div>
      {expenses.length === 0 ? (
        // Reachable for a returning user who has removed every expense. Rendering
        // nothing would collapse the column and pull the balances across, which reads
        // as a fault rather than an empty list.
        <div className="flex grow flex-col items-center gap-3 rounded-xl bg-gray-50 px-6 py-10 text-center">
          <p className="text-sm text-gray-500">No expenses to show yet.</p>
          <Link
            href="/dashboard/expenses/create"
            className="flex h-10 items-center rounded-lg bg-blue-600 px-4 text-sm font-medium text-white transition-colors hover:bg-blue-700"
          >
            Create an expense
          </Link>
        </div>
      ) : (
        <ExpenseTable expenses={expenses} variant="latest" />
      )}
    </div>
  );
}
