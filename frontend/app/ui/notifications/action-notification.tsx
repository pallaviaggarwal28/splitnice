'use client';

import React, { createContext, useState, useCallback, useRef, ReactNode } from 'react';
import { ActionNotificationCategory } from '@/app/lib/definitions';

export interface ActionNotification {
  id: string;
  category: ActionNotificationCategory;
  duration?: number;
  /** Overrides the category's default message when the toast needs specifics. */
  message?: string;
}

interface ShowActionNotificationOptions {
  message?: string;
  duration?: number;
}

// How long the toast stays readable before the browser leaves the page.
const REDIRECT_DELAY_MS = 3500;

interface ActionNotificationContextType {
  notifications: ActionNotification[];
  showActionNotification: (category: ActionNotificationCategory, options?: ShowActionNotificationOptions) => string;
  removeActionNotification: (id: string) => void;
  /** Message shown beside the spinner while a hard redirect is pending, or null. */
  redirectMessage: string | null;
  notifyAndRedirect: (
    category: ActionNotificationCategory,
    redirectUrl: string,
    message?: string,
  ) => void;
}

export const ActionNotificationContext = createContext<ActionNotificationContextType | undefined>(undefined);

export function ActionNotificationProvider({ children }: { children: ReactNode }) {
  const [notifications, setNotifications] = useState<ActionNotification[]>([]);
  const [redirectMessage, setRedirectMessage] = useState<string | null>(null);
  const isRedirectingRef = useRef(false);

  const showActionNotification = useCallback(
    (category: ActionNotificationCategory, { message, duration = 5500 }: ShowActionNotificationOptions = {}) => {
      const id = Math.random().toString(36).substring(2, 11);
      const notification: ActionNotification = { id, category, duration, message };

      setNotifications((prev) => [...prev, notification]);

      // Auto-dismiss
      if (duration > 0) {
        setTimeout(() => {
          removeActionNotification(id);
        }, duration);
      }

      return id;
    },
    []
  );

  const removeActionNotification = useCallback((id: string) => {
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
    (category: ActionNotificationCategory, redirectUrl: string, message = 'Signing you out...') => {
      // Guard against a double submit queueing two navigations.
      if (isRedirectingRef.current) return;
      isRedirectingRef.current = true;

      // Outlive the redirect delay, otherwise the toast disappears while the
      // spinner is still up and the user is told nothing.
      showActionNotification(category, { duration: REDIRECT_DELAY_MS + 2000 });
      setRedirectMessage(message);

      setTimeout(() => {
        window.location.href = redirectUrl;
      }, REDIRECT_DELAY_MS);
    },
    [showActionNotification],
  );

  return (
    <ActionNotificationContext.Provider
      value={{
        notifications,
        showActionNotification: showActionNotification,
        removeActionNotification: removeActionNotification,
        redirectMessage,
        notifyAndRedirect,
      }}
    >
      {children}
    </ActionNotificationContext.Provider>
  );
}

export function useActionNotification() {
  const context = React.useContext(ActionNotificationContext);
  if (!context) {
    throw new Error('useActionNotification must be used within ActionNotificationProvider');
  }
  return context;
}
