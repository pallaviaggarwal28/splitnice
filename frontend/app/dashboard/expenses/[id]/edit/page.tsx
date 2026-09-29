import ExpenseForm from '@/app/ui/expenses/expense-form';
import Breadcrumbs from '@/app/ui/breadcrumbs';
import { updateExpense } from '@/app/lib/actions/expense-actions';
import { fetchExpenseById, fetchSettlementImpact } from '@/app/lib/api/expense-api';
import { getAllParticipants, getCurrentLoggedInUser } from '@/app/lib/api/user-api';
import { fetchMyGroups } from '@/app/lib/api/group-api';
import { authErrorClassification } from '@/app/lib/errors';
import SessionExpired from '@/app/ui/common/session-expired';
import SettlementImpactWarning from '@/app/ui/expenses/settlement-impact-warning';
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
  // Optional context, so a failure only means the selector is not offered.
  const [groups] = await fetchMyGroups();
  // Advisory: if this lookup fails the form still works, it simply says less.
  const [settlementImpact] = await fetchSettlementImpact(id);

  // Checked before notFound(), so a lapsed session is not reported as a missing
  // expense. expenseError is deliberately not classified: a 403 there means the user
  // is not a party to this expense, which is a genuine authorisation failure.
  if (authErrorClassification(userError)) {
    return <SessionExpired />;
  }

  if (expenseError || !expense || participantsError || !allParticipants || userError || !currentLoggedInUser) {
    notFound();
  }

  // Reachable by URL regardless of what the table offers, so the rule is re-checked
  // here. The backend refuses the save anyway; this stops the user filling in a form
  // that cannot be submitted.
  if (expense.groupArchived) {
    return (
      <main>
        <Breadcrumbs
          breadcrumbs={[
            { label: 'Dashboard', href: '/dashboard' },
            { label: 'Expenses', href: '/dashboard/expenses' },
            { label: 'Edit Expense', href: `/dashboard/expenses/${id}/edit`, active: true },
          ]}
        />
        <p className="mt-4 text-gray-500">
          {expense.groupName ?? 'This expense\u2019s group'} is archived, so this expense
          can no longer be changed or deleted. A group is only archived once everyone in
          it is settled up, and changing an expense now would reopen a balance that was
          already cleared.
        </p>
      </main>
    );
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
      {settlementImpact ? (
        <SettlementImpactWarning
          impact={settlementImpact}
          action="edit"
          className="mt-4"
        />
      ) : null}
      <Suspense>
        <ExpenseForm
          participants={allParticipants}
          currentUserId={currentLoggedInUser.id}
          action={updateExpenseWithId}
          submitLabel="Save Changes"
          initialExpense={expense}
          groups={groups ?? []}
        />
      </Suspense>
    </main>
  );
}
