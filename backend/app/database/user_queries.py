from fastapi import HTTPException
from app.database.db_config import BalanceSheet, User
from app.model.user import AdminUserRequest, RegisterUserRequest, UserDetails
from app.util.password_util import hash_password
from sqlalchemy.orm import Session
from sqlalchemy import select, func

async def create_admin_user(admin_user: AdminUserRequest, db: Session):
    if not await check_user_exists(admin_user.email, db):
        hashed_user_password = hash_password(admin_user.password)
        create_admin_request = admin_user.model_copy(update={"password":hashed_user_password})
        db_item = User(**create_admin_request.model_dump())
        db.add(db_item)
        db.commit()
        db.refresh(db_item)
    return None

async def create_user(user: RegisterUserRequest, db: Session) -> User:
    if await check_user_exists(user.email, db):
        raise HTTPException(status_code=409, detail="User already exists")
    else:
        hashed_user_password = hash_password(user.password)
        create_user_request = user.model_copy(update={"password":hashed_user_password})
        db_item = User(**create_user_request.model_dump())
        db.add(db_item)
        db.commit()
        db.refresh(db_item)
        return db_item 

async def get_users(db: Session):
    db_items = db.scalars(select(User).order_by(User.created_date.desc())).all()
    if not db_items:
        raise HTTPException(status_code=404, detail="No users found")
    return db_items

async def get_user_by_id(user_id: int, db: Session):
    db_item = db.scalars(select(User).where(User.id == user_id)).one_or_none()
    if db_item is None:
        raise HTTPException(status_code=404, detail="User not found")
    return db_item

async def get_user_by_email(user_email: str, db: Session):
    db_item = db.scalars(select(User).where(User.email == user_email)).one_or_none()
    if db_item is None:
        return { "status_code":404, "detail": "User not found" }
    return db_item

async def delete_user_from_db(user_email: str, db: Session):
    user_entry = await get_user_by_email(user_email, db)
    db.delete(user_entry)
    db.commit()

async def check_user_exists(user_email: str, db: Session) -> bool:
    try:
        return (await get_user_by_email(user_email, db)) is not None
    except HTTPException:
        return False
    
async def get_all_participants_data(user_email: str, db: Session):
    participants_query = select(func.jsonb_object_keys(BalanceSheet.balance_amount_per_user)).where(BalanceSheet.user_email == user_email)
    participants = db.scalars(participants_query).all()
    participants.append(user_email)
    user_details_query = select(User).where(User.email.in_(participants))
    user_details = db.scalars(user_details_query).all()
    return user_details