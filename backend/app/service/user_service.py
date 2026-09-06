from fastapi import APIRouter, HTTPException
from app.model.user import UserDetails
from app.database.user_queries import get_users, get_user_by_id, get_user_by_email, delete_user_from_db
from app.deps import CurrentUser, SessionDep, SuperUser
from app.cache import get_participants_details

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
    if current_user.email == user_email and current_user.is_superuser:
        raise HTTPException(
            status_code=403, detail="Super users are not allowed to delete themselves"
        )
    if current_user.email != user_email and not current_user.is_superuser:
        raise HTTPException(
            status_code=403, detail="You do not have privileges to delete a user."
        )
    await delete_user_from_db(user_email, db)

@router.get("/profile", response_model=UserDetails)
async def load_profile(current_user: CurrentUser):
    return current_user

@router.get("/participants", response_model = list[UserDetails])
async def get_all_participants(db: SessionDep, current_user: CurrentUser):
    return await get_participants_details(current_user.email, db)
