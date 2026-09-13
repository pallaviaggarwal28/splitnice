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

  // Handle 404 (no expenses) - don't show section
  if (isNotFoundError(expensesError)) {
    return null;
  }

  // Handle other errors
  if (expensesError || !data) {
    return (
      <ErrorState
        message="Failed to load expenses"
        layout="inline"
      />
    );
  }

  const expenses = data ?? [];

  // No expenses to display
  if (expenses.length === 0) {
    return null;
  }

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
      <ExpenseTable expenses={expenses} variant="latest" />
    </div>
  );
}
