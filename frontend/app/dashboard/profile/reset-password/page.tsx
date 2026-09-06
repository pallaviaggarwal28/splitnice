import { Suspense } from 'react';
import { getCurrentLoggedInUser } from '@/app/lib/data';
import { UpdatePasswordMode } from '@/app/lib/definitions';
import UpdatePasswordForm from '@/app/ui/auth/update-password-form';
import { FormSkeleton } from '@/app/ui/skeletons';

export default async function ResetPasswordPage() {
  const [loggedInUser] = await getCurrentLoggedInUser();

  return (
    <div className="min-h-screen bg-gray-50 py-12 px-4">
      <Suspense fallback={<FormSkeleton />}>
        <UpdatePasswordForm mode={UpdatePasswordMode.RESET} userEmail={loggedInUser?.email} />
      </Suspense>
    </div>
  );
}
