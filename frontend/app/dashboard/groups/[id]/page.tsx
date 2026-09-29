import { Suspense } from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArchiveBoxIcon } from '@heroicons/react/24/outline';
import Breadcrumbs from '@/app/ui/breadcrumbs';
import ExpenseTable from '@/app/ui/expenses/expense-table';
import GroupMembers from '@/app/ui/groups/group-members';
import ArchiveGroupButton from '@/app/ui/groups/archive-group-button';
import { EditGroup } from '@/app/ui/groups/group-buttons';
import { ExpenseTableSkeleton } from '@/app/ui/skeletons';
import { fetchGroupById } from '@/app/lib/api/group-api';
import { fetchExpensesForGroup } from '@/app/lib/api/expense-api';
import { getAllParticipants, getCurrentLoggedInUser } from '@/app/lib/api/user-api';
import { authErrorClassification } from '@/app/lib/errors';
import SessionExpired from '@/app/ui/common/session-expired';
import { formatDateToLocal } from '@/app/lib/date-utils';

export function generateStaticParams() {
  return [{ id: 'placeholder' }];
}

async function GroupExpenses({ groupId }: { groupId: string }) {
  const [expenses, expensesError] = await fetchExpensesForGroup(groupId);

  if (expensesError || expenses == null) {
    return (
      <p className="mt-4 text-gray-400">Something went wrong while fetching expenses.</p>
    );
  }

  return <ExpenseTable expenses={expenses} variant="full" />;
}

export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  const [group, groupError] = await fetchGroupById(id);
  const [currentUser, currentUserError] = await getCurrentLoggedInUser();

  // Checked before notFound(), so a lapsed session is not reported as a missing group.
  // groupError is deliberately not classified: the backend answers 404 for a group the
  // caller is not in, so that group ids cannot be probed, and that is a not-found here.
  if (authErrorClassification(currentUserError)) {
    return <SessionExpired />;
  }

  if (groupError || group == null || currentUserError || currentUser == null) {
    notFound();
  }

  const isArchived = !!group.archivedAt;

  // Only the add-members picker needs these, so the request is skipped when that
  // picker will not be offered.
  const [participants] = group.isAdmin && !isArchived
    ? await getAllParticipants()
    : [null];

  return (
    <main>
      <Breadcrumbs
        breadcrumbs={[
          { label: 'Dashboard', href: '/dashboard' },
          { label: 'Groups', href: '/dashboard/groups' },
          { label: group.name, href: `/dashboard/groups/${id}`, active: true },
        ]}
      />

      <section className="rounded-lg border border-gray-200 bg-white p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="text-lg font-semibold text-gray-900">{group.name}</h1>
              {isArchived ? (
                <span className="flex items-center gap-1 rounded-full bg-gray-100 px-2 py-0.5 text-xs text-gray-600">
                  <ArchiveBoxIcon className="h-3 w-3" />
                  Archived
                </span>
              ) : null}
            </div>
            {group.description ? (
              <p className="mt-2 text-sm text-gray-600">{group.description}</p>
            ) : null}
            <p className="mt-2 text-xs text-gray-400">
              Created {formatDateToLocal(group.createdDate)}
              {isArchived ? ` · archived ${formatDateToLocal(group.archivedAt!)}` : ''}
            </p>
          </div>
          {group.isAdmin && !isArchived ? (
            <div className="flex items-center gap-2">
              <EditGroup id={id} />
              <ArchiveGroupButton groupId={id} />
            </div>
          ) : null}
        </div>
        {isArchived ? (
          <p className="mt-4 rounded-md bg-gray-50 p-3 text-xs text-gray-500">
            This group is read-only. Its expenses stay on record, and any balance you
            have is settled from{' '}
            <Link href="/dashboard" className="font-medium text-blue-600 hover:underline">
              Balance Details
            </Link>{' '}
            as usual.
          </p>
        ) : null}
      </section>

      <div className="mt-6">
        <GroupMembers
          group={group}
          currentUserId={currentUser.id}
          participants={participants ?? []}
        />
      </div>

      <div className="mt-6">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-gray-900">Group expenses</h2>
          {isArchived ? null : (
            <Link
              href={`/dashboard/expenses/create?groupId=${id}`}
              className="text-sm font-medium text-blue-600 hover:underline"
            >
              Add an expense
            </Link>
          )}
        </div>
        {/*
          Deliberately no group total or balance. Balances are global - what one person
          owes another is a single number across every group and one-off expense between
          them - so a figure here would read as this group's debt and be wrong.
        */}
        <div className="mt-4 flow-root">
          <Suspense fallback={<ExpenseTableSkeleton />}>
            <GroupExpenses groupId={id} />
          </Suspense>
        </div>
      </div>
    </main>
  );
}
