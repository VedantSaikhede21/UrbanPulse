"""add tickets.escalated_at and seed the editable routing rules

Revision ID: 011
Revises: 010
Create Date: 2026-12-27
"""
import json
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = '011'
down_revision: Union[str, Sequence[str], None] = '010'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

ROUTING_KEY = 'department_by_category'
DEFAULT_ROUTING = {
    'Roads & Potholes': 'Roads',
    'Water Leak': 'Water',
    'Garbage & Sanitation': 'Sanitation',
    'Streetlight & Electrical': 'Electrical',
    'Signage & Hazards': 'Roads',
}


def upgrade() -> None:
    op.add_column('tickets', sa.Column('escalated_at', sa.DateTime(timezone=True), nullable=True))
    op.execute(
        sa.text(
            'INSERT INTO system_settings (key, value) VALUES (:k, CAST(:v AS JSONB)) '
            'ON CONFLICT (key) DO NOTHING'
        ).bindparams(k=ROUTING_KEY, v=json.dumps(DEFAULT_ROUTING))
    )


def downgrade() -> None:
    op.execute(sa.text('DELETE FROM system_settings WHERE key = :k').bindparams(k=ROUTING_KEY))
    op.drop_column('tickets', 'escalated_at')
