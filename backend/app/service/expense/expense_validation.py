from decimal import Decimal
from uuid import UUID
from app.database.user_queries import check_user_id_exists
from fastapi import HTTPException
from app.database.db_config import BalanceSheet, User
from app.deps import SessionDep
from app.model.currency import balances_from_json, coerce_currency, quantize_money

async def validate_participants_in_expense(participants: list[UUID], paid_by_id: UUID, currentLoggedInUser: User):
    # Normalised to str: participants are UUIDs and the ids compared against them come
    # from str(), which never compares equal to a UUID.
    participants_in_expense = {str(paid_by_id), *(str(participant) for participant in participants)}
    if str(currentLoggedInUser.id) not in participants_in_expense and not currentLoggedInUser.is_superuser:
        raise HTTPException(status_code=403, detail="You are not allowed to create this expense")
    if len(participants) == 1 and participants[0] == paid_by_id:
        raise HTTPException(status_code=400, detail="You cannot add the expense for yourself")

async def validate_users_exist_in_system(user_ids: list[UUID], db: SessionDep):
    for user_id in user_ids:
        await validate_user_exists_in_system(user_id, db)

async def validate_user_exists_in_system(user_id: UUID, db: SessionDep):
    if not (await check_user_id_exists(user_id, db)):
        raise HTTPException(status_code=404, detail=f"User does not exist - {user_id}")

async def validate_total_amount(total_amount: Decimal):
    if (total_amount <= 0):
         raise HTTPException(status_code=400, detail=f"Invalid amount {total_amount}. Amount should be greater than 0")

async def validate_currency(currency: str):
    """Reject an unsupported code before it can key a balance bucket nothing can settle."""
    try:
        coerce_currency(currency)
    except ValueError:
        raise HTTPException(status_code=400, detail=f"Unsupported currency: {currency}")

async def validate_participants_amount(amount_owned_per_participant: list[Decimal], total_amount: Decimal, currency: str):
    """
    Exact-sum check.

    Decimal arithmetic is exact, so this is an equality rather than a tolerance. Both
    sides are quantized to the currency's own exponent first, so a caller that sends
    more precision than the currency can be paid in is compared on the amount that
    would actually be stored.
    """
    if any(amount is None or amount == 0 for amount in amount_owned_per_participant):
        raise HTTPException(status_code=400, detail=f"One of the value in the amounts list is 0 or None")
    sum_of_amount_paid_by_participants = sum(
        (quantize_money(Decimal(x), currency) for x in amount_owned_per_participant), Decimal(0)
    )
    if sum_of_amount_paid_by_participants != quantize_money(Decimal(total_amount), currency):
        raise HTTPException(status_code=400, detail="The sum of participant amounts to be paid does not match with total expense amount")

async def validate_percentage_amount(percent_amount_owned_per_participant: list[Decimal]):
    if any(percent is None or percent == 0 for percent in percent_amount_owned_per_participant):
        raise HTTPException(status_code=400, detail="One of the value in the percent amounts list is 0 or None")
    # Percentages are exact Decimals, so this is an equality. The resulting shares are
    # apportioned with largest-remainder, which absorbs any indivisible minor unit.
    if sum(Decimal(percent) for percent in percent_amount_owned_per_participant) != Decimal(100):
        raise HTTPException(status_code=400, detail="Sum of percentages must be 100.")

async def check_for_duplicate_participants(participants: list[UUID]):
    # Ids are opaque and compare exactly, so no case folding is needed here.
    if len(set(participants)) != len(participants):
        raise HTTPException(status_code=400, detail=f"There seems to be duplicates in the participants list {participants}.")

async def validate_expense_between_users(from_user_balance_sheet: BalanceSheet, to_user_balance_sheet: BalanceSheet, currency: str):
    """Ensure the two users have transacted, and in the currency being settled."""
    if from_user_balance_sheet is None or to_user_balance_sheet is None:
        raise HTTPException(status_code=404, detail="No expense exists between these users.")
    from_user_id, to_user_id = from_user_balance_sheet.user_id, to_user_balance_sheet.user_id
    from_balances = balances_from_json(from_user_balance_sheet.balance_amount_per_user)
    to_balances = balances_from_json(to_user_balance_sheet.balance_amount_per_user)

    if str(to_user_id) not in from_balances or str(from_user_id) not in to_balances:
        raise HTTPException(status_code=404, detail=f"No expense exists between {from_user_id} and {to_user_id}.")

    code = coerce_currency(currency).value
    if code not in from_balances[str(to_user_id)] or code not in to_balances[str(from_user_id)]:
        raise HTTPException(
            status_code=404,
            detail=f"No {code} balance exists between {from_user_id} and {to_user_id}."
        )

async def validate_user_can_modify_expense(expense, current_user) -> None:
    participants = set((expense.amount_owned_per_participant or {}).keys())
    allowed = {str(expense.created_by_id), str(expense.paid_by_id)} | participants
    if str(current_user.id) not in allowed and not current_user.is_superuser:
        raise HTTPException(status_code=403, detail="You are not allowed to modify this expense")

async def validate_user_can_view_expense(expense, current_user) -> None:
    """Ensure user is part of the expense (paid_by or participant)."""
    is_paid_by = expense.paid_by_id == current_user.id
    is_participant = str(current_user.id) in (expense.amount_owned_per_participant or {})

    if not (is_paid_by or is_participant):
        raise HTTPException(
            status_code=403,
            detail=f"The user {current_user.name} ({current_user.email}) is not part of this expense."
        )

async def validate_settle_up_authorization(from_user_id: UUID, to_user_id: UUID, current_user_id: UUID):
    """Ensure current user is one of the two parties in settlement."""
    if current_user_id not in (from_user_id, to_user_id):
        raise HTTPException(
            status_code=403,
            detail="You can only settle balance involving yourself"
        )

async def validate_settle_up_users(from_user_id: UUID, to_user_id: UUID):
     """Ensure both user ids are not same."""
     if from_user_id == to_user_id:
        raise HTTPException(
                    status_code=400,
                    detail="Bad Request. You cannot settle expense with yourself."
                )

async def validate_settlement_amount(amount: Decimal, actual_balance: Decimal):
    """Validate settlement amount doesn't exceed actual balance."""
    if amount <= 0:
        raise HTTPException(
            status_code=400,
            detail="Settlement amount must be positive"
        )

    # A settled pair is retained as a zero entry rather than removed, so this is where
    # "nothing left to settle" is caught. Exact comparison: Decimal balances are
    # quantized to a payable unit, so a settled balance is precisely zero.
    if actual_balance == 0:
        raise HTTPException(
            status_code=400,
            detail="This balance is already settled"
        )

    # Check amount doesn't exceed actual balance
    if amount > abs(actual_balance):
        raise HTTPException(
            status_code=400,
            detail=f"Settlement amount {amount} exceeds actual balance {abs(actual_balance)}"
        )
