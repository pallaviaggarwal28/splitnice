'use client'
import { markNotificationsAsRead } from '@/app/lib/actions/notification-actions';
import { UserNotificationData, UserNotificationKind, UserNotificationList } from '@/app/lib/definitions';
import { formatMoney } from '@/app/lib/money-utils';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { BellIcon } from '@heroicons/react/24/outline';
import Link from 'next/link';
import { calculateRelativeTime } from '@/app/lib/date-utils';


function describe(userNotification: UserNotificationData): string {
    const who = userNotification.actor.name;
    const amount = userNotification.amount && userNotification.currency ? formatMoney(userNotification.amount, userNotification.currency) : '';
    switch (userNotification.kind) {
        case UserNotificationKind.EXPENSE_CREATED: return `${who} added expense: "${userNotification.subject}" (${amount})`;
        case UserNotificationKind.EXPENSE_UPDATED: return `${who} updated expense: "${userNotification.subject}" (${amount})`;
        case UserNotificationKind.EXPENSE_DELETED: return `${who} deleted expense:"${userNotification.subject}" (${amount})`;
        case UserNotificationKind.SETTLED_UP: return `${who} recorded a settlement of ${amount} with you`;
        case UserNotificationKind.GROUP_MEMBER_ADDED: return `${who} added you to "${userNotification.subject}"`;
        case UserNotificationKind.GROUP_MEMBER_REMOVED: return `${who} removed you from "${userNotification.subject}"`;
        case UserNotificationKind.GROUP_ARCHIVED: return `${who} archived "${userNotification.subject}"`;
    }
}

function hrefFor(n: UserNotificationData): string | null {
    switch (n.kind) {
        case UserNotificationKind.GROUP_MEMBER_ADDED:
        case UserNotificationKind.GROUP_ARCHIVED:
            return n.groupId ? `/dashboard/groups/${n.groupId}` : null;
        case UserNotificationKind.GROUP_MEMBER_REMOVED:
            return null; // the recipient is no longer a member, so the group would 404
        default:
            return n.actor.isRetired ? null : `/dashboard/balances/${n.actor.id}`;
    }
}

export default function UserNotification({ userNotificationList }: { userNotificationList: UserNotificationList }) {
    const { userNotifications: userNotifications, unreadCount } = userNotificationList;
    const router = useRouter();
    const lastRefreshAt = useRef(0);
    const [open, setOpen] = useState(false);

    // Ids read this session, so rows and the badge update before the next server refresh.
    const [notificationsIdsMarkedAsRead, setNotificationsIdsMarkedAsRead] = useState<Set<string>>(() => new Set());

    const refreshIfIdle = useCallback(async () => {
        // Don't swap the list under someone who is reading it, or in a background tab.
        if (open || document.hidden) return;
        // Focus, visibilitychange and the timer all land here; only one refresh per gap.
        if (Date.now() - lastRefreshAt.current < 30 * 60_000) return;
        lastRefreshAt.current = Date.now();
        router.refresh();
    }, [open, router]);

    // The page load counts as a fetch, so the first focus event doesn't trigger another.
    useEffect(() => {
        lastRefreshAt.current = Date.now();
    }, []);

    useEffect(() => {
        const intervalId = setInterval(refreshIfIdle, 5 * 60_000);
        window.addEventListener('focus', refreshIfIdle);
        document.addEventListener('visibilitychange', refreshIfIdle);
        return () => {
            clearInterval(intervalId);
            window.removeEventListener('focus', refreshIfIdle);
            document.removeEventListener('visibilitychange', refreshIfIdle);
        };
    }, [refreshIfIdle]);

    const unreadShown = !userNotifications || userNotifications.length === 0 ? unreadCount
        : unreadCount - userNotifications.filter((n) => !n.isRead && notificationsIdsMarkedAsRead.has(n.id)).length;

    async function markRead(n: UserNotificationData) {
        if (n.isRead || notificationsIdsMarkedAsRead.has(n.id)) return;
        setNotificationsIdsMarkedAsRead((prev) => new Set(prev).add(n.id));
        await markNotificationsAsRead([n.id]);
    }

    return (
        <div className="relative">
            <button
                type="button"
                onClick={() => (open ? close() : setOpen(true))}
                aria-label="Notifications"
                aria-expanded={open}
                className="relative p-2 rounded-md hover:bg-blue-100 transition-colors"
            >
                <BellIcon className="w-6 h-6 text-blue-900" />
                {unreadShown > 0 && (
                    <span className="absolute -top-0.5 -right-0.5 min-w-5 h-5 px-1 rounded-full bg-red-500 text-white text-xs font-semibold flex items-center justify-center">
                        {unreadShown}
                    </span>
                )}
            </button>

            {open && (
                <div className="absolute right-0 mt-2 w-80 max-h-96 overflow-y-auto bg-white border border-gray-200 rounded-md shadow-lg z-50">
                    {!userNotifications || userNotifications.length === 0 ? (
                        <p className="px-4 py-6 text-sm text-gray-500 text-center">No notifications</p>
                    ) : (
                        <ul className="divide-y divide-gray-100">
                            {userNotifications.map((n) => {
                                const href = hrefFor(n);
                                const content = (
                                    <>
                                        <p className="text-sm text-gray-800">{describe(n)}</p>
                                        <p className="text-xs text-gray-400 mt-1" suppressHydrationWarning>
                                            {calculateRelativeTime(n.createdDate)}
                                        </p>
                                    </>
                                );
                                const isUnread = !n.isRead && !notificationsIdsMarkedAsRead.has(n.id);
                                const rowClass = `block px-4 py-3 ${isUnread ? 'bg-blue-50' : 'bg-white'}`;
                                return (
                                    <li key={n.id}>
                                        {href ? (
                                            <Link href={href} onClick={() => { markRead(n); setOpen(false); }} className={`${rowClass} hover:bg-sky-100`}>
                                                {content}
                                            </Link>
                                        ) : (
                                            <div className={rowClass}>{content}</div>
                                        )}
                                    </li>
                                );
                            })}
                        </ul>
                    )}
                </div>
            )}
        </div>
    );
}

/** 
 * TODO:
 * Implement the UI component with following features:
 * A bell icon with an unread-count badge.
 * An open and close toggle.
 * Unread rows highlighted.
 * Relative time via calculateRelativeTime, with suppressHydrationWarning.
 * A "No notifications" empty state.
Rows with hrefFor(n) as Links and the rest as plain text.
One close() function, called by the toggle and by link clicks. It collects the unread ids, awaits markNotificationsAsRead(ids), and then calls router.refresh().

For freshness
Add a 60-second router.refresh() interval while the panel is closed, and a focus listener on window. Without this, new items appear only on reload.
 * 
*/
