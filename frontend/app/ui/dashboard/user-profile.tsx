'use client';
import { ProfileDetails } from '@/app/lib/definitions';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { handleDeactivateProfile, handleUpdateName } from '@/app/lib/actions';
import { formatDateToLocal } from '@/app/lib/utils';
import Breadcrumbs from '@/app/ui/breadcrumbs';
import { PencilIcon } from '@heroicons/react/24/outline';
import { lusitana } from '@/app/ui/fonts';

interface UserProfileProps {
  profileData: ProfileDetails;
  actionHistory?: React.ReactNode;
}

export default function UserProfile({ profileData, actionHistory }: UserProfileProps) {
  const router = useRouter();
  const [isEditingName, setIsEditingName] = useState(false);
  const [editedName, setEditedName] = useState(profileData.name);
  const [isDeactivating, setIsDeactivating] = useState(false);
  const [showConfirmDeactivate, setShowConfirmDeactivate] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const handleNameChange = async () => {
    if (editedName.trim() === profileData.name) {
      setIsEditingName(false);
      return;
    }
    
    setError(null);
    
    try {
      const result = await handleUpdateName(editedName);
      if (result.success) {
        setSuccess('Name updated successfully');
        setTimeout(() => setSuccess(null), 3000);
        setIsEditingName(false);
      } else {
        setError(result.error || 'Failed to update name');
      }
    } catch (err) {
      setError('Failed to update name');
    }
  };

  const handleCancelEdit = () => {
    setEditedName(profileData.name);
    setIsEditingName(false);
  };

  const handleDeactivate = async () => {
    setIsDeactivating(true);
    setError(null);
    try {
      const result = await handleDeactivateProfile();
      if (result.success) {
        setSuccess('Profile deactivated. Redirecting...');
        setTimeout(() => {
          window.location.href = '/';
        }, 1000);
      } else {
        setError(result.error || 'Failed to deactivate profile');
        setIsDeactivating(false);
        setShowConfirmDeactivate(false);
      }
    } catch (err) {
      setError('Failed to deactivate profile');
      setIsDeactivating(false);
      setShowConfirmDeactivate(false);
    }
  };

  const breadcrumbs = [
    { label: 'Dashboard', href: '/dashboard', active: false },
    { label: 'Profile', href: '/dashboard/profile', active: true },
  ];

  return (
    <div className="w-full">
      <Breadcrumbs breadcrumbs={breadcrumbs} />
      
      <h1 className={`${lusitana.className} text-xl md:text-2xl mb-8`}>
        My Profile
      </h1>

      {error && (
        <div className="mb-6 p-4 bg-red-50 border border-red-200 rounded-lg text-red-700 text-sm">
          {error}
        </div>
      )}

      {success && (
        <div className="mb-6 p-4 bg-green-50 border border-green-200 rounded-lg text-green-700 text-sm">
          {success}
        </div>
      )}

      {/* Profile Details Section */}
      <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-8 mb-8">
        <div className="space-y-6">
          {/* Name */}
          <div>
            <label className="text-xs font-semibold text-gray-600 uppercase tracking-wide">Name</label>
            {isEditingName ? (
              <div className="mt-3 flex gap-2">
                <input
                  type="text"
                  value={editedName}
                  onChange={(e) => setEditedName(e.target.value)}
                  className="flex-1 px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-400"
                  autoFocus
                />
                <button
                  onClick={handleNameChange}
                  className="px-4 py-2 bg-blue-500 text-white rounded-md hover:bg-blue-600 transition-colors text-sm font-medium"
                >
                  Save
                </button>
                <button
                  onClick={handleCancelEdit}
                  className="px-4 py-2 bg-gray-200 text-gray-700 rounded-md hover:bg-gray-300 transition-colors text-sm font-medium"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <div className="mt-3 flex justify-between items-center bg-gray-50 border border-gray-200 rounded-md px-3 py-2">
                <p className="text-gray-900">{profileData.name}</p>
                <button
                  onClick={() => setIsEditingName(true)}
                  className="text-gray-400 hover:text-blue-500 hover:bg-blue-50 p-2 rounded transition-colors"
                  title="Edit name"
                >
                  <PencilIcon className="w-5 h-5" />
                </button>
              </div>
            )}
          </div>

          {/* Email */}
          <div>
            <label className="text-xs font-semibold text-gray-600 uppercase tracking-wide">Email</label>
            <div className="mt-3 bg-gray-50 border border-gray-200 rounded-md px-3 py-2">
              <p className="text-gray-500">{profileData.email}</p>
            </div>
          </div>

          {/* Member Since */}
          <div>
            <label className="text-xs font-semibold text-gray-600 uppercase tracking-wide">Member Since</label>
            <div className="mt-3 bg-gray-50 border border-gray-200 rounded-md px-3 py-2">
              <p className="text-gray-500">{formatDateToLocal(profileData.createdDate)}</p>
            </div>
          </div>
        </div>
      </div>

      {/* Recent account activity, rendered on the server and passed in as a slot */}
      {actionHistory}

      {/* Actions Row */}
      <div className="flex items-center justify-between gap-3">
        {/* Left: Cancel Button */}
        <button
          onClick={() => router.push('/dashboard')}
          className="px-6 py-2 bg-gray-700 text-white rounded-md hover:bg-gray-800 transition-colors text-sm font-medium"
        >
          Cancel
        </button>

        {/* Right: Update Password and Deactivate Profile Buttons */}
        <div className="flex gap-3">
          <Link
            href="/dashboard/profile/reset-password"
            className="px-6 py-2 bg-blue-500 text-white rounded-md hover:bg-blue-600 transition-colors text-sm font-medium"
          >
            Reset Password
          </Link>

          {showConfirmDeactivate ? (
            <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
              <div className="bg-white rounded-lg shadow-lg p-6 max-w-sm mx-4">
                <h3 className="text-lg font-semibold text-gray-900 mb-3">
                  Deactivate Profile?
                </h3>
                <p className="text-sm text-gray-600 mb-4">
                  This action will deactivate your account. You can recover your profile within 30 days.
                </p>
                <ul className="text-sm text-gray-600 mb-6 list-disc list-inside space-y-2">
                  <li>You'll have 30 days to recover your account</li>
                  <li>You will be logged out immediately</li>
                </ul>
                <div className="flex gap-3">
                  <button
                    onClick={handleDeactivate}
                    disabled={isDeactivating}
                    className="flex-1 px-4 py-2 bg-red-500 text-white rounded-md hover:bg-red-600 disabled:bg-gray-400 transition-colors text-sm font-medium"
                  >
                    {isDeactivating ? 'Deactivating...' : 'Yes, Deactivate'}
                  </button>
                  <button
                    onClick={() => setShowConfirmDeactivate(false)}
                    disabled={isDeactivating}
                    className="flex-1 px-4 py-2 bg-gray-200 text-gray-700 rounded-md hover:bg-gray-300 disabled:bg-gray-100 transition-colors text-sm font-medium"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <button
              onClick={() => setShowConfirmDeactivate(true)}
              className="px-6 py-2 bg-red-500 text-white rounded-md hover:bg-red-600 transition-colors text-sm font-medium"
            >
              Deactivate Profile
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
