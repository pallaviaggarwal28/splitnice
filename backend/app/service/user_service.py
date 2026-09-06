from fastapi import APIRouter, HTTPException
from app.model.user import UserDetails, ProfileDetails
from app.database.user_queries import get_users, get_user_by_id, get_user_by_email, delete_user_from_db, deactivate_user, reactivate_user, check_user_exists, get_user_by_email_including_inactive, get_user_profile_status, update_user_name_db
from app.deps import CurrentUser, SessionDep, SuperUser
from app.cache import get_participants_details
from app.service.expense.expense_calculation import get_pending_expenses
from app.service.expense.expense_calculation import BALANCE_THRESHOLD

router = APIRouter()

@router.get("/", response_model = list[UserDetails])
async def get_all_users(db: SessionDep, current_user: SuperUser):
    return await get_users(db)

@router.get("/by-id/{user_id}", response_model=UserDetails)
async def get_user_details_by_id(user_id: int, db: SessionDep, current_user: SuperUser):
    user_response = await get_user_by_id(user_id, db)
    if user_response == current_user:
        return user_response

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
    
    # Check pending expenses
    pending_amount = await get_pending_expenses(user_email, db)
    if abs(pending_amount) > BALANCE_THRESHOLD:
        raise HTTPException(
            status_code=400,
            detail=f"Cannot delete user with pending balance: {pending_amount}"
        )
    
    # Get user and delete (get_user_by_email raises 404 if not found)
    user = await get_user_by_email(user_email, db)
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
        name=user.name,
        email=user.email,
        created_date=user.created_date,
        is_active=user.is_active,
        deleted_at=user.deleted_at,
        status=status,
        days_remaining=days_remaining
    )

@router.get("/participants", response_model = list[UserDetails])
async def get_all_participants(db: SessionDep, current_user: CurrentUser):
    return await get_participants_details(current_user.email, db)

@router.post("/deactivate-profile")
async def deactivate_profile(db: SessionDep, current_user: CurrentUser):
    """Deactivate current user's profile with 30-day grace period."""
    # Check pending expenses
    pending_amount = await get_pending_expenses(current_user.email, db)
    if abs(pending_amount) > BALANCE_THRESHOLD:
        raise HTTPException(
            status_code=400,
            detail=f"Cannot deactivate profile with pending balance: {pending_amount}"
        )
    
    # Deactivate user
    await deactivate_user(current_user.email, db)
    
    return {"message": "Profile deactivated. You can recover within 30 days."}

@router.put("/update-user-name", response_model=UserDetails)
async def update_user_name(name: str, db: SessionDep, current_user: CurrentUser):
    """Update current user's name."""
    return await update_user_name_db(current_user.email, name, db)
