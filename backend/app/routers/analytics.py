from typing import List

from fastapi import APIRouter, Depends
from sqlalchemy import func, text
from sqlalchemy.orm import Session

from app.city import CITY_CENTER_LAT, CITY_CENTER_LNG, CITY_RADIUS_METERS
from app.db.models import Ticket
from app.db.session import get_db
from app.schemas.analytics import CityPulseResponse, CitySummaryResponse, WardScore
from app.services import cache, ward_health

router = APIRouter()

# Phase 5: Redis-backed cache. Both endpoints are read-heavy and
# re-aggregated on every public-map / dashboard render. The TTL
# is short enough that a brand-new ticket appears within a minute
# (no need for explicit invalidation on every write), and long
# enough that the same 10–20 concurrent dashboard readers stop
# re-hitting the same query.
WARD_ANALYTICS_TTL = 30
CITY_PULSE_TTL = 15

# Cache keys live in one place so an invalidation on the write
# side (triage, status change) can drop them without typos.
CACHE_KEY_WARDS = "analytics:wards"
CACHE_KEY_CITY_PULSE = "analytics:city-pulse"
CACHE_KEY_SUMMARY = "analytics:summary"

OPEN_STATUSES = ["reported", "assigned", "in_progress", "needs_review"]


@router.get("/api/analytics/wards", response_model=List[WardScore])
async def ward_analytics(db: Session = Depends(get_db)):
    return await cache.get_or_set(CACHE_KEY_WARDS, WARD_ANALYTICS_TTL, lambda: ward_health.ward_rows(db))


@router.get("/api/analytics/city-pulse", response_model=CityPulseResponse)
async def city_pulse(db: Session = Depends(get_db)):
    """Ward health summary with the categories that have most open reports."""
    def _load():
        wards = ward_health.ward_rows(db)
        scored = [w for w in wards if w["uhs_score"] is not None]
        critical = [w for w in scored if w["uhs_score"] < ward_health.CRITICAL_BELOW]

        trending = (
            db.query(Ticket.category, func.count(Ticket.id).label("count"))
            .filter(Ticket.status.in_(OPEN_STATUSES), *_genuine())
            .group_by(Ticket.category)
            .order_by(func.count(Ticket.id).desc(), Ticket.category)
            .limit(3)
            .all()
        )

        alerts = [
            f"{w['name']}: health score {w['uhs_score']:.0f}. "
            f"{w['open']} open report{'s' if w['open'] != 1 else ''}, {w['overdue']} past the deadline."
            for w in critical[:3]
        ]

        return {
            "wards": [{"name": w["name"], "uhs_score": w["uhs_score"]} for w in wards],
            "critical_wards": len(critical),
            "trending_categories": [{"category": c, "count": n} for c, n in trending],
            "pulse_alerts": alerts,
            "score_explanation": ward_health.HOW_IT_WORKS,
        }

    return await cache.get_or_set(CACHE_KEY_CITY_PULSE, CITY_PULSE_TTL, _load)


@router.get("/api/analytics/summary", response_model=CitySummaryResponse)
async def city_summary(db: Session = Depends(get_db)):
    """City-wide totals for the public pages. Counts only, no report contents."""
    def _load():
        row = db.execute(
            text("""
                WITH city AS (
                    SELECT * FROM tickets
                    WHERE ST_DWithin(location_geom,
                                     ST_SetSRID(ST_MakePoint(:lng, :lat), 4326)::geography, :radius)
                      AND NOT coalesce(is_spam, false) AND NOT coalesce(is_duplicate, false)
                ),
                dispatch AS (
                    SELECT extract(epoch FROM min(l.created_at) - c.created_at) / 60 AS minutes
                    FROM city c JOIN agent_logs l
                      ON l.ticket_id = c.id AND l.agent_name = 'Routing Agent'
                    WHERE c.assigned_officer_id IS NOT NULL
                    GROUP BY c.id, c.created_at
                )
                SELECT
                    count(*) AS total,
                    count(*) FILTER (WHERE status NOT IN ('resolved', 'verified')) AS open,
                    count(*) FILTER (WHERE status IN ('resolved', 'verified')) AS fixed,
                    count(*) FILTER (WHERE status = 'verified') AS verified,
                    count(*) FILTER (WHERE resident_verdict = 'fixed') AS confirmed,
                    count(*) FILTER (WHERE status NOT IN ('resolved', 'verified')
                                       AND expected_resolution_at < now()) AS overdue,
                    count(*) FILTER (WHERE status NOT IN ('resolved', 'verified')
                                       AND priority_score >= 3) AS high_priority_open,
                    mode() WITHIN GROUP (ORDER BY category) AS busiest_category,
                    (SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY minutes)
                       FROM dispatch WHERE minutes >= 0) AS median_dispatch_minutes,
                    (SELECT coalesce(json_object_agg(status, n), '{}')
                       FROM (SELECT status, count(*) AS n FROM city GROUP BY status) s) AS by_status
                FROM city
            """),
            {"lat": CITY_CENTER_LAT, "lng": CITY_CENTER_LNG, "radius": CITY_RADIUS_METERS},
        ).mappings().one()
        data = dict(row)
        if data["median_dispatch_minutes"] is not None:
            data["median_dispatch_minutes"] = round(float(data["median_dispatch_minutes"]), 1)
        return data

    return await cache.get_or_set(CACHE_KEY_SUMMARY, CITY_PULSE_TTL, _load)


def _genuine():
    return (Ticket.is_spam.isnot(True), Ticket.is_duplicate.isnot(True))
