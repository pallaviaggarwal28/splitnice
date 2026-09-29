"""
Balance maths.

Every amount here is a `Decimal`, never a float, and every balance is held *per
currency*. Two invariants follow from that and are relied on everywhere else:

1. A settled balance is exactly zero, not a small residual. Amounts are quantized to
   the currency's own exponent on every write, so they are always exact multiples of
   a payable unit and arithmetic on them cannot drift. The float-era tolerances
   (EPSILON, BALANCE_THRESHOLD) have been removed along with the floats.

2. Currencies never net against one another. Owing someone 100 SEK while they owe you
   10 EUR is two open debts. Converting would mean a stored debt silently changing
   value as the rate moves, so each currency is tracked and settled in its own right.

User ids are handled as *strings* throughout this module, because that is how they are
stored as JSONB object keys. They are converted back to UUID only at the database
boundary and by Pydantic on the way out.
"""
from collections import defaultdict
from decimal import Decimal
from uuid import UUID

from app.database.expense_queries import get_balance_details_by_user_id, get_balance_sheets_by_user_ids
from app.database.db_config import BalanceSheet
from app.deps import SessionDep
from app.model.currency import (
    CURRENCY,
    balances_from_json,
    balances_to_json,
    coerce_currency,
    quantize_money,
    zero,
)

# {user_id: {other_user_id: {currency_code: amount}}}
DeltaMap = dict[str, dict[str, dict[str, Decimal]]]


def _new_delta_map() -> DeltaMap:
    return defaultdict(lambda: defaultdict(lambda: defaultdict(Decimal)))


def compute_balance_deltas_for_expense(
    paid_by_id: str,
    amount_owned_per_participant: dict[str, Decimal],
    currency: CURRENCY | str,
    is_expense_addition: bool = True
) -> DeltaMap:
    """
    Calculate balance deltas for an expense.

    Creates pairwise balance changes where positive means 'other_user owes paid_by'.

    Args:
        paid_by_id: Id of user who paid the expense
        amount_owned_per_participant: {participant_id: amount_owed}
        currency: Currency the expense is denominated in
        is_expense_addition: True for new/updated expense, False for deletion

    Returns:
        {user_id: {other_user_id: {currency: delta_amount}}}
        where a positive delta means other_user owes user
    """
    code = coerce_currency(currency).value
    sign = Decimal(1) if is_expense_addition else Decimal(-1)
    deltas = _new_delta_map()

    for participant_id, amount in amount_owned_per_participant.items():
        if participant_id == paid_by_id:
            continue
        share = quantize_money(Decimal(amount), code)
        # paid_by is owed `share` by participant
        deltas[paid_by_id][participant_id][code] += sign * share
        # participant owes paid_by `share`
        deltas[participant_id][paid_by_id][code] -= sign * share

    return deltas


def merge_balance_deltas(*delta_maps: DeltaMap) -> DeltaMap:
    """
    Merge multiple balance delta maps into a single map.

    Used when combining forward (add expense) and reverse (remove old expense) deltas,
    which may be denominated in different currencies if an expense's currency was
    changed during an edit.

    Args:
        *delta_maps: Variable number of balance delta dictionaries

    Returns:
        Combined delta map where amounts are summed per user pair and currency
    """
    merged = _new_delta_map()
    for delta_map in delta_maps:
        for user_id, owed_balances in delta_map.items():
            for other_user_id, per_currency in owed_balances.items():
                for code, delta_amount in per_currency.items():
                    merged[user_id][other_user_id][code] += delta_amount
    return merged


async def apply_balance_deltas(
    deltas: DeltaMap,
    acting_user_id: UUID,
    db: SessionDep
) -> list[BalanceSheet]:
    """
    Apply balance deltas to user balance sheets.

    Fetches existing balance sheets for affected users, decodes them from JSONB,
    applies the deltas per currency, and re-encodes.

    A pair that reaches exactly zero is kept rather than dropped, because the zero is
    itself a record: it says the pair did once transact in that currency. Whether it
    is then *shown* is a separate question, decided at the balance-details endpoint -
    a bucket zeroed by a settlement is reported as "settled up", while one zeroed by
    an expense edit or deletion is filtered out, since nothing remains between them.

    Args:
        deltas: {user_id: {other_user_id: {currency: delta_amount}}}
        acting_user_id: Id of user making the change (for audit trail)
        db: Database session

    Returns:
        List of updated BalanceSheet objects to be persisted
    """
    if not deltas:
        return []

    existing_sheets = await get_balance_sheets_by_user_ids([UUID(user_id) for user_id in deltas], db)
    updated_sheets: list[BalanceSheet] = []

    for user_id, owed_balances in deltas.items():
        existing_sheet = existing_sheets.get(UUID(user_id))
        current = balances_from_json(existing_sheet.balance_amount_per_user if existing_sheet else None)

        for other_user_id, per_currency in owed_balances.items():
            bucket = current.setdefault(other_user_id, {})
            for code, delta_amount in per_currency.items():
                bucket[code] = quantize_money(bucket.get(code, zero(code)) + delta_amount, code)

        updated_sheets.append(BalanceSheet(
            user_id=UUID(user_id),
            balance_amount_per_user=balances_to_json(current),
            created_by_id=existing_sheet.created_by_id if existing_sheet else acting_user_id,
            updated_by_id=acting_user_id,
        ))

    return updated_sheets


async def settle_balance(
    amount: Decimal,
    currency: CURRENCY | str,
    updated_by_id: UUID,
    from_balance_sheet: BalanceSheet,
    to_balance_sheet: BalanceSheet
) -> list[BalanceSheet]:
    """
    Settle balance between two users, in one currency.

    Args:
        amount: Amount to settle, positive
        currency: Currency of the debt being settled
        updated_by_id: Id of user performing the settlement
        from_balance_sheet: Balance sheet of user who owes money
        to_balance_sheet: Balance sheet of user who is owed money

    Returns:
        List of updated balance sheets for both users
    """
    code = coerce_currency(currency).value
    settled = quantize_money(Decimal(amount), code)

    from_user_id = from_balance_sheet.user_id
    to_user_id = to_balance_sheet.user_id

    updated_from = await adjust_balance(from_balance_sheet, to_user_id, settled, code, updated_by_id)
    updated_to = await adjust_balance(to_balance_sheet, from_user_id, -settled, code, updated_by_id)
    return [updated_from, updated_to]


async def adjust_balance(
    existing_balance_sheet: BalanceSheet,
    other_user_id: UUID,
    amount: Decimal,
    currency: CURRENCY | str,
    updated_by_id: UUID
) -> BalanceSheet:
    """Move one pair's balance in one currency by `amount`, leaving every other bucket."""
    code = coerce_currency(currency).value
    balances = balances_from_json(existing_balance_sheet.balance_amount_per_user)
    bucket = balances.setdefault(str(other_user_id), {})
    bucket[code] = quantize_money(bucket.get(code, zero(code)) + Decimal(amount), code)

    return BalanceSheet(
        user_id=existing_balance_sheet.user_id,
        balance_amount_per_user=balances_to_json(balances),
        created_by_id=existing_balance_sheet.created_by_id,
        updated_by_id=updated_by_id
    )


async def show_balance(user_id: UUID, db: SessionDep) -> dict[str, dict[str, Decimal]]:
    """
    Totals per currency for a user.

    A user with no balance sheet has simply not taken part in an expense yet, which is
    a zero balance rather than an error.

    Returns:
        {currency: {"owed_to_me": x, "i_owe": y, "net": x - y}}, with fully settled
        currencies omitted so a caller renders only live debts.
    """
    existing_balance_sheet = await get_balance_details_by_user_id(user_id, db)
    balances = balances_from_json(
        existing_balance_sheet.balance_amount_per_user if existing_balance_sheet else None
    )

    totals: dict[str, dict[str, Decimal]] = {}
    for per_currency in balances.values():
        for code, amount in per_currency.items():
            entry = totals.setdefault(code, {"owed_to_me": zero(code), "i_owe": zero(code)})
            if amount > 0:
                entry["owed_to_me"] += amount
            elif amount < 0:
                entry["i_owe"] += -amount

    return {
        code: {**entry, "net": entry["owed_to_me"] - entry["i_owe"]}
        for code, entry in totals.items()
        if entry["owed_to_me"] != 0 or entry["i_owe"] != 0
    }


async def get_outstanding_balance(user_id: UUID, session: SessionDep) -> dict[str, Decimal]:
    """
    Gross outstanding balance per currency for a user.

    This deliberately sums what the user owes and what they are owed rather than
    netting them. Netting would report 0 for someone who owes A 500 while B owes them
    500, letting them delete or deactivate while two real debts are still open. For
    the same reason currencies are reported separately rather than combined.

    Returns:
        {currency: gross_amount} for every currency with a live debt, always > 0.
        An empty dict means fully settled.
    """
    existing_balance_sheet = await get_balance_details_by_user_id(user_id, session)

    # A user who has never taken part in an expense has no balance sheet, and is
    # trivially settled.
    if existing_balance_sheet is None:
        return {}

    balances = balances_from_json(existing_balance_sheet.balance_amount_per_user)
    gross: dict[str, Decimal] = {}
    for per_currency in balances.values():
        for code, amount in per_currency.items():
            if amount != 0:
                gross[code] = gross.get(code, zero(code)) + abs(amount)

    return {code: amount for code, amount in gross.items() if amount != 0}


def format_outstanding(gross: dict[str, Decimal]) -> str:
    """Render a per-currency outstanding total for a user-facing message."""
    return ", ".join(f"{amount} {code}" for code, amount in sorted(gross.items()))


def pairwise_expense_delta(
    paid_by_id: UUID,
    amount_owned_per_participant: dict[str, Decimal],
    currency: CURRENCY | str,
    user_id: UUID,
    other_user_id: UUID
) -> Decimal:
    """
    How much this one expense moved the balance between two users.

    Signed from user_id's perspective: positive means other_user_id owes user_id more
    because of it. Derived from the same maths that wrote the balance sheets, so a
    statement built from these deltas reconciles with the stored balance.
    """
    code = coerce_currency(currency).value
    deltas = compute_balance_deltas_for_expense(
        paid_by_id=str(paid_by_id),
        amount_owned_per_participant=amount_owned_per_participant,
        currency=code,
    )
    return quantize_money(
        deltas.get(str(user_id), {}).get(str(other_user_id), {}).get(code, Decimal(0)), code
    )


async def get_outstanding_balance_with(
    user_id: UUID,
    counterparty_ids: set[UUID],
    session: SessionDep
) -> dict[str, Decimal]:
    """
    Gross outstanding balance between one user and a specific set of people.

    Used when leaving a group: balances are global, so the question is not "what does
    this group owe" - it is whether the leaver still owes, or is owed by, anyone they
    are leaving behind. Summed gross rather than netted, for the same reason as
    get_outstanding_balance: owing one member while another owes you back is two open
    debts, not zero.

    Returns:
        {currency: gross_amount} for every currency with a live debt, always > 0.
        An empty dict means settled with all of them.
    """
    balance_sheet = await get_balance_details_by_user_id(user_id, session)
    if balance_sheet is None:
        return {}

    balances = balances_from_json(balance_sheet.balance_amount_per_user)
    counterparty_keys = {str(counterparty_id) for counterparty_id in counterparty_ids}

    gross: dict[str, Decimal] = {}
    for other_id, per_currency in balances.items():
        if other_id not in counterparty_keys:
            continue
        for code, amount in per_currency.items():
            if amount != 0:
                gross[code] = gross.get(code, zero(code)) + abs(amount)

    return {code: amount for code, amount in gross.items() if amount != 0}


async def get_unsettled_members(user_ids: set[UUID], session: SessionDep) -> set[UUID]:
    """
    Which of these people still have a live balance with another of them.

    Only balances *within* the set count: what a member owes someone outside the group
    is their own business and never blocks the group.

    Returns:
        The ids involved in at least one unsettled pair. Empty means everyone in the
        set is settled with everyone else in it.
    """
    balance_sheets = await get_balance_sheets_by_user_ids(list(user_ids), session)
    keys = {str(user_id) for user_id in user_ids}

    unsettled: set[UUID] = set()
    for user_id, balance_sheet in balance_sheets.items():
        if balance_sheet is None:
            continue
        balances = balances_from_json(balance_sheet.balance_amount_per_user)
        for other_id, per_currency in balances.items():
            if other_id not in keys:
                continue
            if any(amount != 0 for amount in per_currency.values()):
                unsettled.update({user_id, UUID(other_id)})

    return unsettled
