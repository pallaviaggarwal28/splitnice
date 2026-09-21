'use client';

import React, { createContext, useState, useCallback, useRef, ReactNode } from 'react';
import { NotificationCategory } from '@/app/lib/definitions';

export interface Notification {
  id: string;
  category: NotificationCategory;
  duration?: number;
  /** Overrides the category's default message when the toast needs specifics. */
  message?: string;
}

interface ShowNotificationOptions {
  message?: string;
  duration?: number;
}

// How long the toast stays readable before the browser leaves the page.
const REDIRECT_DELAY_MS = 3500;

interface NotificationContextType {
  notifications: Notification[];
  showNotification: (category: NotificationCategory, options?: ShowNotificationOptions) => string;
  removeNotification: (id: string) => void;
  /** Message shown beside the spinner while a hard redirect is pending, or null. */
  redirectMessage: string | null;
  notifyAndRedirect: (
    category: NotificationCategory,
    redirectUrl: string,
    message?: string,
  ) => void;
}

export const NotificationContext = createContext<NotificationContextType | undefined>(undefined);

export function NotificationProvider({ children }: { children: ReactNode }) {
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [redirectMessage, setRedirectMessage] = useState<string | null>(null);
  const isRedirectingRef = useRef(false);

  const showNotification = useCallback(
    (category: NotificationCategory, { message, duration = 5500 }: ShowNotificationOptions = {}) => {
      const id = Math.random().toString(36).substring(2, 11);
      const notification: Notification = { id, category, duration, message };

      setNotifications((prev) => [...prev, notification]);

      // Auto-dismiss
      if (duration > 0) {
        setTimeout(() => {
          removeNotification(id);
        }, duration);
      }

      return id;
    },
    []
  );

  const removeNotification = useCallback((id: string) => {
    setNotifications((prev) => prev.filter((n) => n.id !== id));
  }, []);

  /**
   * Show a toast, cover the screen with a spinner, then hard-navigate.
   *
   * Both the toast and the spinner are owned by this provider, which lives in the
   * root layout, so neither can be torn down by the route re-rendering underneath
   * them. That matters because the callers invoke this straight after a server
   * action has signed the user out: the action response carries a re-rendered RSC
   * payload for the current (now unauthenticated) page, and a protected page that
   * swaps to an error state would unmount anything rendered inside it.
   *
   * The navigation is a full document load rather than a router push, so every
   * piece of client state - including form action state - is discarded.
   */
  const notifyAndRedirect = useCallback(
    (category: NotificationCategory, redirectUrl: string, message = 'Signing you out...') => {
      // Guard against a double submit queueing two navigations.
      if (isRedirectingRef.current) return;
      isRedirectingRef.current = true;

      // Outlive the redirect delay, otherwise the toast disappears while the
      // spinner is still up and the user is told nothing.
      showNotification(category, { duration: REDIRECT_DELAY_MS + 2000 });
      setRedirectMessage(message);

      setTimeout(() => {
        window.location.href = redirectUrl;
      }, REDIRECT_DELAY_MS);
    },
    [showNotification],
  );

  return (
    <NotificationContext.Provider
      value={{
        notifications,
        showNotification,
        removeNotification,
        redirectMessage,
        notifyAndRedirect,
      }}
    >
      {children}
    </NotificationContext.Provider>
  );
}

export function useNotification() {
  const context = React.useContext(NotificationContext);
  if (!context) {
    throw new Error('useNotification must be used within NotificationProvider');
  }
  return context;
}
