import { Suspense } from 'react';
import Breadcrumbs from '@/app/ui/breadcrumbs';
import DataSync from '@/app/ui/common/data-sync';
import SpendByCategoryPanel from '@/app/ui/insights/spend-by-category';
import { SpendByCategorySkeleton } from '@/app/ui/skeletons';
import { fetchSpendByCategory } from '@/app/lib/api/expense-api';
import { revalidateDashboardData } from '@/app/lib/actions/cache-actions';
import { defaultSpendWindow } from '@/app/lib/date-utils';

export default async function Page(props: {
  searchParams?: Promise<{ spendFrom?: string; spendTo?: string }>;
}) {
  // Resolved here rather than left to the backend's own default, so the panel's date
  // inputs can show which window the figures actually cover.
  const searchParams = await props.searchParams;
  const defaults = defaultSpendWindow();
  const spendFrom = searchParams?.spendFrom || defaults.fromDate;
  const spendTo = searchParams?.spendTo || defaults.toDate;

  const spendByCategory = fetchSpendByCategory(spendFrom, spendTo);
  const pageRefreshTimestamp = Date.now();

  return (
    <main>
      <Breadcrumbs
        breadcrumbs={[
          { label: 'Dashboard', href: '/dashboard' },
          { label: 'Insights', href: '/dashboard/insights', active: true },
        ]}
      />
      <div className="mt-4 mb-8 flex items-center justify-between gap-2">
        <DataSync
          onRefresh={revalidateDashboardData}
          pageRefreshTimestamp={pageRefreshTimestamp}
        />
      </div>
      {/* Keyed on the window so changing the dates shows the skeleton again instead
          of leaving the previous period's chart on screen while it loads. */}
      <Suspense key={`${spendFrom}:${spendTo}`} fallback={<SpendByCategorySkeleton />}>
        <SpendByCategoryPanel
          spendByCategory={spendByCategory}
          fromDate={spendFrom}
          toDate={spendTo}
        />
      </Suspense>
    </main>
  );
}
