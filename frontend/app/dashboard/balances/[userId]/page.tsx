import { Suspense } from 'react';
import Breadcrumbs from '@/app/ui/breadcrumbs';
import SettlementHistoryView from '@/app/ui/dashboard/settlement-history';
import { SettlementHistorySkeleton } from '@/app/ui/skeletons';
import { fetchSettlementHistory } from '@/app/lib/api/expense-api';

export function generateStaticParams() {
  return [{ userId: 'placeholder' }];
}

/**
 * Activity details between the logged in user and one other user.
 *
 * `userId` is the *other* party. The logged in side is never in the URL: the backend
 * derives it from the bearer token, which also stops the page being pointed at someone
 * else's history.
 */
export default async function Page({
  params,
}: {
  params: Promise<{ userId: string }>;
}) {
  const { userId } = await params;

  // Deliberately not awaited: the fetch is handed to the view as a promise so the
  // breadcrumb renders immediately and only the details below suspend.
  const history = fetchSettlementHistory(userId);

  return (
    <main>
      <Breadcrumbs
        breadcrumbs={[
          { label: 'Dashboard', href: '/dashboard' },
          {
            label: 'Activity Details',
            href: `/dashboard/balances/${userId}`,
            active: true,
          },
        ]}
      />
      <Suspense fallback={<SettlementHistorySkeleton />}>
        <SettlementHistoryView history={history} />
      </Suspense>
    </main>
  );
}
