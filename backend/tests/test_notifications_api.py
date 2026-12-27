"""The notifications endpoints: titles, no repeats, honest dates."""
import os
import uuid
from datetime import datetime, timedelta, timezone

import jwt
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text

from app.db.models import Notification, Ticket
from app.db.session import SessionLocal
from app.main import app
from app.services import notifications

pytestmark = pytest.mark.skipif(
    not os.environ.get("RUN_DB_TESTS"), reason="needs a migrated database"
)

client = TestClient(app)


@pytest.fixture()
def resident():
    cid = uuid.uuid4()
    token = jwt.encode(
        {"sub": str(cid), "email": f"{cid.hex}@t.local", "aud": "authenticated",
         "exp": datetime.now(timezone.utc) + timedelta(minutes=5)},
        os.environ["SUPABASE_JWT_SECRET"], algorithm="HS256",
    )
    headers = {"Authorization": f"Bearer {token}"}
    client.get("/api/me", headers=headers)  # creates the citizen row
    yield cid, headers
    with SessionLocal() as db:
        db.execute(text("DELETE FROM tickets WHERE citizen_id = :c"), {"c": cid})
        db.execute(text("DELETE FROM citizens WHERE id = :c"), {"c": cid})
        db.commit()


def _ticket(db, cid, **kwargs):
    t = Ticket(citizen_id=cid, latitude=19.0, longitude=73.0, category="Water Leak",
               severity="low", processing_state="completed", **kwargs)
    db.add(t)
    db.commit()
    return t


def test_backfill_has_a_title_and_the_ticket_date(resident):
    cid, headers = resident
    then = datetime.now(timezone.utc) - timedelta(days=9)
    with SessionLocal() as db:
        _ticket(db, cid, status="assigned", created_at=then, updated_at=then)

    first = client.get("/api/notifications", headers=headers).json()
    second = client.get("/api/notifications", headers=headers).json()

    assert [n["id"] for n in first] == [n["id"] for n in second]
    assert first[0]["title"] == "Water Leak · assigned"
    assert datetime.fromisoformat(first[0]["timestamp"]) == then


def test_repeat_of_one_event_is_removed_and_stays_read(resident):
    cid, headers = resident
    with SessionLocal() as db:
        t = _ticket(db, cid, status="in_progress")
        notifications.notify_status_change(db, t)
        notifications.notify_status_change(db, t)
        first = db.query(Notification).filter(Notification.citizen_id == cid).first()
        first.read = True
        db.commit()

    listed = client.get("/api/notifications", headers=headers).json()
    assert len(listed) == 1 and listed[0]["read"] is True
    with SessionLocal() as db:
        assert db.query(Notification).filter(Notification.citizen_id == cid).count() == 1


def test_bad_notification_id_is_not_found(resident):
    _, headers = resident
    assert client.patch("/api/notifications/not-a-uuid/read", headers=headers).status_code == 404
