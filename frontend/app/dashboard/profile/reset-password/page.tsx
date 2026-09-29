import { Suspense } from 'react';
import { getCurrentLoggedInUser } from '@/app/lib/api/user-api';
import { authErrorClassification } from '@/app/lib/errors';
import SessionExpired from '@/app/ui/common/session-expired';
import { UpdatePasswordMode } from '@/app/lib/definitions';
import UpdatePasswordForm from '@/app/ui/auth/update-password-form';
import { FormSkeleton } from '@/app/ui/skeletons';

export default async function ResetPasswordPage() {
  const [loggedInUser, loggedInUserError] = await getCurrentLoggedInUser();

  // RESET mode submits the logged-in user's email, so without a session there is no
  // usable form. Also reached by the re-render after a successful reset, where
  // SessionExpired defers to the notification that flow has already raised.
  if (authErrorClassification(loggedInUserError)) {
    return <SessionExpired />;
  }

  return (
    <div className="min-h-screen bg-gray-50 py-12 px-4">
      <Suspense fallback={<FormSkeleton />}>
        <UpdatePasswordForm mode={UpdatePasswordMode.RESET} userEmail={loggedInUser?.email} />
      </Suspense>
    </div>
  );
}
