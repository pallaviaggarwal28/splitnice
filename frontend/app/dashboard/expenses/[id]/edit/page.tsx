import ExpenseForm from '@/app/ui/expenses/expense-form';
import Breadcrumbs from '@/app/ui/breadcrumbs';
import { updateExpense } from '@/app/lib/actions';
import { fetchExpenseById, getAllParticipants, getCurrentLoggedInUser } from '@/app/lib/data';
import { authErrorClassification } from '@/app/lib/errors';
import SessionExpired from '@/app/ui/common/session-expired';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';

export function generateStaticParams() {
  return [{ id: "placeholder" }];
}

export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  const [expense, expenseError] = await fetchExpenseById(id);
  const [allParticipants, participantsError] = await getAllParticipants();
  const [currentLoggedInUser, userError] = await getCurrentLoggedInUser();

  // Checked before notFound(), so a lapsed session is not reported as a missing
  // expense. expenseError is deliberately not classified: a 403 there means the user
  // is not a party to this expense, which is a genuine authorisation failure.
  if (authErrorClassification(userError)) {
    return <SessionExpired />;
  }

  if (expenseError || !expense || participantsError || !allParticipants || userError || !currentLoggedInUser) {
    notFound();
  }

  const updateExpenseWithId = updateExpense.bind(null, id);

  return (
    <main>
      <Breadcrumbs
        breadcrumbs={[
          { label: 'Dashboard', href: '/dashboard' },
          { label: 'Expenses', href: '/dashboard/expenses' },
          {
            label: 'Edit Expense',
            href: `/dashboard/expenses/${id}/edit`,
            active: true,
          },
        ]}
      />
      <Suspense>
        <ExpenseForm
          participants={allParticipants}
          currentUserId={currentLoggedInUser.id}
          action={updateExpenseWithId}
          submitLabel="Save Changes"
          initialExpense={expense}
        />
      </Suspense>
    </main>
  );
}
