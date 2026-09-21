'use client';
import { ProfileDetails } from '@/app/lib/definitions';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { handleDeactivateProfile, handleUpdateName } from '@/app/lib/actions';
import { formatDateToLocal } from '@/app/lib/utils';
import Breadcrumbs from '@/app/ui/breadcrumbs';
import { PencilIcon } from '@heroicons/react/24/outline';
import { ConfirmationDialog } from '@/app/ui/confirmation-dialog';
import { useNotification } from '@/app/ui/notifications/notification-context';

interface UserProfileProps {
  profileData: ProfileDetails;
  actionHistory?: React.ReactNode;
}

export default function UserProfile({ profileData, actionHistory }: UserProfileProps) {
  const router = useRouter();
  const { notifyAndRedirect } = useNotification();
  const [isDeactivating, setIsDeactivating] = useState(false);
  const [isEditingName, setIsEditingName] = useState(false);
  const [editedName, setEditedName] = useState(profileData.name);
  const [showConfirmDeactivate, setShowConfirmDeactivate] = useState(false);
  const [deactivateError, setDeactivateError] = useState<{ message: string; blockedByBalance: boolean } | null>(null);
  const [error, setError] = useState('');
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  // `cacheComponents` wraps each route segment in a hidden <Activity> boundary, so
  // navigating away from this page does NOT unmount it - the tree is kept alive to
  // preserve its state, and returning shows the very same instance. Left alone, the
  // "View balances" link would therefore send the user off to settle up and then hand
  // them back a still-open dialog reporting a balance they have just cleared.
  // Activity does tear effects down while a segment is hidden, so this cleanup is the
  // hook for "the user has left": dismiss the dialog while it is off screen, which
  // also avoids the flash a reset-on-return would produce.
  useEffect(() => {
    return () => {
      setShowConfirmDeactivate(false);
      setDeactivateError(null);
    };
  }, []);

  const handleNameChange = async () => {
    if (editedName.trim() === profileData.name) {
      setIsEditingName(false);
      return;
    }

    setError('');

    try {
      const result = await handleUpdateName(editedName);
      if (result.success) {
        setSuccessMessage('Name updated successfully');
        setTimeout(() => setSuccessMessage(null), 3000);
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
    setDeactivateError(null);
    setIsDeactivating(true);

    // Deliberately not wrapped in startTransition. The server action signs the user
    // out, and its response carries a re-rendered RSC payload for this page, which
    // now fails to load the profile. Inside a transition the state update below
    // would be non-urgent and React would batch it with that router update, so the
    // overlay would only appear in the very commit that replaces this component.
    const result = await handleDeactivateProfile();

    if (result.success && result.notification) {
      setShowConfirmDeactivate(false);
      notifyAndRedirect(result.notification, '/login');
      return;
    }

    // The dialog stays open so the reason lands where the user acted, rather than in a
    // banner at the top of a page they have already scrolled past.
    setIsDeactivating(false);
    setDeactivateError({
      message: result?.message || 'Failed to deactivate profile',
      blockedByBalance: !!result.blockedByBalance,
    });
  };

  const breadcrumbs = [
    { label: 'Dashboard', href: '/dashboard', active: false },
    { label: 'Profile', href: '/dashboard/profile', active: true },
  ];

  return (
    <>
      <div className="w-full">
        <Breadcrumbs breadcrumbs={breadcrumbs} />

        {error && (
          <div className="mb-6 p-4 bg-red-50 border border-red-200 rounded-lg text-red-700 text-sm">
            {error}
          </div>
        )}

        {successMessage && (
          <div className="mb-6 p-4 bg-green-50 border border-green-200 rounded-lg text-green-700 text-sm">
            {successMessage}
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

            <button
              onClick={() => {
                setDeactivateError(null);
                setShowConfirmDeactivate(true);
              }}
              disabled={isDeactivating}
              className="px-6 py-2 bg-red-500 text-white rounded-md hover:bg-red-600 disabled:bg-red-400 disabled:cursor-not-allowed transition-colors text-sm font-medium"
            >
              {isDeactivating ? 'Deactivating...' : 'Deactivate Profile'}
            </button>

            {showConfirmDeactivate && (
              <ConfirmationDialog
                isOpen={showConfirmDeactivate}
                title="Deactivate Profile?"
                description={`This action will deactivate your account. You have ${profileData.gracePeriodDays} ${profileData.gracePeriodDays === 1 ? 'day' : 'days'} to recover your profile. You will be logged out immediately.`}
                confirmLabel="Yes, Deactivate"
                cancelLabel="Cancel"
                onConfirm={handleDeactivate}
                onCancel={() => {
                  setShowConfirmDeactivate(false);
                  setDeactivateError(null);
                }}
                isLoading={isDeactivating}
                isDangerous={true}
                error={deactivateError?.message}
                errorAction={
                  deactivateError?.blockedByBalance ? (
                    <Link
                      href="/dashboard"
                      className="inline-flex items-center rounded-md bg-red-600 px-3 py-1.5 text-sm font-medium text-white transition-colors hover:bg-red-700"
                    >
                      View balances
                    </Link>
                  ) : null
                }
              />
            )}
          </div>
        </div>
      </div>
    </>
  );
}
