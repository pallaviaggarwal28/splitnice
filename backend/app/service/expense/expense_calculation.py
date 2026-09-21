"""
Balance maths.

User ids are handled as *strings* throughout this module, because that is how they
are stored as JSONB object keys. They are converted back to UUID only at the
database boundary and by Pydantic on the way out.
"""
from collections import defaultdict
from uuid import UUID
from app.config import BALANCE_THRESHOLD, EPSILON
from app.database.expense_queries import get_balance_details_by_user_id, get_balance_sheets_by_user_ids
from app.database.db_config import BalanceSheet
from app.deps import SessionDep
from app.model.expense import FinalBalanceResponse


def compute_balance_deltas_for_expense(
    paid_by_id: str,
    amount_owned_per_participant: dict[str, float],
    is_expense_addition: bool = True
) -> dict[str, dict[str, float]]:
    """
    Calculate balance deltas for an expense.

    Creates pairwise balance changes where positive means 'other_user owes paid_by'.

    Args:
        paid_by_id: Id of user who paid the expense
        amount_owned_per_participant: {participant_id: amount_owed}
        is_expense_addition: True for new/updated expense, False for deletion

    Returns:
        {user_id: {other_user_id: delta_amount}}
        where positive delta means other_user owes user
    """
    sign = 1 if is_expense_addition else -1
    deltas: dict[str, dict[str, float]] = defaultdict(lambda: defaultdict(float))

    for participant_id, amount in amount_owned_per_participant.items():
        if participant_id == paid_by_id:
            continue
        # paid_by is owed `amount` by participant
        deltas[paid_by_id][participant_id] += sign * amount
        # participant owes paid_by `amount`
        deltas[participant_id][paid_by_id] -= sign * amount

    return deltas

def merge_balance_deltas(
    *delta_maps: dict[str, dict[str, float]]
) -> dict[str, dict[str, float]]:
    """
    Merge multiple balance delta maps into a single map.

    Used when combining forward (add expense) and reverse (remove old expense) deltas.

    Args:
        *delta_maps: Variable number of balance delta dictionaries

    Returns:
        Combined delta map where amounts are summed for each user pair
    """
    merged: dict[str, dict[str, float]] = defaultdict(lambda: defaultdict(float))
    for delta_map in delta_maps:
        for user_id, owed_balances in delta_map.items():
            for other_user_id, delta_amount in owed_balances.items():
                merged[user_id][other_user_id] += delta_amount
    return merged

async def apply_balance_deltas(
    deltas: dict[str, dict[str, float]],
    acting_user_id: UUID,
    db: SessionDep
) -> list[BalanceSheet]:
    """
    Apply balance deltas to user balance sheets.

    Fetches existing balance sheets for affected users, applies deltas, handles rounding,
    and flattens settled balances (amount < EPSILON) to an exact zero, keeping the pair.

    Args:
        deltas: {user_id: {other_user_id: delta_amount}}
        acting_user_id: Id of user making the change (for audit trail)
        db: Database session

    Returns:
        List of updated BalanceSheet objects to be persisted
    """
    if not deltas:
        return []

    # Fetch all affected user balance sheets in one query
    existing_sheets = await get_balance_sheets_by_user_ids([UUID(user_id) for user_id in deltas], db)
    updated_sheets: list[BalanceSheet] = []

    for user_id, owed_balances in deltas.items():
        existing_sheet = existing_sheets.get(UUID(user_id))
        current_balances: dict[str, float] = dict(existing_sheet.balance_amount_per_user or {}) if existing_sheet else {}

        # Apply each delta
        for other_user_id, delta_amount in owed_balances.items():
            current_balance = current_balances.get(other_user_id, 0.0)
            new_balance = round(current_balance + delta_amount, 2)

            # Settled pairs are kept as an exact zero rather than dropped, so a settled
            # counterparty still shows in balance details and stays available in the
            # participants list. Stored as 0.0, not the residual, because the UI tests
            # for an exact zero.
            current_balances[other_user_id] = 0.0 if abs(new_balance) < EPSILON else new_balance

        # Create updated balance sheet
        updated_sheets.append(BalanceSheet(
            user_id=UUID(user_id),
            balance_amount_per_user=current_balances,
            created_by_id=existing_sheet.created_by_id if existing_sheet else acting_user_id,
            updated_by_id=acting_user_id,
        ))

    return updated_sheets

async def settle_balance(
    amount: float,
    updated_by_id: UUID,
    from_balance_sheet: BalanceSheet,
    to_balance_sheet: BalanceSheet
) -> list[BalanceSheet]:
    """
    Settle balance between two users.

    Args:
        amount: Amount to settle
        updated_by_id: Id of user performing the settlement
        from_balance_sheet: Balance sheet of user who owes money
        to_balance_sheet: Balance sheet of user who is owed money

    Returns:
        List of updated balance sheets for both users
    """
    from_user_id = from_balance_sheet.user_id
    to_user_id = to_balance_sheet.user_id

    updated_from_balance_sheet = await adjust_balance(from_balance_sheet, to_user_id, amount, updated_by_id)
    updated_to_balance_sheet = await adjust_balance(to_balance_sheet, from_user_id, -amount, updated_by_id)
    return [updated_from_balance_sheet, updated_to_balance_sheet]

async def adjust_balance(existing_balance_sheet: BalanceSheet, other_user_id: UUID, amount: float, updated_by_id: UUID):
    existing_balance_details = dict(existing_balance_sheet.balance_amount_per_user)
    other_user_key = str(other_user_id)
    new_balance = round(existing_balance_details[other_user_key] + amount, 2)

    # Kept as an exact zero once settled. Matches the rule in apply_balance_deltas.
    existing_balance_details[other_user_key] = 0.0 if abs(new_balance) < EPSILON else new_balance

    return BalanceSheet(
        user_id=existing_balance_sheet.user_id,
        balance_amount_per_user=existing_balance_details,
        created_by_id=existing_balance_sheet.created_by_id,
        updated_by_id=updated_by_id
    )

async def show_balance(user_id: UUID, db: SessionDep) -> FinalBalanceResponse:
    """
    Calculate final balance summary for a user.

    A user with no balance sheet has simply not taken part in an expense yet, which is
    a zero balance rather than an error.

    Args:
        user_id: Id of the user
        db: Database session

    Returns:
        FinalBalanceResponse with balance totals
    """
    existing_balance_sheet = await get_balance_details_by_user_id(user_id, db)
    existing_balance_per_user = existing_balance_sheet.balance_amount_per_user if existing_balance_sheet else {}

    # Calculate totals: positive amounts = owed to me, negative amounts = I owe
    total_owed_to_me = sum(
        amount for amount in existing_balance_per_user.values()
        if amount > BALANCE_THRESHOLD
    )
    total_i_owe = sum(
        -amount for amount in existing_balance_per_user.values()
        if amount < -BALANCE_THRESHOLD
    )
    net_balance = total_owed_to_me - total_i_owe

    return FinalBalanceResponse(
        total_balance_amount=net_balance,
        amount_owed_to_me=total_owed_to_me,
        amount_i_owe=total_i_owe
    )

async def get_outstanding_balance(user_id: UUID, session: SessionDep) -> float:
    """
    Get the total *gross* outstanding balance for a user.

    This deliberately sums what the user owes and what they are owed rather than
    netting them. Netting would report 0 for someone who owes A 500 while B owes
    them 500, letting them delete or deactivate while two real debts are still open.

    Args:
        user_id: Id of user to check
        session: Database session

    Returns:
        float: Gross outstanding amount, always >= 0. 0 means fully settled.
    """
    existing_balance_sheet = await get_balance_details_by_user_id(user_id, session)

    # A user who has never taken part in an expense has no balance sheet, and is
    # trivially settled.
    if existing_balance_sheet is None:
        return 0.0

    return sum(
        abs(amount)
        for amount in existing_balance_sheet.balance_amount_per_user.values()
        if abs(amount) > BALANCE_THRESHOLD
    )


def pairwise_expense_delta(
    paid_by_id: UUID,
    amount_owned_per_participant: dict[str, float],
    user_id: UUID,
    other_user_id: UUID
) -> float:
    """
    How much this one expense moved the balance between two users.

    Signed from user_id's perspective: positive means other_user_id owes user_id more
    because of it. Derived from the same maths that wrote the balance sheets, so a
    statement built from these deltas reconciles with the stored balance.
    """
    deltas = compute_balance_deltas_for_expense(
        paid_by_id=str(paid_by_id),
        amount_owned_per_participant=amount_owned_per_participant
    )
    return round(deltas.get(str(user_id), {}).get(str(other_user_id), 0.0), 2)
