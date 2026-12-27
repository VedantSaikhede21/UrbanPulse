"""Ward health score, computed from real tickets when it is read.

This is the only definition of the score. ``HOW_IT_WORKS`` is what the site
shows residents, so change the two together.
"""
from datetime import datetime, timedelta, timezone
from typing import List, Optional

from sqlalchemy import text
from sqlalchemy.orm import Session

from app.city import WARD_BY_NAME

WINDOW_DAYS = 90
MIN_REPORTS = 5
CRITICAL_BELOW = 50

HOW_IT_WORKS = (
    f"Counts reports from the last {WINDOW_DAYS} days, plus any older ones still open "
    "(spam and duplicates left out). Half of the score is the share of those reports "
    "that have been fixed. The other half is the share that are not open past their "
    f"deadline. With fewer than {MIN_REPORTS} reports there is no score yet."
)


def score(total: int, fixed: int, overdue: int) -> float | None:
    if total < MIN_REPORTS:
        return None
    return round(50 * fixed / total + 50 * (total - overdue) / total, 1)


def ward_name(db: Session, latitude: Optional[float], longitude: Optional[float]) -> Optional[str]:
    if latitude is None or longitude is None:
        return None
    return db.execute(
        text("""
            SELECT name FROM wards
            WHERE ST_Contains(boundary::geometry, ST_SetSRID(ST_MakePoint(:lng, :lat), 4326))
            LIMIT 1
        """),
        {"lng": longitude, "lat": latitude},
    ).scalar()


def ward_rows(db: Session) -> List[dict]:
    """Every ward with its counts and score, worst first; unscored wards last."""
    now = datetime.now(timezone.utc)
    rows = db.execute(
        text("""
            SELECT w.id, w.name,
                   count(t.id) AS total,
                   count(t.id) FILTER (WHERE t.status IN ('resolved', 'verified')) AS fixed,
                   count(t.id) FILTER (WHERE t.status NOT IN ('resolved', 'verified')
                                         AND t.expected_resolution_at < :now) AS overdue
            FROM wards w
            LEFT JOIN tickets t
              ON ST_Contains(w.boundary::geometry,
                             ST_SetSRID(ST_MakePoint(t.longitude, t.latitude), 4326))
             AND NOT coalesce(t.is_spam, false)
             AND NOT coalesce(t.is_duplicate, false)
             AND (t.created_at >= :since OR t.status NOT IN ('resolved', 'verified'))
            GROUP BY w.id, w.name
        """),
        {"now": now, "since": now - timedelta(days=WINDOW_DAYS)},
    ).fetchall()

    result = []
    for r in rows:
        area = WARD_BY_NAME.get(r.name)
        result.append({
            "id": str(r.id),
            "name": r.name,
            "uhs_score": score(r.total, r.fixed, r.overdue),
            "total": r.total,
            "open": r.total - r.fixed,
            "fixed": r.fixed,
            "overdue": r.overdue,
            "civic_body": area.civic_body if area else None,
            "helplines": list(area.helplines) if area else [],
            "note": area.note if area else None,
        })
    result.sort(key=lambda w: (w["uhs_score"] is None, w["uhs_score"] or 0, w["name"]))
    return result
