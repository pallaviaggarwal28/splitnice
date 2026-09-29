"""Decimal money, per-currency balances and groups

Revision ID: b7d24f0a91c3
Revises: f22035fb5b27
Create Date: 2026-09-27 10:40:00.000000

Three changes that have to land together, because they are the same change seen from
different angles:

1. Money moves from Float to Numeric(12, 2). The ledger's core promise is that a
   settled balance is exactly zero, which binary floating point cannot guarantee.

2. Every amount gains a currency. Balances are held and settled per currency and are
   never converted, so a debt cannot change value as an exchange rate moves.

3. JSONB money becomes a *string*, and balances become nested per currency. JSON has
   no exact decimal type, so a number there would be read back as a float and quietly
   undo (1). Groups arrive in the same revision because expenses gain a group_id.

The ledger tables are emptied rather than reshaped. See the note in upgrade().
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'b7d24f0a91c3'
down_revision: Union[str, Sequence[str], None] = 'f22035fb5b27'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


DEFAULT_CURRENCY = 'SEK'


def upgrade() -> None:
    """Upgrade schema."""
    # --- Ledger reset ------------------------------------------------------------
    #
    # Every environment this runs against holds no expense data, so there is nothing
    # worth reshaping. Clearing the tables is the safer option: it guarantees no
    # document is left half-migrated, mixing float-era numbers with exact Decimal
    # strings, which would be far harder to detect than an empty ledger.
    #
    # Users are untouched - only the ledger is cleared.
    op.execute('DELETE FROM balance_sheet')
    op.execute('DELETE FROM settlements')
    op.execute('DELETE FROM expenses')

    # --- Groups ------------------------------------------------------------------
    # Created first: expenses.group_id references it.
    op.create_table(
        'groups',
        sa.Column('id', sa.UUID(), nullable=False),
        sa.Column('name', sa.String(), nullable=False),
        sa.Column('description', sa.String(), nullable=True),
        sa.Column('created_by_id', sa.UUID(), nullable=False),
        sa.Column('updated_by_id', sa.UUID(), nullable=False),
        sa.Column('archived_at', sa.DateTime(), nullable=True),
        sa.Column('created_date', sa.DateTime(), server_default=sa.text('now()'), nullable=False),
        sa.Column('updated_date', sa.DateTime(), server_default=sa.text('now()'), nullable=False),
        sa.ForeignKeyConstraint(['created_by_id'], ['users.id'], ondelete='RESTRICT'),
        sa.ForeignKeyConstraint(['updated_by_id'], ['users.id'], ondelete='RESTRICT'),
        sa.PrimaryKeyConstraint('id'),
    )

    op.create_table(
        'group_members',
        sa.Column('id', sa.UUID(), nullable=False),
        sa.Column('group_id', sa.UUID(), nullable=False),
        sa.Column('user_id', sa.UUID(), nullable=False),
        sa.Column('role', sa.String(), server_default='member', nullable=False),
        sa.Column('joined_at', sa.DateTime(), server_default=sa.text('now()'), nullable=False),
        sa.Column('removed_at', sa.DateTime(), nullable=True),
        sa.ForeignKeyConstraint(['group_id'], ['groups.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['user_id'], ['users.id'], ondelete='RESTRICT'),
        sa.PrimaryKeyConstraint('id'),
        # One row per user per group: re-joining clears removed_at rather than
        # inserting a second row, so membership history stays unambiguous.
        sa.UniqueConstraint('group_id', 'user_id', name='uq_group_members_group_user'),
    )
    op.create_index('ix_group_members_user_id', 'group_members', ['user_id'], unique=False)
    op.create_index('ix_group_members_group_active', 'group_members', ['group_id', 'removed_at'], unique=False)

    # --- Money columns -----------------------------------------------------------
    op.alter_column(
        'expenses', 'amount',
        existing_type=sa.Float(),
        type_=sa.Numeric(12, 2),
        existing_nullable=False,
        postgresql_using='amount::numeric(12,2)',
    )
    op.alter_column(
        'settlements', 'amount',
        existing_type=sa.Float(),
        type_=sa.Numeric(12, 2),
        existing_nullable=False,
        postgresql_using='amount::numeric(12,2)',
    )

    # The server default is kept, not just used for the backfill: a client that
    # predates multi-currency omits the field, and its expenses must still land
    # somewhere sensible.
    op.add_column('expenses', sa.Column('currency', sa.String(length=3), server_default=DEFAULT_CURRENCY, nullable=False))
    op.add_column('settlements', sa.Column('currency', sa.String(length=3), server_default=DEFAULT_CURRENCY, nullable=False))

    # SET NULL, not CASCADE: deleting a group must never destroy the financial record
    # of what was spent.
    op.add_column('expenses', sa.Column('group_id', sa.UUID(), nullable=True))
    op.create_foreign_key(
        'fk_expenses_group_id', 'expenses', 'groups', ['group_id'], ['id'], ondelete='SET NULL'
    )
    op.create_index('ix_expenses_group_id', 'expenses', ['group_id'], unique=False)


def downgrade() -> None:
    """
    Downgrade schema.

    The ledger is cleared again on the way down, for the same reason as on the way up:
    balance documents written by the new code are nested per currency and hold strings,
    which the float-era code cannot read.
    """
    op.execute('DELETE FROM balance_sheet')
    op.execute('DELETE FROM settlements')
    op.execute('DELETE FROM expenses')

    op.drop_index('ix_expenses_group_id', table_name='expenses')
    op.drop_constraint('fk_expenses_group_id', 'expenses', type_='foreignkey')
    op.drop_column('expenses', 'group_id')
    op.drop_column('settlements', 'currency')
    op.drop_column('expenses', 'currency')

    op.alter_column(
        'settlements', 'amount',
        existing_type=sa.Numeric(12, 2),
        type_=sa.Float(),
        existing_nullable=False,
        postgresql_using='amount::double precision',
    )
    op.alter_column(
        'expenses', 'amount',
        existing_type=sa.Numeric(12, 2),
        type_=sa.Float(),
        existing_nullable=False,
        postgresql_using='amount::double precision',
    )

    op.drop_index('ix_group_members_group_active', table_name='group_members')
    op.drop_index('ix_group_members_user_id', table_name='group_members')
    op.drop_table('group_members')
    op.drop_table('groups')
