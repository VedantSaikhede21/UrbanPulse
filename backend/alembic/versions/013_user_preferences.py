"""per-user settings

Revision ID: 013
Revises: 012
Create Date: 2026-12-27
"""
from typing import Sequence, Union

from alembic import op

revision: str = '013'
down_revision: Union[str, Sequence[str], None] = '012'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.execute(
        """CREATE TABLE IF NOT EXISTS user_preferences (
            user_id UUID PRIMARY KEY,
            notify_status BOOLEAN NOT NULL DEFAULT TRUE,
            notify_escalation BOOLEAN NOT NULL DEFAULT TRUE,
            default_map VARCHAR(20) NOT NULL DEFAULT 'street',
            updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
        )"""
    )
    # Same lockdown as the other internal tables (002): the API is the only reader.
    op.execute('ALTER TABLE user_preferences ENABLE ROW LEVEL SECURITY')


def downgrade() -> None:
    op.execute('DROP TABLE IF EXISTS user_preferences')
