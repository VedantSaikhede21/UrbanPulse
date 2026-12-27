"""Shared helpers for backend integration tests.

Production auth resolves staff roles from the officers table (single
source of truth) — a bare JWT claim is not enough. Tests that need
a staff identity must provision the Officer row first and remove it
after, otherwise staff tokens downgrade to citizen and staff endpoints
answer 401/403.
"""
import os

import pytest
from sqlalchemy import text

# Tests drive triage and the sweep themselves; background threads would race
# them. Set before anything imports app.config.
os.environ.setdefault("TRIAGE_IN_PROCESS", "false")
os.environ.setdefault("SWEEP_INTERVAL_SECONDS", "0")

VALID_STAFF_ROLES = ("officer", "dept_head", "admin", "super_admin")


def provision_officer(engine, officer_id, role="officer", name="Test Officer", department="Roads"):
    assert role in VALID_STAFF_ROLES, f"unknown staff role {role}"
    with engine.begin() as conn:
        conn.execute(
            text(
                "INSERT INTO officers (id, name, department, role, is_active) "
                "VALUES (:id, :name, :dept, :role, true) "
                "ON CONFLICT (id) DO UPDATE SET role = EXCLUDED.role, is_active = true"
            ),
            {"id": officer_id, "name": name, "dept": department, "role": role},
        )


def delete_officer(engine, officer_id):
    with engine.begin() as conn:
        conn.execute(text("DELETE FROM officers WHERE id = :id"), {"id": officer_id})


@pytest.fixture(autouse=True)
def _reset_rate_limiter():
    """Slowapi counters are process-wide and keyed by client IP, so the
    whole suite shares one TestClient bucket. Without a reset, POST
    /api/tickets (20/minute) starts answering 429 partway through a
    full-suite run. Prod limits stay intact — only the test process
    state is cleared."""
    try:
        from app.limiter import limiter
        from app.main import app

        # test_limiter_storage reloads app.limiter; the routes keep the
        # limiter the app was built with, so both need clearing.
        for each in (limiter, app.state.limiter):
            storage = getattr(each, "_storage", None)
            reset = getattr(storage, "reset", None)
            if callable(reset):
                reset()
    except Exception:
        pass
    yield
