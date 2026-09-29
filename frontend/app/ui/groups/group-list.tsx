import Link from 'next/link';
import { ArchiveBoxIcon, UserGroupIcon } from '@heroicons/react/24/outline';
import { GroupSummary } from '@/app/lib/definitions';
import { formatDateToLocal } from '@/app/lib/date-utils';

/**
 * The groups the user belongs to.
 *
 * Deliberately shows no balance. Balances are global - what one person owes another is
 * a single number across every group and one-off expense between them - so a figure
 * printed on a group card would read as that group's debt and be wrong.
 */
export default function GroupList({ groups }: { groups: GroupSummary[] }) {
  if (groups.length === 0) {
    return (
      <div className="mt-6 rounded-md bg-gray-50 p-8 text-center">
        <UserGroupIcon className="mx-auto h-10 w-10 text-gray-300" />
        <p className="mt-3 text-sm text-gray-500">
          No groups yet. A group keeps related expenses together - a flat, a trip, a
          shared subscription.
        </p>
        <Link
          href="/dashboard/groups/create"
          className="mt-3 inline-block text-sm font-medium text-blue-600 hover:underline"
        >
          Create your first group
        </Link>
      </div>
    );
  }

  const sorted = [...groups].sort((a, b) => b.createdDate.localeCompare(a.createdDate));

  return (
    <ul className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {sorted.map((group) => (
        <li key={group.id}>
          <Link
            href={`/dashboard/groups/${group.id}`}
            className="flex h-full flex-col rounded-lg border border-gray-200 bg-white p-4 transition-colors hover:border-blue-300 hover:bg-sky-50"
          >
            <div className="flex items-start justify-between gap-2">
              <h3 className="text-sm font-semibold text-gray-900">{group.name}</h3>
              {group.archivedAt ? (
                <span className="flex flex-shrink-0 items-center gap-1 rounded-full bg-gray-100 px-2 py-0.5 text-xs text-gray-600">
                  <ArchiveBoxIcon className="h-3 w-3" />
                  Archived
                </span>
              ) : null}
            </div>
            {group.description ? (
              <p className="mt-2 line-clamp-2 text-sm text-gray-500">{group.description}</p>
            ) : null}
            <p className="mt-auto pt-4 text-xs text-gray-400">
              {group.memberCount} {group.memberCount === 1 ? 'member' : 'members'} &middot;{' '}
              created {formatDateToLocal(group.createdDate)}
            </p>
          </Link>
        </li>
      ))}
    </ul>
  );
}
