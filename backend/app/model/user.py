from uuid import UUID
from pydantic import BaseModel, ConfigDict, EmailStr, StringConstraints
from pydantic.alias_generators import to_camel
from datetime import datetime
from enum import Enum
from typing import Annotated
from pydantic.functional_validators import AfterValidator

# Names are letters, spaces, apostrophes and hyphens - never digits or symbols.
# `[^\W\d_]` is "a word character that is neither a digit nor an underscore", i.e. any
# Unicode letter. Spelling it this way rather than `[a-zA-Z]` keeps Åsa, Öberg and José
# valid, and unlike `\p{L}` it is understood by both regex engines Pydantic can use.
NAME_PATTERN = r"^[^\W\d_](?:[^\W\d_]|[ '\-])*$"

# The client validates names too, but that is a convenience for the user rather than a
# control: the API is reachable directly, so the rule has to be enforced here as well.
UserName = Annotated[
    str,
    StringConstraints(strip_whitespace=True, min_length=2, max_length=100, pattern=NAME_PATTERN),
]

PASSWORD_MIN_LENGTH = 6
# Argon2 has no input length limit of its own, so without a ceiling a single request
# could hand the hasher an arbitrarily large string and tie up a worker. Comfortably
# above any real passphrase.
PASSWORD_MAX_LENGTH = 128
# Kept identical to the set the signup form accepts, so a password the client allows is
# never rejected by the API (and vice versa).
PASSWORD_SPECIAL_CHARACTERS = "!@#$%^&*()_+-=[]{};':\"\\|,.<>/?"


def _validate_password(password: str) -> str:
    """Enforce the password rules shown to the user on the signup and reset forms."""
    if len(password) < PASSWORD_MIN_LENGTH:
        raise ValueError(f"Password must be at least {PASSWORD_MIN_LENGTH} characters")
    if len(password) > PASSWORD_MAX_LENGTH:
        raise ValueError(f"Password must not exceed {PASSWORD_MAX_LENGTH} characters")
    # Deliberately not str.isdigit(), which also accepts non-ASCII digits such as "٣"
    # and would then disagree with the client's /[0-9]/ check.
    if not any(character in "0123456789" for character in password):
        raise ValueError("Password must contain at least one number")
    if not any(character in PASSWORD_SPECIAL_CHARACTERS for character in password):
        raise ValueError("Password must contain at least one special character")
    return password


# Only for passwords being *set*. A password being verified is checked against the
# stored hash and must stay an unconstrained str, or users who registered before these
# rules existed would be locked out of their own accounts.
Password = Annotated[str, AfterValidator(_validate_password)]

class ProfileStatus(str, Enum):
    """Account status enum."""
    ACTIVE = "active"
    DEACTIVATED_RECOVERABLE = "deactivated_recoverable"
    DEACTIVATED_EXPIRED = "deactivated_expired"
    RETIRED = "retired"

class RegisterUserRequest(BaseModel):
    name: UserName
    email: EmailStr
    password: Password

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
    new_password: Password

class ResetPasswordRequest(BaseModel):
      """Request to reset password by taking both old and new passwords."""
      model_config = ConfigDict(from_attributes=True, alias_generator=to_camel, populate_by_name=True)
      email: EmailStr
      old_password: str
      new_password: Password
        