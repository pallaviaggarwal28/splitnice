from datetime import datetime
from sqlalchemy import Boolean, create_engine, String, Float, ForeignKey, DateTime, URL, UUID, Index
from sqlalchemy.orm import DeclarativeBase, mapped_column, Mapped
from sqlalchemy import func
import os
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy_json import mutable_json_type
from typing_extensions import Annotated
import uuid

"""
Database Configuration and Models

Connection Flow:
  1. Local development: 
     - First time: pipenv install
     - Then: pipenv shell
     - Run: python -m app.database.set_up_local_db (creates splitnice user/db)
     - Finally: pipenv run server
  2. Docker/K8s: Environment provides POSTGRES_USER/PASSWORD with DB already created
  3. First startup: api.py lifespan event → pre_start_setup.py → run_migrations_to_head() (Alembic)
     Then creates default admin user

Database credentials from .env:
  - POSTGRES_USER: Application user (e.g., 'splitnice')
  - POSTGRES_PASSWORD: Application password
  - POSTGRES_HOST: Database host (default: localhost for local)
  - POSTGRES_DB: Database name (e.g., 'splitnice_db')

Migration Management:
  - Schema changes are managed via Alembic (app/database/migration.py)
  - Migrations are stored in alembic/versions/
  - On app startup, all pending migrations run automatically
  - To create new migration after schema change: alembic revision --autogenerate -m "description"
  - To run migrations manually: python -c "from app.database.migration import run_migrations_to_head; run_migrations_to_head()"
"""

DATABASE_URL = URL.create(
    "postgresql+psycopg",
    username=os.getenv("POSTGRES_USER"),
    password=os.getenv("POSTGRES_PASSWORD"),
    host=os.getenv("POSTGRES_HOST", "localhost"),
    database=os.getenv("POSTGRES_DB")
)

engine = create_engine(DATABASE_URL)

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
