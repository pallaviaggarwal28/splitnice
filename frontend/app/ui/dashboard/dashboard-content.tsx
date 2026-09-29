'use client';

import { Suspense, use } from 'react';
import { BasicUserDetails, BalanceAmountDetails, ExpenseDetails, FinalBalance } from '@/app/lib/definitions';
import { ApiError, isNotFoundError } from '@/app/lib/errors';
import { CardsSkeleton, LatestExpenseDetailsSkeleton } from '@/app/ui/skeletons';
import CardWrapper from '@/app/ui/dashboard/cards';
import BalanceDetails from '@/app/ui/dashboard/balance-details';
import LatestExpenseDetails from '@/app/ui/dashboard/latest-expense-details';
import EmptyDashboard from '@/app/ui/dashboard/empty-dashboard';

interface DashboardContentProps {
  finalBalance: Promise<[FinalBalance | null, ApiError | null]>;
  balanceDetails: Promise<[BalanceAmountDetails | null, ApiError | null]>;
  latestExpenses: Promise<[ExpenseDetails[] | null, ApiError | null]>;
  currentUser: BasicUserDetails;
}

/**
 * Chooses between the first-run panel and the usual dashboard.
 *
 * The decision is made here rather than in the page so the page is not suspended by
 * it: awaiting there would hold back the whole shell, including the skeletons below.
 *
 * A missing balance sheet is the signal, not an empty expense list. The row is written
 * the first time a user takes part in an expense and then survives everything short of
 * account deletion - settling up only empties it, and deleting the last expense leaves
 * it behind. Someone who cleared out their expenses is a returning user, not a new one.
 */
export default function DashboardContent({
  finalBalance,
  balanceDetails,
  latestExpenses,
  currentUser,
}: DashboardContentProps) {
  const [balanceData, balanceError] = use(balanceDetails);

  // Only a 404 means there is no row. A genuine failure falls through to the usual
  // layout, where the balance section reports it.
  if (isNotFoundError(balanceError)) {
    return <EmptyDashboard />;
  }

  return (
    <>
      {/* CardWrapper lays out its own grid of three cards, so there is no outer grid
          here to fix the card count. */}
      <Suspense fallback={<CardsSkeleton />}>
        <CardWrapper finalBalance={finalBalance} />
      </Suspense>
      <div className="mt-6 grid grid-cols-1 gap-6 md:grid-cols-4 lg:grid-cols-8">
        <BalanceDetails
          balanceData={balanceData}
          balanceError={balanceError}
          currentUser={currentUser}
        />
        <Suspense fallback={<LatestExpenseDetailsSkeleton />}>
          <LatestExpenseDetails expenseDetails={latestExpenses} />
        </Suspense>
      </div>
    </>
  );
}
