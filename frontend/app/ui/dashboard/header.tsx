'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ChevronDownIcon, UserIcon, PowerIcon } from '@heroicons/react/24/outline';
import { handleSignOut } from '@/app/lib/actions/auth-actions';
import SplitniceLogo from '@/app/ui/splitnice-logo';
import { UserNotificationList } from '@/app/lib/definitions';
import UserNotification from '../notifications/user-notification';

interface DashboardHeaderProps {
  username: string;
  userNotificationList: UserNotificationList
}

export default function DashboardHeader({ username, userNotificationList }: DashboardHeaderProps) {
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);

  return (
    <div className="w-full bg-blue-50 border-b border-blue-200 flex h-20">
      {/* Logo section - blue background, hidden on mobile */}
      <div className="hidden md:flex md:w-64 bg-blue-600 items-center justify-start px-4">
        <div className="w-32 text-white">
          <SplitniceLogo />
        </div>
      </div>

      {/* Header content - light blue background */}
      <div className="flex-1 flex justify-between items-center px-6 md:px-12 py-4">
        <div></div>
        <div className="flex items-center gap-2">
          <div className="relative">
            <button
              onClick={() => setIsDropdownOpen(!isDropdownOpen)}
              className="flex items-center gap-2 px-4 py-2 rounded-md hover:bg-blue-100 transition-colors"
            >
              <span className="text-base font-bold text-blue-900">{username}</span>
              <ChevronDownIcon className="w-4 h-4 text-gray-500" />
            </button>

            {isDropdownOpen && (
              <div className="absolute right-0 mt-2 w-48 bg-white border border-gray-200 rounded-md shadow-lg z-50">
                <Link
                  href="/dashboard/profile"
                  className="flex items-center gap-2 px-4 py-3 text-sm font-medium text-gray-700 hover:bg-sky-100 hover:text-blue-600 border-b border-gray-200 rounded-t-md"
                  onClick={() => setIsDropdownOpen(false)}
                >
                  <UserIcon className="w-4 h-4" />
                  Profile
                </Link>
                <form action={handleSignOut} className="w-full">
                  <button
                    type="submit"
                    className="w-full text-left flex items-center gap-2 px-4 py-3 text-sm font-medium text-gray-700 hover:bg-sky-100 hover:text-blue-600 rounded-b-md"
                  >
                    <PowerIcon className="w-4 h-4" />
                    Sign Out
                  </button>
                </form>
              </div>
            )}
          </div>
          <UserNotification userNotificationList={userNotificationList} />
        </div>
      </div>
    </div>
  );
}

