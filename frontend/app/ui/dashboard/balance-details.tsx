'use client';


import clsx from 'clsx';
import { lusitana } from '@/app/ui/fonts';
import { BalanceAmountDetails, BasicUserDetails, ParticipantSummary } from '@/app/lib/definitions';
import { ApiError, isNotFoundError } from '@/app/lib/errors';
import { ErrorState } from '@/app/ui/common/error-state';
import { use, useState } from 'react';
import SettleUpModal from './settle-up-modal';
import { settleUpBalance } from '@/app/lib/actions';

interface BalanceDetailsProps {
  balanceDetails: Promise<[BalanceAmountDetails | null, ApiError | null]>;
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
    <div className="flex flex-row items-center justify-between border-t py-4">
      <p
        className={clsx(
          `${lusitana.className} hidden text-xl text-gray-500 sm:block`,
          colorClass,
        )}
      >
        {participantName}
        {label}
      </p>
      <div className="flex items-center gap-4">
        <p className={`${lusitana.className} truncate text-2xl font-medium md:text-base`}>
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
  balanceDetails,
  currentUser,
}: BalanceDetailsProps): React.ReactNode {
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedBalance, setSelectedBalance] = useState<{
    participantId: string;
    amountOwed: number;
  } | null>(null);

  // Fetch balance data. The payload carries the display details of everyone it
  // references, so no separate participants request is needed here.
  const [balanceData, balanceError] = use(balanceDetails);

  // Handle 404 (no balance data) - user has no expenses
  if (isNotFoundError(balanceError)) {
    return null;
  }

  // Handle other errors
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

  const balanceEntries = Object.entries(balanceData.balanceAmountPerUser);

  // No balance data to display
  if (balanceEntries.length === 0) {
    return null;
  }

  const handleSettleClick = (participantId: string, amountOwed: number) => {
    setSelectedBalance({ participantId, amountOwed });
    setIsModalOpen(true);
  };

  const handleSettleSuccess = () => {
    setIsModalOpen(false);
    setSelectedBalance(null);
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
        <div className="bg-white px-6">
          {balanceEntries.map(([userId, amountOwed]) => (
            <BalanceSummaryRow
              key={userId}
              userId={userId}
              participantName={nameOf(userId)}
              amountOwed={amountOwed}
              onSettleClick={handleSettleClick}
            />
          ))}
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
