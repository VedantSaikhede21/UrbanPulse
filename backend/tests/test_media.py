"""Stored media: keys, old URL rows, client input, uploads."""
import pytest

from app.services import storage as storage_mod
from app.services.storage import normalize_media_key, stored_key
from app.services.tickets import _resolve_media_url


@pytest.fixture
def local(monkeypatch):
    monkeypatch.setattr(storage_mod.settings, "SUPABASE_STORAGE_BUCKET", "", raising=False)
    storage_mod.reset_storage_for_tests()
    yield storage_mod.get_storage()
    storage_mod.reset_storage_for_tests()


@pytest.mark.parametrize("stored,url", [
    ("/uploads/2026/09/05/a.jpg", "/uploads/uploads/2026/09/05/a.jpg"),
    ("/uploads/uploads/2026/09/05/a.jpg", "/uploads/uploads/2026/09/05/a.jpg"),
    ("/uploads/uploads/uploads/2026/09/05/a.jpg", "/uploads/uploads/2026/09/05/a.jpg"),
    ("/uploads/closures/t1/2026/a.jpg", "/uploads/closures/t1/2026/a.jpg"),
    ("/closures/t1/2026/a.jpg", "/uploads/closures/t1/2026/a.jpg"),
    ("/uploads/abc.jpg", "/uploads/abc.jpg"),
    ("https://example.org/p.jpg", "https://example.org/p.jpg"),
])
def test_resolve_local_rows(local, stored, url):
    assert _resolve_media_url(stored) == url


def test_resolve_recovers_key_from_expired_signed_url(monkeypatch):
    s = storage_mod.settings
    monkeypatch.setattr(s, "SUPABASE_STORAGE_BUCKET", "media")
    monkeypatch.setattr(s, "SUPABASE_URL", "https://p.supabase.co")
    old = "https://p.supabase.co/storage/v1/object/sign/media/uploads/2026/x.jpg?token=old"
    assert stored_key(old) == "uploads/2026/x.jpg"
    assert stored_key("https://evil.co/storage/v1/object/sign/media/uploads/x.jpg") is None
    assert stored_key("https://p.supabase.co/storage/v1/object/sign/other/uploads/x.jpg") is None

    class Fake:
        def public_url(self, key):
            return "fresh:" + key

    monkeypatch.setattr("app.services.tickets.get_storage", lambda: Fake())
    assert _resolve_media_url(old) == "fresh:uploads/2026/x.jpg"


@pytest.mark.parametrize("value,key", [
    (None, None),
    ("", None),
    ("/uploads/2026/12/27/ab.jpg", "/uploads/2026/12/27/ab.jpg"),
    ("/uploads/uploads/2026/12/27/ab.jpg", "/uploads/2026/12/27/ab.jpg"),
    ("uploads/2026/12/27/ab.webm", "uploads/2026/12/27/ab.webm"),
    ("/twilio/2026/12/27/ab.ogg", "/twilio/2026/12/27/ab.ogg"),
])
def test_normalize_accepts_our_keys(local, value, key):
    assert normalize_media_key(value) == key


@pytest.mark.parametrize("value", [
    "/uploads/../../etc/passwd",
    "uploads/../.env",
    "uploads/%2e%2e/x.jpg",
    "/etc/passwd",
    "//evil.example/x.jpg",
    "http://169.254.169.254/latest",
    "file:///etc/passwd",
    "uploads/" + "a" * 600 + ".jpg",
])
def test_normalize_rejects_everything_else(local, value):
    with pytest.raises(ValueError):
        normalize_media_key(value)


def test_normalize_can_keep_a_pasted_link(local):
    assert normalize_media_key("https://example.org/p.jpg", allow_external=True) == "https://example.org/p.jpg"
    with pytest.raises(ValueError):
        normalize_media_key("javascript:alert(1)", allow_external=True)


def test_read_bytes_understands_an_old_url_row(local):
    key = local.save_bytes(b"abc", ".jpg", "image/jpeg", prefix="uploads")
    assert local.read_bytes(local.public_url(key)) == b"abc"


# ── uploads ───────────────────────────────────────────────────

import io
import os
import uuid

from fastapi.testclient import TestClient
import jwt
from PIL import Image

from app.config import settings
from app.main import app


def _headers():
    token = jwt.encode(
        {"sub": str(uuid.uuid4()), "role": "authenticated", "aud": "authenticated",
         "email": f"{uuid.uuid4().hex}@example.com"},
        settings.SUPABASE_JWT_SECRET, algorithm="HS256",
    )
    return {"Authorization": f"Bearer {token}"}


def _upload(name, data, mime):
    with TestClient(app) as client:
        return client.post("/api/upload", files={"file": (name, data, mime)}, headers=_headers())


@pytest.mark.parametrize("name,head,mime,ext", [
    ("v.webm", b"\x1a\x45\xdf\xa3", "audio/webm;codecs=opus", ".webm"),
    ("v.ogg", b"OggS", "audio/ogg; codecs=opus", ".ogg"),
    ("v.m4a", b"\x00\x00\x00\x24ftypiso5", "audio/mp4", ".m4a"),
    ("v.mp3", b"ID3", "audio/mpeg", ".mp3"),
    ("v.wav", b"RIFF\x00\x00\x00\x00WAVE", "audio/wav", ".wav"),
])
def test_voice_note_formats_upload(local, name, head, mime, ext):
    response = _upload(name, head + b"\x00" * 64, mime)
    assert response.status_code == 200, response.text
    assert response.json()["key"].endswith(ext)
    local.delete(response.json()["key"])


def test_spoofed_and_empty_voice_notes_are_refused(local):
    assert _upload("v.webm", b"<html>", "audio/webm").status_code == 400
    assert _upload("v.webm", b"", "audio/webm").status_code == 400


def _photo(orientation=1, gps=True, size=(40, 20)):
    exif = Image.Exif()
    exif[0x0112] = orientation
    if gps:
        exif[0x8825] = {1: "N", 2: (19.0, 1.0, 48.0), 3: "E", 4: (73.0, 2.0, 24.0)}
    buf = io.BytesIO()
    Image.new("RGB", size, "gray").save(buf, "JPEG", exif=exif)
    return buf.getvalue()


def test_photo_gps_is_returned_but_not_stored_and_orientation_applied(local):
    response = _upload("p.jpg", _photo(orientation=6), "image/jpeg")
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["latitude"] == pytest.approx(19.03, abs=1e-4)
    assert body["longitude"] == pytest.approx(73.04, abs=1e-4)
    stored = Image.open(io.BytesIO(local.read_bytes(body["key"])))
    assert stored.size == (20, 40)
    assert not dict(stored.getexif())
    local.delete(body["key"])


def test_photo_without_gps_has_no_location(local):
    body = _upload("p.jpg", _photo(gps=False), "image/jpeg").json()
    assert body["latitude"] is None and body["longitude"] is None
    local.delete(body["key"])


def test_closure_photo_returns_the_key_to_store(local, db_session_officer):
    ticket_id, headers = db_session_officer
    with TestClient(app) as client:
        body = client.post(
            f"/api/tickets/{ticket_id}/closure-media",
            files={"file": ("c.jpg", _photo(), "image/jpeg")}, headers=headers,
        ).json()
        assert body["closure_media_url"] == body["key"]
        assert body["url"] == local.public_url(body["key"])
        assert client.get(body["url"]).status_code == 200
        bad = client.post("/api/tickets/nope/closure-media",
                          files={"file": ("c.jpg", _photo(), "image/jpeg")}, headers=headers)
        assert bad.status_code == 404
    local.delete(body["key"])


@pytest.fixture
def db_session_officer():
    from sqlalchemy import create_engine, text
    from conftest import delete_officer, provision_officer

    engine = create_engine(os.environ["DATABASE_URL"])
    officer_id, ticket_id = str(uuid.uuid4()), str(uuid.uuid4())
    provision_officer(engine, officer_id, role="dept_head")
    with engine.begin() as conn:
        conn.execute(text(
            "INSERT INTO tickets (id, latitude, longitude, category, severity, status, priority_score, location_source) "
            "VALUES (:id, 19.03, 73.04, 'Water Leak', 'medium', 'assigned', 2, 'gps')"), {"id": ticket_id})
    token = jwt.encode(
        {"sub": officer_id, "role": "authenticated", "aud": "authenticated", "email": "o@example.com"},
        settings.SUPABASE_JWT_SECRET, algorithm="HS256",
    )
    yield ticket_id, {"Authorization": f"Bearer {token}"}
    with engine.begin() as conn:
        conn.execute(text("DELETE FROM tickets WHERE id = :id"), {"id": ticket_id})
    delete_officer(engine, officer_id)
    engine.dispose()


# ── WhatsApp media download ───────────────────────────────────


@pytest.mark.asyncio
async def test_twilio_voice_note_follows_the_redirect_and_is_stored(local):
    import httpx

    from app.services.twilio_service import TwilioService

    seen = []

    def handler(request):
        seen.append((request.url.host, "authorization" in request.headers))
        if request.url.host == "api.twilio.com":
            return httpx.Response(307, headers={"location": "https://media.twiliocdn.com/x"})
        return httpx.Response(200, content=b"OggS" + b"\x00" * 20)

    service = TwilioService()
    service.account_sid, service.auth_token = "sid", "token"
    client = service.client
    client._transport = httpx.MockTransport(handler)
    client._mounts = {}

    key = await service.download_media("https://api.twilio.com/m", "audio/ogg; codecs=opus")

    assert key.startswith("/twilio/") and key.endswith(".ogg")
    assert seen == [("api.twilio.com", True), ("media.twiliocdn.com", False)]
    assert await service.download_media("https://evil.example/m", "audio/ogg") is None
    assert await service.download_media("https://api.twilio.com/m", "text/html") is None
    local.delete(key)


def test_upload_with_an_unknown_browser_type_goes_by_the_file_name(local):
    response = _upload("p.jpg", _photo(gps=False), "application/octet-stream")
    assert response.status_code == 200, response.text
    local.delete(response.json()["key"])
