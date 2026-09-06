from typing import Any
from pydantic import ValidationError
from datetime import datetime, timedelta
from fastapi import HTTPException, status
from fastapi.security import OAuth2PasswordBearer
from app.model.user import TokenPayload
import jwt
import os

access_token_expire_in_minutes=os.getenv("ACCESS_TOKEN_EXPIRE_MINUTES")
secret_key = os.getenv("JWT_ACCESS_SECRET_KEY")
algorithm = os.getenv("ENCRYPTION_ALGORITHM")

oauth2_scheme = OAuth2PasswordBearer(tokenUrl="api/auth/token")

def credentials_exception():
    HTTPException(
    status_code=status.HTTP_401_UNAUTHORIZED,
    detail="Could not validate credentials",
    headers={"WWW-Authenticate": "Bearer"},
)

async def create_access_token(subject: str | Any):
    expire = datetime.now() + timedelta(minutes=float(access_token_expire_in_minutes))
    to_encode = {"exp": expire, "sub": str(subject)}
    encoded_jwt = jwt.encode(to_encode, secret_key, algorithm)
    return encoded_jwt


async def verify_access_token(token: str):
    try:
        payload = jwt.decode(token, secret_key, [algorithm])
        token_data = TokenPayload(**payload)
        if token_data is None:
            raise credentials_exception
    except (jwt.InvalidTokenError, jwt.ExpiredSignatureError, ValidationError):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Could not validate credentials")
    except jwt.PyJWTError:
        raise credentials_exception
    return token_data
