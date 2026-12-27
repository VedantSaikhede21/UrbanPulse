"""stop sign-in from rewriting staff access

A function added by hand in the Supabase dashboard ran on every change to
auth.users, and a sign-in is such a change. It trusted the role in the user's
own editable metadata:
- "citizen", the default, deleted the person's officers row, so an approved
  staff member lost access at their next sign-in;
- any other value inserted an officers row, so a sign-up could make itself
  staff.

The backend already creates the citizens row on first use, and the officers
table is changed only by staff approval. CASCADE removes the trigger, which
belongs to a table this role does not own.

Revision ID: 016
Revises: 015
Create Date: 2026-12-27
"""
from typing import Sequence, Union

from alembic import op

revision: str = '016'
down_revision: Union[str, Sequence[str], None] = '015'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.execute('DROP FUNCTION IF EXISTS public.sync_profile_row() CASCADE')


def downgrade() -> None:
    # Not restored on purpose: it let anyone grant themselves staff access.
    pass
