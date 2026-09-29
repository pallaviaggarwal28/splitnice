import { ExclamationTriangleIcon } from '@heroicons/react/24/outline';
import { SettlementImpact } from '@/app/lib/definitions';
import { absMoney, formatMoney } from '@/app/lib/money-utils';
import { balanceDirectionLabel } from '@/app/ui/common/balance-direction';

/**
 * Warns that an expense has been settled since it was recorded.
 *
 * Deleting or editing an expense reverses its share of the balance, but the payment
 * that cleared that balance stays on record - it has to, because money really did
 * change hands. The resulting figure is correct, yet it appears without explanation:
 * a debt shows up where the user had just reached zero. This states the consequence
 * up front so the outcome is a decision rather than a surprise.
 *
 * The exact resulting balance is only quoted for a deletion. An edit's outcome
 * depends on values the user has not entered yet, so naming a number here would be
 * a guess - it says what will be disturbed instead.
 */
export default function SettlementImpactWarning({
  impact,
  action,
  className = '',
}: {
  impact: SettlementImpact;
  action: 'delete' | 'edit';
  /** Spacing, which belongs to the layout around it rather than to the warning. */
  className?: string;
}) {
  // An expense nobody has settled against has nothing to warn about. Deciding that
  // here rather than at each call site keeps the surrounding markup - a margin, a
  // dialog section - from being rendered around nothing.
  if (impact.entries.length === 0) {
    return null;
  }

  return (
    <div className={`rounded-md border border-amber-300 bg-amber-50 p-3 text-left ${className}`}>
      <div className="flex gap-2">
        <ExclamationTriangleIcon
          className="h-5 w-5 flex-shrink-0 text-amber-600"
          aria-hidden="true"
        />
        <div className="text-sm text-amber-900">
          <p className="font-medium">
            {impact.entries.length === 1
              ? 'This expense has been settled since it was recorded.'
              : 'This expense has been settled with some people since it was recorded.'}
          </p>

          <ul className="mt-2 space-y-2">
            {impact.entries.map((entry) => {
              const settled = formatMoney(entry.settledAmount, impact.currency);

              if (action === 'edit') {
                return (
                  <li key={entry.user.id}>
                    You and {entry.user.name} have settled {settled} since. Changing the
                    amount, split or who paid will reopen that balance.
                  </li>
                );
              }

              // Positive means they would owe the viewer. The outcome is given its own
              // line rather than folded into the sentence so it can be phrased by the
              // shared direction helper: inlining it would force a wording of its own
              // and give the app a fourth vocabulary for which way a debt points.
              const direction = balanceDirectionLabel(
                entry.balanceAfterRemoval,
                impact.currency,
                entry.user.name,
              );

              return (
                <li key={entry.user.id}>
                  <p>You and {entry.user.name} have settled {settled} since.</p>
                  <p className="font-medium">
                    {direction
                      ? `After deleting \u2014 ${direction} ${formatMoney(
                          absMoney(entry.balanceAfterRemoval, impact.currency),
                          impact.currency,
                        )}`
                      : `After deleting \u2014 you and ${entry.user.name} stay settled up`}
                  </p>
                </li>
              );
            })}
          </ul>
        </div>
      </div>
    </div>
  );
}
