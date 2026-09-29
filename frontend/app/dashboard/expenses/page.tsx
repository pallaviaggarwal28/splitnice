import { Suspense } from 'react';
import Breadcrumbs from '@/app/ui/breadcrumbs';
import ExpenseTable from '@/app/ui/expenses/expense-table';
import { CreateExpense } from '@/app/ui/expenses/expense-buttons';
import { ExpenseTableSkeleton, FilterSkeleton } from '@/app/ui/skeletons';
import { fetchAllExpenses } from '@/app/lib/api/expense-api';
import { ApiResponse, isNotFoundError, parseError } from '@/app/lib/errors';
import Pagination from '@/app/ui/expenses/pagination';
import DataSync from '@/app/ui/common/data-sync';
import { revalidateDashboardData } from '@/app/lib/actions/cache-actions';
import CategoryFilter from '@/app/ui/expenses/category-filter';
import ParticipantFilter from '@/app/ui/expenses/participant-filter';
import { BasicUserDetails, ExpenseCategory } from '@/app/lib/definitions';
import { getAllParticipants } from '@/app/lib/api/user-api';
import { isValidUuid } from '@/app/lib/validation-utils';
import { categoryLabel } from '@/app/ui/expenses/category-meta';

/**
 * Wording for a filter that matched nothing.
 *
 * An empty filtered list is not an empty account, so it must not reuse the generic
 * "no expenses yet" - that reads as though the filter is broken. The active filters
 * are named back to the user, since they are the only reason the list is empty.
 *
 * The person's name can be missing even when that filter is on, if the participants
 * request failed or the id came from a hand-edited URL, so it is never interpolated
 * unchecked.
 */
function noMatchesMessage(categoryName?: string, participantName?: string) {
    if (categoryName && participantName) {
        return `No ${categoryName} expenses shared with ${participantName}.`;
    }
    if (participantName) {
        return `No expenses shared with ${participantName}.`;
    }
    if (categoryName) {
        return `No ${categoryName} expenses found. Choose another category to see more.`;
    }
    return 'No expenses match the filters you have chosen.';
}

async function AllExpenses({
    page,
    category,
    participantId,
    participantsPromise,
}: {
    page: number;
    category?: ExpenseCategory;
    participantId?: string;
    participantsPromise: Promise<ApiResponse<BasicUserDetails[]>>;
}) {
    const [data, expensesError] = await fetchAllExpenses(page, category, participantId);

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

    // A filter that matches nothing is not an empty account, so it gets its own
    // wording - the generic "no expenses yet" would suggest the filter is broken.
    if ((category || participantId) && expenses.length === 0) {
        // Awaited only here, and only to turn the id in the URL into a name. The
        // request is already in flight for the filter itself, and the expenses have
        // been fetched by this point, so this adds no waterfall to the common path.
        const [participants] = participantId ? await participantsPromise : [null];
        const participantName = participants?.find(person => person.id === participantId)?.name;

        return (
            <p className="mt-4 text-gray-400">
                {noMatchesMessage(
                    category ? categoryLabel(category) : undefined,
                    participantName,
                )}
            </p>
        );
    }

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
    searchParams?: Promise<{ page?: string; category?: string; participant?: string }>;
}) {
    const resolvedParams = await searchParams;
    const currentPage = Number(resolvedParams?.page) || 1;
    // Validated against the enum rather than forwarded blindly: an unknown value in a
    // hand-edited URL would otherwise reach the backend and come back a 422.
    const rawCategory = resolvedParams?.category;
    const category = Object.values(ExpenseCategory).includes(rawCategory as ExpenseCategory)
        ? (rawCategory as ExpenseCategory)
        : undefined;

    // Only the shape is checked here, for the same reason: the backend types this as a
    // UUID and would answer 422 for anything else. Whether the id is someone the user
    // actually shares expenses with is left to the backend, which simply matches
    // nothing - and the filter is already confined to the caller's own expenses.
    const participantId = isValidUuid(resolvedParams?.participant)
        ? resolvedParams?.participant
        : undefined;

    // Started, not awaited. The filter is secondary to the list, so the page streams
    // while this is in flight rather than holding the expenses back for it.
    //
    // The catch matters only because this promise is unawaited and read with `use`.
    // Every other caller awaits these tuples inside a try-free render and treats them
    // as non-throwing, which holds - but here a rejection would surface during the
    // client render and reach the error boundary, losing the whole page to a failure
    // in one dropdown. Folded into the normal error half of the tuple instead.
    const participantsPromise: Promise<ApiResponse<BasicUserDetails[]>> = getAllParticipants()
        .catch(error => [null, parseError(error)]);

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
                <div className="flex items-center gap-2">
                    <Suspense fallback={<FilterSkeleton />}>
                        <ParticipantFilter
                            participantsPromise={participantsPromise}
                            selected={participantId}
                        />
                    </Suspense>
                    <CategoryFilter selected={category} />
                    <CreateExpense />
                </div>
            </div>
            <div className="mt-6 flow-root">
                {/* Keyed so changing the filter or page shows the skeleton again
                    rather than holding the previous rows on screen while loading. */}
                <Suspense
                    key={`${category ?? 'all'}:${participantId ?? 'all'}:${currentPage}`}
                    fallback={<ExpenseTableSkeleton />}
                >
                    <AllExpenses
                        page={currentPage}
                        category={category}
                        participantId={participantId}
                        participantsPromise={participantsPromise}
                    />
                </Suspense>
            </div>
        </main>
    );
}
