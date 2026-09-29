import { Suspense } from 'react';
import UserProfile from '@/app/ui/dashboard/user-profile';
import ActionHistory from '@/app/ui/dashboard/action-history';
import { ActionHistorySkeleton, UserProfileSkeleton } from '@/app/ui/skeletons';
import { getUserProfileDetails, getRecentActionHistory } from '@/app/lib/api/user-api';
import { authErrorClassification } from '@/app/lib/errors';
import SessionExpired from '@/app/ui/common/session-expired';

export default async function ProfilePage() {
  const [profileData, profileError] = await getUserProfileDetails();

  // Also reached by the re-render that follows a deliberate deactivation, where the
  // sign-out has already happened. SessionExpired defers to the notification that
  // flow has already raised.
  if (authErrorClassification(profileError)) {
    return <SessionExpired />;
  }

  if (profileError || !profileData) {
    return <p className="mt-4 text-gray-400">Something went wrong while fetching profile data.</p>;
  }

  const actionHistory = getRecentActionHistory();

  return (
    <Suspense fallback={<UserProfileSkeleton />}>
      <UserProfile
        profileData={profileData}
        actionHistory={
          <Suspense fallback={<ActionHistorySkeleton />}>
            <ActionHistory actionHistory={actionHistory} />
          </Suspense>
        }
      />
    </Suspense>
  );
}
