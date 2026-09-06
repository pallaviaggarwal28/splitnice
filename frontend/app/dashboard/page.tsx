import { lusitana } from '@/app/ui/fonts';
import { CardsSkeleton, BalanceDetailsSkeleton, LatestExpenseDetailsSkeleton } from '@/app/ui/skeletons';
import CardWrapper from '@/app/ui/dashboard/cards';
import { Suspense } from 'react';
import BalanceDetails from '@/app/ui/dashboard/balance-details';
import LatestExpenseDetails from '@/app/ui/dashboard/latest-expense-details';
import { fetchBalanceDetails, fetchFinalBalance, getAllParticipants, getCurrentLoggedInUser, fetchLatestExpenses } from '@/app/lib/data';
import DataSync from '@/app/ui/common/data-sync';
import { revalidateDashboardData } from '@/app/lib/actions';
 
export default async function Page() {
  const [loggedInUser, loggedInUserError] = await getCurrentLoggedInUser()

  if (loggedInUserError || !loggedInUser) {
    return <p className="mt-4 text-gray-400">Something went wrong while fetching data.</p>;
  }

  const finalBalance = fetchFinalBalance()
  const participants = getAllParticipants()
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
      <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
        <Suspense fallback={<CardsSkeleton />}>
          <CardWrapper finalBalance={finalBalance}/>
        </Suspense>
      </div>
      <div className="mt-6 grid grid-cols-1 gap-6 md:grid-cols-4 lg:grid-cols-8">
        <Suspense fallback={<BalanceDetailsSkeleton />}>
          <BalanceDetails participants={participants} balanceDetails={balanceDetails} currentUser={loggedInUser}/>
        </Suspense>
        <Suspense fallback={<LatestExpenseDetailsSkeleton />}>
          <LatestExpenseDetails participants={participants} expenseDetails={latestExpenses}/>
        </Suspense>
      </div>
    </main>
  );
}
