"""What the public map may show, and what a report may carry."""
import uuid

import pytest
from fastapi.testclient import TestClient

from app import main
from roles import INSIDE, JWT_SECRET, World

pytestmark = pytest.mark.skipif(
    not JWT_SECRET or JWT_SECRET == "placeholder-secret",
    reason="SUPABASE_JWT_SECRET required to mint production-verifiable tokens",
)


@pytest.fixture(scope="module")
def client():
    with TestClient(main.app) as c:
        yield c


@pytest.fixture()
def world():
    w = World()
    yield w
    w.close()


def _near(client):
    res = client.get(f"/api/tickets/near?latitude={INSIDE[0]}&longitude={INSIDE[1]}&radius_meters=50")
    return {t["id"]: t for t in res.json()}


@pytest.mark.parametrize("flag", ["is_spam", "is_duplicate"])
def test_spam_and_duplicates_stay_off_the_public_map(client, world, flag):
    assert str(world.ticket) in _near(client)
    world.sql(f"UPDATE tickets SET {flag} = true WHERE id = :i", i=world.ticket)
    assert str(world.ticket) not in _near(client)


def test_phone_numbers_and_emails_are_hidden(client, world):
    world.sql("UPDATE tickets SET description = :d WHERE id = :i", i=world.ticket,
              d="Leak at plot 1204, call +91 98765 43210 or me@example.com, since 2025")
    shown = _near(client)[str(world.ticket)]["description"]
    assert shown == "Leak at plot 1204, call [hidden] or [hidden], since 2025"


@pytest.mark.parametrize("value", ["https://example.com/a.jpg", "../../etc/passwd", "x" * 600])
def test_a_report_refuses_files_that_were_not_uploaded_here(client, world, value):
    res = client.post("/api/tickets", headers=world.headers("owner"), json={
        "category": "Water Leak", "latitude": INSIDE[0], "longitude": INSIDE[1], "original_media_url": value})
    assert res.status_code == 422 and "upload it again" in res.json()["detail"]


def test_spam_flag_can_be_set_and_cleared(client, world):
    url = f"/api/tickets/{world.ticket}/spam"
    assert client.post(url, headers=world.headers("head"), json={"is_spam": True}).json()["is_spam"] is True
    assert client.post(url, headers=world.headers("head"), json={"is_spam": False}).json()["is_spam"] is False
    assert client.post(f"/api/tickets/{uuid.uuid4()}/spam", headers=world.headers("admin"),
                       json={"is_spam": True}).status_code == 404
