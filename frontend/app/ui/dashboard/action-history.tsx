'use client';

import { use } from 'react';
import {
  ArrowLeftOnRectangleIcon,
  ArrowPathIcon,
  ClockIcon,
  KeyIcon,
  PauseCircleIcon,
  PencilIcon,
  TrashIcon,
  UserPlusIcon,
} from '@heroicons/react/24/outline';
import { AuditAction, AuditLogEntry, RecentActionHistory } from '@/app/lib/definitions';
import { ApiError } from '@/app/lib/errors';
import { calculateRelativeTime, formatDateTimeToLocal } from '@/app/lib/date-utils';
import { ErrorState } from '@/app/ui/common/error-state';

interface ActionHistoryProps {
  actionHistory: Promise<[RecentActionHistory | null, ApiError | null]>;
}

const ACTION_PRESENTATION: Record<
  AuditAction,
  { label: string; Icon: typeof ClockIcon; tone: string }
> = {
  signup: { label: 'Account created', Icon: UserPlusIcon, tone: 'text-blue-500 bg-blue-50' },
  login: { label: 'Signed in', Icon: ArrowLeftOnRectangleIcon, tone: 'text-gray-500 bg-gray-100' },
  password_reset: { label: 'Password changed', Icon: KeyIcon, tone: 'text-amber-600 bg-amber-50' },
  forgot_password: { label: 'Password reset via email', Icon: KeyIcon, tone: 'text-amber-600 bg-amber-50' },
  deactivate_profile: { label: 'Profile deactivated', Icon: PauseCircleIcon, tone: 'text-red-500 bg-red-50' },
  reactivate_profile: { label: 'Profile reactivated', Icon: ArrowPathIcon, tone: 'text-green-600 bg-green-50' },
  permanent_delete: { label: 'Account deleted', Icon: TrashIcon, tone: 'text-red-600 bg-red-50' },
  retired: { label: 'Account retired', Icon: TrashIcon, tone: 'text-red-600 bg-red-50' },
  update_name: { label: 'Name changed', Icon: PencilIcon, tone: 'text-blue-500 bg-blue-50' },
};

function CardShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-8 mb-8">
      {children}
    </div>
  );
}

function describe(entry: AuditLogEntry) {
  const presentation =
    ACTION_PRESENTATION[entry.action] ??
    { label: entry.action, Icon: ClockIcon, tone: 'text-gray-500 bg-gray-100' };

  const newName = entry.details?.newName ?? entry.details?.new_name;
  if (entry.action === 'update_name' && typeof newName === 'string') {
    return { ...presentation, label: `Name changed to "${newName}"` };
  }
  return presentation;
}

function SummaryItem({ label, value }: { label: string; value?: string | null }) {
  return (
    <div>
      <p className="text-xs font-semibold text-gray-600 uppercase tracking-wide">{label}</p>
      <p className="mt-1 text-sm text-gray-900">
        {value ? formatDateTimeToLocal(value) : <span className="text-gray-400">Never</span>}
      </p>
      {value && <p className="text-xs text-gray-400">{calculateRelativeTime(value)}</p>}
    </div>
  );
}

export default function ActionHistory({ actionHistory }: ActionHistoryProps) {
  const [history, error] = use(actionHistory);

  if (error || !history) {
    return (
      <CardShell>
        <ErrorState layout="inline" message="Couldn't load your recent activity." />
      </CardShell>
    );
  }

  if (history.recentActions.length === 0) {
    return (
      <CardShell>
        <ErrorState layout="inline" message="No account activity recorded yet." />
      </CardShell>
    );
  }

  return (
    <CardShell>
      <div className="mb-6">
        <h2 className="text-sm font-semibold text-gray-900">Security &amp; Activity</h2>
        <p className="mt-1 text-sm text-gray-500">
          Recent activity on your account. If you don&apos;t recognise something here,
          change your password.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-6 sm:grid-cols-4 pb-6 mb-6 border-b border-gray-100">
        <SummaryItem label="Last Sign In" value={history.lastLogin} />
        <SummaryItem label="Password Changed" value={history.lastPasswordReset} />
        <SummaryItem label="Last Deactivated" value={history.lastDeactivate} />
        <SummaryItem label="Last Reactivated" value={history.lastReactivate} />
      </div>

      <ol className="space-y-1">
        {history.recentActions.map((entry) => {
          const { label, Icon, tone } = describe(entry);
          return (
            <li
              key={entry.id}
              className="flex items-center gap-3 rounded-md px-2 py-2 hover:bg-gray-50"
            >
              <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${tone}`}>
                <Icon className="h-4 w-4" />
              </span>
              <span className="min-w-0 flex-1 truncate text-sm text-gray-900">{label}</span>
              <time
                dateTime={entry.timestamp}
                title={formatDateTimeToLocal(entry.timestamp)}
                className="shrink-0 text-xs text-gray-400"
              >
                {calculateRelativeTime(entry.timestamp)}
              </time>
            </li>
          );
        })}
      </ol>
    </CardShell>
  );
}
