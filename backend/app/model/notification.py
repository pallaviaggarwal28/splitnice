from datetime import datetime
from decimal import Decimal
from enum import Enum

from pydantic import BaseModel, ConfigDict, Field
from pydantic.alias_generators import to_camel
from uuid import UUID

from app.model.expense import ParticipantSummary
from app.model.currency import CURRENCY


MAX_READ_NOTIFICATIONS = 5

class NOTIFICATION_KIND(str, Enum):
    EXPENSE_CREATED = "EXPENSE_CREATED"
    EXPENSE_UPDATED = "EXPENSE_UPDATED"
    EXPENSE_DELETED = "EXPENSE_DELETED"
    SETTLED_UP = "SETTLED_UP"
    GROUP_MEMBER_ADDED = "GROUP_MEMBER_ADDED"
    GROUP_MEMBER_REMOVED = "GROUP_MEMBER_REMOVED"
    GROUP_ARCHIVED = "GROUP_ARCHIVED"

class NotificationResponse(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)
    id: UUID
    kind: NOTIFICATION_KIND
    actor: ParticipantSummary            # from app.model.expense
    expense_id: UUID | None = None
    group_id: UUID | None = None
    subject: str | None = None
    amount: Decimal | None = None
    currency: CURRENCY | None = None
    is_read: bool
    created_date: datetime

class NotificationListResponse(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)
    user_notifications: list[NotificationResponse]
    unread_count: int

class MarkNotificationsReadRequest(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)
    ids: list[UUID | str] = Field(max_length=500)    