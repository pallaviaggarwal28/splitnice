"""Add expense category

Revision ID: c3a71e5b9d42
Revises: b7d24f0a91c3
Create Date: 2026-09-27 20:05:00.000000

Adds a reporting category to every expense.

The column is NOT NULL with a server default of OTHER, so rows written before
categories existed become "uncategorised" in a single DDL statement and no data
migration is needed. The default stays on the column afterwards rather than being
dropped: a client that predates this release still omits the field, and the request
should succeed rather than fail on a constraint it has never heard of.

Purely additive and purely informational - the category never takes part in a split,
a balance or a settlement - so the downgrade simply drops it and loses only labels.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'c3a71e5b9d42'
down_revision: Union[str, Sequence[str], None] = 'b7d24f0a91c3'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.add_column(
        'expenses',
        sa.Column(
            'category',
            sa.String(length=32),
            nullable=False,
            server_default='OTHER',
        ),
    )
    # No index on category. The spend rollup narrows by "does this JSONB document
    # contain my user id", which no btree on category can serve, so the planner scans
    # and aggregates regardless; an index here would cost writes and be read by
    # nothing. If the rollup ever measures slow, the useful index is on the JSONB
    # document, not on this column.


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_column('expenses', 'category')
