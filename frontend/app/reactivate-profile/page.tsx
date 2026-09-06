import { Suspense } from 'react';
import { UpdatePasswordMode } from '@/app/lib/definitions';
import UpdatePasswordForm from '@/app/ui/auth/update-password-form';
import { FormSkeleton } from '@/app/ui/skeletons';

export default function ReactivateProfilePage() {
  return (
    <div className="min-h-screen bg-gray-50 py-12 px-4">
      <Suspense fallback={<FormSkeleton />}>
        <UpdatePasswordForm mode={UpdatePasswordMode.REACTIVATE} />
      </Suspense>
    </div>
  );
}
