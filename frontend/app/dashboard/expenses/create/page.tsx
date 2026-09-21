import ExpenseForm from '@/app/ui/expenses/expense-form';
import Breadcrumbs from '@/app/ui/breadcrumbs';
import { createExpense } from '@/app/lib/actions';
import { getAllParticipants, getCurrentLoggedInUser } from '@/app/lib/data';
import { authErrorClassification } from '@/app/lib/errors';
import SessionExpired from '@/app/ui/common/session-expired';
import { Suspense } from 'react';

export default async function Page() {
  const [allParticipants, errorFetchingParticipants] = await getAllParticipants();
  const [currentLoggedInUser, errorFetchingLoggedInUser] = await getCurrentLoggedInUser();

  if (authErrorClassification(errorFetchingLoggedInUser)) {
    return <SessionExpired />;
  }

  if (allParticipants == null || errorFetchingParticipants || currentLoggedInUser == null || errorFetchingLoggedInUser) {
    return <p className="mt-4 text-gray-400">Something went wrong while fetching data.</p>;
  }
  return (
    <main>
      <Breadcrumbs
        breadcrumbs={[
          { label: 'Dashboard', href: '/dashboard' },
          { label: 'Expenses', href: '/dashboard/expenses' },
          {
            label: 'Create Expense',
            href: '/dashboard/expenses/create',
            active: true,
          },
        ]}
      />
      <Suspense>
        <ExpenseForm
          participants={allParticipants}
          currentUserId={currentLoggedInUser.id}
          action={createExpense}
          submitLabel="Create Expense"
        />
      </Suspense>
    </main>
  );
}
