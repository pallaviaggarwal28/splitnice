'use client';

import Link from 'next/link';
import { use } from 'react';
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import { Currency, Money, SpendByCategory } from '@/app/lib/definitions';
import { ApiError, isNotFoundError } from '@/app/lib/errors';
import { formatMoney, toMinorUnits } from '@/app/lib/money-utils';
import { lusitana } from '@/app/ui/fonts';
import { ErrorState } from '@/app/ui/common/error-state';
import { categoryMeta } from '@/app/ui/expenses/category-meta';
import SpendDateRange from './spend-date-range';

interface SpendByCategoryPanelProps {
  spendByCategory: Promise<[SpendByCategory | null, ApiError | null]>;
  /** The resolved window, so the date inputs show which period is on screen. */
  fromDate: string;
  toDate: string;
}

/** One slice: the chart needs a plain number, the legend needs the exact Decimal. */
interface Slice {
  category: string;
  label: string;
  color: string;
  /** Minor units, because a chart cannot measure a decimal string. */
  value: number;
  /** The authoritative amount, formatted for display rather than measured. */
  total: Money;
  expenseCount: number;
  sharePercent: number;
}

/**
 * Where the signed-in user's money went, by category.
 *
 * One donut per currency, never combined. Summing across currencies would need an
 * exchange rate, and the app applies none anywhere else - a debt is settled in the
 * currency it arose in - so a single merged chart would be the one place that lies.
 *
 * The chart is measured in minor units while every figure on screen comes from the
 * Decimal the backend sent. Slice geometry only has to be proportional, but a
 * displayed amount has to be exact, so the two are kept deliberately separate.
 */
export default function SpendByCategoryPanel({
  spendByCategory,
  fromDate,
  toDate,
}: SpendByCategoryPanelProps) {
  const [data, spendError] = use(spendByCategory);

  // A 404 here means nothing to report rather than a failure, matching how the
  // dashboard panels treat an absent record.
  const hasNoSpend = isNotFoundError(spendError);

  const header = (
    <>
      <div className="mb-4 flex items-center justify-between">
        <h2 className={`${lusitana.className} text-xl md:text-2xl`}>Your Spending Trend</h2>
        <Link
          href="/dashboard/expenses"
          className="text-sm font-medium text-blue-600 hover:underline"
        >
          View all expenses &rarr;
        </Link>
      </div>
      {/* Rendered above every branch, including the empty and failed ones: a range
          that happens to contain no expenses must still be changeable, and hiding the
          control there would strand the user with an empty panel. */}
      <SpendDateRange fromDate={fromDate} toDate={toDate} />
    </>
  );

  if (!hasNoSpend && (spendError || !data)) {
    return (
      <div className="w-full">
        {header}
        <ErrorState message="Failed to load spending breakdown" layout="inline" />
      </div>
    );
  }

  const breakdown = data?.breakdown ?? [];

  // Grouped in render order so each currency keeps the backend's ranking, which is
  // already biggest-first within a currency.
  const currencies: Currency[] = [];
  for (const entry of breakdown) {
    if (!currencies.includes(entry.currency)) currencies.push(entry.currency);
  }

  return (
    <div className="w-full">
      {header}

      {breakdown.length === 0 ? (
        <div className="flex grow flex-col items-center gap-3 rounded-xl bg-gray-50 px-6 py-10 text-center">
          <p className="text-sm text-gray-500">No spending in this period.</p>
          <Link
            href="/dashboard/expenses/create"
            className="flex h-10 items-center rounded-lg bg-blue-600 px-4 text-sm font-medium text-white transition-colors hover:bg-blue-700"
          >
            Create an expense
          </Link>
        </div>
      ) : (
        <div className="rounded-xl bg-gray-50 p-4">
          {/* Your share of each expense, not what you paid out - paying for the table
              is cash flow, not spending. Stated plainly because the two differ a lot
              for anyone who often picks up the bill. */}
          <p className="mb-4 text-xs text-gray-500">
            Your share of each expense, not what you paid out.
          </p>

          {currencies.map((currency) => {
            const entries = breakdown.filter((entry) => entry.currency === currency);
            const currencyTotal = data?.totalsPerCurrency?.[currency];
            const totalMinorUnits = currencyTotal
              ? toMinorUnits(currencyTotal, currency)
              : 0;

            const slices: Slice[] = entries.map((entry) => {
              const amountMinorUnits = toMinorUnits(entry.total, currency);
              const { label, color } = categoryMeta(entry.category);

              return {
                category: entry.category,
                label,
                color,
                value: amountMinorUnits,
                total: entry.total,
                expenseCount: entry.expenseCount,
                sharePercent:
                  totalMinorUnits > 0
                    ? Math.round((amountMinorUnits / totalMinorUnits) * 100)
                    : 0,
              };
            });

            // Every category totalling zero would leave the donut with nothing to
            // draw, and recharts renders a full ring for a zero-sum series.
            const hasDrawableSlices = slices.some((slice) => slice.value > 0);

            return (
              <CurrencyBreakdown
                key={currency}
                currency={currency}
                currencyTotal={currencyTotal}
                slices={slices}
                hasDrawableSlices={hasDrawableSlices}
              />
            );
          })}
        </div>
      )}
    </div>
  );
}

function CurrencyBreakdown({
  currency,
  currencyTotal,
  slices,
  hasDrawableSlices,
}: {
  currency: Currency;
  currencyTotal: Money | undefined;
  slices: Slice[];
  hasDrawableSlices: boolean;
}) {
  return (
    <section aria-label={`Spending by category in ${currency}`} className="mb-8 last:mb-0">
      {currencyTotal ? (
        <div className="mb-3 flex items-baseline justify-between border-b border-gray-200 pb-2">
          <span className="text-xs font-medium tracking-wide text-gray-900 uppercase">
            {currency}
          </span>
          <span className="text-sm font-medium text-gray-900">
            {formatMoney(currencyTotal, currency)}
          </span>
        </div>
      ) : null}

      <div className="flex flex-col items-center gap-6 lg:flex-row lg:items-start">
        {hasDrawableSlices ? (
          <div className="h-64 w-full max-w-xs shrink-0">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={slices}
                  dataKey="value"
                  nameKey="label"
                  innerRadius="55%"
                  outerRadius="85%"
                  paddingAngle={1}
                  // Animation is disabled so the donut does not replay its sweep every
                  // time the date range changes, which reads as the page reloading.
                  isAnimationActive={false}
                  stroke="#ffffff"
                  strokeWidth={2}
                >
                  {slices.map((slice) => (
                    <Cell key={slice.category} fill={slice.color} />
                  ))}
                </Pie>
                <Tooltip
                  content={({ active, payload }) => {
                    if (!active || !payload?.length) return null;
                    const slice = payload[0].payload as Slice;

                    return (
                      <div className="rounded-md border border-gray-200 bg-white px-3 py-2 text-xs shadow-md">
                        <p className="font-medium text-gray-900">{slice.label}</p>
                        <p className="text-gray-600">
                          {formatMoney(slice.total, currency)} &middot; {slice.sharePercent}%
                        </p>
                        <p className="text-gray-500">
                          {slice.expenseCount}{' '}
                          {slice.expenseCount === 1 ? 'expense' : 'expenses'}
                        </p>
                      </div>
                    );
                  }}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>
        ) : null}

        {/* The legend is also the accessible version of the chart: an SVG donut
            conveys nothing to a screen reader, and these rows carry every figure the
            slices encode. It is therefore rendered whether or not the chart is. */}
        <ul className="flex w-full min-w-0 flex-col gap-2">
          {slices.map((slice) => {
            const { icon: Icon, className } = categoryMeta(slice.category);

            return (
              <li
                key={slice.category}
                className="flex items-center justify-between gap-3 border-b border-gray-100 pb-2 last:border-b-0"
              >
                <span className="flex min-w-0 items-center gap-2">
                  <span
                    aria-hidden="true"
                    className="h-3 w-3 shrink-0 rounded-full"
                    style={{ backgroundColor: slice.color }}
                  />
                  <span className={`rounded-md p-1 ${className}`}>
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <span className="truncate text-sm text-gray-700">{slice.label}</span>
                </span>
                <span className="flex shrink-0 items-baseline gap-2">
                  <span className="text-sm font-medium text-gray-900">
                    {formatMoney(slice.total, currency)}
                  </span>
                  <span className="w-10 text-right text-xs text-gray-500">
                    {slice.sharePercent}%
                  </span>
                </span>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
