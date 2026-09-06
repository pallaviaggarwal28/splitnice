"""Add soft delete columns to users table

Revision ID: 744f95a6a75b
Revises: 4726ac539e6f
Create Date: 2026-09-06 08:11:57.454367

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '744f95a6a75b'
down_revision: Union[str, Sequence[str], None] = '4726ac539e6f'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema - add soft delete columns."""
    # Add is_active column with default true
    op.add_column('users', sa.Column('is_active', sa.Boolean(), server_default='true', nullable=False))
    # Add deleted_at column for grace period tracking
    op.add_column('users', sa.Column('deleted_at', sa.DateTime(), nullable=True))
    # Create index on deleted_at for cleanup queries
    op.create_index(op.f('ix_users_deleted_at'), 'users', ['deleted_at'])


def downgrade() -> None:
    """Downgrade schema - remove soft delete columns."""
    op.drop_index(op.f('ix_users_deleted_at'), table_name='users')
    op.drop_column('users', 'deleted_at')
    op.drop_column('users', 'is_active')
