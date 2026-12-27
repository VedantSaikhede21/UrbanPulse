"""lock the tables the public API key could still reach

Supabase exposes every table in the public schema through its REST API. These
four had row level security off, so anyone holding the key shipped in the
website could read and change them. No policy is added: only the backend uses
them, and it connects as the table owner, which row level security does not
restrict.

Revision ID: 015
Revises: 014
Create Date: 2026-12-27
"""
from typing import Sequence, Union

from alembic import op

revision: str = '015'
down_revision: Union[str, Sequence[str], None] = '014'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

TABLES = ('agent_logs', 'departments', 'notifications', 'system_settings')


def upgrade() -> None:
    for table in TABLES:
        op.execute(f'ALTER TABLE {table} ENABLE ROW LEVEL SECURITY')


def downgrade() -> None:
    for table in TABLES:
        op.execute(f'ALTER TABLE {table} DISABLE ROW LEVEL SECURITY')
