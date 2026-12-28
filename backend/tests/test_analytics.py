"""Ward analytics tests: city-pulse alerts must count open tickets per ward
using real spatial boundary containment, never a global count.
"""
import os
import uuid
from datetime import datetime, timedelta, timezone

import jwt
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, text

from app.main import app
from app.services.cache import invalidate_analytics_sync

JWT_SECRET = os.environ.get("SUPABASE_JWT_SECRET")
DATABASE_URL = os.environ.get("DATABASE_URL")

pytestmark = pytest.mark.skipif(
    not JWT_SECRET or JWT_SECRET == "placeholder-secret",
    reason="SUPABASE_JWT_SECRET required to mint production-verifiable tokens",
)

# Two non-overlapping critical test wards, far from the seeded Bangalore grid.
WARD_A = ("Test Ward Alpha", "POLYGON((73.84 18.51, 73.86 18.51, 73.86 18.53, 73.84 18.53, 73.84 18.51))", 30.0)
WARD_B = ("Test Ward Beta", "POLYGON((73.90 18.51, 73.92 18.51, 73.92 18.53, 73.90 18.53, 73.90 18.51))", 25.0)


def _mint_token(sub: str, email: str, role: str) -> str:
    now = datetime.now(timezone.utc)
    payload = {
        "sub": sub,
        "email": email,
        "phone": "",
        "aud": "authenticated",
        "role": "authenticated",
        "iat": int(now.timestamp()),
        "exp": int((now + timedelta(minutes=5)).timestamp()),
        "user_metadata": {"role": role, "name": f"Test {role}"},
    }
    return jwt.encode(payload, JWT_SECRET, algorithm="HS256")


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as c:
        yield c


@pytest.fixture()
def db_engine():
    engine = create_engine(DATABASE_URL, connect_args={"connect_timeout": 10})
    yield engine
    engine.dispose()


@pytest.fixture()
def test_citizen():
    return {
        "id": str(uuid.uuid4()),
        "email": f"pulse-{uuid.uuid4().hex[:8]}@test.urbanpulse",
        "token": None,
    }


@pytest.fixture()
def test_wards(db_engine):
    """Insert two critical test wards, yield their ids, drop them after."""
    with db_engine.begin() as conn:
        conn.execute(text("DELETE FROM wards WHERE name IN (:a, :b)"), {"a": WARD_A[0], "b": WARD_B[0]})
        ids = {}
        for name, boundary, score in (WARD_A, WARD_B):
            row = conn.execute(
                text(
                    "INSERT INTO wards (name, boundary, uhs_score) "
                    "VALUES (:name, ST_GeomFromText(:b, 4326), :score) RETURNING id"
                ),
                {"name": name, "b": boundary, "score": score},
            ).fetchone()
            ids[name] = str(row[0])
    yield ids
    with db_engine.begin() as conn:
        conn.execute(text("DELETE FROM wards WHERE name IN (:a, :b)"), {"a": WARD_A[0], "b": WARD_B[0]})


@pytest.fixture(autouse=True)
def cleanup(db_engine, test_citizen):
    yield
    with db_engine.begin() as conn:
        conn.execute(
            text("DELETE FROM tickets WHERE citizen_id = :cid"),
            {"cid": test_citizen["id"]},
        )
        conn.execute(
            text("DELETE FROM audit_logs WHERE user_id = :cid"),
            {"cid": test_citizen["id"]},
        )
        conn.execute(
            text("DELETE FROM citizens WHERE id = :cid"),
            {"cid": test_citizen["id"]},
        )


def _add_tickets(db_engine, test_citizen, lat, lng, n=1, status="reported",
                 due_hours=24, category="Roads & Potholes", spam=False):
    """Insert tickets directly: the score depends on deadlines and states the
    create endpoint does not let a caller choose."""
    with db_engine.begin() as conn:
        conn.execute(
            text("INSERT INTO citizens (id, name, email, reputation_score) "
                 "VALUES (:id, 'Pulse', :email, 100) ON CONFLICT (id) DO NOTHING"),
            {"id": test_citizen["id"], "email": test_citizen["email"]},
        )
        for _ in range(n):
            conn.execute(
                text("""
                    INSERT INTO tickets (id, citizen_id, latitude, longitude, category, severity,
                        status, priority_score, location_source, processing_state, is_spam,
                        is_duplicate, expected_resolution_at, created_at, updated_at)
                    VALUES (:id, :cid, :lat, :lng, :category, 'medium', :status, 2, 'gps',
                        'completed', :spam, false, now() + make_interval(hours => :due), now(), now())
                """),
                {"id": str(uuid.uuid4()), "cid": test_citizen["id"], "lat": lat, "lng": lng,
                 "category": category, "status": status, "spam": spam, "due": due_hours},
            )


def _ward(client, name):
    res = client.get("/api/analytics/wards")
    assert res.status_code == 200
    return next(w for w in res.json() if w["name"] == name)


def _pulse_alerts(client) -> list[str]:
    res = client.get("/api/analytics/city-pulse")
    assert res.status_code == 200
    return res.json()["pulse_alerts"]


def test_ward_alerts_count_tickets_spatially(client, db_engine, test_citizen, test_wards):
    """Each ward's alert counts only its own tickets."""
    _add_tickets(db_engine, test_citizen, 18.52, 73.85, n=5, due_hours=-1)
    _add_tickets(db_engine, test_citizen, 18.52, 73.91, n=6, due_hours=-1)

    alerts = _pulse_alerts(client)
    alpha_alert = next(a for a in alerts if WARD_A[0] in a)
    beta_alert = next(a for a in alerts if WARD_B[0] in a)

    assert "5 open reports, 5 past the deadline" in alpha_alert, alpha_alert
    assert "6 open reports, 6 past the deadline" in beta_alert, beta_alert


def test_ward_with_too_few_reports_has_no_score(client, db_engine, test_citizen, test_wards):
    """Four reports (and one just outside the boundary) are not enough."""
    _add_tickets(db_engine, test_citizen, 18.52, 73.85, n=4, due_hours=-1)
    _add_tickets(db_engine, test_citizen, 18.48, 73.85, due_hours=-1)  # outside Alpha
    _add_tickets(db_engine, test_citizen, 18.52, 73.85, spam=True, due_hours=-1)

    ward = _ward(client, WARD_A[0])
    assert ward["total"] == 4
    assert ward["uhs_score"] is None
    assert not any(WARD_A[0] in a for a in _pulse_alerts(client))


def test_ward_score_formula(client, db_engine, test_citizen, test_wards):
    """10 reports, 4 fixed, 3 open past deadline: 50*4/10 + 50*7/10 = 55."""
    _add_tickets(db_engine, test_citizen, 18.52, 73.85, n=4, status="verified", due_hours=-1)
    _add_tickets(db_engine, test_citizen, 18.52, 73.85, n=3, status="needs_review", due_hours=-1)
    _add_tickets(db_engine, test_citizen, 18.52, 73.85, n=3, status="assigned")

    ward = _ward(client, WARD_A[0])
    assert (ward["total"], ward["open"], ward["fixed"], ward["overdue"]) == (10, 6, 4, 3)
    assert ward["uhs_score"] == 55.0


def test_summary_counts_city_reports_and_nothing_personal(client, db_engine, test_citizen):
    before = client.get("/api/analytics/summary").json()
    _add_tickets(db_engine, test_citizen, 19.03, 73.03, n=2, due_hours=-1)
    _add_tickets(db_engine, test_citizen, 19.03, 73.03, status="verified")
    _add_tickets(db_engine, test_citizen, 19.03, 73.03, spam=True)
    _add_tickets(db_engine, test_citizen, -10.0, 10.0)  # another part of the world

    res = client.get("/api/analytics/summary")
    after = res.json()
    assert after["total"] - before["total"] == 3
    assert after["open"] - before["open"] == 2
    assert after["overdue"] - before["overdue"] == 2
    assert after["verified"] - before["verified"] == 1
    assert after["confirmed"] == before["confirmed"]  # no resident has answered for it

    with db_engine.begin() as conn:
        conn.execute(text("UPDATE tickets SET resident_verdict = 'fixed' WHERE status = 'verified' AND citizen_id = :c"),
                     {"c": test_citizen["id"]})
    invalidate_analytics_sync()
    assert client.get("/api/analytics/summary").json()["confirmed"] == before["confirmed"] + 1
    assert test_citizen["id"] not in res.text and test_citizen["email"] not in res.text
