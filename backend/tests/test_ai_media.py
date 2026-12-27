"""Stored media reaches the model as bytes with the right type, and only ours."""
from unittest.mock import MagicMock

import pytest

from app.agents import graph
from app.services import evidence, storage

PNG = b"\x89PNG\r\n\x1a\n" + b"0" * 20


@pytest.fixture()
def local_store(tmp_path, monkeypatch):
    store = storage.LocalStorage(str(tmp_path))
    monkeypatch.setattr(storage, "_storage", store)
    return store


@pytest.fixture()
def model(monkeypatch):
    client = MagicMock()
    client.models.generate_content.return_value = MagicMock(text="seen")
    monkeypatch.setattr(graph, "_gemini_client", client)
    monkeypatch.setattr(graph, "GEMINI_AVAILABLE", True)
    return client.models.generate_content


def test_keys_and_our_old_urls_are_read_as_bytes(local_store):
    key = local_store.save_bytes(PNG, ".png", "image/png", prefix="uploads")
    for stored in (key, local_store.public_url(key), "http://old-host:8000" + local_store.public_url(key)):
        assert evidence.load_media(stored) == (PNG, "image/png")


@pytest.mark.parametrize("value", [
    "https://example.com/photo.jpg", "file:///etc/passwd",
    "http://169.254.169.254/latest/meta-data", "/uploads/../../etc/passwd",
])
def test_outside_values_are_never_read(local_store, value):
    assert evidence.load_media(value) is None


def test_images_are_sent_inline_with_their_type(local_store, model):
    key = local_store.save_bytes(PNG, ".png", "image/png", prefix="uploads")
    assert graph._ask_gemini_with_images("look", [key], "") == "seen"
    part = model.call_args.kwargs["contents"][0].parts[1]
    assert part.inline_data.mime_type == "image/png" and part.inline_data.data == PNG


def test_one_unreadable_image_means_no_call(local_store, model):
    key = local_store.save_bytes(PNG, ".png", "image/png", prefix="uploads")
    assert graph._ask_gemini_with_images("compare", [key, "/missing.jpg"], "none") == "none"
    model.assert_not_called()


def test_real_client_has_a_timeout():
    assert graph.GEMINI_TIMEOUT_MS >= 10_000
