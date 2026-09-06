'use client';

import Link from 'next/link';
import { use } from 'react';
import { BasicUserDetails, ExpenseDetails } from '@/app/lib/definitions';
import { ApiError, isNotFoundError } from '@/app/lib/errors';
import { lusitana } from '@/app/ui/fonts';
import { ErrorState } from '@/app/ui/common/error-state';
import ExpenseTable from '@/app/ui/expenses/expense-table';

interface LatestExpenseDetailsProps {
  participants: Promise<[BasicUserDetails[] | null, ApiError | null]>;
  expenseDetails: Promise<[ExpenseDetails[] | null, ApiError | null]>;
}

export default function LatestExpenseDetails({
  participants,
  expenseDetails,
}: LatestExpenseDetailsProps) {
  const [allParticipants, participantsError] = use(participants);
  const [data, expensesError] = use(expenseDetails);

  // Handle participants fetch error
  if (!allParticipants || participantsError) {
    return (
      <ErrorState
        message="Failed to load participants data"
        layout="inline"
      />
    );
  }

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
      <ExpenseTable
        expenses={expenses}
        participants={allParticipants}
        variant="latest"
      />
    </div>
  );
}
