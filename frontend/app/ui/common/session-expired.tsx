'use client';

import { useEffect } from 'react';
import { handleSessionExpired } from '@/app/lib/actions/auth-actions';
import { ActionNotificationCategory } from '@/app/lib/definitions';
import { useActionNotification } from '@/app/ui/notifications/action-notification';

// Module scope, not a ref: signing out re-renders the page that rendered this, which
// can remount it. A ref would reset and fire the action again.
let hasSignedOut = false;

/**
 * Renders nothing; signs the user out and sends them to the login page.
 *
 * Returned by a page whose data fetch failed with an auth error - the session was
 * valid enough for Auth.js to let the request through, but the backend rejected the
 * bearer token it carries. There is no page to show and nothing the user can do here,
 * so the only useful outcome is a clean login.
 *
 * The toast and the spinner come from NotificationProvider in the root layout, which
 * outlives this component. When a deliberate sign-out is already under way, this
 * stands down entirely - see the effect below.
 */
export default function SessionExpired() {
  const { redirectMessage, notifyAndRedirect } = useActionNotification();

  useEffect(() => {
    // A deliberate sign-out - deactivating an account, resetting a password - has
    // already signed the user out and scheduled its own redirect. Firing a second
    // sign-out action here achieves nothing, and its response is left in flight when
    // that redirect tears the document down.
    if (hasSignedOut || redirectMessage) return;
    hasSignedOut = true;

    (async () => {
      await handleSessionExpired();
      notifyAndRedirect(ActionNotificationCategory.SESSION_EXPIRED, '/login');
    })();
  }, [redirectMessage, notifyAndRedirect]);

  return null;
}
