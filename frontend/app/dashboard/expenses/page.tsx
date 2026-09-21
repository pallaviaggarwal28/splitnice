import { Suspense } from 'react';
import Breadcrumbs from '@/app/ui/breadcrumbs';
import ExpenseTable from '@/app/ui/expenses/expense-table';
import { CreateExpense } from '@/app/ui/expenses/buttons';
import { ExpenseTableSkeleton } from '@/app/ui/skeletons';
import { fetchAllExpenses } from '@/app/lib/data';
import { isNotFoundError } from '@/app/lib/errors';
import Pagination from '@/app/ui/expenses/pagination';
import DataSync from '@/app/ui/common/data-sync';
import { revalidateDashboardData } from '@/app/lib/actions';

async function AllExpenses({ page }: { page: number }) {
    const [data, expensesError] = await fetchAllExpenses(page);

    // The backend returns 404 when the user has no expenses yet, which is an empty
    // state rather than a failure - fall through and render the empty table.
    if (expensesError && !isNotFoundError(expensesError)) {
        return (
            <p className="mt-4 text-gray-400">
                Something went wrong while fetching data.
            </p>
        );
    }

    const expenses = data?.expenses ?? [];
    const totalPages = data?.totalPages ?? 1;
    const currentPage = data?.currentPage ?? 1;

    return (
        <>
            <ExpenseTable expenses={expenses} variant="full" />
            <div className="mt-5 flex w-full justify-center">
                <Pagination totalPages={totalPages} currentPage={currentPage} />
            </div>
        </>
    );
}

export default async function Page({
    searchParams,
}: {
    searchParams?: Promise<{ page?: string }>;
}) {
    const resolvedParams = await searchParams;
    const currentPage = Number(resolvedParams?.page) || 1;
    const pageRefreshTimestamp = Date.now();

    return (
        <main>
            <Breadcrumbs
                breadcrumbs={[
                    { label: 'Dashboard', href: '/dashboard' },
                    { label: 'Expenses', href: '/dashboard/expenses', active: true },
                ]}
            />
            <div className="mt-4 flex items-center justify-between gap-2">
                <DataSync
                    onRefresh={revalidateDashboardData}
                    pageRefreshTimestamp={pageRefreshTimestamp}
                />
                <CreateExpense />
            </div>
            <div className="mt-6 flow-root">
                <Suspense fallback={<ExpenseTableSkeleton />}>
                    <AllExpenses page={currentPage} />
                </Suspense>
            </div>
        </main>
    );
}
