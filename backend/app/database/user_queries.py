from fastapi import HTTPException
from app.database.db_config import BalanceSheet, User
from app.model.user import AdminUserRequest, RegisterUserRequest, UserDetails, ProfileStatus
from app.util.password_util import hash_password
from sqlalchemy.orm import Session
from sqlalchemy import select, func, update
from datetime import datetime, timedelta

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
    db_items = db.scalars(select(User).where(User.is_active == True).order_by(User.created_date.desc())).all()
    if not db_items:
        raise HTTPException(status_code=404, detail="No users found")
    return db_items

async def get_user_by_id(user_id: int, db: Session):
    db_item = db.scalars(select(User).where(User.id == user_id).where(User.is_active == True)).one_or_none()
    if db_item is None:
        raise HTTPException(status_code=404, detail="User not found")
    return db_item

async def get_user_by_email(user_email: str, db: Session):
    db_item = db.scalars(select(User).where(User.email == user_email).where(User.is_active == True)).one_or_none()
    if db_item is None:
        raise HTTPException(status_code=404, detail="User not found")
    return db_item

async def get_user_by_email_including_inactive(user_email: str, db: Session):
    """Get user by email including deactivated users (for login/auth purposes)."""
    db_item = db.scalars(select(User).where(User.email == user_email)).one_or_none()
    if db_item is None:
        raise HTTPException(status_code=404, detail="User not found")
    return db_item

async def delete_user_from_db(user: User, db: Session):
    """Delete a user from database. Assumes user exists."""
    db.delete(user)
    db.commit()

async def check_user_exists(user_email: str, db: Session) -> bool:
    try:
        await get_user_by_email(user_email, db)
        return True
    except HTTPException:
        return False
    
async def get_all_participants_data(user_email: str, db: Session):
    participants_query = select(func.jsonb_object_keys(BalanceSheet.balance_amount_per_user)).where(BalanceSheet.user_email == user_email)
    participants = db.scalars(participants_query).all()
    participants.append(user_email)
    user_details_query = select(User).where(User.email.in_(participants)).where(User.is_active == True)
    user_details = db.scalars(user_details_query).all()
    return user_details

async def _update_user(user_email: str, updates: dict, db: Session) -> User:
    """Private helper to update user fields by email. Returns updated user."""
    result = db.execute(
        update(User)
        .where(User.email == user_email)
        .values(**updates)
        .returning(User)
    )
    db.commit()
    return result.scalars().one()

async def deactivate_user(user_email: str, db: Session):
    """Mark user as deactivated with grace period for recovery."""
    await get_user_by_email(user_email, db)
    await _update_user(user_email, {
        "is_active": False,
        "deleted_at": datetime.now()
    }, db)

async def reactivate_user(user_email: str, db: Session):
    """Recover deactivated user account (within grace period)."""
    user = await get_user_by_email_including_inactive(user_email, db)
    
    if user.is_active:
        raise HTTPException(status_code=400, detail="User account is already active")
    
    await _update_user(user_email, {
        "is_active": True,
        "deleted_at": None
    }, db)

async def update_user_password(user_email: str, hashed_password: str, db: Session):
    """Update password for active users (forgot password flow)."""
    await get_user_by_email(user_email, db)
    await _update_user(user_email, {
        "password": hashed_password
    }, db)

async def update_password_and_reactivate(user_email: str, hashed_password: str, db: Session):
    """Update password and reactivate user profile."""
    user = await get_user_by_email_including_inactive(user_email, db)
    
    if user.is_active:
        raise HTTPException(status_code=400, detail="User account is already active")
    
    await _update_user(user_email, {
        "password": hashed_password,
        "is_active": True,
        "deleted_at": None
    }, db)

async def update_user_name_db(user_email: str, name: str, db: Session) -> User:
    """Update user name (only for active users). Returns updated user."""
    await get_user_by_email(user_email, db)
    
    if not name or not name.strip():
        raise HTTPException(status_code=400, detail="Name cannot be empty")
    
    return await _update_user(user_email, {
        "name": name.strip()
    }, db)

async def reset_user_password(user_email: str, hashed_password: str, db: Session) -> User:
    """Reset password for active user. Assumes email exists and user is active. Returns updated user."""
    return await _update_user(user_email, {
        "password": hashed_password
    }, db)

def get_user_profile_status(user: User) -> tuple[ProfileStatus, int | None]:
    """
    Compute account status based on is_active and deleted_at.
    Returns: (status, days_remaining)
    - status: ProfileStatus enum value
    - days_remaining: Only populated if status is DEACTIVATED_RECOVERABLE
    """
    GRACE_PERIOD_DAYS = 30
    
    if user.is_active:
        return ProfileStatus.ACTIVE, None
    
    if not user.deleted_at:
        raise HTTPException(
            status_code=500, 
            detail="Invalid account state: deactivated but no deletion date"
        )
    
    deletion_deadline = user.deleted_at + timedelta(days=GRACE_PERIOD_DAYS)
    days_remaining = (deletion_deadline - datetime.now()).days
    
    if days_remaining > 0:
        return ProfileStatus.DEACTIVATED_RECOVERABLE, days_remaining
    else:
        return ProfileStatus.DEACTIVATED_EXPIRED, None
