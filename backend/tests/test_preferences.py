"""Settings endpoints and the notification choices they control."""
import os
import uuid
from datetime import datetime, timedelta, timezone

import jwt
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, text

from app.db.session import SessionLocal
from app.main import app
from app.services import notifications
from conftest import delete_officer, provision_officer

JWT_SECRET = os.environ.get("SUPABASE_JWT_SECRET")

pytestmark = pytest.mark.skipif(
    not JWT_SECRET or not os.environ.get("RUN_DB_TESTS"),
    reason="needs a migrated database and SUPABASE_JWT_SECRET",
)


def _auth(sub: str, role: str = "citizen") -> dict:
    now = datetime.now(timezone.utc)
    token = jwt.encode(
        {
            "sub": sub, "email": f"{sub}@test.urbanpulse", "aud": "authenticated",
            "iat": now, "exp": now + timedelta(minutes=5),
            "user_metadata": {"role": role, "name": "Pref Person"},
        },
        JWT_SECRET, algorithm="HS256",
    )
    return {"Authorization": f"Bearer {token}"}


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as c:
        yield c


@pytest.fixture()
def engine():
    e = create_engine(os.environ["DATABASE_URL"])
    yield e
    e.dispose()


@pytest.fixture()
def citizen(engine):
    cid = str(uuid.uuid4())
    yield cid
    with engine.begin() as conn:
        conn.execute(text("DELETE FROM user_preferences WHERE user_id = :i"), {"i": cid})
        conn.execute(text("DELETE FROM tickets WHERE citizen_id = :i"), {"i": cid})
        conn.execute(text("DELETE FROM citizens WHERE id = :i"), {"i": cid})


def test_preferences_require_login(client):
    assert client.get("/api/me/preferences").status_code == 401


def test_defaults_then_saved_values(client, citizen):
    h = _auth(citizen)
    assert client.get("/api/me/preferences", headers=h).json() == {
        "notify_status": True, "notify_escalation": True, "default_map": "street",
    }
    chosen = {"notify_status": False, "notify_escalation": True, "default_map": "satellite"}
    assert client.put("/api/me/preferences", json=chosen, headers=h).json() == chosen
    assert client.get("/api/me/preferences", headers=h).json() == chosen


def test_invalid_map_and_partial_body_rejected(client, citizen):
    h = _auth(citizen)
    bad = {"notify_status": True, "notify_escalation": True, "default_map": "hybrid"}
    assert client.put("/api/me/preferences", json=bad, headers=h).status_code == 422
    assert client.put("/api/me/preferences", json={"default_map": "street"}, headers=h).status_code == 422


def test_switched_off_kinds_are_not_recorded(client, citizen, engine):
    h = _auth(citizen)
    ticket_id = str(uuid.uuid4())
    client.get("/api/me/preferences", headers=h)  # provisions the citizen row
    with engine.begin() as conn:
        conn.execute(
            text(
                "INSERT INTO tickets (id, citizen_id, latitude, longitude, category, severity, status, location_source) "
                "VALUES (:t, :c, 19.0, 73.0, 'Water Leak', 'low', 'reported', 'gps')"
            ),
            {"t": ticket_id, "c": citizen},
        )
    client.put(
        "/api/me/preferences",
        json={"notify_status": False, "notify_escalation": True, "default_map": "street"},
        headers=h,
    )
    with SessionLocal() as db:
        assert notifications.record_notification(db, citizen, ticket_id, type_="info", message="x") is None
        assert notifications.record_notification(db, citizen, ticket_id, type_="status", message="x") is None
        assert notifications.record_notification(db, citizen, ticket_id, type_="alert", message="late") is not None
    client.put(
        "/api/me/preferences",
        json={"notify_status": True, "notify_escalation": False, "default_map": "street"},
        headers=h,
    )
    with SessionLocal() as db:
        assert notifications.record_notification(db, citizen, ticket_id, type_="alert", message="late") is None
        assert notifications.record_notification(db, citizen, ticket_id, type_="status", message="x") is not None


def test_feed_backfill_respects_switch(client, citizen, engine):
    h = _auth(citizen)
    client.put(
        "/api/me/preferences",
        json={"notify_status": False, "notify_escalation": False, "default_map": "street"},
        headers=h,
    )
    client.get("/api/me/preferences", headers=h)
    with engine.begin() as conn:
        conn.execute(
            text(
                "INSERT INTO tickets (id, citizen_id, latitude, longitude, category, severity, status, location_source) "
                "VALUES (:t, :c, 19.0, 73.0, 'Water Leak', 'low', 'reported', 'gps')"
            ),
            {"t": str(uuid.uuid4()), "c": citizen},
        )
    assert client.get("/api/notifications", headers=h).json() == []


def test_name_change_updates_the_right_record(client, citizen, engine):
    h = _auth(citizen)
    assert client.put("/api/me/name", json={"name": "  New Name "}, headers=h).json() == {"name": "New Name"}
    assert client.get("/api/me", headers=h).json()["name"] == "New Name"
    assert client.put("/api/me/name", json={"name": "   "}, headers=h).status_code == 422

    officer = str(uuid.uuid4())
    provision_officer(engine, officer, "officer", "Old Officer")
    try:
        oh = _auth(officer, "officer")
        assert client.put("/api/me/name", json={"name": "Renamed Officer"}, headers=oh).status_code == 200
        assert client.get("/api/me", headers=oh).json()["name"] == "Renamed Officer"
    finally:
        delete_officer(engine, officer)
