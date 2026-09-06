from app.deps import SessionDep
from app.database.user_queries import get_all_participants_data
from app.deps import SessionDep

cached_participant_data_per_user = {}

async def clear_participant_data_cache():
    cached_participant_data_per_user.clear()

async def get_participants_details(user_email: str, db: SessionDep):
    participants_from_db = []
    if not cached_participant_data_per_user or user_email not in cached_participant_data_per_user.keys():
        participants_from_db = await get_all_participants_data(user_email, db)
        cached_participant_data_per_user[user_email] = participants_from_db
    return cached_participant_data_per_user[user_email]

async def update_participant_detail_cache(user_email: str, db: SessionDep):
    participants_from_db = await get_all_participants_data(user_email, db)
    cached_participant_data_per_user[user_email] = participants_from_db    

async def refresh_participant_caches(user_emails, db: SessionDep) -> None:
    for user_email in set(user_emails):
        cached_participant_data_per_user[user_email] = await get_all_participants_data(user_email, db)

async def invalidate_participant_caches(user_emails) -> None:
    for user_email in set(user_emails):
        cached_participant_data_per_user.pop(user_email, None)                  



