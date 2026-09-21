from uuid import UUID
from fastapi import APIRouter, HTTPException, Query
from app.model.expense import BalanceDetailsResponse, CreateExpenseRequest, ExpenseBase, PaginatedExpenseResponse, SettleUpExpense, SettleUpResponse, ExpenseResponse, UpdateExpenseRequest, FinalBalanceResponse, SettlementHistoryResponse, StatementEntry, STATEMENT_ENTRY_TYPE
from app.database.expense_queries import create_expense, delete_expense_and_balance_sheet, get_all_expenses, get_all_expenses_for_user, get_balance_details_by_user_id, get_balance_sheets_by_user_ids, get_expenses_between_users, get_expenses_paid_by_user, get_expense_by_expense_id, get_latest_expenses_for_user, get_settlements_between_users, record_settlement, update_expense_and_balance_sheet, upsert_balance_sheets
from app.service.expense.expense_validation import check_for_duplicate_participants, validate_participants_amount, validate_percentage_amount, validate_settle_up_users, validate_participants_in_expense, validate_user_can_modify_expense, validate_user_can_view_expense, validate_users_exist_in_system, validate_total_amount, validate_settle_up_authorization, validate_settlement_amount, validate_expense_between_users
from app.service.expense.expense_calculation import apply_balance_deltas, compute_balance_deltas_for_expense, merge_balance_deltas, pairwise_expense_delta, settle_balance, show_balance
from app.util.user_display import resolve_participants, to_participant_summary
from app.database.user_queries import get_users_by_ids
from app.cache import refresh_participant_caches
from app.database.db_config import Expense
from app.deps import CurrentUser, SessionDep, SuperUser
import math

router = APIRouter()


def _to_string_keys(amount_owned_per_participant: dict[UUID, float]) -> dict[str, float]:
    """Balance maths works in JSONB's native string keys."""
    return {str(user_id): amount for user_id, amount in amount_owned_per_participant.items()}


async def to_expense_response(expense: Expense, db: SessionDep) -> ExpenseResponse:
    """Attach display names for every user this expense references."""
    responses = await to_expense_responses([expense], db)
    return responses[0]


async def to_expense_responses(expenses: list[Expense], db: SessionDep) -> list[ExpenseResponse]:
    """
    Convert expenses to responses, resolving all referenced user ids in a single query
    rather than once per expense.
    """
    if not expenses:
        return []

    def referenced_ids(expense: Expense) -> set[UUID]:
        ids = {expense.paid_by_id, expense.created_by_id, expense.updated_by_id}
        ids.update(UUID(key) for key in (expense.amount_owned_per_participant or {}))
        return ids

    all_referenced_ids = set().union(*(referenced_ids(expense) for expense in expenses))
    users_by_id = await get_users_by_ids(all_referenced_ids, db)

    return [
        ExpenseResponse(
            id=expense.id,
            description=expense.description,
            amount=expense.amount,
            strategy=expense.strategy,
            created_date=expense.created_date,
            updated_date=expense.updated_date,
            paid_by_id=expense.paid_by_id,
            created_by_id=expense.created_by_id,
            updated_by_id=expense.updated_by_id,
            amount_owned_per_participant=expense.amount_owned_per_participant or {},
            participants=[
                to_participant_summary(users_by_id[user_id])
                for user_id in referenced_ids(expense)
                if user_id in users_by_id
            ],
        )
        for expense in expenses
    ]


@router.post("/create-expense", response_model=ExpenseResponse)
async def create_user_expense(request: CreateExpenseRequest, db: SessionDep, current_user: CurrentUser):
    amount_owned_per_participant = await resolve_expense_split(request, db, current_user)
    deltas = compute_balance_deltas_for_expense(
        str(request.paid_by_id),
        _to_string_keys(amount_owned_per_participant),
    )
    balance_sheets = await apply_balance_deltas(deltas, current_user.id, db)

    create_expense_request = request.model_copy(update={"amount_owned_per_participant": amount_owned_per_participant})
    expense = await create_expense(create_expense_request, balance_sheets, db, current_user.id)
    await refresh_participant_caches(deltas.keys(), db)
    return await to_expense_response(expense, db)

async def resolve_expense_split(request: ExpenseBase, db: SessionDep, current_user: CurrentUser) -> dict[UUID, float]:
    """Validate the incoming payload and derive the definitive per-participant amounts."""
    await validate_total_amount(request.amount)

    participants = request.participants or list(request.amount_owned_per_participant.keys())
    await validate_participants_in_expense(participants, request.paid_by_id, current_user)
    
    if request.paid_by_id not in participants:
        participants = [*participants, request.paid_by_id]

    await check_for_duplicate_participants(participants)
    await validate_users_exist_in_system(participants, db)

    return await calculate_amount_owned_per_participants_by_strategy(
        request.strategy.value,
        request.participants,
        request.amount_owned_per_participant,
        request.amount,
    )

async def calculate_amount_owned_per_participants_by_strategy(
    split_strategy: str,
    participants: list[UUID],
    amount_owned_per_participant: dict[UUID, float],
    total_amount: float
) -> dict[UUID, float]:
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
    return await to_expense_responses(list(all_expenses), db)

@router.get("/by-id/{expense_id}", response_model=ExpenseResponse)
async def get_expense_details_by_expense_id(expense_id: str, db: SessionDep, current_user: CurrentUser):
    """Get expense details by ID (user must be part of the expense)."""
    expense = await get_expense_by_expense_id(UUID(expense_id), db)
    await validate_user_can_view_expense(expense, current_user)
    return await to_expense_response(expense, db)

@router.get("/paid-by-me", response_model=list[ExpenseResponse])
async def get_all_expenses_paid_by_user(db: SessionDep, current_user: CurrentUser):
    expenses = await get_expenses_paid_by_user(current_user.id, db)
    return await to_expense_responses(list(expenses), db)

@router.get("/all-expenses", response_model=PaginatedExpenseResponse)
async def get_expenses_for_user(
    db: SessionDep,
    current_user: CurrentUser,
    page: int = Query(1, ge=1, description="Page number (1-indexed)"),
    limit: int = Query(10, ge=1, le=100, description="Items per page")
):
    # Fetch all expenses for user
    all_expenses = await get_all_expenses_for_user(current_user.id, db)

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
        expenses=await to_expense_responses(list(paginated_expenses), db),
        total_count=total_count,
        total_pages=total_pages,
        current_page=page
    )

@router.get("/latest-expenses", response_model=list[ExpenseResponse])
async def get_latest_expenses(db: SessionDep, current_user: CurrentUser):
    expenses = await get_latest_expenses_for_user(current_user.id, db)
    return await to_expense_responses(list(expenses), db)

@router.get("/balance-details-per-user", response_model=BalanceDetailsResponse)
async def get_balance_details_per_user(db: SessionDep, current_user: CurrentUser):
    balance_sheet = await get_balance_details_by_user_id(current_user.id, db)
    if not balance_sheet:
        raise HTTPException(status_code=404, detail=f"No balance details for this user {current_user.email}")

    balances = balance_sheet.balance_amount_per_user or {}
    return BalanceDetailsResponse(
        balance_amount_per_user=balances,
        participants=await resolve_participants(balances.keys(), db),
    )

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
    from_user_id = settle_up_expense.from_user_id
    to_user_id = settle_up_expense.to_user_id
    amount_to_settle = settle_up_expense.amount

    await validate_settle_up_users(from_user_id, to_user_id)

    # Authorization: User must be one of the two parties
    await validate_settle_up_authorization(from_user_id, to_user_id, current_user.id)

    # Validate both users exist
    await validate_users_exist_in_system([from_user_id, to_user_id], db)

    # Fetch balance sheets for both users in one DB call
    balance_sheets = await get_balance_sheets_by_user_ids([from_user_id, to_user_id], db)
    existing_from_balance = balance_sheets.get(from_user_id)
    existing_to_balance = balance_sheets.get(to_user_id)

    # Validate balance exists between both users
    await validate_expense_between_users(existing_from_balance, existing_to_balance)

    # Get actual balance from from_user's perspective
    actual_balance = existing_from_balance.balance_amount_per_user[str(to_user_id)]

    # Validate settlement amount doesn't exceed actual balance
    await validate_settlement_amount(amount_to_settle, actual_balance)

    # Settle balance (pass pre-fetched balance sheets to avoid DB calls)
    updated_balance_sheets = await settle_balance(
        amount_to_settle,
        current_user.id,
        existing_from_balance,
        existing_to_balance
    )

    # Persist updates
    await upsert_balance_sheets(updated_balance_sheets, db)
    record_settlement(
        from_user_id=from_user_id,
        to_user_id=to_user_id,
        amount=amount_to_settle,
        settled_by_id=current_user.id,
        db=db,
    )
    db.commit()

    # Settling no longer removes the pair from either sheet, so the participant sets are
    # unchanged. Refreshed anyway to keep the cached balances in step with the write.
    await refresh_participant_caches([from_user_id, to_user_id], db)

    users_by_id = await get_users_by_ids([from_user_id, to_user_id], db)
    from_user = to_participant_summary(users_by_id[from_user_id])
    to_user = to_participant_summary(users_by_id[to_user_id])

    return SettleUpResponse(
        message=f"Balance settled between {from_user.name} and {to_user.name}",
        from_user=from_user,
        to_user=to_user,
        settled_amount=amount_to_settle,
        success=True
    )

@router.get("/show-final-balance", response_model=FinalBalanceResponse)
async def show_final_balance(db: SessionDep, current_user: CurrentUser) -> FinalBalanceResponse:
    """Get final balance summary for current user."""
    return await show_balance(current_user.id, db)

@router.put("/{expense_id}", response_model=ExpenseResponse)
async def update_expense(expense_id: UUID, expense_request: UpdateExpenseRequest, db: SessionDep, current_user: CurrentUser):
    existing = await get_expense_by_expense_id(expense_id, db)  # 404 if missing
    await validate_user_can_modify_expense(existing, current_user)

    # snapshot BEFORE anything touches the ORM object
    old_paid_by_id = str(existing.paid_by_id)
    old_split = dict(existing.amount_owned_per_participant or {})

    new_split = await resolve_expense_split(expense_request, db, current_user)

    deltas = merge_balance_deltas(
        compute_balance_deltas_for_expense(old_paid_by_id, old_split, is_expense_addition=False),
        compute_balance_deltas_for_expense(str(expense_request.paid_by_id), _to_string_keys(new_split), is_expense_addition=True),
    )
    balance_sheets = await apply_balance_deltas(deltas, current_user.id, db)

    update_expense_request = expense_request.model_copy(update={"amount_owned_per_participant": new_split})
    expense = await update_expense_and_balance_sheet(expense_id, update_expense_request, balance_sheets, db, current_user.id)

    await refresh_participant_caches(deltas.keys(), db)
    return await to_expense_response(expense, db)

@router.delete("/{expense_id}", status_code=204)
async def delete_expense(expense_id: UUID, db: SessionDep, current_user: CurrentUser):
    existing = await get_expense_by_expense_id(expense_id, db)
    await validate_user_can_modify_expense(existing, current_user)

    deltas = compute_balance_deltas_for_expense(str(existing.paid_by_id), dict(existing.amount_owned_per_participant or {}), is_expense_addition=False)
    balance_sheets = await apply_balance_deltas(deltas, current_user.id, db)

    await delete_expense_and_balance_sheet(existing, balance_sheets, db)
    await refresh_participant_caches(deltas.keys(), db)


@router.get("/settlement-history/{other_user_id}", response_model=SettlementHistoryResponse)
async def get_settlement_history(
    other_user_id: UUID,
    db: SessionDep,
    current_user: CurrentUser
) -> SettlementHistoryResponse:
    """
    Running account statement between the current user and one other user.

    Expenses and settlements are interleaved by date with a running balance, like a
    bank statement. Settlements are deliberately not allocated to specific expenses:
    a partial payment simply moves the balance.
    """
    if other_user_id == current_user.id:
        raise HTTPException(status_code=400, detail="Cannot view a settlement history with yourself")

    await validate_users_exist_in_system([other_user_id], db)

    expenses = await get_expenses_between_users(current_user.id, other_user_id, db)
    settlements = await get_settlements_between_users(current_user.id, other_user_id, db)

    referenced_ids = {other_user_id, current_user.id}
    referenced_ids.update(expense.paid_by_id for expense in expenses)
    referenced_ids.update(settlement.settled_by_id for settlement in settlements)
    users_by_id = await get_users_by_ids(referenced_ids, db)

    rows: list[tuple] = []
    total_share_to_pay = 0.0
    for expense in expenses:
        amount_owed_change = pairwise_expense_delta(
            paid_by_id=expense.paid_by_id,
            amount_owned_per_participant=expense.amount_owned_per_participant or {},
            user_id=current_user.id,
            other_user_id=other_user_id,
        )
        total_share_to_pay += amount_owed_change
        rows.append((expense.created_date, STATEMENT_ENTRY_TYPE.EXPENSE, expense, amount_owed_change))

    total_settled_amount = 0.0
    for settlement in settlements:
        # A payment reduces what the payer owes, so it moves the balance towards the payer.
        amount_owed_change = settlement.amount if settlement.from_user_id == current_user.id else -settlement.amount
        # Money changing hands reads the same to both parties, so the total is never
        # negative regardless of who paid whom.
        total_settled_amount += settlement.amount
        rows.append((settlement.created_date, STATEMENT_ENTRY_TYPE.SETTLEMENT, settlement, amount_owed_change))

    rows.sort(key=lambda row: row[0])

    entries: list[StatementEntry] = []
    total_balance_to_be_settled = 0.0
    for created_date, entry_type, record, amount_owed_change in rows:
        total_balance_to_be_settled = round(total_balance_to_be_settled + amount_owed_change, 2)
        is_expense = entry_type is STATEMENT_ENTRY_TYPE.EXPENSE
        entries.append(StatementEntry(
            entry_type=entry_type,
            id=record.id,
            description=record.description if is_expense else "Settled up",
            date=created_date,
            total_transaction_amount=record.amount,
            amount_owed_change=amount_owed_change,
            total_balance_to_be_settled=total_balance_to_be_settled,
            paid_by=to_participant_summary(users_by_id[record.paid_by_id]) if is_expense else None,
            settled_by=None if is_expense else to_participant_summary(users_by_id[record.settled_by_id]),
        ))

    return SettlementHistoryResponse(
        other_user=to_participant_summary(users_by_id[other_user_id]),
        balance_to_settle=total_balance_to_be_settled,
        total_share_to_pay=round(total_share_to_pay, 2),
        total_settled_amount=round(total_settled_amount, 2),
        entries=entries,
    )
