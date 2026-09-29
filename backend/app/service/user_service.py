from fastapi import APIRouter, HTTPException, Query
from app.model.user import UserDetails, ProfileDetails, UserName
from app.model.audit import AuditAction
from app.database.user_queries import get_users, get_user_by_id, get_user_by_email, delete_user_from_db, deactivate_user, reactivate_user, check_user_exists, get_user_by_email_including_inactive, get_user_profile_status, update_user_name_db
from app.database.audit_queries import log_user_action, get_recent_action_summary
from app.model.audit import RecentActionHistory
from app.deps import CurrentUser, SessionDep, SuperUser
from app.cache import get_participants_details
from app.service.expense.expense_calculation import format_outstanding, get_outstanding_balance
from app.config import settings
from uuid import UUID

router = APIRouter()

@router.get("/", response_model = list[UserDetails])
async def get_all_users(db: SessionDep, current_user: SuperUser):
    return await get_users(db)

@router.get("/by-id/{user_id}", response_model=UserDetails)
async def get_user_details_by_id(user_id: UUID, db: SessionDep, current_user: CurrentUser):
    return await get_user_by_id(user_id, db)

@router.get("/by-email/{user_email}", response_model=UserDetails)
async def get_user_details_by_email(user_email: str, db: SessionDep, current_user: CurrentUser):
    user_response = await get_user_by_email(user_email, db)
    return user_response

@router.delete("/by-email/{user_email}")
async def delete_user_by_email(user_email: str, db: SessionDep, current_user: SuperUser):
    if current_user.email == user_email:
        raise HTTPException(
            status_code=403, detail="Super users are not allowed to delete themselves"
        )
    
    # Get user first, so the balance check can be done by id (404 if not found)
    user = await get_user_by_email(user_email, db)

    # Check pending expenses
    # Exact Decimal arithmetic, so an empty dict means settled in every currency.
    outstanding = await get_outstanding_balance(user.id, db)
    if outstanding:
        raise HTTPException(
            status_code=400,
            detail=f"Cannot delete user with pending balance: {format_outstanding(outstanding)}"
        )

    await delete_user_from_db(user, db)

@router.get("/profile", response_model=UserDetails)
async def load_profile(current_user: CurrentUser):
    return current_user

@router.get("/profile-details", response_model=ProfileDetails)
async def load_profile_details(db: SessionDep, current_user: CurrentUser):
    """Get detailed profile information including account status."""
    # Fetch full user object including inactive users to get all fields
    user = await get_user_by_email_including_inactive(current_user.email, db)
    
    # Compute status and days remaining
    status, days_remaining = get_user_profile_status(user)
    
    # Create ProfileDetails response
    return ProfileDetails(
        id=user.id,
        name=user.name,
        email=user.email,
        created_date=user.created_date,
        is_active=user.is_active,
        deleted_at=user.deleted_at,
        status=status,
        days_remaining=days_remaining,
        grace_period_days=settings.grace_period_days
    )

@router.get("/participants", response_model = list[UserDetails])
async def get_all_participants(db: SessionDep, current_user: CurrentUser):
    return await get_participants_details(current_user.id, db)

@router.post("/deactivate-profile")
async def deactivate_profile(db: SessionDep, current_user: CurrentUser):
    """Deactivate current user's profile with 30-day grace period."""
    # Check pending expenses
    outstanding = await get_outstanding_balance(current_user.id, db)
    if outstanding:
        # Structured so the client can tell this apart from any other 400 and offer a
        # way to settle up, rather than parsing the sentence back out of the message.
        raise HTTPException(
            status_code=400,
            detail={
                "code": "PENDING_BALANCE",
                "message": f"You have an outstanding balance of {format_outstanding(outstanding)}. "
                           "Settle all balances before deactivating your profile.",
            }
        )
    
    # Deactivate user
    await deactivate_user(current_user.email, db)
    
    # Log deactivate profile action
    await log_user_action(db, current_user.id, AuditAction.DEACTIVATE_PROFILE)
    
    return {"message": "Profile deactivated. You can recover within 30 days."}

@router.put("/update-user-name", response_model=UserDetails)
async def update_user_name(name: UserName, db: SessionDep, current_user: CurrentUser):
    """Update current user's name."""
    result = await update_user_name_db(current_user.email, name, db)
    
    # Log update name action
    await log_user_action(db, current_user.id, AuditAction.UPDATE_NAME, details={"new_name": name})
    
    return result

@router.get("/recent-action-history", response_model=RecentActionHistory)
async def get_recent_action_history(
    db: SessionDep,
    current_user: CurrentUser,
    limit: int = Query(default=5, ge=1, le=50),
):
    """Recent account activity for the current user's profile page."""
    return await get_recent_action_summary(db, current_user.id, limit=limit)
