from datetime import datetime
from sqlalchemy import Boolean, create_engine, String, Float, ForeignKey, DateTime, UUID, Index
from sqlalchemy.orm import DeclarativeBase, mapped_column, Mapped
from sqlalchemy import func
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy_json import mutable_json_type
from typing_extensions import Annotated
import uuid

from app.config import settings

"""
Database Configuration and Models

Connection settings come from app.config.Settings, which validates them once at
import time. Missing credentials stop the process immediately rather than surfacing
later as an authentication error on the first query.

Local development:
  1. First time: pipenv install, then pipenv shell
  2. Run: python -m app.database.set_up_local_db   (creates the user and database)
  3. Apply schema: alembic upgrade head
  4. Start: pipenv run server

Deployed (Podman Quadlet):
  POSTGRES_HOST is the database container's name on the internal network, and
  migrations run in a dedicated oneshot unit before the API container starts. See
  the Deployment section of README.md.

Migrations:
  - Managed by Alembic; versions live in alembic/versions/
  - After changing a model here:  alembic revision --autogenerate -m "description"
  - To apply:                     alembic upgrade head
"""

engine = create_engine(settings.database_url)

user_id_foreign_key = Annotated[
    uuid.UUID,
    mapped_column(UUID, ForeignKey("users.id", ondelete="RESTRICT"), nullable=False)
]

class Base(DeclarativeBase):
    pass

class User(Base):
    __tablename__ = "users"
    id: Mapped[uuid.UUID] = mapped_column(UUID, primary_key=True, default=uuid.uuid7)
    name: Mapped[str] = mapped_column(String,nullable=False)
    email: Mapped[str] = mapped_column(String, index=True, unique=True)
    password: Mapped[str] = mapped_column(String, nullable=False)
    is_superuser: Mapped[bool] = mapped_column(Boolean, default=False, server_default='false')
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, server_default='true')
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    # Set once the grace period has elapsed and the account has been scrubbed.
    # Terminal state: a retired row is a de-identified tombstone, never a login.
    retired_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    created_date: Mapped[datetime] = mapped_column(DateTime, server_default = func.now())
    updated_date: Mapped[datetime] = mapped_column(DateTime, server_default = func.now(), onupdate=func.now())

    __table_args__ = (
        Index("ix_users_retirement_candidates", "is_active", "deleted_at", "retired_at"),
    )

class Expense(Base):
    __tablename__ = "expenses"
    id: Mapped[uuid.UUID] = mapped_column(UUID, primary_key=True, default=uuid.uuid7)
    description: Mapped[str] = mapped_column(String, nullable=False)   
    amount: Mapped[float] = mapped_column(Float, nullable=False)
    paid_by_id: Mapped[user_id_foreign_key]
    strategy: Mapped[str] = mapped_column(String)
    # Keys are user id strings, never emails: an email is PII we must be able to
    # erase, and this document is readable by every other participant.
    amount_owned_per_participant = mapped_column(mutable_json_type(dbtype=JSONB))
    created_date: Mapped[datetime] = mapped_column(DateTime, server_default = func.now())
    updated_date: Mapped[datetime] = mapped_column(DateTime, server_default = func.now(), onupdate=func.now())
    created_by_id: Mapped[user_id_foreign_key]
    updated_by_id: Mapped[user_id_foreign_key]

class BalanceSheet(Base):
    __tablename__ = "balance_sheet"
    id: Mapped[uuid.UUID] = mapped_column(UUID, primary_key=True, default=uuid.uuid7)
    user_id: Mapped[user_id_foreign_key] = mapped_column(unique=True)
    # Keys are user id strings. See the note on Expense above.
    balance_amount_per_user = mapped_column(mutable_json_type(dbtype=JSONB))
    created_date: Mapped[datetime] = mapped_column(DateTime, server_default = func.now())
    updated_date: Mapped[datetime] = mapped_column(DateTime, server_default = func.now(), onupdate=func.now())
    created_by_id: Mapped[user_id_foreign_key]
    updated_by_id: Mapped[user_id_foreign_key]

class AuditLog(Base):
    __tablename__ = "audit_log"
    id: Mapped[uuid.UUID] = mapped_column(UUID, primary_key=True, default=uuid.uuid7)
    # CASCADE, unlike the other tables: an audit trail belongs to exactly one user,
    # so it dies with them rather than being retained.
    user_id: Mapped[uuid.UUID] = mapped_column(UUID, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    action: Mapped[str] = mapped_column(String, nullable=False)
    details: Mapped[dict | None] = mapped_column(mutable_json_type(dbtype=JSONB), nullable=True)
    timestamp: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())

    __table_args__ = (
        Index("ix_audit_log_user_id_timestamp", "user_id", "timestamp"),
    )

class Settlement(Base):
    """A recorded payment between two users, settling part or all of their balance."""
    __tablename__ = "settlements"
    id: Mapped[uuid.UUID] = mapped_column(UUID, primary_key=True, default=uuid.uuid7)
    # RESTRICT, like expenses: a settlement is a two-party financial record and must
    # outlive either account. Retirement de-identifies the user row rather than deleting
    # it, so these references stay valid and render as "Deleted user".
    from_user_id: Mapped[user_id_foreign_key]
    to_user_id: Mapped[user_id_foreign_key]
    amount: Mapped[float] = mapped_column(Float, nullable=False)
    # Which of the two parties recorded it, so the history can say who settled.
    settled_by_id: Mapped[user_id_foreign_key]
    created_date: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())

    __table_args__ = (
        Index("ix_settlements_from_user", "from_user_id", "created_date"),
        Index("ix_settlements_to_user", "to_user_id", "created_date"),
    )
