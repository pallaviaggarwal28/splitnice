from pydantic import BaseModel, ConfigDict
from pydantic.alias_generators import to_camel
from datetime import datetime
from enum import Enum
from typing import Optional

class AuditAction(str, Enum):
    """User action audit trail events."""
    SIGNUP = "signup"
    LOGIN = "login"
    PASSWORD_RESET = "password_reset"
    FORGOT_PASSWORD = "forgot_password"
    DEACTIVATE_PROFILE = "deactivate_profile"
    REACTIVATE_PROFILE = "reactivate_profile"
    PERMANENT_DELETE = "permanent_delete"
    RETIRED = "retired"
    UPDATE_NAME = "update_name"

class AuditLogResponse(BaseModel):
    """Response model for audit log entries."""
    model_config = ConfigDict(from_attributes=True, alias_generator=to_camel, populate_by_name=True)
    id: str
    user_id: str
    action: AuditAction
    details: Optional[dict] = None
    timestamp: datetime

class RecentActionHistory(BaseModel):
    """Formatted action history for profile page."""
    model_config = ConfigDict(from_attributes=True, alias_generator=to_camel, populate_by_name=True)
    user_id: str
    last_login: Optional[datetime] = None
    last_password_reset: Optional[datetime] = None
    last_deactivate: Optional[datetime] = None
    last_reactivate: Optional[datetime] = None
    recent_actions: list[AuditLogResponse] = []
