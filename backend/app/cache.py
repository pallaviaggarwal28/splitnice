from uuid import UUID
from app.deps import SessionDep
from app.database.user_queries import get_all_participants_data

# Keyed by user id, not email: an email is a releasable credential that can be
# reassigned to a different person after an account is retired, which would hand the
# new owner the previous owner's cached participant list.
cached_participant_data_per_user = {}

async def clear_participant_data_cache():
    cached_participant_data_per_user.clear()

async def get_participants_details(user_id: UUID, db: SessionDep):
    if user_id not in cached_participant_data_per_user:
        cached_participant_data_per_user[user_id] = await get_all_participants_data(user_id, db)
    return cached_participant_data_per_user[user_id]

async def update_participant_detail_cache(user_id: UUID, db: SessionDep):
    participants_from_db = await get_all_participants_data(user_id, db)
    cached_participant_data_per_user[user_id] = participants_from_db
    return participants_from_db

async def refresh_participant_caches(user_ids, db: SessionDep) -> None:
    for user_id in {UUID(str(user_id)) for user_id in user_ids}:
        cached_participant_data_per_user[user_id] = await get_all_participants_data(user_id, db)

async def invalidate_participant_caches(user_ids) -> None:
    for user_id in {UUID(str(user_id)) for user_id in user_ids}:
        cached_participant_data_per_user.pop(user_id, None)
