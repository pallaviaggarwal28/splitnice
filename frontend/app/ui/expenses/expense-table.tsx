import Link from 'next/link';
import { ExpenseDetails } from '@/app/lib/definitions';
import { formatDateToLocal } from '@/app/lib/utils';
import { UpdateExpense, DeleteExpense } from '@/app/ui/expenses/buttons';

export default function ExpenseTable({
  expenses,
  variant = 'full',
}: {
  expenses: ExpenseDetails[];
  variant?: 'latest' | 'full';
}) {
  // Every expense carries the display details of everyone it references, so no extra
  // participants request is needed to render names. This is also the only way to show
  // people who have since left: they drop out of the live participants list but remain
  // in expense history.
  const nameById = new Map<string, string>();
  for (const expense of expenses) {
    for (const participant of expense.participants ?? []) {
      nameById.set(participant.id, participant.name);
    }
  }
  const nameOf = (userId: string) => nameById.get(userId) ?? 'Unknown user';
  const isFull = variant === 'full';

  const rows = [...expenses].sort((a, b) =>
    b.updatedDate.localeCompare(a.updatedDate),
  );

  if (rows.length === 0) {
    return (
      <p className="mt-4 text-gray-400">
        No expenses yet.{' '}
        <Link
          href="/dashboard/expenses/create"
          className="text-blue-600 hover:underline"
        >
          Create Expense
        </Link>
      </p>
    );
  }

  return (
    <div className="inline-block min-w-full align-middle">
      <div className="rounded-lg bg-gray-50 p-2 md:pt-0">
        <table className="min-w-full text-gray-900">
          <thead className="rounded-lg text-left text-sm font-normal">
            <tr>
              {!isFull && (
                <th scope="col" className="relative py-3 pl-3 pr-3">
                  <span className="sr-only">Actions</span>
                </th>
              )}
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
              {isFull && (
                <th scope="col" className="px-3 py-5 font-medium">
                  Split
                </th>
              )}
              {isFull && (
                <th scope="col" className="px-3 py-5 font-medium">
                  Created Date
                </th>
              )}
              <th scope="col" className="px-3 py-5 font-medium">
                Updated Date
              </th>
              {isFull && (
                <th scope="col" className="relative py-3 pl-6 pr-3">
                  <span className="sr-only">Actions</span>
                </th>
              )}
            </tr>
          </thead>
          <tbody className="bg-white">
            {rows.map((expense) => (
              <tr
                key={expense.id}
                className="w-full border-b py-3 text-sm last-of-type:border-none [&:first-child>td:first-child]:rounded-tl-lg [&:first-child>td:last-child]:rounded-tr-lg [&:last-child>td:first-child]:rounded-bl-lg [&:last-child>td:last-child]:rounded-br-lg"
              >
                {!isFull && (
                  <td className="whitespace-nowrap py-3 pl-3 pr-2">
                    <div className="flex gap-2">
                      <UpdateExpense id={expense.id} size="sm" />
                      <DeleteExpense id={expense.id} size="sm" variant="latest" />
                    </div>
                  </td>
                )}
                <td className="whitespace-nowrap py-3 pl-6 pr-3">
                  {expense.description}
                </td>
                <td className="whitespace-nowrap px-3 py-3">
                  {nameOf(expense.paidById)}
                </td>
                <td className="px-3 py-3">
                  <div className="text-sm text-gray-600">
                    {Object.keys(expense.amountOwnedPerParticipant)
                      .map((userId) => nameOf(userId))
                      .join(', ')}
                  </div>
                </td>
                <td className="whitespace-nowrap px-3 py-3">
                  {expense.amount}
                </td>
                {isFull && (
                  <td className="whitespace-nowrap px-3 py-3">
                    {Object.entries(expense.amountOwnedPerParticipant).map(
                      ([userId, amountOwned]) => (
                        <div key={userId}>
                          {nameOf(userId)}: {amountOwned}
                        </div>
                      ),
                    )}
                  </td>
                )}
                {isFull && (
                  <td className="whitespace-nowrap px-3 py-3">
                    {formatDateToLocal(expense.createdDate)}
                  </td>
                )}
                <td className="whitespace-nowrap px-3 py-3">
                  {formatDateToLocal(expense.updatedDate)}
                </td>
                {isFull && (
                  <td className="whitespace-nowrap py-3 pl-6 pr-3">
                    <div className="flex justify-end gap-3">
                      <UpdateExpense id={expense.id} />
                      <DeleteExpense id={expense.id} variant="full" />
                    </div>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
