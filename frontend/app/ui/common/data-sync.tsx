'use client';

import { ArrowPathIcon } from '@heroicons/react/24/outline';
import { useState, useEffect } from 'react';
import { calculateRelativeTime } from '@/app/lib/date-utils';

export default function DataSync({
  onRefresh,
  pageRefreshTimestamp,
}: {
  onRefresh: () => Promise<void>;
  pageRefreshTimestamp: number;
}): React.ReactNode {
  const [lastUpdated, setLastUpdated] = useState<Date>(new Date());
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [displayTime, setDisplayTime] = useState(calculateRelativeTime(lastUpdated));

  // Reset timestamp when page is reloaded/navigated back (pageRefreshTimestamp changes)
  useEffect(() => {
    setLastUpdated(new Date());
    setDisplayTime('just now');
  }, [pageRefreshTimestamp]);

  // Update relative time display every minute
  useEffect(() => {
    const interval = setInterval(() => {
      setDisplayTime(calculateRelativeTime(lastUpdated));
    }, 60000);

    return () => clearInterval(interval);
  }, [lastUpdated]);

  const handleRefresh = async () => {
    setIsRefreshing(true);
    try {
      await onRefresh();
      setLastUpdated(new Date());
      setDisplayTime('just now');
    } finally {
      setIsRefreshing(false);
    }
  };

  return (
    <button
      onClick={handleRefresh}
      disabled={isRefreshing}
      className="flex items-center gap-2 text-sm text-gray-600 hover:text-gray-900 disabled:cursor-not-allowed disabled:opacity-50 transition-colors"
      title="Click to refresh dashboard data"
    >
      <ArrowPathIcon
        className={`h-4 w-4 flex-shrink-0 ${isRefreshing ? 'animate-spin' : ''}`}
      />
      <span className="whitespace-nowrap">
        {isRefreshing ? 'Refreshing...' : `Updated ${displayTime}`}
      </span>
    </button>
  );
}
