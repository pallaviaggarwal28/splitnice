from datetime import datetime
from decimal import Decimal
import json
from sqlalchemy import Boolean, create_engine, String, Numeric, ForeignKey, DateTime, UUID, Index, UniqueConstraint
from sqlalchemy.orm import DeclarativeBase, mapped_column, Mapped
from sqlalchemy import func
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy_json import mutable_json_type
from typing_extensions import Annotated
import uuid

from app.config import settings
from app.model.category import DEFAULT_CATEGORY
from app.model.currency import DEFAULT_CURRENCY, MONEY_SCALE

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

class _DecimalJSONEncoder(json.JSONEncoder):
    """
    Renders Decimal as a quoted string.

    Money inside JSONB is stored as a string, deliberately. json.dumps has no hook
    that can emit an unquoted arbitrary-precision number, so the alternatives are a
    float - which reintroduces exactly the imprecision this migration removes - or a
    string, which round-trips every digit. Nothing queries these values numerically
    in SQL; they are read and written as whole documents, so the string form costs
    nothing and removes any possibility of silent precision loss.

    This encoder is a safety net rather than the main path: the balance helpers
    convert explicitly. It exists so a stray Decimal reaching JSONB is stored
    correctly instead of raising or degrading to float.
    """

    def default(self, o):
        if isinstance(o, Decimal):
            return str(o)
        return super().default(o)


def _json_serializer(value) -> str:
    return json.dumps(value, cls=_DecimalJSONEncoder)


engine = create_engine(settings.database_url, json_serializer=_json_serializer)

user_id_foreign_key = Annotated[
    uuid.UUID,
    mapped_column(UUID, ForeignKey("users.id", ondelete="RESTRICT"), nullable=False)
]

# Money column. Numeric is exact, unlike Float: the ledger depends on a balance
# reaching precisely zero, which binary floating point cannot guarantee. Scale 2
# covers every supported currency; the zero-exponent ones (JPY, ISK) simply carry
# a .00 fraction and are quantized to whole units in application code.
money_column = Annotated[Decimal, mapped_column(Numeric(12, MONEY_SCALE), nullable=False)]

currency_column = Annotated[
    str,
    mapped_column(String(3), nullable=False, server_default=DEFAULT_CURRENCY.value)
]

# Category code, not its display text - see app/model/category.py. NOT NULL with a
# server default so rows written before categories existed read back as OTHER
# without a backfill, and so a client that does not send one still succeeds.
category_column = Annotated[
    str,
    mapped_column(String(32), nullable=False, server_default=DEFAULT_CATEGORY.value)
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
    amount: Mapped[money_column]
    # ISO 4217 code. An expense is denominated in exactly one currency and is never
    # converted: balances are tracked per currency and settled in the currency they
    # arose in, so no exchange rate is ever applied to a debt after the fact.
    currency: Mapped[currency_column]
    # What kind of spending this was. Reporting only: it never affects the split, the
    # balances or settlement, so re-categorising an expense cannot move any money.
    category: Mapped[category_column]
    paid_by_id: Mapped[user_id_foreign_key]
    strategy: Mapped[str] = mapped_column(String)
    # Nullable: expenses existed before groups did, and one-off expenses between two
    # people never belong to one. SET NULL rather than CASCADE - deleting a group must
    # not destroy the financial record of what was spent.
    group_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID, ForeignKey("groups.id", ondelete="SET NULL"), nullable=True
    )
    # Keys are user id strings, never emails: an email is PII we must be able to
    # erase, and this document is readable by every other participant.
    # Values are money, stored as strings so Decimal round-trips exactly.
    amount_owned_per_participant = mapped_column(mutable_json_type(dbtype=JSONB))
    created_date: Mapped[datetime] = mapped_column(DateTime, server_default = func.now())
    updated_date: Mapped[datetime] = mapped_column(DateTime, server_default = func.now(), onupdate=func.now())
    created_by_id: Mapped[user_id_foreign_key]
    updated_by_id: Mapped[user_id_foreign_key]

    __table_args__ = (
        Index("ix_expenses_group_id", "group_id"),
    )

class BalanceSheet(Base):
    __tablename__ = "balance_sheet"
    id: Mapped[uuid.UUID] = mapped_column(UUID, primary_key=True, default=uuid.uuid7)
    user_id: Mapped[user_id_foreign_key] = mapped_column(unique=True)
    # Nested two levels: {other_user_id: {currency_code: amount}}.
    #
    # Currencies never net against each other. Owing someone 100 SEK while they owe
    # you 10 EUR is two open debts, not one converted balance, because applying a
    # rate would silently change what is owed as the rate moves. Each currency is
    # settled in its own right and reaches its own exact zero.
    #
    # Keys are user id strings; amounts are strings. See the note on Expense above.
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
    amount: Mapped[money_column]
    # A payment settles a debt in the currency that debt is held in. Recorded here so
    # the settlement applies to the right currency bucket on both balance sheets.
    currency: Mapped[currency_column]
    # Which of the two parties recorded it, so the history can say who settled.
    settled_by_id: Mapped[user_id_foreign_key]
    created_date: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())

    __table_args__ = (
        Index("ix_settlements_from_user", "from_user_id", "created_date"),
        Index("ix_settlements_to_user", "to_user_id", "created_date"),
    )


class Group(Base):
    """
    A named context for shared expenses, such as a household or a trip.

    A group scopes *which expenses are shown together*; it does not scope balances.
    What one person owes another is a single number regardless of which group the
    underlying expenses belong to, so settling up clears the debt rather than one
    group's share of it. Per-group balances would let the same pair owe each other
    in several places at once, which is both harder to reason about and harder to
    settle correctly.
    """
    __tablename__ = "groups"
    id: Mapped[uuid.UUID] = mapped_column(UUID, primary_key=True, default=uuid.uuid7)
    name: Mapped[str] = mapped_column(String, nullable=False)
    description: Mapped[str | None] = mapped_column(String, nullable=True)
    # RESTRICT, consistent with the rest of the schema: the creator's account may be
    # retired, and the group must survive that as a de-identified reference.
    created_by_id: Mapped[user_id_foreign_key]
    updated_by_id: Mapped[user_id_foreign_key]
    # Soft delete. Group membership and expense references stay intact, so historical
    # expenses still render their group name after it is archived.
    archived_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    created_date: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())
    updated_date: Mapped[datetime] = mapped_column(DateTime, server_default=func.now(), onupdate=func.now())


class GroupMember(Base):
    """
    Membership of a user in a group.

    Removal is soft, via `removed_at`. A member who leaves may still be referenced by
    expenses recorded while they were in the group, and those expenses must keep
    rendering correctly - so the row is retained and filtered out of the active
    membership list rather than deleted.
    """
    __tablename__ = "group_members"
    id: Mapped[uuid.UUID] = mapped_column(UUID, primary_key=True, default=uuid.uuid7)
    # CASCADE on the group: membership has no meaning without it, and a hard group
    # delete is only reachable once nothing references it.
    group_id: Mapped[uuid.UUID] = mapped_column(
        UUID, ForeignKey("groups.id", ondelete="CASCADE"), nullable=False
    )
    user_id: Mapped[user_id_foreign_key]
    # The creator is an admin and can manage membership; everyone else is a member.
    role: Mapped[str] = mapped_column(String, nullable=False, server_default="member")
    joined_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())
    removed_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)

    __table_args__ = (
        # One row per user per group. Re-joining clears removed_at rather than
        # inserting a second row, so membership history stays unambiguous.
        UniqueConstraint("group_id", "user_id", name="uq_group_members_group_user"),
        Index("ix_group_members_user_id", "user_id"),
        Index("ix_group_members_group_active", "group_id", "removed_at"),
    )

class Notification(Base):
    __tablename__ = "notifications"
    id: Mapped[uuid.UUID] = mapped_column(UUID, primary_key=True, default=uuid.uuid7)
    recipient_id: Mapped[uuid.UUID] = mapped_column(UUID, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    actor_id: Mapped[uuid.UUID] = mapped_column(UUID, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    kind: Mapped[str] = mapped_column(String(32), nullable=False)
    # Neither id has a foreign key, so a notification outlives what it describes.
    expense_id: Mapped[uuid.UUID | None] = mapped_column(UUID, nullable=True)
    group_id: Mapped[uuid.UUID | None] = mapped_column(UUID, nullable=True)
    # Expense description for expense kinds, group name for group kinds.
    subject: Mapped[str | None] = mapped_column(String, nullable=True)
    # Null for group events, which carry no money.
    amount: Mapped[Decimal | None] = mapped_column(Numeric(12, MONEY_SCALE), nullable=True)
    currency: Mapped[str | None] = mapped_column(String(3), nullable=True)
    read_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    created_date: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())

    __table_args__ = (
        Index("ix_notifications_recipient_created", "recipient_id", "created_date"),
    )            
