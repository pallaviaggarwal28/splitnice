"""Initial schema with users, expenses, and balance_sheet tables

Revision ID: 4726ac539e6f
Revises: 
Create Date: 2026-09-06 04:44:46.676970

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


# revision identifiers, used by Alembic.
revision: str = '4726ac539e6f'
down_revision: Union[str, Sequence[str], None] = None
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema - create initial tables."""
    # Create users table
    op.create_table(
        'users',
        sa.Column('id', postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column('name', sa.String(), nullable=False),
        sa.Column('email', sa.String(), nullable=True),
        sa.Column('password', sa.String(), nullable=False),
        sa.Column('is_superuser', sa.Boolean(), nullable=False, server_default='false'),
        sa.Column('created_date', sa.DateTime(), server_default=sa.func.now(), nullable=False),
        sa.Column('updated_date', sa.DateTime(), server_default=sa.func.now(), onupdate=sa.func.now(), nullable=False),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('email')
    )
    op.create_index(op.f('ix_users_email'), 'users', ['email'], unique=True)

    # Create expenses table
    op.create_table(
        'expenses',
        sa.Column('id', postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column('description', sa.String(), nullable=False),
        sa.Column('amount', sa.Float(), nullable=False),
        sa.Column('paid_by', sa.String(), nullable=False),
        sa.Column('strategy', sa.String(), nullable=True),
        sa.Column('amount_owned_per_participant', postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.Column('created_date', sa.DateTime(), server_default=sa.func.now(), nullable=False),
        sa.Column('updated_date', sa.DateTime(), server_default=sa.func.now(), onupdate=sa.func.now(), nullable=False),
        sa.Column('created_by', sa.String(), nullable=False),
        sa.Column('updated_by', sa.String(), nullable=False),
        sa.ForeignKeyConstraint(['paid_by'], ['users.email'], ),
        sa.ForeignKeyConstraint(['created_by'], ['users.email'], ),
        sa.ForeignKeyConstraint(['updated_by'], ['users.email'], ),
        sa.PrimaryKeyConstraint('id')
    )

    # Create balance_sheet table
    op.create_table(
        'balance_sheet',
        sa.Column('id', postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column('user_email', sa.String(), nullable=False),
        sa.Column('balance_amount_per_user', postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.Column('created_date', sa.DateTime(), server_default=sa.func.now(), nullable=False),
        sa.Column('updated_date', sa.DateTime(), server_default=sa.func.now(), onupdate=sa.func.now(), nullable=False),
        sa.Column('created_by', sa.String(), nullable=False),
        sa.Column('updated_by', sa.String(), nullable=False),
        sa.ForeignKeyConstraint(['user_email'], ['users.email'], ),
        sa.ForeignKeyConstraint(['created_by'], ['users.email'], ),
        sa.ForeignKeyConstraint(['updated_by'], ['users.email'], ),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('user_email')
    )


def downgrade() -> None:
    """Downgrade schema - drop all tables."""
    op.drop_table('balance_sheet')
    op.drop_table('expenses')
    op.drop_index(op.f('ix_users_email'), table_name='users')
    op.drop_table('users')
