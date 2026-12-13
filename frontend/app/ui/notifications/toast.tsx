'use client';

import { useActionNotification } from './action-notification';
import { ACTION_NOTIFICATION_CONFIG } from '@/app/lib/definitions';
import {
  CheckCircleIcon,
  ExclamationCircleIcon,
  InformationCircleIcon,
  XMarkIcon,
} from '@heroicons/react/24/outline';

export function Toast() {
  const { notifications, removeActionNotification: removeNotification } = useActionNotification();

  const getIcon = (type: string) => {
    switch (type) {
      case 'success':
        return <CheckCircleIcon className="h-5 w-5 text-white" />;
      case 'error':
        return <ExclamationCircleIcon className="h-5 w-5 text-white" />;
      case 'warning':
        return <ExclamationCircleIcon className="h-5 w-5 text-white" />;
      case 'info':
        return <InformationCircleIcon className="h-5 w-5 text-white" />;
      default:
        return null;
    }
  };

  const getBgColor = (type: string) => {
    switch (type) {
      case 'success':
        return 'bg-green-700 border-green-800';
      case 'error':
        return 'bg-red-600 border-red-700';
      case 'warning':
        return 'bg-yellow-600 border-yellow-700';
      case 'info':
        return 'bg-blue-600 border-blue-700';
      default:
        return 'bg-gray-700 border-gray-800';
    }
  };

  const getTextColor = () => 'text-white';

  return (
    <div className="fixed bottom-4 left-4 z-50 space-y-2 max-w-md">
      {notifications.map((notification) => {
        const config = ACTION_NOTIFICATION_CONFIG[notification.category];
        return (
          <div
            key={notification.id}
            className={`flex gap-3 rounded-lg border p-4 ${getBgColor(config.type)} animate-slide-in`}
          >
            <div className="flex-shrink-0">{getIcon(config.type)}</div>
            <p className={`text-sm font-medium ${getTextColor()}`}>
              {notification.message ?? config.message}
            </p>
            <button
              onClick={() => removeNotification(notification.id)}
              className="ml-auto flex-shrink-0 text-gray-200 hover:text-white"
              aria-label="Close notification"
            >
              <XMarkIcon className="h-5 w-5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
