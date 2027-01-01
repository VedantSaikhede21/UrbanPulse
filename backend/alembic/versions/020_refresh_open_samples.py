"""Bring the open sample reports on the live site up to date.

Seven of the 25 samples were open and have all passed their deadlines. Four
are now marked as fixed, and three start again as new. Only rows added by 019
are touched, so on any other database this does nothing.

Revision ID: 020
Revises: 019
"""
import sqlalchemy as sa
from alembic import op

revision = '020'
down_revision = '019'
branch_labels = None
depends_on = None

FIXED = (
    'c16af05e-fe90-5c55-9699-2a79cb8ba8f8',
    '9ef036ff-c57b-507b-a3a5-e0d033a16302',
    '927b2529-c18e-58be-ad92-a5c89d5fee3b',
    'bde9d801-7490-57e6-856d-898d35ad1d5d',
)
# id: (hours since it was sent, hours until the deadline, priority)
AGAIN = {
    '4c138e7b-27c6-5d5c-999f-aabdbf9f05b2': (1, 24, 3),
    '8c4dce06-61ce-51d2-b805-435748624abf': (2, 24, 3),
    '2d1e119a-2da8-58d4-b1e4-9dea6c246b9d': (4, 48, 2),
}


def upgrade() -> None:
    fix = sa.text("""
        UPDATE tickets
        SET status = 'verified', escalated_at = NULL,
            verification_reason = 'Sample data: marked as checked for this demo.',
            updated_at = created_at + (expected_resolution_at - created_at) * 0.7
        WHERE id = CAST(:id AS uuid) AND description LIKE '%(Sample report)'
    """)
    restart = sa.text("""
        UPDATE tickets
        SET created_at = now() - make_interval(hours => :age), updated_at = now() - make_interval(mins => 30),
            expected_resolution_at = now() - make_interval(hours => :age) + make_interval(hours => :limit),
            escalated_at = NULL, priority_score = :priority
        WHERE id = CAST(:id AS uuid) AND description LIKE '%(Sample report)'
    """)
    # The notes of the overdue sweep no longer hold.
    forget = sa.text("DELETE FROM agent_logs WHERE ticket_id = CAST(:id AS uuid) AND agent_name = 'Escalation Agent'")
    for ticket_id in FIXED:
        op.execute(fix.bindparams(id=ticket_id))
    for ticket_id, (age, limit, priority) in AGAIN.items():
        op.execute(restart.bindparams(id=ticket_id, age=age, limit=limit, priority=priority))
    for ticket_id in (*FIXED, *AGAIN):
        op.execute(forget.bindparams(id=ticket_id))


def downgrade() -> None:
    """The earlier dates and stages do not come back."""
