from typing import Any
from pydantic import ValidationError
from datetime import datetime, timedelta, timezone
from fastapi import HTTPException, status
from fastapi.security import OAuth2PasswordBearer
from app.model.user import TokenPayload
from app.config import settings
import jwt

oauth2_scheme = OAuth2PasswordBearer(tokenUrl="api/auth/token")

credentials_exception = HTTPException(
    status_code=status.HTTP_401_UNAUTHORIZED,
    detail="Could not validate credentials",
    headers={"WWW-Authenticate": "Bearer"},
)

async def create_access_token(subject: str | Any):
    # UTC rather than local time: `exp` is an epoch integer, and PyJWT reads a naive
    # datetime as though it were already UTC. Local time would therefore be wrong by
    # the server's offset, and wrong by a further hour either side of a DST change.
    expire = datetime.now(timezone.utc) + timedelta(minutes=settings.access_token_expire_minutes)
    to_encode = {"exp": expire, "sub": str(subject)}
    encoded_jwt = jwt.encode(to_encode, settings.jwt_access_secret_key, settings.encryption_algorithm)
    return encoded_jwt


async def verify_access_token(token: str):
    try:
        payload = jwt.decode(token, settings.jwt_access_secret_key, [settings.encryption_algorithm])
        token_data = TokenPayload(**payload)
        if token_data is None:
            raise credentials_exception
    except (jwt.InvalidTokenError, jwt.ExpiredSignatureError, ValidationError):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Could not validate credentials")
    except jwt.PyJWTError:
        raise credentials_exception
    return token_data
