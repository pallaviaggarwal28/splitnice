from uuid import UUID
from pydantic import BaseModel, ConfigDict, EmailStr
from pydantic.alias_generators import to_camel
from datetime import datetime
from enum import Enum

class ProfileStatus(str, Enum):
    """Account status enum."""
    ACTIVE = "active"
    DEACTIVATED_RECOVERABLE = "deactivated_recoverable"
    DEACTIVATED_EXPIRED = "deactivated_expired"
    RETIRED = "retired"

class RegisterUserRequest(BaseModel):
    name: str
    email: EmailStr
    password: str

class AdminUserRequest(RegisterUserRequest):
    is_superuser: bool = True    

class UserDetails(BaseModel):
    model_config = ConfigDict(from_attributes=True, alias_generator=to_camel, populate_by_name=True)
    id: UUID
    name: str
    email: str

class ProfileDetails(BaseModel):
    """Detailed user profile information including account status."""
    model_config = ConfigDict(from_attributes=True, alias_generator=to_camel, populate_by_name=True)
    id: UUID
    name: str
    email: str
    created_date: datetime
    is_active: bool
    deleted_at: datetime | None = None
    status: ProfileStatus
    days_remaining: int | None = None  # Only for deactivated_recoverable
    grace_period_days: int

class TokenPayload(BaseModel):
    sub: str | None = None

class Token(BaseModel):
    access_token: str
    token_type: str = "bearer"

class SetNewPasswordRequest(BaseModel):
    """Request to update password in case of forgot password or profile reactivation."""
    model_config = ConfigDict(from_attributes=True, alias_generator=to_camel, populate_by_name=True)
    email: EmailStr
    new_password: str

class ResetPasswordRequest(BaseModel):
      """Request to reset password by taking both old and new passwords."""
      model_config = ConfigDict(from_attributes=True, alias_generator=to_camel, populate_by_name=True)
      email: EmailStr
      old_password: str
      new_password: str
        