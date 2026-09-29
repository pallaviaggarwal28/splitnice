"""
Group API models.

A group scopes which expenses are *shown* together; it does not scope balances. What
one person owes another is a single number across every group and one-off expense
between them, so settling up clears the debt rather than one group's share of it.
"""
from datetime import datetime
from enum import Enum
from pydantic import BaseModel, ConfigDict, Field
from pydantic.alias_generators import to_camel
from uuid import UUID

from app.model.expense import ParticipantSummary


class GROUP_ROLE(str, Enum):
    ADMIN = "admin"
    MEMBER = "member"


class CreateGroupRequest(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)
    name: str = Field(min_length=1, max_length=100)
    description: str | None = Field(default=None, max_length=500)
    # At least one other person: the creator is added implicitly as an admin, so a
    # group needs one more to be a shared context rather than a private list. Members
    # can be added later, but a group of one has nothing to split.
    member_ids: list[UUID] = Field(min_length=1)


class UpdateGroupRequest(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)
    name: str = Field(min_length=1, max_length=100)
    description: str | None = Field(default=None, max_length=500)


class GroupMemberSummary(BaseModel):
    model_config = ConfigDict(from_attributes=True, alias_generator=to_camel, populate_by_name=True)
    user: ParticipantSummary
    role: GROUP_ROLE
    joined_at: datetime


class GroupResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True, alias_generator=to_camel, populate_by_name=True)
    id: UUID
    name: str
    description: str | None = None
    created_by_id: UUID
    created_date: datetime
    archived_at: datetime | None = None
    members: list[GroupMemberSummary] = []
    # Convenience for the client: whether the caller may manage membership.
    is_admin: bool = False


class GroupSummary(BaseModel):
    """Lightweight shape for the group list, without the full member records."""
    model_config = ConfigDict(from_attributes=True, alias_generator=to_camel, populate_by_name=True)
    id: UUID
    name: str
    description: str | None = None
    member_count: int = 0
    archived_at: datetime | None = None
    created_date: datetime


class AddGroupMembersRequest(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)
    member_ids: list[UUID] = Field(min_length=1)
