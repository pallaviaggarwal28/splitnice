from datetime import datetime
from decimal import Decimal
from collections import defaultdict
from uuid import UUID
from fastapi import HTTPException
from app.database.db_config import BalanceSheet, Expense, Notification, Settlement
from app.model.category import coerce_category
from app.model.currency import MONEY_SCALE, coerce_currency, quantize_money, shares_to_json
from app.model.expense import CreateExpenseRequest, UpdateExpenseRequest
from sqlalchemy import Numeric, and_, func, or_, update
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session, load_only


async def to_create_expense_db_object(expense: CreateExpenseRequest, acting_user_id: UUID) -> Expense:
    return Expense(
        description=expense.description,
        amount=expense.amount,
        currency=coerce_currency(expense.currency).value,
        category=coerce_category(expense.category).value,
        paid_by_id=expense.paid_by_id,
        group_id=expense.group_id,
        strategy=expense.strategy.value,
        amount_owned_per_participant=shares_to_json(expense.amount_owned_per_participant, expense.currency),
        created_by_id=acting_user_id,
        updated_by_id=acting_user_id
    )

async def upsert_balance_sheets(balance_sheets: list[BalanceSheet], db: Session):
    for balance_sheet in balance_sheets:
        insert_stmt = insert(BalanceSheet).values(
            user_id=balance_sheet.user_id,
            balance_amount_per_user=balance_sheet.balance_amount_per_user,
            created_by_id=balance_sheet.created_by_id,
            updated_by_id=balance_sheet.updated_by_id,
        )
        upsert_stmt = insert_stmt.on_conflict_do_update(
            index_elements=[BalanceSheet.user_id],
            set_=dict(
                balance_amount_per_user=insert_stmt.excluded.balance_amount_per_user,
                updated_by_id=insert_stmt.excluded.updated_by_id,
                updated_date=func.now()
            ),
        )
        db.execute(upsert_stmt)


async def create_expense(expense: CreateExpenseRequest, balance_sheets: list[BalanceSheet], notifications: list[Notification], db: Session, acting_user_id: UUID) -> Expense:
    try:
        db_expense_item = await to_create_expense_db_object(expense=expense, acting_user_id=acting_user_id)
        db.add(db_expense_item)
        await upsert_balance_sheets(balance_sheets, db)
        db.flush()
        for notification in notifications:
            notification.expense_id = db_expense_item.id
        db.add_all(notifications)    

        db.commit() # expense + all sheets commit atomically
        db.refresh(db_expense_item)
        return db_expense_item
    except Exception as e:
        print("Problem in insertion", e)
        db.rollback()
        raise

async def get_all_expenses(db: Session):
    return db.scalars(select(Expense).order_by(Expense.updated_date.desc())).all()


def _expenses_involving_user(user_id: UUID):
    """Expenses where the user either paid or appears in the split."""
    return or_(
        Expense.paid_by_id == user_id,
        Expense.amount_owned_per_participant[str(user_id)] != None
    )


async def get_expenses_paid_by_user(user_id: UUID, db: Session):
    db_items = db.scalars(select(Expense).where(
        Expense.paid_by_id == user_id).order_by(Expense.updated_date.desc())).all()
    if not db_items:
        raise HTTPException(
            status_code=404, detail=f"No expense recorded for this user {user_id}")
    return db_items


async def get_all_expenses_for_user(
    user_id: UUID,
    db: Session,
    category: str | None = None,
    participant_id: UUID | None = None,
):
    """
    The caller's expenses, newest first, optionally narrowed by category and by a
    second person the expense must also involve.

    "Involve" means the same for the other person as it does for the caller - they
    paid, or they hold a share - so the filter answers "what have the two of us been
    in on together", which is what a name in a filter reads as. Restricting it to
    what they paid for would silently drop the ones the caller paid on their behalf.

    Both conditions sit alongside the caller's own, so a filtered list can never
    reach beyond what they were already allowed to see.
    """
    conditions = [_expenses_involving_user(user_id)]
    if category:
        conditions.append(Expense.category == category)
    if participant_id:
        conditions.append(_expenses_involving_user(participant_id))

    db_items = db.scalars(select(Expense)
        .where(*conditions)
        .order_by(Expense.updated_date.desc())).all()
    # Only the unfiltered case is "this user has nothing yet". An empty filtered result
    # is a real answer - they have expenses, just none matching - and raising here would
    # tell the client the account is empty and hide the filter that caused it.
    if not db_items and category is None and participant_id is None:
        raise HTTPException(
            status_code=404, detail=f"No expense recorded for this user {user_id}")
    return db_items


async def get_latest_expenses_for_user(user_id: UUID, db: Session):
    db_items = db.scalars(select(Expense)
        .where(_expenses_involving_user(user_id))
        .order_by(Expense.updated_date.desc())
        .limit(5)).all()
    if not db_items:
        raise HTTPException(
                status_code=404, detail=f"No expense recorded for this user {user_id}")
    return db_items


async def get_expenses_for_group(group_id: UUID, db: Session):
    """
    Every expense filed under a group, newest first.

    Not filtered by participant: a group's expense list is shared, so a member sees
    the whole ledger for the group even for expenses they were not part of.
    """
    return db.scalars(
        select(Expense)
        .where(Expense.group_id == group_id)
        .order_by(Expense.updated_date.desc())
    ).all()


async def get_group_expense_participant_ids(group_id: UUID, db: Session) -> set[UUID]:
    """
    Everyone who took part in at least one of a group's expenses.

    Used when winding a group up. Being a member creates no debt - only an expense
    does - so this narrows "is this group settled" to the people the group's own
    ledger actually involves. A group with no expenses yields an empty set.

    The payer is included alongside those who owe a share: a payer who is not a
    participant still ends up owed money by the expense.
    """
    rows = db.execute(
        select(Expense.paid_by_id, Expense.amount_owned_per_participant)
        .where(Expense.group_id == group_id)
    ).all()

    participant_ids: set[UUID] = set()
    for paid_by_id, shares in rows:
        participant_ids.add(paid_by_id)
        participant_ids.update(UUID(user_id) for user_id in (shares or {}))

    return participant_ids


async def get_balance_details_by_user_id(user_id: UUID, db: Session):
    db_item = db.scalars(select(BalanceSheet).where(
        BalanceSheet.user_id == user_id)).first()
    return db_item

async def get_balance_sheets_by_user_ids(user_ids: list[UUID], db: Session) -> dict[UUID, BalanceSheet]:
    if not user_ids:
        return {}
    rows = db.scalars(select(BalanceSheet).where(BalanceSheet.user_id.in_(user_ids))).all()
    return {row.user_id: row for row in rows}


async def get_expense_by_expense_id(expense_id: UUID, db: Session) -> Expense:
    db_item = db.scalars(select(Expense).where(
        Expense.id == expense_id)).one_or_none()
    if db_item is None:
        raise HTTPException(
            status_code=404, detail=f"Expense not found for id : {expense_id}")
    return db_item


async def update_expense_and_balance_sheet(expense_id: UUID, expense: UpdateExpenseRequest, balance_sheets: list[BalanceSheet], notifications: list[Notification], db: Session, acting_user_id: UUID) -> Expense:
    try:
        db.execute(
            update(Expense)
            .where(Expense.id == expense_id)
            .values(
                description=expense.description,
                amount=expense.amount,
                currency=coerce_currency(expense.currency).value,
                category=coerce_category(expense.category).value,
                paid_by_id=expense.paid_by_id,
                group_id=expense.group_id,
                strategy=expense.strategy.value,
                amount_owned_per_participant=shares_to_json(expense.amount_owned_per_participant, expense.currency),
                updated_by_id=acting_user_id,
                updated_date=func.now(),
            )
        )
        await upsert_balance_sheets(balance_sheets, db)
        db.add_all(notifications)
        db.commit()
        return await get_expense_by_expense_id(expense_id, db)
    except:
        db.rollback()
        raise

async def delete_expense_and_balance_sheet(expense: Expense, balance_sheets: list[BalanceSheet], notifications: list[Notification], db: Session) -> None:
    try:
        db.delete(expense)
        await upsert_balance_sheets(balance_sheets, db)
        db.add_all(notifications)
        db.commit()
    except Exception:
        db.rollback()
        raise


async def get_participant_details_per_user(user_id: UUID, db: Session):
    db_statement = select(BalanceSheet).options(load_only(BalanceSheet.user_id, BalanceSheet.balance_amount_per_user)).where(BalanceSheet.user_id == user_id)
    db_items = db.scalars(db_statement).all()
    return db_items


def record_settlement(
    from_user_id: UUID,
    to_user_id: UUID,
    amount: Decimal,
    currency: str,
    settled_by_id: UUID,
    db: Session,
) -> Settlement:
    """
    Stage a settlement row. The caller commits, so the payment and the balance update
    it accounts for land in the same transaction.
    """
    settlement = Settlement(
        from_user_id=from_user_id,
        to_user_id=to_user_id,
        amount=amount,
        currency=currency,
        settled_by_id=settled_by_id,
    )
    db.add(settlement)
    return settlement


async def get_settlements_between_users(user_id: UUID, other_user_id: UUID, db: Session):
    """Every settlement between the pair, in either direction, oldest first."""
    return db.scalars(
        select(Settlement)
        .where(
            or_(
                and_(Settlement.from_user_id == user_id, Settlement.to_user_id == other_user_id),
                and_(Settlement.from_user_id == other_user_id, Settlement.to_user_id == user_id),
            )
        )
        .order_by(Settlement.created_date)
    ).all()


async def get_settled_pairs(user_id: UUID, db: Session) -> set[tuple[str, str]]:
    """
    Every (counterparty, currency) this user has ever recorded a settlement in.

    Used to tell a *settled* relationship from the residue of an expense that was
    later edited or deleted: both sit at exactly zero, but only the first is worth
    showing. The currency is part of the key because a pair can be settled in one
    currency while another of their buckets was merely reversed by an edit.

    Ids are returned as strings to match the JSONB keys of a balance sheet, which is
    the only thing this is ever compared against.
    """
    rows = db.execute(
        select(Settlement.from_user_id, Settlement.to_user_id, Settlement.currency)
        .where(or_(Settlement.from_user_id == user_id, Settlement.to_user_id == user_id))
    ).all()

    return {
        (str(to_id if from_id == user_id else from_id), currency)
        for from_id, to_id, currency in rows
    }


async def get_settlements_since(
    user_id: UUID,
    other_user_ids: set[UUID],
    currency: str,
    since: datetime,
    db: Session,
) -> dict[str, Decimal]:
    """
    Total settled between this user and each of `other_user_ids` since a moment in time.

    Used to warn before an expense is deleted or edited. A settlement recorded *before*
    the expense existed cannot have been paying for it, so the cutoff is the expense's
    creation date - without it every long-standing pair would be flagged forever.

    Direction is deliberately ignored and the amounts are summed as positive: the
    question is only whether money has changed hands over this pair since, not which
    way it went.

    Returns {other_user_id_string: total_settled}, omitting pairs that never settled.
    """
    if not other_user_ids:
        return {}

    rows = db.execute(
        select(Settlement.from_user_id, Settlement.to_user_id, Settlement.amount)
        .where(
            Settlement.currency == currency,
            Settlement.created_date > since,
            or_(
                and_(
                    Settlement.from_user_id == user_id,
                    Settlement.to_user_id.in_(other_user_ids),
                ),
                and_(
                    Settlement.to_user_id == user_id,
                    Settlement.from_user_id.in_(other_user_ids),
                ),
            ),
        )
    ).all()

    totals: dict[str, Decimal] = defaultdict(Decimal)
    for from_id, to_id, amount in rows:
        other_id = to_id if from_id == user_id else from_id
        totals[str(other_id)] += amount

    return {
        other_id: quantize_money(total, currency)
        for other_id, total in totals.items()
    }


async def get_expenses_between_users(user_id: UUID, other_user_id: UUID, db: Session):
    """
    Expenses that move the balance between these two specifically.

    A pairwise delta exists only when one of them paid and the other owes a share, so
    an expense they merely both attended - each settling with a third payer - is
    correctly excluded.
    """
    return db.scalars(
        select(Expense)
        .where(
            or_(
                and_(
                    Expense.paid_by_id == user_id,
                    Expense.amount_owned_per_participant[str(other_user_id)] != None,
                ),
                and_(
                    Expense.paid_by_id == other_user_id,
                    Expense.amount_owned_per_participant[str(user_id)] != None,
                ),
            )
        )
        .order_by(Expense.created_date)
    ).all()


async def get_spend_by_category_for_user(
    user_id: UUID, from_date: datetime, to_date: datetime, db: Session
):
    """
    The user's own share of every expense they are part of, grouped by category and
    currency, aggregated in the database rather than in Python.

    Loading a year of expense rows only to add them up would pull every share document
    for every participant across the wire to use one number from each.
    """
    user_key = str(user_id)
    # The share lives inside the JSONB document keyed by user id, stored as a string
    # so the Decimal round-trips exactly. Cast back to Numeric rather than summing as
    # float: an exact ledger that reports itself through floating point is not exact.
    share = func.jsonb_extract_path_text(
        Expense.amount_owned_per_participant, user_key
    ).cast(Numeric(12, MONEY_SCALE))

    statement = (
        select(
            Expense.category,
            Expense.currency,
            func.sum(share).label("total"),
            func.count().label("expense_count"),
        )
        .where(
            # Only expenses the user holds a share in. One they merely paid for
            # without taking part in is somebody else's spending, not theirs.
            Expense.amount_owned_per_participant[user_key] != None,
            Expense.created_date >= from_date,
            Expense.created_date <= to_date,
        )
        .group_by(Expense.category, Expense.currency)
        .order_by(Expense.category, Expense.currency)
    )
    return db.execute(statement).all()
