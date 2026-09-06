'use client';

import { ArrowPathIcon } from '@heroicons/react/24/outline';
import { useState, useEffect } from 'react';

const calculateRelativeTime = (date: Date): string => {
  const diffMs = Date.now() - date.getTime();
  const diffSecs = Math.floor(diffMs / 1000);
  const diffMins = Math.floor(diffSecs / 60);
  const diffHours = Math.floor(diffMins / 60);
  const diffDays = Math.floor(diffHours / 24);

  if (diffSecs < 60) return 'just now';
  if (diffMins === 1) return '1 minute ago';
  if (diffMins < 60) return `${diffMins} minutes ago`;
  if (diffHours === 1) return '1 hour ago';
  if (diffHours < 24) return `${diffHours} hours ago`;
  if (diffDays === 1) return '1 day ago';
  return `${diffDays} days ago`;
};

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
