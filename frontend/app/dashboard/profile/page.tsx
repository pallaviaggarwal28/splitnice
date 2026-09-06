import UserProfile from '@/app/ui/dashboard/user-profile';
import { getUserProfileDetails } from '@/app/lib/data';

export default async function ProfilePage() {
  const [profileData, profileError] = await getUserProfileDetails();

  if (profileError || !profileData) {
    return <p className="mt-4 text-gray-400">Something went wrong while fetching profile data.</p>;
  }

  return <UserProfile profileData={profileData} />;
}
