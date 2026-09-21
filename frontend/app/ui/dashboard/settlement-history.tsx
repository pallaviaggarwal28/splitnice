'use client';

import clsx from 'clsx';
import { use } from 'react';
import { ArrowsRightLeftIcon, BanknotesIcon, ReceiptPercentIcon } from '@heroicons/react/24/outline';
import { lusitana } from '@/app/ui/fonts';
import { SettlementHistory, StatementEntry, StatementEntryType } from '@/app/lib/definitions';
import { ApiError, isNotFoundError } from '@/app/lib/errors';
import { ErrorState } from '@/app/ui/common/error-state';

import { formatDateTimeToLocal } from '@/app/lib/utils';

interface SettlementHistoryViewProps {
  history: Promise<[SettlementHistory | null, ApiError | null]>;
}

/** Describes a pairwise balance in plain words, from the viewing user's side. */
const describeBalance = (balance: number, otherName: string): string => {
  if (balance > 0) return `${otherName} owes you`;
  if (balance < 0) return `You owe ${otherName}`;
  return 'All settled up';
};

const balanceColour = (balance: number): string =>
  balance < 0 ? 'text-red-600' : 'text-green-600';

/** Signed, from the viewing user's side: a leading + means it is in their favour. */
const formatSigned = (amount: number): string =>
  `${amount > 0 ? '+' : ''}${amount.toFixed(2)}`;

function SummaryCard({
  label,
  value,
  icon: Icon,
  valueClass,
}: {
  label: string;
  value: string;
  icon: React.ElementType;
  valueClass?: string;
}) {
  return (
    <div className="rounded-xl bg-gray-50 p-4">
      <div className="flex items-center gap-2 text-sm text-gray-500">
        <Icon className="h-5 w-5" />
        <span>{label}</span>
      </div>
      <p className={clsx(`${lusitana.className} mt-2 text-2xl`, valueClass)}>{value}</p>
    </div>
  );
}

function StatementRow({
  entry,
  otherName,
}: {
  entry: StatementEntry;
  otherName: string;
}) {
  const isSettlement = entry.entryType === StatementEntryType.SETTLEMENT;

  // A settlement has no payer of its own, so the subtitle names whoever recorded it.
  const subtitle = isSettlement
    ? `Recorded by ${entry.settledBy?.name ?? 'Unknown user'}`
    : `Paid by ${entry.paidBy?.name ?? 'Unknown user'} · Total ${entry.totalTransactionAmount.toFixed(2)}`;

  return (
    <tr className="border-b text-sm last-of-type:border-none">
      <td className="py-3 pl-4 pr-3 whitespace-nowrap text-gray-500">
        {formatDateTimeToLocal(entry.date)}
      </td>
      <td className="px-3 py-3">
        <div className="flex items-center gap-2">
          {isSettlement ? (
            <BanknotesIcon className="h-5 w-5 shrink-0 text-blue-600" />
          ) : (
            <ReceiptPercentIcon className="h-5 w-5 shrink-0 text-gray-400" />
          )}
          <div>
            <p className="font-medium text-gray-900">{entry.description}</p>
            <p className="text-xs text-gray-500">{subtitle}</p>
          </div>
        </div>
      </td>
      <td
        className={clsx(
          'px-3 py-3 text-right whitespace-nowrap font-medium',
          entry.amountOwedChange < 0 ? 'text-red-600' : 'text-green-600',
        )}
      >
        {formatSigned(entry.amountOwedChange)}
      </td>
      <td className="py-3 pl-3 pr-4 text-right whitespace-nowrap text-gray-900">
        <span className="block">{Math.abs(entry.totalBalanceToBeSettled).toFixed(2)}</span>
        <span className="text-xs text-gray-500">
          {describeBalance(entry.totalBalanceToBeSettled, otherName)}
        </span>
      </td>
    </tr>
  );
}

/**
 * A running account statement between the current user and one other user.
 *
 * Settlements are never allocated to particular expenses - a payment simply moves the
 * balance - so this reads like a bank statement rather than a list of debts marked
 * paid. The last balance in the table is the balance shown on the dashboard.
 */
export default function SettlementHistoryView({
  history,
}: SettlementHistoryViewProps): React.ReactNode {
  const [historyData, historyError] = use(history);

  // A 404 means the other user no longer exists. Someone you have simply never shared
  // an expense with is a valid, empty history rather than an error.
  if (isNotFoundError(historyError)) {
    return (
      <ErrorState
        message="This user could not be found."
        title="Activity Details"
        showTitle
        layout="full"
      />
    );
  }

  if (!historyData || historyError) {
    return (
      <ErrorState
        message="Failed to load activity details"
        title="Activity Details"
        showTitle
        layout="full"
      />
    );
  }

  const { otherUser, balanceToSettle, totalShareToPay, totalSettledAmount, entries } = historyData;

  return (
    <div className="w-full">
      <div className="mb-6 flex items-center gap-3">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-blue-100 text-lg font-medium text-blue-700">
          {otherUser.name.charAt(0).toUpperCase()}
        </span>
        <div>
          <p className={`${lusitana.className} text-xl md:text-2xl`}>{otherUser.name}</p>
          <p className="text-sm text-gray-500">
            Every expense you shared and every settlement you made.
          </p>
        </div>
      </div>

      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <SummaryCard
          label={describeBalance(balanceToSettle, otherUser.name)}
          value={Math.abs(balanceToSettle).toFixed(2)}
          icon={ArrowsRightLeftIcon}
          valueClass={balanceColour(balanceToSettle)}
        />
        <SummaryCard
          label="Amount owed over time"
          value={formatSigned(totalShareToPay)}
          icon={ReceiptPercentIcon}
          valueClass={balanceColour(totalShareToPay)}
        />
        <SummaryCard
          label="Settled over time"
          value={totalSettledAmount.toFixed(2)}
          icon={BanknotesIcon}
        />
      </div>

      <div className="rounded-xl bg-gray-50 p-2 md:p-4">
        {entries.length === 0 ? (
          <div className="rounded-lg bg-white py-10 text-center">
            <p className={`${lusitana.className} text-lg text-gray-700`}>
              Nothing shared yet
            </p>
            <p className="mt-1 text-sm text-gray-500">
              You and {otherUser.name} have no expenses or settlements between you.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto rounded-lg bg-white">
            <table className="min-w-full">
              <thead className="border-b text-left text-sm font-normal text-gray-500">
                <tr>
                  <th scope="col" className="py-3 pl-4 pr-3 font-medium">Date</th>
                  <th scope="col" className="px-3 py-3 font-medium">Activity</th>
                  <th scope="col" className="px-3 py-3 text-right font-medium">Amount Owed</th>
                  <th scope="col" className="py-3 pl-3 pr-4 text-right font-medium">Balance</th>
                </tr>
              </thead>
              <tbody>
                {entries.map(entry => (
                  <StatementRow key={entry.id} entry={entry} otherName={otherUser.name} />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
