from uuid import UUID
from fastapi import APIRouter, HTTPException, Query
from app.model.expense import BalanceDetailsResponse, CreateExpenseRequest, ExpenseBase, PaginatedExpenseResponse, SettleUpExpense, SettleUpResponse, ExpenseResponse, UpdateExpenseRequest, FinalBalanceResponse
from app.database.expense_queries import create_expense, delete_expense_and_balance_sheet, get_all_expenses, get_all_expenses_for_user, get_balance_details_by_email, get_balance_sheets_by_emails, get_expenses_paid_by_user, get_expense_by_expense_id, get_latest_expenses_for_user, update_expense_and_balance_sheet, upsert_balance_sheets
from app.service.expense.expense_validation import check_for_duplicate_participants, validate_participants_amount, validate_percentage_amount, validate_user_can_modify_expense, validate_user_can_view_expense, validate_users_exist_in_system, validate_total_amount, validate_settle_up_authorization, validate_settlement_amount, validate_expense_between_users
from app.service.expense.expense_calculation import apply_balance_deltas, compute_balance_deltas_for_expense, merge_balance_deltas, settle_balance, show_balance
from app.cache import refresh_participant_caches
from app.database.db_config import Expense
from app.deps import CurrentUser, SessionDep, SuperUser
import math

router = APIRouter()

@router.post("/create-expense", response_model=ExpenseResponse)
async def create_user_expense(request: CreateExpenseRequest, db: SessionDep, current_user: CurrentUser) -> Expense:
    amount_owned_per_participant = await resolve_expense_split(request, db, current_user)
    deltas = compute_balance_deltas_for_expense(request.paid_by, amount_owned_per_participant)
    balance_sheets = await apply_balance_deltas(deltas, current_user.email, db)
    
    create_expense_request = request.model_copy(update={"amount_owned_per_participant":amount_owned_per_participant})
    expense = await create_expense(create_expense_request, balance_sheets, db, current_user)
    await refresh_participant_caches(deltas.keys(), db)
    return expense

async def resolve_expense_split(request: ExpenseBase, db: SessionDep, current_user: CurrentUser) -> dict[str, float]:
    """Validate the incoming payload and derive the definitive per-participant amounts."""
    await validate_total_amount(request.amount)

    participants = request.participants or list(request.amount_owned_per_participant.keys())
    if request.paid_by not in participants:
        participants = [*participants, request.paid_by]

    await check_for_duplicate_participants(participants)
    await validate_users_exist_in_system(participants, db, current_user.email)

    return await calculate_amount_owned_per_participants_by_strategy(
        request.strategy.value,
        request.participants,
        request.amount_owned_per_participant,
        request.amount,
    )

async def calculate_amount_owned_per_participants_by_strategy(
    split_strategy: str,
    participants: list[str],
    amount_owned_per_participant: dict,
    total_amount: float
) -> dict[str, float]:
    """Calculate amount owed per participant based on split strategy."""
    match split_strategy:
        case "Equal":
            if len(participants) == 0:
                raise HTTPException(status_code=400, detail="Missing Participants")
            amount_per_person = total_amount / len(participants)
            return {participant: amount_per_person for participant in participants}
        case "Exact":
            await validate_participants_amount(list(amount_owned_per_participant.values()), total_amount)    
            return amount_owned_per_participant
        case "Percent":
            await validate_percentage_amount(list(amount_owned_per_participant.values()))
            return {k: (v * total_amount) / 100.0 for k, v in amount_owned_per_participant.items()}
        case _:
            raise HTTPException(status_code=400, detail="Not a valid strategy value")

@router.get("/", response_model=list[ExpenseResponse])
async def get_all_expense_details(db: SessionDep, current_user: SuperUser):
    all_expenses = await get_all_expenses(db)
    if not all_expenses:
        raise HTTPException(status_code=404, detail="No expenses found")
    return all_expenses

@router.get("/by-id/{expense_id}", response_model=ExpenseResponse)
async def get_expense_details_by_expense_id(expense_id: str, db: SessionDep, current_user: CurrentUser):
    """Get expense details by ID (user must be part of the expense)."""
    expense = await get_expense_by_expense_id(UUID(expense_id), db)
    await validate_user_can_view_expense(expense, current_user)
    return expense

@router.get("/paid-by-me", response_model=list[ExpenseResponse])
async def get_all_expenses_paid_by_user(db: SessionDep, current_user: CurrentUser):
    return await get_expenses_paid_by_user(current_user.email, db)

@router.get("/all-expenses", response_model=PaginatedExpenseResponse)
async def get_expenses_for_user(
    db: SessionDep,
    current_user: CurrentUser,
    page: int = Query(1, ge=1, description="Page number (1-indexed)"),
    limit: int = Query(10, ge=1, le=100, description="Items per page")
):
    # Fetch all expenses for user
    all_expenses = await get_all_expenses_for_user(current_user.email, db)
    
    # Calculate pagination
    total_count = len(all_expenses)
    total_pages = math.ceil(total_count / limit) if total_count > 0 else 1
    
    # Validate page number
    if page > total_pages:
        page = total_pages
    
    # Calculate offset
    offset = (page - 1) * limit
    
    # Get paginated expenses
    paginated_expenses = all_expenses[offset:offset + limit]
    
    return PaginatedExpenseResponse(
        expenses=paginated_expenses,
        total_count=total_count,
        total_pages=total_pages,
        current_page=page
    )

@router.get("/latest-expenses", response_model=list[ExpenseResponse])
async def get_latest_expenses(db: SessionDep, current_user: CurrentUser):
    return await get_latest_expenses_for_user(current_user.email, db)

@router.get("/balance-details-per-user", response_model=BalanceDetailsResponse)
async def get_balance_details_per_user(db: SessionDep, current_user: CurrentUser):
    response = await get_balance_details_by_email(current_user.email, db)
    if not response:
        raise HTTPException(status_code=404, detail=f"No balance details for this user {current_user.email}")
    return response

@router.post("/settle-up", response_model=SettleUpResponse, status_code=200)
async def settle_up_expense(
    settle_up_expense: SettleUpExpense,
    db: SessionDep,
    current_user: CurrentUser
) -> SettleUpResponse:
    """
    Settle balance between two users.
    
    The current user must be one of the two parties in the settlement.
    """
    from_user_email = settle_up_expense.from_user
    to_user_email = settle_up_expense.to_user
    amount_to_settle = settle_up_expense.amount
    current_user_email = current_user.email
    
    # Authorization: User must be one of the two parties
    await validate_settle_up_authorization(from_user_email, to_user_email, current_user_email)
    
    # Validate both users exist
    await validate_users_exist_in_system([from_user_email, to_user_email], db, current_user_email)
    
    # Fetch balance sheets for both users in one DB call
    balance_sheets = await get_balance_sheets_by_emails([from_user_email, to_user_email], db)
    existing_from_balance = balance_sheets.get(from_user_email)
    existing_to_balance = balance_sheets.get(to_user_email)
    
    # Validate balance exists between both users
    await validate_expense_between_users(existing_from_balance, existing_to_balance)
    
    # Get actual balance from from_user's perspective
    actual_balance = existing_from_balance.balance_amount_per_user[to_user_email]
    
    # Validate settlement amount doesn't exceed actual balance
    await validate_settlement_amount(amount_to_settle, actual_balance)
    
    # Settle balance (pass pre-fetched balance sheets to avoid DB calls)
    updated_balance_sheets = await settle_balance(
        amount_to_settle,
        current_user_email,
        existing_from_balance,
        existing_to_balance
    )
    
    # Persist updates
    await upsert_balance_sheets(updated_balance_sheets, db)
    db.commit()
    
    return SettleUpResponse(
        message=f"Balance settled between {from_user_email} and {to_user_email}",
        from_user=from_user_email,
        to_user=to_user_email,
        settled_amount=amount_to_settle,
        success=True
    )

@router.get("/show-final-balance", response_model=FinalBalanceResponse)
async def show_final_balance(db: SessionDep, current_user: CurrentUser) -> FinalBalanceResponse:
    """Get final balance summary for current user."""
    return await show_balance(current_user.email, db)

@router.put("/{expense_id}", response_model=ExpenseResponse)
async def update_expense(expense_id: UUID, expense_request: UpdateExpenseRequest, db: SessionDep, current_user: CurrentUser) -> Expense:
    existing = await get_expense_by_expense_id(expense_id, db)  # 404 if missing
    await validate_user_can_modify_expense(existing, current_user)

    # snapshot BEFORE anything touches the ORM object
    old_paid_by = existing.paid_by
    old_split = dict(existing.amount_owned_per_participant or {})

    new_split = await resolve_expense_split(expense_request, db, current_user)

    deltas = merge_balance_deltas(
        compute_balance_deltas_for_expense(old_paid_by, old_split, is_expense_addition=False),
        compute_balance_deltas_for_expense(expense_request.paid_by, new_split, is_expense_addition=True),
    )
    balance_sheets = await apply_balance_deltas(deltas, current_user.email, db)

    expense = await update_expense_and_balance_sheet(expense_id, expense_request, balance_sheets, db, current_user)

    await refresh_participant_caches(deltas.keys(), db)
    return expense

@router.delete("/{expense_id}", status_code=204)
async def delete_expense(expense_id: UUID, db: SessionDep, current_user: CurrentUser):
    existing = await get_expense_by_expense_id(expense_id, db)
    await validate_user_can_modify_expense(existing, current_user)

    deltas = compute_balance_deltas_for_expense(existing.paid_by, dict(existing.amount_owned_per_participant or {}), is_expense_addition=False)
    balance_sheets = await apply_balance_deltas(deltas, current_user.email, db)

    await delete_expense_and_balance_sheet(existing, balance_sheets, db)
    await refresh_participant_caches(deltas.keys(), db)

