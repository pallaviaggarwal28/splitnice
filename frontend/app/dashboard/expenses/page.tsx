import { Suspense } from 'react';
import Breadcrumbs from '@/app/ui/breadcrumbs';
import ExpenseTable from '@/app/ui/expenses/expense-table';
import { CreateExpense } from '@/app/ui/expenses/buttons';
import { ExpenseTableSkeleton } from '@/app/ui/skeletons';
import { fetchAllExpenses, getAllParticipants } from '@/app/lib/data';
import Pagination from '@/app/ui/expenses/pagination';

async function AllExpenses({ page }: { page: number }) {
    const [data, expensesError] = await fetchAllExpenses(page);
    const [participants, participantsError] = await getAllParticipants();

    if (participants == null || participantsError) {
        return (
            <p className="mt-4 text-gray-400">
                Something went wrong while fetching data.
            </p>
        );
    }

    // The backend returns 404 when the user has no expenses yet.
    if (expensesError && !String(expensesError).includes('404')) {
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
            <ExpenseTable
                expenses={expenses}
                participants={participants}
                variant="full"
            />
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

    return (
        <main>
            <Breadcrumbs
                breadcrumbs={[
                    { label: 'Dashboard', href: '/dashboard' },
                    { label: 'Expenses', href: '/dashboard/expenses', active: true },
                ]}
            />
            <div className="mt-4 flex items-center justify-end gap-2">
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
