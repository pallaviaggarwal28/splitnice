"""
Read-only audit of the balance sheets against the ledger they are derived from.

`balance_sheet` is a running total, maintained by applying a delta on every write.
That makes reads cheap, but it means the totals and the events they summarise can
disagree - a write that was applied twice, one that never landed, or data written by
an older version of the code - and nothing in the request path would ever notice.
This recomputes the totals from `expenses` and `settlements`, which are the actual
record of what happened, and reports every bucket that disagrees.

Two independent checks run, because they fail in different ways:

  * **Replay** compares each stored bucket against a rebuild from the ledger. It uses
    the same delta functions as the write path, so it cannot catch a bug *inside*
    those functions - it catches writes that were lost, duplicated, or superseded,
    which is what actually goes wrong with a running total.
  * **Symmetry** checks that A's view of B is the exact negative of B's view of A.
    This recomputes nothing and shares no code with the write path, so it stands on
    its own: a half-applied write that updated one sheet and not the other shows up
    here even if the replay agrees with both.

Nothing here writes. There is no commit, no flush and no ORM mutation anywhere in
this module - it is safe to run against production while it is serving traffic.

    python -m app.diagnostics.balance_reconciliation
"""
import asyncio
import logging
from collections import defaultdict
from dataclasses import dataclass, field
from decimal import Decimal
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database.db_config import BalanceSheet, Expense, Settlement, engine
from app.database.user_queries import get_users_by_ids
from app.model.currency import balances_from_json, quantize_money, shares_from_json, zero
from app.service.expense.expense_calculation import compute_balance_deltas_for_expense

logger = logging.getLogger(__name__)

# {user_id: {other_user_id: {currency: amount}}}, all keys strings to match JSONB.
BalanceMap = dict[str, dict[str, dict[str, Decimal]]]


@dataclass(frozen=True)
class Discrepancy:
    """One bucket where the stored total and the ledger disagree."""

    user_id: str
    other_user_id: str
    currency: str
    stored: Decimal
    expected: Decimal

    @property
    def drift(self) -> Decimal:
        return self.stored - self.expected


@dataclass(frozen=True)
class Asymmetry:
    """A pair whose two sheets do not mirror each other."""

    user_id: str
    other_user_id: str
    currency: str
    forward: Decimal
    reverse: Decimal

    @property
    def residual(self) -> Decimal:
        return self.forward + self.reverse


@dataclass
class ReconciliationReport:
    expenses: int = 0
    settlements: int = 0
    sheets: int = 0
    buckets_checked: int = 0
    discrepancies: list[Discrepancy] = field(default_factory=list)
    asymmetries: list[Asymmetry] = field(default_factory=list)

    @property
    def is_clean(self) -> bool:
        return not self.discrepancies and not self.asymmetries


def _new_balance_map() -> BalanceMap:
    return defaultdict(lambda: defaultdict(lambda: defaultdict(Decimal)))


def rebuild_expected_balances(
    expenses: list[Expense], settlements: list[Settlement]
) -> BalanceMap:
    """
    Recompute what every balance sheet would hold if rebuilt from scratch.

    Expenses are replayed through the same function the write path uses, so the sign
    convention cannot drift apart from it: positive means `other_user_id` owes
    `user_id`.

    A settlement is applied directly rather than through `settle_balance`, which takes
    two ORM rows and returns two more. The movement itself is one line: the payer owed
    the payee, so paying moves the pair's balance towards the payer by the amount paid.
    """
    expected = _new_balance_map()

    for expense in expenses:
        deltas = compute_balance_deltas_for_expense(
            str(expense.paid_by_id),
            shares_from_json(expense.amount_owned_per_participant, expense.currency),
            expense.currency,
        )
        for user_id, owed_balances in deltas.items():
            for other_user_id, per_currency in owed_balances.items():
                for code, amount in per_currency.items():
                    expected[user_id][other_user_id][code] += amount

    for settlement in settlements:
        code = settlement.currency
        amount = quantize_money(Decimal(settlement.amount), code)
        payer = str(settlement.from_user_id)
        payee = str(settlement.to_user_id)
        expected[payer][payee][code] += amount
        expected[payee][payer][code] -= amount

    return expected


def _bucket_keys(
    stored: BalanceMap, expected: BalanceMap
) -> set[tuple[str, str, str]]:
    """
    Every (user, other user, currency) either side mentions.

    Taken from both, not just the stored sheets: a bucket the ledger expects but no
    sheet holds is a write that never landed, which is exactly the failure worth
    finding, and iterating the stored side alone would skip it.
    """
    keys: set[tuple[str, str, str]] = set()
    for source in (stored, expected):
        for user_id, owed_balances in source.items():
            for other_user_id, per_currency in owed_balances.items():
                for code in per_currency:
                    keys.add((user_id, other_user_id, code))
    return keys


def _amount(balances: BalanceMap, user_id: str, other_user_id: str, code: str) -> Decimal:
    """
    Read one bucket, treating absent as zero.

    A bucket that is stored as exactly 0.00 and one that is absent mean the same
    thing - nothing is owed - so they must compare equal. The stored sheets keep zero
    buckets on purpose (they record that a pair once transacted), while a rebuild only
    ever creates buckets it has a reason to, so without this every settled pair would
    be reported as drift.
    """
    return balances.get(user_id, {}).get(other_user_id, {}).get(code, zero(code))


async def reconcile_balances(db: Session) -> ReconciliationReport:
    """Compare every stored balance bucket against the ledger. Reads only."""
    expenses = list(db.scalars(select(Expense)).all())
    settlements = list(db.scalars(select(Settlement)).all())
    sheets = list(db.scalars(select(BalanceSheet)).all())

    stored: BalanceMap = {
        str(sheet.user_id): balances_from_json(sheet.balance_amount_per_user)
        for sheet in sheets
    }
    expected = rebuild_expected_balances(expenses, settlements)

    report = ReconciliationReport(
        expenses=len(expenses), settlements=len(settlements), sheets=len(sheets)
    )

    seen_pairs: set[tuple[str, str, str]] = set()
    for user_id, other_user_id, code in sorted(_bucket_keys(stored, expected)):
        report.buckets_checked += 1

        stored_amount = _amount(stored, user_id, other_user_id, code)
        expected_amount = quantize_money(
            _amount(expected, user_id, other_user_id, code), code
        )
        if stored_amount != expected_amount:
            report.discrepancies.append(
                Discrepancy(user_id, other_user_id, code, stored_amount, expected_amount)
            )

        # Each pair is checked once, from the side that sorts first, so one broken
        # pair is reported once rather than twice with the signs swapped.
        pair = (min(user_id, other_user_id), max(user_id, other_user_id), code)
        if pair not in seen_pairs:
            seen_pairs.add(pair)
            forward = _amount(stored, pair[0], pair[1], code)
            reverse = _amount(stored, pair[1], pair[0], code)
            if forward + reverse != zero(code):
                report.asymmetries.append(
                    Asymmetry(pair[0], pair[1], code, forward, reverse)
                )

    return report


async def format_report(report: ReconciliationReport, db: Session) -> str:
    """
    Render the report with names rather than ids.

    A discrepancy is only actionable if the operator can find the pair in the UI, and
    a bare uuid does not let them.
    """
    referenced = {
        UUID(user_id)
        for item in (*report.discrepancies, *report.asymmetries)
        for user_id in (item.user_id, item.other_user_id)
    }
    users = await get_users_by_ids(referenced, db)

    def name_of(user_id: str) -> str:
        user = users.get(UUID(user_id))
        return f"{user.name} ({user_id[:8]})" if user else f"unknown ({user_id[:8]})"

    lines = [
        "Balance reconciliation (read-only)",
        f"  expenses={report.expenses} settlements={report.settlements} "
        f"sheets={report.sheets} buckets={report.buckets_checked}",
    ]

    if report.is_clean:
        lines.append("  OK - every balance bucket matches the ledger.")
        return "\n".join(lines)

    if report.discrepancies:
        lines.append(f"\n  {len(report.discrepancies)} bucket(s) disagree with the ledger:")
        for item in report.discrepancies:
            lines.append(
                f"    {name_of(item.user_id)} -> {name_of(item.other_user_id)} "
                f"[{item.currency}] stored={item.stored} expected={item.expected} "
                f"drift={item.drift:+}"
            )

    if report.asymmetries:
        lines.append(f"\n  {len(report.asymmetries)} pair(s) are not mirrored:")
        for item in report.asymmetries:
            lines.append(
                f"    {name_of(item.user_id)} holds {item.forward}, "
                f"{name_of(item.other_user_id)} holds {item.reverse} "
                f"[{item.currency}] residual={item.residual:+}"
            )

    lines.append(
        "\n  Nothing was changed. 'expected' is what the surviving expenses and "
        "settlements add up to."
    )
    return "\n".join(lines)


async def _main() -> int:
    with Session(engine) as db:
        report = await reconcile_balances(db)
        print(await format_report(report, db))
    return 0 if report.is_clean else 1


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    raise SystemExit(asyncio.run(_main()))
