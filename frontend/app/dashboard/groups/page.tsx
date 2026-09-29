import { Suspense } from 'react';
import Link from 'next/link';
import Breadcrumbs from '@/app/ui/breadcrumbs';
import GroupList from '@/app/ui/groups/group-list';
import { CreateGroup } from '@/app/ui/groups/group-buttons';
import { GroupListSkeleton } from '@/app/ui/skeletons';
import { fetchMyGroups } from '@/app/lib/api/group-api';
import { authErrorClassification } from '@/app/lib/errors';
import SessionExpired from '@/app/ui/common/session-expired';
import DataSync from '@/app/ui/common/data-sync';
import { revalidateGroupData } from '@/app/lib/actions/group-actions';

async function MyGroups({ includeArchived }: { includeArchived: boolean }) {
  const [groups, groupsError] = await fetchMyGroups(includeArchived);

  if (authErrorClassification(groupsError) === 'unauthenticated') {
    return <SessionExpired />;
  }

  if (groupsError || groups == null) {
    return <p className="mt-4 text-gray-400">Something went wrong while fetching data.</p>;
  }

  return <GroupList groups={groups} />;
}

export default async function Page({
  searchParams,
}: {
  searchParams?: Promise<{ archived?: string }>;
}) {
  const resolvedParams = await searchParams;
  const includeArchived = resolvedParams?.archived === 'true';
  const pageRefreshTimestamp = Date.now();

  return (
    <main>
      <Breadcrumbs
        breadcrumbs={[
          { label: 'Dashboard', href: '/dashboard' },
          { label: 'Groups', href: '/dashboard/groups', active: true },
        ]}
      />
      <div className="mt-4 flex items-center justify-between gap-2">
        <DataSync onRefresh={revalidateGroupData} pageRefreshTimestamp={pageRefreshTimestamp} />
        <div className="flex items-center gap-3">
          <Link
            href={includeArchived ? '/dashboard/groups' : '/dashboard/groups?archived=true'}
            className="text-sm font-medium text-blue-600 hover:underline"
          >
            {includeArchived ? 'Hide archived' : 'Show archived'}
          </Link>
          <CreateGroup />
        </div>
      </div>
      {/* Keyed so switching the archived filter remounts the boundary and shows the
          skeleton, rather than holding the previous list until the new one arrives. */}
      <Suspense key={String(includeArchived)} fallback={<GroupListSkeleton />}>
        <MyGroups includeArchived={includeArchived} />
      </Suspense>
    </main>
  );
}
