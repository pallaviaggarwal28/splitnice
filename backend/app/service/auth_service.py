from fastapi import APIRouter, Depends, HTTPException, status
from app.model.user import RegisterUserRequest, Token, UserDetails
from app.database.user_queries import create_user, get_user_by_email
from app.service.auth import create_access_token, credentials_exception
from fastapi.security.oauth2 import OAuth2PasswordRequestForm
from app.deps import SessionDep
from app.util.password_util import verify_password

router = APIRouter()

@router.post("/signup", response_model=UserDetails)
async def sign_up(register_user_request: RegisterUserRequest, db: SessionDep):
    user_create_response = await create_user(register_user_request, db)
    return user_create_response

@router.post("/token")
async def login_for_access_token(db: SessionDep, user_credentials: OAuth2PasswordRequestForm = Depends()):
    user = await authenticate_user(user_credentials.username, user_credentials.password, db)
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect username or password"
        )
    access_token = await create_access_token(user.email)
    return Token(access_token=access_token)

async def authenticate_user(username: str, password: str, db: SessionDep):
    try:
        user = await get_user_by_email(username, db)
        verify_password(user.password, password)
        return user
    except:
        raise credentials_exception