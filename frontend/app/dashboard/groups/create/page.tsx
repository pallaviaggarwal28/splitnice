import { Suspense } from 'react';
import Breadcrumbs from '@/app/ui/breadcrumbs';
import GroupForm from '@/app/ui/groups/group-form';
import { createNewGroup } from '@/app/lib/actions/group-actions';
import { getAllParticipants } from '@/app/lib/api/user-api';
import { authErrorClassification } from '@/app/lib/errors';
import SessionExpired from '@/app/ui/common/session-expired';

export default async function Page() {
  const [allParticipants, participantsError] = await getAllParticipants();

  if (authErrorClassification(participantsError) === 'unauthenticated') {
    return <SessionExpired />;
  }

  if (participantsError || allParticipants == null) {
    return <p className="mt-4 text-gray-400">Something went wrong while fetching data.</p>;
  }

  return (
    <main>
      <Breadcrumbs
        breadcrumbs={[
          { label: 'Dashboard', href: '/dashboard' },
          { label: 'Groups', href: '/dashboard/groups' },
          { label: 'Create Group', href: '/dashboard/groups/create', active: true },
        ]}
      />
      <Suspense>
        <GroupForm
          mode="create"
          participants={allParticipants}
          action={createNewGroup}
          submitLabel="Create Group"
          cancelHref="/dashboard/groups"
        />
      </Suspense>
    </main>
  );
}
