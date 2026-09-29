// Loading animation
const shimmer =
  'before:absolute before:inset-0 before:-translate-x-full before:animate-[shimmer_2s_infinite] before:bg-gradient-to-r before:from-transparent before:via-white/60 before:to-transparent';

export function UserProfileSkeleton() {
  return (
    <div className="w-full">
      {/* Breadcrumbs skeleton */}
      <div className={`${shimmer} relative mb-6 h-5 w-48 overflow-hidden rounded-md bg-gray-100`} />

      {/* Profile Details Section */}
      <div
        className={`${shimmer} relative mb-8 overflow-hidden rounded-lg border border-gray-200 bg-white p-8 shadow-sm`}
      >
        <div className="space-y-6">
          {/* Name */}
          <div>
            <div className="h-4 w-12 rounded-md bg-gray-200" />
            <div className="mt-3 h-10 w-full rounded-md bg-gray-100" />
          </div>

          {/* Email */}
          <div>
            <div className="h-4 w-12 rounded-md bg-gray-200" />
            <div className="mt-3 h-10 w-full rounded-md bg-gray-100" />
          </div>

          {/* Member Since */}
          <div>
            <div className="h-4 w-20 rounded-md bg-gray-200" />
            <div className="mt-3 h-10 w-full rounded-md bg-gray-100" />
          </div>
        </div>
      </div>

      {/* Actions Row skeleton */}
      <div className="flex items-center justify-between gap-3">
        <div className="h-10 w-24 rounded-md bg-gray-200" />
        <div className="flex gap-3">
          <div className="h-10 w-32 rounded-md bg-gray-200" />
          <div className="h-10 w-40 rounded-md bg-gray-200" />
        </div>
      </div>
    </div>
  );
}

export function CardSkeleton() {
  return (
    <div
      className={`${shimmer} relative overflow-hidden rounded-xl bg-gray-100 p-2 shadow-sm`}
    >
      <div className="flex p-4">
        <div className="h-5 w-5 rounded-md bg-gray-200" />
        <div className="ml-2 h-6 w-16 rounded-md bg-gray-200 text-sm font-medium" />
      </div>
      <div className="flex items-center justify-center truncate rounded-xl bg-white px-4 py-8">
        <div className="h-7 w-20 rounded-md bg-gray-200" />
      </div>
    </div>
  );
}

export function CardsSkeleton() {
  return (
    <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
      <CardSkeleton />
      <CardSkeleton />
      <CardSkeleton />
    </div>
  );
}

export function ExpenseDetailsSkeleton() {
  return (
    <div className="flex flex-row items-center justify-between border-b border-gray-100 py-4">
      <div className="flex items-center">
        <div className="mr-2 h-8 w-8 rounded-full bg-gray-200" />
        <div className="min-w-0">
          <div className="h-5 w-40 rounded-md bg-gray-200" />
          <div className="mt-2 h-4 w-12 rounded-md bg-gray-200" />
        </div>
      </div>
      <div className="mt-2 h-4 w-12 rounded-md bg-gray-200" />
    </div>
  );
}

export function LatestExpenseDetailsSkeleton() {
  return (
    <div
      className={`${shimmer} relative flex w-full flex-col overflow-hidden md:col-span-4 lg:col-span-4`}
    >
      <div className="mb-4 h-8 w-36 rounded-md bg-gray-100" />
      <div className="flex grow flex-col justify-between rounded-xl bg-gray-100 p-4">
        <div className="bg-white px-6">
          <ExpenseDetailsSkeleton />
          <ExpenseDetailsSkeleton />
          <ExpenseDetailsSkeleton />
          <ExpenseDetailsSkeleton />
          <ExpenseDetailsSkeleton />
          <div className="flex items-center pb-2 pt-6">
            <div className="h-5 w-5 rounded-full bg-gray-200" />
            <div className="ml-2 h-4 w-20 rounded-md bg-gray-200" />
          </div>
        </div>
      </div>
    </div>
  );
}

export function BalanceByUserSkeleton() {
  return (
    <div className="flex flex-row items-center justify-between rounded-lg border border-gray-200 px-4 py-4">
      <div className="h-6 w-40 rounded-md bg-gray-200" />
      <div className="flex items-center gap-4">
        <div className="h-6 w-16 rounded-md bg-gray-200" />
        <div className="h-7 w-24 rounded-md bg-gray-200" />
      </div>
    </div>
  );
}

export function BalanceDetailsSkeleton() {
  return (
    <div
      className={`${shimmer} relative flex w-full flex-col overflow-hidden md:col-span-4 lg:col-span-4`}
    >
      <div className="mb-4 h-8 w-36 rounded-md bg-gray-100" />
      <div className="flex grow flex-col justify-between rounded-xl bg-gray-100 p-4">
        <div className="space-y-3 bg-white px-6 py-4">
          <BalanceByUserSkeleton />
          <BalanceByUserSkeleton />
          <BalanceByUserSkeleton />
          <BalanceByUserSkeleton />
        </div>
        <div className="flex items-center pb-2 pt-6">
          <div className="h-5 w-5 rounded-full bg-gray-200" />
          <div className="ml-2 h-4 w-20 rounded-md bg-gray-200" />
        </div>
      </div>
    </div>
  );
}

export default function DashboardSkeleton() {
  return (
    <>
      <div
        className={`${shimmer} relative mb-4 h-8 w-36 overflow-hidden rounded-md bg-gray-100`}
      />
      <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
        <CardSkeleton />
        <CardSkeleton />
        <CardSkeleton />
      </div>
      <div className="mt-6 grid grid-cols-1 gap-6 md:grid-cols-4 lg:grid-cols-8">
        <LatestExpenseDetailsSkeleton />
        <BalanceDetailsSkeleton />
      </div>
    </>
  );
}

export function ExpenseTableRowSkeleton() {
  return (
    <tr className="w-full border-b border-gray-100 last-of-type:border-none [&:first-child>td:first-child]:rounded-tl-lg [&:first-child>td:last-child]:rounded-tr-lg [&:last-child>td:first-child]:rounded-bl-lg [&:last-child>td:last-child]:rounded-br-lg">
      {/* Actions */}
      <td className="whitespace-nowrap py-3 pl-6 pr-2">
        <div className="flex gap-2">
          <div className="h-[38px] w-[38px] rounded bg-gray-100"></div>
          <div className="h-[38px] w-[38px] rounded bg-gray-100"></div>
        </div>
      </td>
      {/* Description */}
      <td className="relative overflow-hidden whitespace-nowrap py-3 pl-6 pr-3">
        <div className="h-6 w-32 rounded bg-gray-100"></div>
      </td>
      {/* Paid by */}
      <td className="whitespace-nowrap px-3 py-3">
        <div className="h-6 w-24 rounded bg-gray-100"></div>
      </td>
      {/* Participants */}
      <td className="whitespace-nowrap px-3 py-3">
        <div className="h-6 w-28 rounded bg-gray-100"></div>
      </td>
      {/* Amount */}
      <td className="whitespace-nowrap px-3 py-3">
        <div className="h-6 w-16 rounded bg-gray-100"></div>
      </td>
      {/* Split per participant */}
      <td className="whitespace-nowrap px-3 py-3">
        <div className="h-6 w-28 rounded bg-gray-100"></div>
        <div className="mt-1 h-6 w-28 rounded bg-gray-100"></div>
      </td>
      {/* Created date */}
      <td className="whitespace-nowrap px-3 py-3">
        <div className="h-6 w-24 rounded bg-gray-100"></div>
      </td>
      {/* Updated date */}
      <td className="whitespace-nowrap px-3 py-3">
        <div className="h-6 w-24 rounded bg-gray-100"></div>
      </td>
    </tr>
  );
}

export function ExpenseTableSkeleton() {
  return (
    <div className="mt-6 flow-root">
      <div className="inline-block min-w-full align-middle">
        <div className="rounded-lg bg-gray-50 p-2 md:pt-0">
          <table className="min-w-full text-gray-900">
            <thead className="rounded-lg text-left text-sm font-normal">
              <tr>
                <th scope="col" className="relative py-3 pl-6 pr-3">
                  <span className="sr-only">Actions</span>
                </th>
                <th scope="col" className="px-4 py-5 font-medium sm:pl-6">
                  Description
                </th>
                <th scope="col" className="px-3 py-5 font-medium">
                  Paid by
                </th>
                <th scope="col" className="px-3 py-5 font-medium">
                  Participants
                </th>
                <th scope="col" className="px-3 py-5 font-medium">
                  Amount
                </th>
                <th scope="col" className="px-3 py-5 font-medium">
                  Split
                </th>
                <th scope="col" className="px-3 py-5 font-medium">
                  Created Date
                </th>
                <th scope="col" className="px-3 py-5 font-medium">
                  Updated Date
                </th>
              </tr>
            </thead>
            <tbody className="bg-white">
              <ExpenseTableRowSkeleton />
              <ExpenseTableRowSkeleton />
              <ExpenseTableRowSkeleton />
              <ExpenseTableRowSkeleton />
              <ExpenseTableRowSkeleton />
              <ExpenseTableRowSkeleton />
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

export function FormSkeleton() {
  return (
    <div className={`${shimmer} relative w-full max-w-md mx-auto overflow-hidden`}>
      <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-8">
        {/* Title */}
        <div className="h-8 w-48 rounded bg-gray-200 mb-3" />
        {/* Description */}
        <div className="h-4 w-64 rounded bg-gray-200 mb-6" />
        
        {/* Form fields */}
        <div className="space-y-5">
          {/* Field 1 */}
          <div>
            <div className="h-4 w-20 rounded bg-gray-200 mb-2" />
            <div className="h-10 w-full rounded bg-gray-200" />
          </div>
          
          {/* Field 2 */}
          <div>
            <div className="h-4 w-24 rounded bg-gray-200 mb-2" />
            <div className="h-10 w-full rounded bg-gray-200" />
          </div>
          
          {/* Field 3 */}
          <div>
            <div className="h-4 w-28 rounded bg-gray-200 mb-2" />
            <div className="h-10 w-full rounded bg-gray-200" />
          </div>
          
          {/* Button */}
          <div className="h-10 w-full rounded bg-gray-200 mt-6" />
        </div>
      </div>
    </div>
  );
}

export function ActionHistorySkeleton() {
  return (
    <div
      className={`${shimmer} relative overflow-hidden rounded-lg border border-gray-200 bg-white p-8 shadow-sm mb-8`}
    >
      <div className="h-4 w-40 rounded-md bg-gray-100" />
      <div className="mt-2 h-3 w-72 rounded-md bg-gray-100" />

      <div className="mt-6 grid grid-cols-2 gap-6 border-b border-gray-100 pb-6 sm:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i}>
            <div className="h-3 w-20 rounded-md bg-gray-100" />
            <div className="mt-2 h-4 w-24 rounded-md bg-gray-100" />
            <div className="mt-1 h-3 w-16 rounded-md bg-gray-100" />
          </div>
        ))}
      </div>

      <div className="mt-6 space-y-3">
        {Array.from({ length: 5 }).map((_, i) => (
          <div key={i} className="flex items-center gap-3 px-2 py-2">
            <div className="h-8 w-8 shrink-0 rounded-full bg-gray-100" />
            <div className="h-4 flex-1 rounded-md bg-gray-100" />
            <div className="h-3 w-16 shrink-0 rounded-md bg-gray-100" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function SettlementHistorySkeleton() {
  return (
    <div className="w-full">
      <div className={`${shimmer} relative mb-6 flex items-center gap-3 overflow-hidden`}>
        <div className="h-11 w-11 shrink-0 rounded-full bg-gray-100" />
        <div>
          <div className="h-6 w-40 rounded-md bg-gray-100" />
          <div className="mt-2 h-4 w-72 rounded-md bg-gray-100" />
        </div>
      </div>
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        {Array.from({ length: 3 }).map((_, i) => (
          <div
            key={i}
            className={`${shimmer} relative overflow-hidden rounded-xl bg-gray-50 p-4`}
          >
            <div className="h-4 w-28 rounded-md bg-gray-200" />
            <div className="mt-3 h-7 w-20 rounded-md bg-gray-200" />
          </div>
        ))}
      </div>
      <div className={`${shimmer} relative overflow-hidden rounded-xl bg-gray-50 p-2 md:p-4`}>
        <div className="rounded-lg bg-white p-4">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="flex items-center gap-4 border-b py-4 last-of-type:border-none">
              <div className="h-4 w-28 shrink-0 rounded-md bg-gray-100" />
              <div className="h-8 w-8 shrink-0 rounded-full bg-gray-100" />
              <div className="h-4 flex-1 rounded-md bg-gray-100" />
              <div className="h-4 w-16 shrink-0 rounded-md bg-gray-100" />
              <div className="h-4 w-20 shrink-0 rounded-md bg-gray-100" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function GroupCardSkeleton() {
  return (
    <div className={`${shimmer} relative h-36 overflow-hidden rounded-lg border border-gray-200 bg-white p-4`}>
      <div className="h-4 w-32 rounded-md bg-gray-200" />
      <div className="mt-3 h-3 w-full rounded-md bg-gray-100" />
      <div className="mt-2 h-3 w-2/3 rounded-md bg-gray-100" />
      <div className="mt-8 h-3 w-40 rounded-md bg-gray-100" />
    </div>
  );
}

export function GroupListSkeleton() {
  return (
    <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      <GroupCardSkeleton />
      <GroupCardSkeleton />
      <GroupCardSkeleton />
    </div>
  );
}

export function GroupMemberRowSkeleton() {
  return (
    <div className="flex items-center justify-between gap-3 py-3">
      <div className="w-full">
        <div className="h-4 w-32 rounded-md bg-gray-200" />
        <div className="mt-2 h-3 w-48 rounded-md bg-gray-100" />
      </div>
      <div className="h-6 w-16 flex-shrink-0 rounded-full bg-gray-100" />
    </div>
  );
}

export function GroupDetailsSkeleton() {
  return (
    <div className="w-full">
      <div className={`${shimmer} relative mb-6 h-6 w-64 overflow-hidden rounded-md bg-gray-100`} />
      <div className={`${shimmer} relative overflow-hidden rounded-lg border border-gray-200 bg-white p-4`}>
        <div className="h-4 w-24 rounded-md bg-gray-200" />
        <div className="mt-4 divide-y divide-gray-100">
          <GroupMemberRowSkeleton />
          <GroupMemberRowSkeleton />
          <GroupMemberRowSkeleton />
        </div>
      </div>
      <div className="mt-6">
        <ExpenseTableSkeleton />
      </div>
    </div>
  );
}

export function SpendByCategorySkeleton() {
  return (
    <div className={`${shimmer} relative flex w-full flex-col overflow-hidden`}>
      <div className="mb-4 h-8 w-40 rounded-md bg-gray-100" />
      {/* Matches the date inputs, which render above every state of the panel, so the
          controls do not appear to jump in once the data arrives. */}
      <div className="mb-4 flex gap-3">
        <div className="h-12 w-36 rounded-md bg-gray-100" />
        <div className="h-12 w-36 rounded-md bg-gray-100" />
      </div>
      <div className="flex grow flex-col gap-6 rounded-xl bg-gray-100 p-4 lg:flex-row">
        {/* The donut, as a ring rather than a disc, so the placeholder has the shape
            of what replaces it. */}
        <div className="mx-auto h-56 w-56 shrink-0 rounded-full border-[28px] border-gray-200" />
        <div className="flex w-full flex-col gap-3">
          {[...Array(5)].map((_, index) => (
            <div key={index} className="flex items-center justify-between">
              <div className="h-5 w-32 rounded-md bg-gray-200" />
              <div className="h-5 w-20 rounded-md bg-gray-200" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/**
 * Stand-in for a SelectFilter while its options are still loading.
 *
 * Sized to the select it replaces so the toolbar around it does not shift when the
 * real control arrives.
 */
export function FilterSkeleton() {
  return (
    <div className={`${shimmer} relative h-[38px] w-36 overflow-hidden rounded-md bg-gray-100`} />
  );
}
