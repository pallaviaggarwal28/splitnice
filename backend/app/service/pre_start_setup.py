import os
from sqlalchemy.orm import Session
from app.database.db_config import create_db
from app.database.user_queries import create_admin_user
from app.model.user import AdminUserRequest

async def create_admin(session: Session):
    admin_user_request = AdminUserRequest(name=os.getenv("ADMIN_USERNAME"), email=os.getenv("ADMIN_EMAIL"), password=os.getenv("ADMIN_PASSWORD"))
    await create_admin_user(admin_user_request, session)

async def init_db(session: Session):
    create_db() # If using Alembic, then comment this line as Tables should be created with Alembic migrations
    await create_admin(session)
