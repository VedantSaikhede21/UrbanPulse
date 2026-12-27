"""Address search and reverse lookup for the map picker.

Nominatim's usage policy: at most one request a second, an identifying user
agent, cached results, and no search-as-you-type. The browser only searches on
submit, and every upstream call goes through ``_ask``. The limit is per API
process. If Nominatim cannot be reached, a short list of Navi Mumbai places
still answers.
"""
import asyncio
import math
import time
from collections import OrderedDict
from typing import List, Optional

import structlog
from fastapi import APIRouter, Query, Request
from pydantic import BaseModel

from app.city import CITY_GEOCODE_VIEWBOX
from app.limiter import limiter
from app.services.geocoding import geocoding_service

logger = structlog.get_logger(__name__)
router = APIRouter()

MIN_INTERVAL_SECONDS = 1.0
CACHE_SIZE = 512
CACHE_SECONDS = 24 * 3600
REVERSE_URL = "https://nominatim.openstreetmap.org/reverse"

# Approximate centres of Navi Mumbai nodes and well-known landmarks.
PLACES = (
    ("Airoli", 19.1590, 72.9990), ("Belapur CBD", 19.0180, 73.0390),
    ("Digha", 19.1750, 72.9940), ("Ghansoli", 19.1170, 73.0000),
    ("Juinagar", 19.0550, 73.0180), ("Kalamboli", 19.0260, 73.1020),
    ("Kamothe", 19.0170, 73.0960), ("Karanjade", 18.9830, 73.0980),
    ("Kharghar", 19.0473, 73.0699), ("Kharghar Railway Station", 19.0262, 73.0595),
    ("Central Park, Kharghar", 19.0460, 73.0670), ("Kopar Khairane", 19.1030, 73.0070),
    ("Mahape", 19.1110, 73.0200), ("Nerul", 19.0330, 73.0169),
    ("New Panvel", 18.9900, 73.1170), ("Panvel", 18.9894, 73.1175),
    ("Rabale", 19.1390, 73.0030), ("Sanpada", 19.0650, 73.0100),
    ("Seawoods", 19.0215, 73.0180), ("Taloja", 19.0640, 73.1100),
    ("Turbhe", 19.0800, 73.0200), ("Ulwe", 18.9700, 73.0300),
    ("Vashi", 19.0771, 72.9986), ("Vashi Railway Station", 19.0630, 72.9988),
)

_lock = asyncio.Lock()
_last_call = 0.0
_cache: "OrderedDict[tuple, tuple[float, object]]" = OrderedDict()


class Place(BaseModel):
    label: str
    latitude: float
    longitude: float


class SearchResponse(BaseModel):
    results: List[Place]
    #: "openstreetmap", or "local" when only the built-in list could answer.
    source: str


class ReverseResponse(BaseModel):
    address: Optional[str]
    source: Optional[str]


async def _ask(url: str, params: dict):
    """One cached, rate-limited Nominatim request. Raises on any failure."""
    global _last_call
    key = (url, tuple(sorted(params.items())))
    async with _lock:
        hit = _cache.get(key)
        if hit and time.monotonic() - hit[0] < CACHE_SECONDS:
            return hit[1]
        wait = _last_call + MIN_INTERVAL_SECONDS - time.monotonic()
        if wait > 0:
            await asyncio.sleep(wait)
        try:
            response = await geocoding_service.client.get(
                url, params=params, headers={"Accept-Language": "en"}, timeout=5.0
            )
        finally:
            _last_call = time.monotonic()
        response.raise_for_status()
        data = response.json()
        _cache[key] = (time.monotonic(), data)
        while len(_cache) > CACHE_SIZE:
            _cache.popitem(last=False)
        return data


def _local_matches(query: str) -> List[Place]:
    words = query.lower().replace(",", " ").split()
    found = [
        (name, lat, lng)
        for name, lat, lng in PLACES
        if any(w in name.lower() for w in words if len(w) > 2)
    ]
    found.sort(key=lambda p: (-sum(w in p[0].lower() for w in words), len(p[0])))
    return [Place(label=f"{n} (approximate)", latitude=a, longitude=b) for n, a, b in found[:5]]


def _nearest_place(lat: float, lng: float) -> Optional[str]:
    def km(p):
        return math.hypot(p[1] - lat, (p[2] - lng) * math.cos(math.radians(lat))) * 111

    best = min(PLACES, key=km)
    return f"Near {best[0]}, Navi Mumbai" if km(best) <= 2.5 else None


@router.get("/api/geocode/search", response_model=SearchResponse)
@limiter.limit("20/minute")
async def search(request: Request, q: str = Query(..., min_length=3, max_length=120)):
    query = " ".join(q.split())
    try:
        rows = await _ask(geocoding_service.base_url, {
            "q": query, "format": "json", "limit": 5,
            "viewbox": CITY_GEOCODE_VIEWBOX, "bounded": 1,
        })
        results = [
            Place(label=r["display_name"], latitude=float(r["lat"]), longitude=float(r["lon"]))
            for r in rows
        ]
        if results:
            return SearchResponse(results=results, source="openstreetmap")
    except Exception as e:
        logger.warning("geocode_search_failed", error=type(e).__name__)
    return SearchResponse(results=_local_matches(query), source="local")


@router.get("/api/geocode/reverse", response_model=ReverseResponse)
@limiter.limit("30/minute")
async def reverse(
    request: Request,
    latitude: float = Query(..., ge=-90, le=90),
    longitude: float = Query(..., ge=-180, le=180),
):
    try:
        data = await _ask(REVERSE_URL, {
            # Four decimals is about 11 m, and lets nearby clicks share a result.
            "lat": f"{latitude:.4f}", "lon": f"{longitude:.4f}", "format": "json", "zoom": 17,
        })
        if data.get("display_name"):
            return ReverseResponse(address=data["display_name"], source="openstreetmap")
    except Exception as e:
        logger.warning("geocode_reverse_failed", error=type(e).__name__)
    near = _nearest_place(latitude, longitude)
    return ReverseResponse(address=near, source="local" if near else None)
