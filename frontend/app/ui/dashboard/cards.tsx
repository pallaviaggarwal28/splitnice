'use client';

import { lusitana } from '@/app/ui/fonts';
import clsx from 'clsx';
import { FinalBalance } from '@/app/lib/definitions';
import { ApiError, isNotFoundError } from '@/app/lib/errors';
import { ErrorState } from '@/app/ui/common/error-state';
import { use } from 'react';

interface CardWrapperProps {
  finalBalance: Promise<[FinalBalance | null, ApiError | null]>;
}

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

  const totalBalanceAmount = data?.totalBalanceAmount ?? 0;
  const amountOwedToMe = data?.amountOwedToMe ?? 0;
  const amountIOwe = data?.amountIOwe ?? 0;

  return (
    <>
      <Card
        title="Total Balance Amount"
        value={totalBalanceAmount}
        label="totalBalanceAmount"
      />
      <Card
        title="Amount to get back"
        value={amountOwedToMe}
        label="amountPeopleOweMe"
      />
      <Card
        title="Amount to pay"
        value={amountIOwe}
        label="amountIOwe"
      />
    </>
  );
}

interface CardProps {
  title: string;
  value: number | string;
  label: string;
}

export function Card({ title, value, label }: CardProps) {
  return (
    <div className="rounded-xl bg-gray-50 p-2 shadow-sm">
      <div className="flex p-4">
        <h3 className="ml-2 text-sm font-medium">{title}</h3>
      </div>
      <p
        className={clsx(
          `${lusitana.className} truncate rounded-xl bg-white px-4 py-8 text-center text-2xl`,
          {
            'text-green-600': label === 'amountPeopleOweMe',
            'text-red-600': label === 'amountIOwe',
          },
        )}
      >
        {value}
      </p>
    </div>
  );
}
