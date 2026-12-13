from collections import defaultdict
from datetime import date, datetime
from decimal import Decimal
from uuid import UUID
from fastapi import APIRouter, HTTPException, Query
from app.model.expense import BalanceDetailsResponse, CategorySpend, CreateExpenseRequest, SpendByCategoryResponse, CurrencyBalanceSummary, CurrencyStatement, ExpenseBase, PaginatedExpenseResponse, SettleUpExpense, SettleUpResponse, ExpenseResponse, UpdateExpenseRequest, FinalBalanceResponse, SettlementHistoryResponse, SettlementImpactEntry, SettlementImpactResponse, StatementEntry, STATEMENT_ENTRY_TYPE
from app.model.category import CATEGORY, category_from_storage
from app.model.currency import CURRENCY, allocate, balances_from_json, coerce_currency, quantize_money, shares_from_json, zero
from app.database.expense_queries import create_expense, delete_expense_and_balance_sheet, get_all_expenses, get_all_expenses_for_user, get_balance_details_by_user_id, get_balance_sheets_by_user_ids, get_expenses_between_users, get_expenses_for_group, get_expenses_paid_by_user, get_expense_by_expense_id, get_latest_expenses_for_user, get_settled_pairs, get_settlements_between_users, get_settlements_since, get_spend_by_category_for_user, record_settlement, update_expense_and_balance_sheet, upsert_balance_sheets
from app.database.group_queries import get_group_labels_by_ids, get_member_role, is_group_archived, validate_group_membership
from app.service.expense.expense_validation import check_for_duplicate_participants, validate_currency, validate_participants_amount, validate_percentage_amount, validate_settle_up_users, validate_participants_in_expense, validate_user_can_modify_expense, validate_user_can_view_expense, validate_users_exist_in_system, validate_total_amount, validate_settle_up_authorization, validate_settlement_amount, validate_expense_between_users
from app.service.expense.expense_calculation import apply_balance_deltas, compute_balance_deltas_for_expense, merge_balance_deltas, pairwise_expense_delta, settle_balance, show_balance
from app.util.date_util import default_report_window, end_of_day, start_of_day
from app.util.user_display import resolve_participants, to_participant_summary
from app.database.user_queries import get_users_by_ids
from app.cache import refresh_participant_caches
from app.database.db_config import Expense, Settlement
from app.deps import CurrentUser, SessionDep, SuperUser
import math

from app.database.notification_queries import build_notifications
from app.model.notification import NOTIFICATION_KIND

# One line of a running account: when it happened, what it was, and how it moved the
# balance. Typed explicitly so the record's fields stay resolvable after unpacking.
StatementRow = tuple[datetime, Expense | Settlement, Decimal]

router = APIRouter()


def _to_string_keys(amount_owned_per_participant: dict[UUID, Decimal]) -> dict[str, Decimal]:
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
        ids.update(UUID(key)
                   for key in (expense.amount_owned_per_participant or {}))
        return ids

    all_referenced_ids = set().union(*(referenced_ids(expense)
                                       for expense in expenses))
    users_by_id = await get_users_by_ids(all_referenced_ids, db)
    group_labels = await get_group_labels_by_ids(
        {expense.group_id for expense in expenses if expense.group_id}, db
    )

    return [
        ExpenseResponse(
            id=expense.id,
            description=expense.description,
            amount=expense.amount,
            currency=expense.currency,
            # Read leniently: an unrecognised stored code degrades to OTHER rather
            # than failing the whole list response.
            category=category_from_storage(expense.category),
            strategy=expense.strategy,
            created_date=expense.created_date,
            updated_date=expense.updated_date,
            paid_by_id=expense.paid_by_id,
            created_by_id=expense.created_by_id,
            updated_by_id=expense.updated_by_id,
            amount_owned_per_participant=shares_from_json(
                expense.amount_owned_per_participant, expense.currency
            ),
            group_id=expense.group_id,
            group_name=group_labels.get(expense.group_id, (None, False))[0],
            group_archived=group_labels.get(
                expense.group_id, (None, False))[1],
            participants=[
                to_participant_summary(users_by_id[user_id])
                for user_id in referenced_ids(expense)
                if user_id in users_by_id
            ],
        )
        for expense in expenses
    ]


async def validate_group_is_active(group_id: UUID | None, db: SessionDep) -> None:
    """
    Refuse to touch the ledger of an archived group. No-ops for an ungrouped expense.

    Archiving is only allowed once every member is mutually settled, and that
    guarantee is worthless if the expenses behind it stay writable: editing an amount
    or deleting an expense reverses its balance deltas while the settlements that
    cleared it remain, resurrecting a debt in a group nobody can manage any more.
    Deleting is no safer than editing here - it is the operation that reverses the
    most - so the whole ledger is frozen rather than part of it.
    """
    if group_id is not None and await is_group_archived(group_id, db):
        raise HTTPException(
            status_code=400,
            detail={
                "code": "GROUP_ARCHIVED",
                "message": (
                    "This group is archived. Its expenses can no longer be added, "
                    "changed or removed."
                ),
            },
        )


@router.post("/create-expense", response_model=ExpenseResponse)
async def create_user_expense(request: CreateExpenseRequest, db: SessionDep, current_user: CurrentUser):
    # Checked first and on its own: a frozen ledger is not a fact about the payload, so
    # there is nothing to gain by validating amounts and participants before refusing.
    await validate_group_is_active(request.group_id, db)

    participants = request.participants or list(
        request.amount_owned_per_participant.keys())
    await validate_expense_values(request, participants, db, current_user)

    amount_owned_per_participant = await resolve_expense_split(request, participants)
    code = coerce_currency(request.currency).value

    notifications = build_notifications(
        amount_owned_per_participant.keys(),
        current_user.id,
        NOTIFICATION_KIND.EXPENSE_CREATED,
        db,
        amount=quantize_money(request.amount, code), 
        currency=code,
        subject=request.description
    )
    deltas = compute_balance_deltas_for_expense(
        str(request.paid_by_id),
        _to_string_keys(amount_owned_per_participant),
        request.currency,
    )
    balance_sheets = await apply_balance_deltas(deltas, current_user.id, db)

    create_expense_request = request.model_copy(
        update={"amount_owned_per_participant": amount_owned_per_participant})
    expense = await create_expense(create_expense_request, balance_sheets, notifications, db, current_user.id)
    await refresh_participant_caches(deltas.keys(), db)
    return await to_expense_response(expense, db)


async def validate_expense_values(
    request: ExpenseBase,
    participants: list[UUID],
    db: SessionDep,
    current_user: CurrentUser,
) -> None:
    """
    Every check the payload must pass before any money is apportioned.

    Kept apart from resolve_expense_split so that nothing is derived from a payload
    that was never going to be accepted, and so the order of the checks is visible at
    the call site rather than buried in the function that does the arithmetic.
    """
    await validate_total_amount(request.amount)
    await validate_currency(request.currency)
    await validate_participants_in_expense(participants, request.paid_by_id, current_user)

    # The payer is still a party to the expense even when they take no share of it, so
    # they are validated and group-checked alongside the participants.
    involved_users = participants if request.paid_by_id in participants else [
        *participants, request.paid_by_id]

    await check_for_duplicate_participants(involved_users)
    await validate_users_exist_in_system(involved_users, db)

    # Everyone involved must belong to the group the expense is filed under, or the
    # group view would show a debt involving someone who is not in it.
    if request.group_id is not None:
        await validate_group_membership(request.group_id, involved_users, db)


async def resolve_expense_split(request: ExpenseBase, participants: list[UUID]) -> dict[UUID, Decimal]:
    """
    Derive the definitive per-participant amounts from an already-validated payload.

    Purely arithmetic: callers must have run validate_expense_values first.

    Every strategy returns shares that sum to *exactly* the total, in units the
    currency can actually be paid in. An even division is the easy case; the awkward
    one is 100 across three people, where the indivisible minor unit has to go
    somewhere explicit rather than being quietly lost to rounding. `allocate` hands it
    to the participants with the largest fractional loss, deterministically, so the
    balance can still reach exact zero.
    """
    code = coerce_currency(request.currency).value
    total_amount = request.amount
    amount_owned_per_participant = request.amount_owned_per_participant

    match request.strategy:
        case "Equal":
            if len(participants) == 0:
                raise HTTPException(status_code=400, detail="Missing Participants")

            # Ordered by id so the participant who absorbs a remainder unit is stable
            # across re-submissions of the same expense.
            ordered = sorted(participants, key=str)
            shares = allocate(Decimal(total_amount), [Decimal(1)] * len(ordered), code)
            return dict(zip(ordered, shares))
        case "Exact":
            await validate_participants_amount(list(amount_owned_per_participant.values()), total_amount, code)
            return {
                participant: quantize_money(Decimal(amount), code)
                for participant, amount in amount_owned_per_participant.items()
            }
        case "Percent":
            await validate_percentage_amount(list(amount_owned_per_participant.values()))
            ordered = sorted(amount_owned_per_participant.items(), key=lambda item: str(item[0]))
            shares = allocate(
                Decimal(total_amount),
                [Decimal(percent) for _, percent in ordered],
                code,
            )
            return {participant: share for (participant, _), share in zip(ordered, shares)}
        case _:
            raise HTTPException(status_code=400, detail="Not a valid strategy value")


@router.get("/", response_model=list[ExpenseResponse])
async def get_all_expense_details(db: SessionDep, current_user: SuperUser):
    all_expenses = await get_all_expenses(db)
    if not all_expenses:
        raise HTTPException(status_code=404, detail="No expenses found")
    return await to_expense_responses(list(all_expenses), db)


@router.get("/by-group/{group_id}", response_model=list[ExpenseResponse])
async def get_expenses_by_group(group_id: UUID, db: SessionDep, current_user: CurrentUser):
    """
    Every expense filed under a group.

    Visible to current members only. A non-member gets the same 404 as a missing
    group, so group ids cannot be probed for existence.
    """
    if await get_member_role(group_id, current_user.id, db) is None:
        raise HTTPException(status_code=404, detail="Group not found")
    return await to_expense_responses(list(await get_expenses_for_group(group_id, db)), db)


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
    limit: int = Query(10, ge=1, le=100, description="Items per page"),
    category: CATEGORY | None = Query(None, description="Restrict to a single category"),
    participant: UUID | None = Query(
        None, description="Restrict to expenses that also involve this person"
    )
):
    # Filtered in the query rather than after paging, so the page count describes the
    # filtered set. Trimming a page client-side would leave the pager counting expenses
    # the user cannot see.
    #
    # An unknown or unrelated participant id simply matches nothing and returns an empty
    # page. It is not validated against the user's contacts: the filter is already bound
    # to expenses the caller is part of, so it can reveal nothing they could not see by
    # scrolling, and a 404 here would confirm whether an id exists.
    all_expenses = await get_all_expenses_for_user(
        current_user.id, db, category.value if category else None, participant
    )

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


@router.get("/spend-by-category", response_model=SpendByCategoryResponse)
async def get_spend_by_category(
    db: SessionDep,
    current_user: CurrentUser,
    from_date: date | None = Query(None, alias="fromDate"),
    to_date: date | None = Query(None, alias="toDate"),
) -> SpendByCategoryResponse:
    """
    What the signed-in user spent per category over a range of days.

    "Spent" is their own share of each expense, not what they paid out: paying for a
    table of six is cash flow, not consumption, and crediting the whole bill to
    whoever held the card would describe the wrong person's spending.

    The range is measured on `created_date`, which is when the expense was recorded
    rather than when the money left someone's pocket. Those are the same day in the
    ordinary case, and an expense carries no separate date to use instead.
    """
    default_from, default_to = default_report_window()
    range_start = from_date or default_from
    range_end = to_date or default_to

    if range_start > range_end:
        raise HTTPException(
            status_code=400,
            detail={
                "code": "INVALID_DATE_RANGE",
                "message": "The start of the range must not be after its end.",
            },
        )

    rows = await get_spend_by_category_for_user(
        current_user.id, start_of_day(range_start), end_of_day(range_end), db
    )

    # Re-grouped in Python as well as in SQL, because reading a category leniently can
    # map two stored codes onto one: a code retired in a later release degrades to
    # OTHER and must land in the same bucket as genuine OTHER rows, which the database
    # grouped separately. Without this merge a chart would draw OTHER twice.
    aggregated: dict[tuple[CATEGORY, CURRENCY], tuple[Decimal, int]] = {}
    for stored_category, stored_currency, total, expense_count in rows:
        code = coerce_currency(stored_currency)
        category = category_from_storage(stored_category)
        # SUM comes back at the column's scale, which is two places for every currency,
        # so a JPY total arrives as 1200.00. Re-quantize so each figure is expressed in
        # units that currency can actually be paid in.
        amount = quantize_money(Decimal(total or 0), code)
        running_total, running_count = aggregated.get((category, code), (zero(code), 0))
        aggregated[(category, code)] = (running_total + amount, running_count + expense_count)

    breakdown = [
        CategorySpend(
            category=category,
            currency=code,
            total=total,
            expense_count=expense_count,
        )
        for (category, code), (total, expense_count) in aggregated.items()
    ]

    # Biggest spend first within each currency: the order a chart legend or a ranked
    # list wants, so the client never has to re-sort to find the top categories.
    breakdown.sort(key=lambda entry: (entry.currency.value, -entry.total))

    totals_per_currency: dict[CURRENCY, Decimal] = {}
    for entry in breakdown:
        currency_total = totals_per_currency.get(entry.currency, zero(entry.currency))
        totals_per_currency[entry.currency] = currency_total + entry.total

    return SpendByCategoryResponse(
        from_date=range_start,
        to_date=range_end,
        totals_per_currency=totals_per_currency,
        breakdown=breakdown,
    )


def _drop_unsettled_zero_buckets(
    balances: dict[str, dict[str, Decimal]],
    settled_pairs: set[tuple[str, str]],
) -> dict[str, dict[str, Decimal]]:
    """
    Remove zero buckets that no settlement accounts for.

    A bucket reaches exactly zero in two very different ways. Either the pair settled
    up, which is worth reporting - "you are square with Ana" - or an expense was
    edited or deleted and the debt it created was reversed, which leaves a pair who
    now have nothing at all between them. Both look identical in the balance sheet,
    so the settlement records are what separates them.

    Reported as a filter rather than a write: the stored zero is a truthful record of
    a bucket that once moved, and pruning it would lose the fact that the pair did
    transact in that currency. A counterparty left with no buckets at all is dropped
    entirely, so they no longer appear in balance details.
    """
    filtered: dict[str, dict[str, Decimal]] = {}
    for other_user_id, per_currency in balances.items():
        kept = {
            code: amount
            for code, amount in per_currency.items()
            if amount != 0 or (other_user_id, code) in settled_pairs
        }
        if kept:
            filtered[other_user_id] = kept

    return filtered


@router.get("/balance-details-per-user", response_model=BalanceDetailsResponse)
async def get_balance_details_per_user(db: SessionDep, current_user: CurrentUser):
    balance_sheet = await get_balance_details_by_user_id(current_user.id, db)
    if not balance_sheet:
        raise HTTPException(
            status_code=404, detail=f"No balance details for this user {current_user.email}")

    balances = balances_from_json(balance_sheet.balance_amount_per_user)
    balances = _drop_unsettled_zero_buckets(
        balances, await get_settled_pairs(current_user.id, db)
    )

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
    currency = coerce_currency(settle_up_expense.currency).value
    amount_to_settle = quantize_money(
        Decimal(settle_up_expense.amount), currency)

    await validate_settle_up_users(from_user_id, to_user_id)

    # Authorization: User must be one of the two parties
    await validate_settle_up_authorization(from_user_id, to_user_id, current_user.id)

    # Validate both users exist
    await validate_users_exist_in_system([from_user_id, to_user_id], db)

    # Fetch balance sheets for both users in one DB call
    balance_sheets = await get_balance_sheets_by_user_ids([from_user_id, to_user_id], db)
    existing_from_balance = balance_sheets.get(from_user_id)
    existing_to_balance = balance_sheets.get(to_user_id)

    # Validate balance exists between both users, in this currency
    await validate_expense_between_users(existing_from_balance, existing_to_balance, currency)

    # Get actual balance from from_user's perspective, in the currency being settled
    actual_balance = balances_from_json(
        existing_from_balance.balance_amount_per_user
    )[str(to_user_id)][currency]

    # Validate settlement amount doesn't exceed actual balance
    await validate_settlement_amount(amount_to_settle, actual_balance)

    # Settle balance (pass pre-fetched balance sheets to avoid DB calls)
    updated_balance_sheets = await settle_balance(
        amount_to_settle,
        currency,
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
        currency=currency,
        settled_by_id=current_user.id,
        db=db,
    )
    db.add_all(
        build_notifications(
            recipient_ids=[from_user_id, to_user_id],
            actor_id=current_user.id,
            kind=NOTIFICATION_KIND.SETTLED_UP,
            db=db,
            amount=amount_to_settle,
            currency=currency
        )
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
        currency=currency,
        success=True
    )


@router.get("/show-final-balance", response_model=FinalBalanceResponse)
async def show_final_balance(db: SessionDep, current_user: CurrentUser) -> FinalBalanceResponse:
    """Get final balance summary for current user, one entry per live currency."""
    totals = await show_balance(current_user.id, db)
    return FinalBalanceResponse(
        balances=[
            CurrencyBalanceSummary(
                currency=code,
                total_balance_amount=entry["net"],
                amount_owed_to_me=entry["owed_to_me"],
                amount_i_owe=entry["i_owe"],
            )
            for code, entry in sorted(totals.items())
        ]
    )


@router.get("/{expense_id}/settlement-impact", response_model=SettlementImpactResponse)
async def get_expense_settlement_impact(
    expense_id: UUID, db: SessionDep, current_user: CurrentUser
) -> SettlementImpactResponse:
    """
    Warn before an expense that has already been settled is changed or removed.

    Deleting or editing an expense reverses its share of the balance, but the payments
    that cleared that balance stay on record - correctly, because money really did
    change hands. The result is arithmetically right and can still take the user by
    surprise: a debt appears where they had just reached zero. This lets the client
    say so first, and say by how much.

    Only counterparties this expense actually moves a balance with are reported. Two
    people who merely attended the same dinner, each owing the third person who paid,
    have no pairwise balance from it, so removing it changes nothing between them and
    warning about it would be noise.
    """
    existing = await get_expense_by_expense_id(expense_id, db)
    await validate_user_can_modify_expense(existing, current_user)

    currency = existing.currency
    shares = shares_from_json(
        existing.amount_owned_per_participant, currency)

    counterparties = {UUID(user_id) for user_id in shares} | {existing.paid_by_id}
    counterparties.discard(current_user.id)

    settled_totals = await get_settlements_since(
        current_user.id, counterparties, currency, existing.created_date, db
    )
    if not settled_totals:
        return SettlementImpactResponse(currency=currency)

    balance_sheet = await get_balance_details_by_user_id(current_user.id, db)
    balances = balances_from_json(
        balance_sheet.balance_amount_per_user if balance_sheet else None)
    users_by_id = await get_users_by_ids(
        {UUID(user_id) for user_id in settled_totals}, db)

    entries: list[SettlementImpactEntry] = []
    for other_user_id, settled_amount in settled_totals.items():
        delta = pairwise_expense_delta(
            paid_by_id=existing.paid_by_id,
            amount_owned_per_participant=shares,
            currency=currency,
            user_id=current_user.id,
            other_user_id=UUID(other_user_id),
        )
        if delta == zero(currency):
            continue

        current_balance = balances.get(other_user_id, {}).get(
            currency, zero(currency))
        entries.append(SettlementImpactEntry(
            user=to_participant_summary(users_by_id[UUID(other_user_id)]),
            settled_amount=settled_amount,
            current_balance=current_balance,
            balance_after_removal=quantize_money(
                current_balance - delta, currency),
        ))

    entries.sort(key=lambda entry: entry.user.name)
    return SettlementImpactResponse(currency=currency, entries=entries)


@router.put("/{expense_id}", response_model=ExpenseResponse)
async def update_expense(expense_id: UUID, expense_request: UpdateExpenseRequest, db: SessionDep, current_user: CurrentUser):
    # 404 if missing
    existing = await get_expense_by_expense_id(expense_id, db)
    await validate_user_can_modify_expense(existing, current_user)

    # Both ends, and before anything else: the group it is filed under now, and the one
    # it is being moved to. Checking only the first would let an expense be dragged out
    # of a frozen group; checking only the second would let one be dragged into it.
    await validate_group_is_active(existing.group_id, db)
    await validate_group_is_active(expense_request.group_id, db)

    # snapshot BEFORE anything touches the ORM object
    old_paid_by_id = str(existing.paid_by_id)
    old_currency = existing.currency
    old_split = shares_from_json(
        existing.amount_owned_per_participant, old_currency)

    participants = expense_request.participants or list(
        expense_request.amount_owned_per_participant.keys())
    await validate_expense_values(expense_request, participants, db, current_user)
    new_split = await resolve_expense_split(expense_request, participants)

    recipients = (old_split.keys() | new_split.keys())
    notifications = build_notifications(
        recipient_ids=recipients,
        actor_id=current_user.id,
        kind=NOTIFICATION_KIND.EXPENSE_UPDATED,
        expense_id=expense_id,
        db=db
    )

    # Reversed in the currency it was recorded in, applied in the currency it now has.
    # An edit that changes the currency therefore empties the old bucket and fills the
    # new one, rather than converting between them.
    deltas = merge_balance_deltas(
        compute_balance_deltas_for_expense(
            old_paid_by_id, old_split, old_currency, is_expense_addition=False),
        compute_balance_deltas_for_expense(str(expense_request.paid_by_id), _to_string_keys(
            new_split), expense_request.currency, is_expense_addition=True),
    )
    balance_sheets = await apply_balance_deltas(deltas, current_user.id, db)

    update_expense_request = expense_request.model_copy(
        update={"amount_owned_per_participant": new_split})
    expense = await update_expense_and_balance_sheet(expense_id, update_expense_request, balance_sheets, notifications, db, current_user.id)

    await refresh_participant_caches(deltas.keys(), db)
    return await to_expense_response(expense, db)


@router.delete("/{expense_id}", status_code=204)
async def delete_expense(expense_id: UUID, db: SessionDep, current_user: CurrentUser):
    existing = await get_expense_by_expense_id(expense_id, db)
    await validate_user_can_modify_expense(existing, current_user)

    await validate_group_is_active(existing.group_id, db)

    deltas = compute_balance_deltas_for_expense(
        str(existing.paid_by_id),
        shares_from_json(existing.amount_owned_per_participant,
                         existing.currency),
        existing.currency,
        is_expense_addition=False,
    )
    balance_sheets = await apply_balance_deltas(deltas, current_user.id, db)
    notifications = build_notifications(
        recipient_ids=existing.amount_owned_per_participant.keys(),
        actor_id=current_user.id,
        kind=NOTIFICATION_KIND.EXPENSE_DELETED,
        expense_id=existing.id,
        group_id=existing.group_id,
        description=existing.description,
        amount=existing.amount,
        currency=existing.currency,
        db=db
    )

    await delete_expense_and_balance_sheet(existing, balance_sheets, notifications, db)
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
        raise HTTPException(
            status_code=400, detail="Cannot view a settlement history with yourself")

    await validate_users_exist_in_system([other_user_id], db)

    expenses = await get_expenses_between_users(current_user.id, other_user_id, db)
    settlements = await get_settlements_between_users(current_user.id, other_user_id, db)

    referenced_ids = {other_user_id, current_user.id}
    referenced_ids.update(expense.paid_by_id for expense in expenses)
    referenced_ids.update(
        settlement.settled_by_id for settlement in settlements)
    users_by_id = await get_users_by_ids(referenced_ids, db)

    # Buckets keyed by currency; a running balance only makes sense within one currency.
    rows_by_currency: dict[str, list[StatementRow]] = defaultdict(list)
    share_by_currency: dict[str, Decimal] = defaultdict(Decimal)
    settled_by_currency: dict[str, Decimal] = defaultdict(Decimal)

    for expense in expenses:
        currency = expense.currency
        amount_owed_change = pairwise_expense_delta(
            paid_by_id=expense.paid_by_id,
            amount_owned_per_participant=shares_from_json(
                expense.amount_owned_per_participant, currency),
            user_id=current_user.id,
            other_user_id=other_user_id,
            currency=currency,
        )
        share_by_currency[currency] += amount_owed_change
        rows_by_currency[currency].append(
            (expense.created_date, expense, amount_owed_change))

    for settlement in settlements:
        currency = settlement.currency
        # A payment reduces what the payer owes, so it moves the balance towards the payer.
        amount_owed_change = settlement.amount if settlement.from_user_id == current_user.id else -settlement.amount
        # Money changing hands reads the same to both parties, so the total is never
        # negative regardless of who paid whom.
        settled_by_currency[currency] += settlement.amount
        rows_by_currency[currency].append(
            (settlement.created_date, settlement, amount_owed_change))

    statements: list[CurrencyStatement] = []
    for currency in sorted(rows_by_currency):
        rows = sorted(rows_by_currency[currency], key=lambda row: row[0])
        entries: list[StatementEntry] = []
        running_balance = zero(currency)
        for created_date, record, amount_owed_change in rows:
            running_balance = quantize_money(
                running_balance + amount_owed_change, currency)
            if isinstance(record, Expense):
                entry_type = STATEMENT_ENTRY_TYPE.EXPENSE
                description = record.description
                paid_by = to_participant_summary(
                    users_by_id[record.paid_by_id])
                settled_by = None
            else:
                entry_type = STATEMENT_ENTRY_TYPE.SETTLEMENT
                description = "Settled up"
                paid_by = None
                settled_by = to_participant_summary(
                    users_by_id[record.settled_by_id])

            entries.append(StatementEntry(
                entry_type=entry_type,
                id=record.id,
                description=description,
                date=created_date,
                total_transaction_amount=record.amount,
                amount_owed_change=amount_owed_change,
                total_balance_to_be_settled=running_balance,
                paid_by=paid_by,
                settled_by=settled_by,
            ))

        statements.append(CurrencyStatement(
            currency=currency,
            balance_to_settle=running_balance,
            total_share_to_pay=quantize_money(
                share_by_currency[currency], currency),
            total_settled_amount=quantize_money(
                settled_by_currency[currency], currency),
            entries=entries,
        ))

    return SettlementHistoryResponse(
        other_user=to_participant_summary(users_by_id[other_user_id]),
        statements=statements,
    )
