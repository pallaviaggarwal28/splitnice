import { Suspense } from 'react';
import UserProfile from '@/app/ui/dashboard/user-profile';
import ActionHistory from '@/app/ui/dashboard/action-history';
import { ActionHistorySkeleton } from '@/app/ui/skeletons';
import { getUserProfileDetails, getRecentActionHistory } from '@/app/lib/data';

export default async function ProfilePage() {
  const [profileData, profileError] = await getUserProfileDetails();

  if (profileError || !profileData) {
    return <p className="mt-4 text-gray-400">Something went wrong while fetching profile data.</p>;
  }

  const actionHistory = getRecentActionHistory();

  return (
    <UserProfile
      profileData={profileData}
      actionHistory={
        <Suspense fallback={<ActionHistorySkeleton />}>
          <ActionHistory actionHistory={actionHistory} />
        </Suspense>
      }
    />
  );
}
