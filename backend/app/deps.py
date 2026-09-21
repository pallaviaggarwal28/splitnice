from typing import Annotated
from fastapi import Depends, HTTPException
from fastapi.security import OAuth2PasswordBearer
from sqlalchemy.orm import sessionmaker, Session
from app.database.db_config import User, engine
from app.database.user_queries import get_user_by_email_including_inactive
from app.service.auth import verify_access_token


oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/auth/token")
SessionLocal = sessionmaker(autocommit = False, autoflush = False, bind=engine)

def get_db():
    db = SessionLocal()
    try:    
        yield db
    finally:
        db.close()

SessionDep = Annotated[Session, Depends(get_db)]     
TokenDep = Annotated[str, Depends(oauth2_scheme)]

async def get_current_user(db: SessionDep, token: TokenDep) -> User:
    token_data = await verify_access_token(token)
    user = await get_user_by_email_including_inactive(token_data.sub, db)
    
    if not user.is_active:
        raise HTTPException(
            status_code=403,
            detail="Your account has been deactivated. Please contact support to recover your profile."
        )
    
    return user

CurrentUser = Annotated[User, Depends(get_current_user)]

async def get_current_superuser(current_user: CurrentUser) -> User:
    if not current_user.is_superuser:
        raise HTTPException(
            status_code=403, detail="The user doesn't have enough privileges"
        )
    return current_user

SuperUser = Annotated[User, Depends(get_current_superuser)]

    




