"""let residents answer, join and talk on a report

- the reporter's answer to "is it really fixed?", and how often a "no" reopened
  the report;
- ticket_supports: residents who said "me too" on someone else's report;
- ticket_messages: what the resident and the staff write to each other.

Row level security is on without a policy, as in 015: only the backend reads
these tables.

Revision ID: 017
Revises: 016
Create Date: 2026-12-28
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = '017'
down_revision: Union[str, Sequence[str], None] = '016'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('tickets', sa.Column('resident_verdict', sa.String(20), nullable=True))
    op.add_column('tickets', sa.Column('reopened_count', sa.Integer(), nullable=False, server_default='0'))

    op.create_table(
        'ticket_supports',
        sa.Column('ticket_id', postgresql.UUID(as_uuid=True),
                  sa.ForeignKey('tickets.id', ondelete='CASCADE'), primary_key=True),
        sa.Column('citizen_id', postgresql.UUID(as_uuid=True),
                  sa.ForeignKey('citizens.id', ondelete='CASCADE'), primary_key=True),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index('ix_ticket_supports_citizen_id', 'ticket_supports', ['citizen_id'])

    op.create_table(
        'ticket_messages',
        sa.Column('id', postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column('ticket_id', postgresql.UUID(as_uuid=True),
                  sa.ForeignKey('tickets.id', ondelete='CASCADE'), nullable=False),
        sa.Column('author_id', postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column('from_staff', sa.Boolean(), nullable=False),
        sa.Column('body', sa.Text(), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index('ix_ticket_messages_ticket_id', 'ticket_messages', ['ticket_id', 'created_at'])

    for table in ('ticket_supports', 'ticket_messages'):
        op.execute(f'ALTER TABLE {table} ENABLE ROW LEVEL SECURITY')


def downgrade() -> None:
    op.drop_table('ticket_messages')
    op.drop_table('ticket_supports')
    op.drop_column('tickets', 'reopened_count')
    op.drop_column('tickets', 'resident_verdict')
