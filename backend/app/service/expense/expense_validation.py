from app.database.user_queries import check_user_exists
from fastapi import HTTPException
import math
from app.database.db_config import BalanceSheet
from app.deps import SessionDep

async def validate_users_exist_in_system(user_emails: list[str], db: SessionDep, current_logged_in_user_email: str):
    if (len(user_emails) == 1 and user_emails[0] == current_logged_in_user_email):
        raise HTTPException(status_code=400, detail="You cannot add an expense only for yourself")
    for user_email in user_emails:
        await validate_user_exists_in_system(user_email, db)

async def validate_user_exists_in_system(user_email: str, db: SessionDep):
    if not (await check_user_exists(user_email, db)):
        raise HTTPException(status_code=404, detail=f"User does not exist - {user_email}")
    
async def validate_total_amount(total_amount: float):
    if (total_amount <= 0):
         raise HTTPException(status_code=400, detail=f"Invalid amount {total_amount}. Amount should be greater than 0")
        
async def validate_participants_amount(amount_owned_per_participant: list[float], total_amount:float):
    if (all(amount_owned_per_participant) is False):
        raise HTTPException(status_code=400, detail=f"One of the value in the amounts list is 0 or None")
    sum_of_amount_paid_by_participants = round(math.fsum(float(x) for x in amount_owned_per_participant), 2)
    if (sum_of_amount_paid_by_participants != round(total_amount,2)):
        raise HTTPException(status_code=400, detail="The sum of participant amounts to be paid does not match with total expense amount")
    
async def validate_percentage_amount(percent_amount_owned_per_participant: list[float]):
    if (all(percent_amount_owned_per_participant) is False):
        raise HTTPException(status_code=400, detail="One of the value in the percent amounts list is 0 or None")
    if abs(sum(percent_amount_owned_per_participant) - 100.0) > 0.01:
        raise HTTPException(status_code=400, detail="Sum of percentages must be 100.")

async def check_for_duplicate_participants(participants: list[str]):
    original_participants_list = [p.casefold() for p in participants]
    unique_participants = [p.casefold() for p in set(participants)]
    if (len(unique_participants) != len(original_participants_list)):
        raise HTTPException(status_code=400, detail=f"There seems to be duplicates in the participants list {participants}.")
    
async def validate_expense_between_users(from_user_balance_sheet: BalanceSheet, to_user_balance_sheet: BalanceSheet):
    if from_user_balance_sheet is None or to_user_balance_sheet is None:
        raise HTTPException(status_code=404, detail="No expense exists between these users.")
    from_email, to_email = from_user_balance_sheet.user_email, to_user_balance_sheet.user_email
    if to_email not in (from_user_balance_sheet.balance_amount_per_user or {}) or \
       from_email not in (to_user_balance_sheet.balance_amount_per_user or {}):
        raise HTTPException(status_code=404, detail=f"No expense exists between {from_email} and {to_email}.")

async def validate_user_can_modify_expense(expense, current_user) -> None:
    participants = set((expense.amount_owned_per_participant or {}).keys())
    allowed = {expense.created_by, expense.paid_by} | participants
    if current_user.email not in allowed and not current_user.is_superuser:
        raise HTTPException(status_code=403, detail="You are not allowed to modify this expense")

async def validate_user_can_view_expense(expense, current_user) -> None:
    """Ensure user is part of the expense (paid_by or participant)."""
    is_paid_by = expense.paid_by == current_user.email
    is_participant = current_user.email in (expense.amount_owned_per_participant or {})
    
    if not (is_paid_by or is_participant):
        raise HTTPException(
            status_code=403,
            detail=f"The user {current_user.name} ({current_user.email}) is not part of this expense."
        )

async def validate_settle_up_authorization(from_user: str, to_user: str, current_user_email: str):
    """Ensure current user is one of the two parties in settlement."""
    if current_user_email not in (from_user, to_user):
        raise HTTPException(
            status_code=403,
            detail="You can only settle balance involving yourself"
        )

async def validate_settlement_amount(amount: float, actual_balance: float):
    """Validate settlement amount doesn't exceed actual balance."""
    if amount <= 0:
        raise HTTPException(
            status_code=400,
            detail="Settlement amount must be positive"
        )
    
    # Check amount doesn't exceed actual balance
    if amount > abs(actual_balance):
        raise HTTPException(
            status_code=400,
            detail=f"Settlement amount {amount} exceeds actual balance {abs(actual_balance)}"
        )