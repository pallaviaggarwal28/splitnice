'use client';

import clsx from 'clsx';
import { use } from 'react';
import { ArrowsRightLeftIcon, BanknotesIcon, ReceiptPercentIcon } from '@heroicons/react/24/outline';
import { lusitana } from '@/app/ui/fonts';
import {
  Currency,
  CurrencyStatement,
  Money,
  SettlementHistory,
  StatementEntry,
  StatementEntryType,
} from '@/app/lib/definitions';
import { ApiError, isNotFoundError } from '@/app/lib/errors';
import { ErrorState } from '@/app/ui/common/error-state';
import { absMoney, formatMoney, isNegativeMoney, isZeroMoney } from '@/app/lib/money-utils';
import { balanceDirectionLabel, balanceToneClass } from '@/app/ui/common/balance-direction';

import { formatDateTimeToLocal } from '@/app/lib/date-utils';

interface SettlementHistoryViewProps {
  history: Promise<[SettlementHistory | null, ApiError | null]>;
}

/**
 * Signed, from the viewing user's side: a leading + means it is in their favour.
 *
 * The sign is placed ahead of the whole thing rather than left on the number, so the
 * currency code stays adjacent to the amount it qualifies.
 */
const formatSignedMoney = (amount: Money, currency: Currency): string => {
  if (isZeroMoney(amount, currency)) return formatMoney(amount, currency);
  const sign = isNegativeMoney(amount, currency) ? '-' : '+';
  return `${sign}${formatMoney(absMoney(amount, currency), currency)}`;
};

function SummaryCard({
  label,
  value,
  icon: Icon,
  valueClass,
  caption,
}: {
  label: string;
  value: string;
  icon: React.ElementType;
  valueClass?: string;
  /** Reads the figure back in words, where the number alone is ambiguous. */
  caption?: string;
}) {
  return (
    <div className="rounded-xl bg-gray-50 p-4">
      <div className="flex items-center gap-2 text-sm text-gray-500">
        <Icon className="h-5 w-5" />
        <span>{label}</span>
      </div>
      <p className={clsx(`${lusitana.className} mt-2 text-2xl`, valueClass)}>{value}</p>
      {caption ? <p className="mt-1 text-xs text-gray-500">{caption}</p> : null}
    </div>
  );
}

function StatementRow({
  entry,
  currency,
  otherName,
}: {
  entry: StatementEntry;
  currency: Currency;
  otherName: string;
}) {
  const isSettlement = entry.entryType === StatementEntryType.SETTLEMENT;

  // A settlement has no payer of its own, so the subtitle names whoever recorded it.
  const subtitle = isSettlement
    ? `Recorded by ${entry.settledBy?.name ?? 'Unknown user'}`
    : `Paid by ${entry.paidBy?.name ?? 'Unknown user'} · Total ${formatMoney(entry.totalTransactionAmount, currency)}`;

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
          balanceToneClass(entry.amountOwedChange, currency),
        )}
      >
        {formatSignedMoney(entry.amountOwedChange, currency)}
      </td>
      <td className="py-3 pl-3 pr-4 text-right whitespace-nowrap text-gray-900">
        <span className="block">
          {formatMoney(absMoney(entry.totalBalanceToBeSettled, currency), currency)}
        </span>
        <span className="text-xs text-gray-500">
          {balanceDirectionLabel(entry.totalBalanceToBeSettled, currency, otherName)
            ?? 'All settled up'}
        </span>
      </td>
    </tr>
  );
}

/**
 * One currency's statement: its own totals and its own running balance.
 *
 * Currencies are never converted into one another, so they are never combined into a
 * single figure either - each is a self-contained account that settles on its own.
 */
function CurrencyStatementSection({
  statement,
  otherName,
}: {
  statement: CurrencyStatement;
  otherName: string;
}) {
  const { currency, balanceToSettle, totalShareToPay, totalSettledAmount, entries } = statement;

  return (
    <section className="mb-8 last:mb-0">
      <h3 className={`${lusitana.className} mb-3 text-lg text-gray-800`}>{currency}</h3>

      <div className="mb-4 grid gap-4 sm:grid-cols-3">
        {/*
          A static label, like the two cards beside it. Deriving it from the value
          turned the field name into a status - it read "You owe Ana" until the debt
          was cleared and then "All settled up", which next to "Settled over time"
          says something different again. The direction moves to the caption, where
          changing wording is expected, and drops out entirely at zero: a settled
          balance has no side to be on.
        */}
        <SummaryCard
          label="Outstanding balance"
          value={formatMoney(absMoney(balanceToSettle, currency), currency)}
          icon={ArrowsRightLeftIcon}
          valueClass={balanceToneClass(balanceToSettle, currency)}
          caption={balanceDirectionLabel(balanceToSettle, currency, otherName) ?? 'Settled'}
        />
        <SummaryCard
          label="Amount owed over time"
          value={formatSignedMoney(totalShareToPay, currency)}
          icon={ReceiptPercentIcon}
          valueClass={balanceToneClass(totalShareToPay, currency)}
        />
        <SummaryCard
          label="Settled over time"
          value={formatMoney(totalSettledAmount, currency)}
          icon={BanknotesIcon}
        />
      </div>

      <div className="rounded-xl bg-gray-50 p-2 md:p-4">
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
                <StatementRow
                  key={entry.id}
                  entry={entry}
                  currency={currency}
                  otherName={otherName}
                />
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}

/**
 * A running account statement between the current user and one other user.
 *
 * Settlements are never allocated to particular expenses - a payment simply moves the
 * balance - so this reads like a bank statement rather than a list of debts marked
 * paid. The last balance in each table is the balance shown on the dashboard for that
 * currency.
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

  const { otherUser, statements } = historyData;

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

      {statements.length === 0 ? (
        <div className="rounded-xl bg-gray-50 p-2 md:p-4">
          <div className="rounded-lg bg-white py-10 text-center">
            <p className={`${lusitana.className} text-lg text-gray-700`}>
              Nothing shared yet
            </p>
            <p className="mt-1 text-sm text-gray-500">
              You and {otherUser.name} have no expenses or settlements between you.
            </p>
          </div>
        </div>
      ) : (
        statements.map(statement => (
          <CurrencyStatementSection
            key={statement.currency}
            statement={statement}
            otherName={otherUser.name}
          />
        ))
      )}
    </div>
  );
}
