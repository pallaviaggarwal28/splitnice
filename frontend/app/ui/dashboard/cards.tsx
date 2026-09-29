'use client';

import { lusitana } from '@/app/ui/fonts';
import clsx from 'clsx';
import { CurrencyBalanceSummary, FinalBalance, Money } from '@/app/lib/definitions';
import { formatAmount, formatMoney } from '@/app/lib/money-utils';
import { ApiError, isNotFoundError } from '@/app/lib/errors';
import { balanceToneClass } from '@/app/ui/common/balance-direction';
import { ErrorState } from '@/app/ui/common/error-state';
import { CheckCircleIcon } from '@heroicons/react/24/outline';
import { use } from 'react';

interface CardWrapperProps {
  finalBalance: Promise<[FinalBalance | null, ApiError | null]>;
}

/**
 * Summary totals: three cards, each listing one line per currency.
 *
 * Currencies are never combined into a single figure. Applying an exchange rate would
 * make a stored debt appear to change value as the rate moved, so each currency is
 * summarised, and settled, in its own right. They are stacked as lines *within* a
 * card rather than given a row of cards each, so a user who deals in three currencies
 * sees three lines instead of nine boxes pushing the rest of the dashboard offscreen.
 */
export default function CardWrapper({ finalBalance }: CardWrapperProps) {
  const [data, error] = use(finalBalance);

  // Handle 404 (no balance data) - user has no expenses
  if (isNotFoundError(error)) {
    return (
      <ErrorState
        message="You do not have any expenses yet."
        title="No expenses recorded"
        showTitle
        layout="card"
      />
    );
  }

  // Handle other errors
  if (error || !data) {
    return (
      <ErrorState
        message="Failed to load balance data"
        layout="card"
      />
    );
  }

  const balances = data.balances ?? [];

  // A balance sheet that exists but holds nothing live: every currency has reached
  // exact zero. Distinct from the 404 above, which means no expense was ever recorded.
  if (balances.length === 0) {
    return (
      <div className="flex flex-col items-center gap-2 rounded-xl bg-gray-50 p-8 text-center shadow-sm">
        <CheckCircleIcon className="h-10 w-10 text-green-600" />
        <p className={`${lusitana.className} text-lg text-green-700`}>
          You&apos;re all settled up
        </p>
        <p className="text-sm text-gray-500">
          No outstanding balances in any currency.
        </p>
      </div>
    );
  }

  return (
    <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
      <Card
        title="Total Balance Amount"
        balances={balances}
        pick={(balance) => balance.totalBalanceAmount}
        tone="net"
      />
      <Card
        title="Amount to get back"
        balances={balances}
        pick={(balance) => balance.amountOwedToMe}
        tone="credit"
      />
      <Card
        title="Amount to pay"
        balances={balances}
        pick={(balance) => balance.amountIOwe}
        tone="debit"
      />
    </div>
  );
}

/**
 * What the figures on a card mean, which decides their colour.
 *
 * "credit" and "debit" cards hold one-sided totals that are always in the same
 * direction, so their colour is fixed - it labels the card, not the number. "net" is
 * the only one that can fall either way, so it is coloured per line by its own sign.
 */
type CardTone = 'net' | 'credit' | 'debit';

interface CardProps {
  title: string;
  balances: CurrencyBalanceSummary[];
  /** Which of the three figures this card reads off each currency's summary. */
  pick: (balance: CurrencyBalanceSummary) => Money;
  tone: CardTone;
}

export function Card({ title, balances, pick, tone }: CardProps) {
  // A single currency needs no currency label on the line - the formatted amount
  // already carries it - but with several, the rows have to stay distinguishable.
  const isMultiCurrency = balances.length > 1;

  return (
    <div className="rounded-xl bg-gray-50 p-2 shadow-sm">
      <div className="flex p-4">
        <h3 className="ml-2 text-sm font-medium">{title}</h3>
      </div>
      <div
        className={clsx(
          'rounded-xl bg-white px-4',
          // A single line keeps the original tall, centred look; several lines are
          // packed tighter so the card does not grow without bound.
          isMultiCurrency ? 'space-y-2 py-4' : 'py-8',
        )}
      >
        {balances.map((balance) => {
          const amount = pick(balance);
          // Each currency is coloured on its own sign: the same person can be owed
          // money in one currency and owe it in another, and a single colour for the
          // card would misreport one of them.
          const toneClass =
            tone === 'net'
              ? balanceToneClass(amount, balance.currency)
              : tone === 'credit'
                ? 'text-green-600'
                : 'text-red-600';

          return (
            <div
              key={balance.currency}
              className={clsx(
                'flex items-baseline gap-3',
                isMultiCurrency ? 'justify-between' : 'justify-center',
              )}
            >
              {isMultiCurrency && (
                <span className="text-xs font-medium tracking-wide text-gray-500">
                  {balance.currency}
                </span>
              )}
              <p
                className={clsx(
                  `${lusitana.className} truncate text-center`,
                  isMultiCurrency ? 'text-l' : 'text-xl',
                  toneClass,
                )}
              >
                {isMultiCurrency
                  ? formatAmount(amount, balance.currency)
                  : formatMoney(amount, balance.currency)}
              </p>
            </div>
          );
        })}
      </div>
    </div>
  );
}
