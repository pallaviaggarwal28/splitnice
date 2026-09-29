import { Suspense } from 'react';
import { notFound } from 'next/navigation';
import Breadcrumbs from '@/app/ui/breadcrumbs';
import GroupForm from '@/app/ui/groups/group-form';
import { editGroup } from '@/app/lib/actions/group-actions';
import { fetchGroupById } from '@/app/lib/api/group-api';
import { authErrorClassification } from '@/app/lib/errors';
import SessionExpired from '@/app/ui/common/session-expired';

export function generateStaticParams() {
  return [{ id: 'placeholder' }];
}

export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  const [group, groupError] = await fetchGroupById(id);

  // Only 401 is classified: the backend answers 404 for a group the caller is not in,
  // so that group ids cannot be probed, and that is a not-found here too.
  if (authErrorClassification(groupError) === 'unauthenticated') {
    return <SessionExpired />;
  }

  if (groupError || group == null) {
    notFound();
  }

  // The backend refuses both of these outright. Catching them here means the user is
  // told why instead of filling in a form that cannot be saved.
  if (!group.isAdmin || group.archivedAt) {
    return (
      <main>
        <Breadcrumbs
          breadcrumbs={[
            { label: 'Dashboard', href: '/dashboard' },
            { label: 'Groups', href: '/dashboard/groups' },
            { label: group.name, href: `/dashboard/groups/${id}`, active: true },
          ]}
        />
        <p className="mt-4 text-gray-500">
          {group.archivedAt
            ? 'This group is archived and can no longer be edited.'
            : 'Only a group admin can edit this group.'}
        </p>
      </main>
    );
  }

  const editGroupWithId = editGroup.bind(null, id);

  return (
    <main>
      <Breadcrumbs
        breadcrumbs={[
          { label: 'Dashboard', href: '/dashboard' },
          { label: 'Groups', href: '/dashboard/groups' },
          { label: group.name, href: `/dashboard/groups/${id}` },
          { label: 'Edit', href: `/dashboard/groups/${id}/edit`, active: true },
        ]}
      />
      <Suspense>
        <GroupForm
          mode="edit"
          action={editGroupWithId}
          submitLabel="Save Changes"
          cancelHref={`/dashboard/groups/${id}`}
          initialGroup={group}
        />
      </Suspense>
    </main>
  );
}
