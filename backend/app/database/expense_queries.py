from uuid import UUID
from fastapi import HTTPException
from app.database.db_config import BalanceSheet, Expense
from app.model.expense import CreateExpenseRequest, ExpenseResponse, UpdateExpenseRequest
from sqlalchemy.orm import Session
from sqlalchemy import and_, func, or_, update
from sqlalchemy import select, cast, JSON
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session, load_only

from app.model.user import UserDetails


async def to_create_expense_db_object(expense: CreateExpenseRequest, current_user: UserDetails, created_by: str) -> Expense:
    return Expense(
        description=expense.description,
        amount=expense.amount,
        paid_by=expense.paid_by,
        strategy=expense.strategy.value,
        amount_owned_per_participant=expense.amount_owned_per_participant,
        created_by=created_by,
        updated_by=current_user.email
    )

async def to_update_expense_db_object(expense: UpdateExpenseRequest, updated_by: str) -> Expense:
    return Expense(
        id=expense.id,
        description=expense.description,
        amount=expense.amount,
        paid_by=expense.paid_by,
        strategy=expense.strategy,
        amount_owned_per_participant=expense.amount_owned_per_participant,
        created_by=expense.created_by,
        updated_by=updated_by,
        created_date=expense.created_date
    )

async def upsert_balance_sheets(balance_sheets: list[BalanceSheet], db: Session):
    for balance_sheet in balance_sheets:
        insert_stmt = insert(BalanceSheet).values(
            user_email=balance_sheet.user_email,
            balance_amount_per_user=balance_sheet.balance_amount_per_user,
            created_by=balance_sheet.created_by,
            updated_by=balance_sheet.updated_by,
        )
        upsert_stmt = insert_stmt.on_conflict_do_update(
            index_elements=[BalanceSheet.user_email],
            set_=dict(
                balance_amount_per_user=insert_stmt.excluded.balance_amount_per_user,
                updated_by=insert_stmt.excluded.updated_by,
                updated_date=func.now()
            ),
        )
        db.execute(upsert_stmt)


async def create_expense(expense: CreateExpenseRequest, balance_sheets: list[BalanceSheet], db: Session, current_user: UserDetails) -> Expense:
    try:
        db_expense_item = await to_create_expense_db_object(expense=expense, current_user=current_user, created_by=current_user.email)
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


async def get_expenses_paid_by_user(user_email: str, db: Session):
    db_items = db.scalars(select(Expense).where(
        Expense.paid_by == user_email).order_by(Expense.updated_date.desc())).all()
    if not db_items:
        raise HTTPException(
            status_code=404, detail=f"No expense recorded for this user {user_email}")
    return db_items


async def get_all_expenses_for_user(user_email: str, db: Session):
    db_items = db.scalars(select(Expense)
        .where(or_(Expense.paid_by == user_email, and_(Expense.amount_owned_per_participant[user_email] != None, Expense.paid_by != user_email)))
        .order_by(Expense.updated_date.desc())).all()
    if not db_items:
        raise HTTPException(
            status_code=404, detail=f"No expense recorded for this user {user_email}")
    return db_items


async def get_latest_expenses_for_user(user_email: str, db: Session):
    db_items = db.scalars(select(Expense)
        .where(or_(Expense.paid_by == user_email, and_(Expense.amount_owned_per_participant[user_email] != None, Expense.paid_by != user_email)))
        .order_by(Expense.updated_date.desc())
        .limit(5)).all()
    if not db_items:
        raise HTTPException(
                status_code=404, detail=f"No expense recorded for this user {user_email}")
    return db_items


async def get_balance_details_by_email(user_email: str, db: Session):
    db_item = db.scalars(select(BalanceSheet).where(
        BalanceSheet.user_email == user_email)).first()
    return db_item

async def get_balance_sheets_by_emails(emails: list[str], db: Session) -> dict[str, BalanceSheet]:
    if not emails:
        return {}
    rows = db.scalars(select(BalanceSheet).where(BalanceSheet.user_email.in_(emails))).all()
    return {row.user_email: row for row in rows}


async def get_expense_by_expense_id(expense_id: UUID, db: Session) -> Expense:
    db_item = db.scalars(select(Expense).where(
        Expense.id == expense_id)).one_or_none()
    if db_item is None:
        raise HTTPException(
            status_code=404, detail=f"Expense not found for id : {expense_id}")
    return db_item


async def update_expense_and_balance_sheet(expense_id: UUID, expense: UpdateExpenseRequest, balance_sheets: list[BalanceSheet], db: Session, current_user: UserDetails) -> Expense:
    try:
        db.execute(
            update(Expense)
            .where(Expense.id == expense_id)
            .values(
                description=expense.description,
                amount=expense.amount,
                paid_by=expense.paid_by,
                strategy=expense.strategy.value,
                amount_owned_per_participant=expense.amount_owned_per_participant,
                updated_by=current_user.email,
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


async def get_participant_details_per_user(user_email: str, db: Session):
    db_statement = select(BalanceSheet).options(load_only(BalanceSheet.user_email,BalanceSheet.balance_amount_per_user)).where(BalanceSheet.user_email == user_email)
    db_items = db.scalars(db_statement).all()
    return db_items
