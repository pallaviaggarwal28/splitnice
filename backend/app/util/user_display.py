"""
Resolving user ids into display information for API responses.

Every payload that references a user by id also carries that user's name, rather than
leaving the client to look it up. The participants list a client could build a lookup
from is derived from *current* balances, and settled pairs are pruned from it - so a
counterparty who has settled up would have no entry, while the expense history still
references them forever.

A retired account resolves to a neutral placeholder with no email, because the address
has been released and may now belong to a different person.
"""
from uuid import UUID

from app.config import RETIRED_USER_NAME
from app.database.db_config import User
from app.database.user_queries import get_users_by_ids
from app.deps import SessionDep
from app.model.expense import ParticipantSummary


def to_participant_summary(user: User) -> ParticipantSummary:
    is_retired = user.retired_at is not None
    return ParticipantSummary(
        id=user.id,
        name=RETIRED_USER_NAME if is_retired else user.name,
        email=None if is_retired else user.email,
        is_retired=is_retired,
    )


async def resolve_participants(user_ids, db: SessionDep) -> list[ParticipantSummary]:
    """Build display summaries for the given user ids, skipping ids that no longer exist."""
    users_by_id = await get_users_by_ids([UUID(str(user_id)) for user_id in user_ids], db)
    return [to_participant_summary(user) for user in users_by_id.values()]
