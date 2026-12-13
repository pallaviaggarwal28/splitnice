'use client';


import clsx from 'clsx';
import Link from 'next/link';
import { CheckCircleIcon } from '@heroicons/react/24/outline';
import { lusitana } from '@/app/ui/fonts';
import {
  BalanceAmountDetails,
  BasicUserDetails,
  Currency,
  CurrencyBalance,
  Money,
  ActionNotificationCategory,
  ParticipantSummary,
} from '@/app/lib/definitions';
import { absMoney, formatMoney, isZeroMoney, toMinorUnits } from '@/app/lib/money-utils';
import { balanceDirectionLabel, balanceToneClass } from '@/app/ui/common/balance-direction';
import { ApiError } from '@/app/lib/errors';
import { ErrorState } from '@/app/ui/common/error-state';
import { useState } from 'react';
import SettleUpModal from './settle-up-modal';
import SettleBalancePicker from './settle-balance-picker';
import { settleUpBalance } from '@/app/lib/actions/expense-actions';
import { useActionNotification } from '@/app/ui/notifications/action-notification';

interface BalanceDetailsProps {
  balanceData: BalanceAmountDetails | null;
  balanceError: ApiError | null;
  currentUser: BasicUserDetails;
}

interface BalanceSummaryRowProps {
  userId: string;
  participantName: string;
  balances: CurrencyBalance[];
  onSettleClick: (userId: string, unsettled: CurrencyBalance[]) => void;
}

/**
 * Describes the direction of the balance.
 *
 * Written without the counterparty's name: the name is the section heading above,
 * so repeating it on every currency line only crowds the row.
 *
 * A settled currency is left unlabelled rather than described, because the figure
 * beside it already reads "INR settled up" - and this line only appears at all when
 * some other currency is still outstanding.
 */
const getBalanceLabel = (amountOwed: Money, currency: Currency): string =>
  balanceDirectionLabel(amountOwed, currency) ?? '';

/**
 * A single currency line within a counterparty's block.
 *
 * Reports the balance only. Settling is offered once for the whole person rather than
 * per line, since which debt is being paid is a question the picker asks explicitly.
 */
function CurrencyBalanceLine({ balance }: { balance: CurrencyBalance }): React.ReactNode {
  const { currency, amountOwed } = balance;
  const colorClass = balanceToneClass(amountOwed, currency);
  const isSettled = isZeroMoney(amountOwed, currency);

  return (
    <div className="flex items-center justify-between gap-4">
      <p className={clsx('text-sm', colorClass)}>
        {getBalanceLabel(amountOwed, currency)}
      </p>
      <p
        className={clsx(
          `${lusitana.className} truncate text-xl font-medium md:text-base`,
          colorClass,
        )}
      >
        {isSettled
          ? `${currency} settled up`
          : formatMoney(absMoney(amountOwed, currency), currency)}
      </p>
    </div>
  );
}

/**
 * Everything owed between the viewer and one other person.
 *
 * Grouped by person rather than flattened into one row per currency, so a
 * counterparty appears once no matter how many currencies they are involved in.
 */
function BalanceSummaryRow({
  userId,
  participantName,
  balances,
  onSettleClick,
}: BalanceSummaryRowProps): React.ReactNode {
  const unsettled = balances.filter(
    (balance) => !isZeroMoney(balance.amountOwed, balance.currency),
  );

  // Every currency is at zero. Naming them one line at a time - "INR settled up",
  // "SEK settled up" - states the same fact repeatedly, and the list only grows as
  // the pair settles in more currencies, so it collapses into a single statement.
  // The per-currency wording is kept only while something else is still outstanding,
  // where it is doing real work: saying which of the currencies are already done.
  const isFullySettled = unsettled.length === 0;

  return (
    <div className="group relative">
      {/* The person names the section from outside it, so the box below holds only
          figures. The link is stretched across the whole group with a pseudo-element
          rather than wrapped around it, which keeps the Settle Up button from being
          nested inside an anchor - one link for the row, one button. */}
      <h3 className={`${lusitana.className} mb-1.5 px-1 text-lg`}>
        <Link
          href={`/dashboard/balances/${userId}`}
          aria-label={`View activity details with ${participantName}`}
          className="after:absolute after:inset-0 after:rounded-lg hover:underline"
        >
          {participantName}
        </Link>
      </h3>

      <div className="rounded-lg border border-gray-200 px-4 py-4 transition-colors group-hover:border-blue-300 group-hover:bg-blue-50/40">
        <div className="space-y-2">
          {isFullySettled ? (
            <p
              className={`${lusitana.className} text-right text-xl font-medium text-green-600 md:text-base`}
            >
              All settled up
            </p>
          ) : (
            balances.map((balance) => (
              <CurrencyBalanceLine key={balance.currency} balance={balance} />
            ))
          )}
        </div>

        {unsettled.length > 0 ? (
          // Raised above the stretched link so the button is clickable rather than
          // navigating to the activity page.
          <div className="relative mt-3 flex justify-end">
            <button
              onClick={() => onSettleClick(userId, unsettled)}
              className="rounded-md bg-blue-600 px-3 py-1 text-sm font-medium whitespace-nowrap text-white transition-colors hover:bg-blue-700"
            >
              Settle Up
              {unsettled.length > 1 ? (
                <span className="ml-1 font-normal opacity-80">
                  ({unsettled.length} balances)
                </span>
              ) : null}
            </button>
          </div>
        ) : null}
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
  const { showActionNotification: showNotification } = useActionNotification();
  const [selectedBalance, setSelectedBalance] = useState<{
    participantId: string;
    currency: Currency;
    amountOwed: Money;
  } | null>(null);
  // Set only when one person has several open balances and the payment has to be
  // pinned to a currency before an amount can mean anything.
  const [pendingChoice, setPendingChoice] = useState<{
    participantId: string;
    balances: CurrencyBalance[];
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

  // Pairs that reached zero through an actual settlement are kept by the backend as a
  // record of who you are square with, so they accumulate over time. Sorting
  // outstanding balances first keeps the rows that need action from being buried. A
  // person counts as outstanding if *any* of their currencies is unsettled.
  const balanceEntries = Object.entries(balanceData.balanceAmountPerUser)
    .map(([userId, perCurrency]) => ({
      userId,
      balances: Object.entries(perCurrency ?? {})
        .map(([currency, amountOwed]) => ({ currency: currency as Currency, amountOwed }))
        .sort((a, b) => {
          const settledDifference =
            Number(isZeroMoney(a.amountOwed, a.currency)) -
            Number(isZeroMoney(b.amountOwed, b.currency));
          return settledDifference !== 0
            ? settledDifference
            : a.currency.localeCompare(b.currency);
        }),
    }))
    .filter(entry => entry.balances.length > 0)
    .sort((a, b) => {
      const isSettled = (entry: { balances: CurrencyBalance[] }) =>
        entry.balances.every(balance => isZeroMoney(balance.amountOwed, balance.currency));
      return Number(isSettled(a)) - Number(isSettled(b));
    });

  const openSettleModal = (participantId: string, balance: CurrencyBalance) => {
    setPendingChoice(null);
    setSelectedBalance({ participantId, ...balance });
    setIsModalOpen(true);
  };

  // With a single open balance there is nothing to choose, so the picker is skipped
  // and the amount step opens straight away.
  const handleSettleClick = (participantId: string, unsettled: CurrencyBalance[]) => {
    if (unsettled.length === 1) {
      openSettleModal(participantId, unsettled[0]);
      return;
    }
    setPendingChoice({ participantId, balances: unsettled });
  };

  const handleSettleSuccess = (settledAmount: Money, currency: Currency) => {
    const participantName = selectedBalance ? nameOf(selectedBalance.participantId) : null;

    setIsModalOpen(false);
    setSelectedBalance(null);

    // Naming the amount and the person makes the toast a receipt, so the user can
    // confirm what was recorded without reopening anything.
    showNotification(ActionNotificationCategory.BALANCE_SETTLED, {
      message: participantName
        ? `Settled ${formatMoney(settledAmount, currency)} with ${participantName}.`
        : undefined,
    });
  };

  // Prepare users for modal based on balance direction
  let users: { fromUser: ParticipantSummary; toUser: ParticipantSummary } | null = null;
  if (selectedBalance) {
    const participantDetails = participantDetailsMap.get(selectedBalance.participantId);
    const currentUserDetails = participantDetailsMap.get(currentUser.id)!;
    if (participantDetails) {
      if (toMinorUnits(selectedBalance.amountOwed, selectedBalance.currency) > 0) {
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
            balanceEntries.map(({ userId, balances }) => (
              <BalanceSummaryRow
                key={userId}
                userId={userId}
                participantName={nameOf(userId)}
                balances={balances}
                onSettleClick={handleSettleClick}
              />
            ))
          )}
        </div>
      </div>

      {pendingChoice && (
        <SettleBalancePicker
          isOpen
          participantName={nameOf(pendingChoice.participantId)}
          balances={pendingChoice.balances}
          onCancel={() => setPendingChoice(null)}
          onSelect={(balance) => openSettleModal(pendingChoice.participantId, balance)}
        />
      )}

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
          currency={selectedBalance.currency}
          onSuccess={handleSettleSuccess}
          onSettleUp={settleUpBalance}
        />
      )}
    </div>
  );
}
