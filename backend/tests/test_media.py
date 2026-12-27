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
