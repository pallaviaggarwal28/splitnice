'use client';


import clsx from 'clsx';
import Link from 'next/link';
import { CheckCircleIcon } from '@heroicons/react/24/outline';
import { lusitana } from '@/app/ui/fonts';
import { BalanceAmountDetails, BasicUserDetails, NotificationCategory, ParticipantSummary } from '@/app/lib/definitions';
import { ApiError } from '@/app/lib/errors';
import { ErrorState } from '@/app/ui/common/error-state';
import { useState } from 'react';
import SettleUpModal from './settle-up-modal';
import { settleUpBalance } from '@/app/lib/actions';
import { useNotification } from '@/app/ui/notifications/notification-context';

interface BalanceDetailsProps {
  balanceData: BalanceAmountDetails | null;
  balanceError: ApiError | null;
  currentUser: BasicUserDetails;
}

interface BalanceSummaryRowProps {
  userId: string;
  participantName: string;
  amountOwed: number;
  onSettleClick: (userId: string, amountOwed: number) => void;
}

/**
 * Determines the label describing the balance relationship
 */
const getBalanceLabel = (amountOwed: number): string => {
  if (amountOwed > 0) return ' owes you';
  if (amountOwed < 0) return ' will get back';
  return '';
};

/**
 * Determines color class based on balance amount
 */
const getBalanceColorClass = (amountOwed: number): string => {
  if (amountOwed > 0) return 'text-green-600';
  if (amountOwed < 0) return 'text-red-600';
  return 'text-green-600';
};

/**
 * Formats balance display value
 */
const formatBalanceAmount = (amountOwed: number): string => {
  return amountOwed === 0 ? 'All settled up' : Math.abs(amountOwed).toFixed(2);
};

/**
 * Individual balance row component
 */
function BalanceSummaryRow({
  userId,
  participantName,
  amountOwed,
  onSettleClick,
}: BalanceSummaryRowProps): React.ReactNode {
  const label = getBalanceLabel(amountOwed);
  const colorClass = getBalanceColorClass(amountOwed);
  const isSettled = amountOwed === 0;

  return (
    <div className="relative flex flex-row items-center justify-between rounded-lg border border-gray-200 px-4 py-4 transition-colors hover:border-blue-300 hover:bg-blue-50/40">
      {/* Stretched link: an overlay rather than a wrapper, so the Settle Up button is
          not nested inside an anchor. Siblings below sit above it via `relative`. */}
      <Link
        href={`/dashboard/balances/${userId}`}
        aria-label={`View activity details with ${participantName}`}
        className="absolute inset-0 rounded-lg"
      />
      <p
        className={clsx(
          `${lusitana.className} hidden text-xl sm:block`,
          colorClass,
        )}
      >
        {participantName}
        {label}
      </p>
      <div className="relative flex items-center gap-4">
        <p
          className={clsx(
            `${lusitana.className} truncate text-2xl font-medium md:text-base`,
            colorClass,
          )}
        >
          {formatBalanceAmount(amountOwed)}
        </p>
        {!isSettled && (
          <button
            onClick={() => onSettleClick(userId, amountOwed)}
            className="rounded-md bg-blue-600 px-3 py-1 text-sm font-medium text-white hover:bg-blue-700 transition-colors whitespace-nowrap"
          >
            Settle Up
          </button>
        )}
      </div>
    </div>
  );
}

/**
 * Main BalanceDetails component
 * Displays balance information between users
 */
export default function BalanceDetails({
  balanceData,
  balanceError,
  currentUser,
}: BalanceDetailsProps): React.ReactNode {
  const [isModalOpen, setIsModalOpen] = useState(false);
  const { showNotification } = useNotification();
  const [selectedBalance, setSelectedBalance] = useState<{
    participantId: string;
    amountOwed: number;
  } | null>(null);

  // The caller has already resolved the balance promise, so a 404 - meaning the user
  // has never taken part in an expense - never reaches this component.
  if (!balanceData || balanceError) {
    return (
      <ErrorState
        message="Failed to load balance details"
        title="Balance Details"
        showTitle
        layout="full"
      />
    );
  }

  // Balances are keyed by user id, so the lookup is too. The balance sheet describes
  // everyone *other than* the current user, so they are added explicitly for the
  // settle-up modal, which needs both sides of the transfer.
  const participantDetailsMap = new Map<string, ParticipantSummary>(
    (balanceData.participants ?? []).map(participant => [participant.id, participant]),
  );
  participantDetailsMap.set(currentUser.id, {
    id: currentUser.id,
    name: currentUser.name,
    email: currentUser.email,
    isRetired: false,
  });

  const nameOf = (userId: string) =>
    participantDetailsMap.get(userId)?.name ?? 'Unknown user';

  // Settled pairs are retained as zero entries, so they accumulate over time. Sorting
  // outstanding balances first keeps the rows that need action from being buried, with
  // settled counterparties listed below as a record of who you are square with.
  const balanceEntries = Object.entries(balanceData.balanceAmountPerUser).sort(
    ([, a], [, b]) => (a === 0 ? 1 : 0) - (b === 0 ? 1 : 0),
  );

  const handleSettleClick = (participantId: string, amountOwed: number) => {
    setSelectedBalance({ participantId, amountOwed });
    setIsModalOpen(true);
  };

  const handleSettleSuccess = (settledAmount: number) => {
    const participantName = selectedBalance ? nameOf(selectedBalance.participantId) : null;

    setIsModalOpen(false);
    setSelectedBalance(null);

    // Naming the amount and the person makes the toast a receipt, so the user can
    // confirm what was recorded without reopening anything.
    showNotification(NotificationCategory.BALANCE_SETTLED, {
      message: participantName
        ? `Settled ${settledAmount.toFixed(2)} with ${participantName}.`
        : undefined,
    });
  };

  // Prepare users for modal based on balance direction
  let users: { fromUser: ParticipantSummary; toUser: ParticipantSummary } | null = null;
  if (selectedBalance) {
    const participantDetails = participantDetailsMap.get(selectedBalance.participantId);
    const currentUserDetails = participantDetailsMap.get(currentUser.id)!;
    if (participantDetails) {
      if (selectedBalance.amountOwed > 0) {
        // Participant owes current user
        users = {
          fromUser: participantDetails,
          toUser: currentUserDetails,
        };
      } else {
        // Current user owes participant
        users = {
          fromUser: currentUserDetails,
          toUser: participantDetails,
        };
      }
    }
  }

  return (
    <div className="flex w-full flex-col md:col-span-4 lg:col-span-4">
      <h2 className={`${lusitana.className} mb-4 text-xl md:text-2xl`}>
        Balance Details
      </h2>
      <div className="flex grow flex-col justify-between rounded-xl bg-gray-50 p-4">
        <div className="space-y-3 bg-white px-6 py-4">
          {balanceEntries.length === 0 ? (
            // The balance sheet exists but is empty: everything owed has been settled.
            // Rendering nothing here would collapse the column and shift the rest of
            // the dashboard sideways, which reads as something having gone wrong.
            <div className="flex flex-col items-center gap-2 py-10 text-center">
              <CheckCircleIcon className="h-10 w-10 text-green-600" />
              <p className={`${lusitana.className} text-lg text-green-700`}>
                You&apos;re all settled up
              </p>
              <p className="text-sm text-gray-500">
                No pending balances with anyone right now.
              </p>
            </div>
          ) : (
            balanceEntries.map(([userId, amountOwed]) => (
              <BalanceSummaryRow
                key={userId}
                userId={userId}
                participantName={nameOf(userId)}
                amountOwed={amountOwed}
                onSettleClick={handleSettleClick}
              />
            ))
          )}
        </div>
      </div>

      {/* Settle Up Modal */}
      {selectedBalance && users && (
        <SettleUpModal
          isOpen={isModalOpen}
          onClose={() => {
            setIsModalOpen(false);
            setSelectedBalance(null);
          }}
          users={users}
          balanceAmount={selectedBalance.amountOwed}
          onSuccess={handleSettleSuccess}
          onSettleUp={settleUpBalance}
        />
      )}
    </div>
  );
}
