import re
from datetime import datetime, timezone
from typing import List, Optional
from uuid import UUID

import structlog
from fastapi import HTTPException
from sqlalchemy import func, text
from sqlalchemy.orm import Session, object_session

from app.agents import graph as agent_graph
from app.auth.scope import ANONYMOUS_USER_ID, can_view_ticket, department_condition, own_department
from app.city import CITY_NAME, is_valid_point
from app.config import settings
from app.db.models import Ticket, TicketSupport
from app.services import audit, notifications
from app.services.routing import CATEGORIES, UNSORTED
from app.services.sla import compute_expected_resolution
from app.services.storage import get_storage, normalize_media_key, stored_key

logger = structlog.get_logger(__name__)

VALID_TICKET_STATUSES = ("reported", "assigned", "in_progress", "resolved", "needs_review", "verified")
QUEUE_STATUSES = ("reported", "assigned", "in_progress", "needs_review")
VALID_SEVERITIES = ("low", "medium", "high")
MAX_DESCRIPTION_LENGTH = 2000

# Moves a dept_head, admin or super_admin may make by hand. "resolved" is only
# reached through /resolve, and "verified" only by approving a needs_review.
MANAGER_TRANSITIONS = {
    "reported": ("assigned", "in_progress"),
    "assigned": ("reported", "in_progress"),
    "in_progress": ("reported", "assigned"),
    "resolved": ("in_progress", "needs_review"),
    "needs_review": ("in_progress", "verified"),
    "verified": ("in_progress",),
}


def _resolve_media_url(stored: Optional[str]) -> Optional[str]:
    """Turn a stored media value into a URL the browser can fetch now.

    Rows hold a storage key, signed afresh on every read. Older rows hold a URL
    we once handed out; stored_key recovers the key from it. Links that are not
    ours pass through unchanged.
    """
    if not stored:
        return None
    key = stored_key(stored)
    if key is None:
        return stored
    try:
        return get_storage().public_url(key)
    except Exception:
        # A misconfigured bucket must not 500 the whole ticket listing.
        return stored


def _prepare_media(rows: List[Ticket]) -> None:
    stored = [v for t in rows for v in (t.original_media_url, t.closure_media_url, t.voice_note_url) if v]
    try:
        get_storage().prepare_urls([k for k in map(stored_key, stored) if k])
    except Exception as e:
        # Each link is then signed on its own.
        logger.warning("media_links_not_prepared", error=str(e))


def _count_supports(db: Session, rows: List[Ticket]) -> None:
    """Read the "me too" counts of a whole page in one query."""
    counts = dict(
        db.query(TicketSupport.ticket_id, func.count())
        .filter(TicketSupport.ticket_id.in_([t.id for t in rows]))
        .group_by(TicketSupport.ticket_id)
        .all()
    ) if rows else {}
    for t in rows:
        t.support_count = counts.get(t.id, 0)


def _support_count(t: Ticket) -> int:
    known = getattr(t, "support_count", None)
    if known is not None:
        return known
    db = object_session(t) if isinstance(t, Ticket) else None
    return db.query(TicketSupport).filter(TicketSupport.ticket_id == t.id).count() if db else 0


def serialize_ticket(t: Ticket) -> dict:
    return {
        "id": str(t.id),
        "citizen_id": str(t.citizen_id) if t.citizen_id else None,
        "latitude": t.latitude,
        "longitude": t.longitude,
        "category": t.category,
        "severity": t.severity,
        "description": t.description,
        "status": t.status,
        "is_spam": t.is_spam,
        "is_duplicate": t.is_duplicate,
        "duplicate_of_id": str(t.duplicate_of_id) if t.duplicate_of_id else None,
        "priority_score": t.priority_score,
        "priority_reason": t.priority_reason,
        "assigned_officer_id": str(t.assigned_officer_id) if t.assigned_officer_id else None,
        "department_id": str(t.department_id) if t.department_id else None,
        "verification_status": t.verification_status,
        "verification_reason": t.verification_reason,
        "original_media_url": _resolve_media_url(t.original_media_url),
        "closure_media_url": _resolve_media_url(t.closure_media_url),
        "voice_note_url": _resolve_media_url(t.voice_note_url),
        "created_at": t.created_at.isoformat() if t.created_at else None,
        "updated_at": t.updated_at.isoformat() if t.updated_at else None,
        # ai_degraded is True when this response was NOT produced by a live
        # Gemini call — either no key is configured, or recent calls have been
        # failing (quota exhaustion, auth). It used to be derived from key
        # presence alone, so a 429 mid-demo silently served rule-based
        # fallbacks behind a normal-looking trace. Frontend surfaces this as
        # an "AI reasoning unavailable, using basic triage" banner.
        "ai_degraded": not agent_graph.gemini_is_healthy(),
        # Phase 2.1: ARQ pipeline state. The frontend can use this
        # to keep the "AI thinking..." animation up while the
        # worker has the ticket, and to swap to "reasoning
        # available" once state moves to 'completed'.
        "processing_state": getattr(t, "processing_state", "pending") or "pending",
        # Phase 4: SLA countdown. The citizen UI renders
        # "expected resolution by <this timestamp>" on the
        # ReportDetail page. Nullable for pre-migration rows.
        "expected_resolution_at": (
            t.expected_resolution_at.isoformat()
            if getattr(t, "expected_resolution_at", None)
            else None
        ),
        "escalated_at": (
            t.escalated_at.isoformat() if getattr(t, "escalated_at", None) else None
        ),
        "resident_verdict": getattr(t, "resident_verdict", None),
        "reopened_count": getattr(t, "reopened_count", 0) or 0,
        "support_count": _support_count(t),
    }


def _page(query, limit: Optional[int], offset: int) -> List[dict]:
    if offset:
        query = query.offset(offset)
    if limit:
        query = query.limit(limit)
    rows = query.all()
    _prepare_media(rows)
    _count_supports(query.session, rows)
    return [serialize_ticket(t) for t in rows]


def list_tickets(
    db: Session,
    citizen_id: Optional[str],
    department: Optional[str] = None,
    limit: Optional[int] = None,
    offset: int = 0,
) -> List[dict]:
    query = db.query(Ticket)
    if citizen_id:
        query = query.filter(Ticket.citizen_id == citizen_id)
    if department is not None:
        query = query.filter(department_condition(db, department))
    return _page(query.order_by(Ticket.created_at.desc(), Ticket.id), limit, offset)


def officer_queue(db: Session, role: str, user_id: str, limit: Optional[int] = None, offset: int = 0) -> List[dict]:
    """Open work: an officer's own, a dept_head's department, or the whole city."""
    query = db.query(Ticket).filter(Ticket.status.in_(QUEUE_STATUSES))
    if role == "officer":
        query = query.filter(Ticket.assigned_officer_id == UUID(user_id))
    elif role == "dept_head":
        query = query.filter(department_condition(db, own_department(db, user_id)))
    query = query.order_by(Ticket.priority_score.desc(), Ticket.created_at.asc(), Ticket.id)
    return _page(query, limit, offset)


def find_nearby_tickets(db: Session, latitude: float, longitude: float, radius_meters: float) -> List[dict]:
    rows = db.execute(
        text("""
            SELECT id FROM tickets
            WHERE NOT coalesce(is_spam, false) AND NOT coalesce(is_duplicate, false)
              AND ST_DWithin(
                location_geom,
                ST_SetSRID(ST_MakePoint(:lng, :lat), 4326)::geography,
                :radius
            )
        """),
        {"lng": longitude, "lat": latitude, "radius": radius_meters},
    ).fetchall()
    ids = [str(r[0]) for r in rows]
    if not ids:
        return []
    tickets = db.query(Ticket).filter(Ticket.id.in_(ids)).all()
    _count_supports(db, tickets)
    return [serialize_public_ticket(t) for t in tickets]


# Emails, and runs of ten or more digits (phone, Aadhaar) with spaces or dashes.
_CONTACTS = re.compile(r"[\w.+-]+@[\w-]+\.[\w.-]+|\+?\d(?:[ -]?\d){9,}")


def _hide_contacts(description: Optional[str]) -> Optional[str]:
    """Residents sometimes type their number; the public map must not show it."""
    return _CONTACTS.sub("[hidden]", description) if description else description


def serialize_public_ticket(t: Ticket) -> dict:
    """Guest-facing shape for the public geospatial API.

    Omits citizen identity, officer assignment, media URLs, and verification
    internals — a guest map only needs the incident itself. Ticket IDs are
    retained so authenticated users can jump to the owned detail view.
    """
    return {
        "id": str(t.id),
        "category": t.category,
        "severity": t.severity,
        "description": _hide_contacts(t.description),
        "status": t.status,
        "latitude": t.latitude,
        "longitude": t.longitude,
        "created_at": t.created_at.isoformat() if t.created_at else None,
        "expected_resolution_at": t.expected_resolution_at.isoformat() if t.expected_resolution_at else None,
        "support_count": _support_count(t),
    }


def get_ticket(db: Session, ticket_id: str, role: str, user_id: str) -> dict:
    try:
        UUID(ticket_id)
    except (ValueError, TypeError):
        raise HTTPException(status_code=404, detail="Ticket not found")
    ticket = db.query(Ticket).filter(Ticket.id == ticket_id).first()
    if not ticket:
        raise HTTPException(status_code=404, detail="Ticket not found")
    # 404 (not 403) avoids revealing whether a ticket exists.
    if not can_view_ticket(db, role, user_id, ticket):
        raise HTTPException(status_code=404, detail="Ticket not found")
    return serialize_ticket(ticket)


def _refuse(message: str) -> None:
    raise HTTPException(status_code=422, detail=message)


def create_ticket(db: Session, role: str, user_id: str, body, background=None) -> dict:
    if body.category not in (*CATEGORIES, UNSORTED):
        _refuse(f"Please choose one of these categories: {', '.join(CATEGORIES)}.")
    if body.severity not in VALID_SEVERITIES:
        _refuse("Severity must be low, medium or high.")
    description = body.description
    if description and len(description) > MAX_DESCRIPTION_LENGTH:
        _refuse(f"Please keep the description under {MAX_DESCRIPTION_LENGTH} characters.")
    if not is_valid_point(body.latitude, body.longitude):
        _refuse(
            f"This location is outside the area we cover. Please pick a spot in {CITY_NAME}."
        )
    try:
        original_media_url = normalize_media_key(body.original_media_url)
        voice_note_url = normalize_media_key(body.voice_note_url)
    except ValueError:
        _refuse("The attached file was not recognised. Please upload it again.")

    # Only a resident owns a report. One filed by staff has no citizen; the
    # audit row below records who filed it.
    citizen_id = None
    if role == "citizen" and user_id != ANONYMOUS_USER_ID:
        # Defense in depth: get_current_user already rejects non-UUID subs,
        # but a malformed citizen identity must never produce an unowned
        # ticket even if a future code path constructs AuthUser differently.
        try:
            citizen_id = UUID(user_id)
        except (ValueError, TypeError):
            raise HTTPException(status_code=401, detail="Invalid citizen identity")

    location_source = getattr(body, "location_source", None)
    ticket = Ticket(
        citizen_id=citizen_id,
        latitude=body.latitude,
        longitude=body.longitude,
        location_source=location_source if location_source in ("gps", "geocoded") else "gps",
        category=body.category,
        severity=body.severity,
        description=description,
        original_media_url=original_media_url,
        voice_note_url=voice_note_url,
        status="reported",
        priority_score=2,
        # Phase 4: SLA countdown. Computed from the
        # configurable system_settings.sla_minutes_by_category
        # map; falls back to 24h if the row is missing or the
        # category isn't in the map. Never raises (see sla.py).
        expected_resolution_at=compute_expected_resolution(
            body.category, datetime.now(timezone.utc), db
        ),
    )
    db.add(ticket)
    db.commit()
    db.refresh(ticket)
    audit.record_audit(
        db,
        user_id=user_id,
        action="ticket.create",
        target_table="tickets",
        record_id=str(ticket.id),
        details={
            "category": ticket.category,
            "severity": ticket.severity,
            "status": ticket.status,
            "citizen_id": str(citizen_id) if citizen_id else None,
        },
    )

    # Phase 2.1: hand the AI pipeline off to the ARQ worker. The
    # caller passes a FastAPI BackgroundTasks instance; the
    # enqueue runs after the response is sent. This keeps the
    # request thread free of pipeline work AND handles the
    # event-loop question cleanly (BackgroundTasks supports
    # async functions natively).
    if background is not None:
        background.add_task(_enqueue_triage_async, str(ticket.id))

    # Phase 5: a brand-new ticket shifts the city-pulse trending
    # aggregate immediately and the ward UHS score after the
    # analytics agent runs. The post-triage invalidation in
    # queue.triage_ticket handles the UHS half; here we drop the
    # city-pulse key so the new ticket's category shows up in
    # the trending top-3 on the next read instead of after the
    # 15s TTL. Best-effort.
    try:
        from app.services import cache
        cache.invalidate_analytics_sync()
    except Exception:
        pass

    return serialize_ticket(ticket)


async def _enqueue_triage_async(ticket_id: str) -> None:
    """Background-task wrapper around queue.enqueue_triage, which falls back
    to this process when Redis cannot take the job. The request must never
    5xx over triage.
    """
    from app.queue import enqueue_triage
    try:
        await enqueue_triage(ticket_id)
    except Exception as e:  # pragma: no cover (defensive)
        logger.warning("enqueue_triage_async_failed", ticket_id=ticket_id, error=str(e))


def invalidate_analytics() -> None:
    """A status change shifts the open-ticket counts. Best-effort."""
    try:
        from app.services import cache
        cache.invalidate_analytics_sync()
    except Exception:
        pass


def update_ticket_status(db: Session, ticket_id: str, status: str, role: str, user_id: str) -> dict:
    if role not in ("officer", "dept_head", "admin", "super_admin"):
        raise HTTPException(status_code=403, detail="Officer access required")
    if status not in VALID_TICKET_STATUSES:
        raise HTTPException(
            status_code=422, detail=f"status must be one of {', '.join(VALID_TICKET_STATUSES)}"
        )
    try:
        UUID(ticket_id)
    except (ValueError, TypeError):
        raise HTTPException(status_code=404, detail="Ticket not found")
    ticket = db.query(Ticket).filter(Ticket.id == ticket_id).with_for_update().first()
    if not ticket or not can_view_ticket(db, role, user_id, ticket):
        raise HTTPException(status_code=404, detail="Ticket not found")
    if role == "officer" and str(ticket.assigned_officer_id) != user_id:
        raise HTTPException(status_code=403, detail="This ticket is not assigned to you")
    previous = ticket.status
    if status == previous:
        return serialize_ticket(ticket)
    if status == "resolved":
        raise HTTPException(status_code=409, detail="To resolve a ticket, submit a photo of the finished work.")
    if role == "officer":
        if (previous, status) != ("assigned", "in_progress"):
            raise HTTPException(status_code=403, detail="Officers can only start work on an assigned ticket")
    elif status not in MANAGER_TRANSITIONS.get(previous, ()):
        raise HTTPException(status_code=409, detail=f"A {previous.replace('_', ' ')} ticket cannot be set to {status.replace('_', ' ')}")
    if status == "assigned" and ticket.assigned_officer_id is None:
        raise HTTPException(status_code=409, detail="Assign an officer to this ticket first")
    if status == "reported":
        ticket.assigned_officer_id = None
    ticket.status = status
    db.commit()
    db.refresh(ticket)
    audit.record_audit(
        db,
        user_id=user_id,
        action="ticket.status_change",
        target_table="tickets",
        record_id=ticket_id,
        details={"from": previous, "to": status},
    )
    invalidate_analytics()
    notifications.notify_status_change(db, ticket)
    return serialize_ticket(ticket)


def delete_ticket(db: Session, ticket_id: str, role: str, user_id: Optional[str] = None) -> dict:
    if not settings.DEV_ALLOW_DELETE or settings.ENV != "development":
        raise HTTPException(status_code=403, detail="DELETE endpoint is disabled outside development")
    if role not in ("admin", "super_admin"):
        raise HTTPException(status_code=403, detail="Admin or super_admin role required")
    try:
        UUID(ticket_id)
    except (ValueError, TypeError):
        raise HTTPException(status_code=404, detail="Ticket not found")
    ticket = db.query(Ticket).filter(Ticket.id == ticket_id).first()
    if not ticket:
        raise HTTPException(status_code=404, detail="Ticket not found")
    db.delete(ticket)
    db.commit()
    audit.record_audit(
        db,
        user_id=user_id,
        action="ticket.delete",
        target_table="tickets",
        record_id=ticket_id,
        details={"deleted_by_role": role},
    )
    return {"deleted": ticket_id}