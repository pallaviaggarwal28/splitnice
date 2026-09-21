import { lusitana } from '@/app/ui/fonts';
import { CardsSkeleton, BalanceDetailsSkeleton, LatestExpenseDetailsSkeleton } from '@/app/ui/skeletons';
import { Suspense } from 'react';
import DashboardContent from '@/app/ui/dashboard/dashboard-content';
import { fetchBalanceDetails, fetchFinalBalance, getCurrentLoggedInUser, fetchLatestExpenses } from '@/app/lib/data';
import DataSync from '@/app/ui/common/data-sync';
import { revalidateDashboardData } from '@/app/lib/actions';
import { authErrorClassification } from '@/app/lib/errors';
import SessionExpired from '@/app/ui/common/session-expired';
 
export default async function Page() {
  const [loggedInUser, loggedInUserError] = await getCurrentLoggedInUser()

  if (authErrorClassification(loggedInUserError)) {
    return <SessionExpired />;
  }

  if (loggedInUserError || !loggedInUser) {
    return <p className="mt-4 text-gray-400">Something went wrong while fetching data.</p>;
  }

  const finalBalance = fetchFinalBalance()
  const balanceDetails = fetchBalanceDetails()
  const latestExpenses = fetchLatestExpenses()
  const pageRefreshTimestamp = Date.now()

  return (
    <main>
      <div className="flex items-center justify-between mb-6">
        <h1 className={`${lusitana.className} text-xl md:text-2xl`}>
          {"Welcome ".concat(loggedInUser.name)} 
        </h1>
        <DataSync onRefresh={revalidateDashboardData} pageRefreshTimestamp={pageRefreshTimestamp} />
      </div>
      <Suspense
        fallback={
          <>
            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
              <CardsSkeleton />
            </div>
            <div className="mt-6 grid grid-cols-1 gap-6 md:grid-cols-4 lg:grid-cols-8">
              <BalanceDetailsSkeleton />
              <LatestExpenseDetailsSkeleton />
            </div>
          </>
        }
      >
        <DashboardContent
          finalBalance={finalBalance}
          balanceDetails={balanceDetails}
          latestExpenses={latestExpenses}
          currentUser={loggedInUser}
        />
      </Suspense>
    </main>
  );
}
