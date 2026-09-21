import Link from 'next/link';
import { BanknotesIcon, PlusIcon } from '@heroicons/react/24/outline';
import { lusitana } from '@/app/ui/fonts';

const STEPS = [
  'Add an expense and pick who shared it',
  'We work out what everyone owes',
  'Settle up whenever you are ready',
];

/**
 * First-run dashboard, shown when the user has never recorded an expense.
 *
 * The balance cards are deliberately left out by the caller: three zero figures read
 * as a failed load rather than as a starting point, and they compete with the one
 * action that is actually useful here.
 */
export default function EmptyDashboard() {
  return (
    <div className="mt-6 flex flex-col items-center rounded-xl bg-gray-50 px-6 py-12 text-center">
      <BanknotesIcon className="h-12 w-12 text-blue-600" />

      <h2 className={`${lusitana.className} mt-4 text-xl text-gray-900 md:text-2xl`}>
        Add your first expense
      </h2>
      <p className="mt-2 max-w-md text-sm text-gray-600">
        Split a bill with friends and Splitnice keeps track of who owes what.
      </p>

      <Link
        href="/dashboard/expenses/create"
        className="mt-6 flex h-10 items-center gap-2 rounded-lg bg-blue-600 px-4 text-sm font-medium text-white transition-colors hover:bg-blue-700"
      >
        <PlusIcon className="h-5 w-5" />
        Create your first expense
      </Link>

      <ol className="mt-10 grid w-full max-w-2xl gap-4 text-left sm:grid-cols-3">
        {STEPS.map((step, index) => (
          <li key={step} className="rounded-lg bg-white p-4">
            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-blue-100 text-sm font-medium text-blue-700">
              {index + 1}
            </span>
            <p className="mt-3 text-sm text-gray-600">{step}</p>
          </li>
        ))}
      </ol>
    </div>
  );
}
