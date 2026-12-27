"""Picker address search: Nominatim is faked, the usage policy is checked."""
import time

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.routers import geocode


class _Response:
    def __init__(self, data):
        self._data = data

    def raise_for_status(self):
        pass

    def json(self):
        return self._data


class _Fake:
    def __init__(self, data=None, fail=False):
        self.data, self.fail, self.calls = data, fail, []

    async def get(self, url, **kwargs):
        self.calls.append((time.monotonic(), url, kwargs))
        if self.fail:
            raise OSError("blocked")
        return _Response(self.data)


@pytest.fixture()
def fake(monkeypatch):
    def _install(**kwargs):
        client = _Fake(**kwargs)
        monkeypatch.setattr(geocode.geocoding_service, "_client", client)
        geocode._cache.clear()
        return client

    return _install


client = TestClient(app)


def test_search_uses_openstreetmap_and_caches(fake):
    upstream = fake(data=[{"display_name": "Sector 7, Vashi", "lat": "19.07", "lon": "72.99"}])
    for _ in range(2):
        body = client.get("/api/geocode/search", params={"q": "sector 7 vashi"}).json()
    assert body["source"] == "openstreetmap"
    assert body["results"][0] == {"label": "Sector 7, Vashi", "latitude": 19.07, "longitude": 72.99}
    assert len(upstream.calls) == 1


def test_upstream_calls_are_at_least_a_second_apart(fake):
    upstream = fake(data=[])
    client.get("/api/geocode/search", params={"q": "first place"})
    client.get("/api/geocode/search", params={"q": "second place"})
    assert upstream.calls[1][0] - upstream.calls[0][0] >= 0.99


def test_search_falls_back_to_known_places(fake):
    fake(fail=True)
    body = client.get("/api/geocode/search", params={"q": "Kharghar"}).json()
    assert body["source"] == "local"
    assert any(r["label"].startswith("Kharghar (") for r in body["results"])


def test_reverse_falls_back_to_nearest_known_place(fake):
    fake(fail=True)
    body = client.get("/api/geocode/reverse", params={"latitude": 19.0475, "longitude": 73.07}).json()
    assert body == {"address": "Near Kharghar, Navi Mumbai", "source": "local"}
    far = client.get("/api/geocode/reverse", params={"latitude": 10, "longitude": 10}).json()
    assert far == {"address": None, "source": None}


def test_short_queries_are_refused():
    assert client.get("/api/geocode/search", params={"q": "ab"}).status_code == 422
