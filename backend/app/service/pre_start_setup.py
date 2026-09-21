from sqlalchemy.orm import Session
from app.config import settings
from app.database.user_queries import create_admin_user
from app.model.user import AdminUserRequest


async def seed_admin_user(session: Session) -> None:
    """Create the development superuser, if seeding is enabled.

    Never runs in production: Settings forces SEED_ADMIN off there, so a deployment
    cannot manufacture an account whose password lives in a container's environment.
    """
    if not settings.seed_admin:
        return

    await create_admin_user(
        AdminUserRequest(
            name=settings.admin_username,
            email=settings.admin_email,
            password=settings.admin_password,
        ),
        session,
    )
