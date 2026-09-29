import ExpenseForm from '@/app/ui/expenses/expense-form';
import Breadcrumbs from '@/app/ui/breadcrumbs';
import { createExpense } from '@/app/lib/actions/expense-actions';
import { getAllParticipants, getCurrentLoggedInUser } from '@/app/lib/api/user-api';
import { fetchMyGroups } from '@/app/lib/api/group-api';
import { authErrorClassification } from '@/app/lib/errors';
import SessionExpired from '@/app/ui/common/session-expired';
import { Suspense } from 'react';

export default async function Page({
  searchParams,
}: {
  searchParams?: Promise<{ groupId?: string }>;
}) {
  const resolvedParams = await searchParams;
  const [allParticipants, errorFetchingParticipants] = await getAllParticipants();
  const [currentLoggedInUser, errorFetchingLoggedInUser] = await getCurrentLoggedInUser();
  // Groups are optional context for the expense, so a failure here is not fatal: the
  // selector is simply not offered rather than blocking the whole form.
  const [groups] = await fetchMyGroups();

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
          groups={groups ?? []}
          defaultGroupId={resolvedParams?.groupId}
        />
      </Suspense>
    </main>
  );
}
