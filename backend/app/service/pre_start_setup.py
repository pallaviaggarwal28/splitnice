import os
from sqlalchemy.orm import Session
from app.database.migration import run_migrations_to_head
from app.database.user_queries import create_admin_user
from app.model.user import AdminUserRequest

async def create_admin(session: Session):
    admin_user_request = AdminUserRequest(name=os.getenv("ADMIN_USERNAME"), email=os.getenv("ADMIN_EMAIL"), password=os.getenv("ADMIN_PASSWORD"))
    await create_admin_user(admin_user_request, session)

async def init_db(session: Session):
    """Initialize database with migrations and create default admin user."""
    # Run all pending migrations
    run_migrations_to_head()
    # Create admin user if it doesn't exist
    await create_admin(session)
