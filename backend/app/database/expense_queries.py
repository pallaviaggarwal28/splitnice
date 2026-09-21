from uuid import UUID
from fastapi import HTTPException
from app.database.db_config import BalanceSheet, Expense, Settlement
from app.model.expense import CreateExpenseRequest, UpdateExpenseRequest
from sqlalchemy import and_, func, or_, update
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session, load_only


def _to_jsonb_keys(amount_owned_per_participant: dict) -> dict[str, float]:
    """
    JSONB object keys must be strings, so UUID keys are stringified on the way in.
    Pydantic coerces them back to UUID on the way out.
    """
    return {str(user_id): float(amount) for user_id, amount in amount_owned_per_participant.items()}


async def to_create_expense_db_object(expense: CreateExpenseRequest, acting_user_id: UUID) -> Expense:
    return Expense(
        description=expense.description,
        amount=expense.amount,
        paid_by_id=expense.paid_by_id,
        strategy=expense.strategy.value,
        amount_owned_per_participant=_to_jsonb_keys(expense.amount_owned_per_participant),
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


async def create_expense(expense: CreateExpenseRequest, balance_sheets: list[BalanceSheet], db: Session, acting_user_id: UUID) -> Expense:
    try:
        db_expense_item = await to_create_expense_db_object(expense=expense, acting_user_id=acting_user_id)
        db.add(db_expense_item)
        await upsert_balance_sheets(balance_sheets, db)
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


async def get_all_expenses_for_user(user_id: UUID, db: Session):
    db_items = db.scalars(select(Expense)
        .where(_expenses_involving_user(user_id))
        .order_by(Expense.updated_date.desc())).all()
    if not db_items:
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


async def update_expense_and_balance_sheet(expense_id: UUID, expense: UpdateExpenseRequest, balance_sheets: list[BalanceSheet], db: Session, acting_user_id: UUID) -> Expense:
    try:
        db.execute(
            update(Expense)
            .where(Expense.id == expense_id)
            .values(
                description=expense.description,
                amount=expense.amount,
                paid_by_id=expense.paid_by_id,
                strategy=expense.strategy.value,
                amount_owned_per_participant=_to_jsonb_keys(expense.amount_owned_per_participant),
                updated_by_id=acting_user_id,
                updated_date=func.now(),
            )
        )
        await upsert_balance_sheets(balance_sheets, db)
        db.commit()
        return await get_expense_by_expense_id(expense_id, db)
    except:
        db.rollback()
        raise

async def delete_expense_and_balance_sheet(expense: Expense, balance_sheets: list[BalanceSheet], db: Session) -> None:
    try:
        db.delete(expense)
        await upsert_balance_sheets(balance_sheets, db)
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
    amount: float,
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
