import SideNav from '@/app/ui/dashboard/sidenav';
import Header from '@/app/ui/dashboard/header';
import { getCurrentLoggedInUser } from '@/app/lib/api/user-api';
import { Suspense } from 'react';
import { getNotifications as getUserNotifications } from '../lib/api/notification-api';

async function HeaderContent() {
  const [[loggedInUser], [userNotificationList]] = await Promise.all([
    getCurrentLoggedInUser(), getUserNotifications()
  ]);
  return <Header
    username={loggedInUser?.name || 'User'}
    userNotificationList={userNotificationList ?? { userNotifications: [], unreadCount: 0 }} />;
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex h-screen flex-col md:overflow-hidden">
      <Suspense fallback={<div className="w-full bg-blue-50 border-b border-blue-200 px-6 py-4 md:px-12 h-20"></div>}>
        <HeaderContent />
      </Suspense>
      <div className="flex flex-1 flex-col md:flex-row md:overflow-hidden">
        <div className="w-full flex-none md:w-64">
          <SideNav />
        </div>
        <div className="flex flex-col flex-grow">
          <div className="flex-grow p-6 md:overflow-y-auto md:p-12">{children}</div>
        </div>
      </div>
    </div>
  );
}