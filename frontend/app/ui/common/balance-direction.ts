import { Currency, Money } from '@/app/lib/definitions';
import { isNegativeMoney, isZeroMoney } from '@/app/lib/money-utils';

/**
 * How a pairwise balance reads to the person looking at it, and what colour it takes.
 *
 * Shared because the same balance is described in several places - the dashboard
 * rows, the settle-up picker, the settlement history - and they had drifted into
 * three different vocabularies for one fact: "Will get back", "You will pay back"
 * and "You owe" all meant the viewer is the debtor. The direction of a debt is
 * exactly the thing a user must not have to work out twice.
 *
 * Everything here is phrased from the viewer's side, because the sign convention is:
 * positive means the other person owes the viewer.
 */

/**
 * Which way a balance points, or null when it does not point anywhere.
 *
 * A settled balance has no direction - the sign of zero is an accident of rounding,
 * so naming a side would be inventing one - and callers disagree about what to say
 * instead: a dashboard line stays blank because the figure beside it already reads
 * "INR settled up", a statement row says "All settled up", a summary card says
 * "Settled". Returning null keeps that choice with the caller rather than making one
 * of them override a wording this function had no basis to pick.
 *
 * @param otherName Included in the wording where the counterparty is not already
 *   named nearby. On the dashboard their name is the heading directly above, so
 *   repeating it on every line only crowds the row.
 */
export function balanceDirectionLabel(
  amountOwed: Money,
  currency: Currency,
  otherName?: string,
): string | null {
  if (isZeroMoney(amountOwed, currency)) {
    return null;
  }
  if (isNegativeMoney(amountOwed, currency)) {
    return otherName ? `You owe ${otherName}` : 'You owe';
  }
  return otherName ? `${otherName} owes you` : 'Owes you';
}

/**
 * Green when the balance is in the viewer's favour, red when they are the debtor.
 *
 * A settled balance counts as green: nothing is owed, which is the good outcome, and
 * neutral grey would read as missing data next to coloured rows.
 */
export const balanceToneClass = (amountOwed: Money, currency: Currency): string =>
  isNegativeMoney(amountOwed, currency) ? 'text-red-600' : 'text-green-600';
