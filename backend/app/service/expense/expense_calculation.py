from collections import defaultdict
from fastapi import HTTPException
from app.database.expense_queries import get_balance_details_by_email, get_balance_sheets_by_emails
from app.database.db_config import BalanceSheet
from app.deps import SessionDep
from app.model.expense import FinalBalanceResponse

EPSILON = 0.005
BALANCE_THRESHOLD = 0.01

def compute_balance_deltas_for_expense(
    paid_by: str,
    amount_owned_per_participant: dict[str, float],
    is_expense_addition: bool = True
) -> dict[str, dict[str, float]]:
    """
    Calculate balance deltas for an expense.
    
    Creates pairwise balance changes where positive means 'other_user owes paid_by'.
    
    Args:
        paid_by: Email of user who paid the expense
        amount_owned_per_participant: {participant_email: amount_owed}
        is_expense_addition: True for new/updated expense, False for deletion
        
    Returns:
        {user_email: {other_user_email: delta_amount}}
        where positive delta means other_user owes user
    """
    sign = 1 if is_expense_addition else -1
    deltas: dict[str, dict[str, float]] = defaultdict(lambda: defaultdict(float))
    
    for participant, amount in amount_owned_per_participant.items():
        if participant == paid_by:
            continue
        # paid_by is owed `amount` by participant
        deltas[paid_by][participant] += sign * amount
        # participant owes paid_by `amount`
        deltas[participant][paid_by] -= sign * amount
    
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
        for user_email, owed_balances in delta_map.items():
            for other_user_email, delta_amount in owed_balances.items():
                merged[user_email][other_user_email] += delta_amount
    return merged

async def apply_balance_deltas(
    deltas: dict[str, dict[str, float]],
    acting_user_email: str,
    db: SessionDep
) -> list[BalanceSheet]:
    """
    Apply balance deltas to user balance sheets.
    
    Fetches existing balance sheets for affected users, applies deltas, handles rounding,
    and prunes settled balances (amount < EPSILON).
    
    Args:
        deltas: {user_email: {other_user_email: delta_amount}}
        acting_user_email: Email of user making the change (for audit trail)
        db: Database session
        
    Returns:
        List of updated BalanceSheet objects to be persisted
    """
    if not deltas:
        return []
    
    # Fetch all affected user balance sheets in one query
    existing_sheets = await get_balance_sheets_by_emails(list(deltas.keys()), db)
    updated_sheets: list[BalanceSheet] = []
    
    for user_email, owed_balances in deltas.items():
        existing_sheet = existing_sheets.get(user_email)
        current_balances: dict[str, float] = dict(existing_sheet.balance_amount_per_user or {}) if existing_sheet else {}
        
        # Apply each delta
        for other_user_email, delta_amount in owed_balances.items():
            current_balance = current_balances.get(other_user_email, 0.0)
            new_balance = round(current_balance + delta_amount, 2)
            
            # Prune settled pairs (when balance is near zero)
            if abs(new_balance) < EPSILON:
                current_balances.pop(other_user_email, None)
            else:
                current_balances[other_user_email] = new_balance
        
        # Create updated balance sheet
        updated_sheets.append(BalanceSheet(
            user_email=user_email,
            balance_amount_per_user=current_balances,
            created_by=existing_sheet.created_by if existing_sheet else acting_user_email,
            updated_by=acting_user_email,
        ))
    
    return updated_sheets

async def settle_balance(
    amount: float,
    updated_by: str,
    from_balance_sheet: BalanceSheet,
    to_balance_sheet: BalanceSheet
) -> list[BalanceSheet]:
    """
    Settle balance between two users.
    
    Args:
        amount: Amount to settle
        updated_by: Email of user performing the settlement
        from_balance_sheet: Balance sheet of user who owes money
        to_balance_sheet: Balance sheet of user who is owed money
    
    Returns:
        List of updated balance sheets for both users
    """
    from_email = from_balance_sheet.user_email
    to_email = to_balance_sheet.user_email
    
    updated_from_balance_sheet = await adjust_balance(from_balance_sheet, to_email, amount, updated_by)
    updated_to_balance_sheet = await adjust_balance(to_balance_sheet, from_email, -amount, updated_by)
    return [updated_from_balance_sheet, updated_to_balance_sheet]

async def adjust_balance(existing_balance_sheet: BalanceSheet, other_user: str, amount: float, updated_by: str):
    existing_balance_details = dict(existing_balance_sheet.balance_amount_per_user)
    balance_amount = existing_balance_details[other_user]
    existing_balance_details.update({other_user: balance_amount + amount})
    return BalanceSheet(
        user_email = existing_balance_sheet.user_email,
        balance_amount_per_user = existing_balance_details,
        created_by = existing_balance_sheet.created_by,
        updated_by = updated_by
    )

async def show_balance(user_email: str, db: SessionDep) -> FinalBalanceResponse:
    """
    Calculate final balance summary for a user.
    
    Args:
        user_email: Email of the user
        db: Database session
        
    Returns:
        FinalBalanceResponse with balance totals
        
    Raises:
        404: If no balance details exist for the user
    """
    existing_balance_sheet = await get_balance_details_by_email(user_email, db)
    if existing_balance_sheet is None:
        raise HTTPException(status_code=404, detail=f"No balance details for this user {user_email}")
    
    existing_balance_per_user = existing_balance_sheet.balance_amount_per_user
    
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

async def get_pending_expenses(user_email: str, session: SessionDep) -> float:
    """
    Get the total pending balance for a user.
    
    Returns the total balance amount. 0 means no pending expenses.
    A non-zero value means user has outstanding amounts (either owes or is owed).
    
    Args:
        user_email: Email of user to check
        session: Database session
        
    Returns:
        float: Total pending balance amount (0 if no pending expenses)
    """
    final_balance = await show_balance(user_email, session)
    return final_balance.total_balance_amount


