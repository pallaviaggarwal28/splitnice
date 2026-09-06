from uuid import UUID
from pydantic import BaseModel, ConfigDict, EmailStr
from pydantic.alias_generators import to_camel

class RegisterUserRequest(BaseModel):
    name: str
    email: EmailStr
    password: str

class AdminUserRequest(RegisterUserRequest):
    is_superuser: bool = True    

class UserDetails(BaseModel):
    model_config = ConfigDict(from_attributes=True, alias_generator=to_camel, validate_by_name=True, validate_by_alias=False)
    name: str
    email: str

class TokenPayload(BaseModel):
    sub: str | None = None

class Token(BaseModel):
    access_token: str
    token_type: str = "bearer"        