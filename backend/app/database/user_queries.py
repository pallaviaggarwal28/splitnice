from fastapi import HTTPException
from app.database.db_config import AuditLog, BalanceSheet, Notification, User
from app.model.user import AdminUserRequest, RegisterUserRequest, UserDetails, ProfileStatus
from app.model.audit import AuditAction
from app.util.password_util import hash_password
from app import config
from sqlalchemy.orm import Session
from sqlalchemy import select, func, update, delete, text
from datetime import datetime, timedelta
from math import ceil
import logging
import uuid

logger = logging.getLogger(__name__)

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
    """
    Create a new user.

    Signing up on an email that already has an account is rejected, unless that account's
    grace period has already elapsed. In that case the old account is retired first, which
    releases the email, and the signup then proceeds as an ordinary insert: a brand new row
    with a new id, no expenses, no balances and an empty audit trail.

    This is deliberately the same primitive the nightly cleanup job uses, so the outcome
    never depends on whether the job happened to have run yet.
    """
    existing_user = None
    try:
        existing_user = await get_user_by_email_including_inactive(user.email, db)
    except HTTPException:
        # No account on this email, proceed with a regular signup.
        pass

    if existing_user is not None:
        status, _ = get_user_profile_status(existing_user)
        if status != ProfileStatus.DEACTIVATED_EXPIRED:
            raise HTTPException(status_code=409, detail="User already exists")
        await retire_user(existing_user, db, reason="reclaimed_at_signup")

    hashed_user_password = hash_password(user.password)
    create_user_request = user.model_copy(update={"password":hashed_user_password})
    db_item = User(**create_user_request.model_dump())
    db.add(db_item)
    db.commit()
    db.refresh(db_item)
    return db_item


async def retire_user(user: User, db: Session, *, reason: str) -> bool:
    """
    Permanently retire an account whose grace period has elapsed.

    The row is kept but de-identified (a "tombstone"), rather than deleted, because a shared
    expense is not solely this user's data: the other participants have a legitimate interest
    in their own ledger, and their history must stay readable and referentially intact. What
    is erased is the *person*:

      - name/email/password are scrubbed, which releases the real email for reuse
      - the audit trail (login times and similar) is deleted
      - their own balance sheet is dropped, and their key is stripped from everyone else's

    Expense rows are intentionally left alone; they now reference a tombstone and render as
    "Deleted user" for the remaining participants.

    Idempotent, atomic, and a no-op for superusers. Returns True if it retired the account.
    """
    if user.retired_at is not None:
        return False
    if user.is_superuser:
        logger.warning("Refusing to retire superuser %s", user.id)
        return False

    user_id = user.id
    key = str(user_id)

    try:
        # Erase the personal audit trail, then record the erasure itself. The marker is
        # attached to the tombstone id and holds no personal data, so it is safe to keep
        # as proof that the account was properly retired.
        db.execute(delete(AuditLog).where(AuditLog.user_id == user_id))
        db.execute(delete(Notification).where(Notification.recipient_id == user_id))
        db.add(AuditLog(
            user_id=user_id,
            action=AuditAction.RETIRED.value,
            details={"reason": reason},
            timestamp=datetime.now(),
        ))

        # Their own balances are guaranteed settled (deactivation refuses a pending balance).
        db.execute(delete(BalanceSheet).where(BalanceSheet.user_id == user_id))

        # Drop the now-meaningless zero entry from every counterparty's balance sheet, so a
        # retired account stops showing up in anybody's participant list.
        db.execute(
            text(
                "UPDATE balance_sheet "
                "SET balance_amount_per_user = balance_amount_per_user - :key "
                "WHERE jsonb_exists(balance_amount_per_user, :key)"
            ),
            {"key": key},
        )

        db.execute(
            update(User)
            .where(User.id == user_id)
            .values(
                name=config.RETIRED_USER_NAME,
                email=f"deleted+{key}@{config.RETIRED_EMAIL_DOMAIN}",
                password=config.RETIRED_PASSWORD_SENTINEL,
                is_superuser=False,
                is_active=False,
                retired_at=datetime.now(),
            )
        )

        db.commit()
    except Exception:
        db.rollback()
        logger.exception("Failed to retire user %s", user_id)
        raise

    logger.info("Retired user %s (reason=%s)", user_id, reason)
    return True

async def get_users(db: Session):
    db_items = db.scalars(select(User).where(User.is_active == True).order_by(User.created_date.desc())).all()
    if not db_items:
        raise HTTPException(status_code=404, detail="No users found")
    return db_items

async def get_user_by_id(user_id: uuid.UUID, db: Session):
    db_item = db.scalars(select(User).where(User.id == user_id).where(User.is_active == True)).one_or_none()
    if db_item is None:
        raise HTTPException(status_code=404, detail="User not found")
    return db_item

async def get_users_by_ids(user_ids, db: Session) -> dict[uuid.UUID, User]:
    """
    Look up users by id, *including* deactivated and retired ones.

    Used to resolve display names for expense history. Expenses reference their
    participants forever, while the participants list is derived from current
    balances and settled pairs get pruned, so an id in an old expense may belong to
    someone who is no longer an active counterparty. Filtering them out here would
    leave the id unresolvable in the UI.
    """
    unique_ids = {user_id for user_id in user_ids if user_id is not None}
    if not unique_ids:
        return {}
    rows = db.scalars(select(User).where(User.id.in_(unique_ids))).all()
    return {row.id: row for row in rows}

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

async def check_user_id_exists(user_id: uuid.UUID, db: Session) -> bool:
    """Whether an *active* user with this id exists. Used when validating expense payloads."""
    return db.scalar(
        select(func.count()).select_from(User)
        .where(User.id == user_id)
        .where(User.is_active == True)
    ) > 0

async def get_all_participants_data(user_id: uuid.UUID, db: Session):
    """Every user this user shares a balance with, plus the user themselves."""
    participants_query = select(func.jsonb_object_keys(BalanceSheet.balance_amount_per_user)).where(BalanceSheet.user_id == user_id)
    participant_ids = [uuid.UUID(key) for key in db.scalars(participants_query).all()]
    participant_ids.append(user_id)
    user_details_query = select(User).where(User.id.in_(participant_ids)).where(User.is_active == True)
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

async def deactivate_user(user_email: str, db: Session) -> User:
    """Mark user as deactivated with grace period for recovery. Returns updated user."""
    await get_user_by_email(user_email, db)
    return await _update_user(user_email, {
        "is_active": False,
        "deleted_at": datetime.now()
    }, db)

def _assert_recoverable(user: User) -> None:
    """
    Guard for the reactivate / forgot-password flows.

    Reactivation must agree with login on what each profile status means, otherwise an
    account whose grace period has lapsed could be revived through the password-reset
    path even though login already reports it as gone.
    """
    profile_status, _ = get_user_profile_status(user)

    if profile_status == ProfileStatus.ACTIVE:
        raise HTTPException(status_code=400, detail="User account is already active")
    if profile_status == ProfileStatus.DEACTIVATED_EXPIRED:
        raise HTTPException(
            status_code=410,
            detail="Account has been permanently deleted. Please sign up again."
        )
    if profile_status == ProfileStatus.RETIRED:
        raise HTTPException(status_code=404, detail="User not found")


async def reactivate_user(user_email: str, db: Session) -> User:
    """Recover deactivated user account (within grace period). Returns updated user."""
    user = await get_user_by_email_including_inactive(user_email, db)
    _assert_recoverable(user)

    return await _update_user(user_email, {
        "is_active": True,
        "deleted_at": None
    }, db)

async def update_user_password(user_email: str, hashed_password: str, db: Session) -> User:
    """Update password for active users (forgot password flow). Returns updated user."""
    await get_user_by_email(user_email, db)
    return await _update_user(user_email, {
        "password": hashed_password
    }, db)

async def update_password_and_reactivate(user_email: str, hashed_password: str, db: Session) -> User:
    """Update password and reactivate user profile. Returns updated user."""
    user = await get_user_by_email_including_inactive(user_email, db)
    _assert_recoverable(user)

    return await _update_user(user_email, {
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
    Compute account status from is_active / deleted_at / retired_at.
    Returns: (status, days_remaining)
    - days_remaining is populated only for DEACTIVATED_RECOVERABLE
    - DEACTIVATED_EXPIRED is the transient window between the grace period lapsing and
      retirement actually running; it is what tells signup to reclaim the email
    - RETIRED is terminal: the row is a de-identified tombstone
    """
    if user.retired_at is not None:
        return ProfileStatus.RETIRED, None

    if user.is_active:
        return ProfileStatus.ACTIVE, None
    
    if not user.deleted_at:
        raise HTTPException(
            status_code=500, 
            detail="Invalid account state: deactivated but no deletion date"
        )
    
    deletion_deadline = user.deleted_at + timedelta(days=config.settings.grace_period_days)
    remaining = deletion_deadline - datetime.now()

    if remaining <= timedelta(0):
        return ProfileStatus.DEACTIVATED_EXPIRED, None

    # Rounded up: timedelta.days truncates, so a few hours left would report as 0.
    days_remaining = ceil(remaining.total_seconds() / 86400)
    return ProfileStatus.DEACTIVATED_RECOVERABLE, days_remaining


async def get_retirement_candidates(db: Session) -> list[User]:
    """Accounts whose grace period has elapsed and that have not been retired yet."""
    cutoff = datetime.now() - timedelta(days=config.settings.grace_period_days)
    return list(db.scalars(
        select(User)
        .where(User.is_active == False)
        .where(User.retired_at.is_(None))
        .where(User.is_superuser == False)
        .where(User.deleted_at.is_not(None))
        .where(User.deleted_at <= cutoff)
        .order_by(User.deleted_at)
    ).all())
