"""The demo data covers what every screen needs, and can be re-run."""
import os

import pytest
from sqlalchemy import text

from app.db.session import SessionLocal

pytestmark = pytest.mark.skipif(
    not os.environ.get("RUN_DB_TESTS"), reason="seeding wipes the database"
)

# Not departments or wards: the migrations create those and other tests need them.
TABLES = "notifications, agent_logs, audit_logs, tickets, officers, citizens"


def _snapshot():
    with SessionLocal() as db:
        return db.execute(text("""
            SELECT count(*), count(DISTINCT status), count(DISTINCT category),
                   count(DISTINCT department_id), count(DISTINCT date_trunc('month', created_at)) >= 4,
                   count(*) FILTER (WHERE escalated_at IS NOT NULL) > 0,
                   count(*) FILTER (WHERE status <> 'verified' AND expected_resolution_at > now()) > 0
            FROM tickets
        """)).one()


def test_seed_is_repeatable_and_covers_every_state(monkeypatch):
    from app.config import settings
    from app.db.seed import seed_db

    monkeypatch.setattr(settings, "ENV", "development")
    try:
        seed_db()
        first = _snapshot()
        seed_db()
        assert _snapshot() == first
        assert tuple(first) == (96, 6, 5, 4, True, True, True)
        with SessionLocal() as db:
            assert db.execute(text("SELECT count(*) FROM officers WHERE name = 'Dave Kumar' AND role = 'officer'")).scalar() == 1
    finally:
        with SessionLocal() as db:
            db.execute(text(f"TRUNCATE {TABLES} CASCADE"))
            db.commit()
