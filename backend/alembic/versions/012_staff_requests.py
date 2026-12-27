"""staff access requests and phone verification codes

Revision ID: 012
Revises: 011
"""
from alembic import op

revision = "012"
down_revision = "011"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("""
        CREATE TABLE IF NOT EXISTS staff_requests (
            id UUID PRIMARY KEY,
            user_id UUID NOT NULL,
            name VARCHAR(100) NOT NULL,
            email VARCHAR(255),
            department VARCHAR(50) NOT NULL,
            reason TEXT,
            status VARCHAR(20) NOT NULL DEFAULT 'pending'
                CHECK (status IN ('pending', 'approved', 'rejected')),
            created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
            decided_at TIMESTAMPTZ,
            decided_by UUID
        )
    """)
    op.execute("CREATE INDEX IF NOT EXISTS ix_staff_requests_user_id ON staff_requests (user_id)")
    op.execute(
        "CREATE UNIQUE INDEX IF NOT EXISTS uq_staff_requests_one_pending "
        "ON staff_requests (user_id) WHERE status = 'pending'"
    )
    op.execute("""
        CREATE TABLE IF NOT EXISTS phone_verifications (
            citizen_id UUID PRIMARY KEY,
            phone VARCHAR(20) NOT NULL,
            code_hash VARCHAR(64) NOT NULL,
            attempts INTEGER NOT NULL DEFAULT 0,
            sent_at TIMESTAMPTZ NOT NULL
        )
    """)
    # Same lock-down as the other internal tables: the browser's Supabase key
    # must not read these directly.
    for table in ("staff_requests", "phone_verifications"):
        op.execute(f"ALTER TABLE {table} ENABLE ROW LEVEL SECURITY")


def downgrade() -> None:
    op.execute("DROP TABLE IF EXISTS phone_verifications")
    op.execute("DROP TABLE IF EXISTS staff_requests")
